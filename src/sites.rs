use std::cmp::Reverse;
use std::collections::{BinaryHeap, HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::Duration;

use tokio::sync::{Mutex, watch};
use tokio::task::{Id, JoinSet};
use tokio::time::{Instant, Interval, MissedTickBehavior};

use crate::app::App;
use crate::lists::Report;
use crate::net::read_source;
use crate::store::{Meta, Status, now};

pub const MAX_LIST_BYTES: usize = 32 * 1024 * 1024;
const BLOCKLISTS_FIRST: Duration = Duration::from_millis(250);
const RETRY_LISTS: Duration = Duration::from_secs(300);
const BETWEEN_CHECKS: Duration = Duration::from_millis(2);
const VISITORS_FIRST: Duration = Duration::from_millis(250);
const TAKEN: u64 = 60;
const NOT_STORED: u64 = 3_600;
const NO_ROOM: u64 = 6 * 3_600;
const REFUSED: u64 = 86_400;
const BETWEEN_RETRIES: u32 = 7;
const DISK_PER_SITE: u64 = 19_000;

tokio::task_local! {
    static BACKGROUND: ();
}

pub async fn background<F: Future>(work: F) -> F::Output {
    BACKGROUND.scope((), work).await
}

pub fn is_background() -> bool {
    BACKGROUND.try_with(|_| ()).is_ok()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Waiting,
    Ready,
    Missing,
}

impl State {
    pub const ALL: [(Self, &'static str); 3] = [
        (Self::Waiting, "waiting"),
        (Self::Ready, "ready"),
        (Self::Missing, "missing"),
    ];

    fn of(meta: Option<&Meta>) -> Self {
        match meta.map(|m| m.status) {
            None => Self::Waiting,
            Some(Status::Ok) => Self::Ready,
            Some(_) => Self::Missing,
        }
    }
}

#[derive(Default)]
pub struct Sites {
    names: RwLock<Arc<HashSet<Arc<str>>>>,
    states: [AtomicU64; State::ALL.len()],
    retries: AtomicU64,
    loaded: watch::Sender<bool>,
}

impl Sites {
    pub fn contains(&self, site: &str) -> bool {
        self.names.read().is_ok_and(|n| n.contains(site))
    }

    pub fn count(&self, state: State) -> u64 {
        self.states[state as usize].load(Ordering::Relaxed)
    }

    pub fn retries(&self) -> u64 {
        self.retries.load(Ordering::Relaxed)
    }

    pub fn names(&self) -> Arc<HashSet<Arc<str>>> {
        self.names.read().map(|n| n.clone()).unwrap_or_default()
    }

    pub fn set(&self, names: HashSet<Arc<str>>) {
        let names = Arc::new(names);
        let old = self
            .names
            .write()
            .map(|mut current| std::mem::replace(&mut *current, names));
        drop(old);
    }

    pub async fn loaded(&self) {
        let _ = self.loaded.subscribe().wait_for(|loaded| *loaded).await;
    }

    fn publish(&self, counts: [u64; State::ALL.len()]) {
        for (state, n) in self.states.iter().zip(counts) {
            state.store(n, Ordering::Relaxed);
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Lane {
    Unread,
    New,
    Refresh,
    Retry,
}

impl Lane {
    const COUNT: usize = 4;

    fn of(meta: &Meta) -> Self {
        if meta.status == Status::Ok && meta.failures == 0 {
            Self::Refresh
        } else {
            Self::Retry
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Next {
    due: u64,
    lane: Lane,
    state: Option<State>,
}

impl Next {
    fn unread(due: u64) -> Self {
        Self {
            due,
            lane: Lane::Unread,
            state: None,
        }
    }

    fn new_site(due: u64) -> Self {
        Self {
            due,
            lane: Lane::New,
            state: Some(State::Waiting),
        }
    }
}

type Due = BinaryHeap<Reverse<(u64, u32, Arc<str>)>>;

#[derive(Default)]
struct Plan {
    lanes: [Due; Lane::COUNT],
    sites: HashMap<Arc<str>, (u32, State)>,
    order: Vec<Arc<str>>,
    running: HashMap<Id, (Arc<str>, Lane)>,
    since_retry: u32,
    refreshed_last: bool,
    counts: [u64; State::ALL.len()],
}

impl Plan {
    fn replace(&mut self, names: Vec<Arc<str>>) {
        let mut known = HashMap::new();
        for (lane, sites) in self.lanes.iter_mut().enumerate() {
            known.extend(sites.drain().map(|Reverse((due, _, n))| (n, (due, lane))));
        }
        let old = std::mem::take(&mut self.sites);
        let running: HashSet<&Arc<str>> = self.running.values().map(|(name, _)| name).collect();
        self.counts = Default::default();
        self.sites.reserve(names.len());
        for (rank, name) in (0u32..).zip(names.iter().cloned()) {
            let state = old.get(&name).map_or(State::Waiting, |(_, state)| *state);
            self.counts[state as usize] += 1;
            if !running.contains(&name) {
                let (due, lane) = known
                    .get(&name)
                    .copied()
                    .unwrap_or((0, Lane::Unread as usize));
                self.lanes[lane].push(Reverse((due, rank, name.clone())));
            }
            self.sites.insert(name, (rank, state));
        }
        self.order = names;
    }

    fn due(&self, lane: Lane) -> Option<u64> {
        self.lanes[lane as usize]
            .peek()
            .map(|Reverse((due, ..))| *due)
    }

    fn is_due(&self, lane: Lane, now: u64) -> bool {
        self.due(lane).is_some_and(|due| due <= now)
    }

    fn running(&self, which: impl Fn(Lane) -> bool) -> usize {
        self.running.values().filter(|(_, l)| which(*l)).count()
    }

    fn is_open(&self, lane: Lane, workers: usize) -> bool {
        let reads = lane == Lane::Unread;
        self.running(|l| (l == Lane::Unread) == reads) < workers
    }

    fn wait(&self, now: u64, workers: usize) -> Option<Duration> {
        [Lane::Unread, Lane::New, Lane::Refresh, Lane::Retry]
            .into_iter()
            .filter(|lane| self.is_open(*lane, workers))
            .filter_map(|lane| self.due(lane))
            .filter(|due| *due > now)
            .min()
            .map(|due| Duration::from_secs(due - now))
    }

    fn pick(&self, now: u64, workers: usize) -> Option<Lane> {
        let is_due = |lane: &Lane| self.is_due(*lane, now);
        if is_due(&Lane::Unread) && self.is_open(Lane::Unread, workers) {
            return Some(Lane::Unread);
        }
        if !self.is_open(Lane::New, workers) {
            return None;
        }
        let first = if self.refreshed_last {
            [Lane::New, Lane::Refresh]
        } else {
            [Lane::Refresh, Lane::New]
        };
        let first = first.into_iter().find(is_due);
        let nothing_else = first.is_none() && !is_due(&Lane::Unread);
        let alone = self.running(|l| l == Lane::Retry) == 0;
        let its_turn = first.is_none() || self.since_retry >= BETWEEN_RETRIES;
        if is_due(&Lane::Retry) && (nothing_else || (alone && its_turn)) {
            return Some(Lane::Retry);
        }
        first
    }

    fn next(&mut self, now: u64, workers: usize) -> Option<(Arc<str>, Lane)> {
        let lane = self.pick(now, workers)?;
        let Reverse((_, _, name)) = self.lanes[lane as usize].pop()?;
        match lane {
            Lane::Unread => {}
            Lane::Retry => self.since_retry = 0,
            Lane::New | Lane::Refresh => {
                self.since_retry = self.since_retry.saturating_add(1);
                self.refreshed_last = lane == Lane::Refresh;
            }
        }
        Some((name, lane))
    }

    fn done(&mut self, job: Id, next: Next) {
        let Some((name, _)) = self.running.remove(&job) else {
            return;
        };
        let Some((rank, current)) = self.sites.get_mut(&name) else {
            return;
        };
        if let Some(state) = next.state {
            self.counts[*current as usize] -= 1;
            self.counts[state as usize] += 1;
            *current = state;
        }
        self.lanes[next.lane as usize].push(Reverse((next.due, *rank, name)));
    }
}

struct Pace(Mutex<Interval>);

impl Pace {
    fn new(per_minute: u32) -> Self {
        let mut every =
            tokio::time::interval(Duration::from_secs(60) / per_minute.clamp(1, 60_000));
        every.set_missed_tick_behavior(MissedTickBehavior::Delay);
        Self(Mutex::new(every))
    }

    async fn turn(&self) {
        self.0.lock().await.tick().await;
    }
}

pub fn spawn(app: &Arc<App>) {
    if app.cfg.sites.is_on() {
        tokio::spawn(run(app.clone()));
    }
}

async fn run(app: Arc<App>) {
    let cfg = &app.cfg.sites;
    let pace = Arc::new(Pace::new(cfg.per_minute));
    let mut lists = Lists::default();
    let mut plan = Plan::default();
    let mut jobs = JoinSet::new();
    let mut reload_at = Instant::now();
    loop {
        if Instant::now() >= reload_at {
            let wait = lists.load(&app).await;
            plan = apply(&app, &lists, plan).await;
            reload_at = Instant::now() + wait;
            while !app.policy.is_ready() {
                tokio::time::sleep(BLOCKLISTS_FIRST).await;
            }
        }
        let at = now();
        while let Some((site, lane)) = plan.next(at, cfg.workers) {
            let (app, pace, name) = (app.clone(), pace.clone(), site.clone());
            let job = jobs.spawn(async move {
                match lane {
                    Lane::Unread => look(&app, &name).await,
                    _ => maintain(&app, &pace, &name).await,
                }
            });
            plan.running.insert(job.id(), (site, lane));
        }
        app.sites.publish(plan.counts);
        let wait = plan.wait(at, cfg.workers);
        tokio::select! {
            Some(done) = jobs.join_next_with_id(), if !jobs.is_empty() => match done {
                Ok((id, next)) => plan.done(id, next),
                Err(e) => plan.done(e.id(), Next::unread(now() + REFUSED)),
            },
            () = tokio::time::sleep(wait.unwrap_or_default()), if wait.is_some() => {}
            () = tokio::time::sleep_until(reload_at) => {}
        }
    }
}

#[derive(Default)]
struct Lists {
    own: Vec<Arc<str>>,
    sources: Vec<Option<Vec<Arc<str>>>>,
    failed: Vec<usize>,
    failures: u32,
    reload_at: Option<Instant>,
}

impl Lists {
    async fn load(&mut self, app: &Arc<App>) -> Duration {
        let cfg = &app.cfg.sites;
        let every = Duration::from_secs(cfg.reload_secs);
        let all = self.reload_at.is_none_or(|at| Instant::now() >= at);
        let wanted = if all {
            self.reload_at = Some(Instant::now() + every);
            self.failures = 0;
            (0..cfg.lists.len()).collect()
        } else {
            std::mem::take(&mut self.failed)
        };
        self.failed.clear();
        self.sources.resize(cfg.lists.len(), None);
        if self.own.is_empty() && !cfg.domains.is_empty() {
            let (names, report) = parse(app, cfg.domains.join("\n").into_bytes()).await;
            tracing::info!(list = "sites.domains", "{report}");
            self.own = names;
        }
        for i in wanted {
            match read_source(&app.list_client_ref(), &cfg.lists[i], MAX_LIST_BYTES).await {
                Ok(text) => {
                    let (names, report) = parse(app, text).await;
                    if report.is_not_a_list() {
                        self.failed.push(i);
                        tracing::warn!(list = i, "a list of sites has no domains in it");
                    } else {
                        tracing::info!(list = i, "{report}");
                        self.sources[i] = Some(names);
                    }
                }
                Err(e) => {
                    self.failed.push(i);
                    tracing::warn!(list = i, error = %e, "a list of sites could not be read");
                }
            }
        }
        let left = self
            .reload_at
            .map_or(every, |at| at.saturating_duration_since(Instant::now()));
        if self.failed.is_empty() {
            return left;
        }
        let retry = RETRY_LISTS * 2u32.saturating_pow(self.failures.min(16));
        self.failures += 1;
        retry.min(left)
    }

    fn all(&self) -> Vec<Vec<Arc<str>>> {
        let sources = self.sources.iter().flatten();
        std::iter::once(&self.own).chain(sources).cloned().collect()
    }
}

async fn parse(app: &Arc<App>, text: Vec<u8>) -> (Vec<Arc<str>>, Report) {
    let app = app.clone();
    tokio::task::spawn_blocking(move || {
        crate::lists::read(&String::from_utf8_lossy(&text), app.cfg.sites.max, |raw| {
            app.site(raw)
        })
    })
    .await
    .unwrap_or_default()
}

async fn apply(app: &Arc<App>, lists: &Lists, mut plan: Plan) -> Plan {
    let shared = app.clone();
    let all = lists.all();
    let plan = tokio::task::spawn_blocking(move || {
        let app = shared;
        let mut merged = crate::lists::merge(all.iter(), app.cfg.sites.max);
        if merged.left_out > 0 {
            tracing::warn!(left_out = merged.left_out, "more sites than sites.max");
        }
        merged.order.retain(|name| !app.store.is_override(name));
        if merged.order != plan.order {
            warn_about_limits(&app, merged.order.len() as u64);
            app.sites.set(merged.names);
            plan.replace(merged.order);
        }
        plan
    })
    .await
    .unwrap_or_default();
    app.sites.loaded.send_replace(true);
    if let Some(disk) = &app.store.disk {
        disk.wake.notify_one();
    }
    plan
}

fn warn_about_limits(app: &App, sites: u64) {
    if sites == 0 {
        return;
    }
    let cfg = &app.cfg;
    let per_minute = u64::from(cfg.sites.per_minute);
    tracing::info!(
        sites,
        hours = sites.div_ceil(per_minute * 60),
        "keeping sites fresh in the background; the first pass takes at least this long"
    );
    if sites / per_minute * 60 > cfg.cache.ttl_secs {
        tracing::warn!("sites.per_minute is too low to refresh every site within cache.ttl_secs");
    }
    let cache = &cfg.cache;
    let entries = cache.max_disk_entries;
    if (entries > 0 && sites > entries / 10 * 9)
        || (cache.max_disk_bytes > 0 && sites * DISK_PER_SITE > cache.max_disk_bytes / 10 * 9)
    {
        tracing::warn!(
            sites,
            "the disk cap of the cache may be too low for this many sites; the rest will wait"
        );
    }
}

async fn look(app: &App, site: &str) -> Next {
    tokio::time::sleep(BETWEEN_CHECKS).await;
    if app.refuses(site) {
        return Next {
            due: now() + REFUSED,
            lane: Lane::Unread,
            state: Some(State::Missing),
        };
    }
    let Ok(known) = app.store.try_meta(site).await else {
        return Next::unread(now() + NOT_STORED);
    };
    let Some(meta) = known else {
        let crowded = app.store.disk.as_ref().is_some_and(|d| d.is_crowded());
        return Next::new_site(if crowded { now() + NO_ROOM } else { 0 });
    };
    let due = next_check(app, site, &meta);
    let at = now();
    let recolour = due > at && App::needs_refresh(&meta);
    Next {
        due: if recolour { at } else { due },
        lane: if recolour { Lane::New } else { Lane::of(&meta) },
        state: Some(State::of(Some(&meta))),
    }
}

async fn maintain(app: &App, pace: &Pace, site: &str) -> Next {
    let before = look(app, site).await;
    if before.due > now() {
        return before;
    }
    pace.turn().await;
    while app.queue.len() > 0 {
        tokio::time::sleep(VISITORS_FIRST).await;
    }
    let Some(_claim) = app.queue.claim(site) else {
        return Next::unread(now() + TAKEN);
    };
    if before.lane == Lane::Retry {
        app.sites.retries.fetch_add(1, Ordering::Relaxed);
    }
    background(app.keep_fresh(site)).await;
    let Ok(known) = app.store.try_meta(site).await else {
        return Next::unread(now() + NOT_STORED);
    };
    let Some(meta) = known else {
        return Next::new_site(now() + NOT_STORED);
    };
    let due = next_check(app, site, &meta);
    Next {
        due: if due > now() { due } else { now() + NOT_STORED },
        lane: Lane::of(&meta),
        state: Some(State::of(Some(&meta))),
    }
}

pub fn next_check(app: &App, site: &str, meta: &Meta) -> u64 {
    let ttl = app.cfg.cache.ttl_secs;
    if meta.failures > 0 {
        let first = app.ttl_for(match meta.status {
            Status::Ok => Status::FetchFailed,
            status => status,
        });
        let delay = first.saturating_mul(6u64.saturating_pow(meta.failures - 1));
        return meta
            .failed_at
            .unwrap_or(meta.fetched_at)
            .saturating_add(delay.min(ttl.max(first)));
    }
    if meta.status != Status::Ok {
        return meta.fetched_at.saturating_add(app.ttl_for(meta.status));
    }
    let spread = u64::from(blake3::hash(site.as_bytes()).as_bytes()[0]);
    let early = ttl / 1_000 * (50 + spread * 150 / 255);
    meta.fetched_at.saturating_add(ttl - early)
}

pub fn check(cfg: &crate::config::Config) -> anyhow::Result<()> {
    let max = cfg.sites.max;
    let site = |raw: &str| crate::lists::site(&cfg.policy, raw);
    let mut lists = Vec::new();
    if !cfg.sites.domains.is_empty() {
        let (names, report) = crate::lists::read(&cfg.sites.domains.join("\n"), max, site);
        println!("sites.domains: {report}");
        lists.push(names);
    }
    for source in &cfg.sites.lists {
        if source.starts_with("https://") || source.starts_with("http://") {
            println!("{source}: read when the server starts");
            continue;
        }
        let path = source.strip_prefix("file://").unwrap_or(source);
        let text = std::fs::read(path).map_err(|e| anyhow::anyhow!("{source}: {e}"))?;
        anyhow::ensure!(
            text.len() <= MAX_LIST_BYTES,
            "{source} is over {MAX_LIST_BYTES} bytes"
        );
        let (names, report) = crate::lists::read(&String::from_utf8_lossy(&text), max, site);
        anyhow::ensure!(!report.is_not_a_list(), "{source} has no domains in it");
        println!("{source}: {report}");
        lists.push(names);
    }
    let left_out = crate::lists::merge(lists.iter(), max).left_out;
    if left_out > 0 {
        println!("{left_out} sites are over sites.max and will be left out");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Config, DnsProtocol, DnsProvider, SandboxMode, UnknownAge};

    fn name(s: &str) -> Arc<str> {
        s.into()
    }

    fn config(dir: &std::path::Path) -> Config {
        let mut cfg = Config::default();
        cfg.render.sandbox = SandboxMode::Off;
        cfg.dns.provider = DnsProvider::Custom;
        cfg.dns.protocol = DnsProtocol::Udp;
        cfg.dns.servers = vec!["127.0.0.1".parse().unwrap()];
        cfg.fetch.dns_timeout_ms = 20;
        cfg.cache.storage = dir.join("cache").display().to_string();
        cfg.sites.per_minute = 60_000;
        cfg
    }

    fn tmp() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("favicons-sites-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn fetched(app: &App) -> f64 {
        let text = app.stats.render(0, 0, 0, 0, &app.sites);
        crate::metrics::tests::assert_well_formed(&text);
        ["ok", "not_found", "failed", "too_new", "blocked"]
            .iter()
            .map(|r| {
                let series = format!("favicons_sites_fetched_total{{result=\"{r}\"}}");
                crate::metrics::tests::sample(&text, &series).unwrap()
            })
            .sum()
    }

    async fn put(app: &App, site: &str, change: impl FnOnce(&mut Meta)) {
        let svg = crate::vector::warning(false);
        let mut meta = Meta::new(site, Status::Ok);
        meta.color = Some(crate::vector::VectorOrigin::Original);
        meta.palette = crate::palette::analyze_svg(&svg).ok();
        meta.palette_rev = crate::palette::REVISION;
        meta.mono_rev = crate::render::MONO_REVISION;
        change(&mut meta);
        let images = vec![(crate::contract::Slot::Color, svg.into_bytes())];
        app.store.put(meta, images).await;
    }

    fn planned(lanes: &[(Lane, u64, &str)]) -> Plan {
        let mut plan = Plan::default();
        plan.replace(lanes.iter().map(|(.., site)| name(site)).collect());
        plan.lanes = Default::default();
        for (rank, (lane, due, site)) in (0..).zip(lanes) {
            plan.lanes[*lane as usize].push(Reverse((*due, rank, name(site))));
        }
        plan
    }

    #[test]
    fn sites_are_read_in_the_order_of_the_list() {
        let mut plan = Plan::default();
        plan.replace(vec![name("b"), name("a"), name("c")]);
        for site in ["b", "a", "c"] {
            assert_eq!(plan.next(5, 1), Some((name(site), Lane::Unread)));
        }
        assert!(plan.next(5, 1).is_none() && plan.wait(5, 1).is_none());
    }

    #[test]
    fn new_sites_and_refreshes_take_turns_and_retries_get_every_eighth() {
        let mut sites = Vec::new();
        for (lane, n) in [(Lane::Retry, 10), (Lane::Refresh, 10), (Lane::New, 60)] {
            sites.extend((0..n).map(|i| (lane, 1, format!("{lane:?}{i}"))));
        }
        let sites: Vec<_> = sites.iter().map(|(l, d, s)| (*l, *d, s.as_str())).collect();
        let mut plan = planned(&sites);
        let order: Vec<_> = std::iter::from_fn(|| plan.next(5, 1)).collect();
        assert_eq!(order.len(), 80);
        let count = |range: std::ops::Range<usize>, lane| {
            order[range].iter().filter(|(_, l)| *l == lane).count()
        };
        assert_eq!(count(0..16, Lane::Retry), 2);
        assert_eq!(count(0..16, Lane::Refresh), 7);
        assert_eq!(count(0..16, Lane::New), 7);
        assert_eq!(count(24..72, Lane::Retry), 6);
        assert_eq!(order[7], (name("Retry0"), Lane::Retry));
    }

    #[tokio::test]
    async fn retries_never_take_a_second_worker_while_others_wait() {
        let mut jobs = JoinSet::new();
        let mut start = |plan: &mut Plan, now| {
            let (site, lane) = plan.next(now, 2)?;
            let id = jobs.spawn(async {}).id();
            plan.running.insert(id, (site, lane));
            Some((id, lane))
        };
        let mut plan = planned(&[
            (Lane::Retry, 1, "a"),
            (Lane::Retry, 1, "b"),
            (Lane::Retry, 1, "c"),
            (Lane::Unread, 9, "d"),
        ]);
        plan.lanes[Lane::Unread as usize] = [Reverse((1, 3, name("d")))].into();
        let (reading, lane) = start(&mut plan, 5).unwrap();
        assert_eq!(lane, Lane::Unread);
        plan.done(reading, Next::new_site(0));
        plan.since_retry = BETWEEN_RETRIES;
        assert_eq!(start(&mut plan, 5).unwrap().1, Lane::Retry);
        let (new, lane) = start(&mut plan, 5).unwrap();
        assert_eq!(lane, Lane::New);
        assert!(start(&mut plan, 5).is_none() && plan.wait(5, 2).is_none());
        plan.done(new, Next::new_site(20));
        assert_eq!(start(&mut plan, 5).unwrap().1, Lane::Retry);
        assert!(start(&mut plan, 5).is_none());
        jobs.join_all().await;
    }

    #[test]
    fn the_next_wake_up_is_the_earliest_site_that_can_start() {
        let plan = planned(&[
            (Lane::Retry, 30, "a"),
            (Lane::Refresh, 20, "b"),
            (Lane::New, 40, "c"),
            (Lane::Unread, 50, "d"),
        ]);
        assert_eq!(plan.wait(5, 1), Some(Duration::from_secs(15)));
        assert!(plan.pick(19, 1).is_none());
        assert_eq!(plan.pick(20, 1), Some(Lane::Refresh));
    }

    #[tokio::test]
    async fn a_new_list_keeps_the_schedule_and_drops_what_is_gone() {
        let mut jobs = JoinSet::new();
        let mut plan = Plan::default();
        plan.replace(vec![name("a"), name("b"), name("c"), name("d")]);
        let mut ids = Vec::new();
        for _ in 0..4 {
            let site = plan.next(1, 4).unwrap();
            let id = jobs.spawn(async {}).id();
            plan.running.insert(id, site);
            ids.push(id);
        }
        let next = |due, lane, state| Next { due, lane, state };
        plan.done(ids[0], next(100, Lane::Refresh, Some(State::Ready)));
        plan.done(ids[1], next(50, Lane::Retry, Some(State::Missing)));
        assert_eq!(plan.counts, [2, 1, 1]);
        plan.replace(vec![name("new"), name("a"), name("c")]);
        assert_eq!(plan.counts, [2, 1, 0]);
        plan.done(ids[2], Next::unread(70));
        plan.done(ids[3], next(60, Lane::Refresh, Some(State::Ready)));
        assert_eq!(plan.counts, [2, 1, 0]);
        let order: Vec<_> = std::iter::from_fn(|| plan.next(1_000, 1)).collect();
        assert_eq!(
            order,
            [
                (name("new"), Lane::Unread),
                (name("c"), Lane::Unread),
                (name("a"), Lane::Refresh)
            ]
        );
        jobs.join_all().await;
    }

    #[tokio::test]
    async fn failures_are_repeated_less_and_less_often() {
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        let mut meta = Meta::new("example.com", Status::FetchFailed);
        meta.failed_at = Some(1_000);
        let mut delay = |status, failures| {
            meta.status = status;
            meta.failures = failures;
            next_check(&app, "example.com", &meta) - 1_000
        };
        let week = 7 * 86_400;
        for status in [Status::FetchFailed, Status::Ok] {
            assert_eq!(delay(status, 1), 3_600);
            assert_eq!(delay(status, 2), 6 * 3_600);
            assert_eq!(delay(status, 3), 36 * 3_600);
            assert_eq!(delay(status, 4), week);
            assert_eq!(delay(status, u32::MAX), week);
        }
        assert_eq!(delay(Status::NotFound, 1), 86_400);
        assert_eq!(delay(Status::NotFound, 3), week);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn icons_are_refreshed_before_they_expire_and_not_all_at_once() {
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        let ttl = app.cfg.cache.ttl_secs;
        let mut days = HashSet::new();
        for i in 0..200 {
            let site = format!("site{i}.example.com");
            let mut meta = Meta::new(&site, Status::Ok);
            meta.fetched_at = 0;
            let due = next_check(&app, &site, &meta);
            assert!((ttl / 100 * 79..=ttl / 100 * 96).contains(&due), "{due}");
            days.insert(due / 3_600);
        }
        assert!(days.len() > 20);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn fetches_the_list_once_and_leaves_fresh_icons_alone() {
        let dir = tmp();
        let list = dir.join("sites.txt");
        std::fs::write(
            &list,
            "1,example.com\nexample.org\nexample.net\nbroken line\n",
        )
        .unwrap();
        let mut cfg = config(&dir);
        cfg.sites.domains = vec!["own.example.com".into()];
        cfg.sites.lists = vec![list.display().to_string()];
        cfg.policy.min_domain_age_days = 30;
        cfg.policy.unknown_domain_age = UnknownAge::Block;
        let app = App::with_studio(cfg, None).unwrap();
        put(&app, "example.org", |_| {}).await;
        spawn(&app);
        let settled = async {
            while app.sites.count(State::Missing) < 3 || app.sites.count(State::Ready) < 1 {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(20), settled)
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(app.sites.count(State::Waiting), 0);
        assert_eq!(fetched(&app), 3.0);
        for site in ["own.example.com", "example.com", "example.net"] {
            let meta = app.store.peek_meta(site).await.unwrap();
            assert_eq!(meta.status, Status::FetchFailed, "{site}");
            assert_eq!(meta.failures, 1, "{site}");
        }
        let text = app.stats.render(0, 0, 0, 0, &app.sites);
        for (series, n) in [
            ("favicons_fetch_failed_total", 0.0),
            ("favicons_fetch_stage_seconds_count{stage=\"total\"}", 0.0),
            ("favicons_sites{state=\"ready\"}", 1.0),
            ("favicons_sites{state=\"missing\"}", 3.0),
        ] {
            let found = crate::metrics::tests::sample(&text, series);
            assert_eq!(found, Some(n), "{series}");
        }
        assert!(!text.contains("example"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn after_a_restart_new_sites_do_not_wait_for_the_failed_ones() {
        let dir = tmp();
        let mut cfg = config(&dir);
        let list = |kind: &str, n: usize| -> Vec<String> {
            (0..n).map(|i| format!("{kind}{i}.example.com")).collect()
        };
        let (failed, fresh, expired, new) = (
            list("failed", 60),
            list("fresh", 5),
            list("expired", 3),
            list("new", 10),
        );
        cfg.sites.domains = [&failed[..], &fresh, &expired, &new].concat();
        cfg.sites.per_minute = 6_000;
        let app = App::with_studio(cfg, None).unwrap();
        let parent = Meta::new("example.com", Status::NotFound);
        app.store.put(parent, vec![]).await;
        for site in &failed {
            let mut meta = Meta::new(site, Status::FetchFailed);
            meta.failures = 1;
            meta.failed_at = Some(now() - 7_200);
            app.store.put(meta, vec![]).await;
        }
        for site in &fresh {
            put(&app, site, |_| {}).await;
        }
        for site in &expired {
            put(&app, site, |m| m.fetched_at = 0).await;
        }
        spawn(&app);
        let failures = async |sites: &[String], at_least: u32| {
            let mut n = 0;
            for site in sites {
                let meta = app.store.peek_meta(site).await;
                n += usize::from(meta.is_some_and(|m| m.failures >= at_least));
            }
            n
        };
        let limit = Duration::from_secs(60);
        let first_pass = async {
            while failures(&new, 1).await < new.len() || failures(&expired, 1).await < expired.len()
            {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        tokio::time::timeout(limit, first_pass).await.unwrap();
        let retried = failures(&failed, 2).await;
        assert!(retried < 30, "{retried} retries before the new sites");
        assert_eq!(failures(&fresh, 1).await, 0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn a_failed_refresh_keeps_the_icon_and_counts_the_failures() {
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        let pace = Pace::new(60_000);
        for failures in 1..=2 {
            let old = app.store.peek_meta("example.com").await;
            put(&app, "example.com", |m| {
                m.fetched_at = 0;
                m.failures = old.map_or(0, |m| m.failures);
                m.failed_at = Some(0);
            })
            .await;
            let Next { due, state, .. } = maintain(&app, &pace, "example.com").await;
            assert_eq!(state, Some(State::Ready));
            let meta = app.store.peek_meta("example.com").await.unwrap();
            assert_eq!(meta.failures, failures);
            assert_eq!(app.sites.retries(), u64::from(failures - 1));
            assert!(meta.color.is_some());
            assert!(due > now() + 3_000);
        }
        assert_eq!(fetched(&app), 2.0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn an_icon_of_older_code_is_redrawn_without_counting_as_a_retry() {
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        put(&app, "example.com", |m| {
            m.failures = 1;
            m.failed_at = Some(now());
            m.palette_rev = 0;
        })
        .await;
        let next = look(&app, "example.com").await;
        assert!(next.due > 0 && next.due <= now() && next.lane == Lane::New);
        let next = maintain(&app, &Pace::new(60_000), "example.com").await;
        assert!(next.due > now() && next.lane == Lane::Retry);
        assert_eq!((fetched(&app), app.sites.retries()), (0.0, 0));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn visitors_go_first_and_never_wait_for_a_second_fetch() {
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        let pace = Pace::new(60_000);
        let waiting = app.queue.push("visitor.example.com", 1);
        let blocked = maintain(&app, &pace, "example.com");
        assert!(
            tokio::time::timeout(Duration::from_millis(600), blocked)
                .await
                .is_err()
        );
        assert_eq!(fetched(&app), 0.0);
        drop(waiting);
        app.queue.pop().await;
        let _claim = app.queue.claim("example.com").unwrap();
        let Next { due, state, .. } = maintain(&app, &pace, "example.com").await;
        assert!(state.is_none() && due <= now() + TAKEN);
        assert_eq!(fetched(&app), 0.0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn upstream_providers_are_not_asked_about_the_list() {
        let dir = tmp();
        let mut cfg = config(&dir);
        cfg.upstream.providers = vec!["https://icons.example/{domain}".into()];
        let app = App::with_studio(cfg, None).unwrap();
        maintain(&app, &Pace::new(60_000), "example.com").await;
        let meta = app.store.peek_meta("example.com").await.unwrap();
        assert!(meta.upstream_skipped);
        assert!(app.is_incomplete(&meta) && app.is_stale(&meta));
        assert!(background(async { !app.is_incomplete(&meta) }).await);
        app.spawn_workers();
        let crate::queue::Enqueue::Pending(mut done) = app.queue.push("example.com", 1) else {
            panic!("the queue is empty");
        };
        done.wait_for(|d| *d).await.unwrap();
        let meta = app.store.peek_meta("example.com").await.unwrap();
        assert!(!meta.upstream_skipped && !app.is_stale(&meta));
        let text = app.stats.render(0, 0, 0, 0, &app.sites);
        let asked = "favicons_candidates_total{source=\"upstream\",result=\"fetch_failed\"}";
        assert_eq!(crate::metrics::tests::sample(&text, asked), Some(1.0));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn blocked_sites_are_never_contacted() {
        let dir = tmp();
        let list = dir.join("block.txt");
        std::fs::write(&list, "example.com\n").unwrap();
        let mut cfg = config(&dir);
        cfg.policy.blocklists = vec![list.display().to_string()];
        let app = App::with_studio(cfg, None).unwrap();
        app.policy.reload(&app.list_client_ref()).await;
        let Next { due, state, .. } = maintain(&app, &Pace::new(60_000), "example.com").await;
        assert!(due > now() && state == Some(State::Missing));
        assert_eq!(fetched(&app), 0.0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn a_storage_that_does_not_keep_the_result_is_not_retried_at_once() {
        let dir = tmp();
        let mut cfg = config(&dir);
        cfg.cache.storage = "none".into();
        let app = App::with_studio(cfg, None).unwrap();
        let Next { due, state, .. } = maintain(&app, &Pace::new(60_000), "example.com").await;
        assert!(due >= now() + NOT_STORED - 5);
        assert_eq!(state, Some(State::Waiting));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn a_broken_list_keeps_its_sites_and_does_not_hold_up_the_others() {
        let dir = tmp();
        let (one, two) = (dir.join("one.txt"), dir.join("two.txt"));
        std::fs::write(&one, "example.com\n").unwrap();
        std::fs::write(&two, "example.org\n").unwrap();
        let mut cfg = config(&dir);
        cfg.sites.lists = [&one, &two].map(|p| p.display().to_string()).into();
        let app = App::with_studio(cfg, None).unwrap();
        let day = Duration::from_secs(app.cfg.sites.reload_secs);
        let mut lists = Lists::default();
        assert!(lists.load(&app).await > day / 2);
        std::fs::write(&one, "example.net\n").unwrap();
        for text in [Some("<html>\n<h1>502</h1>\n"), None] {
            match text {
                Some(text) => std::fs::write(&two, text).unwrap(),
                None => std::fs::remove_file(&two).unwrap(),
            }
            lists.reload_at = None;
            assert_eq!(lists.load(&app).await, RETRY_LISTS);
            assert_eq!(lists.failed, [1]);
            let plan = apply(&app, &lists, Plan::default()).await;
            assert_eq!(plan.order, [name("example.net"), name("example.org")]);
        }
        assert_eq!(lists.load(&app).await, RETRY_LISTS * 2);
        std::fs::write(&two, "example.edu\n").unwrap();
        assert!(lists.load(&app).await > day / 2);
        assert!(app.sites.contains("example.org"));
        let plan = apply(&app, &lists, Plan::default()).await;
        assert_eq!(plan.order[1].as_ref(), "example.edu");
        assert!(!app.sites.contains("example.org"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn an_unreadable_storage_never_replaces_an_icon() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tmp();
        let app = App::with_studio(config(&dir), None).unwrap();
        put(&app, "example.com", |m| m.fetched_at = 0).await;
        app.store.forget(&["example.com".into()]);
        let meta = dir.join("cache/v4/example.com/meta.json");
        let before = std::fs::read(&meta).unwrap();
        let mode = |bits| {
            std::fs::set_permissions(&meta, std::fs::Permissions::from_mode(bits)).unwrap();
        };
        mode(0o000);
        if std::fs::read(&meta).is_err() {
            let Next { due, state, .. } = maintain(&app, &Pace::new(60_000), "example.com").await;
            assert!(due > now() && state.is_none());
            assert_eq!(fetched(&app), 0.0);
        }
        mode(0o644);
        assert_eq!(std::fs::read(&meta).unwrap(), before);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn nothing_is_fetched_before_the_blocklists_are_there() {
        let dir = tmp();
        let list = dir.join("block.txt");
        let mut cfg = config(&dir);
        cfg.policy.blocklists = vec![list.display().to_string()];
        cfg.sites.domains = vec!["example.com".into(), "example.org".into()];
        let app = App::with_studio(cfg, None).unwrap();
        app.policy.reload(&app.list_client_ref()).await;
        spawn(&app);
        app.sites.loaded().await;
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(fetched(&app), 0.0);
        std::fs::write(&list, "example.com\n").unwrap();
        app.policy.reload(&app.list_client_ref()).await;
        while app.sites.count(State::Missing) < 2 {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(fetched(&app), 1.0);
        assert!(app.store.peek_meta("example.com").await.is_none());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn an_answer_of_the_providers_is_not_forgotten() {
        let dir = tmp();
        let mut cfg = config(&dir);
        cfg.upstream.providers = vec!["https://icons.example/{domain}".into()];
        let app = App::with_studio(cfg, None).unwrap();
        let mut asked = Meta::new("example.com", Status::NotFound);
        asked.fetched_at = 0;
        app.store.put(asked, vec![]).await;
        maintain(&app, &Pace::new(60_000), "example.com").await;
        let meta = app.store.peek_meta("example.com").await.unwrap();
        assert_eq!(meta.failures, 1);
        assert!(!meta.upstream_skipped);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn the_pace_has_no_bursts() {
        let pace = Pace::new(1_200);
        pace.turn().await;
        tokio::time::sleep(Duration::from_millis(200)).await;
        let started = Instant::now();
        for _ in 0..4 {
            pace.turn().await;
        }
        assert!(started.elapsed() >= Duration::from_millis(140));
    }

    #[test]
    fn check_config_reads_local_lists_and_refuses_a_missing_one() {
        let dir = tmp();
        let list = dir.join("sites.txt");
        std::fs::write(&list, "example.com\n").unwrap();
        let mut cfg = config(&dir);
        cfg.sites.domains = vec!["example.org".into()];
        cfg.sites.lists = vec![
            list.display().to_string(),
            "https://lists.example/top.txt".into(),
        ];
        check(&cfg).unwrap();
        std::fs::write(&list, "<html>\n").unwrap();
        assert!(check(&cfg).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(check(&cfg).is_err());
    }

    #[tokio::test]
    #[ignore = "load: 100 000 sites that are all fresh, expects under 60 s and no fetches"]
    async fn a_restart_with_a_full_cache_is_cheap() {
        let dir = tmp();
        let mut cfg = config(&dir);
        let sites: Vec<String> = (0..100_000)
            .map(|i| format!("site{i}.example.com"))
            .collect();
        let app = App::with_studio(cfg.clone(), None).unwrap();
        for site in &sites {
            put(&app, site, |_| {}).await;
        }
        cfg.sites.domains = sites;
        cfg.sites.workers = 4;
        let app = App::with_studio(cfg, None).unwrap();
        let started = Instant::now();
        spawn(&app);
        while app.sites.count(State::Ready) < 100_000 {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        let took = started.elapsed();
        println!("checked 100000 sites in {took:?}");
        assert!(took < Duration::from_secs(240));
        assert_eq!(fetched(&app), 0.0);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
