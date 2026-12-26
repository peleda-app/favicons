use std::collections::{BTreeMap, HashMap};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;

use figment::Figment;
use figment::providers::{Env, Format, Toml};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Config {
    pub server: Server,
    pub client_ip: ClientIp,
    pub rate_limit: RateLimit,
    pub fetch: Fetch,
    pub render: Render,
    pub cache: Cache,
    pub http_cache: HttpCache,
    pub policy: Policy,
    pub overrides: Overrides,
    pub dns: Dns,
    pub identicon: Identicon,
    pub upstream: Upstream,
    pub page_metrics: PageMetrics,
    pub create: Create,
    pub sites: Sites,
    pub bimi: Bimi,
    pub catalog: CatalogCfg,
    #[serde(deserialize_with = "deserialize_vec")]
    pub catalogs: Vec<SlugCatalog>,
    pub tls: Tls,
}

impl Config {
    pub fn load(path: Option<&Path>) -> anyhow::Result<Self> {
        let mut fig = Figment::new();
        if let Some(p) = path {
            fig = fig.merge(Toml::file_exact(p));
        }
        let cfg: Config = fig
            .merge(Env::prefixed("FAVICONS_").split("__").ignore(&[
                "log",
                "log_format",
                "config",
                "demo",
            ]))
            .extract()?;
        cfg.validate()?;
        Ok(cfg)
    }

    fn validate(&self) -> anyhow::Result<()> {
        self.tls.validate()?;
        if let Some(u) = &self.server.public_url {
            let url = url::Url::parse(u)
                .map_err(|e| anyhow::anyhow!("server.public_url {u:?} is not a URL: {e}"))?;
            anyhow::ensure!(
                matches!(url.scheme(), "http" | "https")
                    && url.host_str().is_some()
                    && url.path() == "/"
                    && url.query().is_none(),
                "server.public_url must be an origin like https://favicons.example.com"
            );
        }
        anyhow::ensure!(
            (self.cache.max_disk_bytes == 0 && self.cache.max_disk_entries == 0)
                || self.cache.is_local_dir(),
            "cache.max_disk_bytes and cache.max_disk_entries need cache.storage to be a local directory; \
             for object storage use the bucket's lifecycle rules"
        );
        let urls = crate::net::UrlPolicy::new(&self.fetch);
        for template in &self.upstream.providers {
            anyhow::ensure!(
                template.matches("{domain}").count() == 1,
                "upstream provider {template:?} must contain {{domain}} exactly once"
            );
            let sample = Upstream::url(template, "example.com").ok_or_else(|| {
                anyhow::anyhow!("upstream provider {template:?} is not a valid URL")
            })?;
            anyhow::ensure!(
                sample.scheme() == "https",
                "upstream provider {template:?} must use https"
            );
            anyhow::ensure!(
                urls.allows(&sample),
                "upstream provider {template:?} is blocked by fetch.allowed_ports or fetch.allow_ip_hosts"
            );
        }
        anyhow::ensure!(
            !self.fetch.allowed_ports.is_empty() && !self.fetch.allowed_ports.contains(&0),
            "fetch.allowed_ports must list at least one port, none of them 0"
        );
        let remote = self
            .policy
            .blocklists
            .iter()
            .map(|s| ("policy.blocklists", s.as_str()))
            .chain(self.sites.lists.iter().map(|s| ("sites.lists", s.as_str())))
            .chain([
                (
                    "policy.rdap_bootstrap_url",
                    self.policy.rdap_bootstrap_url.as_str(),
                ),
                (
                    "catalog.thesvg.index_url",
                    self.catalog.thesvg.index_url.as_str(),
                ),
                (
                    "catalog.thesvg.asset_base",
                    self.catalog.thesvg.asset_base.as_str(),
                ),
            ])
            .filter(|(_, s)| s.starts_with("http://") || s.starts_with("https://"));
        let mut ids = std::collections::HashSet::new();
        for c in &self.catalogs {
            c.validate(&urls)?;
            anyhow::ensure!(
                ids.insert(c.id.as_str()),
                "catalogs: id {:?} is used twice",
                c.id
            );
        }
        for (key, raw) in remote {
            let ok = url::Url::parse(raw).is_ok_and(|u| urls.allows(&u));
            anyhow::ensure!(
                ok,
                "{key} {raw:?} is blocked by fetch.allow_http, fetch.allowed_ports or fetch.allow_ip_hosts"
            );
        }
        anyhow::ensure!(
            self.server.worker_threads != Some(0),
            "server.worker_threads must be > 0"
        );
        anyhow::ensure!(self.fetch.workers > 0, "fetch.workers must be > 0");
        anyhow::ensure!(
            self.fetch.queue_capacity > 0,
            "fetch.queue_capacity must be > 0"
        );
        anyhow::ensure!(
            self.render.decode_concurrency > 0,
            "render.decode_concurrency must be > 0"
        );
        anyhow::ensure!(
            self.client_ip.ipv4_prefix <= 32,
            "client_ip.ipv4_prefix must be <= 32"
        );
        anyhow::ensure!(
            self.client_ip.ipv6_prefix <= 128,
            "client_ip.ipv6_prefix must be <= 128"
        );
        anyhow::ensure!(
            self.render.max_source_dimension >= 16 && self.render.max_source_dimension <= 4096,
            "render.max_source_dimension must be within 16..=4096"
        );
        anyhow::ensure!(
            self.create.concurrency > 0,
            "create.concurrency must be > 0"
        );
        anyhow::ensure!(
            !self.create.enabled || self.create.concurrency <= self.render.decode_concurrency,
            "create.concurrency must be at most render.decode_concurrency"
        );
        anyhow::ensure!(
            (1..=3 * 1024 * 1024).contains(&self.create.max_bytes),
            "create.max_bytes must be within 1..=3145728"
        );
        self.sites.validate(&self.cache)?;
        self.page_metrics.validate()?;
        anyhow::ensure!(
            self.server.site_dir.is_some() || self.page_metrics.is_empty(),
            "page_metrics counts views of the page in server.site_dir, which is not set"
        );
        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Create {
    pub enabled: bool,
    pub max_bytes: usize,
    pub per_minute: f64,
    pub burst: f64,
    pub concurrency: usize,
}

impl Default for Create {
    fn default() -> Self {
        Self {
            enabled: false,
            max_bytes: 1024 * 1024,
            per_minute: 20.0,
            burst: 10.0,
            concurrency: 1,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Sites {
    #[serde(deserialize_with = "deserialize_vec")]
    pub domains: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub lists: Vec<String>,
    pub max: usize,
    pub workers: usize,
    pub per_minute: u32,
    pub reload_secs: u64,
}

impl Default for Sites {
    fn default() -> Self {
        Self {
            domains: vec![],
            lists: vec![],
            max: 200_000,
            workers: 2,
            per_minute: 60,
            reload_secs: 86_400,
        }
    }
}

impl Sites {
    pub fn is_on(&self) -> bool {
        !self.domains.is_empty() || !self.lists.is_empty()
    }

    fn validate(&self, cache: &Cache) -> anyhow::Result<()> {
        if !self.is_on() {
            return Ok(());
        }
        anyhow::ensure!(
            cache.is_persistent(),
            "sites.domains and sites.lists need cache.storage: without it every icon would be \
             downloaded again after a restart"
        );
        anyhow::ensure!(
            (1..=1_000_000).contains(&self.max),
            "sites.max must be within 1..=1000000"
        );
        anyhow::ensure!(
            (1..=16).contains(&self.workers),
            "sites.workers must be within 1..=16"
        );
        anyhow::ensure!(
            (1..=60_000).contains(&self.per_minute),
            "sites.per_minute must be within 1..=60000"
        );
        anyhow::ensure!(
            (300..=31_536_000).contains(&self.reload_secs),
            "sites.reload_secs must be within 300..=31536000"
        );
        for list in &self.lists {
            anyhow::ensure!(
                !list.contains("://")
                    || ["https://", "http://", "file://"]
                        .iter()
                        .any(|scheme| list.starts_with(scheme)),
                "sites.lists {list:?} must be a file or an https address"
            );
        }
        Ok(())
    }
}

const MAX_METRIC_NAMES: usize = 100;
const MAX_METRIC_NAME: usize = 40;

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct PageMetrics {
    pub referrers: BTreeMap<String, String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub sources: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub campaigns: Vec<String>,
}

impl PageMetrics {
    fn is_empty(&self) -> bool {
        self.referrers.is_empty() && self.sources.is_empty() && self.campaigns.is_empty()
    }

    fn validate(&self) -> anyhow::Result<()> {
        let name_ok = |name: &str| {
            !name.is_empty()
                && name.len() <= MAX_METRIC_NAME
                && !matches!(name, "none" | "internal" | "other")
                && name.bytes().all(|b| {
                    b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'.' | b'-' | b'_')
                })
        };
        for (key, len) in [
            ("referrers", self.referrers.len()),
            ("sources", self.sources.len()),
            ("campaigns", self.campaigns.len()),
        ] {
            anyhow::ensure!(
                len <= MAX_METRIC_NAMES,
                "page_metrics.{key} has {len} entries; the limit is {MAX_METRIC_NAMES}"
            );
        }
        for (key, list) in [("sources", &self.sources), ("campaigns", &self.campaigns)] {
            let mut seen = std::collections::HashSet::new();
            for name in list {
                anyhow::ensure!(
                    name_ok(name),
                    "page_metrics.{key}: {name:?} must be 1-{MAX_METRIC_NAME} lowercase letters, digits, \
                     dots, dashes or underscores, and not none, internal or other"
                );
                anyhow::ensure!(
                    seen.insert(name),
                    "page_metrics.{key}: {name:?} is listed twice"
                );
            }
        }
        for (domain, name) in &self.referrers {
            anyhow::ensure!(
                crate::domain::normalize(domain, false, &[])
                    .is_some_and(|n| n.registrable == *domain),
                "page_metrics.referrers: {domain:?} must be a registrable domain such as github.com"
            );
            anyhow::ensure!(
                name_ok(name),
                "page_metrics.referrers: {name:?} must be 1-{MAX_METRIC_NAME} lowercase letters, \
                 digits, dots, dashes or underscores, and not none, internal or other"
            );
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Server {
    pub listen: SocketAddr,
    pub admin_listen: Option<SocketAddr>,
    pub max_connections: usize,
    pub max_concurrent_requests: usize,
    pub request_timeout_ms: u64,
    pub header_read_timeout_ms: u64,
    pub shutdown_grace_ms: u64,
    pub worker_threads: Option<usize>,
    pub public_url: Option<String>,
    pub site_dir: Option<PathBuf>,
    pub retired_image: bool,
    #[serde(deserialize_with = "deserialize_vec")]
    pub private_hosts: Vec<String>,
    #[serde(rename = "landing")]
    _landing: Option<bool>,
}

impl Default for Server {
    fn default() -> Self {
        Self {
            listen: SocketAddr::from(([0, 0, 0, 0], 8080)),
            admin_listen: None,
            max_connections: 4096,
            max_concurrent_requests: 512,
            request_timeout_ms: 5_000,
            header_read_timeout_ms: 5_000,
            shutdown_grace_ms: 10_000,
            worker_threads: None,
            public_url: None,
            site_dir: None,
            retired_image: false,
            private_hosts: Vec::new(),
            _landing: None,
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum IpSource {
    Peer,
    XForwardedFor,
    XRealIp,
    CfConnectingIp,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct ClientIp {
    pub source: IpSource,
    pub trusted_hops: usize,
    pub ipv4_prefix: u8,
    pub ipv6_prefix: u8,
}

impl Default for ClientIp {
    fn default() -> Self {
        Self {
            source: IpSource::Peer,
            trusted_hops: 1,
            ipv4_prefix: 24,
            ipv6_prefix: 56,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct RateLimit {
    pub requests_per_second: f64,
    pub burst: f64,
    pub cached_cost: f64,
    pub max_tracked_clients: u64,
}

impl Default for RateLimit {
    fn default() -> Self {
        Self {
            requests_per_second: 1000.0,
            burst: 10000.0,
            cached_cost: 0.02,
            max_tracked_clients: 100_000,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Fetch {
    pub workers: usize,
    pub queue_capacity: usize,
    pub per_client_queue_capacity: usize,
    pub wait_ms: u64,
    pub connect_timeout_ms: u64,
    pub request_timeout_ms: u64,
    pub dns_timeout_ms: u64,
    pub job_timeout_ms: u64,
    pub max_html_bytes: usize,
    pub max_manifest_bytes: usize,
    pub max_icon_bytes: usize,
    pub max_redirects: usize,
    pub max_candidates: usize,
    pub allow_http: bool,
    pub allow_ip_hosts: bool,
    #[serde(deserialize_with = "deserialize_vec")]
    pub allowed_ports: Vec<u16>,
    pub user_agent: String,
}

impl Default for Fetch {
    fn default() -> Self {
        Self {
            workers: 8,
            queue_capacity: 10_000,
            per_client_queue_capacity: 64,
            wait_ms: 1_500,
            connect_timeout_ms: 3_000,
            request_timeout_ms: 8_000,
            dns_timeout_ms: 2_000,
            job_timeout_ms: 25_000,
            max_html_bytes: 128 * 1024,
            max_manifest_bytes: 64 * 1024,
            max_icon_bytes: 1024 * 1024,
            max_redirects: 4,
            max_candidates: 6,
            allow_http: false,
            allow_ip_hosts: false,
            allowed_ports: vec![443],
            user_agent: concat!(
                "Mozilla/5.0 (compatible; favicons/",
                env!("CARGO_PKG_VERSION"),
                "; +https://github.com/peleda-app/favicons)"
            )
            .to_string(),
        }
    }
}

impl Fetch {
    pub fn connect_timeout(&self) -> Duration {
        Duration::from_millis(self.connect_timeout_ms)
    }
    pub fn request_timeout(&self) -> Duration {
        Duration::from_millis(self.request_timeout_ms)
    }
    pub fn dns_timeout(&self) -> Duration {
        Duration::from_millis(self.dns_timeout_ms)
    }
    pub fn job_timeout(&self) -> Duration {
        Duration::from_millis(self.job_timeout_ms)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SandboxMode {
    Off,
    Process,
    Socket,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Render {
    pub sandbox: SandboxMode,
    pub socket_path: std::path::PathBuf,
    pub worker_memory_bytes: u64,
    pub decode_concurrency: usize,
    pub decode_timeout_ms: u64,
    pub max_source_dimension: u32,
    pub max_alloc_bytes: u64,
    pub max_svg_bytes: usize,
    pub max_svg_depth: usize,
    pub svg: bool,
    pub trace_max_px: u32,
    pub max_output_svg_bytes: usize,
    pub svg_fidelity: f32,
}

impl Default for Render {
    fn default() -> Self {
        Self {
            sandbox: SandboxMode::Process,
            socket_path: "/run/favicons/render.sock".into(),
            worker_memory_bytes: 256 * 1024 * 1024,
            decode_concurrency: 2,
            decode_timeout_ms: 5_000,
            max_source_dimension: 1024,
            max_alloc_bytes: 32 * 1024 * 1024,
            max_svg_bytes: 256 * 1024,
            max_svg_depth: 48,
            svg: true,
            trace_max_px: 256,
            max_output_svg_bytes: 48 * 1024,
            svg_fidelity: 0.02,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Cache {
    pub storage: String,
    pub options: HashMap<String, String>,
    pub ttl_secs: u64,
    pub not_found_ttl_secs: u64,
    pub fetch_failed_ttl_secs: u64,
    pub too_new_ttl_secs: u64,
    pub blocked_ttl_secs: u64,
    pub memory_max_bytes: u64,
    pub memory_meta_entries: u64,
    pub memory_ttl_secs: u64,
    pub absent_ttl_secs: u64,
    pub storage_timeout_ms: u64,
    pub max_disk_bytes: u64,
    pub max_disk_entries: u64,
    pub seed: Option<String>,
}

impl Cache {
    pub fn is_local_dir(&self) -> bool {
        let s = self.storage.trim();
        s.starts_with("file://") || (!s.contains("://") && self.is_persistent())
    }

    pub fn is_persistent(&self) -> bool {
        let s = self.storage.trim();
        !(s.is_empty()
            || s.starts_with("memory://")
            || s.eq_ignore_ascii_case("none")
            || s.eq_ignore_ascii_case("memory"))
    }
}

impl Cache {
    pub fn seed_dir(&self) -> Option<&Path> {
        let dir = self.seed.as_deref()?.trim();
        (!dir.is_empty()).then(|| Path::new(dir))
    }
}

impl Default for Cache {
    fn default() -> Self {
        Self {
            storage: "none".into(),
            options: HashMap::new(),
            ttl_secs: 7 * 86_400,
            not_found_ttl_secs: 86_400,
            fetch_failed_ttl_secs: 3_600,
            too_new_ttl_secs: 86_400,
            blocked_ttl_secs: 86_400,
            memory_max_bytes: 64 * 1024 * 1024,
            memory_meta_entries: 100_000,
            memory_ttl_secs: 600,
            absent_ttl_secs: 60,
            storage_timeout_ms: 2_000,
            max_disk_bytes: 0,
            max_disk_entries: 0,
            seed: None,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CacheProfile {
    pub browser: String,
    pub cdn: String,
}

impl CacheProfile {
    fn new(browser: &str, cdn: &str) -> Self {
        Self {
            browser: browser.into(),
            cdn: cdn.into(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct HttpCache {
    pub compression: Compression,
    pub icon: CacheProfile,
    pub canonical: CacheProfile,
    pub fallback_transient: CacheProfile,
    pub fallback_stable: CacheProfile,
    pub not_found: CacheProfile,
    pub error: CacheProfile,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum Compression {
    #[default]
    Gzip,
    Off,
}

impl Default for HttpCache {
    fn default() -> Self {
        Self {
            compression: Compression::Gzip,
            icon: CacheProfile::new(
                "public, max-age=604800, stale-while-revalidate=86400",
                "public, max-age=2592000, stale-while-revalidate=604800, stale-if-error=604800",
            ),
            canonical: CacheProfile::new(
                "public, max-age=2592000, immutable",
                "public, max-age=31536000, immutable",
            ),
            fallback_transient: CacheProfile::new("public, max-age=10", "public, max-age=10"),
            fallback_stable: CacheProfile::new(
                "public, max-age=86400",
                "public, max-age=86400, stale-if-error=86400",
            ),
            not_found: CacheProfile::new("public, max-age=300", "public, max-age=600"),
            error: CacheProfile::new("no-store", "no-store"),
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum UnknownAge {
    Allow,
    Block,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Policy {
    pub subdomains: bool,
    pub collapse_private_suffixes: bool,
    #[serde(deserialize_with = "deserialize_vec")]
    pub deny_suffixes: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub blocklists: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub allowlist: Vec<String>,
    pub reload_secs: u64,
    pub max_list_bytes: usize,
    pub min_domain_age_days: u32,
    pub unknown_domain_age: UnknownAge,
    pub rdap_bootstrap_url: String,
}

impl Default for Policy {
    fn default() -> Self {
        Self {
            subdomains: true,
            collapse_private_suffixes: false,
            deny_suffixes: vec!["onion".into(), "arpa".into(), "i2p".into()],
            blocklists: vec![],
            allowlist: vec![],
            reload_secs: 6 * 3_600,
            max_list_bytes: 64 * 1024 * 1024,
            min_domain_age_days: 0,
            unknown_domain_age: UnknownAge::Allow,
            rdap_bootstrap_url: "https://data.iana.org/rdap/dns.json".into(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Overrides {
    pub dir: String,
}

impl Default for Overrides {
    fn default() -> Self {
        Self {
            dir: "/etc/favicons/icons".into(),
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DnsProvider {
    CloudflareSecurity,
    Cloudflare,
    Quad9,
    Google,
    System,
    Custom,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DnsProtocol {
    Https,
    Tls,
    Udp,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Dns {
    pub provider: DnsProvider,
    pub protocol: DnsProtocol,
    #[serde(deserialize_with = "deserialize_vec")]
    pub servers: Vec<std::net::IpAddr>,
    pub server_name: String,
    pub path: String,
    pub cache_size: u64,
    pub max_ttl_secs: u64,
}

impl Default for Dns {
    fn default() -> Self {
        Self {
            provider: DnsProvider::CloudflareSecurity,
            protocol: DnsProtocol::Https,
            servers: vec![],
            server_name: String::new(),
            path: "/dns-query".into(),
            cache_size: 8_192,
            max_ttl_secs: 3_600,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Tls {
    pub enabled: bool,
    pub listen: SocketAddr,
    pub http_listen: Option<SocketAddr>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub domains: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub contact: Vec<String>,
    pub directory: String,
    pub directory_ca: Option<PathBuf>,
    pub state_dir: PathBuf,
    pub renew_before_days: u64,
    pub cert: Option<PathBuf>,
    pub key: Option<PathBuf>,
}

impl Default for Tls {
    fn default() -> Self {
        Self {
            enabled: false,
            listen: SocketAddr::from((std::net::Ipv6Addr::UNSPECIFIED, 443)),
            http_listen: Some(SocketAddr::from((std::net::Ipv6Addr::UNSPECIFIED, 80))),
            domains: vec![],
            contact: vec![],
            directory: "https://acme-v02.api.letsencrypt.org/directory".into(),
            directory_ca: None,
            state_dir: PathBuf::from("/var/lib/favicons/acme"),
            renew_before_days: 30,
            cert: None,
            key: None,
        }
    }
}

impl Tls {
    pub fn acme(&self) -> bool {
        self.enabled && self.cert.is_none()
    }

    fn validate(&self) -> anyhow::Result<()> {
        if !self.enabled {
            return Ok(());
        }
        anyhow::ensure!(
            self.cert.is_some() == self.key.is_some(),
            "tls.cert and tls.key go together"
        );
        if self.cert.is_some() {
            return Ok(());
        }
        anyhow::ensure!(!self.domains.is_empty(), "tls.domains is required for ACME");
        for d in &self.domains {
            anyhow::ensure!(
                crate::domain::is_valid_hostname(d) && d.contains('.'),
                "tls.domains entry {d:?} is not a hostname"
            );
        }
        for c in &self.contact {
            anyhow::ensure!(
                c.starts_with("mailto:"),
                "tls.contact entry {c:?} must start with mailto:"
            );
        }
        anyhow::ensure!(
            self.directory.starts_with("https://"),
            "tls.directory must be an https URL"
        );
        anyhow::ensure!(
            self.renew_before_days > 0,
            "tls.renew_before_days must be > 0"
        );
        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Bimi {
    pub enabled: bool,
}

impl Default for Bimi {
    fn default() -> Self {
        Self { enabled: true }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct CatalogCfg {
    pub thesvg: TheSvg,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum IndexFormat {
    Selfhst,
    SimpleIcons,
    DashboardIcons,
    Devicon,
    Thesvg,
    Iconify,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SlugCatalog {
    pub id: String,
    pub name: String,
    pub format: IndexFormat,
    pub index_url: String,
    #[serde(default)]
    pub mono_index_url: Option<String>,
    pub base_url: String,
    pub license: String,
    #[serde(default, deserialize_with = "deserialize_vec")]
    pub licenses: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_vec")]
    pub only_suffixes: Vec<String>,
    #[serde(default)]
    pub attribution: Option<String>,
    #[serde(default = "default_catalog_reload")]
    pub reload_secs: u64,
    #[serde(default = "default_catalog_index_bytes")]
    pub max_index_bytes: usize,
    #[serde(default = "default_true")]
    pub prerender: bool,
}

fn default_true() -> bool {
    true
}

fn default_catalog_reload() -> u64 {
    86_400
}

fn default_catalog_index_bytes() -> usize {
    32 * 1024 * 1024
}

fn deserialize_vec<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: serde::de::DeserializeOwned,
{
    struct VecVisitor<T>(std::marker::PhantomData<T>);

    impl<'de, T: serde::de::DeserializeOwned> serde::de::Visitor<'de> for VecVisitor<T> {
        type Value = Vec<T>;

        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("a list, a JSON array, or an indexed map such as KEY__0")
        }

        fn visit_seq<A>(self, mut seq: A) -> Result<Self::Value, A::Error>
        where
            A: serde::de::SeqAccess<'de>,
        {
            let mut out = Vec::new();
            while let Some(item) = seq.next_element()? {
                out.push(item);
            }
            Ok(out)
        }

        fn visit_map<A>(self, mut map: A) -> Result<Self::Value, A::Error>
        where
            A: serde::de::MapAccess<'de>,
        {
            let mut by_index = BTreeMap::new();
            while let Some(raw_key) = map.next_key::<String>()? {
                let idx: usize =
                    if !raw_key.is_empty() && raw_key.bytes().all(|b| b.is_ascii_digit()) {
                        raw_key.parse().map_err(|_| {
                            serde::de::Error::custom(format!("index {raw_key:?} is out of range"))
                        })?
                    } else {
                        return Err(serde::de::Error::custom(format!(
                            "invalid list index {raw_key:?}: use numeric indices like __0, __1"
                        )));
                    };
                let item: T = map.next_value()?;
                if by_index.insert(idx, item).is_some() {
                    return Err(serde::de::Error::custom(format!(
                        "duplicate list index {idx}"
                    )));
                }
            }
            Ok(by_index.into_values().collect())
        }

        fn visit_str<E>(self, v: &str) -> Result<Self::Value, E>
        where
            E: serde::de::Error,
        {
            serde_json::from_str(v)
                .map_err(|e| serde::de::Error::custom(format!("invalid JSON array: {e}")))
        }
    }

    deserializer.deserialize_any(VecVisitor(std::marker::PhantomData))
}

pub fn is_catalog_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && !id.starts_with('-')
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

impl SlugCatalog {
    fn validate(&self, urls: &crate::net::UrlPolicy) -> anyhow::Result<()> {
        let id = &self.id;
        anyhow::ensure!(
            is_catalog_id(id),
            "catalogs: id {id:?} must be 1-32 lowercase letters, digits or dashes"
        );
        let mono = self.mono_index_url.as_ref();
        for (key, raw) in [("index_url", &self.index_url), ("base_url", &self.base_url)]
            .into_iter()
            .chain(mono.map(|m| ("mono_index_url", m)))
        {
            let url = url::Url::parse(raw)
                .map_err(|e| anyhow::anyhow!("catalogs.{id}.{key} is not a URL: {e}"))?;
            anyhow::ensure!(
                url.scheme() == "https" && urls.allows(&url),
                "catalogs.{id}.{key} must be https and allowed by the fetch policy"
            );
        }
        anyhow::ensure!(
            self.base_url.ends_with('/'),
            "catalogs.{id}.base_url must end with /"
        );
        Ok(())
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct TheSvg {
    pub enabled: bool,
    pub index_url: String,
    pub asset_base: String,
    #[serde(deserialize_with = "deserialize_vec")]
    pub licenses: Vec<String>,
    #[serde(deserialize_with = "deserialize_vec")]
    pub collections: Vec<String>,
    pub reload_secs: u64,
    pub max_index_bytes: usize,
}

impl Default for TheSvg {
    fn default() -> Self {
        Self {
            enabled: false,
            index_url: "https://raw.githubusercontent.com/GLINCKER/thesvg/main/src/data/icons.json"
                .into(),
            asset_base: "https://raw.githubusercontent.com/GLINCKER/thesvg/main/public/".into(),
            licenses: vec!["CC0-1.0".into()],
            collections: vec!["brands".into()],
            reload_secs: 86_400,
            max_index_bytes: 16 * 1024 * 1024,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Upstream {
    #[serde(deserialize_with = "deserialize_vec")]
    pub providers: Vec<String>,
}

impl Upstream {
    pub fn url(template: &str, domain: &str) -> Option<url::Url> {
        url::Url::parse(&template.replacen("{domain}", domain, 1)).ok()
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
pub struct Identicon {
    pub salt: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_providers(providers: &[&str]) -> Config {
        Config {
            upstream: Upstream {
                providers: providers.iter().map(|s| s.to_string()).collect(),
            },
            ..Config::default()
        }
    }

    #[test]
    fn rejects_remote_sources_blocked_by_url_policy() {
        Config::default().validate().unwrap();
        assert!(
            with_providers(&["https://icons.example:8443/{domain}"])
                .validate()
                .is_err()
        );
        assert!(
            with_providers(&["https://203.0.113.10/{domain}"])
                .validate()
                .is_err()
        );
        let mut cfg = Config::default();
        cfg.policy.blocklists = vec!["/etc/favicons/block.txt".into()];
        cfg.validate().unwrap();
        cfg.policy.blocklists = vec!["http://lists.example/block.txt".into()];
        assert!(cfg.validate().is_err());
        cfg.fetch.allow_http = true;
        assert!(cfg.validate().is_err());
        cfg.fetch.allowed_ports = vec![80, 443];
        cfg.validate().unwrap();
        cfg.fetch.allowed_ports = vec![];
        assert!(cfg.validate().is_err());
    }

    #[test]
    fn lists_of_sites_need_a_storage_and_sane_limits() {
        let mut cfg = Config::default();
        assert!(!cfg.sites.is_on());
        cfg.sites.lists = vec!["https://lists.example/top.txt".into()];
        assert!(cfg.validate().is_err());
        for storage in ["memory", "memory://", ""] {
            cfg.cache.storage = storage.into();
            assert!(cfg.validate().is_err(), "{storage}");
        }
        for storage in ["/var/cache/favicons", "s3://bucket/icons"] {
            cfg.cache.storage = storage.into();
            cfg.validate().unwrap();
        }
        let broken: [fn(&mut Sites); 8] = [
            |s| s.per_minute = 0,
            |s| s.workers = 0,
            |s| s.workers = 17,
            |s| s.reload_secs = 0,
            |s| s.reload_secs = u64::MAX,
            |s| s.lists.push("s3://bucket/top.txt".into()),
            |s| s.max = 0,
            |s| s.lists.push("http://lists.example/top.txt".into()),
        ];
        for change in broken {
            let mut cfg = cfg.clone();
            change(&mut cfg.sites);
            assert!(cfg.validate().is_err());
        }
    }

    #[test]
    fn accepts_the_retired_landing_key() {
        let cfg: Config = Figment::new()
            .merge(Toml::string("[server]\nlanding = true\n"))
            .extract()
            .unwrap();
        cfg.validate().unwrap();
    }

    #[test]
    fn validates_upstream_templates() {
        with_providers(&[
            "https://favicon.vemetric.com/{domain}?size=256&format=webp",
            "https://icons.duckduckgo.com/ip3/{domain}.ico",
            "https://www.google.com/s2/favicons?domain={domain}&sz=64",
        ])
        .validate()
        .unwrap();
        assert!(
            with_providers(&["https://icons.example/static.ico"])
                .validate()
                .is_err()
        );
        assert!(
            with_providers(&["http://icons.example/{domain}"])
                .validate()
                .is_err()
        );
        assert!(
            with_providers(&["https://x/{domain}/{domain}"])
                .validate()
                .is_err()
        );
        assert!(with_providers(&["not a url {domain}"]).validate().is_err());
        assert_eq!(
            Upstream::url(
                "https://icons.duckduckgo.com/ip3/{domain}.ico",
                "github.com"
            )
            .unwrap()
            .as_str(),
            "https://icons.duckduckgo.com/ip3/github.com.ico"
        );
    }

    fn merge_dict(dst: &mut figment::value::Dict, src: figment::value::Dict) {
        for (k, v) in src {
            match (dst.get_mut(&k), v) {
                (
                    Some(figment::value::Value::Dict(_, dst_map)),
                    figment::value::Value::Dict(_, src_map),
                ) => merge_dict(dst_map, src_map),
                (_, v) => {
                    dst.insert(k, v);
                }
            }
        }
    }

    struct FakeEnv(Vec<(&'static str, &'static str)>);

    impl figment::Provider for FakeEnv {
        fn metadata(&self) -> figment::Metadata {
            figment::Metadata::named("test env")
        }

        fn data(
            &self,
        ) -> Result<figment::value::Map<figment::Profile, figment::value::Dict>, figment::Error>
        {
            let mut dict = figment::value::Dict::new();
            for (k, v) in &self.0 {
                let Some(rest) = k.strip_prefix("FAVICONS_") else {
                    continue;
                };
                let key = rest.replace("__", ".").to_ascii_lowercase();
                let val: figment::value::Value = v.parse().expect("infallible");
                let nested = figment::util::nest(&key, val)
                    .into_dict()
                    .expect("non-empty key");
                merge_dict(&mut dict, nested);
            }
            Ok(figment::Profile::Default.collect(dict))
        }
    }

    #[test]
    fn checks_the_page_metric_lists_at_start() {
        let check = |f: &dyn Fn(&mut PageMetrics)| {
            let mut cfg = Config::default();
            cfg.server.site_dir = Some("/site".into());
            f(&mut cfg.page_metrics);
            cfg.validate().map_err(|e| e.to_string())
        };
        assert!(
            check(&|m| {
                m.referrers = [("github.com", "github"), ("google.co.uk", "google")]
                    .map(|(d, n)| (d.to_string(), n.to_string()))
                    .into();
                m.sources = vec!["selfh.st".into(), "hacker_news".into()];
                m.campaigns = (0..100).map(|i| format!("c{i}")).collect();
            })
            .is_ok()
        );
        for name in [
            "", "none", "internal", "other", "Big", "a b", "a\"}", "a\n", "é",
        ] {
            assert!(
                check(&|m| m.sources = vec![name.into()]).is_err(),
                "{name:?}"
            );
            assert!(
                check(&|m| m.campaigns = vec![name.into()]).is_err(),
                "{name:?}"
            );
            let named = |m: &mut PageMetrics| {
                m.referrers = [("github.com".to_string(), name.to_string())].into();
            };
            assert!(check(&named).is_err(), "{name:?}");
        }
        assert!(check(&|m| m.sources = vec!["a".repeat(41)]).is_err());
        assert!(check(&|m| m.sources = vec!["a".into(), "a".into()]).is_err());
        assert!(check(&|m| m.sources = (0..101).map(|i| format!("s{i}")).collect()).is_err());
        for domain in [
            "www.github.com",
            "GitHub.com",
            "https://github.com",
            "com",
            "localhost",
        ] {
            let listed = |m: &mut PageMetrics| {
                m.referrers = [(domain.to_string(), "x".to_string())].into();
            };
            assert!(check(&listed).is_err(), "{domain}");
        }
        let mut unused = Config::default();
        unused.page_metrics.sources = vec!["hn".into()];
        assert!(unused.validate().is_err());
    }

    #[test]
    fn the_catalogs_image_is_published_only_for_changed_catalogs() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = std::env::temp_dir().join(format!("favicons-changes-{}", rand::random::<u64>()));
        let put = |key: &str, fetched_at: u64, svg: &str| {
            let entry = dir.join("tree/v4").join(key);
            std::fs::create_dir_all(&entry).unwrap();
            let meta = format!(r#"{{"domain":"{key}","fetched_at":{fetched_at}}}"#);
            std::fs::write(entry.join("meta.json"), meta).unwrap();
            std::fs::write(entry.join("color.svg.gz"), svg).unwrap();
        };
        let run = |allow: bool| {
            let out = std::process::Command::new("python3")
                .arg(root.join("catalogs/changes.py"))
                .env("ALLOW_REMOVED", allow.to_string())
                .args(["tree", "old", "new"].map(|name| dir.join(name)))
                .output()
                .unwrap();
            (out.status.success(), String::from_utf8(out.stdout).unwrap())
        };
        let keep = || std::fs::rename(dir.join("new"), dir.join("old")).unwrap();
        let list = |body: &str| {
            std::fs::create_dir_all(dir.join("tree/lists")).unwrap();
            std::fs::write(dir.join("tree/lists/set.json"), body).unwrap();
        };
        list("names");
        for i in 0..100 {
            put(&format!("icon {i}"), 1, "a");
        }
        assert_eq!(
            run(false),
            (
                true,
                "icons=100\nadded=100\nupdated=0\nremoved=0\nlists=changed\nchanged=true\n".into()
            )
        );
        keep();
        for i in 0..100 {
            put(&format!("icon {i}"), 2, "a");
        }
        assert_eq!(
            run(false),
            (
                true,
                "icons=100\nadded=0\nupdated=0\nremoved=0\nlists=same\nchanged=false\n".into()
            )
        );
        list("new names");
        assert_eq!(
            run(false),
            (
                true,
                "icons=100\nadded=0\nupdated=0\nremoved=0\nlists=changed\nchanged=true\n".into()
            )
        );
        list("names");
        put("new", 2, "a");
        put("icon 0", 2, "b");
        std::fs::remove_dir_all(dir.join("tree/v4/icon 1")).unwrap();
        assert_eq!(
            run(false),
            (
                true,
                "icons=100\nadded=1\nupdated=1\nremoved=1\nlists=same\nchanged=true\n".into()
            )
        );
        for i in 2..5 {
            std::fs::remove_dir_all(dir.join(format!("tree/v4/icon {i}"))).unwrap();
        }
        assert!(!run(false).0);
        assert!(run(true).0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn release_notes_are_the_whole_section_of_the_changelog() {
        let workflow = include_str!("../.github/workflows/docker.yml");
        let line = workflow
            .lines()
            .find(|l| l.contains("awk -v head="))
            .unwrap();
        let program = line.split('\'').nth(1).unwrap();
        let out = std::process::Command::new("awk")
            .args(["-v", "head=## [2.0.0]", program, "CHANGELOG.md"])
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .output()
            .unwrap();
        let notes = String::from_utf8(out.stdout).unwrap();
        let changelog = include_str!("../CHANGELOG.md");
        let (_, rest) = changelog.split_once("## [2.0.0] - 2026-12-26\n").unwrap();
        let (section, _) = rest.split_once("\n## [").unwrap();
        assert_eq!(notes.trim(), section.trim());
        assert_eq!(notes.matches("```").count() % 2, 0);
    }

    #[test]
    fn the_catalogs_of_the_image_are_valid() {
        let bundled = include_str!("../catalogs/catalogs.toml");
        let cfg: Config = Figment::new()
            .merge(Toml::string(bundled))
            .extract()
            .unwrap();
        cfg.validate().unwrap();
        assert_eq!(cfg.catalogs.len(), bundled.matches("[[catalogs]]").count());
    }

    #[test]
    fn an_empty_seed_turns_the_built_in_catalogs_off() {
        let seed = |value: &'static str| {
            let env = FakeEnv(vec![("FAVICONS_CACHE__SEED", value)]);
            let cfg: Config = Figment::new().merge(env).extract().unwrap();
            cfg.cache.seed_dir().map(Path::to_path_buf)
        };
        assert_eq!(seed("/catalogs"), Some("/catalogs".into()));
        assert_eq!(seed(""), None);
    }

    #[test]
    fn the_suggested_page_metric_lists_are_valid() {
        let example = include_str!("../config.example.toml");
        let (_, rest) = example.split_once("# [page_metrics]\n").unwrap();
        let (lists, _) = rest.split_once("\n\n").unwrap();
        let toml: String = lists
            .lines()
            .map(|l| l.trim_start_matches('#').trim_start().to_string() + "\n")
            .collect();
        let toml = format!("[server]\nsite_dir = \"/site\"\n[page_metrics]\n{toml}");
        let cfg: Config = Figment::new().merge(Toml::string(&toml)).extract().unwrap();
        cfg.validate().unwrap();
        assert!(cfg.page_metrics.referrers.len() > 20);
        assert_eq!(cfg.page_metrics.campaigns, ["launch"]);
    }

    #[test]
    fn reads_the_page_metric_lists_from_the_environment() {
        let env = FakeEnv(vec![
            ("FAVICONS_SERVER__SITE_DIR", "/srv/site"),
            (
                "FAVICONS_PAGE_METRICS__REFERRERS",
                r#"{"github.com"="github","t.co"="x"}"#,
            ),
            ("FAVICONS_PAGE_METRICS__SOURCES", r#"["selfh.st","hn"]"#),
        ]);
        let cfg: Config = Figment::new().merge(env).extract().unwrap();
        assert!(cfg.validate().is_ok());
        assert_eq!(cfg.page_metrics.referrers["github.com"], "github");
        assert_eq!(cfg.page_metrics.sources, ["selfh.st", "hn"]);
        assert_eq!(cfg.server.site_dir.unwrap(), Path::new("/srv/site"));
    }

    #[test]
    fn loads_catalogs_from_indexed_env_vars_in_numeric_order() {
        let env = FakeEnv(vec![
            ("FAVICONS_CATALOGS__10__ID", "third-pack"),
            ("FAVICONS_CATALOGS__10__NAME", "Third Pack"),
            ("FAVICONS_CATALOGS__10__FORMAT", "thesvg"),
            (
                "FAVICONS_CATALOGS__10__INDEX_URL",
                "https://icons.example/third/index.json",
            ),
            (
                "FAVICONS_CATALOGS__10__BASE_URL",
                "https://icons.example/third/",
            ),
            ("FAVICONS_CATALOGS__10__LICENSE", "per icon"),
            ("FAVICONS_CATALOGS__10__LICENSES", r#"["CC0-1.0","MIT"]"#),
            ("FAVICONS_CATALOGS__10__PRERENDER", "false"),
            ("FAVICONS_CATALOGS__10__RELOAD_SECS", "3600"),
            ("FAVICONS_CATALOGS__0__ID", "first-pack"),
            ("FAVICONS_CATALOGS__0__NAME", "First Pack"),
            ("FAVICONS_CATALOGS__0__FORMAT", "selfhst"),
            (
                "FAVICONS_CATALOGS__0__INDEX_URL",
                "https://icons.example/first/index.json",
            ),
            (
                "FAVICONS_CATALOGS__0__BASE_URL",
                "https://icons.example/first/",
            ),
            ("FAVICONS_CATALOGS__0__LICENSE", "CC-BY-4.0"),
            (
                "FAVICONS_CATALOGS__0__ATTRIBUTION",
                "https://icons.example/first/",
            ),
            ("FAVICONS_CATALOGS__2__ID", "second-pack"),
            ("FAVICONS_CATALOGS__2__NAME", "Second Pack"),
            ("FAVICONS_CATALOGS__2__FORMAT", "iconify"),
            (
                "FAVICONS_CATALOGS__2__INDEX_URL",
                "https://icons.example/second/icons.json",
            ),
            (
                "FAVICONS_CATALOGS__2__MONO_INDEX_URL",
                "https://icons.example/second/mono.json",
            ),
            (
                "FAVICONS_CATALOGS__2__BASE_URL",
                "https://icons.example/second/",
            ),
            ("FAVICONS_CATALOGS__2__LICENSE", "MIT"),
        ]);
        let cfg: Config = Figment::new().merge(env).extract().unwrap();
        cfg.validate().unwrap();
        let ids: Vec<&str> = cfg.catalogs.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(ids, ["first-pack", "second-pack", "third-pack"]);
        assert!(cfg.catalogs[0].prerender);
        assert_eq!(
            cfg.catalogs[0].attribution.as_deref(),
            Some("https://icons.example/first/")
        );
        assert_eq!(
            cfg.catalogs[1].mono_index_url.as_deref(),
            Some("https://icons.example/second/mono.json")
        );
        assert_eq!(cfg.catalogs[2].licenses, ["CC0-1.0", "MIT"]);
        assert!(!cfg.catalogs[2].prerender);
        assert_eq!(cfg.catalogs[2].reload_secs, 3600);
    }

    #[test]
    fn loads_catalogs_from_json_and_inline_env_vars_and_toml() {
        let json_env = FakeEnv(vec![(
            "FAVICONS_CATALOGS",
            r#"[{"id":"alpha","name":"Alpha","format":"selfhst","index_url":"https://icons.example/a.json","base_url":"https://icons.example/a/","license":"MIT"}]"#,
        )]);
        let cfg: Config = Figment::new().merge(json_env).extract().unwrap();
        cfg.validate().unwrap();
        assert_eq!(cfg.catalogs.len(), 1);
        assert_eq!(cfg.catalogs[0].id, "alpha");

        let inline_env = FakeEnv(vec![(
            "FAVICONS_CATALOGS",
            r#"[{id="beta",name="Beta",format="devicon",index_url="https://icons.example/b.json",base_url="https://icons.example/b/",license="MIT"}]"#,
        )]);
        let cfg: Config = Figment::new().merge(inline_env).extract().unwrap();
        cfg.validate().unwrap();
        assert_eq!(cfg.catalogs.len(), 1);
        assert_eq!(cfg.catalogs[0].id, "beta");

        let toml = r#"
[[catalogs]]
id = "gamma"
name = "Gamma"
format = "simple-icons"
index_url = "https://icons.example/g.json"
base_url = "https://icons.example/g/"
license = "CC0-1.0"
"#;
        let cfg: Config = Figment::new().merge(Toml::string(toml)).extract().unwrap();
        cfg.validate().unwrap();
        assert_eq!(cfg.catalogs.len(), 1);
        assert_eq!(cfg.catalogs[0].id, "gamma");
    }

    #[test]
    fn rejects_invalid_catalog_env_keys_and_values() {
        let missing_index = FakeEnv(vec![("FAVICONS_CATALOGS__ID", "alpha")]);
        let err = Figment::new()
            .merge(missing_index)
            .extract::<Config>()
            .unwrap_err()
            .to_string();
        assert!(err.contains("numeric indices"), "{err}");

        let duplicate_index = FakeEnv(vec![
            ("FAVICONS_CATALOGS__0__ID", "alpha"),
            ("FAVICONS_CATALOGS__0__NAME", "Alpha"),
            ("FAVICONS_CATALOGS__0__FORMAT", "selfhst"),
            (
                "FAVICONS_CATALOGS__0__INDEX_URL",
                "https://icons.example/a.json",
            ),
            ("FAVICONS_CATALOGS__0__BASE_URL", "https://icons.example/a/"),
            ("FAVICONS_CATALOGS__0__LICENSE", "MIT"),
            ("FAVICONS_CATALOGS__00__ID", "beta"),
            ("FAVICONS_CATALOGS__00__NAME", "Beta"),
            ("FAVICONS_CATALOGS__00__FORMAT", "selfhst"),
            (
                "FAVICONS_CATALOGS__00__INDEX_URL",
                "https://icons.example/b.json",
            ),
            (
                "FAVICONS_CATALOGS__00__BASE_URL",
                "https://icons.example/b/",
            ),
            ("FAVICONS_CATALOGS__00__LICENSE", "MIT"),
        ]);
        let err = Figment::new()
            .merge(duplicate_index)
            .extract::<Config>()
            .unwrap_err()
            .to_string();
        assert!(err.contains("duplicate list index 0"), "{err}");

        let unknown_field = FakeEnv(vec![
            ("FAVICONS_CATALOGS__0__ID", "alpha"),
            ("FAVICONS_CATALOGS__0__NAME", "Alpha"),
            ("FAVICONS_CATALOGS__0__FORMAT", "selfhst"),
            (
                "FAVICONS_CATALOGS__0__INDEX_URL",
                "https://icons.example/a.json",
            ),
            ("FAVICONS_CATALOGS__0__BASE_URL", "https://icons.example/a/"),
            ("FAVICONS_CATALOGS__0__LICENSE", "MIT"),
            ("FAVICONS_CATALOGS__0__BOGUS", "1"),
        ]);
        assert!(
            Figment::new()
                .merge(unknown_field)
                .extract::<Config>()
                .is_err()
        );

        let bad_json = FakeEnv(vec![("FAVICONS_CATALOGS", "not-json")]);
        assert!(Figment::new().merge(bad_json).extract::<Config>().is_err());
    }

    #[test]
    fn loads_flat_lists_from_env_arrays_and_numeric_indices() {
        let array_env = FakeEnv(vec![
            ("FAVICONS_DNS__PROVIDER", "custom"),
            ("FAVICONS_DNS__SERVERS", r#"["194.242.2.2","2001:db8::1"]"#),
            (
                "FAVICONS_POLICY__DENY_SUFFIXES",
                r#"["onion","arpa","i2p"]"#,
            ),
            (
                "FAVICONS_POLICY__BLOCKLISTS",
                r#"["/etc/favicons/block.txt"]"#,
            ),
            ("FAVICONS_FETCH__ALLOWED_PORTS", "[80, 443]"),
            (
                "FAVICONS_SERVER__PRIVATE_HOSTS",
                r#"["private.example.com"]"#,
            ),
            (
                "FAVICONS_UPSTREAM__PROVIDERS",
                r#"["https://icons.example/{domain}?size=128"]"#,
            ),
        ]);
        let cfg: Config = Figment::new().merge(array_env).extract().unwrap();
        cfg.validate().unwrap();
        assert_eq!(
            cfg.dns.servers,
            vec![
                "194.242.2.2".parse::<std::net::IpAddr>().unwrap(),
                "2001:db8::1".parse::<std::net::IpAddr>().unwrap(),
            ]
        );
        assert_eq!(cfg.policy.deny_suffixes, ["onion", "arpa", "i2p"]);
        assert_eq!(cfg.policy.blocklists, ["/etc/favicons/block.txt"]);
        assert_eq!(cfg.fetch.allowed_ports, [80, 443]);
        assert_eq!(cfg.server.private_hosts, ["private.example.com"]);
        assert_eq!(
            cfg.upstream.providers,
            ["https://icons.example/{domain}?size=128"]
        );

        let indexed_env = FakeEnv(vec![
            ("FAVICONS_DNS__PROVIDER", "custom"),
            ("FAVICONS_DNS__SERVERS__10", "2001:db8::2"),
            ("FAVICONS_DNS__SERVERS__0", "194.242.2.2"),
            ("FAVICONS_DNS__SERVERS__2", "203.0.113.53"),
            ("FAVICONS_POLICY__DENY_SUFFIXES__0", "onion"),
            ("FAVICONS_POLICY__DENY_SUFFIXES__1", "i2p"),
            ("FAVICONS_FETCH__ALLOWED_PORTS__0", "80"),
            ("FAVICONS_FETCH__ALLOWED_PORTS__1", "443"),
            (
                "FAVICONS_UPSTREAM__PROVIDERS__0",
                "https://icons.example/{domain}",
            ),
            ("FAVICONS_CATALOGS__0__ID", "alpha"),
            ("FAVICONS_CATALOGS__0__NAME", "Alpha"),
            ("FAVICONS_CATALOGS__0__FORMAT", "thesvg"),
            (
                "FAVICONS_CATALOGS__0__INDEX_URL",
                "https://icons.example/a.json",
            ),
            ("FAVICONS_CATALOGS__0__BASE_URL", "https://icons.example/a/"),
            ("FAVICONS_CATALOGS__0__LICENSE", "per icon"),
            ("FAVICONS_CATALOGS__0__LICENSES__1", "MIT"),
            ("FAVICONS_CATALOGS__0__LICENSES__0", "CC0-1.0"),
        ]);
        let cfg: Config = Figment::new().merge(indexed_env).extract().unwrap();
        cfg.validate().unwrap();
        assert_eq!(
            cfg.dns.servers,
            vec![
                "194.242.2.2".parse::<std::net::IpAddr>().unwrap(),
                "203.0.113.53".parse::<std::net::IpAddr>().unwrap(),
                "2001:db8::2".parse::<std::net::IpAddr>().unwrap(),
            ]
        );
        assert_eq!(cfg.policy.deny_suffixes, ["onion", "i2p"]);
        assert_eq!(cfg.fetch.allowed_ports, [80, 443]);
        assert_eq!(cfg.upstream.providers, ["https://icons.example/{domain}"]);
        assert_eq!(cfg.catalogs[0].licenses, ["CC0-1.0", "MIT"]);

        let cleared_default = FakeEnv(vec![("FAVICONS_POLICY__DENY_SUFFIXES", "[]")]);
        let cfg: Config = Figment::new().merge(cleared_default).extract().unwrap();
        assert!(cfg.policy.deny_suffixes.is_empty());

        let bad_index = FakeEnv(vec![("FAVICONS_DNS__SERVERS__PRIMARY", "194.242.2.2")]);
        let err = Figment::new()
            .merge(bad_index)
            .extract::<Config>()
            .unwrap_err()
            .to_string();
        assert!(err.contains("numeric indices"), "{err}");
    }
}
