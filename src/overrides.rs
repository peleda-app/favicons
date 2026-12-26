use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::contract::{MonoSource, Provenance, Slot};
use crate::store::{Meta, Status, object_name};
use crate::vector::VectorOrigin;

pub const OWN_DOMAIN: &str = "favicons.page";
pub const SOURCE: &str = "override";

const OWN_COLOR: &[u8] = include_bytes!("../site/icon.svg");
const OWN_MONO: &str = include_str!("../site/icon-mono.svg");

const EXTENSIONS: [&str; 8] = ["svg", "png", "webp", "ico", "jpg", "jpeg", "gif", "bmp"];

pub type Rendered = (Meta, Vec<(Slot, Vec<u8>)>);

pub fn own_icon() -> anyhow::Result<Rendered> {
    let color = crate::render::vectorize(OWN_COLOR, &crate::config::Render::default())?.svg;
    let mut meta = Meta::new(OWN_DOMAIN, Status::Ok);
    meta.source = Some(SOURCE.into());
    meta.provenance = Some(Provenance::Override);
    meta.color = Some(VectorOrigin::Original);
    meta.mono = Some(VectorOrigin::Original);
    meta.mono_source = Some(MonoSource::MaskIcon);
    meta.mono_rev = crate::render::MONO_REVISION;
    let mono = crate::palette::analyze_svg(OWN_MONO)?;
    meta.palette = Some(crate::palette::analyze_svg(&color)?.with_mono(&mono));
    meta.palette_rev = crate::palette::REVISION;
    let images = vec![
        (Slot::Color, color.into_bytes()),
        (Slot::Mono, OWN_MONO.as_bytes().to_vec()),
    ];
    for (slot, svg) in &images {
        let etag = blake3::hash(svg).to_hex()[..20].to_string();
        meta.etags.insert(object_name(*slot).into(), etag);
    }
    Ok((meta, images))
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Files {
    pub color: Option<PathBuf>,
    pub mono: Option<PathBuf>,
}

fn parse_name(name: &str) -> Option<(String, Slot)> {
    let (stem, extension) = name.rsplit_once('.')?;
    if !EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str()) {
        return None;
    }
    let lower = stem.to_lowercase();
    let (host, slot) = match lower.strip_suffix(".mono") {
        Some(host) => (host, Slot::Mono),
        None => (lower.as_str(), Slot::Color),
    };
    Some((crate::domain::host_of(host)?, slot))
}

pub fn scan(dir: &Path) -> std::io::Result<BTreeMap<String, Files>> {
    let mut names: Vec<_> = std::fs::read_dir(dir)?
        .flatten()
        .filter_map(|entry| Some((entry.file_name().into_string().ok()?, entry.path())))
        .filter(|(name, _)| !name.starts_with('.'))
        .filter(|(name, path)| match std::fs::metadata(path) {
            Ok(meta) => meta.is_file(),
            Err(error) => {
                tracing::warn!(file = name, %error, "override is not readable; ignored");
                false
            }
        })
        .collect();
    names.sort_by_key(|(name, _)| (!name.to_ascii_lowercase().ends_with(".svg"), name.clone()));
    let mut found: BTreeMap<String, Files> = BTreeMap::new();
    for (name, path) in names {
        let Some((host, slot)) = parse_name(&name) else {
            tracing::warn!(file = name, "not an icon named after a domain; ignored");
            continue;
        };
        let files = found.entry(host).or_default();
        let place = match slot {
            Slot::Color => &mut files.color,
            Slot::Mono => &mut files.mono,
        };
        if place.is_some() {
            tracing::warn!(file = name, "this domain already has an icon; ignored");
        } else {
            *place = Some(path);
        }
    }
    Ok(found)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn folder(files: &[(&str, &[u8])]) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("favicons-overrides-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&dir).unwrap();
        for (name, body) in files {
            std::fs::write(dir.join(name), body).unwrap();
        }
        dir
    }

    #[test]
    fn the_built_in_drawings_pass_the_checks_of_fetched_icons() {
        let (meta, images) = own_icon().unwrap();
        for (_, svg) in &images {
            crate::vector::verify(std::str::from_utf8(svg).unwrap(), 4096).unwrap();
        }
        assert_eq!(meta.palette.unwrap().fill.as_str(), "bleed");
    }

    #[test]
    fn names_are_domains_with_an_optional_mono_mark() {
        let color = |h: &str| Some((h.to_string(), Slot::Color));
        assert_eq!(parse_name("example.com.svg"), color("example.com"));
        assert_eq!(parse_name("Wiki.Corp.LAN.PNG"), color("wiki.corp.lan"));
        assert_eq!(parse_name("пример.рф.svg"), color("xn--e1afmkfd.xn--p1ai"));
        assert_eq!(
            parse_name("example.com.mono.svg"),
            Some(("example.com".into(), Slot::Mono))
        );
        for bad in [
            "README.md",
            "example.com",
            "localhost.svg",
            ".svg",
            "10.0.0.1.svg",
            "a b.com.svg",
            "-bad.com.svg",
        ] {
            assert_eq!(parse_name(bad), None, "{bad}");
        }
    }

    #[test]
    fn svg_wins_over_other_formats_and_hidden_files_are_skipped() {
        let dir = folder(&[
            ("example.com.png", b"x"),
            ("example.com.svg", b"x"),
            ("example.com.mono.svg", b"x"),
            (".hidden.com.svg", b"x"),
            ("notes.txt", b"x"),
        ]);
        std::fs::create_dir(dir.join("folder.com.svg")).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(dir.join("gone"), dir.join("dangling.com.svg")).unwrap();
        let found = scan(&dir).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(
            found["example.com"],
            Files {
                color: Some(dir.join("example.com.svg")),
                mono: Some(dir.join("example.com.mono.svg")),
            }
        );
        std::fs::remove_dir_all(dir).unwrap();
    }
}
