use std::collections::HashSet;
use std::fs::File;
use std::io::Read;
use std::path::Path;

use anyhow::{Context, ensure};
use bytes::Bytes;
use serde::{Deserialize, Serialize};

use crate::config::{SlugCatalog, is_catalog_id};
use crate::slugs::{Catalog, Summary, is_slug};

pub const DIR: &str = "lists";
pub const INDEX: &str = "index.json";
const MAX_INDEX_BYTES: u64 = 1 << 20;
const MAX_LIST_BYTES: u64 = 32 << 20;
const MAX_CATALOGS: usize = 256;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Info {
    id: String,
    name: String,
    license: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    attribution: Option<String>,
    definition: String,
}

impl Info {
    pub fn of(catalog: &Catalog) -> Self {
        let cfg = catalog.config();
        Self {
            id: cfg.id.clone(),
            name: cfg.name.clone(),
            license: cfg.license.clone(),
            attribution: cfg.attribution.clone(),
            definition: definition(cfg),
        }
    }
}

#[derive(Deserialize)]
struct List {
    id: String,
    items: Vec<Entry>,
}

#[derive(Deserialize)]
struct Entry {
    slug: Box<str>,
}

pub struct Baked {
    info: Info,
    slugs: HashSet<Box<str>>,
    listing: Bytes,
}

impl Baked {
    pub fn id(&self) -> &str {
        &self.info.id
    }

    pub fn is(&self, cfg: &SlugCatalog) -> bool {
        self.info.id == cfg.id && self.info.definition == definition(cfg)
    }

    pub fn contains(&self, slug: &str) -> bool {
        self.slugs.contains(slug)
    }

    pub fn listing(&self) -> Bytes {
        self.listing.clone()
    }

    pub fn summary(&self) -> Summary<'_> {
        Summary {
            id: &self.info.id,
            name: &self.info.name,
            license: &self.info.license,
            attribution: self.info.attribution.as_deref(),
            count: self.slugs.len(),
        }
    }
}

fn definition(cfg: &SlugCatalog) -> String {
    let parts = (
        cfg.format,
        &cfg.name,
        &cfg.index_url,
        &cfg.mono_index_url,
        &cfg.base_url,
        &cfg.license,
        &cfg.licenses,
        &cfg.attribution,
        &cfg.only_suffixes,
    );
    blake3::hash(format!("{parts:?}").as_bytes()).to_hex()[..20].to_string()
}

fn read(path: &Path, max: u64) -> anyhow::Result<Vec<u8>> {
    let file = File::open(path)?;
    ensure!(file.metadata()?.is_file(), "not a file");
    let mut out = Vec::new();
    file.take(max + 1).read_to_end(&mut out)?;
    ensure!(out.len() as u64 <= max, "larger than {max} bytes");
    Ok(out)
}

fn load_one(dir: &Path, info: Info) -> anyhow::Result<Baked> {
    let listing = read(&dir.join(format!("{}.json", info.id)), MAX_LIST_BYTES)?;
    let list: List = serde_json::from_slice(&listing)?;
    ensure!(list.id == info.id, "the list is of {:?}", list.id);
    ensure!(!list.items.is_empty(), "the list is empty");
    let count = list.items.len();
    let slugs: HashSet<Box<str>> = list.items.into_iter().map(|i| i.slug).collect();
    ensure!(slugs.len() == count, "a slug is listed twice");
    ensure!(slugs.iter().all(|s| is_slug(s)), "a slug is not valid");
    Ok(Baked {
        info,
        slugs,
        listing: listing.into(),
    })
}

fn load_index(dir: &Path) -> anyhow::Result<Vec<Info>> {
    let index: Vec<Info> = serde_json::from_slice(&read(&dir.join(INDEX), MAX_INDEX_BYTES)?)?;
    ensure!(index.len() <= MAX_CATALOGS, "too many catalogs");
    let mut ids = HashSet::new();
    for info in &index {
        ensure!(is_catalog_id(&info.id), "bad catalog id {:?}", info.id);
        ensure!(ids.insert(&info.id), "{:?} is listed twice", info.id);
    }
    Ok(index)
}

pub fn load(seed: &Path) -> Vec<Baked> {
    let dir = seed.join(DIR);
    if !dir.join(INDEX).exists() {
        return Vec::new();
    }
    let index = match load_index(&dir).context(INDEX) {
        Ok(index) => index,
        Err(e) => {
            tracing::warn!(dir = %dir.display(), error = format!("{e:#}"), "ignoring the prerendered catalogs");
            return Vec::new();
        }
    };
    let baked: Vec<Baked> = index
        .into_iter()
        .filter_map(|info| {
            let id = info.id.clone();
            load_one(&dir, info)
                .inspect_err(
                    |e| tracing::warn!(catalog = id, error = %e, "ignoring a prerendered catalog"),
                )
                .ok()
        })
        .collect();
    tracing::info!(
        catalogs = baked.len(),
        icons = baked.iter().map(|b| b.slugs.len()).sum::<usize>(),
        "prerendered catalogs opened"
    );
    baked
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info(id: &str) -> String {
        format!(r#"{{"id":"{id}","name":"N","license":"MIT","definition":"x"}}"#)
    }

    fn list(id: &str, slugs: &[&str]) -> String {
        let items: Vec<_> = slugs
            .iter()
            .map(|s| serde_json::json!({ "slug": s, "name": s }))
            .collect();
        serde_json::json!({ "id": id, "items": items }).to_string()
    }

    fn loaded(index: &str, lists: &[(&str, String)]) -> Vec<String> {
        let seed = std::env::temp_dir().join(format!("favicons-lists-{}", rand::random::<u64>()));
        std::fs::create_dir_all(seed.join(DIR)).unwrap();
        std::fs::write(seed.join(DIR).join(INDEX), index).unwrap();
        for (name, body) in lists {
            std::fs::write(seed.join(DIR).join(name), body).unwrap();
        }
        let ids = load(&seed).iter().map(|b| b.id().to_string()).collect();
        std::fs::remove_dir_all(seed).unwrap();
        ids
    }

    #[test]
    fn other_suffixes_are_another_catalog() {
        let cfg = crate::slugs::tests::cfg();
        let bold = SlugCatalog {
            only_suffixes: vec!["-bold".into()],
            ..cfg.clone()
        };
        assert_ne!(definition(&cfg), definition(&bold));
    }

    #[test]
    fn a_seed_without_lists_has_no_catalogs() {
        assert!(load(&std::env::temp_dir().join("favicons-no-such-seed")).is_empty());
    }

    #[test]
    fn skips_only_the_catalogs_with_a_bad_list() {
        let ids = ["good", "missing", "other", "empty", "twice", "path", "torn"];
        let index = format!("[{}]", ids.map(info).join(","));
        let lists = [
            ("good.json", list("good", &["a", "b-2"])),
            ("other.json", list("good", &["a"])),
            ("empty.json", list("empty", &[])),
            ("twice.json", list("twice", &["a", "a"])),
            ("path.json", list("path", &["../../etc/passwd"])),
            ("torn.json", list("torn", &["a"])[..20].to_string()),
        ];
        assert_eq!(loaded(&index, &lists), ["good"]);
    }

    #[test]
    fn refuses_an_index_with_bad_ids() {
        let lists = [("good.json", list("good", &["a"]))];
        assert_eq!(loaded(&format!("[{}]", info("good")), &lists), ["good"]);
        for bad in ["../good", "", "Good", "good"] {
            let index = format!("[{},{}]", info("good"), info(bad));
            assert!(loaded(&index, &lists).is_empty(), "{bad:?}");
        }
        let many: Vec<_> = (0..=MAX_CATALOGS).map(|i| info(&format!("c{i}"))).collect();
        assert!(loaded(&format!("[{}]", many.join(",")), &lists).is_empty());
        let huge = " ".repeat(MAX_INDEX_BYTES as usize) + "[]";
        assert!(loaded(&huge, &lists).is_empty());
    }
}
