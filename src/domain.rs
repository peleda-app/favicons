use url::{Host, Url};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Normalized {
    pub host: String,
    pub registrable: String,
}

impl Normalized {
    pub fn site(&self, subdomains: bool, collapse_private: bool) -> &str {
        let private = || {
            psl::suffix(self.host.as_bytes()).is_some_and(|s| s.typ() == Some(psl::Type::Private))
        };
        if !subdomains || (collapse_private && private()) {
            return &self.registrable;
        }
        match self.host.strip_prefix("www.") {
            Some(bare) if bare.len() >= self.registrable.len() => bare,
            _ => &self.host,
        }
    }
}

pub const MAX_INPUT_LEN: usize = 1024;

pub fn normalize(
    input: &str,
    collapse_private: bool,
    deny_suffixes: &[String],
) -> Option<Normalized> {
    let host = host_of(input)?;
    let registrable = registrable_domain(&host, collapse_private)?;
    let denied = |suffix: &String| {
        let suffix = suffix.trim_matches('.').to_ascii_lowercase();
        host.strip_suffix(&suffix)
            .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
    };
    if deny_suffixes.iter().any(denied) {
        return None;
    }
    Some(Normalized { host, registrable })
}

pub fn host_of(input: &str) -> Option<String> {
    let input = input.trim();
    if input.is_empty()
        || input.len() > MAX_INPUT_LEN
        || input.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return None;
    }
    let url = if input.contains("://") {
        Url::parse(input).ok()?
    } else {
        Url::parse(&format!("http://{input}")).ok()?
    };
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    let host = match url.host()? {
        Host::Domain(d) => d.trim_end_matches('.').to_ascii_lowercase(),
        Host::Ipv4(_) | Host::Ipv6(_) => return None,
    };
    is_valid_hostname(&host).then_some(host)
}

pub fn is_valid_hostname(host: &str) -> bool {
    if host.is_empty() || host.len() > 253 {
        return false;
    }
    let mut labels = 0;
    for label in host.split('.') {
        labels += 1;
        let b = label.as_bytes();
        if b.is_empty() || b.len() > 63 || b[0] == b'-' || b[b.len() - 1] == b'-' {
            return false;
        }
        if !b
            .iter()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
        {
            return false;
        }
    }
    labels >= 2
        && !host
            .rsplit('.')
            .next()
            .is_some_and(|tld| tld.bytes().all(|c| c.is_ascii_digit()))
}

fn registrable_domain(host: &str, collapse_private: bool) -> Option<String> {
    let suffix = psl::suffix(host.as_bytes())?;
    if !suffix.is_known() {
        return None;
    }
    let private = suffix.typ() == Some(psl::Type::Private);
    if private && collapse_private {
        return icann_registrable(host);
    }
    match psl::domain(host.as_bytes()) {
        Some(d) => std::str::from_utf8(d.as_bytes()).ok().map(str::to_string),
        None if private => Some(host.to_string()),
        None => None,
    }
}

fn icann_registrable(host: &str) -> Option<String> {
    let labels: Vec<&str> = host.split('.').collect();
    let n = labels.len();
    let icann_len = (1..n)
        .filter(|k| {
            let cand = labels[n - k..].join(".");
            psl::suffix(cand.as_bytes()).is_some_and(|s| {
                s.typ() == Some(psl::Type::Icann) && s.as_bytes() == cand.as_bytes()
            })
        })
        .max()?;
    Some(labels[n - icann_len - 1..].join("."))
}

pub fn parent_chain(host: &str) -> impl Iterator<Item = &str> {
    std::iter::successors(Some(host), |h| h.split_once('.').map(|(_, rest)| rest))
        .filter(|h| h.contains('.'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reg(s: &str) -> Option<String> {
        normalize(s, true, &["onion".into(), "arpa".into()]).map(|n| n.registrable)
    }

    #[test]
    fn collapses_to_registrable_domain() {
        assert_eq!(reg("example.com").as_deref(), Some("example.com"));
        assert_eq!(
            reg("unique-spammer-id.example.com").as_deref(),
            Some("example.com")
        );
        assert_eq!(reg("a.b.c.example.co.uk").as_deref(), Some("example.co.uk"));
        assert_eq!(
            reg("https://WWW.Example.COM:8443/path?q=1#x").as_deref(),
            Some("example.com")
        );
        assert_eq!(reg("example.com.").as_deref(), Some("example.com"));
        assert_eq!(reg("github.io").as_deref(), Some("github.io"));
        assert_eq!(reg("co.uk"), None);
    }

    #[test]
    fn collapses_private_suffixes_when_enabled() {
        assert_eq!(reg("tracker-123.github.io").as_deref(), Some("github.io"));
        assert_eq!(
            reg("a.b.example.workers.dev").as_deref(),
            Some("workers.dev")
        );
    }

    #[test]
    fn a_denied_suffix_covers_the_host_and_everything_under_it() {
        let deny = ["Corp.example.com".to_string(), "onion".to_string()];
        for host in [
            "corp.example.com",
            "vpn.corp.example.com",
            "abc.onion",
            "a.abc.onion",
        ] {
            assert_eq!(normalize(host, false, &deny), None, "{host}");
        }
        for host in ["example.com", "mycorp.example.com", "corp.example.com.au"] {
            assert!(normalize(host, false, &deny).is_some(), "{host}");
        }
    }

    #[test]
    fn treats_private_suffixes_as_public_by_default() {
        let keep = |s: &str| normalize(s, false, &[]).map(|n| n.registrable);
        assert_eq!(
            keep("someone.github.io").as_deref(),
            Some("someone.github.io")
        );
        assert_eq!(
            keep("tracker.someone.github.io").as_deref(),
            Some("someone.github.io")
        );
        assert_eq!(
            keep("a.b.example.workers.dev").as_deref(),
            Some("example.workers.dev")
        );
        assert_eq!(keep("github.io").as_deref(), Some("github.io"));
        assert_eq!(keep("a.b.example.co.uk").as_deref(), Some("example.co.uk"));
        assert_eq!(keep("co.uk"), None);
    }

    #[test]
    fn default_policy_does_not_collapse_private_suffixes() {
        assert!(!crate::config::Policy::default().collapse_private_suffixes);
    }

    #[test]
    fn a_subdomain_is_a_site_of_its_own_unless_turned_off() {
        for (input, open, private_collapsed) in [
            ("example.com", "example.com", "example.com"),
            ("www.example.com", "example.com", "example.com"),
            ("mail.example.com", "mail.example.com", "mail.example.com"),
            (
                "www.mail.example.com",
                "mail.example.com",
                "mail.example.com",
            ),
            (
                "a.b.example.co.uk",
                "a.b.example.co.uk",
                "a.b.example.co.uk",
            ),
            ("www.com", "www.com", "www.com"),
            ("www.github.io", "www.github.io", "github.io"),
            (
                "blog.someone.github.io",
                "blog.someone.github.io",
                "github.io",
            ),
        ] {
            let n = normalize(input, false, &[]).unwrap();
            assert_eq!(n.site(true, false), open, "{input}");
            assert_eq!(n.site(false, false), n.registrable, "{input}");
            let n = normalize(input, true, &[]).unwrap();
            assert_eq!(n.site(true, true), private_collapsed, "{input}");
        }
    }

    #[test]
    fn converts_idn_to_punycode() {
        assert_eq!(reg("пример.рф").as_deref(), Some("xn--e1afmkfd.xn--p1ai"));
    }

    #[test]
    fn rejects_unsafe_or_meaningless_input() {
        for bad in [
            "",
            "localhost",
            "127.0.0.1",
            "[::1]",
            "10.0.0.1",
            "0x7f.0.0.1",
            "2130706433",
            "foo.internal",
            "printer.local",
            "abc.onion",
            "1.0.0.127.in-addr.arpa",
            "com",
            "ftp://example.com",
            "file:///etc/passwd",
            "exa mple.com",
            "-bad-.com",
            "example.notarealtld",
        ] {
            assert_eq!(reg(bad), None, "{bad} must be rejected");
        }
        assert_eq!(reg(&"a".repeat(2000)), None);
    }

    #[test]
    fn walks_parent_chain() {
        let v: Vec<_> = parent_chain("a.b.example.com").collect();
        assert_eq!(v, ["a.b.example.com", "b.example.com", "example.com"]);
    }
}
