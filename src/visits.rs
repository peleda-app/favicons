use std::collections::BTreeMap;
use std::fmt::Write;
use std::sync::atomic::{AtomicU64, Ordering};

use http::HeaderMap;
use http::header::REFERER;

use crate::config::PageMetrics;
use crate::domain::{host_of, normalize};

const REFERRERS: [&str; 3] = ["none", "internal", "other"];
const NONE: usize = 0;
const INTERNAL: usize = 1;
const OTHER_REFERRER: usize = 2;
const TAGS: [&str; 2] = ["none", "other"];
const OTHER_TAG: usize = 1;

#[derive(Default)]
pub struct Visits {
    own: String,
    domains: BTreeMap<String, usize>,
    referrers: Vec<String>,
    views: Vec<AtomicU64>,
    sources: Vec<String>,
    campaigns: Vec<String>,
    tagged: Vec<AtomicU64>,
    articles: Vec<String>,
    read: Vec<AtomicU64>,
}

impl Visits {
    pub fn new(cfg: &PageMetrics, own: &str, mut articles: Vec<String>) -> Self {
        let mut referrers: Vec<String> = Vec::new();
        let mut domains = BTreeMap::new();
        if !cfg.referrers.is_empty() || !articles.is_empty() {
            referrers.extend(REFERRERS.map(String::from));
        }
        for (domain, name) in &cfg.referrers {
            let known = referrers.iter().position(|n| n == name);
            let at = known.unwrap_or_else(|| {
                referrers.push(name.clone());
                referrers.len() - 1
            });
            domains.insert(domain.clone(), at);
        }
        let tags = |allowed: &[String]| -> Vec<String> {
            TAGS.iter()
                .map(|t| t.to_string())
                .chain(allowed.iter().cloned())
                .collect()
        };
        let (sources, campaigns) = if cfg.sources.is_empty() && cfg.campaigns.is_empty() {
            (vec![], vec![])
        } else {
            (tags(&cfg.sources), tags(&cfg.campaigns))
        };
        articles.sort_unstable();
        let counters = |n| (0..n).map(|_| AtomicU64::new(0)).collect();
        Self {
            own: own.to_string(),
            views: counters(if cfg.referrers.is_empty() {
                0
            } else {
                referrers.len()
            }),
            read: counters(articles.len() * referrers.len()),
            articles,
            tagged: counters(sources.len() * campaigns.len()),
            domains,
            referrers,
            sources,
            campaigns,
        }
    }

    pub fn record(&self, headers: &HeaderMap, query: Option<&str>) {
        if !self.views.is_empty() {
            self.views[self.referrer(headers)].fetch_add(1, Ordering::Relaxed);
        }
        if !self.tagged.is_empty()
            && let Some(at) = self.tag(query.unwrap_or_default())
        {
            self.tagged[at].fetch_add(1, Ordering::Relaxed);
        }
    }

    pub fn record_article(&self, headers: &HeaderMap, article: &str) {
        if let Ok(at) = self.articles.binary_search_by(|a| a.as_str().cmp(article)) {
            let at = at * self.referrers.len() + self.referrer(headers);
            self.read[at].fetch_add(1, Ordering::Relaxed);
        }
    }

    fn referrer(&self, headers: &HeaderMap) -> usize {
        let Some(value) = headers.get(REFERER).filter(|v| !v.is_empty()) else {
            return NONE;
        };
        let host = value.to_str().ok().and_then(|v| {
            let rest = v.strip_prefix("https://").or(v.strip_prefix("http://"))?;
            host_of(rest.split(['/', '?', '#']).next()?)
        });
        let Some(host) = host else {
            return OTHER_REFERRER;
        };
        if host == self.own
            || host
                .strip_suffix(&self.own)
                .is_some_and(|h| h.ends_with('.'))
        {
            return INTERNAL;
        }
        normalize(&host, false, &[])
            .and_then(|n| self.domains.get(&n.registrable).copied())
            .unwrap_or(OTHER_REFERRER)
    }

    fn tag(&self, query: &str) -> Option<usize> {
        let find = |key: &str, allowed: &[String]| {
            let value = url::form_urlencoded::parse(query.as_bytes())
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.trim().to_ascii_lowercase())
                .filter(|v| !v.is_empty())?;
            let known = allowed.iter().skip(TAGS.len()).position(|a| *a == value);
            Some(known.map_or(OTHER_TAG, |i| i + TAGS.len()))
        };
        let source = find("utm_source", &self.sources);
        let campaign = find("utm_campaign", &self.campaigns);
        if source.is_none() && campaign.is_none() {
            return None;
        }
        Some(source.unwrap_or(NONE) * self.campaigns.len() + campaign.unwrap_or(NONE))
    }

    pub fn render(&self, s: &mut String) {
        if !self.views.is_empty() {
            let _ = writeln!(s, "# TYPE favicons_page_views_total counter");
        }
        for (name, count) in self.referrers.iter().zip(&self.views) {
            let _ = writeln!(
                s,
                "favicons_page_views_total{{referrer=\"{name}\"}} {}",
                count.load(Ordering::Relaxed)
            );
        }
        if !self.tagged.is_empty() {
            let _ = writeln!(s, "# TYPE favicons_page_campaigns_total counter");
        }
        for (i, count) in self.tagged.iter().enumerate() {
            let count = count.load(Ordering::Relaxed);
            if count == 0 {
                continue;
            }
            let _ = writeln!(
                s,
                "favicons_page_campaigns_total{{source=\"{}\",campaign=\"{}\"}} {count}",
                self.sources[i / self.campaigns.len()],
                self.campaigns[i % self.campaigns.len()]
            );
        }
        if !self.read.is_empty() {
            let _ = writeln!(s, "# TYPE favicons_blog_views_total counter");
        }
        for (i, count) in self.read.iter().enumerate() {
            let article = self.articles[i / self.referrers.len()].as_str();
            let _ = writeln!(
                s,
                "favicons_blog_views_total{{article=\"{}\",referrer=\"{}\"}} {}",
                if article.is_empty() { "index" } else { article },
                self.referrers[i % self.referrers.len()],
                count.load(Ordering::Relaxed)
            );
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::metrics::tests::sample;

    pub fn lists() -> PageMetrics {
        PageMetrics {
            referrers: [("github.com", "github"), ("t.co", "x"), ("x.com", "x")]
                .map(|(d, n)| (d.to_string(), n.to_string()))
                .into(),
            sources: vec!["selfh.st".into()],
            campaigns: vec!["launch".into()],
        }
    }

    fn text(v: &Visits) -> String {
        let mut s = String::new();
        v.render(&mut s);
        s
    }

    #[test]
    fn a_referrer_becomes_a_name_from_the_list() {
        for (referer, name) in [
            (None, "none"),
            (Some(""), "none"),
            (Some("https://github.com/peleda-app"), "github"),
            (Some("https://gist.github.com"), "github"),
            (Some("http://t.co/abc"), "x"),
            (Some("https://favicons.page/"), "internal"),
            (Some("https://favicons.page/docs/guide?a=b"), "internal"),
            (Some("https://notfavicons.page/"), "other"),
            (Some("https://favicons.page.evil.example/"), "other"),
            (Some("https://github.com.evil.example/"), "other"),
            (Some("https://evil.example/https://github.com/"), "other"),
            (Some("https://github.com@evil.example/"), "other"),
            (Some("github.com"), "other"),
            (Some("android-app://com.github.android"), "other"),
            (Some("https://\"} 1"), "other"),
            (Some("\u{1f4a9}"), "other"),
        ] {
            let v = Visits::new(&lists(), "favicons.page", Vec::new());
            let mut h = HeaderMap::new();
            if let Some(r) = referer {
                h.insert(
                    REFERER,
                    http::HeaderValue::from_bytes(r.as_bytes()).unwrap(),
                );
            }
            v.record(&h, None);
            let series = format!("favicons_page_views_total{{referrer=\"{name}\"}}");
            assert_eq!(sample(&text(&v), &series), Some(1.0), "{referer:?}");
            assert_eq!(text(&v).matches("} 1").count(), 1, "{referer:?}");
        }
        let long = format!("https://favicons.page/{}", "a".repeat(5_000));
        let v = Visits::new(&lists(), "favicons.page", Vec::new());
        let h = HeaderMap::from_iter([(REFERER, long.parse().unwrap())]);
        v.record(&h, None);
        assert!(text(&v).contains("{referrer=\"internal\"} 1"));
    }

    #[test]
    fn a_campaign_is_counted_only_with_values_from_the_lists() {
        for (query, labels) in [
            (
                "utm_source=selfh.st&utm_campaign=launch",
                Some(("selfh.st", "launch")),
            ),
            ("utm_source=SELFH.st", Some(("selfh.st", "none"))),
            ("utm_campaign=launch", Some(("none", "launch"))),
            (
                "utm_source=%22%7D%201&utm_campaign=evil",
                Some(("other", "other")),
            ),
            ("utm_source=none&utm_campaign=%0a", Some(("other", "none"))),
            ("utm_source=&utm_campaign=", None),
            (
                "utm_medium=launch&utm_term=selfh.st&UTM_SOURCE=selfh.st",
                None,
            ),
            ("", None),
        ] {
            let v = Visits::new(&lists(), "favicons.page", Vec::new());
            v.record(&HeaderMap::new(), Some(query));
            let text = text(&v);
            let lines: Vec<_> = text
                .lines()
                .filter(|l| l.starts_with("favicons_page_campaigns_total{"))
                .collect();
            let wanted: Vec<_> = labels
                .map(|(s, c)| {
                    format!("favicons_page_campaigns_total{{source=\"{s}\",campaign=\"{c}\"}} 1")
                })
                .into_iter()
                .collect();
            assert_eq!(lines, wanted, "{query}");
        }
    }

    #[test]
    fn empty_lists_mean_no_metrics() {
        let v = Visits::new(&PageMetrics::default(), "favicons.page", Vec::new());
        v.record(&HeaderMap::new(), Some("utm_source=x&utm_campaign=y"));
        assert_eq!(text(&v), "");
        let only_sources = PageMetrics {
            sources: vec!["hn".into()],
            ..PageMetrics::default()
        };
        let v = Visits::new(&only_sources, "favicons.page", Vec::new());
        v.record(&HeaderMap::new(), Some("utm_source=hn&utm_campaign=y"));
        assert_eq!(
            text(&v),
            "# TYPE favicons_page_campaigns_total counter\n\
             favicons_page_campaigns_total{source=\"hn\",campaign=\"other\"} 1\n"
        );
    }

    #[test]
    fn articles_are_counted_by_the_names_of_their_files() {
        let named = || vec!["sizes".to_string(), String::new()];
        for (lists, name) in [(lists(), "github"), (PageMetrics::default(), "other")] {
            let v = Visits::new(&lists, "favicons.page", named());
            let h = HeaderMap::from_iter([(REFERER, "https://github.com/x".parse().unwrap())]);
            for page in ["sizes", "sizes", "", "secret", "index"] {
                v.record_article(&h, page);
            }
            v.record_article(&HeaderMap::new(), "sizes");
            let text = text(&v);
            for (article, referrer, count) in [
                ("sizes", name, 2.0),
                ("index", name, 1.0),
                ("sizes", "none", 1.0),
                ("index", "none", 0.0),
            ] {
                let series = format!(
                    "favicons_blog_views_total{{article=\"{article}\",referrer=\"{referrer}\"}}"
                );
                assert_eq!(sample(&text, &series), Some(count), "{series}");
            }
            assert!(!text.contains("secret"));
            assert_eq!(text.contains("favicons_page_views_total"), name == "github");
        }
    }
}
