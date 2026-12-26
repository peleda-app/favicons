use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{ConnectInfo, State};
use axum::response::Response;
use http::header::{CACHE_CONTROL, CONTENT_LENGTH, CONTENT_TYPE, HOST, ORIGIN, RETRY_AFTER};
use http::{HeaderMap, HeaderValue, StatusCode, Uri};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::app::{App, Made};
use crate::config::{Create as CreateCfg, RateLimit};
use crate::http::plain;
use crate::limiter::RateLimiter;
use crate::metrics::Created;
use crate::sandbox::Refused;

const UPLOADS: usize = 16;
const UPLOAD_TIMEOUT: Duration = Duration::from_secs(15);
const WAIT: Duration = Duration::from_secs(10);
pub const TIMEOUT: Duration = Duration::from_secs(45);
pub const PATH: &str = "/create";

pub struct Create {
    limiter: RateLimiter,
    uploads: Semaphore,
    renders: Arc<Semaphore>,
}

impl Create {
    pub fn new(cfg: &CreateCfg) -> Self {
        Self {
            limiter: RateLimiter::new(&RateLimit {
                requests_per_second: cfg.per_minute / 60.0,
                burst: cfg.burst,
                cached_cost: 1.0,
                ..RateLimit::default()
            }),
            uploads: Semaphore::new(UPLOADS),
            renders: Arc::new(Semaphore::new(cfg.concurrency)),
        }
    }
}

fn json(value: &serde_json::Value) -> Response {
    let mut r = Response::new(Body::from(value.to_string()));
    let h = r.headers_mut();
    h.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

pub async fn about(State(app): State<Arc<App>>) -> Response {
    let cfg = &app.cfg.create;
    json(&serde_json::json!({ "enabled": cfg.enabled, "max_bytes": cfg.max_bytes }))
}

fn from_own_page(headers: &HeaderMap, uri: &Uri, public_url: Option<&str>) -> bool {
    if let Some(site) = headers.get("sec-fetch-site") {
        return site == "same-origin";
    }
    let Some(origin) = headers.get(ORIGIN).and_then(|o| o.to_str().ok()) else {
        return false;
    };
    if public_url.is_some_and(|url| origin.eq_ignore_ascii_case(url.trim_end_matches('/'))) {
        return true;
    }
    let asked = headers
        .get(HOST)
        .and_then(|h| h.to_str().ok())
        .or_else(|| uri.authority().map(|a| a.as_str()));
    origin
        .split_once("://")
        .zip(asked)
        .is_some_and(|((_, from), asked)| from.eq_ignore_ascii_case(asked))
}

fn refuse(status: StatusCode, msg: &'static str) -> Response {
    let mut r = plain(status, msg);
    if matches!(
        status,
        StatusCode::TOO_MANY_REQUESTS | StatusCode::SERVICE_UNAVAILABLE
    ) {
        r.headers_mut()
            .insert(RETRY_AFTER, HeaderValue::from_static("5"));
    }
    r
}

pub async fn create(
    State(app): State<Arc<App>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    uri: Uri,
    body: Body,
) -> Response {
    if !app.cfg.create.enabled {
        return refuse(StatusCode::NOT_FOUND, "creating icons is turned off");
    }
    let (image, permit) = match accept(&app, peer, &headers, &uri, body).await {
        Ok(accepted) => accepted,
        Err((result, response)) => {
            app.stats.created(result);
            return response;
        }
    };
    // A render server finishes the job even when the client is gone, so the place stays taken.
    let job = tokio::spawn(async move {
        let _permit = permit;
        let (result, response) = answer(app.create_icon(image).await);
        app.stats.created(result);
        response
    });
    job.await
        .unwrap_or_else(|_| refuse(StatusCode::SERVICE_UNAVAILABLE, "busy, try again"))
}

fn answer(made: anyhow::Result<Made>) -> (Created, Response) {
    match made {
        Ok(made) => (Created::Ok, describe(&made)),
        Err(e) if e.is::<Refused>() => {
            let msg = "the file is not a readable image";
            (
                Created::Unreadable,
                refuse(StatusCode::UNPROCESSABLE_ENTITY, msg),
            )
        }
        Err(e) => {
            tracing::warn!(error = %e, "an uploaded file was not rendered");
            let r = refuse(StatusCode::SERVICE_UNAVAILABLE, "busy, try again");
            (Created::Busy, r)
        }
    }
}

fn describe(made: &Made) -> Response {
    let palette: serde_json::Map<String, serde_json::Value> = made
        .palette
        .headers()
        .iter()
        .filter_map(|(k, v)| Some((k.as_str().to_string(), v.to_str().ok()?.into())))
        .collect();
    json(&serde_json::json!({
        "color": crate::vector::scope(&made.color.svg),
        "mono": crate::vector::scope(&made.mono),
        "vector": made.color.origin.as_str(),
        "headers": palette,
    }))
}

async fn accept(
    app: &App,
    peer: SocketAddr,
    headers: &HeaderMap,
    uri: &Uri,
    body: Body,
) -> Result<(Vec<u8>, OwnedSemaphorePermit), (Created, Response)> {
    let refused = |status, msg| (Created::Refused, refuse(status, msg));
    let busy = || {
        let r = refuse(StatusCode::SERVICE_UNAVAILABLE, "busy, try again");
        (Created::Busy, r)
    };
    let too_large = || refused(StatusCode::PAYLOAD_TOO_LARGE, "the file is too large");
    if !from_own_page(headers, uri, app.cfg.server.public_url.as_deref()) {
        return Err(refused(
            StatusCode::FORBIDDEN,
            "only the Studio of this server may send files",
        ));
    }
    let client = app.keyer.key(app.keyer.client_ip(peer.ip(), headers));
    if !app.create.limiter.admit(client) {
        return Err(refused(StatusCode::TOO_MANY_REQUESTS, "rate limited"));
    }
    let max = app.cfg.create.max_bytes;
    let declared = headers
        .get(CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok()?.parse::<usize>().ok());
    if declared.is_some_and(|n| n > max) {
        return Err(too_large());
    }
    let _upload = app.create.uploads.try_acquire().map_err(|_| busy())?;
    let bytes = tokio::time::timeout(UPLOAD_TIMEOUT, axum::body::to_bytes(body, max))
        .await
        .map_err(|_| refused(StatusCode::REQUEST_TIMEOUT, "the upload took too long"))?
        .map_err(|_| too_large())?;
    let render = tokio::time::timeout(WAIT, app.create.renders.clone().acquire_owned())
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or_else(busy)?;
    Ok((bytes.to_vec(), render))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Config, SandboxMode};
    use tower::ServiceExt;

    const TRIANGLE: &str = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><script>alert(1)</script><path onclick='x()' fill='#e01020' d='M4 0l4 8H0z'/></svg>";

    fn config() -> Config {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.create.enabled = true;
        cfg.create.per_minute = 0.0;
        cfg
    }

    fn app(cfg: Config) -> Arc<App> {
        App::with_studio(cfg, None).unwrap()
    }

    async fn send(app: &Arc<App>, body: impl Into<Body>, headers: &[(&str, &str)]) -> Response {
        let mut req = http::Request::post("http://icons.example/create");
        if !headers
            .iter()
            .any(|(k, _)| ["sec-fetch-site", "origin"].contains(k))
        {
            req = req.header("sec-fetch-site", "same-origin");
        }
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let mut req = req.body(body.into()).unwrap();
        req.extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([198, 51, 100, 7], 4000))));
        crate::http::router(app.clone()).oneshot(req).await.unwrap()
    }

    async fn value(r: Response) -> serde_json::Value {
        let body = axum::body::to_bytes(r.into_body(), 1 << 20).await.unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    async fn about_of(app: &Arc<App>) -> serde_json::Value {
        let req = http::Request::get("/create").body(Body::empty()).unwrap();
        value(crate::http::router(app.clone()).oneshot(req).await.unwrap()).await
    }

    #[tokio::test]
    async fn is_off_until_it_is_turned_on() {
        let off = app(Config::default());
        assert_eq!(about_of(&off).await["enabled"], false);
        assert_eq!(
            send(&off, TRIANGLE, &[]).await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(about_of(&app(config())).await["enabled"], true);
    }

    #[tokio::test]
    async fn answers_with_clean_vectors_and_the_palette_and_stores_nothing() {
        let app = app(config());
        let r = send(&app, TRIANGLE, &[]).await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.headers().get(CACHE_CONTROL).unwrap(), "no-store");
        let made = value(r).await;
        let color = made["color"].as_str().unwrap();
        assert!(color.contains("#e01020"));
        assert!(!color.contains("script") && !color.contains("onclick"));
        assert!(!made["mono"].as_str().unwrap().contains("#e01020"));
        assert_eq!(made["vector"], "original");
        let plate = made["headers"]["x-icon-light-plate"].as_str().unwrap();
        assert!(crate::palette::Rgb::parse(plate).is_some());
        assert!(
            app.stats
                .render(0, 0, 0, 0, &Default::default())
                .contains("favicons_create_total{result=\"ok\"} 1")
        );
    }

    #[tokio::test]
    async fn traces_a_bitmap() {
        let img = image::RgbaImage::from_fn(64, 64, |x, _| {
            image::Rgba(if x < 32 {
                [224, 16, 32, 255]
            } else {
                [16, 32, 224, 255]
            })
        });
        let png = crate::render::encode_png(&img).unwrap();
        let made = value(send(&app(config()), png, &[]).await).await;
        assert_eq!(made["vector"], "traced");
    }

    #[tokio::test]
    async fn hostile_files_are_refused() {
        let app = app(config());
        for bad in [
            &b""[..],
            b"hello",
            b"<svg xmlns='http://www.w3.org/2000/svg'/>",
            b"<!DOCTYPE svg [<!ENTITY a 'b'>]><svg xmlns='http://www.w3.org/2000/svg'>&a;</svg>",
            b"\x89PNG\r\n\x1a\n",
            b"\x1f\x8b\x08\0\0\0\0\0",
        ] {
            let r = send(&app, bad.to_vec(), &[]).await;
            assert_eq!(r.status(), StatusCode::UNPROCESSABLE_ENTITY, "{bad:?}");
        }
    }

    #[tokio::test]
    async fn a_file_over_the_limit_is_refused_with_and_without_a_declared_size() {
        let mut cfg = config();
        cfg.create.max_bytes = 100;
        let app = app(cfg);
        for headers in [&[][..], &[("content-length", "5000")][..]] {
            let r = send(&app, vec![b'x'; 101], headers).await;
            assert_eq!(r.status(), StatusCode::PAYLOAD_TOO_LARGE);
        }
    }

    #[tokio::test]
    async fn other_sites_cannot_use_it() {
        let app = app(config());
        let host = ("host", "icons.example");
        for headers in [
            &[("sec-fetch-site", "cross-site")][..],
            &[("sec-fetch-site", "same-site")],
            &[("sec-fetch-site", "none")],
            &[host, ("origin", "https://evil.example")],
            &[host, ("origin", "https://icons.example.evil.example")],
            &[host, ("origin", "null")],
        ] {
            let r = send(&app, TRIANGLE, headers).await;
            assert_eq!(r.status(), StatusCode::FORBIDDEN, "{headers:?}");
        }
        for headers in [
            &[("sec-fetch-site", "same-origin")][..],
            &[host, ("origin", "http://icons.example")],
        ] {
            let r = send(&app, TRIANGLE, headers).await;
            assert_eq!(r.status(), StatusCode::OK, "{headers:?}");
        }
    }

    #[tokio::test]
    async fn one_client_cannot_keep_it_busy() {
        let mut cfg = config();
        cfg.create.per_minute = 0.001;
        cfg.create.burst = 2.0;
        let app = app(cfg);
        for _ in 0..2 {
            assert_eq!(send(&app, "x", &[]).await.status(), 422);
        }
        let r = send(&app, "x", &[]).await;
        assert_eq!(r.status(), StatusCode::TOO_MANY_REQUESTS);
        assert!(r.headers().contains_key(RETRY_AFTER));
    }

    #[tokio::test]
    async fn refuses_more_uploads_than_it_can_hold() {
        let app = app(config());
        let _all = app.create.uploads.try_acquire_many(UPLOADS as u32).unwrap();
        let r = send(&app, TRIANGLE, &[]).await;
        assert_eq!(r.status(), StatusCode::SERVICE_UNAVAILABLE);
    }

    #[test]
    fn a_request_must_name_its_page() {
        let uri = Uri::from_static("/create");
        let mut h = HeaderMap::new();
        h.insert(HOST, HeaderValue::from_static("127.0.0.1:8080"));
        assert!(!from_own_page(&h, &uri, Some("http://icons.example:81")));
        h.insert(ORIGIN, HeaderValue::from_static("http://icons.example:81"));
        assert!(!from_own_page(&h, &uri, None));
        assert!(!from_own_page(&h, &uri, Some("http://icons.example")));
        assert!(from_own_page(&h, &uri, Some("http://icons.example:81/")));
    }

    #[tokio::test]
    async fn a_client_that_leaves_does_not_free_the_place_early() {
        let app = app(config());
        let request = tokio::spawn({
            let app = app.clone();
            async move { send(&app, TRIANGLE, &[]).await }
        });
        let slot = app.create.renders.clone();
        while slot.available_permits() == 1 && !request.is_finished() {
            tokio::task::yield_now().await;
        }
        request.abort();
        let _ = request.await;
        let _place = slot.acquire_owned().await.unwrap();
        assert!(
            app.stats
                .render(0, 0, 0, 0, &Default::default())
                .contains("favicons_create_total{result=\"ok\"} 1")
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_missing_render_server_is_not_the_fault_of_the_file() {
        let mut cfg = config();
        cfg.render.sandbox = SandboxMode::Socket;
        cfg.render.socket_path = std::env::temp_dir().join("favicons-no-such.sock");
        let app = app(cfg);
        assert_eq!(send(&app, TRIANGLE, &[]).await.status(), 503);
        assert!(
            app.stats
                .render(0, 0, 0, 0, &Default::default())
                .contains("favicons_create_total{result=\"busy\"} 1")
        );
    }

    #[tokio::test]
    async fn the_mono_icon_has_its_own_place() {
        let corner = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><path fill='#e01020' d='M0 0v8h8z'/></svg>";
        let made = value(send(&app(config()), corner, &[]).await).await;
        let color = &made["headers"]["x-icon-offset"];
        assert_ne!(color, "0 0");
        assert_eq!(&made["headers"]["x-icon-mono-offset"], color);
    }
}
