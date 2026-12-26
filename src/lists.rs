use std::collections::HashSet;
use std::sync::Arc;

use crate::config::Policy;
use crate::domain::normalize;

const SHOWN_LINES: usize = 5;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    pub added: usize,
    pub repeated: usize,
    pub unreadable: usize,
    pub over_limit: usize,
    pub bad_lines: Vec<usize>,
}

impl Report {
    pub fn is_not_a_list(&self) -> bool {
        self.unreadable > 0 && self.added + self.repeated + self.over_limit == 0
    }
}

impl std::fmt::Display for Report {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} sites", self.added)?;
        if self.repeated > 0 {
            write!(f, ", {} repeated", self.repeated)?;
        }
        if self.over_limit > 0 {
            write!(f, ", {} over sites.max", self.over_limit)?;
        }
        if self.unreadable > 0 {
            write!(
                f,
                ", {} not a domain (first at line {:?})",
                self.unreadable, self.bad_lines
            )?;
        }
        Ok(())
    }
}

pub fn read(
    text: &str,
    max: usize,
    site: impl Fn(&str) -> Option<String>,
) -> (Vec<Arc<str>>, Report) {
    let mut report = Report::default();
    let mut seen = HashSet::new();
    let mut order = Vec::new();
    for (i, line) in text.lines().enumerate() {
        let Some(entry) = entry_of(line) else {
            continue;
        };
        let Some(site) = site(entry) else {
            report.unreadable += 1;
            if report.bad_lines.len() < SHOWN_LINES {
                report.bad_lines.push(i + 1);
            }
            continue;
        };
        if seen.contains(site.as_str()) {
            report.repeated += 1;
        } else if order.len() >= max {
            report.over_limit += 1;
        } else {
            let site: Arc<str> = site.into();
            seen.insert(site.clone());
            order.push(site);
            report.added += 1;
        }
    }
    (order, report)
}

#[derive(Default)]
pub struct Merged {
    pub order: Vec<Arc<str>>,
    pub names: HashSet<Arc<str>>,
    pub left_out: usize,
}

pub fn merge<'a>(lists: impl Iterator<Item = &'a Vec<Arc<str>>>, max: usize) -> Merged {
    let mut merged = Merged::default();
    for name in lists.flatten() {
        if merged.names.contains(name) {
            continue;
        }
        if merged.order.len() >= max {
            merged.left_out += 1;
            continue;
        }
        merged.names.insert(name.clone());
        merged.order.push(name.clone());
    }
    merged
}

fn entry_of(line: &str) -> Option<&str> {
    let line = line.trim_start_matches('\u{feff}').split('#').next()?;
    let mut cells = line.split(',').map(|c| c.trim().trim_matches('"'));
    let first = cells.next()?;
    let is_rank = !first.is_empty() && first.bytes().all(|b| b.is_ascii_digit());
    let entry = if is_rank {
        cells.next().unwrap_or(first)
    } else {
        first
    };
    (!entry.is_empty()).then_some(entry)
}

pub fn site(policy: &Policy, raw: &str) -> Option<String> {
    let collapse = policy.collapse_private_suffixes;
    let n = normalize(raw, collapse, &policy.deny_suffixes)?;
    Some(n.site(policy.subdomains, collapse).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str, max: usize) -> (Vec<String>, Report) {
        let policy = Policy::default();
        let (names, report) = super::read(text, max, |raw| site(&policy, raw));
        (names.iter().map(|s| s.to_string()).collect(), report)
    }

    #[test]
    fn reads_plain_domains_addresses_and_ranked_lists_in_order() {
        let (names, report) = read(
            "\u{feff}# popular\n\nexample.com\n https://www.Example.org/path?q=1 # note\r\n\
             3,example.net\n\"4\",\"docs.example.com\"\nhttps://shop.example.com,1000\n",
            10,
        );
        assert_eq!(
            names,
            [
                "example.com",
                "example.org",
                "example.net",
                "docs.example.com",
                "shop.example.com"
            ]
        );
        assert_eq!(report.added, 5);
        assert_eq!(report.unreadable, 0);
    }

    #[test]
    fn counts_what_it_leaves_out() {
        let (names, report) = read(
            "example.com\nwww.example.com\nnot a domain\n192.0.2.1\nsecret.onion\n7\n\
             example.org\nexample.net\n",
            2,
        );
        assert_eq!(names, ["example.com", "example.org"]);
        assert_eq!(
            report,
            Report {
                added: 2,
                repeated: 1,
                unreadable: 4,
                over_limit: 1,
                bad_lines: vec![3, 4, 5, 6],
            }
        );
        let text = report.to_string();
        assert!(text.contains("2 sites") && text.contains("over sites.max"));
        assert!(!text.contains("onion"));
    }

    #[test]
    fn an_error_page_is_not_a_list_but_an_empty_file_is() {
        let page = "<!doctype html>\n<title>Not found</title>\n<h1>404</h1>\n";
        assert!(read(page, 10).1.is_not_a_list());
        assert!(!read("# nothing yet\n\n", 10).1.is_not_a_list());
    }

    #[test]
    fn several_lists_share_one_limit_and_do_not_repeat_each_other() {
        let list = |names: &[&str]| names.iter().map(|n| Arc::from(*n)).collect::<Vec<_>>();
        let own = list(&["own.example.com"]);
        let top = list(&[
            "own.example.com",
            "example.org",
            "example.net",
            "example.com",
        ]);
        let merged = merge([own, top].iter(), 3);
        assert_eq!(
            merged.order,
            list(&["own.example.com", "example.org", "example.net"])
        );
        assert_eq!((merged.names.len(), merged.left_out), (3, 1));
    }

    #[test]
    fn follows_the_subdomain_policy() {
        let policy = Policy {
            subdomains: false,
            ..Policy::default()
        };
        assert_eq!(site(&policy, "docs.example.com").unwrap(), "example.com");
    }
}
