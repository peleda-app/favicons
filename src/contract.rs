use serde::{Deserialize, Serialize};

pub const H_SOURCE: &str = "x-icon-source";
pub const H_FETCH: &str = "x-favicons-fetch";
pub const H_PRIVATE: &str = "x-icon-private";
pub const H_FALLBACK: &str = "x-icon-fallback";
pub const H_REASON: &str = "x-icon-fallback-reason";
pub const H_DOMAIN: &str = "x-icon-domain";
pub const H_STALE: &str = "x-icon-stale";
pub const H_BLOCKED: &str = "x-icon-blocked";
pub const H_STYLE: &str = "x-icon-style";
pub const H_MONO_SOURCE: &str = "x-icon-mono-source";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Style {
    Color,
    Mono,
}

impl Style {
    pub const ALL: [Style; 2] = [Style::Color, Style::Mono];

    pub fn as_str(self) -> &'static str {
        match self {
            Style::Color => "color",
            Style::Mono => "mono",
        }
    }

    pub fn from_path(s: &str) -> Option<Style> {
        match s {
            "color" => Some(Style::Color),
            "mono" => Some(Style::Mono),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MonoSource {
    MaskIcon,
    Derived,
}

impl MonoSource {
    pub const ALL: [MonoSource; 2] = [MonoSource::MaskIcon, MonoSource::Derived];

    pub fn as_str(self) -> &'static str {
        match self {
            MonoSource::MaskIcon => "mask-icon",
            MonoSource::Derived => "derived",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Slot {
    Color,
    Mono,
}

pub const H_CDN_CACHE_CONTROL: &str = "cdn-cache-control";

pub const SVG_MIME: &str = "image/svg+xml";
pub const H_VECTOR: &str = "x-icon-vector";
pub const H_UPSTREAM: &str = "x-icon-upstream";
pub const H_PROVENANCE: &str = "x-icon-provenance";
pub const H_LICENSE: &str = "x-icon-license";
pub const H_SHAPE: &str = "x-icon-shape";
pub const H_FILL: &str = "x-icon-fill";
pub const H_OFFSET: &str = "x-icon-offset";
pub const H_MONO_OFFSET: &str = "x-icon-mono-offset";
pub const H_CUTOUT: &str = "x-icon-cutout";
pub const H_MONO_CUTOUT: &str = "x-icon-mono-cutout";
pub const H_TILE: &str = "x-icon-tile";
pub const H_ACCENT: &str = "x-icon-accent";
pub const H_LIGHT_PLATE: &str = "x-icon-light-plate";
pub const H_LIGHT_TEXT: &str = "x-icon-light-text";
pub const H_LIGHT_MONO: &str = "x-icon-light-mono";
pub const H_DARK_PLATE: &str = "x-icon-dark-plate";
pub const H_DARK_TEXT: &str = "x-icon-dark-text";
pub const H_DARK_MONO: &str = "x-icon-dark-mono";
pub const H_LIGHT_MONO_PLATE: &str = "x-icon-light-mono-plate";
pub const H_DARK_MONO_PLATE: &str = "x-icon-dark-mono-plate";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Provenance {
    Site,
    Bimi,
    Thesvg,
    Upstream,
    Catalog,
    Override,
}

impl Provenance {
    pub const ALL: [Provenance; 6] = [
        Provenance::Site,
        Provenance::Bimi,
        Provenance::Thesvg,
        Provenance::Upstream,
        Provenance::Catalog,
        Provenance::Override,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Provenance::Site => "site",
            Provenance::Bimi => "bimi",
            Provenance::Thesvg => "thesvg",
            Provenance::Upstream => "upstream",
            Provenance::Catalog => "catalog",
            Provenance::Override => "override",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IconSource {
    LinkIcon,
    AppleTouch,
    Manifest,
    ManifestGuessed,
    DefaultPath,
    Bimi,
    Thesvg,
    Catalog,
    Upstream,
}

impl IconSource {
    pub const ALL: [IconSource; 9] = [
        IconSource::LinkIcon,
        IconSource::AppleTouch,
        IconSource::Manifest,
        IconSource::ManifestGuessed,
        IconSource::DefaultPath,
        IconSource::Bimi,
        IconSource::Thesvg,
        IconSource::Catalog,
        IconSource::Upstream,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            IconSource::LinkIcon => "link_icon",
            IconSource::AppleTouch => "apple_touch",
            IconSource::Manifest => "manifest",
            IconSource::ManifestGuessed => "manifest_guessed",
            IconSource::DefaultPath => "default_path",
            IconSource::Bimi => "bimi",
            IconSource::Thesvg => "thesvg",
            IconSource::Catalog => "catalog",
            IconSource::Upstream => "upstream",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    Cache,
    Origin,
    Generated,
}

impl Source {
    pub const ALL: [Source; 3] = [Source::Cache, Source::Origin, Source::Generated];

    pub fn as_str(self) -> &'static str {
        match self {
            Source::Cache => "cache",
            Source::Origin => "origin",
            Source::Generated => "generated",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FallbackReason {
    Queued,
    Overloaded,
    NotFound,
    FetchFailed,
    DomainTooNew,
    Blocklisted,
    DnsBlocked,
    InvalidDomain,
    NoMonochrome,
    NotCached,
}

impl FallbackReason {
    pub fn as_str(self) -> &'static str {
        match self {
            FallbackReason::Queued => "queued",
            FallbackReason::Overloaded => "overloaded",
            FallbackReason::NotFound => "not-found",
            FallbackReason::FetchFailed => "fetch-failed",
            FallbackReason::DomainTooNew => "domain-too-new",
            FallbackReason::Blocklisted => "blocklisted",
            FallbackReason::DnsBlocked => "dns-blocked",
            FallbackReason::InvalidDomain => "invalid-domain",
            FallbackReason::NoMonochrome => "no-monochrome",
            FallbackReason::NotCached => "not-cached",
        }
    }

    pub fn is_transient(self) -> bool {
        matches!(
            self,
            FallbackReason::Queued
                | FallbackReason::Overloaded
                | FallbackReason::FetchFailed
                | FallbackReason::NotCached
        )
    }

    pub fn blocked_by(self) -> Option<&'static str> {
        match self {
            FallbackReason::Blocklisted => Some("blocklist"),
            FallbackReason::DnsBlocked => Some("dns-filter"),
            _ => None,
        }
    }

    pub const ALL: [FallbackReason; 10] = [
        FallbackReason::Queued,
        FallbackReason::Overloaded,
        FallbackReason::NotFound,
        FallbackReason::FetchFailed,
        FallbackReason::DomainTooNew,
        FallbackReason::Blocklisted,
        FallbackReason::DnsBlocked,
        FallbackReason::InvalidDomain,
        FallbackReason::NoMonochrome,
        FallbackReason::NotCached,
    ];
}
