use std::pin::Pin;
use std::sync::Arc;

use anyhow::Context;
use std::time::Duration;

use bytes::Bytes;
use moka::sync::Cache;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use url::Url;

use crate::age::DomainAge;
use crate::config::{Config, SandboxMode};
use crate::contract::{IconSource, MonoSource, Provenance, Slot, Style};
use crate::discover::{self, Candidate, Location, Page, Scope};
use crate::dns::{DnsError, SafeDns};
use crate::domain::{Normalized, normalize};
use crate::limiter::{ClientKeyer, RateLimiter};
use crate::metrics::{Attempt, Reason, Stage, Stats, inc, measured};
use crate::net::{FetchError, Fetched, HttpClient, KeyExchange, Redirects};
use crate::palette::Palette;
use crate::policy::Policy;
use crate::queue::FairQueue;
use crate::sandbox::Renderer;
use crate::sites::{Sites, is_background};
use crate::store::{Icon, Meta, Status, Store, now};
use crate::vector::Vector;
use crate::visits::Visits;

const OVERRIDES_WAIT: Duration = Duration::from_secs(60);
const ACCEPT_HTML: &str = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1";
const ACCEPT_IMAGE: &str =
    "image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,image/webp,image/*;q=0.8";
const MAX_MONO_ATTEMPTS: usize = 2;

pub struct App {
    pub cfg: Config,
    pub store: Store,
    pub policy: Policy,
    pub catalog: Option<crate::catalog::Catalog>,
    pub slugs: crate::catalogs::Catalogs,
    pub client: HttpClient,
    renderer: Renderer,
    dns: Arc<SafeDns>,
    list_client: HttpClient,
    pub age: Option<DomainAge>,
    pub queue: FairQueue,
    flights: crate::flight::Flights,
    pub limiter: RateLimiter,
    pub keyer: ClientKeyer,
    pub stats: Arc<Stats>,
    generated: Cache<([u8; 32], Style), Arc<Icon>>,
    pub profiles: crate::http::Profiles,
    pub challenges: Arc<crate::tls::Challenges>,
    pub site: crate::site::Site,
    generated_palettes: Cache<[u8; 32], Palette>,
    placeholders: moka::future::Cache<String, Option<String>>,
    pub instance: String,
    pub started_at: u64,
    decode_slots: Arc<Semaphore>,
    background_decode: Arc<Semaphore>,
    pub sites: Arc<Sites>,
    pub request_slots: Arc<Semaphore>,
    pub create: crate::create::Create,
}

pub struct Made {
    pub color: Vector,
    pub mono: String,
    pub palette: Palette,
}

enum Parent {
    Icon(Box<Meta>, Vec<(Slot, Vec<u8>)>),
    Missing,
    Refused,
}

impl App {
    pub fn new(cfg: Config) -> anyhow::Result<Arc<Self>> {
        Self::with_studio(cfg, crate::studio::embedded())
    }

    pub fn with_studio(
        cfg: Config,
        studio: Option<crate::studio::Studio>,
    ) -> anyhow::Result<Arc<Self>> {
        let dns = SafeDns::new(&cfg.dns, cfg.fetch.dns_timeout())?;
        let own = crate::site::public_origin(&cfg)
            .and_then(|origin| crate::domain::host_of(&origin))
            .unwrap_or_else(|| crate::overrides::OWN_DOMAIN.to_string());
        let baked = cfg.cache.seed_dir().map(crate::baked::load);
        let slugs = crate::catalogs::Catalogs::new(&cfg.catalogs, baked.unwrap_or_default());
        let site = crate::site::Site::new(&cfg, slugs.ids(), studio)?;
        let visits = Visits::new(&cfg.page_metrics, &own, site.articles());
        let stats = Arc::new(Stats::new(visits));
        let timed = stats.clone();
        let client = HttpClient::new(
            &cfg.fetch,
            dns.clone(),
            Redirects::Manual,
            KeyExchange::ClassicalFirst,
            Some(Arc::new(move || Box::new(timed.stage(Stage::Connect)))),
        )?;
        let list_client = HttpClient::new(
            &crate::config::Fetch {
                request_timeout_ms: 120_000,
                ..cfg.fetch.clone()
            },
            dns.clone(),
            Redirects::Follow,
            KeyExchange::PostQuantumFirst,
            None,
        )?;
        let mut store = Store::new(&cfg.cache, &cfg.http_cache)?;
        store.set_seeds(slugs.seeds());
        let sites = Arc::new(Sites::default());
        if let Some(disk) = &store.disk {
            disk.set_sites(sites.clone());
        }
        Ok(Arc::new(Self {
            store,
            profiles: crate::http::Profiles::new(&cfg.http_cache)?,
            challenges: Arc::new(crate::tls::Challenges::default()),
            site,
            generated_palettes: Cache::builder()
                .max_capacity(10_000)
                .time_to_idle(Duration::from_secs(3_600))
                .build(),
            instance: format!("{:032x}", rand::random::<u128>()),
            started_at: now(),
            placeholders: moka::future::Cache::builder()
                .max_capacity(64)
                .time_to_live(Duration::from_secs(86_400))
                .build(),
            policy: Policy::new(cfg.policy.clone()),
            catalog: crate::catalog::Catalog::new(&cfg.catalog.thesvg),
            slugs,
            renderer: match cfg.render.sandbox {
                SandboxMode::Off => Renderer::InProcess,
                SandboxMode::Process => Renderer::Process {
                    exe: Arc::new(std::env::current_exe().context("locating own executable")?),
                },
                SandboxMode::Socket => Renderer::Socket {
                    path: Arc::new(cfg.render.socket_path.clone()),
                },
            },
            age: DomainAge::new(list_client.clone(), &cfg.policy),
            dns,
            queue: FairQueue::new(
                cfg.fetch.queue_capacity,
                cfg.fetch.per_client_queue_capacity,
            ),
            flights: crate::flight::Flights::default(),
            limiter: RateLimiter::new(&cfg.rate_limit),
            keyer: ClientKeyer::new(cfg.client_ip.clone()),
            stats,
            generated: Cache::builder()
                .max_capacity(16 * 1024 * 1024)
                .weigher(|_: &([u8; 32], Style), v: &Arc<Icon>| {
                    (32 + v.size()).try_into().unwrap_or(u32::MAX)
                })
                .time_to_idle(Duration::from_secs(3_600))
                .build(),
            decode_slots: Arc::new(Semaphore::new(cfg.render.decode_concurrency)),
            background_decode: Arc::new(Semaphore::new(1)),
            sites,
            request_slots: Arc::new(Semaphore::new(cfg.server.max_concurrent_requests)),
            create: crate::create::Create::new(&cfg.create),
            client,
            list_client,
            cfg,
        }))
    }

    pub fn ttl_for(&self, status: Status) -> u64 {
        let c = &self.cfg.cache;
        match status {
            Status::Ok => c.ttl_secs,
            Status::NotFound => c.not_found_ttl_secs,
            Status::FetchFailed => c.fetch_failed_ttl_secs,
            Status::TooNew => c.too_new_ttl_secs,
            Status::Blocked => c.blocked_ttl_secs,
        }
    }

    pub fn is_incomplete(&self, meta: &Meta) -> bool {
        meta.upstream_skipped && !self.cfg.upstream.providers.is_empty() && !is_background()
    }

    pub fn is_stale(&self, meta: &Meta) -> bool {
        if self.is_incomplete(meta) {
            return true;
        }
        if meta.status == Status::Ok && meta.source.is_some() {
            return false;
        }
        now().saturating_sub(meta.fetched_at) >= self.ttl_for(meta.status)
    }

    pub fn warning_icon(&self, style: Style) -> Arc<Icon> {
        self.generated_icon([0; 32], style, crate::vector::warning)
    }

    fn seed(&self, seed_source: &str) -> [u8; 32] {
        let mut hasher = blake3::Hasher::new();
        hasher.update(self.cfg.identicon.salt.as_bytes());
        hasher.update(b"\0");
        hasher.update(seed_source.as_bytes());
        *hasher.finalize().as_bytes()
    }

    pub fn identicon(&self, seed_source: &str, style: Style) -> Arc<Icon> {
        let seed = self.seed(seed_source);
        self.generated_icon(seed, style, |mono| crate::vector::identicon(&seed, mono))
    }

    pub async fn analyze(&self, svg: &[u8]) -> Option<Palette> {
        let svg = std::str::from_utf8(svg).ok()?;
        let _permit = self.decode_slot().await.ok()?;
        let _timer = self.stats.stage(Stage::Palette);
        match self.renderer.analyze(&self.cfg.render, svg).await {
            Ok(p) => Some(p),
            Err(e) => {
                self.stats.fetch_error(Stage::Palette, Reason::Decode);
                tracing::debug!(error = %e, "palette analysis failed");
                None
            }
        }
    }

    async fn decode_slot(
        &self,
    ) -> anyhow::Result<(Option<OwnedSemaphorePermit>, OwnedSemaphorePermit)> {
        let _timer = self.stats.stage(Stage::DecodeWait);
        let own = if is_background() {
            Some(self.background_decode.clone().acquire_owned().await?)
        } else {
            None
        };
        Ok((own, self.decode_slots.clone().acquire_owned().await?))
    }

    pub async fn create_icon(&self, image: Vec<u8>) -> anyhow::Result<Made> {
        let color = {
            let _permit = self.decode_slot().await?;
            self.renderer.render(&self.cfg.render, image).await?
        };
        let palette = {
            let _permit = self.decode_slot().await?;
            self.renderer.analyze(&self.cfg.render, &color.svg).await?
        };
        let drawn = color.svg.clone().into_bytes();
        let mono = match crate::sandbox::accepted(self.mono_job(MonoSource::Derived, drawn).await)?
        {
            Some(mono) => mono.svg,
            None => color.svg.clone(),
        };
        let own = {
            let _permit = self.decode_slot().await?;
            crate::sandbox::accepted(self.renderer.analyze(&self.cfg.render, &mono).await)?
        };
        let palette = match own {
            Some(own) => palette.with_mono(&own),
            None => palette,
        };
        Ok(Made {
            color,
            mono,
            palette,
        })
    }

    async fn palette_of(&self, images: &[(Slot, Vec<u8>)]) -> Option<Palette> {
        let find = |slot| images.iter().find(|(s, _)| *s == slot).map(|(_, svg)| svg);
        let mut palette = self.analyze(find(Slot::Color)?).await?;
        if let Some(mono) = find(Slot::Mono) {
            palette = palette.with_mono(&self.analyze(mono).await?);
        }
        Some(palette)
    }

    fn generated_icon(
        &self,
        key: [u8; 32],
        style: Style,
        draw: impl Fn(bool) -> String,
    ) -> Arc<Icon> {
        self.generated.get_with((key, style), || {
            let palette = self.generated_palettes.get(&key).or_else(|| {
                let mut p = crate::palette::analyze_svg(&draw(false)).ok()?;
                p = p.with_mono(&crate::palette::analyze_svg(&draw(true)).ok()?);
                self.generated_palettes.insert(key, p);
                Some(p)
            });
            let data = Bytes::from(crate::vector::scope(&draw(style == Style::Mono)));
            let etag = format!("g-{}", &blake3::hash(&data).to_hex()[..20]);
            Icon::new(data, Some(&etag), None, palette)
        })
    }

    pub fn spawn_workers(self: &Arc<Self>) {
        for _ in 0..self.cfg.fetch.workers {
            let app = self.clone();
            tokio::spawn(async move {
                loop {
                    let (domain, waited) = app.queue.pop().await;
                    app.work(&domain, waited).await;
                    app.queue.complete(&domain);
                }
            });
        }
    }

    async fn flight_of<'a>(&'a self, domain: &'a str) -> Option<crate::flight::Flight<'a>> {
        match self.parent_of(domain) {
            None => Some(self.flights.board(domain).await),
            Some(_) => None,
        }
    }

    pub async fn keep_fresh(&self, domain: &str) {
        let _flight = self.flight_of(domain).await;
        let Ok(prev) = self.store.try_meta(domain).await else {
            return;
        };
        let prev = prev.map(Arc::new);
        match &prev {
            Some(meta) if crate::sites::next_check(self, domain, meta) > now() => {
                self.refresh(meta).await;
            }
            _ => measured(false, self.load(domain, prev)).await,
        }
    }

    async fn save(&self, meta: Meta, images: Images) {
        if is_background() {
            self.store.put_cold(meta, images).await;
        } else {
            self.store.put(meta, images).await;
        }
    }

    async fn work(&self, domain: &str, waited: Duration) {
        let _flight = self.flight_of(domain).await;
        let prev = self.store.meta(domain).await;
        if let Some(prev) = &prev
            && !self.is_stale(prev)
            && (!Self::needs_refresh(prev) || self.refresh(prev).await)
        {
            return;
        }
        self.stats.stage_took(Stage::Queue, waited);
        measured(true, self.load(domain, prev)).await;
    }

    async fn load(&self, domain: &str, prev: Option<Arc<Meta>>) {
        let started = std::time::Instant::now();
        let timer = self.stats.stage(Stage::Total);
        let limit = self.cfg.fetch.job_timeout();
        let loaded = match tokio::time::timeout(limit, self.fetch_domain(domain)).await {
            Ok(loaded) => loaded,
            Err(_) => {
                self.stats.fetch_error(Stage::Total, Reason::Timeout);
                Meta::new(domain, Status::FetchFailed).into()
            }
        };
        let Loaded {
            mut meta,
            mut images,
            source,
            ..
        } = loaded;
        let failed = matches!(meta.status, Status::NotFound | Status::FetchFailed);
        let asked = prev.as_ref().is_some_and(|p| {
            matches!(p.status, Status::NotFound | Status::FetchFailed) && !p.upstream_skipped
        });
        meta.upstream_skipped =
            failed && !asked && is_background() && !self.cfg.upstream.providers.is_empty();
        let failures = match meta.status {
            Status::Ok => 0,
            _ => prev.as_ref().map_or(0, |p| p.failures).saturating_add(1),
        };
        let is_icon = |m: &Arc<Meta>| m.status == Status::Ok;
        let prev = match prev.filter(is_icon) {
            None if failed => self.store.meta(domain).await.filter(is_icon),
            prev => prev,
        };
        self.stats.fetched(meta.status, prev.is_some(), source);
        let own = prev.as_ref().is_some_and(|prev| !prev.inherited);
        let parent = if failed && !own {
            self.inherit(domain).await
        } else {
            Parent::Missing
        };
        match (parent, &prev) {
            (Parent::Icon(found, copies), _) => {
                let fetched_at = found.fetched_at.min(self.retry_like(meta.status));
                meta = Meta {
                    fetched_at,
                    ..*found
                };
                images = copies;
            }
            (Parent::Missing, Some(prev)) if failed => {
                images = self.renewed(prev).await;
                meta = Meta {
                    fetched_at: self.retry_like(Status::FetchFailed),
                    ..(**prev).clone()
                };
            }
            _ => {}
        }
        if meta.status == Status::Ok
            && meta.palette.is_none()
            && images.iter().any(|(s, _)| *s == Slot::Color)
        {
            meta.palette = self.palette_of(&images).await;
            meta.palette_rev = crate::palette::REVISION;
        }
        meta.mono_rev = crate::render::MONO_REVISION;
        meta.failures = failures;
        meta.failed_at = (failures > 0).then(now);
        let ms = started.elapsed().as_millis() as u64;
        if is_background() {
            tracing::debug!(domain, status = ?meta.status, ms, "fetched for sites.lists");
        } else {
            tracing::info!(domain, status = ?meta.status, ms, "fetched");
        }
        self.save(meta, images).await;
        drop(timer);
    }

    async fn renewed(&self, meta: &Meta) -> Images {
        let mut images = Vec::new();
        if self.cfg.cache.is_local_dir() {
            return images;
        }
        for (slot, there) in [
            (Slot::Color, meta.color.is_some()),
            (Slot::Mono, meta.mono.is_some()),
        ] {
            if there && let Some(icon) = self.store.image(meta, slot).await {
                images.push((slot, icon.raw().to_vec()));
            }
        }
        images
    }

    fn vouched_for(&self, site: &str) -> bool {
        is_background() || self.sites.contains(site)
    }

    fn retry_like(&self, status: Status) -> u64 {
        let ttl = self.cfg.cache.ttl_secs;
        now()
            .saturating_sub(ttl)
            .saturating_add(self.ttl_for(status).min(ttl))
    }

    fn normalize(&self, host: &str) -> Option<Normalized> {
        let p = &self.cfg.policy;
        normalize(host, p.collapse_private_suffixes, &p.deny_suffixes)
    }

    pub fn site_of(&self, n: &Normalized) -> String {
        if self.store.is_override(&n.registrable) {
            return n.registrable.clone();
        }
        let p = &self.cfg.policy;
        n.site(p.subdomains, p.collapse_private_suffixes)
            .to_string()
    }

    pub fn site(&self, raw: &str) -> Option<String> {
        self.normalize(raw).map(|n| self.site_of(&n))
    }

    fn registrable(&self, site: &str) -> String {
        self.normalize(site)
            .map_or_else(|| site.to_string(), |n| n.registrable)
    }

    pub fn parent_of(&self, site: &str) -> Option<String> {
        if crate::slugs::parse_key(site).is_some() {
            return None;
        }
        Some(self.registrable(site)).filter(|parent| parent != site)
    }

    pub fn refuses(&self, site: &str) -> bool {
        !self.store.is_override(site) && self.policy.is_blocked(site, site)
    }

    pub async fn stand_in(&self, site: &str) -> Option<Arc<Meta>> {
        let parent = self.parent_of(site).filter(|p| !self.refuses(p))?;
        let meta = self.store.meta(&parent).await?;
        (meta.status == Status::Ok).then_some(meta)
    }

    async fn fresh(&self, domain: &str) -> Option<Arc<Meta>> {
        let meta = self.store.meta(domain).await?;
        (!self.is_stale(&meta) && !Self::needs_refresh(&meta)).then_some(meta)
    }

    async fn loaded(&self, domain: &str) -> Option<Arc<Meta>> {
        if let Some(meta) = self.fresh(domain).await {
            return Some(meta);
        }
        let _flight = self.flights.board(domain).await;
        let known = self.store.meta(domain).await;
        match &known {
            Some(meta) if !self.is_stale(meta) => {
                self.refresh(meta).await;
            }
            _ => self.load(domain, known).await,
        }
        self.store.meta(domain).await
    }

    fn inherit<'a>(&'a self, domain: &'a str) -> Pin<Box<dyn Future<Output = Parent> + Send + 'a>> {
        Box::pin(async move {
            let Some(parent) = self.parent_of(domain) else {
                return Parent::Missing;
            };
            if self.refuses(&parent) {
                return Parent::Refused;
            }
            let Some(meta) = self.loaded(&parent).await else {
                return Parent::Missing;
            };
            match meta.status {
                Status::Ok => {}
                Status::Blocked | Status::TooNew => return Parent::Refused,
                Status::NotFound | Status::FetchFailed => return Parent::Missing,
            }
            let mut images = Vec::new();
            for (slot, there) in [
                (Slot::Color, meta.color.is_some()),
                (Slot::Mono, meta.mono.is_some()),
            ] {
                if there {
                    let Some(icon) = self.store.image(&meta, slot).await else {
                        return Parent::Missing;
                    };
                    images.push((slot, icon.raw().to_vec()));
                }
            }
            let meta = Meta {
                domain: domain.into(),
                inherited: true,
                ..(*meta).clone()
            };
            Parent::Icon(Box::new(meta), images)
        })
    }

    fn palette_outdated(meta: &Meta) -> bool {
        meta.palette.is_none() || meta.palette_rev < crate::palette::REVISION
    }

    fn mono_outdated(meta: &Meta) -> bool {
        meta.mono_rev < crate::render::MONO_REVISION
            && (meta.mono.is_none() || meta.mono_source == Some(MonoSource::Derived))
    }

    pub fn needs_refresh(meta: &Meta) -> bool {
        meta.status == Status::Ok
            && meta.color.is_some()
            && meta.source.as_deref() != Some(crate::overrides::SOURCE)
            && (Self::palette_outdated(meta) || Self::mono_outdated(meta))
    }

    async fn refresh(&self, prev: &Meta) -> bool {
        if !Self::needs_refresh(prev) {
            return false;
        }
        let Some(color) = self.store.image(prev, Slot::Color).await else {
            return false;
        };
        let mut meta = prev.clone();
        let mut images = vec![(Slot::Color, color.raw().to_vec())];
        let derived = if Self::mono_outdated(prev) {
            self.mono_job(MonoSource::Derived, color.raw().to_vec())
                .await
                .ok()
        } else {
            None
        };
        if let Some(v) = derived {
            let etag = blake3::hash(v.svg.as_bytes()).to_hex()[..20].to_string();
            meta.etags
                .insert(crate::store::object_name(Slot::Mono).into(), etag);
            meta.mono = Some(v.origin);
            meta.mono_source = Some(MonoSource::Derived);
            images.push((Slot::Mono, v.svg.into_bytes()));
        } else if prev.mono.is_some()
            && let Some(mono) = self.store.image(prev, Slot::Mono).await
        {
            images.push((Slot::Mono, mono.raw().to_vec()));
        }
        match self.palette_of(&images).await {
            Some(palette) => {
                meta.palette = Some(palette);
                meta.palette_rev = crate::palette::REVISION;
            }
            None if Self::palette_outdated(prev) => return false,
            None => {}
        }
        meta.mono_rev = crate::render::MONO_REVISION;
        self.save(meta, images).await;
        true
    }

    async fn fetch_domain(&self, domain: &str) -> Loaded {
        if let Some((id, slug)) = crate::slugs::parse_key(domain) {
            return self.fetch_catalog_item(domain, id, slug).await;
        }
        let too_new = match &self.age {
            Some(age) if !self.vouched_for(domain) => {
                let _timer = self.stats.stage(Stage::Age);
                age.is_too_new(&self.registrable(domain)).await
            }
            _ => false,
        };
        if too_new {
            return Meta::new(domain, Status::TooNew).into();
        }
        let dns = &self.dns;
        let timer = self.stats.stage(Stage::Dns);
        let site = lookup_site(domain, |host| async move {
            let answer = dns.resolve(&host).await;
            match answer {
                Err(DnsError::Timeout) => self.stats.fetch_error(Stage::Dns, Reason::Timeout),
                Err(DnsError::Failed(_)) => self.stats.fetch_error(Stage::Dns, Reason::Dns),
                _ => {}
            }
            answer
        })
        .await;
        drop(timer);
        match site {
            SiteLookup::Blocked => {
                tracing::debug!(domain, "blocked by the filtering DNS resolver");
                return Meta::new(domain, Status::Blocked).into();
            }
            SiteLookup::NotFound => {
                tracing::debug!(domain, "domain does not resolve");
                return Meta::new(domain, Status::NotFound).into();
            }
            SiteLookup::Resolvable => {}
        }
        if let Some(found) = self.try_curated(domain).await {
            return found;
        }
        let f = &self.cfg.fetch;
        let mut origin = None;
        let mut candidates = Vec::new();
        let mut reachable = false;
        let mut manifest_declared = false;

        for root in site_roots(domain) {
            let Ok(url) = Url::parse(&root) else { continue };
            if !self.client.urls().allows(&url) {
                continue;
            }
            match self
                .get_checked(Stage::Html, domain, &url, ACCEPT_HTML, f.max_html_bytes)
                .await
            {
                Ok(page) => {
                    reachable = true;
                    let base = page.final_url.clone();
                    if let Some(p) = self.parse_page(&page.final_url, page.bytes).await {
                        candidates.extend(p.icons);
                        if let Some(m) = p.manifest {
                            manifest_declared = true;
                            if !discover::has_large(&candidates) {
                                candidates.extend(self.fetch_manifest(domain, &m).await);
                            }
                        }
                    }
                    origin = Some(base);
                    break;
                }
                Err(
                    FetchError::Status(_) | FetchError::Forbidden | FetchError::TooManyRedirects,
                ) => {
                    reachable = true;
                    origin.get_or_insert(url);
                }
                Err(e) => tracing::debug!(domain, root, error = %e, "root fetch failed"),
            }
        }
        let origin =
            origin.unwrap_or_else(|| Url::parse(&format!("https://{domain}/")).expect("valid url"));
        if reachable && !manifest_declared && !discover::has_large(&candidates) {
            for url in discover::guessed_manifests(&origin) {
                let mut found = self.fetch_manifest(domain, &url).await;
                for icon in &mut found {
                    icon.source = IconSource::ManifestGuessed;
                }
                if !found.is_empty() {
                    tracing::debug!(domain, url = %url, "guessed manifest found");
                    candidates.extend(found);
                    break;
                }
            }
        }
        candidates.extend(discover::default_candidates(&origin));
        tracing::debug!(
            domain,
            total = candidates.len(),
            mono = candidates.iter().filter(|c| c.mono).count(),
            "candidates discovered"
        );

        let mut meta = Meta::new(domain, Status::NotFound);
        let mut images: Vec<(Slot, Vec<u8>)> = Vec::new();
        let ranked = discover::rank(candidates.clone());
        let tries = ranked.into_iter().take(f.max_candidates);
        let (found, answered) = self.first_usable(domain, tries).await;
        let any_transport_ok = reachable || answered;
        let mut won = None;
        if let Some((source, vector)) = found {
            won = Some(source);
            let etag = blake3::hash(vector.svg.as_bytes()).to_hex()[..20].to_string();
            meta.etags
                .insert(crate::store::object_name(Slot::Color).into(), etag);
            meta.color = Some(vector.origin);
            meta.provenance = Some(Provenance::Site);
            images.push((Slot::Color, vector.svg.into_bytes()));
        }
        if meta.color.is_none() && !is_background() && self.parent_of(domain).is_none() {
            for template in &self.cfg.upstream.providers {
                let Some(url) = crate::config::Upstream::url(template, domain) else {
                    continue;
                };
                let host = url.host_str().unwrap_or_default().to_string();
                let cand = Candidate {
                    location: Location::Remote(url),
                    source: IconSource::Upstream,
                    declared: 0,
                    svg: false,
                    theme: None,
                    mono: false,
                };
                let tried = self.try_candidate(domain, cand).await;
                let mut result = tried.result();
                let Tried::Icon(vector) = tried else {
                    self.stats.candidate(IconSource::Upstream, result);
                    continue;
                };
                let etag = blake3::hash(vector.svg.as_bytes()).to_hex()[..20].to_string();
                let placeholder = self.placeholder(template).await;
                if placeholder.as_deref() == Some(etag.as_str()) {
                    result = Attempt::Rejected;
                }
                self.stats.candidate(IconSource::Upstream, result);
                if result == Attempt::Rejected {
                    tracing::debug!(
                        domain,
                        upstream = host,
                        "upstream answered with its placeholder"
                    );
                    continue;
                }
                tracing::debug!(domain, upstream = host, "icon taken from upstream provider");
                meta.etags
                    .insert(crate::store::object_name(Slot::Color).into(), etag);
                meta.color = Some(vector.origin);
                meta.upstream = Some(host);
                meta.provenance = Some(Provenance::Upstream);
                won = Some(IconSource::Upstream);
                images.push((Slot::Color, vector.svg.into_bytes()));
                break;
            }
        }
        if let Some((source, vector)) = self.monochrome(domain, &candidates, &images).await {
            let etag = blake3::hash(vector.svg.as_bytes()).to_hex()[..20].to_string();
            meta.etags
                .insert(crate::store::object_name(Slot::Mono).into(), etag);
            meta.mono = Some(vector.origin);
            meta.mono_source = Some(source);
            images.push((Slot::Mono, vector.svg.into_bytes()));
        }
        meta.status = if !images.is_empty() {
            Status::Ok
        } else if any_transport_ok {
            Status::NotFound
        } else {
            Status::FetchFailed
        };
        Loaded {
            meta,
            images,
            source: won,
            unreachable: false,
        }
    }

    async fn first_usable(
        &self,
        domain: &str,
        candidates: impl Iterator<Item = Candidate>,
    ) -> (Option<(IconSource, Vector)>, bool) {
        let mut answered = false;
        for cand in candidates {
            let label = match &cand.location {
                Location::Remote(u) => u.to_string(),
                Location::Inline(b) => format!("inline:{}b", b.len()),
            };
            let source = cand.source;
            let tried = self.try_candidate(domain, cand).await;
            self.stats.candidate(source, tried.result());
            answered |= tried.transport_ok();
            let Tried::Icon(vector) = tried else { continue };
            tracing::debug!(
                domain,
                location = label,
                origin = vector.origin.as_str(),
                bytes = vector.svg.len(),
                "icon selected"
            );
            return (Some((source, vector)), answered);
        }
        (None, answered)
    }

    async fn placeholder(&self, template: &str) -> Option<String> {
        self.placeholders
            .try_get_with(template.to_string(), async {
                let probe = format!("zq{:010x}-absent.com", rand::random::<u64>() >> 24);
                let url = crate::config::Upstream::url(template, &probe).ok_or(())?;
                let cand = Candidate {
                    location: Location::Remote(url),
                    source: IconSource::Upstream,
                    declared: 0,
                    svg: false,
                    theme: None,
                    mono: false,
                };
                match measured(false, self.try_candidate(&probe, cand)).await {
                    Tried::Icon(v) => Ok(Some(
                        blake3::hash(v.svg.as_bytes()).to_hex()[..20].to_string(),
                    )),
                    tried if tried.transport_ok() => Ok(None),
                    _ => Err(()),
                }
            })
            .await
            .ok()
            .flatten()
    }

    fn scope(&self) -> Scope {
        Scope {
            urls: self.client.urls().clone(),
            max_inline: self.cfg.fetch.max_icon_bytes,
        }
    }

    async fn host_allowed(&self, site: &str, url: &Url) -> Result<(), &'static str> {
        let host = url.host_str().ok_or("no host")?;
        if !matches!(url.host(), Some(url::Host::Domain(_))) {
            if !self.client.urls().allows(url) {
                return Err("ip hosts not allowed");
            }
            return if self.policy.is_blocked(host, host) {
                Err("blocklisted")
            } else {
                Ok(())
            };
        }
        let n = self.normalize(host).ok_or("not a public domain")?;
        if self.policy.is_blocked(&n.host, &n.registrable) {
            return Err("blocklisted");
        }
        if n.registrable == self.registrable(site) {
            return Ok(());
        }
        if let Some(age) = &self.age
            && !self.vouched_for(site)
            && age.is_too_new(&n.registrable).await
        {
            return Err("domain too new");
        }
        Ok(())
    }

    async fn get_checked(
        &self,
        stage: Stage,
        site: &str,
        url: &Url,
        accept: &str,
        max: usize,
    ) -> Result<Fetched, FetchError> {
        let _timer = self.stats.stage(stage);
        let head_only = stage == Stage::Html;
        let fetched = self.follow(site, url, accept, max, head_only).await;
        if let Err(e) = &fetched {
            self.stats.fetch_error(stage, Reason::of(e));
        }
        fetched
    }

    async fn follow(
        &self,
        site: &str,
        url: &Url,
        accept: &str,
        max: usize,
        head_only: bool,
    ) -> Result<Fetched, FetchError> {
        let mut current = url.clone();
        for _ in 0..=self.cfg.fetch.max_redirects {
            if let Err(reason) = self.host_allowed(site, &current).await {
                tracing::debug!(site, url = %current, reason, "host rejected");
                return Err(FetchError::Forbidden);
            }
            let res = if head_only {
                self.client.get_head(&current, accept, max).await
            } else {
                self.client.get(&current, accept, max).await
            };
            match res {
                Err(FetchError::Redirect(next)) => current = next,
                other => return other,
            }
        }
        Err(FetchError::TooManyRedirects)
    }

    async fn parse_page(&self, url: &Url, html: Vec<u8>) -> Option<Page> {
        let _permit = self.decode_slot().await.ok()?;
        let _timer = self.stats.stage(Stage::Parse);
        match self
            .renderer
            .parse_html(&self.cfg.render, url, &self.scope(), html)
            .await
        {
            Ok(p) => Some(p),
            Err(e) => {
                self.stats.fetch_error(Stage::Parse, Reason::Decode);
                tracing::debug!(url = %url, error = %e, "html rejected");
                None
            }
        }
    }

    async fn fetch_manifest(&self, site: &str, url: &Url) -> Vec<Candidate> {
        let accept = "application/manifest+json, application/json;q=0.9";
        let max = self.cfg.fetch.max_manifest_bytes;
        let Ok(resp) = self
            .get_checked(Stage::Manifest, site, url, accept, max)
            .await
        else {
            return vec![];
        };
        let Ok(_permit) = self.decode_slot().await else {
            return vec![];
        };
        let _timer = self.stats.stage(Stage::Parse);
        self.renderer
            .parse_manifest(&self.cfg.render, &resp.final_url, &self.scope(), resp.bytes)
            .await
            .unwrap_or_else(|_| {
                self.stats.fetch_error(Stage::Parse, Reason::Decode);
                vec![]
            })
    }

    async fn monochrome(
        &self,
        domain: &str,
        candidates: &[Candidate],
        color: &[(Slot, Vec<u8>)],
    ) -> Option<(MonoSource, Vector)> {
        for cand in discover::rank_mono(candidates)
            .into_iter()
            .take(MAX_MONO_ATTEMPTS)
        {
            let bytes = match cand.location {
                Location::Inline(b) => b,
                Location::Remote(url) => {
                    let max = self.cfg.fetch.max_icon_bytes;
                    match self
                        .get_checked(Stage::Image, domain, &url, ACCEPT_IMAGE, max)
                        .await
                    {
                        Ok(r) => r.bytes,
                        Err(e) => {
                            tracing::debug!(domain, url = %url, error = %e, "mask icon fetch failed");
                            continue;
                        }
                    }
                }
            };
            match self.mono_job(MonoSource::MaskIcon, bytes).await {
                Ok(v) => return Some((MonoSource::MaskIcon, v)),
                Err(e) => tracing::debug!(domain, error = %e, "mask icon rejected"),
            }
        }
        let source = color.iter().find(|(s, _)| *s == Slot::Color)?;
        match self.mono_job(MonoSource::Derived, source.1.clone()).await {
            Ok(v) => Some((MonoSource::Derived, v)),
            Err(e) => {
                tracing::debug!(domain, error = %e, "monochrome derivation failed");
                None
            }
        }
    }

    async fn mono_job(&self, source: MonoSource, bytes: Vec<u8>) -> anyhow::Result<Vector> {
        let _permit = self.decode_slot().await?;
        let _timer = self.stats.stage(Stage::Mono);
        let made = self.renderer.mono(&self.cfg.render, source, bytes).await;
        if made.is_err() {
            self.stats.fetch_error(Stage::Mono, Reason::Decode);
        }
        made
    }

    async fn try_candidate(&self, domain: &str, cand: Candidate) -> Tried {
        let bytes = match cand.location {
            Location::Inline(b) => b,
            Location::Remote(url) => {
                let max = self.cfg.fetch.max_icon_bytes;
                match self
                    .get_checked(Stage::Image, domain, &url, ACCEPT_IMAGE, max)
                    .await
                {
                    Ok(r) => r.bytes,
                    Err(e) => {
                        tracing::debug!(domain, url = %url, error = %e, "icon fetch failed");
                        let answered = matches!(
                            e,
                            FetchError::Status(_) | FetchError::TooLarge(_) | FetchError::Forbidden
                        );
                        return Tried::FetchFailed {
                            answered,
                            temporary: e.is_temporary(),
                        };
                    }
                }
            }
        };
        let Ok(_permit) = self.decode_slot().await else {
            return Tried::Rejected;
        };
        let _timer = self.stats.stage(Stage::Render);
        match self.renderer.render(&self.cfg.render, bytes).await {
            Ok(v) => Tried::Icon(v),
            Err(e) => {
                inc(&self.stats.decode_errors);
                self.stats.fetch_error(Stage::Render, Reason::Decode);
                tracing::debug!(domain, error = %e, "icon rejected");
                Tried::Rejected
            }
        }
    }

    pub fn spawn_catalog_reloader(self: &Arc<Self>) {
        if self.catalog.is_none() {
            return;
        }
        let app = self.clone();
        tokio::spawn(async move {
            let every = Duration::from_secs(app.cfg.catalog.thesvg.reload_secs.max(3_600));
            loop {
                if let Some(catalog) = &app.catalog {
                    catalog.reload(&app.list_client).await;
                }
                tokio::time::sleep(every).await;
            }
        });
    }

    async fn bimi_logo(&self, domain: &str) -> Option<Url> {
        if !self.cfg.bimi.enabled {
            return None;
        }
        let _timer = self.stats.stage(Stage::Dns);
        let records = self
            .dns
            .txt(&format!("default._bimi.{domain}"))
            .await
            .ok()?;
        crate::dns::bimi_location(&records)
    }

    async fn try_curated(&self, domain: &str) -> Option<Loaded> {
        let mut sources: Vec<(Url, Provenance, Option<String>, Option<Url>)> = Vec::new();
        if let Some(url) = self.bimi_logo(domain).await {
            sources.push((url, Provenance::Bimi, None, None));
        }
        if let Some(entry) = self.catalog.as_ref().and_then(|c| c.lookup(domain)) {
            sources.push((
                entry.color,
                Provenance::Thesvg,
                Some(entry.license),
                entry.mono,
            ));
        }
        for (url, provenance, license, mono_url) in sources {
            let source = curated_source(provenance);
            if let Ok((meta, images)) = self
                .curated(
                    domain,
                    domain,
                    Location::Remote(url),
                    true,
                    provenance,
                    license,
                    mono_url.map(Location::Remote),
                )
                .await
            {
                return Some(Loaded {
                    meta,
                    images,
                    source: Some(source),
                    unreachable: false,
                });
            }
        }
        None
    }

    pub async fn load_overrides(self: &mut Arc<Self>) -> anyhow::Result<()> {
        let dir = self.cfg.overrides.dir.trim().to_string();
        if dir.is_empty() {
            return Ok(());
        }
        let found = match crate::overrides::scan(dir.as_ref()) {
            Ok(found) => found,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                tracing::warn!(dir, error = %e, "overrides.dir is not readable; running without it");
                return Ok(());
            }
        };
        if found.is_empty() {
            return Ok(());
        }
        self.renderer
            .wait_ready(OVERRIDES_WAIT)
            .await
            .context("overrides need the render server, which did not answer")?;
        tracing::info!(dir, hosts = found.len(), "loading overrides");
        let slots = Arc::new(Semaphore::new(self.cfg.render.decode_concurrency));
        let mut jobs = tokio::task::JoinSet::new();
        for (host, files) in found {
            let app = self.clone();
            let slots = slots.clone();
            jobs.spawn(async move {
                let _slot = slots.acquire_owned().await.ok()?;
                let entry = app.render_override(&host, files).await;
                if let Err(e) = &entry {
                    tracing::warn!(host, error = format!("{e:#}"), "override skipped");
                }
                entry.ok()
            });
        }
        let entries: Vec<_> = jobs.join_all().await.into_iter().flatten().collect();
        let count = entries.len();
        let app = Arc::get_mut(self).context("overrides load before the app is shared")?;
        for (meta, images) in entries {
            app.store.add_override(meta, images);
        }
        tracing::info!(dir, count, "overrides loaded");
        Ok(())
    }

    async fn render_override(
        &self,
        host: &str,
        files: crate::overrides::Files,
    ) -> anyhow::Result<crate::overrides::Rendered> {
        let max_file = self.cfg.fetch.max_icon_bytes;
        let max_svg = self.cfg.render.max_svg_bytes.min(max_file);
        let read = |path: std::path::PathBuf| async move {
            let svg = path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("svg"));
            let max = if svg { max_svg } else { max_file };
            let size = tokio::fs::metadata(&path).await?.len();
            anyhow::ensure!(size <= max as u64, "{} is over {max} bytes", path.display());
            tokio::fs::read(&path)
                .await
                .with_context(|| format!("reading {}", path.display()))
        };
        let color = read(files.color.context("only a mono icon was given")?).await?;
        let mono = match files.mono {
            Some(path) => Some(read(path).await?),
            None => None,
        };
        let has_mono = mono.is_some();
        let (mut meta, images) = self
            .curated(
                host,
                host,
                Location::Inline(color),
                true,
                Provenance::Override,
                None,
                mono.map(Location::Inline),
            )
            .await
            .ok()
            .context("the image could not be used")?;
        if has_mono && meta.mono_source != Some(MonoSource::MaskIcon) {
            tracing::warn!(host, "the mono icon could not be used; derived one instead");
        }
        let palette = self.palette_of(&images).await;
        meta.palette = Some(palette.context("the colours could not be read")?);
        meta.palette_rev = crate::palette::REVISION;
        meta.mono_rev = crate::render::MONO_REVISION;
        meta.source = Some(crate::overrides::SOURCE.into());
        Ok((meta, images))
    }

    async fn fetch_catalog_item(&self, key: &str, id: &str, slug: &str) -> Loaded {
        let Some(catalog) = self.slugs.get(id) else {
            return Meta::new(key, Status::NotFound).into();
        };
        let Some(entry) = catalog.lookup(slug) else {
            return Meta::new(key, Status::NotFound).into();
        };
        if entry.dropped {
            catalog.wake.notify_one();
            return Meta::new(key, Status::FetchFailed).into();
        }
        let source = entry.source.clone();
        let site = entry
            .color
            .host_str()
            .and_then(|h| self.normalize(h))
            .map(|n| n.registrable)
            .unwrap_or_default();
        let svg = entry.inline.is_some() || entry.color.path().ends_with(".svg");
        let mono = match (entry.mono_inline, entry.mono) {
            (Some(body), _) => Some(Location::Inline(body)),
            (None, url) => url.map(Location::Remote),
        };
        let location = if let Some(body) = entry.inline {
            Location::Inline(body)
        } else {
            match &entry.tint {
                Some(hex) => {
                    let max = self.cfg.fetch.max_icon_bytes;
                    let r = match self
                        .get_checked(Stage::Image, &site, &entry.color, ACCEPT_IMAGE, max)
                        .await
                    {
                        Ok(r) => r,
                        Err(e) => {
                            self.stats
                                .candidate(IconSource::Catalog, Attempt::FetchFailed);
                            return Loaded {
                                unreachable: e.is_temporary(),
                                ..Meta::new(key, Status::FetchFailed).into()
                            };
                        }
                    };
                    match crate::slugs::tint_svg(&r.bytes, hex) {
                        Some(tinted) => Location::Inline(tinted),
                        None => {
                            self.stats.candidate(IconSource::Catalog, Attempt::Rejected);
                            return Meta::new(key, Status::FetchFailed).into();
                        }
                    }
                }
                None => Location::Remote(entry.color.clone()),
            }
        };
        match self
            .curated(
                key,
                &site,
                location,
                svg,
                Provenance::Catalog,
                Some(entry.license),
                mono,
            )
            .await
        {
            Ok((mut meta, images)) => {
                meta.source = source;
                Loaded {
                    meta,
                    images,
                    source: Some(IconSource::Catalog),
                    unreachable: false,
                }
            }
            Err(tried) => Loaded {
                unreachable: tried.is_temporary(),
                ..Meta::new(key, Status::FetchFailed).into()
            },
        }
    }

    #[allow(clippy::too_many_arguments)]
    async fn curated(
        &self,
        domain: &str,
        site: &str,
        location: Location,
        svg: bool,
        provenance: Provenance,
        license: Option<String>,
        mono: Option<Location>,
    ) -> Result<(Meta, Images), Tried> {
        {
            let label = match &location {
                Location::Remote(url) => url.to_string(),
                Location::Inline(_) => "inline".to_string(),
            };
            let source = curated_source(provenance);
            let cand = Candidate {
                location,
                source,
                declared: discover::SIZE_ANY,
                svg,
                theme: None,
                mono: false,
            };
            let tried = self.try_candidate(site, cand).await;
            self.stats.candidate(source, tried.result());
            let vector = match tried {
                Tried::Icon(vector) => vector,
                missed => return Err(missed),
            };
            tracing::debug!(
                domain,
                location = label,
                provenance = provenance.as_str(),
                "curated icon selected"
            );
            let mut meta = Meta::new(domain, Status::Ok);
            meta.provenance = Some(provenance);
            meta.license = license;
            let etag = blake3::hash(vector.svg.as_bytes()).to_hex()[..20].to_string();
            meta.etags
                .insert(crate::store::object_name(Slot::Color).into(), etag);
            meta.color = Some(vector.origin);
            let colour_svg = vector.svg.into_bytes();
            let mask = match mono {
                Some(Location::Inline(bytes)) => Some(bytes),
                Some(Location::Remote(url)) => self
                    .get_checked(
                        Stage::Image,
                        site,
                        &url,
                        ACCEPT_IMAGE,
                        self.cfg.fetch.max_icon_bytes,
                    )
                    .await
                    .ok()
                    .map(|r| r.bytes),
                None => None,
            };
            let mut mono = None;
            if let Some(bytes) = mask
                && let Ok(v) = self.mono_job(MonoSource::MaskIcon, bytes).await
            {
                mono = Some((MonoSource::MaskIcon, v));
            }
            if mono.is_none()
                && let Ok(v) = self.mono_job(MonoSource::Derived, colour_svg.clone()).await
            {
                mono = Some((MonoSource::Derived, v));
            }
            let mut images = vec![(Slot::Color, colour_svg)];
            if let Some((source, v)) = mono {
                let etag = blake3::hash(v.svg.as_bytes()).to_hex()[..20].to_string();
                meta.etags
                    .insert(crate::store::object_name(Slot::Mono).into(), etag);
                meta.mono = Some(v.origin);
                meta.mono_source = Some(source);
                images.push((Slot::Mono, v.svg.into_bytes()));
            }
            Ok((meta, images))
        }
    }

    pub fn spawn_disk_sweeper(self: &Arc<Self>) {
        let Some(disk) = self.store.disk.clone() else {
            return;
        };
        let app = self.clone();
        tokio::spawn(async move {
            if app.cfg.sites.is_on() {
                app.sites.loaded().await;
            }
            loop {
                let d = disk.clone();
                let Ok(sweep) = tokio::task::spawn_blocking(move || d.sweep()).await else {
                    break;
                };
                app.store.forget(&sweep.evicted);
                if sweep.evicted.is_empty() {
                    tracing::debug!(
                        bytes = sweep.bytes,
                        entries = sweep.entries,
                        "disk cache measured"
                    );
                } else {
                    tracing::info!(
                        evicted = sweep.evicted.len(),
                        bytes = sweep.bytes,
                        entries = sweep.entries,
                        "disk cache trimmed"
                    );
                }
                tokio::time::sleep(Duration::from_secs(60)).await;
                if !disk.needs_sweep() {
                    let _ = tokio::time::timeout(Duration::from_secs(3_600), disk.wake.notified())
                        .await;
                }
            }
        });
    }

    pub fn list_client_ref(&self) -> HttpClient {
        self.list_client.clone()
    }

    pub(crate) async fn settle_catalog(self: &Arc<Self>, catalog: &crate::slugs::Catalog) {
        if catalog.prerender() && self.store.has_backend() {
            self.prerender(catalog, false, 1, None).await;
            return;
        }
        let mut seeded = std::collections::HashSet::new();
        for (slug, source) in catalog.sources(false) {
            let key = crate::slugs::key(catalog.id(), &slug);
            if self.store.seed_source(&key).await == Some(source) {
                seeded.insert(slug);
            }
        }
        if !seeded.is_empty() {
            catalog.drop_sources(&seeded);
        }
    }

    pub(crate) async fn prerender(
        self: &Arc<Self>,
        catalog: &crate::slugs::Catalog,
        remote: bool,
        parallel: usize,
        previous: Option<&Arc<Previous>>,
    ) -> std::collections::HashSet<String> {
        let id = catalog.id();
        let sources = catalog.sources(remote);
        if sources.is_empty() {
            return Default::default();
        }
        let started = std::time::Instant::now();
        let total = sources.len();
        let reuse = previous.filter(|p| p.reuse);
        let (finished, unreachable) =
            in_rounds(sources, parallel, &RETRY_AFTER, |(slug, source)| {
                let app = self.clone();
                let id = id.to_string();
                let reuse = reuse.cloned();
                async move {
                    app.prerender_one(&id, &slug, &source, reuse.as_deref())
                        .await
                }
            })
            .await;
        let count = |outcome| finished.iter().filter(|(_, o)| *o == outcome).count();
        let (kept, reused, rendered) = (
            count(Prerendered::Kept),
            count(Prerendered::Reused),
            count(Prerendered::Rendered),
        );
        let mut done: std::collections::HashSet<_> = finished
            .into_iter()
            .filter(|(_, outcome)| *outcome != Prerendered::Failed)
            .map(|(slug, _)| slug)
            .collect();
        let mut restored = 0u32;
        if let Some(previous) = previous {
            for (slug, source) in unreachable {
                if self.restore(&previous.store, id, &slug, &source).await {
                    restored += 1;
                    done.insert(slug);
                }
            }
        }
        catalog.drop_sources(&done);
        tracing::info!(
            catalog = id,
            rendered,
            kept,
            reused,
            restored,
            failed = total - done.len(),
            secs = started.elapsed().as_secs(),
            "catalog prerendered"
        );
        done
    }

    fn is_current(meta: &Meta, source: &str) -> bool {
        meta.status == Status::Ok
            && meta.source.as_deref() == Some(source)
            && !Self::needs_refresh(meta)
    }

    async fn restore(&self, previous: &Store, id: &str, slug: &str, source: &str) -> bool {
        let key = crate::slugs::key(id, slug);
        let Some(entry) = self.slugs.get(id).and_then(|c| c.lookup(slug)) else {
            return false;
        };
        let Some(mut meta) = previous
            .peek_meta(&key)
            .await
            .filter(|m| Self::is_current(m, source))
        else {
            return false;
        };
        let mut images = Vec::new();
        for (slot, origin) in [(Slot::Color, meta.color), (Slot::Mono, meta.mono)] {
            if origin.is_some() {
                let Some(icon) = previous.image(&meta, slot).await else {
                    return false;
                };
                images.push((slot, icon.raw().to_vec()));
            }
        }
        meta.license = Some(entry.license);
        self.store.put_cold(meta, images).await
    }

    async fn prerender_one(
        &self,
        id: &str,
        slug: &str,
        source: &str,
        reuse: Option<&Previous>,
    ) -> Prerendered {
        let key = crate::slugs::key(id, slug);
        let current = self.store.peek_meta(&key).await;
        if current.is_some_and(|m| Self::is_current(&m, source)) {
            return Prerendered::Kept;
        }
        if let Some(previous) = reuse
            && self.restore(&previous.store, id, slug, source).await
        {
            return Prerendered::Reused;
        }
        let Loaded {
            mut meta,
            images,
            unreachable,
            ..
        } = self.fetch_catalog_item(&key, id, slug).await;
        if unreachable {
            return Prerendered::Unreachable;
        }
        if meta.status != Status::Ok {
            return Prerendered::Failed;
        }
        if images.iter().any(|(s, _)| *s == Slot::Color) {
            meta.palette = self.palette_of(&images).await;
            meta.palette_rev = crate::palette::REVISION;
        }
        meta.mono_rev = crate::render::MONO_REVISION;
        let saved = self.store.put_cold(meta, images).await;
        tokio::time::sleep(Duration::from_millis(2)).await;
        if saved {
            Prerendered::Rendered
        } else {
            Prerendered::Failed
        }
    }

    pub fn spawn_slug_reloaders(self: &Arc<Self>) {
        let one_at_a_time = Arc::new(Semaphore::new(1));
        for catalog in self.slugs.all() {
            let app = self.clone();
            let catalog = catalog.clone();
            let gate = one_at_a_time.clone();
            tokio::spawn(async move {
                let every = Duration::from_secs(catalog.reload_secs().max(3_600));
                loop {
                    {
                        let _turn = gate.acquire().await;
                        catalog.reload(&app.list_client).await;
                        app.settle_catalog(&catalog).await;
                    }
                    let retry = if catalog.is_loaded() {
                        every
                    } else {
                        Duration::from_secs(300)
                    };
                    tokio::select! {
                        _ = tokio::time::sleep(retry) => {}
                        _ = catalog.wake.notified() => {}
                    }
                }
            });
        }
    }

    pub fn spawn_policy_reloader(self: &Arc<Self>) {
        let app = self.clone();
        tokio::spawn(async move {
            let every = Duration::from_secs(app.cfg.policy.reload_secs.max(60));
            loop {
                app.policy.reload(&app.list_client).await;
                let retry = Duration::from_secs(300);
                let wait = if app.policy.is_ready() { every } else { retry };
                tokio::time::sleep(wait.min(every)).await;
            }
        });
    }
}

type Images = Vec<(Slot, Vec<u8>)>;

struct Loaded {
    meta: Meta,
    images: Images,
    source: Option<IconSource>,
    unreachable: bool,
}

impl From<Meta> for Loaded {
    fn from(meta: Meta) -> Self {
        Self {
            meta,
            images: vec![],
            source: None,
            unreachable: false,
        }
    }
}

fn curated_source(provenance: Provenance) -> IconSource {
    match provenance {
        Provenance::Bimi => IconSource::Bimi,
        Provenance::Thesvg => IconSource::Thesvg,
        _ => IconSource::Catalog,
    }
}

enum Tried {
    Icon(Vector),
    FetchFailed { answered: bool, temporary: bool },
    Rejected,
}

impl Tried {
    fn result(&self) -> Attempt {
        match self {
            Tried::Icon(_) => Attempt::Ok,
            Tried::FetchFailed { .. } => Attempt::FetchFailed,
            Tried::Rejected => Attempt::Rejected,
        }
    }

    fn transport_ok(&self) -> bool {
        !matches!(
            self,
            Tried::FetchFailed {
                answered: false,
                ..
            }
        )
    }

    fn is_temporary(&self) -> bool {
        matches!(
            self,
            Tried::FetchFailed {
                temporary: true,
                ..
            }
        )
    }
}

pub(crate) struct Previous {
    pub store: Store,
    pub reuse: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Prerendered {
    Kept,
    Reused,
    Rendered,
    Unreachable,
    Failed,
}

const RETRY_AFTER: [Duration; 2] = [Duration::from_secs(15), Duration::from_secs(60)];
const RETRY_PARALLEL: usize = 4;

type Source = (String, String);

async fn in_rounds<F, Fut>(
    mut items: Vec<Source>,
    parallel: usize,
    pauses: &[Duration],
    run: F,
) -> (Vec<(String, Prerendered)>, Vec<Source>)
where
    F: Fn(Source) -> Fut,
    Fut: std::future::Future<Output = Prerendered> + Send + 'static,
{
    let mut parallel = parallel.max(1);
    let mut pauses = pauses.iter();
    let mut finished = Vec::with_capacity(items.len());
    loop {
        let mut again = Vec::new();
        let mut sort = |r: Result<(Source, Prerendered), tokio::task::JoinError>| match r {
            Ok((item, Prerendered::Unreachable)) => again.push(item),
            Ok(((slug, _), outcome)) => finished.push((slug, outcome)),
            Err(_) => {}
        };
        let mut set = tokio::task::JoinSet::new();
        for item in items {
            while set.len() >= parallel {
                if let Some(r) = set.join_next().await {
                    sort(r);
                }
            }
            let job = run(item.clone());
            set.spawn(async move { (item, job.await) });
        }
        while let Some(r) = set.join_next().await {
            sort(r);
        }
        let Some(pause) = pauses.next().filter(|_| !again.is_empty()) else {
            return (finished, again);
        };
        tokio::time::sleep(*pause).await;
        items = again;
        parallel = parallel.min(RETRY_PARALLEL);
    }
}

#[derive(Debug, PartialEq, Eq)]
enum SiteLookup {
    Blocked,
    NotFound,
    Resolvable,
}

async fn lookup_site<F, Fut>(domain: &str, resolve: F) -> SiteLookup
where
    F: Fn(String) -> Fut,
    Fut: std::future::Future<Output = Result<Vec<std::net::IpAddr>, DnsError>>,
{
    match resolve(domain.to_string()).await {
        Err(DnsError::Blocked) => SiteLookup::Blocked,
        Err(DnsError::NotFound) => match resolve(format!("www.{domain}")).await {
            Err(DnsError::NotFound) => SiteLookup::NotFound,
            _ => SiteLookup::Resolvable,
        },
        _ => SiteLookup::Resolvable,
    }
}

fn site_roots(domain: &str) -> [String; 3] {
    [
        format!("https://{domain}/"),
        format!("https://www.{domain}/"),
        format!("http://{domain}/"),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::IpAddr;
    use std::sync::Mutex;

    async fn lookup(
        domain: &str,
        answer: fn(&str) -> Result<Vec<IpAddr>, DnsError>,
    ) -> (SiteLookup, Vec<String>) {
        let asked = Mutex::new(Vec::new());
        let result = lookup_site(domain, |host| {
            asked.lock().unwrap().push(host.clone());
            async move { answer(&host) }
        })
        .await;
        (result, asked.into_inner().unwrap())
    }

    fn public() -> Result<Vec<IpAddr>, DnsError> {
        Ok(vec!["192.0.2.1".parse().unwrap()])
    }

    #[tokio::test]
    async fn a_failed_refresh_is_not_counted_as_a_success() {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        let app = App::with_studio(cfg, None).unwrap();
        let key = crate::slugs::key("gone", "icon");
        let mut old = Meta::new(&key, Status::Ok);
        old.fetched_at = 0;
        app.store.put(old, vec![]).await;
        app.spawn_workers();
        let crate::queue::Enqueue::Pending(mut done) = app.queue.push(&key, 1) else {
            panic!("the queue is empty");
        };
        done.wait_for(|d| *d).await.unwrap();
        let count = |c: &std::sync::atomic::AtomicU64| c.load(std::sync::atomic::Ordering::Relaxed);
        assert_eq!(count(&app.stats.fetch_ok), 0);
        assert_eq!(count(&app.stats.fetch_not_found), 1);
        assert_eq!(app.store.meta(&key).await.unwrap().status, Status::Ok);
    }

    fn offline() -> Arc<App> {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.dns.provider = crate::config::DnsProvider::Custom;
        cfg.dns.protocol = crate::config::DnsProtocol::Udp;
        cfg.dns.servers = vec!["127.0.0.1".parse().unwrap()];
        cfg.fetch.dns_timeout_ms = 20;
        App::with_studio(cfg, None).unwrap()
    }

    fn metric(app: &App, series: &str) -> f64 {
        let text = app.stats.render(0, 0, 0, 0, &app.sites);
        crate::metrics::tests::assert_well_formed(&text);
        crate::metrics::tests::sample(&text, series).unwrap_or_else(|| panic!("no {series}"))
    }

    const TRIANGLE: &[u8] = b"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><path fill='#e01020' d='M4 0l4 8H0z'/></svg>";

    fn inline(source: IconSource, body: &[u8]) -> Candidate {
        Candidate {
            location: Location::Inline(body.to_vec()),
            source,
            declared: 0,
            svg: true,
            theme: None,
            mono: false,
        }
    }

    #[tokio::test]
    async fn counts_which_candidates_worked_and_which_did_not() {
        let app = offline();
        for source in IconSource::ALL {
            let remote = Candidate {
                location: Location::Remote(Url::parse("https://10.0.0.1/icon.png").unwrap()),
                ..inline(source, b"")
            };
            let tries = [remote, inline(source, b"junk"), inline(source, TRIANGLE)];
            let (found, answered) =
                measured(true, app.first_usable("example.com", tries.into_iter())).await;
            assert_eq!(found.unwrap().0, source);
            assert!(answered);
            for result in ["ok", "fetch_failed", "rejected"] {
                let series = format!(
                    "favicons_candidates_total{{source=\"{}\",result=\"{result}\"}}",
                    source.as_str()
                );
                assert_eq!(metric(&app, &series), 1.0, "{series}");
            }
        }
        for (series, n) in [
            (
                "favicons_fetch_errors_total{stage=\"image\",reason=\"forbidden\"}",
                9.0,
            ),
            (
                "favicons_fetch_errors_total{stage=\"render\",reason=\"decode\"}",
                9.0,
            ),
            ("favicons_fetch_stage_seconds_count{stage=\"image\"}", 9.0),
            ("favicons_fetch_stage_seconds_count{stage=\"render\"}", 18.0),
            (
                "favicons_fetch_stage_seconds_count{stage=\"decode_wait\"}",
                18.0,
            ),
        ] {
            assert_eq!(metric(&app, series), n, "{series}");
        }
    }

    #[tokio::test]
    async fn curated_icons_keep_their_source_and_overrides_are_not_counted() {
        let app = offline();
        let job = |provenance| {
            app.curated(
                "example.com",
                "example.com",
                Location::Inline(TRIANGLE.to_vec()),
                true,
                provenance,
                None,
                None,
            )
        };
        for provenance in [Provenance::Bimi, Provenance::Thesvg, Provenance::Catalog] {
            assert!(measured(true, job(provenance)).await.is_ok());
        }
        assert!(job(Provenance::Override).await.is_ok());
        for source in ["bimi", "thesvg", "catalog"] {
            let series = format!("favicons_candidates_total{{source=\"{source}\",result=\"ok\"}}");
            assert_eq!(metric(&app, &series), 1.0, "{series}");
        }
        let mono = "favicons_fetch_stage_seconds_count{stage=\"mono\"}";
        assert_eq!(metric(&app, mono), 3.0);
    }

    #[tokio::test]
    async fn a_failed_connection_is_timed_and_blamed_on_dns() {
        let app = offline();
        let url = Url::parse("https://example.com/").unwrap();
        let get = app.client.get(&url, "*/*", 10);
        let error = measured(true, get).await.unwrap_err();
        assert_eq!(Reason::of(&error), Reason::Dns, "{error:?}");
        let connects = "favicons_fetch_stage_seconds_count{stage=\"connect\"}";
        assert_eq!(metric(&app, connects), 1.0);
        assert!(app.list_client.get(&url, "*/*", 10).await.is_err());
        assert_eq!(metric(&app, connects), 1.0);
    }

    #[tokio::test]
    async fn a_failure_keeps_an_icon_that_was_stored_during_the_fetch() {
        let app = offline();
        let key = crate::slugs::key("gone", "late");
        app.store.put(Meta::new(&key, Status::Ok), vec![]).await;
        measured(true, app.load(&key, None)).await;
        assert_eq!(app.store.meta(&key).await.unwrap().status, Status::Ok);
        let kept = "favicons_fetch_results_total{result=\"not_found\",refresh=\"true\"}";
        assert_eq!(metric(&app, kept), 1.0);
    }

    async fn put_icon(app: &App, domain: &str, svg: String) {
        let mut meta = Meta::new(domain, Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.palette = crate::palette::analyze_svg(&svg).ok();
        meta.palette_rev = crate::palette::REVISION;
        meta.mono_rev = crate::render::MONO_REVISION;
        app.store
            .put(meta, vec![(Slot::Color, svg.into_bytes())])
            .await;
    }

    async fn color_of(app: &App, domain: &str) -> Vec<u8> {
        let meta = app.store.meta(domain).await.unwrap();
        assert_eq!(meta.domain, domain);
        let icon = app.store.image(&meta, Slot::Color).await.unwrap();
        icon.raw().to_vec()
    }

    #[tokio::test]
    async fn an_icon_that_is_kept_is_written_again_where_objects_expire() {
        let dir = std::env::temp_dir().join(format!("favicons-kept-{}", rand::random::<u64>()));
        for (storage, copies) in [("memory:///".into(), 1), (dir.display().to_string(), 0)] {
            let mut cfg = offline().cfg.clone();
            cfg.cache.storage = storage;
            let app = App::with_studio(cfg, None).unwrap();
            put_icon(&app, "example.com", crate::vector::warning(false)).await;
            let meta = app.store.meta("example.com").await.unwrap();
            assert_eq!(app.renewed(&meta).await.len(), copies);
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn listed_sites_and_what_they_point_to_skip_the_age_check() {
        let mut cfg = offline().cfg.clone();
        cfg.policy.min_domain_age_days = 30;
        cfg.policy.unknown_domain_age = crate::config::UnknownAge::Block;
        let app = App::with_studio(cfg, None).unwrap();
        let cdn = Url::parse("https://cdn.example.net/icon.png").unwrap();
        assert!(app.host_allowed("example.com", &cdn).await.is_err());
        let job = crate::sites::background(app.host_allowed("example.com", &cdn));
        assert!(job.await.is_ok());
        app.sites.set([Arc::from("example.com")].into());
        assert!(app.host_allowed("example.com", &cdn).await.is_ok());
        assert!(app.host_allowed("example.org", &cdn).await.is_err());
    }

    #[tokio::test]
    async fn a_subdomain_without_an_icon_gets_the_one_of_its_domain() {
        let app = offline();
        let first = crate::vector::warning(false);
        let second = crate::vector::identicon(&[7; 32], false);
        put_icon(&app, "example.com", first.clone()).await;
        measured(true, app.load("mail.example.com", None)).await;
        assert_eq!(color_of(&app, "mail.example.com").await, first.as_bytes());
        let copy = app.store.meta("mail.example.com").await.unwrap();
        assert!(copy.inherited && copy.palette.is_some());

        put_icon(&app, "example.com", second.clone()).await;
        measured(true, app.load("mail.example.com", Some(copy))).await;
        assert_eq!(color_of(&app, "mail.example.com").await, second.as_bytes());

        put_icon(&app, "wiki.example.com", first.clone()).await;
        let own = app.store.meta("wiki.example.com").await;
        measured(true, app.load("wiki.example.com", own)).await;
        assert_eq!(color_of(&app, "wiki.example.com").await, first.as_bytes());
    }

    #[tokio::test]
    async fn an_inherited_icon_is_tried_again_as_soon_as_the_failure_allows() {
        let app = offline();
        put_icon(&app, "example.com", crate::vector::warning(false)).await;
        measured(true, app.load("mail.example.com", None)).await;
        let copy = app.store.meta("mail.example.com").await.unwrap();
        let left = |meta: &Meta| meta.fetched_at + app.cfg.cache.ttl_secs - now();
        assert!(!app.is_stale(&copy));
        assert!(left(&copy) <= app.cfg.cache.not_found_ttl_secs);

        let mut old = (*app.store.meta("example.com").await.unwrap()).clone();
        old.fetched_at = now() - app.cfg.cache.ttl_secs + 60;
        let svg = crate::vector::warning(false).into_bytes();
        app.store.put(old, vec![(Slot::Color, svg)]).await;
        measured(true, app.load("shop.example.com", None)).await;
        let copy = app.store.meta("shop.example.com").await.unwrap();
        assert!(left(&copy) <= 60);
    }

    #[tokio::test]
    async fn an_inherited_icon_goes_when_its_domain_is_refused() {
        let app = offline();
        put_icon(&app, "example.com", crate::vector::warning(false)).await;
        measured(true, app.load("mail.example.com", None)).await;
        let copy = app.store.meta("mail.example.com").await;
        app.store
            .put(Meta::new("example.com", Status::Blocked), vec![])
            .await;
        measured(true, app.load("mail.example.com", copy)).await;
        let meta = app.store.meta("mail.example.com").await.unwrap();
        assert_ne!(meta.status, Status::Ok);
        assert!(meta.color.is_none());
    }

    #[tokio::test]
    async fn an_allowed_subdomain_never_takes_the_icon_of_a_blocked_domain() {
        let list = std::env::temp_dir().join(format!("favicons-list-{}", std::process::id()));
        std::fs::write(&list, "example.com\n").unwrap();
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.dns = offline().cfg.dns.clone();
        cfg.fetch.dns_timeout_ms = 20;
        cfg.policy.blocklists = vec![list.to_str().unwrap().into()];
        cfg.policy.allowlist = vec!["good.example.com".into()];
        let app = App::with_studio(cfg, None).unwrap();
        app.policy.reload(&app.list_client).await;
        std::fs::remove_file(&list).unwrap();
        assert!(app.policy.is_blocked("example.com", "example.com"));
        put_icon(&app, "example.com", crate::vector::warning(false)).await;
        assert!(app.stand_in("good.example.com").await.is_none());
        measured(true, app.load("good.example.com", None)).await;
        let meta = app.store.meta("good.example.com").await.unwrap();
        assert_ne!(meta.status, Status::Ok);
    }

    #[tokio::test]
    async fn a_domain_with_outdated_colours_is_recoloured_and_not_fetched() {
        let app = offline();
        let svg = crate::vector::warning(false).into_bytes();
        let mut meta = Meta::new("example.com", Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        app.store.put(meta, vec![(Slot::Color, svg)]).await;
        for host in ["a.example.com", "b.example.com"] {
            measured(true, app.load(host, None)).await;
            assert!(app.store.meta(host).await.unwrap().inherited);
        }
        let total = "favicons_fetch_stage_seconds_count{stage=\"total\"}";
        assert_eq!(metric(&app, total), 2.0);
        assert!(app.fresh("example.com").await.is_some());
    }

    #[tokio::test]
    async fn subdomains_asked_at_once_share_one_fetch_of_their_domain() {
        let app = offline();
        app.spawn_workers();
        let mut waits = Vec::new();
        for name in ["a", "b", "c", "d", "e"] {
            let host = format!("{name}.example.com");
            let crate::queue::Enqueue::Pending(done) = app.queue.push(&host, 1) else {
                panic!("the queue is empty");
            };
            waits.push(done);
        }
        for mut done in waits {
            done.wait_for(|d| *d).await.unwrap();
        }
        let total = "favicons_fetch_stage_seconds_count{stage=\"total\"}";
        assert_eq!(metric(&app, total), 6.0);
    }

    #[tokio::test]
    async fn a_subdomain_asks_for_its_domain_once_and_stays_without_an_icon() {
        let app = offline();
        measured(true, app.load("mail.example.com", None)).await;
        for domain in ["mail.example.com", "example.com"] {
            let meta = app.store.meta(domain).await.unwrap();
            assert_ne!(meta.status, Status::Ok, "{domain}");
            assert!(!meta.inherited, "{domain}");
        }
        let total = "favicons_fetch_stage_seconds_count{stage=\"total\"}";
        assert_eq!(metric(&app, total), 2.0);
        measured(true, app.load("shop.example.com", None)).await;
        assert_eq!(metric(&app, total), 3.0);
    }

    #[tokio::test]
    async fn recolouring_a_cached_icon_is_not_a_fetch() {
        let app = offline();
        let mut meta = Meta::new("example.com", Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        assert!(App::needs_refresh(&meta));
        let images = vec![(Slot::Color, crate::vector::warning(false).into_bytes())];
        app.store.put(meta, images).await;
        app.spawn_workers();
        let crate::queue::Enqueue::Pending(mut done) = app.queue.push("example.com", 1) else {
            panic!("the queue is empty");
        };
        done.wait_for(|d| *d).await.unwrap();
        let meta = app.store.meta("example.com").await.unwrap();
        assert!(meta.palette.is_some());
        for stage in ["queue", "total", "palette"] {
            let series = format!("favicons_fetch_stage_seconds_count{{stage=\"{stage}\"}}");
            assert_eq!(metric(&app, &series), 0.0, "{stage}");
        }
    }

    #[tokio::test]
    async fn every_job_has_one_result_and_one_total() {
        let app = offline();
        app.spawn_workers();
        for (key, prev, refresh) in [("a", None, "false"), ("b", Some(Status::Ok), "true")] {
            let key = crate::slugs::key("gone", key);
            if let Some(status) = prev {
                let mut old = Meta::new(&key, status);
                old.fetched_at = 0;
                app.store.put(old, vec![]).await;
            }
            let crate::queue::Enqueue::Pending(mut done) = app.queue.push(&key, 1) else {
                panic!("the queue is empty");
            };
            done.wait_for(|d| *d).await.unwrap();
            let series = format!(
                "favicons_fetch_results_total{{result=\"not_found\",refresh=\"{refresh}\"}}"
            );
            assert_eq!(metric(&app, &series), 1.0);
        }
        for stage in ["queue", "total"] {
            let series = format!("favicons_fetch_stage_seconds_count{{stage=\"{stage}\"}}");
            assert_eq!(metric(&app, &series), 2.0, "{stage}");
        }
        for source in IconSource::ALL {
            app.stats.fetched(Status::Ok, false, Some(source));
            let series = format!(
                "favicons_icon_source_total{{source=\"{}\"}}",
                source.as_str()
            );
            assert_eq!(metric(&app, &series), 1.0);
        }
    }

    #[tokio::test]
    async fn falls_back_to_www_when_the_apex_does_not_resolve() {
        let (r, asked) = lookup("example.com", |h| match h {
            "www.example.com" => public(),
            _ => Err(DnsError::NotFound),
        })
        .await;
        assert_eq!(r, SiteLookup::Resolvable);
        assert_eq!(asked, ["example.com", "www.example.com"]);
    }

    #[tokio::test]
    async fn asks_only_the_apex_when_it_resolves() {
        let (r, asked) = lookup("example.com", |_| public()).await;
        assert_eq!(r, SiteLookup::Resolvable);
        assert_eq!(asked, ["example.com"]);
    }

    #[tokio::test]
    async fn not_found_only_when_apex_and_www_both_miss() {
        let (r, asked) = lookup("example.com", |_| Err(DnsError::NotFound)).await;
        assert_eq!(r, SiteLookup::NotFound);
        assert_eq!(asked, ["example.com", "www.example.com"]);
    }

    #[tokio::test]
    async fn a_blocked_apex_is_never_rescued_by_www() {
        let (r, asked) = lookup("example.com", |h| match h {
            "www.example.com" => public(),
            _ => Err(DnsError::Blocked),
        })
        .await;
        assert_eq!(r, SiteLookup::Blocked);
        assert_eq!(asked, ["example.com"]);
    }

    #[tokio::test]
    async fn transient_apex_failures_still_try_to_fetch() {
        let (r, asked) = lookup("example.com", |_| Err(DnsError::Timeout)).await;
        assert_eq!(r, SiteLookup::Resolvable);
        assert_eq!(asked, ["example.com"]);
    }

    #[test]
    fn tries_the_apex_then_www_over_https_before_plain_http() {
        assert_eq!(
            site_roots("example.com"),
            [
                "https://example.com/",
                "https://www.example.com/",
                "http://example.com/",
            ]
        );
    }

    #[tokio::test(start_paused = true)]
    async fn downloads_that_failed_are_tried_again_after_a_pause() {
        let calls = Arc::new(Mutex::new(std::collections::HashMap::<String, u32>::new()));
        let items = ["good", "late", "gone", "down"].map(|s| (s.to_string(), String::new()));
        let started = tokio::time::Instant::now();
        let (mut finished, left) = in_rounds(items.to_vec(), 8, &RETRY_AFTER, |(slug, _)| {
            let calls = calls.clone();
            async move {
                let mut calls = calls.lock().unwrap();
                let n = calls.entry(slug.clone()).or_default();
                *n += 1;
                match (slug.as_str(), *n) {
                    ("gone", _) => Prerendered::Failed,
                    ("down", _) | ("late", 1) => Prerendered::Unreachable,
                    _ => Prerendered::Rendered,
                }
            }
        })
        .await;
        finished.sort_by(|a, b| a.0.cmp(&b.0));
        let expected = [
            ("gone", Prerendered::Failed),
            ("good", Prerendered::Rendered),
            ("late", Prerendered::Rendered),
        ];
        assert_eq!(finished, expected.map(|(s, o)| (s.to_string(), o)));
        assert_eq!(left, [("down".to_string(), String::new())]);
        assert!(started.elapsed() >= Duration::from_secs(75));
        let calls = calls.lock().unwrap();
        let times = ["good", "late", "gone", "down"].map(|s| calls[s]);
        assert_eq!(times, [1, 2, 1, 3]);
    }

    #[test]
    fn only_some_download_errors_are_temporary() {
        for (error, temporary) in [
            (FetchError::Status(429), true),
            (FetchError::Status(403), true),
            (FetchError::Status(503), true),
            (FetchError::Status(404), false),
            (FetchError::Status(410), false),
            (FetchError::TooLarge(1), false),
            (FetchError::Forbidden, false),
        ] {
            assert_eq!(error.is_temporary(), temporary, "{error}");
        }
    }

    #[tokio::test(start_paused = true)]
    async fn an_unreachable_icon_comes_from_the_previous_catalogs() {
        let root = std::env::temp_dir().join(format!("favicons-prev-{}", rand::random::<u64>()));
        let mut cfg = offline().cfg.clone();
        cfg.cache.storage = root.join("new").display().to_string();
        cfg.catalogs = vec![crate::config::SlugCatalog {
            index_url: "https://cdn.jsdelivr.net/index.json".into(),
            base_url: "https://cdn.jsdelivr.net/selfhst/".into(),
            ..crate::slugs::tests::cfg()
        }];
        let previous = |change: fn(&mut Meta), reuse| {
            let mut old = cfg.clone();
            let dir = root.join(format!("old-{}", rand::random::<u64>()));
            old.cache.storage = dir.display().to_string();
            old.catalogs.clear();
            let old = App::with_studio(old, None).unwrap();
            let new = App::with_studio(cfg.clone(), None).unwrap();
            let catalog = new.slugs.all()[0].clone();
            catalog.load(crate::slugs::tests::INDEX.as_bytes());
            async move {
                let sources = catalog.sources(true);
                let source = sources.iter().find(|(s, _)| s == "jellyfin").unwrap();
                let key = crate::slugs::key("selfhst", "jellyfin");
                let mut meta = Meta::new(&key, Status::Ok);
                meta.color = Some(crate::vector::VectorOrigin::Original);
                meta.palette_rev = crate::palette::REVISION;
                meta.mono_rev = crate::render::MONO_REVISION;
                meta.palette = crate::palette::analyze_svg(&crate::vector::warning(false)).ok();
                meta.source = Some(source.1.clone());
                meta.license = Some("old".into());
                change(&mut meta);
                let svg = crate::vector::warning(false).into_bytes();
                old.store.put(meta, vec![(Slot::Color, svg)]).await;
                let mut seed = old.cfg.cache.clone();
                seed.seed = Some(dir.display().to_string());
                seed.storage = "none".into();
                let store = Store::new(&seed, &old.cfg.http_cache).unwrap();
                let previous = Arc::new(Previous { store, reuse });
                let done = new.prerender(&catalog, true, 2, Some(&previous)).await;
                (new, key, done)
            }
        };
        for (change, reuse) in [
            (
                (|m| m.source = Some("other".into())) as fn(&mut Meta),
                false,
            ),
            (|m| m.palette_rev -= 1, false),
            (|m| m.source = Some("other".into()), true),
        ] {
            let (new, key, done) = previous(change, reuse).await;
            assert!(!done.contains("jellyfin"));
            assert!(new.store.peek_meta(&key).await.is_none());
        }
        for reuse in [false, true] {
            let (new, key, done) = previous(|_| {}, reuse).await;
            assert!(done.contains("jellyfin"));
            let meta = new.store.meta(&key).await.unwrap();
            assert_eq!(meta.license.as_deref(), Some("CC-BY-4.0"));
            let icon = new.store.image(&meta, Slot::Color).await.unwrap();
            assert_eq!(icon.raw(), crate::vector::warning(false).as_bytes());
            std::fs::remove_dir_all(root.join("new")).unwrap();
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}
