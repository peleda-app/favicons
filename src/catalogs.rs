use std::collections::HashSet;
use std::sync::Arc;

use bytes::Bytes;

use crate::baked::Baked;
use crate::config::SlugCatalog;
use crate::slugs::{Catalog, Summary};
use crate::store::Seeds;

pub enum Shown<'a> {
    Live(&'a Catalog),
    Baked(&'a Baked),
}

impl<'a> Shown<'a> {
    pub fn is_loaded(&self) -> bool {
        match self {
            Self::Live(c) => c.is_loaded(),
            Self::Baked(_) => true,
        }
    }

    pub fn contains(&self, slug: &str) -> bool {
        match self {
            Self::Live(c) => c.contains(slug),
            Self::Baked(b) => b.contains(slug),
        }
    }

    pub fn listing(&self) -> Bytes {
        match self {
            Self::Live(c) => c.listing(),
            Self::Baked(b) => b.listing(),
        }
    }

    fn summary(&self) -> Summary<'a> {
        match self {
            Self::Live(c) => c.summary(),
            Self::Baked(b) => b.summary(),
        }
    }
}

pub struct Catalogs {
    live: Vec<Arc<Catalog>>,
    baked: Vec<Baked>,
    replaced: HashSet<String>,
}

impl Catalogs {
    pub fn new(cfgs: &[SlugCatalog], mut baked: Vec<Baked>) -> Self {
        let live: Vec<Arc<Catalog>> = cfgs
            .iter()
            .filter(|c| !baked.iter().any(|b| b.is(c)))
            .cloned()
            .filter_map(Catalog::new)
            .map(Arc::new)
            .collect();
        let replaced: HashSet<String> = baked
            .extract_if(.., |b| live.iter().any(|c| c.id() == b.id()))
            .map(|b| b.id().to_string())
            .collect();
        Self {
            live,
            baked,
            replaced,
        }
    }

    pub fn get(&self, id: &str) -> Option<&Arc<Catalog>> {
        self.live.iter().find(|c| c.id() == id)
    }

    pub fn all(&self) -> &[Arc<Catalog>] {
        &self.live
    }

    pub fn seeds(&self) -> Seeds {
        Seeds {
            first: self.baked.iter().map(|b| b.id().to_string()).collect(),
            never: self.replaced.clone(),
        }
    }

    fn shown(&self) -> impl Iterator<Item = Shown<'_>> {
        let live = self.live.iter().map(|c| Shown::Live(c));
        live.chain(self.baked.iter().map(Shown::Baked))
    }

    pub fn find(&self, id: &str) -> Option<Shown<'_>> {
        self.shown().find(|c| c.summary().id == id)
    }

    pub fn ids(&self) -> Vec<String> {
        self.shown().map(|c| c.summary().id.to_string()).collect()
    }

    pub fn summaries(&self) -> Bytes {
        let list: Vec<Summary<'_>> = self.shown().map(|c| c.summary()).collect();
        Bytes::from(serde_json::to_vec(&list).unwrap_or_default())
    }
}
