//! favicons: a privacy-first website icon service that serves any site's icon as a clean,
//! sandboxed SVG with light and dark theme colours. See `README.md` and `docs/`.

mod age;
mod app;
mod baked;
mod catalog;
mod catalogs;
mod config;
mod contract;
mod create;
mod discover;
mod disk;
mod dns;
mod docs;
mod domain;
mod flight;
mod http;
mod limiter;
mod lists;
mod metrics;
mod net;
mod openapi;
mod overrides;
mod pack;
mod palette;
mod plate;
mod policy;
mod queue;
mod render;
mod sandbox;
mod server;
mod site;
mod sites;
mod slugs;
mod store;
mod studio;
mod tls;
mod trace;
mod vector;
mod visits;

use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use anyhow::Context;
use tokio::sync::watch;
use tracing_subscriber::EnvFilter;

#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() -> ExitCode {
    let mut args = std::env::args().skip(1).peekable();
    match args.peek().map(String::as_str) {
        Some("render-worker") => return sandbox::worker_main(),
        Some("sandbox-selftest") => {
            let probe = args.nth(1).unwrap_or_default();
            return sandbox::selftest(&probe);
        }
        _ => {}
    }
    match run_main(args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("Error: {e:#}");
            ExitCode::FAILURE
        }
    }
}

fn run_main(mut args: impl Iterator<Item = String>) -> anyhow::Result<()> {
    let mut render_server = false;
    let mut prerender = false;
    let mut pack: Option<(PathBuf, PathBuf)> = None;
    let mut config_path = std::env::var_os("FAVICONS_CONFIG").map(PathBuf::from);
    let mut check_only = false;
    let mut previous: Option<PathBuf> = None;
    let mut reuse = false;
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "-c" | "--config" => config_path = args.next().map(PathBuf::from),
            "--check-config" => check_only = true,
            "render-server" => render_server = true,
            "prerender" => prerender = true,
            "--previous" => {
                let dir = args.next().context("--previous needs a directory")?;
                previous = Some(dir.into());
            }
            "--reuse" => reuse = true,
            "pack" => {
                let (Some(dir), Some(out)) = (args.next(), args.next()) else {
                    anyhow::bail!("usage: favicons pack DIR OUT.pack");
                };
                pack = Some((dir.into(), out.into()));
            }
            "-V" | "--version" => {
                println!("favicons {}", env!("CARGO_PKG_VERSION"));
                return Ok(());
            }
            other => anyhow::bail!(
                "unknown argument {other}; usage: favicons [render-server | prerender [--previous DIR [--reuse]] | pack DIR OUT | render-worker | sandbox-selftest PROBE] [--config PATH] [--check-config]"
            ),
        }
    }

    anyhow::ensure!(
        previous.is_none() || prerender,
        "--previous works only with prerender"
    );
    anyhow::ensure!(!reuse || previous.is_some(), "--reuse needs --previous DIR");

    if let Some((dir, out)) = pack {
        let n = pack::write(&dir, store::LAYOUT_VERSION, &out)?;
        println!("packed {n} files into {}", out.display());
        return Ok(());
    }

    let filter = EnvFilter::try_from_env("FAVICONS_LOG").unwrap_or_else(|_| EnvFilter::new("info"));
    let json_log = std::env::var("FAVICONS_LOG_FORMAT").is_ok_and(|v| v == "json");
    if json_log {
        tracing_subscriber::fmt()
            .json()
            .with_env_filter(filter)
            .init();
    } else {
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }

    let demo = std::env::var("FAVICONS_DEMO").ok();
    if site::demo_is_locked(demo.as_deref()) && !(check_only || prerender || render_server) {
        if json_log {
            tracing::warn!("{}", site::DEMO);
        } else {
            eprintln!("{}", site::demo_notice());
        }
        std::process::exit(1);
    }

    let _ = net::crypto_provider().install_default();
    let cfg = config::Config::load(config_path.as_deref())?;
    if check_only {
        sites::check(&cfg)?;
        println!("config ok");
        return Ok(());
    }
    if cfg.server.retired_image && !prerender {
        if json_log {
            tracing::warn!("{}", site::MOVED);
        } else {
            eprintln!("{}", site::moved_notice());
        }
    }
    if render_server {
        let render = cfg.render.clone();
        return tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()?
            .block_on(sandbox::serve(&render.socket_path.clone(), render));
    }

    let mut runtime = tokio::runtime::Builder::new_multi_thread();
    if let Some(n) = cfg.server.worker_threads {
        runtime.worker_threads(n);
    }
    runtime
        .enable_all()
        .thread_stack_size(8 * 1024 * 1024)
        .max_blocking_threads(cfg.render.decode_concurrency * 2 + cfg.fetch.workers * 2 + 16)
        .build()?
        .block_on(async move {
            if prerender {
                prerender_catalogs(cfg, previous.as_deref(), reuse).await
            } else {
                run(cfg).await
            }
        })
}

const LOAD_ATTEMPTS: u32 = 4;
const LOAD_BACKOFF: std::time::Duration = std::time::Duration::from_secs(15);

async fn load_with_retry<F, Fut>(
    attempts: u32,
    backoff: std::time::Duration,
    mut load: F,
    loaded: impl Fn() -> bool,
) -> bool
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = ()>,
{
    for attempt in 1..=attempts {
        load().await;
        if loaded() {
            return true;
        }
        if attempt < attempts {
            tracing::warn!(attempt, "catalog did not load, retrying");
            tokio::time::sleep(backoff * attempt).await;
        }
    }
    false
}

fn open_previous(cfg: &config::Config, dir: &Path, reuse: bool) -> anyhow::Result<app::Previous> {
    let cache = config::Cache {
        storage: "none".into(),
        seed: Some(dir.display().to_string()),
        ..cfg.cache.clone()
    };
    let store = store::Store::new(&cache, &cfg.http_cache)?;
    Ok(app::Previous { store, reuse })
}

async fn prerender_catalogs(
    mut cfg: config::Config,
    previous: Option<&Path>,
    reuse: bool,
) -> anyhow::Result<()> {
    cfg.cache.seed = None;
    let previous = previous
        .map(|dir| open_previous(&cfg, dir, reuse))
        .transpose()?
        .map(Arc::new);
    let app = app::App::new(cfg)?;
    anyhow::ensure!(
        app.store.has_backend(),
        "prerender needs cache.storage to write into"
    );
    anyhow::ensure!(
        !app.slugs.all().is_empty(),
        "there are no catalogs to prerender"
    );
    let jobs: Vec<_> = app
        .slugs
        .all()
        .iter()
        .cloned()
        .map(|catalog| {
            let app = app.clone();
            let previous = previous.clone();
            let parallel = app.cfg.render.decode_concurrency * 2;
            tokio::spawn(async move {
                let client = app.list_client_ref();
                let loaded = load_with_retry(
                    LOAD_ATTEMPTS,
                    LOAD_BACKOFF,
                    || catalog.reload(&client),
                    || catalog.is_loaded(),
                )
                .await;
                anyhow::ensure!(loaded, "catalog {} did not load", catalog.id());
                write_catalog(&app, &catalog, parallel, previous.as_ref()).await
            })
        })
        .collect();
    for job in jobs {
        job.await??;
    }
    write_catalog_index(&app).await
}

async fn write_catalog(
    app: &std::sync::Arc<app::App>,
    catalog: &slugs::Catalog,
    parallel: usize,
    previous: Option<&Arc<app::Previous>>,
) -> anyhow::Result<()> {
    let id = catalog.id();
    let done = app.prerender(catalog, true, parallel, previous).await;
    anyhow::ensure!(!done.is_empty(), "catalog {id} has no icons");
    let listing = catalog.listing_of(&done);
    app.store.put_list(&format!("{id}.json"), listing).await
}

async fn write_catalog_index(app: &app::App) -> anyhow::Result<()> {
    let index: Vec<_> = app.slugs.all().iter().map(|c| baked::Info::of(c)).collect();
    let json = serde_json::to_vec(&index)?;
    app.store.put_list(baked::INDEX, json.into()).await
}

async fn run(cfg: config::Config) -> anyhow::Result<()> {
    let mut app = app::App::new(cfg)?;
    if !app.store.has_backend() {
        tracing::warn!(
            "cache.storage = none: icons are kept only in memory and refetched after restart"
        );
    }
    match app.cfg.render.sandbox {
        config::SandboxMode::Off => {
            tracing::warn!("render.sandbox = off: untrusted images are decoded in-process")
        }
        config::SandboxMode::Process if !cfg!(target_os = "linux") => tracing::warn!(
            "seccomp is Linux-only: render workers here are isolated by process and rlimits only"
        ),
        _ => {}
    }
    let (tx, rx) = watch::channel(false);
    tokio::spawn(async move {
        shutdown_signal().await;
        tracing::info!("shutting down");
        let _ = tx.send(true);
    });

    let mut stop = rx.clone();
    tokio::select! {
        loaded = app.load_overrides() => loaded?,
        _ = stop.changed() => return Ok(()),
    }
    app.spawn_policy_reloader();
    app.spawn_catalog_reloader();
    app.spawn_slug_reloaders();
    app.spawn_workers();
    app.spawn_disk_sweeper();
    sites::spawn(&app);

    if let Some(addr) = app.cfg.server.admin_listen {
        let admin = http::admin_router(app.clone());
        let mut rx = rx.clone();
        tokio::spawn(async move {
            match tokio::net::TcpListener::bind(addr).await {
                Ok(l) => {
                    tracing::info!(%addr, "admin listening");
                    let _ = axum::serve(l, admin)
                        .with_graceful_shutdown(async move {
                            let _ = rx.changed().await;
                        })
                        .await;
                }
                Err(e) => tracing::error!(%addr, error = %e, "admin bind failed"),
            }
        });
    }

    let server_cfg = app.cfg.server.clone();
    if app.cfg.tls.enabled {
        let tls_cfg = app.cfg.tls.clone();
        let tls = tls::Tls::load(&tls_cfg, app.challenges.clone())?;
        let acceptor = tokio_rustls::TlsAcceptor::from(std::sync::Arc::new(tls::server_config(
            tls.certs.clone(),
        )?));
        if tls_cfg.acme() {
            tls.spawn_acme(tls_cfg.clone(), rx.clone());
        }
        if let Some(addr) = tls_cfg.http_listen {
            let router = http::challenge_router(app.clone());
            let cfg = server_cfg.clone();
            let rx = rx.clone();
            tokio::spawn(async move {
                if let Err(e) = server::serve(router, addr, &cfg, None, rx).await {
                    tracing::error!(%addr, error = %e, "http listener failed");
                }
            });
        }
        let router = http::router(app.clone());
        let cfg = server_cfg.clone();
        let rx_tls = rx.clone();
        tokio::spawn(async move {
            if let Err(e) =
                server::serve(router, tls_cfg.listen, &cfg, Some(acceptor), rx_tls).await
            {
                tracing::error!(addr = %tls_cfg.listen, error = %e, "https listener failed");
            }
        });
    }
    server::serve(http::router(app), server_cfg.listen, &server_cfg, None, rx).await
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = term => {},
    }
}

#[cfg(test)]
mod tests {
    use super::load_with_retry;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::time::Duration;

    async fn run(succeed_on: u32, attempts: u32) -> (bool, u32) {
        let calls = AtomicU32::new(0);
        let ok = load_with_retry(
            attempts,
            Duration::ZERO,
            || {
                calls.fetch_add(1, Ordering::SeqCst);
                async {}
            },
            || calls.load(Ordering::SeqCst) >= succeed_on,
        )
        .await;
        (ok, calls.load(Ordering::SeqCst))
    }

    #[tokio::test]
    async fn stops_after_first_success() {
        assert_eq!(run(1, 4).await, (true, 1));
    }

    #[tokio::test]
    async fn retries_a_transient_failure() {
        assert_eq!(run(3, 4).await, (true, 3));
    }

    #[tokio::test]
    async fn gives_up_after_the_last_attempt() {
        assert_eq!(run(u32::MAX, 4).await, (false, 4));
    }
}
