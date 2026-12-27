use std::io::Write;

use axum::body::Body;
use axum::response::Response;
use base64::Engine;
use bytes::Bytes;
use http::header::{
    ACCEPT, ACCEPT_ENCODING, CACHE_CONTROL, CONTENT_ENCODING, CONTENT_SECURITY_POLICY,
    CONTENT_TYPE, ETAG, IF_NONE_MATCH, LINK, REFERRER_POLICY, STRICT_TRANSPORT_SECURITY, VARY,
    X_FRAME_OPTIONS,
};
use http::{HeaderMap, HeaderName, HeaderValue, StatusCode};

use crate::contract::H_CDN_CACHE_CONTROL;
use crate::http::{accepts, accepts_gzip, etag_matches};

#[derive(Debug, Clone, Copy)]
pub struct Studio {
    pub html_br: &'static [u8],
    pub html_gz: &'static [u8],
    pub script_sha256: &'static str,
}

const MOVED: &str = include_str!("../site/moved.html");
pub const STATS_ORIGIN: &str = "https://stats.favicons.page";

const EMBEDDED: Option<Studio> = include!(concat!(env!("OUT_DIR"), "/studio.rs"));

pub fn embedded() -> Option<Studio> {
    EMBEDDED
}

pub static SITE_HEADERS: [(HeaderName, &str); 5] = [
    (REFERRER_POLICY, "strict-origin-when-cross-origin"),
    (X_FRAME_OPTIONS, "SAMEORIGIN"),
    (
        STRICT_TRANSPORT_SECURITY,
        "max-age=31536000; includeSubDomains",
    ),
    (
        HeaderName::from_static("permissions-policy"),
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    ),
    (
        HeaderName::from_static("cross-origin-opener-policy"),
        "same-origin",
    ),
];

static COPY_HEADERS: [(HeaderName, &str); 1] =
    [(HeaderName::from_static("x-robots-tag"), "noindex")];

struct Variant {
    body: Bytes,
    encoding: Option<&'static str>,
    etag: HeaderValue,
}

pub struct Encoded {
    brotli: Variant,
    gzip: Variant,
    identity: Variant,
}

impl Encoded {
    pub fn compress(body: Vec<u8>, quality: i32) -> anyhow::Result<Self> {
        let mut br = Vec::new();
        let params = brotli::enc::BrotliEncoderParams {
            quality,
            ..Default::default()
        };
        brotli::BrotliCompress(&mut body.as_slice(), &mut br, &params)?;
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
        gz.write_all(&body)?;
        Self::new(body.into(), br.into(), gz.finish()?.into())
    }

    fn new(identity: Bytes, br: Bytes, gz: Bytes) -> anyhow::Result<Self> {
        let hash = blake3::hash(&identity).to_hex();
        let variant = |body, encoding: Option<&'static str>| -> anyhow::Result<Variant> {
            let suffix = encoding.map(|e| format!("-{e}")).unwrap_or_default();
            Ok(Variant {
                body,
                encoding,
                etag: HeaderValue::from_str(&format!("\"{}{suffix}\"", &hash[..20]))?,
            })
        };
        Ok(Self {
            brotli: variant(br, Some("br"))?,
            gzip: variant(gz, Some("gzip"))?,
            identity: variant(identity, None)?,
        })
    }

    pub fn respond(&self, headers: &HeaderMap) -> Response {
        let page = if accepts(headers, ACCEPT_ENCODING, "br") {
            &self.brotli
        } else if accepts_gzip(headers) {
            &self.gzip
        } else {
            &self.identity
        };
        let fresh = headers
            .get(IF_NONE_MATCH)
            .and_then(|v| v.to_str().ok())
            .zip(page.etag.to_str().ok())
            .is_some_and(|(inm, etag)| etag_matches(inm, etag));
        let mut r = Response::new(Body::empty());
        if fresh {
            *r.status_mut() = StatusCode::NOT_MODIFIED;
        } else {
            *r.body_mut() = Body::from(page.body.clone());
            if let Some(encoding) = page.encoding {
                r.headers_mut()
                    .insert(CONTENT_ENCODING, HeaderValue::from_static(encoding));
            }
        }
        let h = r.headers_mut();
        h.insert(ETAG, page.etag.clone());
        h.insert(VARY, HeaderValue::from_static("accept-encoding"));
        r
    }
}

pub fn inline_script_hashes(html: &str) -> Vec<String> {
    let mut hashes = Vec::new();
    let mut rest = html;
    while let Some((_, tail)) = rest.split_once("<script") {
        let Some((attributes, tail)) = tail.split_once('>') else {
            break;
        };
        let Some((script, tail)) = tail.split_once("</script>") else {
            break;
        };
        if !attributes.contains(" src=") {
            let hash = script_hash(script);
            if !hashes.contains(&hash) {
                hashes.push(hash);
            }
        }
        rest = tail;
    }
    hashes
}

fn script_hash(script: &str) -> String {
    let digest = aws_lc_rs::digest::digest(&aws_lc_rs::digest::SHA256, script.as_bytes());
    let digest = base64::engine::general_purpose::STANDARD.encode(digest);
    format!("'sha256-{digest}'")
}

pub struct StudioPage {
    page: Encoded,
    csp: HeaderValue,
    headers: &'static [(HeaderName, &'static str)],
}

impl StudioPage {
    pub fn new(studio: Studio) -> anyhow::Result<Self> {
        let html = crate::store::gunzip(studio.html_gz)
            .ok_or_else(|| anyhow::anyhow!("the embedded studio page is not valid gzip"))?;
        Self::build(
            Encoded::new(
                html,
                Bytes::from_static(studio.html_br),
                Bytes::from_static(studio.html_gz),
            )?,
            &format!(
                "default-src 'none'; script-src 'sha256-{}'; style-src 'unsafe-inline'; \
                 img-src 'self' data: blob:; connect-src 'self'; \
                 base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
                studio.script_sha256
            ),
            &COPY_HEADERS,
        )
    }

    pub fn site(html: Vec<u8>) -> anyhow::Result<Self> {
        let script = std::str::from_utf8(&html)
            .ok()
            .and_then(|h| h.split_once("<script type=\"module\">"))
            .and_then(|(_, rest)| rest.split_once("</script>"))
            .map(|(script, _)| script)
            .ok_or_else(|| anyhow::anyhow!("the page has no inline module script"))?;
        let csp = format!(
            "default-src 'none'; script-src {}; style-src 'unsafe-inline'; \
             img-src 'self' data: blob: {STATS_ORIGIN}; connect-src 'self' {STATS_ORIGIN}; \
             base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
            script_hash(script)
        );
        Self::build(Encoded::compress(html, 11)?, &csp, &SITE_HEADERS)
    }

    pub fn moved() -> anyhow::Result<Self> {
        let csp = format!(
            "default-src 'none'; script-src {}; style-src 'unsafe-inline'; img-src 'self'; \
             base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            inline_script_hashes(MOVED).join(" ")
        );
        Self::build(Encoded::compress(MOVED.into(), 11)?, &csp, &COPY_HEADERS)
    }

    fn build(
        page: Encoded,
        csp: &str,
        headers: &'static [(HeaderName, &'static str)],
    ) -> anyhow::Result<Self> {
        Ok(Self {
            page,
            csp: HeaderValue::from_str(csp)?,
            headers,
        })
    }

    pub fn wanted(headers: &HeaderMap) -> bool {
        accepts(headers, ACCEPT, "text/html")
    }

    pub fn html(&self, headers: &HeaderMap) -> Response {
        let mut r = self.page.respond(headers);
        let h = r.headers_mut();
        h.insert(
            CONTENT_TYPE,
            HeaderValue::from_static("text/html; charset=utf-8"),
        );
        h.insert(CACHE_CONTROL, HeaderValue::from_static("no-cache"));
        h.insert(VARY, HeaderValue::from_static("accept, accept-encoding"));
        h.insert(CONTENT_SECURITY_POLICY, self.csp.clone());
        h.insert(
            HeaderName::from_static(H_CDN_CACHE_CONTROL),
            HeaderValue::from_static("no-store"),
        );
        h.insert(LINK, HeaderValue::from_static(crate::site::LINKS));
        for (name, value) in self.headers {
            h.insert(name.clone(), HeaderValue::from_static(value));
        }
        r
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub const HTML: &str = "<!doctype html><title>studio</title>";

    pub fn fake() -> Studio {
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::best());
        gz.write_all(HTML.as_bytes()).unwrap();
        Studio {
            html_br: b"brotli",
            html_gz: gz.finish().unwrap().leak(),
            script_sha256: "c2NyaXB0",
        }
    }

    #[test]
    fn a_broken_page_is_refused_at_start() {
        let broken = Studio {
            html_gz: b"not gzip",
            ..fake()
        };
        assert!(StudioPage::new(broken).is_err());
    }

    #[test]
    fn a_site_without_its_script_is_refused_at_start() {
        for html in ["<!doctype html>", "<script type=\"module\">x"] {
            assert!(StudioPage::site(html.into()).is_err(), "{html}");
        }
        assert!(StudioPage::site(vec![0xff]).is_err());
    }

    #[test]
    fn finds_the_scripts_a_policy_must_allow() {
        let one = "'sha256-a4ayc/80/OGda4BO/1o/V0etpOqiLx1JwB5S3beHW0s='";
        let html = "<script src=\"/a.js\"></script><script id=\"x\">1</script><script>1</script>";
        assert_eq!(inline_script_hashes(html), [one]);
        for html in [
            "",
            "<script",
            "<script>1",
            "<script src=\"/a.js\"></script>",
        ] {
            assert!(inline_script_hashes(html).is_empty(), "{html}");
        }
    }

    #[test]
    fn the_embedded_page_runs_the_script_its_policy_allows() {
        let Some(studio) = embedded() else { return };
        let html = crate::store::gunzip(studio.html_gz).unwrap();
        let html = std::str::from_utf8(&html).unwrap();
        let (_, rest) = html.split_once("<script type=\"module\">").unwrap();
        let (script, tail) = rest.split_once("</script>").unwrap();
        assert!(!tail.contains("<script"));
        assert!(html.contains("<meta name=\"robots\" content=\"noindex\">"));
        let digest = aws_lc_rs::digest::digest(&aws_lc_rs::digest::SHA256, script.as_bytes());
        assert_eq!(
            base64::engine::general_purpose::STANDARD.encode(digest),
            studio.script_sha256
        );
        assert!(StudioPage::new(studio).is_ok());
        assert!(!html.contains("@font-face"));
    }
}
