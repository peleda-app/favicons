use std::sync::Arc;

use anyhow::Context;

use axum::body::Body;
use axum::response::Response;
use bytes::Bytes;
use http::header::{
    ACCEPT, CACHE_CONTROL, CONTENT_TYPE, ETAG, HOST, IF_NONE_MATCH, LINK, LOCATION, VARY,
};
use http::{HeaderMap, HeaderName, HeaderValue, StatusCode, Uri};

use crate::config::Config;
use crate::contract::H_CDN_CACHE_CONTROL;
use crate::docs::{self, Docs};
use crate::http::accepts;
use crate::studio::{Studio, StudioPage};

const ROBOTS: &str = include_str!("../site/robots.txt");
const LLMS: &str = include_str!("../site/llms.txt");

const SITEMAP: &str = include_str!("../site/sitemap.xml");
pub const DOCS: &str = "https://favicons.page/docs";
const RETIRED_IMAGE: &str = "ghcr.io/peleda-app/favicons.page";
const CATALOGS_IMAGE: &str = "ghcr.io/peleda-app/favicons:catalogs";
pub const LINKS: &str = "</openapi.json>; rel=\"service-desc\"; type=\"application/json\", \
     <https://favicons.page/docs/>; rel=\"service-doc\"; type=\"text/html\", \
     </llms.txt>; rel=\"alternate\"; type=\"text/plain\"; title=\"How to use the API, for agents\", \
     </.well-known/api-catalog>; rel=\"api-catalog\"";
const AUTHOR: &str = "https://github.com/kriakiku";
const SPONSOR: &str = "https://github.com/sponsors/kriakiku";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asset {
    Root,
    Robots,
    Sitemap,
    Llms,
    OpenApi,
    ApiCatalog,
}

impl Asset {
    const TEMPLATED: [Asset; 6] = [
        Asset::Root,
        Asset::Robots,
        Asset::Sitemap,
        Asset::Llms,
        Asset::OpenApi,
        Asset::ApiCatalog,
    ];

    fn template(self) -> Option<&'static str> {
        match self {
            Asset::Robots => Some(ROBOTS),
            Asset::Sitemap => Some(SITEMAP),
            Asset::Llms => Some(LLMS),
            Asset::Root | Asset::OpenApi | Asset::ApiCatalog => None,
        }
    }

    fn content_type(self) -> &'static str {
        match self {
            Asset::Robots | Asset::Llms => "text/plain; charset=utf-8",
            Asset::Sitemap => "application/xml; charset=utf-8",
            Asset::Root | Asset::OpenApi => "application/json",
            Asset::ApiCatalog => {
                "application/linkset+json; profile=\"https://www.rfc-editor.org/info/rfc9727\""
            }
        }
    }

    fn cache_control(self) -> &'static str {
        match self {
            Asset::Root => "no-cache",
            _ => "public, max-age=3600, stale-while-revalidate=86400",
        }
    }
}

pub struct Page {
    body: Bytes,
    asset: Asset,
    etag: HeaderValue,
}

impl Page {
    fn new(asset: Asset, body: Bytes) -> Self {
        Self {
            etag: etag(&body),
            body,
            asset,
        }
    }

    fn rendered(asset: Asset, origin: &str, catalogs: &[String], blog: bool) -> Self {
        match asset {
            Asset::OpenApi => {
                let spec = crate::openapi::Spec { origin, catalogs };
                return Page::new(asset, Bytes::from(spec.render()));
            }
            Asset::Root => return Page::new(asset, Bytes::from(root(origin))),
            Asset::ApiCatalog => return Page::new(asset, Bytes::from(api_catalog(origin))),
            _ => {}
        }
        let template = asset.template().unwrap_or_default();
        Page::new(asset, Bytes::from(render(template, origin, blog)))
    }
}

pub struct Site {
    fixed: Option<Vec<Arc<Page>>>,
    catalogs: Vec<String>,
    studio: Option<StudioPage>,
    page: Option<StudioPage>,
    docs: Option<Docs>,
    blog: Option<Docs>,
}

impl Site {
    pub fn new(
        cfg: &Config,
        catalogs: Vec<String>,
        studio: Option<Studio>,
    ) -> anyhow::Result<Self> {
        let blog = cfg.server.site_dir.as_ref().map(|dir| dir.join("blog"));
        let blog = blog
            .filter(|dir| dir.exists())
            .map(|dir| Docs::load(&dir, docs::BLOG).context("server.site_dir: loading the blog"))
            .transpose()?;
        let fixed = public_origin(cfg).map(|origin| {
            Asset::TEMPLATED
                .iter()
                .map(|a| Arc::new(Page::rendered(*a, &origin, &catalogs, blog.is_some())))
                .collect()
        });
        let studio = if cfg.server.retired_image {
            Some(StudioPage::moved()?)
        } else {
            studio.map(StudioPage::new).transpose()?
        };
        let page = match &cfg.server.site_dir {
            Some(dir) => {
                let path = dir.join("index.html");
                let html = std::fs::read(&path)
                    .with_context(|| format!("server.site_dir: reading {}", path.display()))?;
                let page = StudioPage::site(html);
                Some(page.with_context(|| format!("server.site_dir: {}", path.display()))?)
            }
            None => None,
        };
        let docs = cfg.server.site_dir.as_ref().map(|dir| {
            Docs::load(&dir.join("docs"), docs::DOCS)
                .context("server.site_dir: loading the documentation")
        });
        Ok(Self {
            fixed,
            catalogs,
            studio,
            page,
            docs: docs.transpose()?,
            blog,
        })
    }

    pub fn has_page(&self) -> bool {
        self.page.is_some()
    }

    pub fn root(&self, headers: &HeaderMap, uri: &Uri) -> Response {
        let browser = StudioPage::wanted(headers);
        if let Some(page) = &self.page
            && (browser || !accepts(headers, ACCEPT, "application/json"))
        {
            return page.html(headers);
        }
        if browser && uri.query().is_some() {
            return without_query();
        }
        match &self.studio {
            Some(studio) if browser => studio.html(headers),
            _ => per_client(self.serve(Asset::Root, headers, uri)),
        }
    }

    pub fn docs(&self, page: &str, headers: &HeaderMap) -> Option<Response> {
        self.docs.as_ref().map(|docs| docs.serve(page, headers))
    }

    pub fn has_blog(&self) -> bool {
        self.blog.is_some()
    }

    pub fn articles(&self) -> Vec<String> {
        let pages = self.blog.iter().flat_map(Docs::pages);
        pages
            .filter(|name| name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
            .map(str::to_string)
            .collect()
    }

    pub fn blog(&self, page: &str, headers: &HeaderMap) -> Option<Response> {
        self.blog.as_ref().map(|blog| blog.serve(page, headers))
    }

    pub fn serve(&self, asset: Asset, headers: &HeaderMap, uri: &Uri) -> Response {
        if let Some(page) = self
            .fixed
            .as_ref()
            .and_then(|pages| pages.iter().find(|p| p.asset == asset))
        {
            return respond(page, headers);
        }
        respond(
            &Page::rendered(
                asset,
                &origin_from_request(headers, uri),
                &self.catalogs,
                self.has_blog(),
            ),
            headers,
        )
    }
}

fn per_client(mut r: Response) -> Response {
    let h = r.headers_mut();
    h.insert(VARY, HeaderValue::from_static("accept"));
    h.insert(LINK, HeaderValue::from_static(LINKS));
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    h.insert(
        HeaderName::from_static(H_CDN_CACHE_CONTROL),
        HeaderValue::from_static("no-store"),
    );
    r
}

fn without_query() -> Response {
    let mut r = Response::new(Body::empty());
    *r.status_mut() = StatusCode::FOUND;
    r.headers_mut()
        .insert(LOCATION, HeaderValue::from_static("/"));
    per_client(r)
}

pub fn public_origin(cfg: &Config) -> Option<String> {
    if let Some(url) = &cfg.server.public_url {
        return Some(url.trim_end_matches('/').to_string());
    }
    if cfg.tls.enabled {
        return cfg.tls.domains.first().map(|d| format!("https://{d}"));
    }
    None
}

fn origin_from_request(headers: &HeaderMap, uri: &Uri) -> String {
    let host = uri
        .authority()
        .map(|a| a.as_str().to_string())
        .or_else(|| {
            headers
                .get(HOST)
                .and_then(|v| v.to_str().ok())
                .map(str::to_string)
        })
        .map(|h| h.to_ascii_lowercase())
        .filter(|h| is_safe_host(h))
        .unwrap_or_else(|| "localhost".into());
    let local = host.starts_with("localhost")
        || host.starts_with("127.")
        || host.starts_with("[::1]")
        || host.starts_with('[');
    let scheme = if local { "http" } else { "https" };
    format!("{scheme}://{host}")
}

fn is_safe_host(host: &str) -> bool {
    !host.is_empty()
        && host.len() <= 255
        && host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b':' | b'[' | b']'))
}

fn render(template: &str, origin: &str, blog: bool) -> String {
    let host = origin.split_once("://").map(|(_, h)| h).unwrap_or(origin);
    let official = host == "favicons.page";
    let studio = if official {
        format!(
            "  <url>\n    <loc>{origin}/</loc>\n    <changefreq>weekly</changefreq>\n  </url>\n"
        )
    } else {
        String::new()
    };
    let docs = if official {
        format!("\nSitemap: {DOCS}/sitemap.xml")
    } else {
        String::new()
    };
    let blog = if official && blog {
        format!("\nSitemap: {origin}/blog/sitemap.xml")
    } else {
        String::new()
    };
    template
        .replace("{{studio}}", &studio)
        .replace("{{blog}}", &blog)
        .replace("{{docs}}", &docs)
        .replace("{{origin}}", origin)
        .replace("{{host}}", host)
}

pub const MOVED: &str = "the favicons.page image has moved: use ghcr.io/peleda-app/favicons:catalogs, nothing else changes";

pub fn moved_notice() -> String {
    format!(
        r#"
 ========================================================================

   ##   ##   #####   ##   ##  #######  ######
   ### ###  ##   ##  ##   ##  ##       ##   ##
   ## # ##  ##   ##  ##   ##  #####    ##   ##
   ##   ##  ##   ##   ## ##   ##       ##   ##
   ##   ##   #####     ###    #######  ######

   This image is now a tag of the favicons image. Change one line:

     - image: {RETIRED_IMAGE}:latest
     + image: {CATALOGS_IMAGE}

   Your config, cache volume and icon URLs stay the same.
   The old name gets updates until 31 March 2027.

   {DOCS}/self-hosting/install

 ========================================================================
"#
    )
}

pub const DEMO: &str = "the demo image is only for favicons.page and does not start: use ghcr.io/peleda-app/favicons:catalogs";

pub fn demo_is_locked(value: Option<&str>) -> bool {
    value.is_some_and(|v| v != "run")
}

pub fn demo_notice() -> String {
    format!(
        r#"
 ========================================================================

   WARNING: this is the demo image, and it does not start.

   It carries the favicons.page site, which works only there.
   For your own server use the image with the same icon catalogs:

     - image: ghcr.io/peleda-app/favicons:demo
     + image: {CATALOGS_IMAGE}

   Your config, cache volume and icon URLs stay the same.

   {DOCS}/self-hosting/install

 ========================================================================
"#
    )
}

fn root(origin: &str) -> String {
    let body = serde_json::json!({
        "name": env!("CARGO_PKG_NAME"),
        "version": env!("CARGO_PKG_VERSION"),
        "description": env!("CARGO_PKG_DESCRIPTION"),
        "docs": format!("{DOCS}/"),
        "openapi": format!("{origin}/openapi.json"),
        "llms": format!("{origin}/llms.txt"),
        "example": format!("{origin}/color/github.com"),
        "source": env!("CARGO_PKG_REPOSITORY"),
        "author": AUTHOR,
        "sponsor": SPONSOR,
    });
    serde_json::to_string_pretty(&body).unwrap_or_default()
}

fn api_catalog(origin: &str) -> String {
    let link = |href: String, media: &str| serde_json::json!([{ "href": href, "type": media }]);
    let repo = env!("CARGO_PKG_REPOSITORY");
    let body = serde_json::json!({
        "linkset": [{
            "anchor": format!("{origin}/"),
            "service-desc": link(format!("{origin}/openapi.json"), "application/json"),
            "service-doc": link(format!("{DOCS}/api/overview"), "text/html"),
            "status": link(format!("{origin}/healthz"), "text/plain"),
            "license": link(format!("{repo}/blob/main/LICENSE"), "text/html"),
            "author": link(AUTHOR.into(), "text/html"),
            "payment": link(SPONSOR.into(), "text/html"),
        }]
    });
    serde_json::to_string_pretty(&body).unwrap_or_default()
}

fn etag(body: &[u8]) -> HeaderValue {
    let hash = blake3::hash(body).to_hex();
    HeaderValue::from_str(&format!("\"{}\"", &hash[..20])).expect("hex etag")
}

fn respond(page: &Page, headers: &HeaderMap) -> Response {
    let fresh = headers
        .get(IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .zip(page.etag.to_str().ok())
        .is_some_and(|(inm, e)| crate::http::etag_matches(inm, e));
    let mut r = if fresh {
        let mut r = Response::new(Body::empty());
        *r.status_mut() = StatusCode::NOT_MODIFIED;
        r
    } else {
        Response::new(Body::from(page.body.clone()))
    };
    let h = r.headers_mut();
    h.insert(
        CONTENT_TYPE,
        HeaderValue::from_static(page.asset.content_type()),
    );
    h.insert(
        CACHE_CONTROL,
        HeaderValue::from_static(page.asset.cache_control()),
    );
    h.insert(ETAG, page.etag.clone());
    r
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site(origin: Option<&str>) -> Site {
        let mut cfg = Config::default();
        cfg.server.public_url = origin.map(str::to_string);
        Site::new(&cfg, Vec::new(), None).unwrap()
    }

    fn body(r: Response) -> String {
        let bytes = tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(axum::body::to_bytes(r.into_body(), usize::MAX))
            .unwrap();
        String::from_utf8_lossy(&bytes).into_owned()
    }

    #[test]
    fn root_points_at_the_docs() {
        let s = site(Some("https://icons.example.org"));
        let json: serde_json::Value = serde_json::from_str(&body(s.serve(
            Asset::Root,
            &HeaderMap::new(),
            &Uri::from_static("/"),
        )))
        .unwrap();
        assert_eq!(json["name"], "favicons");
        assert_eq!(json["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(json["docs"], format!("{DOCS}/"));
        assert_eq!(json["openapi"], "https://icons.example.org/openapi.json");
    }

    #[test]
    fn the_api_catalog_links_to_this_server_and_the_project() {
        let s = site(Some("https://icons.example.org"));
        let r = s.serve(Asset::ApiCatalog, &HeaderMap::new(), &Uri::from_static("/"));
        let media = r.headers().get(CONTENT_TYPE).unwrap().to_str().unwrap();
        assert!(media.starts_with("application/linkset+json;"), "{media}");
        let json: serde_json::Value = serde_json::from_str(&body(r)).unwrap();
        let entry = &json["linkset"][0];
        assert_eq!(entry["anchor"], "https://icons.example.org/");
        for (rel, href) in [
            ("service-desc", "https://icons.example.org/openapi.json"),
            ("status", "https://icons.example.org/healthz"),
            ("author", AUTHOR),
            ("payment", SPONSOR),
        ] {
            assert_eq!(entry[rel][0]["href"], href, "{rel}");
        }
    }

    #[test]
    fn docs_name_themselves_after_the_origin() {
        let s = site(Some("https://favicons.page/"));
        let robots = body(s.serve(Asset::Robots, &HeaderMap::new(), &Uri::from_static("/")));
        assert!(robots.contains("Sitemap: https://favicons.page/sitemap.xml"));
        assert!(robots.contains("User-agent: *\nAllow: /\n"));
        assert!(!robots.contains("Disallow"));
        let map = body(s.serve(Asset::Sitemap, &HeaderMap::new(), &Uri::from_static("/")));
        assert!(map.contains("<loc>https://favicons.page/openapi.json</loc>"));
        assert!(map.contains("<loc>https://favicons.page/</loc>"));
        let other = site(Some("https://icons.example.org"));
        let map = body(other.serve(Asset::Sitemap, &HeaderMap::new(), &Uri::from_static("/")));
        assert!(!map.contains("<loc>https://icons.example.org/</loc>"));
        let api = body(s.serve(Asset::OpenApi, &HeaderMap::new(), &Uri::from_static("/")));
        let json: serde_json::Value = serde_json::from_str(&api).unwrap();
        assert_eq!(json["servers"][0]["url"], "https://favicons.page");
    }

    #[test]
    fn falls_back_to_a_sanitized_host_header() {
        let s = site(None);
        let mut h = HeaderMap::new();
        h.insert(HOST, HeaderValue::from_static("icons.example.org"));
        let llms = body(s.serve(Asset::Llms, &h, &Uri::from_static("/llms.txt")));
        assert!(llms.starts_with("# icons.example.org"));
        h.insert(HOST, HeaderValue::from_static("evil.com\"><script>"));
        let llms = body(s.serve(Asset::Llms, &h, &Uri::from_static("/llms.txt")));
        assert!(llms.starts_with("# localhost"));
    }

    #[test]
    fn every_template_is_well_formed() {
        for asset in Asset::TEMPLATED {
            let page = Page::rendered(asset, "https://favicons.page", &["selfhst".into()], false);
            let text = std::str::from_utf8(&page.body).unwrap();
            assert!(!text.contains("{{"), "{asset:?}");
        }
    }
}
