use std::collections::HashMap;
use std::path::Path;

use anyhow::Context;
use axum::body::Body;
use axum::response::Response;
use http::header::{CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, LOCATION};
use http::{HeaderMap, HeaderName, HeaderValue, StatusCode};

use crate::contract::H_CDN_CACHE_CONTROL;
use crate::studio::{Encoded, SITE_HEADERS, STATS_ORIGIN, inline_script_hashes};

const MAX_BYTES: u64 = 64 << 20;
const MAX_DEPTH: usize = 8;
const COMPRESSION: i32 = 9;

pub const DOCS: &str = "/docs/";
pub const BLOG: &str = "/blog/";

const RENAMED: [(&str, &str); 7] = [
    ("how-it-works", ""),
    ("guide/introduction", ""),
    ("javascript", "clients/javascript"),
    ("api", "api/overview"),
    ("security", "security/model"),
    ("self-hosting", "self-hosting/install"),
    ("performance", "performance/benchmarks"),
];

struct File {
    content: Encoded,
    media: &'static str,
    cache: &'static str,
    csp: Option<HeaderValue>,
}

pub struct Docs {
    base: &'static str,
    files: HashMap<String, File>,
}

impl Docs {
    pub fn load(dir: &Path, base: &'static str) -> anyhow::Result<Self> {
        let mut docs = Self {
            base,
            files: HashMap::new(),
        };
        docs.add(dir, "", &mut MAX_BYTES.clone(), MAX_DEPTH)?;
        for page in ["", "404"] {
            anyhow::ensure!(
                docs.files.contains_key(page),
                "{} has no {}.html",
                dir.display(),
                if page.is_empty() { "index" } else { page }
            );
        }
        Ok(docs)
    }

    fn add(
        &mut self,
        dir: &Path,
        prefix: &str,
        left: &mut u64,
        depth: usize,
    ) -> anyhow::Result<()> {
        anyhow::ensure!(depth > 0, "{} is nested too deeply", dir.display());
        let entries =
            std::fs::read_dir(dir).with_context(|| format!("reading {}", dir.display()))?;
        for entry in entries {
            let entry = entry?;
            let name = entry.file_name();
            let Some(name) = name.to_str().filter(|n| !n.starts_with('.')) else {
                continue;
            };
            let kind = entry.file_type()?;
            let path = entry.path();
            if kind.is_dir() {
                self.add(&path, &format!("{prefix}{name}/"), left, depth - 1)?;
                continue;
            }
            let Some(media) = media_type(name).filter(|_| kind.is_file()) else {
                continue;
            };
            *left = left
                .checked_sub(entry.metadata()?.len())
                .with_context(|| format!("{} is larger than 64 MiB", dir.display()))?;
            let body =
                std::fs::read(&path).with_context(|| format!("reading {}", path.display()))?;
            let file = File::new(body, media, prefix.starts_with("assets/"))
                .with_context(|| path.display().to_string())?;
            self.files.insert(address(prefix, name), file);
        }
        Ok(())
    }

    pub fn pages(&self) -> impl Iterator<Item = &str> {
        self.files
            .iter()
            .filter(|(name, file)| *name != "404" && file.csp.is_some())
            .map(|(name, _)| name.as_str())
    }

    pub fn serve(&self, page: &str, headers: &HeaderMap) -> Response {
        if let Some(file) = self.files.get(page) {
            return file.respond(headers);
        }
        let clean = page.strip_suffix(".html").unwrap_or(page);
        let clean = clean.strip_suffix("index").unwrap_or(clean);
        let clean = clean.trim_end_matches('/');
        let clean = RENAMED
            .iter()
            .find(|(old, _)| self.base == DOCS && *old == clean)
            .map_or(clean, |(_, new)| new);
        if clean != page && self.files.contains_key(clean) {
            return moved(&format!("{}{clean}", self.base));
        }
        let mut r = match self.files.get("404") {
            Some(file) => file.respond(&HeaderMap::new()),
            None => Response::new(Body::empty()),
        };
        *r.status_mut() = StatusCode::NOT_FOUND;
        r
    }
}

impl File {
    fn new(body: Vec<u8>, media: &'static str, hashed: bool) -> anyhow::Result<Self> {
        let csp = if media.starts_with("text/html") {
            let mut scripts = vec!["'self'".to_string()];
            scripts.extend(inline_script_hashes(std::str::from_utf8(&body)?));
            Some(HeaderValue::from_str(&format!(
                "default-src 'none'; script-src {}; style-src 'self' 'unsafe-inline'; \
                 img-src 'self' data:; connect-src 'self' {STATS_ORIGIN}; \
                 base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
                scripts.join(" ")
            ))?)
        } else {
            None
        };
        Ok(Self {
            content: Encoded::compress(body, COMPRESSION)?,
            media,
            cache: if hashed {
                "public, max-age=31536000, immutable"
            } else {
                "no-cache"
            },
            csp,
        })
    }

    fn respond(&self, headers: &HeaderMap) -> Response {
        let mut r = self.content.respond(headers);
        let h = r.headers_mut();
        h.insert(CONTENT_TYPE, HeaderValue::from_static(self.media));
        h.insert(CACHE_CONTROL, HeaderValue::from_static(self.cache));
        if self.cache == "no-cache" {
            h.insert(
                HeaderName::from_static(H_CDN_CACHE_CONTROL),
                HeaderValue::from_static("no-store"),
            );
        }
        if let Some(csp) = &self.csp {
            h.insert(CONTENT_SECURITY_POLICY, csp.clone());
        }
        for (name, value) in &SITE_HEADERS {
            h.insert(name.clone(), HeaderValue::from_static(value));
        }
        r
    }
}

fn address(prefix: &str, name: &str) -> String {
    match name.strip_suffix(".html") {
        Some("index") => prefix.trim_end_matches('/').to_string(),
        Some(page) => format!("{prefix}{page}"),
        None => format!("{prefix}{name}"),
    }
}

fn media_type(name: &str) -> Option<&'static str> {
    Some(match name.rsplit_once('.')?.1 {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "md" => "text/markdown; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "xml" => "application/xml; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        _ => return None,
    })
}

pub fn moved(location: &str) -> Response {
    let mut r = Response::new(Body::empty());
    let Ok(location) = HeaderValue::from_str(location) else {
        *r.status_mut() = StatusCode::NOT_FOUND;
        return r;
    };
    *r.status_mut() = StatusCode::MOVED_PERMANENTLY;
    let h = r.headers_mut();
    h.insert(LOCATION, location);
    h.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=3600"),
    );
    for (name, value) in &SITE_HEADERS {
        h.insert(name.clone(), HeaderValue::from_static(value));
    }
    r
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub const PAGE: &str = "<!doctype html><script type=\"module\" src=\"/docs/assets/app.js\"></script><script>1</script>";

    pub fn folder(site: &Path) {
        let docs = site.join("docs");
        for dir in ["assets", "guide", "api"] {
            std::fs::create_dir_all(docs.join(dir)).unwrap();
        }
        for (name, body) in [
            ("index.html", PAGE),
            ("404.html", "missing"),
            ("guide/badges.html", PAGE),
            ("guide/badges.md", "# Badges"),
            ("api/overview.html", PAGE),
            ("assets/app.js", "1"),
            (".secret.html", "secret"),
            ("notes.toml", "secret"),
        ] {
            std::fs::write(docs.join(name), body).unwrap();
        }
    }

    pub fn blog(site: &Path) {
        let blog = site.join("blog");
        std::fs::create_dir_all(blog.join("assets")).unwrap();
        for (name, body) in [
            ("index.html", PAGE),
            ("404.html", "missing article"),
            ("sizes.html", PAGE),
            ("sizes.md", "# Sizes"),
            ("odd\"name.html", PAGE),
            ("sitemap.xml", "<urlset/>"),
            ("assets/banner.jpg", "jpg"),
        ] {
            std::fs::write(blog.join(name), body).unwrap();
        }
    }

    fn site() -> std::path::PathBuf {
        let site = crate::overrides::tests::folder(&[("private.txt", b"secret")]);
        folder(&site);
        site
    }

    #[test]
    fn loads_only_regular_files_of_known_types() {
        let site = site();
        std::fs::create_dir(site.join("private")).unwrap();
        std::fs::write(site.join("private/key.txt"), "secret").unwrap();
        #[cfg(unix)]
        for (from, to) in [("private.txt", "docs/link.txt"), ("private", "docs/linked")] {
            std::os::unix::fs::symlink(site.join(from), site.join(to)).unwrap();
        }
        let docs = Docs::load(&site.join("docs"), DOCS).unwrap();
        let mut names: Vec<_> = docs.files.keys().map(String::as_str).collect();
        names.sort_unstable();
        assert_eq!(
            names,
            [
                "",
                "404",
                "api/overview",
                "assets/app.js",
                "guide/badges",
                "guide/badges.md"
            ]
        );
        std::fs::remove_dir_all(site).unwrap();
    }

    #[test]
    fn pages_may_ask_only_this_server_and_the_published_counts() {
        let site = site();
        let docs = Docs::load(&site.join("docs"), DOCS).unwrap();
        let r = docs.serve("guide/badges", &HeaderMap::new());
        let csp = r.headers()[CONTENT_SECURITY_POLICY].to_str().unwrap();
        assert!(
            csp.contains("; connect-src 'self' https://stats.favicons.page; "),
            "{csp}"
        );
        assert!(csp.contains("; img-src 'self' data:; "), "{csp}");
        std::fs::remove_dir_all(site).unwrap();
    }

    #[test]
    fn a_folder_that_is_not_the_built_docs_is_refused() {
        let site = site();
        let docs = site.join("docs");
        std::fs::remove_file(docs.join("404.html")).unwrap();
        let error = Docs::load(&docs, DOCS).err().unwrap().to_string();
        assert!(error.contains("404.html"), "{error}");
        folder(&site);
        let deep = docs.join("a/b/c/d/e/f/g/h/i");
        std::fs::create_dir_all(deep).unwrap();
        assert!(Docs::load(&docs, DOCS).is_err());
        std::fs::remove_dir_all(docs.join("a")).unwrap();
        std::fs::File::create(docs.join("huge.txt"))
            .unwrap()
            .set_len(MAX_BYTES)
            .unwrap();
        assert!(Docs::load(&docs, DOCS).is_err());
        std::fs::remove_dir_all(&site).unwrap();
        assert!(Docs::load(&docs, DOCS).is_err());
    }
}
