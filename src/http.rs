use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::Router;
use axum::body::Body;
use axum::extract::{ConnectInfo, MatchedPath, Path, Request, State};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use http::header::{
    ACCEPT_ENCODING, ACCESS_CONTROL_ALLOW_HEADERS, ACCESS_CONTROL_ALLOW_METHODS,
    ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_EXPOSE_HEADERS, ACCESS_CONTROL_MAX_AGE,
    CACHE_CONTROL, CONTENT_ENCODING, CONTENT_SECURITY_POLICY, CONTENT_TYPE, ETAG, IF_NONE_MATCH,
    LOCATION, REFERRER_POLICY, RETRY_AFTER, VARY, X_CONTENT_TYPE_OPTIONS, X_FRAME_OPTIONS,
};
use http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri};

use crate::app::App;
use crate::config::{CacheProfile, HttpCache};
use crate::contract::{
    FallbackReason, H_BLOCKED, H_CDN_CACHE_CONTROL, H_DOMAIN, H_FALLBACK, H_FETCH, H_LICENSE,
    H_MONO_SOURCE, H_PRIVATE, H_PROVENANCE, H_REASON, H_SOURCE, H_STALE, H_STYLE, H_UPSTREAM,
    H_VECTOR, MonoSource, Provenance, SVG_MIME, Slot, Source, Style,
};
use crate::docs::moved;
use crate::domain::{MAX_INPUT_LEN, Normalized, normalize};
use crate::metrics::{Client, Kind, inc};
use crate::plate::Plate;
use crate::queue::{ClientKey, Enqueue};
use crate::site::Asset;
use crate::store::{Icon, Meta, Status};
use crate::studio::StudioPage;

pub fn router(app: Arc<App>) -> Router {
    let mut router = Router::new();
    if app.site.has_page() {
        router = router
            .route("/favicon.svg", get(|| async { moved(&own_icon()) }))
            .route("/docs", get(|| async { moved("/docs/") }))
            .route("/docs/", get(docs))
            .route("/docs/{*page}", get(docs));
    }
    if app.site.has_blog() {
        router = router
            .route("/blog", get(|| async { moved("/blog/") }))
            .route("/blog/", get(blog))
            .route("/blog/{*page}", get(blog));
    }
    router
        .route("/", get(root))
        .route("/favicon.ico", get(favicon))
        .route("/robots.txt", page(Asset::Robots))
        .route("/sitemap.xml", page(Asset::Sitemap))
        .route("/.well-known/security.txt", get(security_txt))
        .route("/.well-known/api-catalog", page(Asset::ApiCatalog))
        .route("/llms.txt", page(Asset::Llms))
        .route("/openapi.json", page(Asset::OpenApi))
        .route("/{style}/{domain}", get(icon))
        .route("/{style}/{domain}/", get(icon_slash))
        .route("/{style}/{domain}/{slug}", get(catalog_icon))
        .route("/{style}/{domain}/{slug}/{theme}", get(plated_icon))
        .route(
            "/{style}/{domain}/{slug}/{theme}/{extra}",
            get(plated_catalog_icon),
        )
        .route("/catalogs.json", get(catalogs_index))
        .route(
            crate::create::PATH,
            get(crate::create::about).post(crate::create::create),
        )
        .route("/stats", get(stats))
        .route("/catalogs/{file}", get(catalog_listing))
        .route("/.well-known/acme-challenge/{token}", get(acme_challenge))
        .route("/healthz", get(|| async { "ok" }))
        .fallback(unknown_path)
        .layer(middleware::from_fn_with_state(app.clone(), guard))
        .layer(middleware::from_fn_with_state(app.clone(), measure))
        .layer(middleware::from_fn(preflight))
        .layer(middleware::map_response(security_headers))
        .with_state(app)
}

fn page(asset: Asset) -> axum::routing::MethodRouter<Arc<App>> {
    get(
        move |State(app): State<Arc<App>>, uri: Uri, h: HeaderMap| async move {
            app.site.serve(asset, &h, &uri)
        },
    )
}

fn own_icon() -> String {
    format!("/color/{}/superellipse", crate::overrides::OWN_DOMAIN)
}

async fn favicon() -> Response {
    let headers = [
        (CONTENT_TYPE, "image/x-icon"),
        (CACHE_CONTROL, "public, max-age=86400"),
    ];
    (headers, include_bytes!("../site/favicon.ico").as_slice()).into_response()
}

async fn docs(State(app): State<Arc<App>>, uri: Uri, h: HeaderMap) -> Response {
    let page = uri.path().strip_prefix("/docs/").unwrap_or_default();
    app.site
        .docs(page, &h)
        .unwrap_or_else(|| plain(StatusCode::NOT_FOUND, "not found"))
}

async fn blog(State(app): State<Arc<App>>, method: Method, uri: Uri, h: HeaderMap) -> Response {
    let page = uri.path().strip_prefix("/blog/").unwrap_or_default();
    if method == Method::GET && StudioPage::wanted(&h) {
        app.stats.visits.record_article(&h, page);
    }
    app.site
        .blog(page, &h)
        .unwrap_or_else(|| plain(StatusCode::NOT_FOUND, "not found"))
}

async fn root(State(app): State<Arc<App>>, method: Method, uri: Uri, h: HeaderMap) -> Response {
    if method == Method::GET && app.site.has_page() && StudioPage::wanted(&h) {
        app.stats.visits.record(&h, uri.query());
    }
    app.site.root(&h, &uri)
}

async fn measure(State(app): State<Arc<App>>, req: Request, next: Next) -> Response {
    let icon = match req.extensions().get::<MatchedPath>() {
        Some(path) => path.as_str().starts_with("/{style}/"),
        None => true,
    };
    if !icon {
        return next.run(req).await;
    }
    let nested = req.headers().contains_key(H_FETCH);
    let client = Client::of(req.headers());
    let started = Instant::now();
    let r = next.run(req).await;
    let kind = Kind::of(nested, r.status(), r.headers());
    app.stats.response(kind, client, started.elapsed());
    r
}

async fn preflight(req: Request, next: Next) -> Response {
    if req.method() != http::Method::OPTIONS {
        return next.run(req).await;
    }
    let mut r = Response::new(Body::empty());
    *r.status_mut() = StatusCode::NO_CONTENT;
    let h = r.headers_mut();
    h.insert(
        ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, HEAD, OPTIONS"),
    );
    h.insert(ACCESS_CONTROL_ALLOW_HEADERS, HeaderValue::from_static("*"));
    h.insert(ACCESS_CONTROL_MAX_AGE, HeaderValue::from_static("86400"));
    h.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400"),
    );
    r
}

const SECURITY_CONTACT: &str = "https://github.com/peleda-app/favicons/security/advisories/new";
const SECURITY_POLICY: &str = "https://github.com/peleda-app/favicons/blob/main/docs/SECURITY.md";

async fn security_txt() -> Response {
    let days = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() / 86_400)
        + 180;
    let body = format!(
        "Contact: {SECURITY_CONTACT}\nExpires: {}T00:00:00Z\nPolicy: {SECURITY_POLICY}\nPreferred-Languages: en\n",
        civil_date(days)
    );
    let mut r = Response::new(Body::from(body));
    r.headers_mut().insert(
        CONTENT_TYPE,
        HeaderValue::from_static("text/plain; charset=utf-8"),
    );
    r.headers_mut().insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400"),
    );
    r
}

fn civil_date(days: u64) -> String {
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn challenge_router(app: Arc<App>) -> Router {
    Router::new()
        .route("/.well-known/acme-challenge/{token}", get(acme_challenge))
        .fallback(to_https)
        .layer(middleware::map_response(security_headers))
        .with_state(app)
}

async fn acme_challenge(State(app): State<Arc<App>>, Path(token): Path<String>) -> Response {
    match app.challenges.get(&token) {
        Some(key_authorization) => {
            let mut r = Response::new(Body::from(key_authorization));
            r.headers_mut()
                .insert(CONTENT_TYPE, HeaderValue::from_static("text/plain"));
            r.headers_mut()
                .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r
        }
        None => plain(StatusCode::NOT_FOUND, "not found"),
    }
}

async fn to_https(State(app): State<Arc<App>>, headers: HeaderMap, uri: Uri) -> Response {
    let domains = &app.cfg.tls.domains;
    let asked = request_host(&headers, &uri);
    let Some(host) = domains
        .iter()
        .find(|d| asked.as_deref().is_some_and(|h| d.eq_ignore_ascii_case(h)))
        .or_else(|| domains.first())
    else {
        return plain(StatusCode::NOT_FOUND, "not found");
    };
    let path = uri.path_and_query().map_or("/", |p| p.as_str());
    match HeaderValue::from_str(&format!("https://{host}{path}")) {
        Ok(loc) => {
            let mut r = Response::new(Body::empty());
            *r.status_mut() = StatusCode::PERMANENT_REDIRECT;
            r.headers_mut().insert(LOCATION, loc);
            r.headers_mut()
                .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
            r
        }
        Err(_) => plain(StatusCode::BAD_REQUEST, "bad request"),
    }
}

pub fn admin_router(app: Arc<App>) -> Router {
    Router::new()
        .route(
            "/metrics",
            get(|State(app): State<Arc<App>>| async move {
                let blocked = app.policy.blocked_count();
                let text = app.stats.render(
                    app.queue.len(),
                    app.queue.running(),
                    blocked,
                    app.catalog.as_ref().map_or(0, |c| c.len()),
                    &app.sites,
                );
                (
                    [(CONTENT_TYPE, "text/plain; version=0.0.4; charset=utf-8")],
                    text,
                )
            }),
        )
        .route("/healthz", get(|| async { "ok" }))
        .with_state(app)
}

async fn guard(State(app): State<Arc<App>>, req: Request, next: Next) -> Response {
    let Ok(_permit) = app.request_slots.clone().try_acquire_owned() else {
        inc(&app.stats.shed);
        let mut r = plain(StatusCode::SERVICE_UNAVAILABLE, "overloaded");
        r.headers_mut()
            .insert(RETRY_AFTER, HeaderValue::from_static("1"));
        return r;
    };
    let timeout = if req.uri().path() == crate::create::PATH {
        crate::create::TIMEOUT
    } else {
        Duration::from_millis(app.cfg.server.request_timeout_ms)
    };
    let start = Instant::now();
    let mut r = match tokio::time::timeout(timeout, next.run(req)).await {
        Ok(r) => r,
        Err(_) => plain(StatusCode::SERVICE_UNAVAILABLE, "timeout"),
    };
    let ms = start.elapsed().as_secs_f64() * 1000.0;
    if let Ok(v) = HeaderValue::from_str(&format!("app;dur={ms:.3}")) {
        r.headers_mut().insert(SERVER_TIMING, v);
    }
    r
}

const SERVER_TIMING: HeaderName = HeaderName::from_static("server-timing");
const TIMING_ALLOW_ORIGIN: HeaderName = HeaderName::from_static("timing-allow-origin");

const EXPOSED: &str = "etag, server-timing, cdn-cache-control, age, retry-after, x-icon-source, x-icon-domain, x-icon-style, x-icon-vector, \
     x-icon-provenance, x-icon-license, x-icon-upstream, x-icon-mono-source, x-icon-fallback, \
     x-icon-fallback-reason, x-icon-stale, x-icon-blocked, x-icon-shape, x-icon-fill, \
     x-icon-offset, x-icon-mono-offset, x-icon-cutout, x-icon-mono-cutout, x-icon-tile, x-icon-accent, \
     x-icon-light-plate, x-icon-light-text, x-icon-light-mono, x-icon-light-mono-plate, \
     x-icon-dark-plate, x-icon-dark-text, x-icon-dark-mono, x-icon-dark-mono-plate";

async fn security_headers(mut res: Response) -> Response {
    let h = res.headers_mut();
    h.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.entry(CONTENT_SECURITY_POLICY)
        .or_insert(HeaderValue::from_static(
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; sandbox",
        ));
    h.entry(REFERRER_POLICY)
        .or_insert(HeaderValue::from_static("no-referrer"));
    h.entry(X_FRAME_OPTIONS)
        .or_insert(HeaderValue::from_static("DENY"));
    h.insert(
        HeaderName::from_static("cross-origin-resource-policy"),
        HeaderValue::from_static("cross-origin"),
    );
    h.insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    h.insert(TIMING_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    h.insert(
        ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static(EXPOSED),
    );
    res
}

pub(crate) fn plain(status: StatusCode, msg: &'static str) -> Response {
    let mut r = (status, msg).into_response();
    r.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

fn not_found(app: &App, msg: &'static str) -> Response {
    let mut r = plain(StatusCode::NOT_FOUND, msg);
    app.profiles.not_found.apply(r.headers_mut());
    r
}

async fn unknown_path(State(app): State<Arc<App>>, uri: Uri) -> Response {
    let icon = uri
        .path()
        .split('/')
        .nth(1)
        .is_some_and(|style| Style::from_path(style).is_some());
    if icon {
        not_found(&app, "not found")
    } else {
        plain(StatusCode::NOT_FOUND, "not found")
    }
}

pub struct CacheHeaders {
    browser: HeaderValue,
    cdn: HeaderValue,
}

impl CacheHeaders {
    fn new(name: &str, p: &CacheProfile) -> anyhow::Result<Self> {
        let parse = |v: &str| {
            HeaderValue::from_str(v)
                .map_err(|_| anyhow::anyhow!("http_cache.{name} has an invalid header value"))
        };
        Ok(Self {
            browser: parse(&p.browser)?,
            cdn: parse(&p.cdn)?,
        })
    }

    fn apply(&self, h: &mut HeaderMap) {
        h.insert(CACHE_CONTROL, self.browser.clone());
        h.insert(
            HeaderName::from_static(H_CDN_CACHE_CONTROL),
            self.cdn.clone(),
        );
    }
}

pub struct Profiles {
    icon: CacheHeaders,
    canonical: CacheHeaders,
    fallback_transient: CacheHeaders,
    fallback_stable: CacheHeaders,
    not_found: CacheHeaders,
}

impl Profiles {
    pub fn new(c: &HttpCache) -> anyhow::Result<Self> {
        Ok(Self {
            icon: CacheHeaders::new("icon", &c.icon)?,
            canonical: CacheHeaders::new("canonical", &c.canonical)?,
            fallback_transient: CacheHeaders::new("fallback_transient", &c.fallback_transient)?,
            fallback_stable: CacheHeaders::new("fallback_stable", &c.fallback_stable)?,
            not_found: CacheHeaders::new("not_found", &c.not_found)?,
        })
    }
}

#[derive(Clone)]
struct Req {
    name: String,
    valid: bool,
    style: Style,
    plate: Option<Plate>,
    if_none_match: Option<HeaderValue>,
    nested: bool,
    gzip: bool,
    private: bool,
}

async fn icon(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    Path((style, raw)): Path<(String, String)>,
) -> Response {
    serve_icon(app, peer, headers, uri, style, raw, false, None).await
}

async fn icon_slash(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    Path((style, raw)): Path<(String, String)>,
) -> Response {
    serve_icon(app, peer, headers, uri, style, raw, true, None).await
}

async fn plated_icon(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    Path((style, raw, shape, theme)): Path<(String, String, String, String)>,
) -> Response {
    if app.slugs.find(&raw).is_some() {
        let Some(plate) = Plate::auto(&theme) else {
            return not_found(
                &app,
                "unknown plate; use square|rounded|superellipse|circle",
            );
        };
        return serve_catalog(app, peer, headers, uri, style, raw, shape, Some(plate)).await;
    }
    let Some(plate) = Plate::parse(&shape, &theme) else {
        return not_found(
            &app,
            "unknown plate; use square|rounded|superellipse|circle and light|dark",
        );
    };
    serve_icon(app, peer, headers, uri, style, raw, false, Some(plate)).await
}

async fn plated_catalog_icon(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    Path((style, id, slug, shape, theme)): Path<(String, String, String, String, String)>,
) -> Response {
    let Some(plate) = Plate::parse(&shape, &theme) else {
        return not_found(
            &app,
            "unknown plate; use square|rounded|superellipse|circle and light|dark",
        );
    };
    serve_catalog(app, peer, headers, uri, style, id, slug, Some(plate)).await
}

#[allow(clippy::too_many_arguments)]
async fn serve_icon(
    app: Arc<App>,
    peer: SocketAddr,
    headers: HeaderMap,
    uri: Uri,
    style: String,
    raw: String,
    trailing_slash: bool,
    plate: Option<Plate>,
) -> Response {
    inc(&app.stats.requests);
    let Some(client) = admit(&app, peer, &headers) else {
        return rate_limited();
    };

    let Some(style) = Style::from_path(&style) else {
        return not_found(&app, "unknown style; use color or mono");
    };
    let requested = raw.as_str();
    let raw = [".svg", ".png", ".webp"]
        .iter()
        .find_map(|ext| requested.strip_suffix(ext))
        .unwrap_or(requested);
    let if_none_match = headers.get(IF_NONE_MATCH).cloned();

    let policy = &app.cfg.policy;
    let normalized = normalize(raw, policy.collapse_private_suffixes, &policy.deny_suffixes);
    let own = match &normalized {
        Some(n) => app.store.is_override(&n.host).then(|| n.host.clone()),
        None => crate::domain::host_of(raw).filter(|host| app.store.is_override(host)),
    };
    let normalized = match own {
        Some(host) => Some(Normalized {
            registrable: host.clone(),
            host,
        }),
        None => normalized,
    };
    let site = normalized.as_ref().map(|n| app.site_of(n));
    let (Some(n), Some(site)) = (normalized, site) else {
        let req = Req {
            name: raw
                .chars()
                .take(MAX_INPUT_LEN)
                .collect::<String>()
                .to_lowercase(),
            valid: false,
            style,
            plate,
            if_none_match,
            nested: headers.contains_key(H_FETCH),
            gzip: accepts_gzip(&headers),
            private: is_private(&app, &headers, &uri),
        };
        return fallback(&app, &req, FallbackReason::InvalidDomain);
    };
    if requested != site || uri.query().is_some() || trailing_slash {
        return redirect_to_canonical(&app, style, &site, plate).await;
    }
    let req = Req {
        name: site,
        valid: true,
        style,
        plate,
        if_none_match,
        nested: headers.contains_key(H_FETCH),
        gzip: accepts_gzip(&headers),
        private: is_private(&app, &headers, &uri),
    };
    let domain = &req.name;
    if !app.store.is_override(domain) && app.policy.is_blocked(&n.host, &n.registrable) {
        return fallback(&app, &req, FallbackReason::Blocklisted);
    }

    serve_key(&app, &req, client).await
}

async fn serve_key(app: &Arc<App>, req: &Req, client: ClientKey) -> Response {
    let domain = &req.name;
    let known = app.store.meta(domain).await;
    let known = known.filter(|m| req.nested || req.private || !app.is_incomplete(m));
    if known.is_none()
        && req.private
        && let Some(meta) = app.stand_in(domain).await
    {
        let stale = app.is_stale(&meta) || App::needs_refresh(&meta);
        let mut r = serve_meta(app, req, &meta, Source::Cache, stale).await;
        no_store(r.headers_mut());
        return r;
    }
    if let Some(meta) = known {
        let stale =
            !app.store.seed_only(domain) && (app.is_stale(&meta) || App::needs_refresh(&meta));
        if stale && !req.nested && !req.private && app.limiter.escalate(client) {
            let _ = app.queue.push(domain, client);
        }
        return serve_meta(app, req, &meta, Source::Cache, stale).await;
    }

    if req.nested {
        return plain(StatusCode::NOT_FOUND, "not cached");
    }
    if req.private {
        return fallback(app, req, FallbackReason::NotCached);
    }
    if !app.limiter.escalate(client) {
        inc(&app.stats.rate_limited);
        return rate_limited();
    }
    match app.queue.push(domain, client) {
        Enqueue::Rejected => fallback(app, req, FallbackReason::Overloaded),
        Enqueue::Pending(mut rx) => {
            let wait = Duration::from_millis(app.cfg.fetch.wait_ms);
            if !wait.is_zero()
                && tokio::time::timeout(wait, rx.wait_for(|done| *done))
                    .await
                    .is_ok()
                && let Some(meta) = app.store.meta(domain).await
            {
                if !app.is_incomplete(&meta) {
                    return serve_meta(app, req, &meta, Source::Origin, false).await;
                }
                let _ = app.queue.push(domain, client);
            }
            fallback(app, req, FallbackReason::Queued)
        }
    }
}

async fn catalog_icon(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    Path((style, id, slug)): Path<(String, String, String)>,
) -> Response {
    if app.slugs.find(&id).is_none()
        && let Some(plate) = Plate::auto(&slug)
    {
        return serve_icon(app, peer, headers, uri, style, id, false, Some(plate)).await;
    }
    serve_catalog(app, peer, headers, uri, style, id, slug, None).await
}

#[allow(clippy::too_many_arguments)]
async fn serve_catalog(
    app: Arc<App>,
    peer: SocketAddr,
    headers: HeaderMap,
    uri: Uri,
    style: String,
    id: String,
    slug: String,
    plate: Option<Plate>,
) -> Response {
    inc(&app.stats.requests);
    let Some(client) = admit(&app, peer, &headers) else {
        return rate_limited();
    };
    let Some(style) = Style::from_path(&style) else {
        return not_found(&app, "unknown style; use color or mono");
    };
    let Some(catalog) = app.slugs.find(&id) else {
        return not_found(&app, "unknown catalog");
    };
    let wanted = slug
        .strip_suffix(".svg")
        .unwrap_or(&slug)
        .to_ascii_lowercase();
    if !crate::slugs::is_slug(&wanted) {
        return not_found(&app, "unknown icon");
    }
    if wanted != slug || uri.query().is_some() {
        let suffix = plate.map_or("", Plate::suffix);
        let location = format!("/{}/{id}/{wanted}{suffix}", style.as_str());
        let key = crate::slugs::key(&id, &wanted);
        return redirect(
            StatusCode::MOVED_PERMANENTLY,
            &location,
            &app.profiles.canonical,
            style,
            &key,
        );
    }
    if !catalog.is_loaded() {
        let mut r = plain(StatusCode::SERVICE_UNAVAILABLE, "catalog is loading");
        r.headers_mut()
            .insert(RETRY_AFTER, HeaderValue::from_static("5"));
        return r;
    }
    if !catalog.contains(&wanted) {
        return not_found(&app, "unknown icon");
    }
    let req = Req {
        name: crate::slugs::key(&id, &wanted),
        valid: true,
        style,
        plate,
        if_none_match: headers.get(IF_NONE_MATCH).cloned(),
        nested: headers.contains_key(H_FETCH),
        gzip: accepts_gzip(&headers),
        private: is_private(&app, &headers, &uri),
    };
    serve_key(&app, &req, client).await
}

fn json(body: bytes::Bytes, cache: &'static str) -> Response {
    let mut r = Response::new(Body::from(body));
    r.headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    r.headers_mut()
        .insert(CACHE_CONTROL, HeaderValue::from_static(cache));
    r
}

async fn stats(State(app): State<Arc<App>>) -> Response {
    let body = serde_json::json!({
        "instance": app.instance,
        "started_at": app.started_at,
        "icons": app.stats.requests.load(std::sync::atomic::Ordering::Relaxed),
    });
    let mut r = json(bytes::Bytes::from(body.to_string()), "no-store");
    r.headers_mut().insert(
        HeaderName::from_static(H_CDN_CACHE_CONTROL),
        HeaderValue::from_static("no-store"),
    );
    r
}

async fn catalogs_index(State(app): State<Arc<App>>) -> Response {
    json(app.slugs.summaries(), "public, max-age=300")
}

async fn catalog_listing(State(app): State<Arc<App>>, Path(file): Path<String>) -> Response {
    let Some(catalog) = file.strip_suffix(".json").and_then(|id| app.slugs.find(id)) else {
        return plain(StatusCode::NOT_FOUND, "unknown catalog");
    };
    if !catalog.is_loaded() {
        let mut r = plain(StatusCode::SERVICE_UNAVAILABLE, "catalog is loading");
        r.headers_mut()
            .insert(RETRY_AFTER, HeaderValue::from_static("5"));
        return r;
    }
    json(
        catalog.listing(),
        "public, max-age=3600, stale-while-revalidate=86400",
    )
}

#[derive(Clone, Copy)]
struct Shown {
    slot: Slot,
    vector: &'static str,
    mono_source: Option<&'static str>,
}

async fn serve_meta(app: &App, req: &Req, meta: &Meta, source: Source, stale: bool) -> Response {
    if let Some(r) = status_reason(meta.status) {
        return fallback(app, req, r);
    }
    let shown = match req.style {
        Style::Mono => meta.mono.map(|origin| Shown {
            slot: Slot::Mono,
            vector: origin.as_str(),
            mono_source: meta.mono_source.map(MonoSource::as_str),
        }),
        Style::Color => meta.color.map(|origin| Shown {
            slot: Slot::Color,
            vector: origin.as_str(),
            mono_source: None,
        }),
    };
    let Some(shown) = shown else {
        let reason = if stale && req.private {
            FallbackReason::NotCached
        } else if stale {
            FallbackReason::Queued
        } else if req.style == Style::Mono {
            FallbackReason::NoMonochrome
        } else {
            FallbackReason::NotFound
        };
        return fallback(app, req, reason);
    };
    let out = Out {
        source,
        domain: None,
        palette: &[],
        upstream: meta.upstream.as_deref(),
        provenance: meta.provenance.map(Provenance::as_str),
        license: meta.license.as_deref(),
        style: req.style,
        shown: Some(shown),
        reason: None,
        stale,
    };

    match app.store.image(meta, shown.slot).await {
        Some(icon) => {
            inc(&app.stats.served_cache);
            let out = Out {
                domain: icon.domain.clone(),
                palette: &icon.palette,
                ..out
            };
            let profile = if App::needs_refresh(meta) {
                &app.profiles.fallback_transient
            } else {
                &app.profiles.icon
            };
            image(&icon, req, profile, &out, Some(&app.store.plated))
        }
        None => {
            tracing::warn!(
                domain = meta.domain,
                "meta present but image missing; refetching"
            );
            let reason = if req.private {
                FallbackReason::NotCached
            } else {
                FallbackReason::Queued
            };
            fallback(app, req, reason)
        }
    }
}

fn status_reason(status: Status) -> Option<FallbackReason> {
    match status {
        Status::Ok => None,
        Status::NotFound => Some(FallbackReason::NotFound),
        Status::FetchFailed => Some(FallbackReason::FetchFailed),
        Status::TooNew => Some(FallbackReason::DomainTooNew),
        Status::Blocked => Some(FallbackReason::DnsBlocked),
    }
}

fn admit(app: &App, peer: SocketAddr, headers: &HeaderMap) -> Option<ClientKey> {
    let client = app.keyer.key(app.keyer.client_ip(peer.ip(), headers));
    if app.limiter.admit(client) {
        return Some(client);
    }
    inc(&app.stats.rate_limited);
    None
}

fn rate_limited() -> Response {
    let mut r = plain(StatusCode::TOO_MANY_REQUESTS, "rate limited");
    r.headers_mut()
        .insert(RETRY_AFTER, HeaderValue::from_static("1"));
    r
}

async fn redirect_to_canonical(
    app: &App,
    style: Style,
    domain: &str,
    plate: Option<Plate>,
) -> Response {
    inc(&app.stats.canonical_redirects);
    let suffix = plate.map_or("", Plate::suffix);
    let location = format!("/{}/{domain}{suffix}", style.as_str());
    redirect(
        StatusCode::MOVED_PERMANENTLY,
        &location,
        &app.profiles.canonical,
        style,
        domain,
    )
}

fn redirect(
    status: StatusCode,
    location: &str,
    profile: &CacheHeaders,
    style: Style,
    domain: &str,
) -> Response {
    let Ok(loc) = HeaderValue::from_str(location) else {
        return plain(StatusCode::BAD_REQUEST, "bad domain");
    };
    let mut r = Response::new(Body::empty());
    *r.status_mut() = status;
    r.headers_mut().insert(LOCATION, loc);
    let out = Out {
        source: Source::Cache,
        domain: HeaderValue::from_str(domain).ok(),
        palette: &[],
        upstream: None,
        provenance: None,
        license: None,
        style,
        shown: None,
        reason: None,
        stale: false,
    };
    decorate(&mut r, profile, &out);
    r
}

fn fallback(app: &App, req: &Req, reason: FallbackReason) -> Response {
    if req.nested {
        return plain(StatusCode::NOT_FOUND, "no icon");
    }
    app.stats.fallback(reason);
    let profile = if reason.is_transient() {
        &app.profiles.fallback_transient
    } else {
        &app.profiles.fallback_stable
    };
    let mono = req.style == Style::Mono;
    let shown = Shown {
        slot: if mono { Slot::Mono } else { Slot::Color },
        vector: "generated",
        mono_source: mono.then_some("generated"),
    };
    let icon = if reason.blocked_by().is_some() {
        app.warning_icon(req.style)
    } else {
        app.identicon(&req.name, req.style)
    };
    let out = Out {
        source: Source::Generated,
        domain: if req.valid {
            HeaderValue::from_str(&req.name).ok()
        } else {
            None
        },
        palette: &icon.palette,
        upstream: None,
        provenance: None,
        license: None,
        style: req.style,
        shown: Some(shown),
        reason: Some(reason),
        stale: false,
    };
    let etag = icon
        .etag
        .as_ref()
        .and_then(|e| e.to_str().ok())
        .and_then(|e| {
            HeaderValue::from_str(&format!("\"{}-{}\"", e.trim_matches('"'), reason.as_str())).ok()
        });
    let icon = icon.derived(icon.raw(), etag);
    let mut r = image(&icon, req, profile, &out, None);
    if req.private {
        no_store(r.headers_mut());
    }
    r
}

fn no_store(h: &mut HeaderMap) {
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    h.insert(
        HeaderName::from_static(H_CDN_CACHE_CONTROL),
        HeaderValue::from_static("no-store"),
    );
}

fn is_private(app: &App, headers: &HeaderMap, uri: &Uri) -> bool {
    let asked = headers
        .get(H_PRIVATE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| {
            !matches!(
                v.trim().to_ascii_lowercase().as_str(),
                "" | "0" | "false" | "off" | "no"
            )
        });
    if asked {
        return true;
    }
    let hosts = &app.cfg.server.private_hosts;
    !hosts.is_empty()
        && request_host(headers, uri)
            .is_some_and(|h| hosts.iter().any(|p| p.eq_ignore_ascii_case(&h)))
}

fn request_host(headers: &HeaderMap, uri: &Uri) -> Option<String> {
    uri.host()
        .map(str::to_string)
        .or_else(|| {
            let h = headers.get(http::header::HOST)?.to_str().ok()?;
            Some(
                h.rsplit_once(':')
                    .filter(|(_, port)| port.bytes().all(|b| b.is_ascii_digit()))
                    .map_or(h, |(name, _)| name)
                    .to_string(),
            )
        })
        .map(|h| h.trim_end_matches('.').to_ascii_lowercase())
}

struct Out<'a> {
    source: Source,
    domain: Option<HeaderValue>,
    palette: &'a [(HeaderName, HeaderValue)],
    upstream: Option<&'a str>,
    provenance: Option<&'static str>,
    license: Option<&'a str>,
    style: Style,
    shown: Option<Shown>,
    reason: Option<FallbackReason>,
    stale: bool,
}

pub(crate) fn accepts(headers: &HeaderMap, name: HeaderName, wanted: &str) -> bool {
    headers
        .get_all(name)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .any(|token| {
            let mut parts = token.split(';');
            let value = parts.next().unwrap_or_default().trim();
            let refused = parts.any(|p| {
                p.trim()
                    .strip_prefix("q=")
                    .and_then(|q| q.trim().parse::<f32>().ok())
                    .is_some_and(|q| q == 0.0)
            });
            value.eq_ignore_ascii_case(wanted) && !refused
        })
}

pub(crate) fn accepts_gzip(headers: &HeaderMap) -> bool {
    accepts(headers, ACCEPT_ENCODING, "gzip") || accepts(headers, ACCEPT_ENCODING, "*")
}

fn image(
    icon: &Icon,
    req: &Req,
    profile: &CacheHeaders,
    out: &Out<'_>,
    plates: Option<&crate::store::IconCache>,
) -> Response {
    if let Some(plate) = req.plate {
        let etag = icon
            .etag
            .as_ref()
            .and_then(|e| e.to_str().ok())
            .and_then(|e| {
                let base = e.trim_matches('"');
                let suffix = plate.suffix().replace('/', "-");
                HeaderValue::from_str(&format!("\"{base}-{}{suffix}\"", icon.palette_tag)).ok()
            });
        let compose = || {
            crate::plate::compose(
                &icon.raw(),
                plate,
                req.style,
                &icon.palette,
                icon.frame(req.style),
            )
            .map(|data| Arc::new(icon.derived(data.into(), etag.clone())))
        };
        let plated = match (plates, &etag) {
            (Some(cache), Some(e)) => {
                let key = format!("{}{}", req.style.as_str(), e.to_str().unwrap_or_default());
                match cache.get(&key) {
                    Some(hit) => Some(hit),
                    None => compose().inspect(|p| cache.insert(key, p.clone())),
                }
            }
            _ => compose(),
        };
        if let Some(plated) = plated {
            return image(
                &plated,
                &Req {
                    plate: None,
                    ..req.clone()
                },
                profile,
                out,
                None,
            );
        }
    }
    let (body, etag, encoded) = match (icon.gzip(), req.gzip) {
        (Some(gz), true) => (gz.clone(), icon.gzip_etag(), true),
        _ => (icon.raw(), icon.etag.clone(), false),
    };
    let not_modified = match (&etag, &req.if_none_match) {
        (Some(e), Some(inm)) => match (inm.to_str(), e.to_str()) {
            (Ok(inm), Ok(e)) => etag_matches(inm, e),
            _ => false,
        },
        _ => false,
    };
    let mut r = if not_modified {
        let mut r = Response::new(Body::empty());
        *r.status_mut() = StatusCode::NOT_MODIFIED;
        r
    } else {
        let mut r = Response::new(Body::from(body));
        r.headers_mut()
            .insert(CONTENT_TYPE, HeaderValue::from_static(SVG_MIME));
        if encoded {
            r.headers_mut()
                .insert(CONTENT_ENCODING, HeaderValue::from_static("gzip"));
        }
        r
    };
    if icon.gzipped {
        r.headers_mut()
            .insert(VARY, HeaderValue::from_static("accept-encoding"));
    }
    if let Some(e) = etag {
        r.headers_mut().insert(ETAG, e);
    }
    decorate(&mut r, profile, out);
    r
}

fn decorate(r: &mut Response, profile: &CacheHeaders, out: &Out<'_>) {
    let h = r.headers_mut();
    let name = HeaderName::from_static;
    profile.apply(h);
    h.insert(
        name(H_SOURCE),
        HeaderValue::from_static(out.source.as_str()),
    );
    h.insert(name(H_STYLE), HeaderValue::from_static(out.style.as_str()));
    if let Some(v) = &out.domain {
        h.insert(name(H_DOMAIN), v.clone());
    }
    for (k, v) in out.palette {
        h.insert(k.clone(), v.clone());
    }
    if let Some(shown) = out.shown {
        h.insert(name(H_VECTOR), HeaderValue::from_static(shown.vector));
        if let Some(v) = out.upstream.and_then(|u| HeaderValue::from_str(u).ok()) {
            h.insert(name(H_UPSTREAM), v);
        }
        if let Some(p) = out.provenance {
            h.insert(name(H_PROVENANCE), HeaderValue::from_static(p));
        }
        if let Some(v) = out.license.and_then(|l| HeaderValue::from_str(l).ok()) {
            h.insert(name(H_LICENSE), v);
        }
        if let Some(src) = shown.mono_source {
            h.insert(name(H_MONO_SOURCE), HeaderValue::from_static(src));
        }
    }
    if let Some(reason) = out.reason {
        h.insert(name(H_FALLBACK), HeaderValue::from_static("true"));
        h.insert(name(H_REASON), HeaderValue::from_static(reason.as_str()));
        if let Some(by) = reason.blocked_by() {
            h.insert(name(H_BLOCKED), HeaderValue::from_static(by));
        }
    }
    if out.stale {
        h.insert(name(H_STALE), HeaderValue::from_static("true"));
    }
}

pub(crate) fn etag_matches(if_none_match: &str, etag: &str) -> bool {
    let bare = etag.trim_start_matches("W/");
    if_none_match
        .split(',')
        .map(str::trim)
        .any(|t| t == "*" || t.trim_start_matches("W/") == bare)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_etags() {
        assert!(etag_matches("\"abc\"", "\"abc\""));
        assert!(etag_matches("W/\"abc\", \"def\"", "\"abc\""));
        assert!(etag_matches("*", "\"abc\""));
        assert!(!etag_matches("\"abd\"", "\"abc\""));
    }
}

#[cfg(test)]
mod routing_tests {
    use super::*;
    use crate::config::{Config, SandboxMode};
    use tower::ServiceExt;

    fn app() -> Arc<App> {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        App::new(cfg).unwrap()
    }

    async fn get(app: &Arc<App>, path: &str) -> Response {
        let mut req = http::Request::builder()
            .uri(path)
            .body(Body::empty())
            .unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        router(app.clone()).oneshot(req).await.unwrap()
    }

    fn location(r: &Response) -> &str {
        r.headers()
            .get(LOCATION)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
    }

    #[tokio::test]
    async fn serves_a_pointer_at_the_root() {
        let app = app();
        let r = get(&app, "/").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), "application/json");
        let etag = r.headers().get(ETAG).unwrap().clone();
        let mut req = http::Request::builder()
            .uri("/")
            .header(IF_NONE_MATCH, etag)
            .body(Body::empty())
            .unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        let r = router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(r.status(), StatusCode::NOT_MODIFIED);
        let root = json_of(&app, "/").await;
        assert_eq!(root["docs"], format!("{}/", crate::site::DOCS));
        for path in ["/favicon.svg", "/og.png", "/fonts/archivo.woff2"] {
            assert_eq!(
                get(&app, path).await.status(),
                StatusCode::NOT_FOUND,
                "{path}"
            );
        }
    }

    const BROWSER: (&str, &str) = (
        "accept",
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    );

    fn app_without_studio() -> Arc<App> {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        App::with_studio(cfg, None).unwrap()
    }

    fn app_with_studio() -> Arc<App> {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        App::with_studio(cfg, Some(crate::studio::tests::fake())).unwrap()
    }

    async fn bytes_of(r: Response) -> bytes::Bytes {
        axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn serves_the_studio_to_browsers_and_the_pointer_to_clients() {
        let app = app_with_studio();
        let studio = crate::studio::tests::fake();
        for (encoding, sent, body) in [
            ("gzip, deflate, br", Some("br"), studio.html_br),
            ("gzip, deflate", Some("gzip"), studio.html_gz),
            ("br;q=0, gzip", Some("gzip"), studio.html_gz),
            ("identity", None, crate::studio::tests::HTML.as_bytes()),
        ] {
            let r = get_with(&app, "/", &[BROWSER, ("accept-encoding", encoding)]).await;
            assert_eq!(r.status(), StatusCode::OK);
            let h = r.headers().clone();
            assert_eq!(h.get(CONTENT_TYPE).unwrap(), "text/html; charset=utf-8");
            assert_eq!(
                h.get(CONTENT_ENCODING).map(|v| v.to_str().unwrap()),
                sent,
                "{encoding}"
            );
            assert_eq!(h.get(VARY).unwrap(), "accept, accept-encoding");
            assert_eq!(h.get("link").unwrap(), crate::site::LINKS);
            assert_eq!(h.get(CACHE_CONTROL).unwrap(), "no-cache");
            assert_eq!(h.get("x-robots-tag").unwrap(), "noindex");
            let csp = h.get(CONTENT_SECURITY_POLICY).unwrap().to_str().unwrap();
            assert!(csp.contains("script-src 'sha256-c2NyaXB0';"), "{csp}");
            assert!(!csp.contains("sandbox"), "{csp}");
            assert_eq!(bytes_of(r).await.as_ref(), body, "{encoding}");

            let etag = h.get(ETAG).unwrap().to_str().unwrap();
            let r = get_with(
                &app,
                "/",
                &[
                    BROWSER,
                    ("accept-encoding", encoding),
                    ("if-none-match", etag),
                ],
            )
            .await;
            assert_eq!(r.status(), StatusCode::NOT_MODIFIED, "{encoding}");
            assert!(bytes_of(r).await.is_empty());
        }
        for accept in ["*/*", "application/json", "text/html;q=0, */*"] {
            let r = get_with(&app, "/", &[("accept", accept)]).await;
            assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), "application/json");
            assert_eq!(r.headers().get(VARY).unwrap(), "accept", "{accept}");
            assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-cache");
        }
    }

    #[tokio::test]
    async fn sends_browsers_with_a_query_to_the_plain_page() {
        let app = app_with_studio();
        for path in ["/?utm_source=x&fbclid=1", "/?", "/?d=//evil.example"] {
            let r = get_with(&app, path, &[BROWSER]).await;
            assert_eq!(r.status(), StatusCode::FOUND, "{path}");
            assert_eq!(location(&r), "/", "{path}");
            assert_eq!(r.headers().get(VARY).unwrap(), "accept");
            assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-cache");
            let r = get_with(&app, path, &[("accept", "*/*")]).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
        }
    }

    #[tokio::test]
    async fn a_link_with_a_query_opens_without_a_studio_and_stays_out_of_the_cdn() {
        for app in [app_without_studio(), app_with_studio()] {
            let r = get_with(&app, "/?utm_source=x", &[BROWSER]).await;
            assert_eq!(r.status(), StatusCode::FOUND);
            assert_eq!(location(&r), "/");
            assert_eq!(r.headers().get(H_CDN_CACHE_CONTROL).unwrap(), "no-store");
            for path in ["/", "/?utm_source=x"] {
                let r = get_with(&app, path, &[("accept", "*/*")]).await;
                assert_eq!(r.status(), StatusCode::OK, "{path}");
                let h = r.headers();
                assert_eq!(h.get(CONTENT_TYPE).unwrap(), "application/json");
                assert_eq!(h.get(H_CDN_CACHE_CONTROL).unwrap(), "no-store", "{path}");
                assert_eq!(h.get(VARY).unwrap(), "accept", "{path}");
            }
        }
    }

    #[tokio::test]
    async fn favicons_page_has_a_built_in_icon_that_nothing_replaces() {
        let app = app();
        let hostile = crate::store::Meta::new(crate::overrides::OWN_DOMAIN, Status::Ok);
        app.store
            .put(hostile, vec![(Slot::Color, b"<svg/>".to_vec())])
            .await;
        for path in [
            "/color/favicons.page",
            "/mono/favicons.page",
            "/mono/favicons.page/superellipse",
        ] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            assert_eq!(r.headers().get("x-icon-source").unwrap(), "cache");
            for absent in ["x-icon-fallback", "x-icon-stale"] {
                assert!(r.headers().get(absent).is_none(), "{path} {absent}");
            }
            let svg = String::from_utf8(bytes_of(r).await.to_vec()).unwrap();
            assert!(svg.starts_with("<svg xmlns"), "{path}: {svg}");
            let themed = svg.contains("prefers-color-scheme:dark");
            assert_eq!(themed, path.ends_with("superellipse"), "{path}");
        }
        let r = get(&app, "/color/www.favicons.page").await;
        assert_eq!(location(&r), "/color/favicons.page");
    }

    async fn app_with_overrides(files: &[(&str, &[u8])]) -> Arc<App> {
        let dir = crate::overrides::tests::folder(files);
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.overrides.dir = dir.to_str().unwrap().into();
        let mut app = App::new(cfg).unwrap();
        app.load_overrides().await.unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        app
    }

    const RED: &[u8] = b"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><path fill='#e01020' d='M4 0l4 8H0z'/></svg>";

    #[tokio::test]
    async fn serves_icons_from_the_overrides_folder() {
        let app = app_with_overrides(&[
            ("example.com.svg", RED),
            ("wiki.example.com.svg", RED),
            ("nas.home.lan.svg", RED),
            ("nas.home.lan.mono.svg", RED),
        ])
        .await;
        for path in [
            "/color/example.com",
            "/mono/example.com/rounded",
            "/color/wiki.example.com",
            "/color/nas.home.lan",
            "/mono/nas.home.lan/superellipse/dark",
        ] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            let h = r.headers();
            assert_eq!(h.get("x-icon-provenance").unwrap(), "override", "{path}");
            assert!(h.get("x-icon-accent").is_some(), "{path}");
            assert!(h.get("x-icon-fallback").is_none(), "{path}");
            assert!(h.get("x-icon-stale").is_none(), "{path}");
        }
        for (path, target) in [
            ("/color/www.example.com", "/color/example.com"),
            ("/color/WIKI.example.com", "/color/wiki.example.com"),
            ("/color/NAS.home.lan/rounded", "/color/nas.home.lan/rounded"),
            ("/color/nas.home.lan?v=1", "/color/nas.home.lan"),
        ] {
            assert_eq!(location(&get(&app, path).await), target, "{path}");
        }
        let r = get(&app, "/color/other.home.lan").await;
        assert_eq!(
            r.headers().get("x-icon-fallback-reason").unwrap(),
            "invalid-domain"
        );
        let r = get(&app, "/mono/nas.home.lan").await;
        assert_eq!(r.headers().get("x-icon-mono-source").unwrap(), "mask-icon");
        let r = get(&app, "/mono/example.com").await;
        assert_eq!(r.headers().get("x-icon-mono-source").unwrap(), "derived");
    }

    #[tokio::test]
    async fn a_broken_override_is_skipped_and_the_built_in_one_can_be_replaced() {
        let app = app_with_overrides(&[
            ("broken.com.svg", b"<svg"),
            ("lonely.com.mono.svg", RED),
            ("favicons.page.svg", RED),
        ])
        .await;
        assert!(!app.store.is_override("broken.com"));
        assert!(!app.store.is_override("lonely.com"));
        let svg = bytes_of(get(&app, "/color/favicons.page").await).await;
        assert!(std::str::from_utf8(&svg).unwrap().contains("#e01020"));
    }

    #[tokio::test]
    async fn overrides_never_ask_for_a_refresh_and_keep_the_svg_limit() {
        let mut big = RED.to_vec();
        big.resize(300 * 1024, b' ');
        let app = app_with_overrides(&[("example.com.svg", RED), ("big.com.svg", &big)]).await;
        assert!(!app.store.is_override("big.com"));
        let mut meta = (*app.store.meta("example.com").await.unwrap()).clone();
        assert!(meta.palette.is_some());
        meta.palette = None;
        assert!(!App::needs_refresh(&meta));
        meta.source = None;
        assert!(App::needs_refresh(&meta));
    }

    #[tokio::test]
    async fn only_a_server_with_overrides_waits_for_the_render_server() {
        let short = std::time::Duration::from_millis(300);
        for (files, starts) in [(vec![], true), (vec![("example.com.svg", RED)], false)] {
            let dir = crate::overrides::tests::folder(&files);
            let mut cfg = Config::default();
            cfg.render.sandbox = SandboxMode::Socket;
            cfg.render.socket_path = dir.join(".none.sock");
            cfg.overrides.dir = dir.to_str().unwrap().into();
            let mut app = App::new(cfg).unwrap();
            let loaded = tokio::time::timeout(short, app.load_overrides()).await;
            assert_eq!(matches!(loaded, Ok(Ok(()))), starts);
            std::fs::remove_dir_all(dir).unwrap();
        }
        let gone = crate::sandbox::Renderer::Socket {
            path: std::path::PathBuf::from("/none.sock").into(),
        };
        assert!(gone.wait_ready(short).await.is_err());
    }

    #[tokio::test]
    async fn an_override_wins_over_a_blocklist() {
        let list = crate::overrides::tests::folder(&[(
            "list.txt",
            b"example.com\nblocked.com\n".as_slice(),
        )]);
        let dir = crate::overrides::tests::folder(&[("example.com.svg", RED)]);
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.policy.blocklists = vec![list.join("list.txt").to_str().unwrap().into()];
        cfg.overrides.dir = dir.to_str().unwrap().into();
        let mut app = App::new(cfg).unwrap();
        app.load_overrides().await.unwrap();
        app.policy.reload(&app.list_client_ref()).await;
        let r = get(&app, "/color/blocked.com").await;
        assert_eq!(
            r.headers().get("x-icon-fallback-reason").unwrap(),
            "blocklisted"
        );
        let r = get(&app, "/color/example.com").await;
        assert!(r.headers().get("x-icon-fallback").is_none());
        for used in [list, dir] {
            std::fs::remove_dir_all(used).unwrap();
        }
    }

    #[tokio::test]
    async fn lets_other_origins_read_headers_and_timings() {
        let app = app();
        let r = get(&app, "/color/example.com").await;
        let h = r.headers();
        assert_eq!(h.get(ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(), "*");
        assert_eq!(h.get("timing-allow-origin").unwrap(), "*");
        assert!(
            h.get("server-timing")
                .unwrap()
                .to_str()
                .unwrap()
                .starts_with("app;dur=")
        );
        let exposed = h
            .get(ACCESS_CONTROL_EXPOSE_HEADERS)
            .unwrap()
            .to_str()
            .unwrap();
        for name in [
            "server-timing",
            "etag",
            "x-icon-light-plate",
            "cdn-cache-control",
        ] {
            assert!(exposed.contains(name), "{name}");
        }

        let mut req = http::Request::builder()
            .method(http::Method::OPTIONS)
            .uri("/color/example.com")
            .header("origin", "https://mail.example.org")
            .header("access-control-request-method", "GET")
            .header("access-control-request-headers", "if-none-match")
            .body(Body::empty())
            .unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        let r = router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(r.status(), StatusCode::NO_CONTENT);
        let h = r.headers();
        assert_eq!(h.get(ACCESS_CONTROL_ALLOW_ORIGIN).unwrap(), "*");
        assert!(
            h.get(ACCESS_CONTROL_ALLOW_METHODS)
                .unwrap()
                .to_str()
                .unwrap()
                .contains("GET")
        );
        assert_eq!(h.get(ACCESS_CONTROL_ALLOW_HEADERS).unwrap(), "*");
    }

    #[tokio::test]
    async fn only_a_404_that_is_the_same_for_everyone_is_cached() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.catalogs = vec![crate::slugs::tests::cfg()];
        let app = App::new(cfg).unwrap();
        app.slugs
            .get("selfhst")
            .unwrap()
            .load(crate::slugs::tests::INDEX.as_bytes());
        let cached = Some("public, max-age=300");
        for (path, nested, browser) in [
            ("/purple/example.com", false, cached),
            ("/purple/selfhst/jellyfin", false, cached),
            ("/color/example.com/hexagon/dark", false, cached),
            ("/color/selfhst/jellyfin/hexagon", false, cached),
            ("/color/selfhst/jellyfin/hexagon/dark", false, cached),
            ("/color/nope/jellyfin", false, cached),
            ("/color/selfhst/missing", false, cached),
            ("/color/selfhst/missing", true, cached),
            ("/color/a/b/c/d/e", false, cached),
            ("/color/example.com", true, None),
            ("/color/selfhst/jellyfin", true, None),
            ("/nothing", false, None),
            ("/purple/a/b/c/d/e", false, None),
        ] {
            let headers: &[(&str, &str)] = if nested { &[(H_FETCH, "1")] } else { &[] };
            let r = get_with(&app, path, headers).await;
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{path}");
            let h = r.headers();
            assert_eq!(
                h.get(CACHE_CONTROL).unwrap(),
                browser.unwrap_or("no-store"),
                "{path}"
            );
            let cdn = h.get(H_CDN_CACHE_CONTROL).map(|v| v.to_str().unwrap());
            assert_eq!(cdn, browser.map(|_| "public, max-age=600"), "{path}");
        }
        let r = get(&app, "/color/selfhst/jellyfin").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(
            r.headers().get(CACHE_CONTROL).unwrap(),
            "public, max-age=10"
        );
    }

    #[tokio::test]
    async fn nested_fetches_never_queue_or_get_fallbacks() {
        let app = app();
        let mut req = http::Request::builder()
            .uri("/color/example.com")
            .header(H_FETCH, "1")
            .body(Body::empty())
            .unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        let r = router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(r.status(), StatusCode::NOT_FOUND);
        assert_eq!(app.queue.len(), 0);
        assert_eq!(
            get(&app, "/color/example.com").await.status(),
            StatusCode::OK
        );
        assert_eq!(app.queue.len(), 1);
    }

    async fn json_of(app: &Arc<App>, path: &str) -> serde_json::Value {
        let r = get(app, path).await;
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    #[tokio::test]
    async fn openapi_matches_the_router() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.catalogs = vec![crate::slugs::tests::cfg()];
        let app = App::new(cfg).unwrap();
        app.slugs
            .get("selfhst")
            .unwrap()
            .load(crate::slugs::tests::INDEX.as_bytes());

        let spec = json_of(&app, "/openapi.json").await;
        assert_eq!(spec["openapi"], "3.1.0");
        assert_eq!(spec["info"]["version"], env!("CARGO_PKG_VERSION"));
        let mut paths: Vec<String> = spec["paths"].as_object().unwrap().keys().cloned().collect();
        paths.sort();
        let mut expected = vec![
            "/",
            "/catalogs.json",
            "/catalogs/{file}",
            "/healthz",
            "/llms.txt",
            "/openapi.json",
            "/robots.txt",
            "/sitemap.xml",
            "/.well-known/security.txt",
            "/.well-known/api-catalog",
            "/{style}/{catalog}/{slug}",
            "/{style}/{catalog}/{slug}/{shape}",
            "/{style}/{catalog}/{slug}/{shape}/{theme}",
            "/{style}/{domain}",
            "/{style}/{domain}/{shape}",
            "/{style}/{domain}/{shape}/{theme}",
        ];
        expected.sort();
        assert_eq!(paths, expected);

        for path in &paths {
            let concrete = path
                .replace("{style}", "color")
                .replace("{domain}", "example.com")
                .replace("{catalog}", "selfhst")
                .replace("{slug}", "jellyfin")
                .replace("{shape}", "superellipse")
                .replace("{theme}", "dark")
                .replace("{file}", "selfhst.json");
            let status = get(&app, &concrete).await.status();
            assert!(status.is_success(), "{concrete}: {status}");
        }

        let catalog = &spec["paths"]["/{style}/{catalog}/{slug}"]["get"]["parameters"][1];
        assert_eq!(catalog["schema"]["enum"][0], "selfhst");
        let reasons = &spec["components"]["responses"]["Icon"]["headers"]["X-Icon-Fallback-Reason"]
            ["schema"]["enum"];
        assert_eq!(reasons.as_array().unwrap().len(), FallbackReason::ALL.len());

        let plain = App::new(Config::default()).unwrap();
        let spec = json_of(&plain, "/openapi.json").await;
        assert!(spec["paths"].get("/{style}/{catalog}/{slug}").is_none());
    }

    #[tokio::test]
    async fn serves_catalog_icons_by_slug() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.catalogs = vec![crate::slugs::tests::cfg()];
        let app = App::new(cfg).unwrap();

        let r = get(&app, "/color/selfhst/jellyfin").await;
        assert_eq!(r.status(), StatusCode::SERVICE_UNAVAILABLE);
        app.slugs
            .get("selfhst")
            .unwrap()
            .load(crate::slugs::tests::INDEX.as_bytes());

        let r = get(&app, "/color/selfhst/jellyfin").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), SVG_MIME);
        assert_eq!(r.headers().get(H_REASON).unwrap(), "queued");
        assert!(r.headers().get("x-icon-light-plate").is_some());

        let r = get(&app, "/mono/selfhst/Jellyfin.svg").await;
        assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(location(&r), "/mono/selfhst/jellyfin");

        let r = get(&app, "/color/selfhst/jellyfin/superellipse").await;
        assert_eq!(r.status(), StatusCode::OK);
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        assert!(String::from_utf8_lossy(&body).contains("prefers-color-scheme:dark"));

        let r = get(&app, "/color/selfhst/jellyfin/square/dark").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert!(String::from_utf8_lossy(&bytes_of(r).await).contains("M0 0h128v128H0Z"));

        let r = get(&app, "/mono/selfhst/Jellyfin/rounded").await;
        assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(location(&r), "/mono/selfhst/jellyfin/rounded");

        for path in [
            "/color/selfhst/missing",
            "/color/nope/jellyfin",
            "/purple/selfhst/jellyfin",
            "/color/selfhst/a.b",
            "/color/selfhst/square",
            "/color/selfhst/square/dark",
        ] {
            assert_eq!(
                get(&app, path).await.status(),
                StatusCode::NOT_FOUND,
                "{path}"
            );
        }

        let r = get(&app, "/catalogs.json").await;
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        let list: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(list[0]["id"], "selfhst");
        assert_eq!(list[0]["count"], 3);
        assert_eq!(list[0]["license"], "CC-BY-4.0");

        let r = get(&app, "/catalogs/selfhst.json").await;
        assert_eq!(r.status(), StatusCode::OK);
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        let listing: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(listing["items"].as_array().unwrap().len(), 3);
        assert_eq!(
            get(&app, "/catalogs/nope.json").await.status(),
            StatusCode::NOT_FOUND
        );
    }

    async fn get_with(app: &Arc<App>, path: &str, headers: &[(&str, &str)]) -> Response {
        let mut b = http::Request::builder().uri(path);
        for (k, v) in headers {
            b = b.header(*k, *v);
        }
        let mut req = b.body(Body::empty()).unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        router(app.clone()).oneshot(req).await.unwrap()
    }

    async fn metrics_of(app: &Arc<App>) -> String {
        let req = http::Request::get("/metrics").body(Body::empty()).unwrap();
        let r = admin_router(app.clone()).oneshot(req).await.unwrap();
        let kind = r.headers().get(CONTENT_TYPE).unwrap();
        assert_eq!(kind, "text/plain; version=0.0.4; charset=utf-8");
        let text = String::from_utf8(bytes_of(r).await.to_vec()).unwrap();
        crate::metrics::tests::assert_well_formed(&text);
        text
    }

    async fn responses(app: &Arc<App>) -> Vec<(String, u64)> {
        metrics_of(app)
            .await
            .lines()
            .filter_map(|l| {
                l.strip_prefix("favicons_responses_total{")?
                    .split_once("} ")
            })
            .map(|(labels, n)| (labels.to_string(), n.parse().unwrap()))
            .filter(|(_, n)| *n > 0)
            .collect()
    }

    #[tokio::test]
    async fn every_icon_request_is_counted_once_by_its_final_answer() {
        let etag = {
            let r = get(&app(), "/color/favicons.page").await;
            r.headers().get(ETAG).unwrap().to_str().unwrap().to_string()
        };
        for (path, headers, kind) in [
            ("/color/favicons.page", vec![], "icon"),
            ("/mono/favicons.page/circle", vec![], "icon"),
            ("/color/example.com", vec![], "fallback"),
            ("/color/not_a_domain", vec![], "fallback"),
            (
                "/color/favicons.page",
                vec![("if-none-match", etag.as_str())],
                "not_modified",
            ),
            ("/color/www.example.com", vec![], "redirect"),
            ("/color/example.com/", vec![], "redirect"),
            ("/colour/example.com", vec![], "not_found"),
            ("/wp-login.php", vec![], "not_found"),
            ("/a/b/c/d/e/f", vec![], "not_found"),
            ("/color/example.com/blob", vec![], "not_found"),
            (
                "/color/favicons.page",
                vec![("x-favicons-fetch", "1")],
                "nested",
            ),
            (
                "/color/example.com",
                vec![("x-favicons-fetch", "1")],
                "nested",
            ),
        ] {
            let app = app();
            get_with(&app, path, &headers).await;
            let expected = vec![(format!("kind=\"{kind}\",client=\"unknown\""), 1)];
            assert_eq!(responses(&app).await, expected, "{path}");
            let timed = format!("favicons_response_seconds_count{{kind=\"{kind}\"}} 1\n");
            assert!(metrics_of(&app).await.contains(&timed), "{path}");
        }
    }

    #[tokio::test]
    async fn refusals_before_the_handler_are_counted_too() {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.server.max_concurrent_requests = 0;
        let app = App::new(cfg).unwrap();
        get(&app, "/color/example.com").await;
        get(&app, "/").await;
        assert_eq!(
            responses(&app).await,
            [("kind=\"unavailable\",client=\"unknown\"".to_string(), 1)]
        );
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.fetch.wait_ms = 0;
        cfg.rate_limit.requests_per_second = 0.001;
        cfg.rate_limit.burst = 1.0;
        let app = App::new(cfg).unwrap();
        get(&app, "/color/example.com").await;
        get(&app, "/color/example.org").await;
        let counted = responses(&app).await;
        assert!(
            counted.contains(&("kind=\"rate_limited\",client=\"unknown\"".to_string(), 1)),
            "{counted:?}"
        );
    }

    #[tokio::test]
    async fn other_pages_and_preflights_are_not_icon_requests() {
        let app = app();
        for path in [
            "/",
            "/favicon.ico",
            "/robots.txt",
            "/sitemap.xml",
            "/llms.txt",
            "/openapi.json",
            "/catalogs.json",
            "/create",
            "/catalogs/selfhst.json",
            "/stats",
            "/healthz",
            "/.well-known/security.txt",
            "/.well-known/api-catalog",
        ] {
            get(&app, path).await;
        }
        let mut req = http::Request::options("/color/example.com")
            .body(Body::empty())
            .unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        router(app.clone()).oneshot(req).await.unwrap();
        assert_eq!(responses(&app).await, []);
    }

    #[tokio::test]
    async fn favicon_ico_is_the_own_icon() {
        let app = app();
        let r = get(&app, "/favicon.ico").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), "image/x-icon");
        assert_eq!(
            r.headers().get(CACHE_CONTROL).unwrap(),
            "public, max-age=86400"
        );
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        assert_eq!(body[..6], [0, 0, 1, 0, 3, 0]);
        assert_eq!([body[6], body[22], body[38]], [16, 32, 48]);
        let icon = image::load_from_memory(&body).unwrap().to_rgba8();
        assert_eq!(icon.dimensions(), (48, 48));
        assert_eq!(icon.get_pixel(0, 0)[3], 0);
        assert_eq!(icon.get_pixel(24, 3).0, [0x14, 0x14, 0x16, 255]);
    }

    #[tokio::test]
    async fn the_visitor_type_comes_from_sec_fetch_site() {
        for (value, client) in [
            ("same-origin", "first_party"),
            ("same-site", "first_party"),
            ("cross-site", "third_party"),
            ("none", "unknown"),
            ("evil", "unknown"),
        ] {
            let app = app();
            get_with(&app, "/color/favicons.page", &[("sec-fetch-site", value)]).await;
            let expected = vec![(format!("kind=\"icon\",client=\"{client}\""), 1)];
            assert_eq!(responses(&app).await, expected, "{value}");
        }
    }

    #[tokio::test]
    async fn referer_origin_and_utm_of_an_icon_request_change_nothing() {
        let counters = |text: String| -> Vec<String> {
            text.lines()
                .filter(|l| !l.contains("_seconds_bucket{") && !l.contains("_seconds_sum{"))
                .map(String::from)
                .collect()
        };
        let plain = site_app();
        get(&plain, "/color/favicons.page").await;
        get(&plain, "/color/favicons.page?x=1").await;
        let loud = site_app();
        let extra = [
            ("referer", "https://github.com/secret-path"),
            ("origin", "https://github.com"),
        ];
        get_with(&loud, "/color/favicons.page", &extra).await;
        let tagged = "/color/favicons.page?utm_source=selfh.st&utm_campaign=launch";
        let r = get_with(&loud, tagged, &extra).await;
        assert_eq!(location(&r), "/color/favicons.page");
        assert_eq!(
            counters(metrics_of(&plain).await),
            counters(metrics_of(&loud).await)
        );
        assert!(!metrics_of(&loud).await.contains("secret"));
    }

    const SITE: &str = "<!doctype html><title>site</title><script type=\"module\">1</script>";

    fn site_with(lists: crate::config::PageMetrics) -> Arc<App> {
        site_and_blog(lists, false)
    }

    fn site_and_blog(lists: crate::config::PageMetrics, blog: bool) -> Arc<App> {
        let dir = crate::overrides::tests::folder(&[("index.html", SITE.as_bytes())]);
        crate::docs::tests::folder(&dir);
        if blog {
            crate::docs::tests::blog(&dir);
        }
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.fetch.wait_ms = 0;
        cfg.server.public_url = Some("https://favicons.page".into());
        cfg.server.site_dir = Some(dir.clone());
        cfg.page_metrics = lists;
        let app = App::with_studio(cfg, Some(crate::studio::tests::fake())).unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        app
    }

    fn site_app() -> Arc<App> {
        site_with(crate::visits::tests::lists())
    }

    #[tokio::test]
    async fn serves_the_site_page_from_its_folder() {
        let app = site_with(crate::config::PageMetrics::default());
        for (path, accept) in [
            ("/", BROWSER.1),
            ("/?utm_source=x", BROWSER.1),
            ("/", "*/*"),
            ("/?utm_source=x", "*/*"),
        ] {
            let r = get_with(&app, path, &[("accept", accept)]).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            let h = r.headers().clone();
            for (name, value) in [
                ("content-type", "text/html; charset=utf-8"),
                ("cache-control", "no-cache"),
                ("cdn-cache-control", "no-store"),
                ("x-content-type-options", "nosniff"),
                ("referrer-policy", "strict-origin-when-cross-origin"),
                ("x-frame-options", "SAMEORIGIN"),
                ("cross-origin-opener-policy", "same-origin"),
                (
                    "strict-transport-security",
                    "max-age=31536000; includeSubDomains",
                ),
                (
                    "permissions-policy",
                    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
                ),
            ] {
                assert_eq!(h.get(name).unwrap(), value, "{name}");
            }
            let csp = h.get(CONTENT_SECURITY_POLICY).unwrap().to_str().unwrap();
            assert!(
                csp.contains("script-src 'sha256-a4ayc/80/OGda4BO/1o/V0etpOqiLx1JwB5S3beHW0s=';"),
                "{csp}"
            );
            assert!(
                csp.contains("connect-src 'self' https://stats.favicons.page;"),
                "{csp}"
            );
            assert!(
                csp.contains("img-src 'self' data: blob: https://stats.favicons.page;"),
                "{csp}"
            );
            assert_eq!(bytes_of(r).await, SITE.as_bytes());
            let etag = h.get(ETAG).unwrap().to_str().unwrap();
            let r = get_with(&app, path, &[("accept", accept), ("if-none-match", etag)]).await;
            assert_eq!(r.status(), StatusCode::NOT_MODIFIED);
            assert_eq!(r.headers().get(H_CDN_CACHE_CONTROL).unwrap(), "no-store");
        }
        let r = get_with(&app, "/", &[("accept", "application/json")]).await;
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), "application/json");
        for encoding in ["br", "gzip"] {
            let r = get_with(&app, "/", &[BROWSER, ("accept-encoding", encoding)]).await;
            assert_eq!(r.headers().get(CONTENT_ENCODING).unwrap(), encoding);
            let body = bytes_of(r).await;
            let mut out = Vec::new();
            if encoding == "br" {
                brotli::BrotliDecompress(&mut body.as_ref(), &mut out).unwrap();
            } else {
                out = crate::store::gunzip(&body).unwrap().to_vec();
            }
            assert_eq!(out, SITE.as_bytes(), "{encoding}");
        }
        let r = get(&app, "/color/favicons.page").await;
        assert_eq!(r.headers().get(REFERRER_POLICY).unwrap(), "no-referrer");
        assert_eq!(r.headers().get(X_FRAME_OPTIONS).unwrap(), "DENY");
        assert!(r.headers().get("x-robots-tag").is_none());
    }

    #[test]
    fn a_missing_site_page_stops_the_start() {
        let mut cfg = Config::default();
        cfg.server.site_dir = Some("/none".into());
        let error = App::new(cfg).err().unwrap();
        assert!(
            format!("{error:#}").contains("server.site_dir"),
            "{error:#}"
        );
    }

    #[tokio::test]
    async fn old_site_addresses_redirect_only_with_the_site_page() {
        let site = site_app();
        for (path, target) in [
            ("/favicon.svg", "/color/favicons.page/superellipse"),
            ("/docs", "/docs/"),
            ("/docs/index", "/docs/"),
            ("/docs/index.html", "/docs/"),
            ("/docs/how-it-works", "/docs/"),
            ("/docs/guide/introduction", "/docs/"),
            ("/docs/api", "/docs/api/overview"),
            ("/docs/api/", "/docs/api/overview"),
            ("/docs/api.html?a=b", "/docs/api/overview"),
            ("/docs/guide/badges.html", "/docs/guide/badges"),
            ("/docs/guide/badges/", "/docs/guide/badges"),
        ] {
            let r = get(&site, path).await;
            assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY, "{path}");
            assert_eq!(location(&r), target, "{path}");
            assert!(r.headers().get("strict-transport-security").is_some());
        }
        assert_eq!(responses(&site).await, []);
        for path in ["/favicon.svg", "/docs", "/docs/api"] {
            let r = get(&app(), path).await;
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{path}");
        }
        assert_eq!(get(&site, "/docsify").await.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn serves_the_documentation_next_to_the_site_page() {
        let app = site_app();
        let html = "text/html; charset=utf-8";
        for (path, media, cache) in [
            ("/docs/", html, "no-cache"),
            ("/docs/guide/badges", html, "no-cache"),
            (
                "/docs/guide/badges.md",
                "text/markdown; charset=utf-8",
                "no-cache",
            ),
            (
                "/docs/assets/app.js",
                "text/javascript; charset=utf-8",
                "public, max-age=31536000, immutable",
            ),
        ] {
            let r = get_with(&app, path, &[("accept-encoding", "gzip")]).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            let h = r.headers().clone();
            assert_eq!(h.get(CONTENT_TYPE).unwrap(), media, "{path}");
            assert_eq!(h.get(CACHE_CONTROL).unwrap(), cache, "{path}");
            assert_eq!(h.get(H_CDN_CACHE_CONTROL).is_some(), cache == "no-cache");
            assert_eq!(h.get(CONTENT_ENCODING).unwrap(), "gzip");
            assert_eq!(h.get(VARY).unwrap(), "accept-encoding");
            assert!(h.get("x-robots-tag").is_none());
            let csp = h.get(CONTENT_SECURITY_POLICY).unwrap().to_str().unwrap();
            assert_eq!(
                csp.contains(
                    "script-src 'self' 'sha256-a4ayc/80/OGda4BO/1o/V0etpOqiLx1JwB5S3beHW0s=';"
                ),
                media == html,
                "{csp}"
            );
            let etag = h.get(ETAG).unwrap().to_str().unwrap();
            let again = [("accept-encoding", "gzip"), ("if-none-match", etag)];
            let r = get_with(&app, path, &again).await;
            assert_eq!(r.status(), StatusCode::NOT_MODIFIED, "{path}");
        }
        assert_eq!(responses(&app).await, []);
    }

    #[tokio::test]
    async fn the_blog_is_served_and_counted_only_where_it_is_installed() {
        let app = site_and_blog(crate::config::PageMetrics::default(), true);
        for (path, media, cache) in [
            ("/blog/", "text/html; charset=utf-8", "no-cache"),
            ("/blog/sizes", "text/html; charset=utf-8", "no-cache"),
            (
                "/blog/sitemap.xml",
                "application/xml; charset=utf-8",
                "no-cache",
            ),
            (
                "/blog/assets/banner.jpg",
                "image/jpeg",
                "public, max-age=31536000, immutable",
            ),
        ] {
            let r = get_with(&app, path, &[BROWSER]).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            let h = r.headers();
            assert_eq!(h.get(CONTENT_TYPE).unwrap(), media, "{path}");
            assert_eq!(h.get(CACHE_CONTROL).unwrap(), cache, "{path}");
            assert!(h.get("x-robots-tag").is_none());
        }
        for (path, target) in [
            ("/blog", "/blog/"),
            ("/blog/index.html", "/blog/"),
            ("/blog/sizes/", "/blog/sizes"),
        ] {
            let r = get_with(&app, path, &[BROWSER]).await;
            assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY, "{path}");
            assert_eq!(location(&r), target, "{path}");
        }
        for path in ["/blog/secret", "/blog/api", "/blog/../index.html"] {
            let r = get_with(&app, path, &[BROWSER]).await;
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{path}");
            assert_eq!(bytes_of(r).await, "missing article".as_bytes(), "{path}");
        }
        get(&app, "/blog/sizes").await;
        let text = metrics_of(&app).await;
        let counted: Vec<&str> = text
            .lines()
            .filter(|l| l.starts_with("favicons_blog_") && !l.ends_with(" 0"))
            .collect();
        assert_eq!(
            counted,
            [
                "favicons_blog_views_total{article=\"index\",referrer=\"none\"} 1",
                "favicons_blog_views_total{article=\"sizes\",referrer=\"none\"} 1",
            ]
        );
        assert!(!text.contains("odd") && !text.contains("favicons_page_"));
        let robots = |app: Arc<App>| async move {
            let r = get(&app, "/robots.txt").await;
            String::from_utf8(bytes_of(r).await.to_vec()).unwrap()
        };
        let line = "\nSitemap: https://favicons.page/blog/sitemap.xml";
        assert!(robots(app).await.contains(line));

        let without = site_app();
        assert_eq!(
            get(&without, "/blog/").await.status(),
            StatusCode::NOT_FOUND
        );
        assert!(!metrics_of(&without).await.contains("favicons_blog_"));
        assert!(!robots(without).await.contains("blog"));
    }

    #[tokio::test]
    async fn the_documentation_never_leaves_its_files() {
        let app = site_app();
        for path in [
            "/docs/../index.html",
            "/docs/%2e%2e/index.html",
            "/docs/..%2findex.html",
            "/docs/guide/../../index.html",
            "/docs//etc/passwd",
            "/docs//evil.example/x",
            "/docs//evil.example/",
            "/docs/@evil.example",
            "/docs/\\evil.example",
            "/docs/.secret",
            "/docs/.secret.html",
            "/docs/notes.toml",
            "/docs/assets/",
            "/docs/guide/badges%00.html",
            "/docs/guide/badges.html.html",
            "/docs/nothing",
        ] {
            if path.parse::<Uri>().is_err() {
                continue;
            }
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{path}");
            assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-cache");
            assert_eq!(bytes_of(r).await, "missing".as_bytes(), "{path}");
        }
        let etag = {
            let r = get(&app, "/docs/404").await;
            r.headers().get(ETAG).unwrap().to_str().unwrap().to_string()
        };
        let r = get_with(&app, "/docs/nothing", &[("if-none-match", &etag)]).await;
        assert_eq!(r.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn the_retired_image_asks_to_move_and_keeps_serving() {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.server.retired_image = true;
        let app = App::with_studio(cfg, Some(crate::studio::tests::fake())).unwrap();
        let r = get_with(&app, "/", &[BROWSER]).await;
        assert_eq!(r.headers().get("x-robots-tag").unwrap(), "noindex");
        let csp = r.headers().get(CONTENT_SECURITY_POLICY).unwrap();
        assert!(csp.to_str().unwrap().contains("script-src 'sha256-"));
        let html = String::from_utf8(bytes_of(r).await.to_vec()).unwrap();
        let notice = crate::site::moved_notice();
        for text in [html.as_str(), notice.as_str(), crate::site::MOVED] {
            assert!(
                text.contains("ghcr.io/peleda-app/favicons:catalogs"),
                "{text}"
            );
        }
        assert!(notice.lines().all(|l| l.len() <= 80), "{notice}");
        let r = get(&app, "/").await;
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), "application/json");
        let r = get(&app, "/color/favicons.page").await;
        assert_eq!(r.status(), StatusCode::OK);
    }

    #[test]
    fn the_demo_image_is_locked_until_it_is_told_to_run() {
        use crate::site::{DEMO, demo_is_locked, demo_notice};
        for (value, locked) in [
            (None, false),
            (Some("run"), false),
            (Some("locked"), true),
            (Some(""), true),
        ] {
            assert_eq!(demo_is_locked(value), locked, "{value:?}");
        }
        let notice = demo_notice();
        for text in [notice.as_str(), DEMO] {
            assert!(text.contains("ghcr.io/peleda-app/favicons:catalogs"));
            assert!(!text.contains("FAVICONS_"), "{text}");
        }
        assert!(notice.lines().all(|l| l.len() <= 80), "{notice}");
        let image = include_str!("../catalogs/Dockerfile");
        let (catalogs, site) = image.split_once("AS site").unwrap();
        assert!(site.contains("FAVICONS_DEMO=locked"));
        assert!(!catalogs.contains("FAVICONS_DEMO") && !catalogs.contains("/site"));
    }

    #[tokio::test]
    async fn the_official_site_wins_over_the_notice_of_the_retired_image() {
        let dir = crate::overrides::tests::folder(&[("index.html", SITE.as_bytes())]);
        crate::docs::tests::folder(&dir);
        let mut cfg = Config::default();
        cfg.server.site_dir = Some(dir.clone());
        cfg.server.retired_image = true;
        let app = App::with_studio(cfg, None).unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        let r = get_with(&app, "/", &[BROWSER]).await;
        assert_eq!(bytes_of(r).await, SITE.as_bytes());
    }

    #[tokio::test]
    async fn views_of_the_site_page_are_counted_by_listed_names_only() {
        let app = site_app();
        let etag = {
            let r = get_with(&app, "/", &[("accept", "*/*")]).await;
            r.headers().get(ETAG).unwrap().to_str().unwrap().to_string()
        };
        let junk = "/?utm_source=%22%7D%201%0Aevil&utm_campaign=secret&utm_medium=launch";
        for (path, headers) in [
            ("/", vec![BROWSER, ("referer", "https://github.com/x")]),
            (
                "/?utm_source=selfh.st&utm_campaign=launch",
                vec![
                    BROWSER,
                    ("referer", "https://github.com/x"),
                    ("if-none-match", etag.as_str()),
                ],
            ),
            (junk, vec![BROWSER, ("referer", "https://secret.example/")]),
            ("/", vec![("accept", "*/*"), ("referer", "https://x.com/")]),
        ] {
            get_with(&app, path, &headers).await;
        }
        let text = metrics_of(&app).await;
        let counted: Vec<&str> = text
            .lines()
            .filter(|l| l.starts_with("favicons_page_") && !l.ends_with(" 0"))
            .collect();
        assert_eq!(
            counted,
            [
                "favicons_page_views_total{referrer=\"other\"} 1",
                "favicons_page_views_total{referrer=\"github\"} 2",
                "favicons_page_campaigns_total{source=\"other\",campaign=\"other\"} 1",
                "favicons_page_campaigns_total{source=\"selfh.st\",campaign=\"launch\"} 1",
            ]
        );
        for leaked in ["evil", "secret"] {
            assert!(!text.contains(leaked), "{leaked}");
        }
    }

    #[tokio::test]
    async fn without_lists_or_without_the_site_page_there_are_no_page_metrics() {
        let headers = [BROWSER, ("referer", "https://github.com/")];
        for app in [
            site_with(crate::config::PageMetrics::default()),
            app_with_studio(),
        ] {
            get_with(&app, "/", &headers).await;
            get_with(&app, "/?utm_source=x", &headers).await;
            assert!(!metrics_of(&app).await.contains("favicons_page_"));
        }
    }

    #[tokio::test]
    async fn plain_http_redirects_keep_a_configured_host() {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.tls.domains = vec![
            "favicons.example.net".into(),
            "private.favicons.example.net".into(),
        ];
        let app = App::new(cfg).unwrap();
        for (host, expected) in [
            (
                "private.favicons.example.net",
                "https://private.favicons.example.net/color/a.com",
            ),
            (
                "other.example.org:80",
                "https://favicons.example.net/color/a.com",
            ),
        ] {
            let req = http::Request::builder()
                .uri("/color/a.com")
                .header("host", host)
                .body(Body::empty())
                .unwrap();
            let r = challenge_router(app.clone()).oneshot(req).await.unwrap();
            assert_eq!(r.status(), StatusCode::PERMANENT_REDIRECT);
            assert_eq!(r.headers().get(LOCATION).unwrap(), expected);
        }
    }

    #[tokio::test]
    async fn security_txt_names_a_contact_and_a_future_expiry() {
        assert_eq!(civil_date(0), "1970-01-01");
        assert_eq!(civil_date(20_454), "2026-01-01");
        assert_eq!(civil_date(11_016), "2000-02-29");
        let r = get(&app(), "/.well-known/security.txt").await;
        assert_eq!(r.status(), StatusCode::OK);
        let body = axum::body::to_bytes(r.into_body(), 4096).await.unwrap();
        let text = std::str::from_utf8(&body).unwrap();
        assert!(
            text.contains(&format!("Contact: {SECURITY_CONTACT}\n")),
            "{text}"
        );
        let expires = text
            .lines()
            .find_map(|l| l.strip_prefix("Expires: "))
            .unwrap();
        let today = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs()
            / 86_400;
        assert!(
            expires > civil_date(today + 30).as_str() && expires < civil_date(today + 365).as_str()
        );
    }

    #[tokio::test]
    async fn private_requests_never_reach_out_for_uncached_domains() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.server.private_hosts = vec!["private.example.net".into()];
        let app = App::new(cfg).unwrap();
        for headers in [
            &[("host", "Private.Example.Net:443")][..],
            &[("x-icon-private", "1")][..],
        ] {
            let r = get_with(&app, "/color/example.org", headers).await;
            assert_eq!(r.status(), StatusCode::OK);
            assert_eq!(r.headers().get(H_REASON).unwrap(), "not-cached");
            assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-store");
            assert_eq!(r.headers().get(H_CDN_CACHE_CONTROL).unwrap(), "no-store");
            assert_eq!(app.queue.len(), 0);
        }
        let r = get_with(&app, "/color/example.org", &[("x-icon-private", "0")]).await;
        assert_eq!(r.headers().get(H_REASON).unwrap(), "queued");
        assert_eq!(app.queue.len(), 1);
    }

    #[tokio::test]
    async fn a_visitor_makes_up_for_a_provider_the_list_did_not_ask() {
        let with = |providers: Vec<String>| {
            let mut cfg = app().cfg.clone();
            cfg.upstream.providers = providers;
            crate::app::App::with_studio(cfg, None).unwrap()
        };
        let providers = vec!["https://icons.example/{domain}".to_string()];
        for (app, reason) in [(with(providers), "queued"), (with(vec![]), "not-found")] {
            let mut meta = crate::store::Meta::new("example.com", Status::NotFound);
            meta.upstream_skipped = true;
            app.store.put(meta, vec![]).await;
            let r = get_with(&app, "/color/example.com", &[]).await;
            assert_eq!(r.headers().get("x-icon-fallback-reason").unwrap(), reason);
            let private = [("x-icon-private", "1")];
            let r = get_with(&app, "/color/example.com", &private).await;
            assert_eq!(
                r.headers().get("x-icon-fallback-reason").unwrap(),
                "not-found"
            );
        }
    }

    #[tokio::test]
    async fn private_requests_serve_stale_icons_without_refreshing() {
        let app = app();
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h128v128H0z"/></svg>"##;
        let mut meta = crate::store::Meta::new("example.com", crate::store::Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.etags.insert("color.svg".into(), "abc".into());
        meta.fetched_at = 1;
        app.store
            .put(
                meta,
                vec![(crate::contract::Slot::Color, svg.as_bytes().to_vec())],
            )
            .await;
        let r = get_with(&app, "/color/example.com", &[("x-icon-private", "1")]).await;
        assert_eq!(r.headers().get(H_SOURCE).unwrap(), "cache");
        assert_eq!(app.queue.len(), 0);
        let r = get_with(&app, "/mono/example.com", &[("x-icon-private", "1")]).await;
        assert_eq!(r.headers().get(H_REASON).unwrap(), "not-cached");
        assert_eq!(app.queue.len(), 0);
        get(&app, "/color/example.com").await;
        assert_eq!(app.queue.len(), 1);
    }

    #[test]
    fn missing_mono_from_an_older_build_is_refreshed_once() {
        let mut meta = crate::store::Meta::new("example.com", crate::store::Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.palette = Some(crate::palette::analyze(&image::RgbaImage::new(4, 4)));
        meta.palette_rev = crate::palette::REVISION;
        assert!(App::needs_refresh(&meta));
        meta.mono_rev = crate::render::MONO_REVISION;
        assert!(!App::needs_refresh(&meta));
        meta.mono_rev = 0;
        meta.mono = Some(crate::vector::VectorOrigin::Traced);
        assert!(!App::needs_refresh(&meta));
    }

    #[tokio::test]
    async fn missing_mono_waiting_for_a_refresh_is_cached_briefly() {
        let app = app();
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h128v128H0z"/></svg>"##;
        let mut meta = crate::store::Meta::new("example.com", crate::store::Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.etags.insert("color.svg".into(), "abc".into());
        meta.palette = Some(crate::palette::analyze(&image::RgbaImage::new(4, 4)));
        meta.palette_rev = crate::palette::REVISION;
        let put = |meta: crate::store::Meta| {
            let app = app.clone();
            async move {
                app.store
                    .put(
                        meta,
                        vec![(crate::contract::Slot::Color, svg.as_bytes().to_vec())],
                    )
                    .await;
            }
        };
        put(meta.clone()).await;
        let r = get(&app, "/mono/example.com").await;
        assert_eq!(r.headers().get(H_REASON).unwrap(), "queued");
        assert_eq!(
            r.headers().get(CACHE_CONTROL).unwrap(),
            "public, max-age=10"
        );

        meta.mono_rev = crate::render::MONO_REVISION;
        put(meta).await;
        let r = get(&app, "/mono/example.com").await;
        assert_eq!(r.headers().get(H_REASON).unwrap(), "no-monochrome");
    }

    #[tokio::test]
    async fn stored_icons_go_out_gzipped_and_fallbacks_raw() {
        let app = app();
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h128v128H0z"/></svg>"##;
        let mut meta = crate::store::Meta::new("example.com", crate::store::Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.etags.insert("color.svg".into(), "abc".into());
        app.store
            .put(
                meta,
                vec![(crate::contract::Slot::Color, svg.as_bytes().to_vec())],
            )
            .await;

        let r = get_with(
            &app,
            "/color/example.com",
            &[("accept-encoding", "br, gzip")],
        )
        .await;
        assert_eq!(r.headers().get(CONTENT_ENCODING).unwrap(), "gzip");
        assert_eq!(r.headers().get(VARY).unwrap(), "accept-encoding");
        assert_eq!(r.headers().get(ETAG).unwrap(), "\"abc-gz\"");
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        assert_eq!(
            crate::store::gunzip(&body).unwrap().as_ref(),
            svg.as_bytes()
        );

        let r = get_with(
            &app,
            "/color/example.com",
            &[("accept-encoding", "gzip;q=0")],
        )
        .await;
        assert!(r.headers().get(CONTENT_ENCODING).is_none());
        assert_eq!(r.headers().get(ETAG).unwrap(), "\"abc\"");
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        assert_eq!(body.as_ref(), svg.as_bytes());

        let r = get_with(
            &app,
            "/color/example.com",
            &[("accept-encoding", "gzip"), ("if-none-match", "\"abc-gz\"")],
        )
        .await;
        assert_eq!(r.status(), StatusCode::NOT_MODIFIED);

        let r = get_with(
            &app,
            "/color/example.com/rounded/dark",
            &[("accept-encoding", "gzip")],
        )
        .await;
        assert_eq!(r.headers().get(CONTENT_ENCODING).unwrap(), "gzip");
        let etag = r.headers().get(ETAG).unwrap().to_str().unwrap().to_string();
        assert!(etag.starts_with("\"abc-"), "{etag}");
        assert!(etag.ends_with("-rounded-dark-gz\""), "{etag}");
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        let plated = String::from_utf8(crate::store::gunzip(&body).unwrap().to_vec()).unwrap();
        assert!(plated.contains("M28.8 0h70.4"), "{plated}");
        let key = format!("color{}", etag.replace("-gz", ""));
        assert!(app.store.plated.contains_key(&key));

        let r = get_with(
            &app,
            "/color/not-cached.com",
            &[("accept-encoding", "gzip")],
        )
        .await;
        assert!(r.headers().get(CONTENT_ENCODING).is_none());
        assert!(r.headers().get(VARY).is_none());
    }

    #[tokio::test]
    async fn prerenders_inline_catalogs_to_disk_and_frees_the_sources() {
        let dir = std::env::temp_dir().join(format!("favicons-pre-{}", rand::random::<u64>()));
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.cache.storage = format!("file://{}", dir.display());
        cfg.catalogs = vec![crate::config::SlugCatalog {
            id: "emoji".into(),
            format: crate::config::IndexFormat::Iconify,
            ..crate::slugs::tests::cfg()
        }];
        let app = App::new(cfg).unwrap();
        let catalog = app.slugs.get("emoji").unwrap().clone();
        catalog.load(
            br##"{"width":32,"height":32,"icons":{"red-square":{"body":"<path fill=\"#e5484d\" d=\"M4 4h24v24H4z\"/>"}}}"##,
        );
        assert_eq!(catalog.sources(false).len(), 1);
        app.prerender(&catalog, false, 4, None).await;
        assert!(catalog.sources(false).is_empty());
        let meta = app.store.meta("@emoji.red-square").await.unwrap();
        assert!(meta.source.is_some() && meta.palette.is_some() && !app.is_stale(&meta));
        assert!(dir.join("v4/@emoji.red-square/color.svg.gz").exists());

        let r = get_with(
            &app,
            "/color/emoji/red-square",
            &[("accept-encoding", "gzip")],
        )
        .await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_ENCODING).unwrap(), "gzip");
        assert_eq!(r.headers().get("x-icon-provenance").unwrap(), "catalog");

        app.prerender(&catalog, false, 4, None).await;
        catalog.load(
            br##"{"width":32,"height":32,"icons":{"red-square":{"body":"<path fill=\"#e5484d\" d=\"M4 4h24v24H4z\"/>"}}}"##,
        );
        app.prerender(&catalog, false, 4, None).await;
        assert!(catalog.sources(false).is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn frees_the_sources_of_icons_that_are_in_the_seed() {
        const ONE: &[u8] = br##"{"width":32,"height":32,"icons":{"red-square":{"body":"<path fill=\"#e5484d\" d=\"M4 4h24v24H4z\"/>"}}}"##;
        const TWO: &[u8] = br##"{"width":32,"height":32,"icons":{"red-square":{"body":"<path fill=\"#e5484d\" d=\"M4 4h24v24H4z\"/>"},"new-square":{"body":"<path fill=\"#46a758\" d=\"M4 4h24v24H4z\"/>"}}}"##;
        let dir = std::env::temp_dir().join(format!("favicons-seed-{}", rand::random::<u64>()));
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 2_000;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.catalogs = vec![crate::config::SlugCatalog {
            id: "emoji".into(),
            format: crate::config::IndexFormat::Iconify,
            ..crate::slugs::tests::cfg()
        }];
        let mut seeder = cfg.clone();
        seeder.cache.storage = format!("file://{}", dir.display());
        let seeder = App::new(seeder).unwrap();
        let catalog = seeder.slugs.get("emoji").unwrap().clone();
        catalog.load(ONE);
        seeder.prerender(&catalog, false, 4, None).await;

        cfg.fetch.wait_ms = 20_000;
        cfg.server.request_timeout_ms = 30_000;
        cfg.cache.seed = Some(dir.display().to_string());
        let app = App::new(cfg).unwrap();
        app.spawn_workers();
        let catalog = app.slugs.get("emoji").unwrap().clone();
        catalog.load(TWO);
        assert_eq!(catalog.sources(false).len(), 2);
        app.settle_catalog(&catalog).await;
        let left: Vec<_> = catalog.sources(false).into_iter().map(|(s, _)| s).collect();
        assert_eq!(left, ["new-square"]);
        for (slug, colour) in [("red-square", "#e5484d"), ("new-square", "#46a758")] {
            let r = get(&app, &format!("/color/emoji/{slug}")).await;
            assert_eq!(r.status(), StatusCode::OK, "{slug}");
            let svg = String::from_utf8(bytes_of(r).await.to_vec()).unwrap();
            assert!(svg.contains(colour), "{svg}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    const RED_SET: &[u8] = br##"{"width":32,"height":32,"icons":{"square":{"body":"<path fill=\"#e5484d\" d=\"M4 4h24v24H4z\"/>"},"lost":{"body":"<path d=\"nonsense\"/>"}}}"##;
    const GREEN_SET: &[u8] = br##"{"width":32,"height":32,"icons":{"square":{"body":"<path fill=\"#46a758\" d=\"M4 4h24v24H4z\"/>"}}}"##;

    fn iconify(id: &str) -> crate::config::SlugCatalog {
        crate::config::SlugCatalog {
            id: id.into(),
            format: crate::config::IndexFormat::Iconify,
            ..crate::slugs::tests::cfg()
        }
    }

    fn quiet() -> Config {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 2_000;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg
    }

    async fn bake(dir: &std::path::Path, ids: &[&str], json: &[u8]) {
        let mut cfg = quiet();
        cfg.cache.storage = format!("file://{}", dir.display());
        cfg.catalogs = ids.iter().map(|id| iconify(id)).collect();
        let app = App::new(cfg).unwrap();
        for catalog in app.slugs.all() {
            catalog.load(json);
            crate::write_catalog(&app, catalog, 1, None).await.unwrap();
        }
        crate::write_catalog_index(&app).await.unwrap();
    }

    async fn text(app: &Arc<App>, path: &str) -> (StatusCode, String) {
        let r = get(app, path).await;
        let status = r.status();
        let body = bytes_of(r).await.to_vec();
        (status, String::from_utf8(body).unwrap())
    }

    #[tokio::test]
    async fn serves_prerendered_catalogs_without_their_sources() {
        let root = std::env::temp_dir().join(format!("favicons-baked-{}", rand::random::<u64>()));
        let (seed, cache) = (root.join("seed"), root.join("cache"));
        bake(&seed, &["zeta", "alpha"], RED_SET).await;
        bake(&cache, &["alpha"], GREEN_SET).await;
        std::fs::remove_dir_all(cache.join("lists")).unwrap();

        let mut cfg = quiet();
        cfg.cache.seed = Some(seed.display().to_string());
        cfg.cache.storage = format!("file://{}", cache.display());
        cfg.catalogs = vec![iconify("own")];
        let app = App::new(cfg).unwrap();
        assert_eq!(app.slugs.all().len(), 1);
        assert_eq!(app.slugs.ids(), ["own", "zeta", "alpha"]);

        let (_, list) = text(&app, "/catalogs.json").await;
        let list: serde_json::Value = serde_json::from_str(&list).unwrap();
        assert_eq!(list[1]["id"], "zeta");
        assert_eq!(list[1]["count"], 1);
        assert!(list[1].get("definition").is_none());
        let (status, list) = text(&app, "/catalogs/alpha.json").await;
        assert_eq!(status, StatusCode::OK);
        assert!(
            list.contains("\"square\"") && !list.contains("lost"),
            "{list}"
        );

        let (status, svg) = text(&app, "/color/alpha/square").await;
        assert_eq!(status, StatusCode::OK);
        assert!(svg.contains("#e5484d"), "the seed must win: {svg}");
        let (status, _) = text(&app, "/color/alpha/square/circle/dark").await;
        assert_eq!(status, StatusCode::OK);
        for path in ["/color/alpha/lost", "/color/alpha/other"] {
            assert_eq!(text(&app, path).await.0, StatusCode::NOT_FOUND, "{path}");
        }
        let (status, _) = text(&app, "/catalogs/own.json").await;
        assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);

        let key = crate::slugs::key("alpha", "square");
        app.store
            .put(Meta::new(&key, Status::NotFound), vec![])
            .await;
        assert_eq!(app.store.meta(&key).await.unwrap().status, Status::Ok);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn prerender_repairs_old_entries_and_leaves_out_unsaved_ones() {
        let dir = std::env::temp_dir().join(format!("favicons-again-{}", rand::random::<u64>()));
        bake(&dir, &["emoji"], RED_SET).await;
        let entry = dir.join("v4/@emoji.square");
        let read = || -> Meta {
            serde_json::from_slice(&std::fs::read(entry.join("meta.json")).unwrap()).unwrap()
        };
        let mut old = read();
        old.palette_rev -= 1;
        std::fs::write(entry.join("meta.json"), serde_json::to_vec(&old).unwrap()).unwrap();
        bake(&dir, &["emoji"], RED_SET).await;
        assert!(!App::needs_refresh(&read()));

        std::fs::remove_dir_all(&entry).unwrap();
        std::fs::write(&entry, "in the way").unwrap();
        let mut cfg = quiet();
        cfg.cache.storage = format!("file://{}", dir.display());
        cfg.catalogs = vec![iconify("emoji")];
        let app = App::new(cfg).unwrap();
        let catalog = app.slugs.get("emoji").unwrap();
        catalog.load(RED_SET);
        assert!(app.prerender(catalog, true, 1, None).await.is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn a_configured_catalog_replaces_the_prerendered_one_of_the_same_id() {
        let seed = std::env::temp_dir().join(format!("favicons-own-{}", rand::random::<u64>()));
        bake(&seed, &["emoji"], RED_SET).await;
        let mut cfg = quiet();
        cfg.cache.seed = Some(seed.display().to_string());

        cfg.catalogs = vec![iconify("emoji")];
        cfg.catalogs[0].reload_secs = 7_200;
        let same = App::new(cfg.clone()).unwrap();
        assert!(same.slugs.all().is_empty());
        assert_eq!(same.slugs.ids(), ["emoji"]);

        cfg.fetch.wait_ms = 20_000;
        cfg.server.request_timeout_ms = 30_000;
        cfg.catalogs[0].index_url = "https://cdn.example/mine.json".into();
        let app = App::new(cfg).unwrap();
        app.spawn_workers();
        assert_eq!(app.slugs.ids(), ["emoji"]);
        let catalog = app.slugs.get("emoji").unwrap().clone();
        catalog.load(GREEN_SET);
        app.settle_catalog(&catalog).await;
        let (status, svg) = text(&app, "/color/emoji/square").await;
        assert_eq!(status, StatusCode::OK);
        assert!(svg.contains("#46a758"), "{svg}");
        std::fs::remove_dir_all(seed).unwrap();
    }

    #[tokio::test]
    async fn draws_icons_on_themed_plates() {
        let app = app();
        let r = get(&app, "/color/example.com/rounded/dark").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), SVG_MIME);
        let etag = r.headers().get(ETAG).unwrap().to_str().unwrap().to_string();
        assert!(etag.ends_with("-rounded-dark\""), "{etag}");
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        let svg = String::from_utf8(body.to_vec()).unwrap();
        assert!(svg.contains("<clipPath id=\"c-"), "{svg}");
        assert!(svg.contains("id=\"g0-"), "{svg}");

        let r = get(&app, "/mono/example.com/superellipse/light").await;
        assert_eq!(r.status(), StatusCode::OK);

        let r = get(&app, "/color/WWW.Example.com/superellipse/dark").await;
        assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(location(&r), "/color/example.com/superellipse/dark");

        let r = get(&app, "/color/example.com/rounded").await;
        assert_eq!(r.status(), StatusCode::OK);
        let etag = r.headers().get(ETAG).unwrap().to_str().unwrap().to_string();
        assert!(etag.ends_with("-rounded\""), "{etag}");
        let csp = r
            .headers()
            .get(CONTENT_SECURITY_POLICY)
            .unwrap()
            .to_str()
            .unwrap()
            .to_string();
        let body = axum::body::to_bytes(r.into_body(), usize::MAX)
            .await
            .unwrap();
        let svg = String::from_utf8(body.to_vec()).unwrap();
        assert!(svg.contains("@media (prefers-color-scheme:dark)"), "{svg}");
        assert_eq!(
            csp,
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; sandbox"
        );

        let r = get(&app, "/mono/WWW.Example.com/superellipse").await;
        assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(location(&r), "/mono/example.com/superellipse");

        for path in [
            "/color/example.com/hexagon/dark",
            "/color/example.com/rounded/blue",
            "/color/example.com/hexagon",
        ] {
            assert_eq!(
                get(&app, path).await.status(),
                StatusCode::NOT_FOUND,
                "{path}"
            );
        }
    }

    #[tokio::test]
    async fn redirects_every_non_canonical_form() {
        let app = app();
        for (path, target) in [
            ("/color/www.mail.example.com", "/color/mail.example.com"),
            ("/color/Mail.example.com", "/color/mail.example.com"),
            ("/color/docs.favicons.page", "/color/favicons.page"),
            ("/color/EXAMPLE.com", "/color/example.com"),
            ("/color/www.example.com", "/color/example.com"),
            ("/color/example.com.", "/color/example.com"),
            ("/mono/example.com.svg", "/mono/example.com"),
            ("/color/example.com?size=64", "/color/example.com"),
            ("/color/example.com?", "/color/example.com"),
            ("/mono/example.com/", "/mono/example.com"),
            (
                "/color/https%3A%2F%2Fwww.example.co.uk%2Fpath",
                "/color/example.co.uk",
            ),
            ("/color/u-123.github.io/", "/color/u-123.github.io"),
            (
                "/color/%D0%BF%D1%80%D0%B8%D0%BC%D0%B5%D1%80.%D1%80%D1%84",
                "/color/xn--e1afmkfd.xn--p1ai",
            ),
        ] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY, "{path}");
            assert_eq!(location(&r), target, "{path}");
            let cc = r.headers().get(CACHE_CONTROL).unwrap().to_str().unwrap();
            assert!(cc.contains("immutable"), "{path}: {cc}");
        }
    }

    #[tokio::test]
    async fn subdomains_are_sites_of_their_own() {
        let app = app();
        for path in [
            "/color/mail.example.com",
            "/color/a.b.example.co.uk",
            "/mono/blog.someone.github.io/circle",
        ] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            assert_eq!(r.headers().get(H_REASON).unwrap(), "queued", "{path}");
        }
        assert_eq!(app.queue.len(), 3);
    }

    #[tokio::test]
    async fn subdomains_redirect_to_their_domain_when_turned_off() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.policy.subdomains = false;
        let app = App::new(cfg).unwrap();
        for (path, target) in [
            ("/color/u-48213.example.com", "/color/example.com"),
            ("/color/tracker.u-123.github.io", "/color/u-123.github.io"),
            (
                "/color/a.b.example.workers.dev",
                "/color/example.workers.dev",
            ),
        ] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY, "{path}");
            assert_eq!(location(&r), target, "{path}");
        }
        assert_eq!(app.queue.len(), 0);
    }

    #[tokio::test]
    async fn a_private_request_for_a_new_subdomain_gets_the_icon_of_its_domain() {
        let app = app();
        let mut meta = Meta::new("example.com", Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        let svg = crate::vector::warning(false).into_bytes();
        app.store.put(meta, vec![(Slot::Color, svg)]).await;
        let private = [(H_PRIVATE, "1")];
        let r = get_with(&app, "/color/mail.example.com", &private).await;
        assert_eq!(r.headers().get(H_SOURCE).unwrap(), "cache");
        assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(r.headers().get(H_CDN_CACHE_CONTROL).unwrap(), "no-store");
        assert_eq!(app.queue.len(), 0);
        let r = get_with(&app, "/color/mail.example.org", &private).await;
        assert_eq!(r.headers().get(H_REASON).unwrap(), "not-cached");
    }

    #[tokio::test]
    async fn private_suffix_sites_are_their_own_registrable_domain() {
        let app = app();
        for path in ["/color/u-123.github.io", "/color/github.io"] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::OK, "{path}");
            assert_eq!(r.headers().get(H_REASON).unwrap(), "queued", "{path}");
        }
    }

    #[tokio::test]
    async fn collapses_private_suffixes_when_configured() {
        let mut cfg = Config::default();
        cfg.fetch.wait_ms = 0;
        cfg.render.sandbox = SandboxMode::Off;
        cfg.rate_limit.requests_per_second = 0.0;
        cfg.policy.collapse_private_suffixes = true;
        let app = App::new(cfg).unwrap();
        let r = get(&app, "/color/u-123.github.io").await;
        assert_eq!(r.status(), StatusCode::MOVED_PERMANENTLY);
        assert_eq!(location(&r), "/color/github.io");
    }

    #[tokio::test]
    async fn serves_canonical_paths_without_redirect() {
        let app = app();
        let r = get(&app, "/color/example.com").await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CONTENT_TYPE).unwrap(), SVG_MIME);
        assert_eq!(r.headers().get(H_REASON).unwrap(), "queued");
        let etag = r.headers().get(ETAG).unwrap().to_str().unwrap();
        assert!(etag.ends_with("-queued\""), "{etag}");
        let r = get(&app, "/mono/127.0.0.1").await;
        let etag = r.headers().get(ETAG).unwrap().to_str().unwrap();
        assert!(etag.ends_with("-invalid-domain\""), "{etag}");
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(H_REASON).unwrap(), "invalid-domain");
        assert_eq!(r.headers().get(H_STYLE).unwrap(), "mono");
    }

    #[tokio::test]
    async fn sends_palette_headers_and_exposes_them() {
        let app = app();
        for path in ["/color/example.com", "/mono/example.com"] {
            let r = get(&app, path).await;
            assert_eq!(r.status(), StatusCode::OK);
            let h = r.headers();
            assert_eq!(h.get("x-icon-shape").unwrap(), "square");
            assert_eq!(h.get("x-icon-fill").unwrap(), "bleed");
            assert!(EXPOSED.contains("x-icon-fill"));
            assert_eq!(h.get("x-icon-tile").unwrap(), "100");
            for name in ["x-icon-cutout", "x-icon-mono-cutout", "x-icon-tile"] {
                assert!(EXPOSED.contains(name), "{name} not exposed");
            }
            for name in ["x-icon-offset", "x-icon-mono-offset"] {
                let v = h.get(name).unwrap().to_str().unwrap();
                assert!(crate::palette::Offset::parse(v).is_some(), "{name} = {v}");
                assert!(EXPOSED.contains(name), "{name} not exposed");
            }
            for name in [
                "x-icon-accent",
                "x-icon-light-plate",
                "x-icon-light-text",
                "x-icon-light-mono",
                "x-icon-dark-plate",
                "x-icon-dark-text",
                "x-icon-dark-mono",
                "x-icon-light-mono-plate",
                "x-icon-dark-mono-plate",
            ] {
                let v = h.get(name).unwrap().to_str().unwrap();
                assert!(
                    crate::palette::Rgb::parse(v).is_some(),
                    "{path} {name} = {v}"
                );
                assert!(EXPOSED.contains(name), "{name} not exposed");
            }
        }
        let r = get(&app, "/color/example.com").await;
        let exposed = r.headers().get(ACCESS_CONTROL_EXPOSE_HEADERS).unwrap();
        assert!(exposed.to_str().unwrap().contains("x-icon-dark-plate"));
        assert_eq!(
            get(&app, "/v1/palette/example.com").await.status(),
            StatusCode::NOT_FOUND
        );
    }

    #[tokio::test]
    async fn rejects_unknown_styles_and_old_paths() {
        let app = app();
        assert_eq!(
            get(&app, "/purple/example.com").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            get(&app, "/example.com").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            get(&app, "/v1/icon/color/example.com").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            get(&app, "/color/a/b").await.status(),
            StatusCode::NOT_FOUND
        );
    }
}
