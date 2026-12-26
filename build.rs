//! Embeds the built Studio page (`web/dist`) when it is there.

use std::path::{Path, PathBuf};
use std::{env, fs};

const FILES: [(&str, &str); 2] = [("html_br", "index.html.br"), ("html_gz", "index.html.gz")];

fn main() {
    let root = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR"));
    let dist = root.join("web/dist");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=REQUIRE_STUDIO");
    if let Some(watched) = [&dist, &root.join("web")].into_iter().find(|p| p.exists()) {
        println!("cargo:rerun-if-changed={}", watched.display());
    }

    let studio = embed(&dist);
    let required = env::var("REQUIRE_STUDIO").is_ok_and(|v| v == "1");
    assert!(
        studio.is_some() || !required,
        "REQUIRE_STUDIO is set but web/dist is missing or incomplete; run `mise run web`"
    );
    let studio = studio.map_or("None".into(), |s| format!("Some({s})"));
    fs::write(out.join("studio.rs"), studio).expect("writing studio.rs");
}

fn embed(dist: &Path) -> Option<String> {
    let mut fields = String::new();
    for (field, name) in FILES {
        let path = dist.join(name);
        if !path.is_file() {
            return None;
        }
        fields.push_str(&format!("{field}: include_bytes!({path:?}), "));
    }
    let hash = fs::read_to_string(dist.join("script.sha256")).ok()?;
    Some(format!(
        "Studio {{ {fields}script_sha256: {:?} }}",
        hash.trim()
    ))
}
