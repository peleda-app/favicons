use std::error::Error;
use std::fmt::Write;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use http::{HeaderMap, StatusCode};

use crate::contract::{FallbackReason, H_FALLBACK, IconSource};
use crate::dns::DnsError;
use crate::net::FetchError;
use crate::sites::{State, is_background};
use crate::store::Status;
use crate::visits::Visits;

macro_rules! labels {
    ($name:ident { $($variant:ident = $text:literal),+ $(,)? }) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        pub enum $name { $($variant),+ }

        impl $name {
            pub const ALL: [$name; [$($text),+].len()] = [$($name::$variant),+];

            pub fn as_str(self) -> &'static str {
                match self { $($name::$variant => $text),+ }
            }
        }
    };
}

labels!(Kind {
    Icon = "icon",
    Fallback = "fallback",
    NotModified = "not_modified",
    Redirect = "redirect",
    NotFound = "not_found",
    RateLimited = "rate_limited",
    Unavailable = "unavailable",
    Nested = "nested",
});

labels!(Client {
    FirstParty = "first_party",
    ThirdParty = "third_party",
    Unknown = "unknown",
});

labels!(Stage {
    Queue = "queue",
    Age = "age",
    Dns = "dns",
    Connect = "connect",
    Html = "html",
    Manifest = "manifest",
    Image = "image",
    DecodeWait = "decode_wait",
    Parse = "parse",
    Render = "render",
    Palette = "palette",
    Mono = "mono",
    Total = "total",
});

labels!(Attempt {
    Ok = "ok",
    FetchFailed = "fetch_failed",
    Rejected = "rejected",
});

labels!(Reason {
    Dns = "dns",
    Connect = "connect",
    Timeout = "timeout",
    Status4xx = "status_4xx",
    Status5xx = "status_5xx",
    TooLarge = "too_large",
    Redirects = "redirects",
    Forbidden = "forbidden",
    Decode = "decode",
    Other = "other",
});

impl Kind {
    pub fn of(nested: bool, status: StatusCode, headers: &HeaderMap) -> Self {
        match status {
            _ if nested => Kind::Nested,
            StatusCode::NOT_MODIFIED => Kind::NotModified,
            StatusCode::TOO_MANY_REQUESTS => Kind::RateLimited,
            s if s.is_server_error() => Kind::Unavailable,
            s if s.is_redirection() => Kind::Redirect,
            s if !s.is_success() => Kind::NotFound,
            _ if headers.contains_key(H_FALLBACK) => Kind::Fallback,
            _ => Kind::Icon,
        }
    }
}

impl Client {
    pub fn of(headers: &HeaderMap) -> Self {
        match headers.get("sec-fetch-site").map(|v| v.as_bytes()) {
            Some(b"same-origin" | b"same-site") => Client::FirstParty,
            Some(b"cross-site") => Client::ThirdParty,
            _ => Client::Unknown,
        }
    }
}

impl Reason {
    pub fn of(e: &FetchError) -> Self {
        match e {
            FetchError::Forbidden => Reason::Forbidden,
            FetchError::Status(400..=499) => Reason::Status4xx,
            FetchError::Status(500..=599) => Reason::Status5xx,
            FetchError::Status(_) | FetchError::Redirect(_) => Reason::Other,
            FetchError::TooManyRedirects => Reason::Redirects,
            FetchError::TooLarge(_) => Reason::TooLarge,
            FetchError::Transport(e) => {
                let mut cause = e.source();
                while let Some(c) = cause {
                    if c.is::<DnsError>() {
                        return Reason::Dns;
                    }
                    cause = c.source();
                }
                if e.is_timeout() {
                    Reason::Timeout
                } else if e.is_connect() {
                    Reason::Connect
                } else {
                    Reason::Other
                }
            }
        }
    }
}

fn expected(stage: Stage, reason: Reason) -> bool {
    match stage {
        Stage::Html | Stage::Manifest | Stage::Image => reason != Reason::Decode,
        Stage::Dns => matches!(reason, Reason::Dns | Reason::Timeout),
        Stage::Parse | Stage::Render | Stage::Palette | Stage::Mono => reason == Reason::Decode,
        Stage::Total => reason == Reason::Timeout,
        Stage::Queue | Stage::Age | Stage::Connect | Stage::DecodeWait => false,
    }
}

const RESULTS: [(Status, &str); 5] = [
    (Status::Ok, "ok"),
    (Status::NotFound, "not_found"),
    (Status::FetchFailed, "failed"),
    (Status::TooNew, "too_new"),
    (Status::Blocked, "blocked"),
];

const STAGE_BOUNDS: [f64; 15] = [
    0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1.0, 1.5, 2.5, 5.0, 10.0, 30.0,
];
const RESPONSE_BOUNDS: [f64; 15] = [
    0.0001, 0.00025, 0.0005, 0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0,
];

#[derive(Default)]
struct Histogram {
    buckets: [AtomicU64; 16],
    nanos: AtomicU64,
}

impl Histogram {
    fn record(&self, bounds: &[f64; 15], took: Duration) {
        let secs = took.as_secs_f64();
        inc(&self.buckets[bounds.partition_point(|b| *b < secs)]);
        let nanos = u64::try_from(took.as_nanos()).unwrap_or(u64::MAX);
        self.nanos.fetch_add(nanos, Ordering::Relaxed);
    }

    fn write(&self, s: &mut String, name: &str, label: &str, bounds: &[f64; 15]) {
        let mut total = 0;
        for (i, bucket) in self.buckets.iter().enumerate() {
            total += get(bucket);
            let le = bounds.get(i).map_or("+Inf".into(), f64::to_string);
            let _ = writeln!(s, "{name}_bucket{{{label},le=\"{le}\"}} {total}");
        }
        let sum = Duration::from_nanos(get(&self.nanos)).as_secs_f64();
        let _ = writeln!(s, "{name}_sum{{{label}}} {sum}");
        let _ = writeln!(s, "{name}_count{{{label}}} {total}");
    }
}

#[derive(Clone, Copy)]
pub enum Created {
    Ok,
    Unreadable,
    Refused,
    Busy,
}

impl Created {
    const ALL: [(Self, &'static str); 4] = [
        (Self::Ok, "ok"),
        (Self::Unreadable, "unreadable"),
        (Self::Refused, "refused"),
        (Self::Busy, "busy"),
    ];
}

tokio::task_local! {
    static MEASURED: bool;
}

pub async fn measured<F: Future>(on: bool, work: F) -> F::Output {
    MEASURED.scope(on, work).await
}

fn is_measured() -> bool {
    MEASURED.try_with(|on| *on).unwrap_or(false)
}

pub struct StageTimer {
    stats: Option<Arc<Stats>>,
    stage: Stage,
    started: Instant,
}

impl Drop for StageTimer {
    fn drop(&mut self) {
        if let Some(stats) = &self.stats {
            stats.stage_took(self.stage, self.started.elapsed());
        }
    }
}

#[derive(Default)]
pub struct Stats {
    responses: [[AtomicU64; Client::ALL.len()]; Kind::ALL.len()],
    response_seconds: [Histogram; Kind::ALL.len()],
    stages: [Histogram; Stage::ALL.len()],
    sources: [AtomicU64; IconSource::ALL.len()],
    candidates: [[AtomicU64; Attempt::ALL.len()]; IconSource::ALL.len()],
    fetch_errors: [[AtomicU64; Reason::ALL.len()]; Stage::ALL.len()],
    created: [AtomicU64; Created::ALL.len()],
    fetch_results: [[AtomicU64; 2]; RESULTS.len()],
    site_results: [AtomicU64; RESULTS.len()],
    pub visits: Visits,
    pub requests: AtomicU64,
    pub served_cache: AtomicU64,
    pub canonical_redirects: AtomicU64,
    pub rate_limited: AtomicU64,
    pub shed: AtomicU64,
    pub fetch_ok: AtomicU64,
    pub fetch_not_found: AtomicU64,
    pub fetch_failed: AtomicU64,
    pub fetch_too_new: AtomicU64,
    pub fetch_blocked: AtomicU64,
    pub decode_errors: AtomicU64,
    fallback: [AtomicU64; FallbackReason::ALL.len()],
}

pub fn inc(c: &AtomicU64) {
    c.fetch_add(1, Ordering::Relaxed);
}

fn get(c: &AtomicU64) -> u64 {
    c.load(Ordering::Relaxed)
}

impl Stats {
    pub fn new(visits: Visits) -> Self {
        Self {
            visits,
            ..Self::default()
        }
    }

    pub fn response(&self, kind: Kind, client: Client, took: Duration) {
        inc(&self.responses[kind as usize][client as usize]);
        self.response_seconds[kind as usize].record(&RESPONSE_BOUNDS, took);
    }

    pub fn created(&self, result: Created) {
        inc(&self.created[result as usize]);
    }

    pub fn stage(self: &Arc<Self>, stage: Stage) -> StageTimer {
        StageTimer {
            stats: is_measured().then(|| self.clone()),
            stage,
            started: Instant::now(),
        }
    }

    pub fn stage_took(&self, stage: Stage, took: Duration) {
        self.stages[stage as usize].record(&STAGE_BOUNDS, took);
    }

    pub fn fetch_error(&self, stage: Stage, reason: Reason) {
        if is_measured() {
            inc(&self.fetch_errors[stage as usize][reason as usize]);
        }
    }

    pub fn candidate(&self, source: IconSource, result: Attempt) {
        if is_measured() {
            inc(&self.candidates[source as usize][result as usize]);
        }
    }

    pub fn fetched(&self, status: Status, refresh: bool, source: Option<IconSource>) {
        let result = RESULTS.iter().position(|(s, _)| *s == status);
        if is_background() {
            if let Some(i) = result {
                inc(&self.site_results[i]);
            }
            return;
        }
        inc(match status {
            Status::Ok => &self.fetch_ok,
            Status::NotFound => &self.fetch_not_found,
            Status::FetchFailed => &self.fetch_failed,
            Status::TooNew => &self.fetch_too_new,
            Status::Blocked => &self.fetch_blocked,
        });
        if let Some(i) = result {
            inc(&self.fetch_results[i][usize::from(refresh)]);
        }
        if let Some(source) = source {
            inc(&self.sources[source as usize]);
        }
    }

    pub fn fallback(&self, r: FallbackReason) {
        if let Some(i) = FallbackReason::ALL.iter().position(|x| *x == r) {
            inc(&self.fallback[i]);
        }
    }

    pub fn render(
        &self,
        queue_len: usize,
        running: usize,
        blocked: usize,
        catalog: usize,
        sites: &crate::sites::Sites,
    ) -> String {
        let g = get;
        let mut s = String::new();
        let counters = [
            ("favicons_requests_total", g(&self.requests)),
            ("favicons_served_cache_total", g(&self.served_cache)),
            (
                "favicons_canonical_redirects_total",
                g(&self.canonical_redirects),
            ),
            ("favicons_rate_limited_total", g(&self.rate_limited)),
            ("favicons_shed_total", g(&self.shed)),
            ("favicons_fetch_ok_total", g(&self.fetch_ok)),
            ("favicons_fetch_not_found_total", g(&self.fetch_not_found)),
            ("favicons_fetch_failed_total", g(&self.fetch_failed)),
            ("favicons_fetch_too_new_total", g(&self.fetch_too_new)),
            ("favicons_fetch_blocked_total", g(&self.fetch_blocked)),
            ("favicons_decode_errors_total", g(&self.decode_errors)),
            ("favicons_sites_retries_total", sites.retries()),
        ];
        for (name, v) in counters {
            let _ = writeln!(s, "# TYPE {name} counter\n{name} {v}");
        }
        let _ = writeln!(s, "# TYPE favicons_fallback_total counter");
        for (i, r) in FallbackReason::ALL.iter().enumerate() {
            let _ = writeln!(
                s,
                "favicons_fallback_total{{reason=\"{}\"}} {}",
                r.as_str(),
                g(&self.fallback[i])
            );
        }
        let _ = writeln!(s, "# TYPE favicons_create_total counter");
        for (result, name) in Created::ALL {
            let _ = writeln!(
                s,
                "favicons_create_total{{result=\"{name}\"}} {}",
                g(&self.created[result as usize])
            );
        }
        for (name, v) in [
            ("favicons_queue_length", queue_len),
            ("favicons_fetch_running", running),
            ("favicons_blocklist_entries", blocked),
            ("favicons_catalog_entries", catalog),
        ] {
            let _ = writeln!(s, "# TYPE {name} gauge\n{name} {v}");
        }
        let _ = writeln!(s, "# TYPE favicons_sites gauge");
        for (state, name) in State::ALL {
            let _ = writeln!(
                s,
                "favicons_sites{{state=\"{name}\"}} {}",
                sites.count(state)
            );
        }
        let _ = writeln!(s, "# TYPE favicons_sites_fetched_total counter");
        for (count, (_, result)) in self.site_results.iter().zip(RESULTS) {
            let _ = writeln!(
                s,
                "favicons_sites_fetched_total{{result=\"{result}\"}} {}",
                g(count)
            );
        }
        self.render_labelled(&mut s);
        self.visits.render(&mut s);
        s
    }

    fn render_labelled(&self, s: &mut String) {
        let _ = writeln!(s, "# TYPE favicons_responses_total counter");
        for kind in Kind::ALL {
            for client in Client::ALL {
                let _ = writeln!(
                    s,
                    "favicons_responses_total{{kind=\"{}\",client=\"{}\"}} {}",
                    kind.as_str(),
                    client.as_str(),
                    get(&self.responses[kind as usize][client as usize])
                );
            }
        }
        let _ = writeln!(s, "# TYPE favicons_response_seconds histogram");
        for kind in Kind::ALL {
            let label = format!("kind=\"{}\"", kind.as_str());
            self.response_seconds[kind as usize].write(
                s,
                "favicons_response_seconds",
                &label,
                &RESPONSE_BOUNDS,
            );
        }
        let _ = writeln!(s, "# TYPE favicons_fetch_stage_seconds histogram");
        for stage in Stage::ALL {
            let label = format!("stage=\"{}\"", stage.as_str());
            self.stages[stage as usize].write(
                s,
                "favicons_fetch_stage_seconds",
                &label,
                &STAGE_BOUNDS,
            );
        }
        let _ = writeln!(s, "# TYPE favicons_icon_source_total counter");
        for source in IconSource::ALL {
            let _ = writeln!(
                s,
                "favicons_icon_source_total{{source=\"{}\"}} {}",
                source.as_str(),
                get(&self.sources[source as usize])
            );
        }
        let _ = writeln!(s, "# TYPE favicons_candidates_total counter");
        for source in IconSource::ALL {
            for result in Attempt::ALL {
                let _ = writeln!(
                    s,
                    "favicons_candidates_total{{source=\"{}\",result=\"{}\"}} {}",
                    source.as_str(),
                    result.as_str(),
                    get(&self.candidates[source as usize][result as usize])
                );
            }
        }
        let _ = writeln!(s, "# TYPE favicons_fetch_errors_total counter");
        for stage in Stage::ALL {
            for reason in Reason::ALL {
                let n = get(&self.fetch_errors[stage as usize][reason as usize]);
                if n > 0 || expected(stage, reason) {
                    let _ = writeln!(
                        s,
                        "favicons_fetch_errors_total{{stage=\"{}\",reason=\"{}\"}} {n}",
                        stage.as_str(),
                        reason.as_str()
                    );
                }
            }
        }
        let _ = writeln!(s, "# TYPE favicons_fetch_results_total counter");
        for (counts, (_, result)) in self.fetch_results.iter().zip(RESULTS) {
            for (count, refresh) in counts.iter().zip(["false", "true"]) {
                let _ = writeln!(
                    s,
                    "favicons_fetch_results_total{{result=\"{result}\",refresh=\"{refresh}\"}} {}",
                    get(count)
                );
            }
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::collections::{HashMap, HashSet};

    pub fn sample(text: &str, series: &str) -> Option<f64> {
        text.lines()
            .find_map(|l| l.strip_prefix(series)?.strip_prefix(' ')?.parse().ok())
    }

    pub fn assert_well_formed(text: &str) {
        let mut types = HashMap::new();
        let mut current = "";
        let mut seen = HashSet::new();
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix("# TYPE ") {
                let (name, kind) = rest.split_once(' ').unwrap();
                assert!(["counter", "gauge", "histogram"].contains(&kind), "{line}");
                assert!(types.insert(name, kind).is_none(), "{name} declared twice");
                current = name;
                continue;
            }
            let (series, value) = line.rsplit_once(' ').unwrap();
            assert!(value.parse::<f64>().is_ok(), "{line}");
            assert!(seen.insert(series), "{series} appears twice");
            let (name, labels) = match series.split_once('{') {
                Some((name, rest)) => (name, rest.strip_suffix('}').unwrap()),
                None => (series, ""),
            };
            if types[current] == "histogram" {
                let suffix = name.strip_prefix(current).unwrap();
                assert!(["_bucket", "_sum", "_count"].contains(&suffix), "{line}");
            } else {
                assert_eq!(name, current, "{line}");
            }
            for label in labels.split(',').filter(|l| !l.is_empty()) {
                let (key, value) = label.split_once('=').unwrap();
                assert!(
                    key.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'),
                    "{line}"
                );
                let value = value.strip_prefix('"').unwrap().strip_suffix('"').unwrap();
                assert!(!value.contains(['"', '\\', '\n']), "{line}");
            }
        }
        assert!(text.ends_with('\n'));
    }

    #[test]
    fn renders_valid_exposition_text() {
        let stats = Stats::default();
        assert_well_formed(&stats.render(1, 2, 3, 4, &Default::default()));
        for name in [
            "favicons_requests_total",
            "favicons_fetch_ok_total",
            "favicons_queue_length",
        ] {
            assert!(
                sample(&stats.render(1, 2, 3, 4, &Default::default()), name).is_some(),
                "{name}"
            );
        }
    }

    #[test]
    fn histograms_are_cumulative_and_put_a_bound_in_its_own_bucket() {
        let stats = Stats::default();
        for ms in [5, 6, 40_000] {
            stats.stage_took(Stage::Html, Duration::from_millis(ms));
        }
        stats.response(Kind::Icon, Client::Unknown, Duration::from_micros(250));
        let text = stats.render(0, 0, 0, 0, &Default::default());
        let bucket = |le| {
            let series =
                format!("favicons_fetch_stage_seconds_bucket{{stage=\"html\",le=\"{le}\"}}");
            sample(&text, &series).unwrap()
        };
        assert_eq!(
            ["0.005", "0.01", "1", "30", "+Inf"].map(bucket),
            [1.0, 2.0, 2.0, 2.0, 3.0]
        );
        let series = |name: &str| sample(&text, name).unwrap();
        assert_eq!(
            series("favicons_fetch_stage_seconds_sum{stage=\"html\"}"),
            40.011
        );
        assert_eq!(
            series("favicons_fetch_stage_seconds_count{stage=\"html\"}"),
            3.0
        );
        assert_eq!(
            series("favicons_response_seconds_bucket{kind=\"icon\",le=\"0.0001\"}"),
            0.0
        );
        assert_eq!(
            series("favicons_response_seconds_bucket{kind=\"icon\",le=\"0.00025\"}"),
            1.0
        );
        assert_well_formed(&text);
    }

    #[test]
    fn the_client_comes_only_from_sec_fetch_site() {
        for (value, client) in [
            (Some("same-origin"), Client::FirstParty),
            (Some("same-site"), Client::FirstParty),
            (Some("cross-site"), Client::ThirdParty),
            (Some("none"), Client::Unknown),
            (Some("Cross-Site\", evil=\"1"), Client::Unknown),
            (None, Client::Unknown),
        ] {
            let mut h = HeaderMap::new();
            h.insert("referer", "https://favicons.page/".parse().unwrap());
            h.insert("origin", "https://favicons.page".parse().unwrap());
            if let Some(value) = value {
                h.insert("sec-fetch-site", value.parse().unwrap());
            }
            assert_eq!(Client::of(&h), client, "{value:?}");
        }
    }

    #[test]
    fn fetch_errors_have_a_reason() {
        for (error, reason) in [
            (FetchError::Forbidden, Reason::Forbidden),
            (FetchError::Status(404), Reason::Status4xx),
            (FetchError::Status(503), Reason::Status5xx),
            (FetchError::Status(304), Reason::Other),
            (FetchError::TooManyRedirects, Reason::Redirects),
            (FetchError::TooLarge(1), Reason::TooLarge),
        ] {
            assert_eq!(Reason::of(&error), reason, "{error}");
        }
    }

    #[tokio::test]
    async fn only_measured_work_is_counted_and_a_cancelled_stage_still_is() {
        let stats = Arc::new(Stats::default());
        let count = |stats: &Stats| {
            let text = stats.render(0, 0, 0, 0, &Default::default());
            sample(
                &text,
                "favicons_fetch_stage_seconds_count{stage=\"render\"}",
            )
            .unwrap()
        };
        drop(stats.stage(Stage::Render));
        measured(false, async { drop(stats.stage(Stage::Render)) }).await;
        stats.candidate(IconSource::Bimi, Attempt::Ok);
        stats.fetch_error(Stage::Html, Reason::Dns);
        assert_eq!(count(&stats), 0.0);
        assert!(
            !stats
                .render(0, 0, 0, 0, &Default::default())
                .contains("source=\"bimi\",result=\"ok\"} 1")
        );
        assert!(
            !stats
                .render(0, 0, 0, 0, &Default::default())
                .contains("reason=\"dns\"} 1")
        );
        let stuck = measured(true, async {
            let _timer = stats.stage(Stage::Render);
            std::future::pending::<()>().await;
        });
        assert!(
            tokio::time::timeout(Duration::from_millis(1), stuck)
                .await
                .is_err()
        );
        assert_eq!(count(&stats), 1.0);
    }
}
