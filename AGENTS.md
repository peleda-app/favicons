# Agent guide

Read [docs/RULES.md](docs/RULES.md) first: the rules of every repository of the workspace, synced from dojo. Then [README.md](README.md) and [docs/README.md](docs/README.md); the security model is in [docs/security/model.md](docs/security/model.md).

favicons is a privacy-first website icon service: it fetches a site's HTML, manifest and icons, turns them into a clean, sandboxed SVG with light and dark theme colours, and serves it over HTTP at favicons.page. Every fetched byte is treated as hostile: decoders run in a sandboxed worker and outbound requests are guarded against SSRF and read receipts. Open source under MIT, published on crates.io and as container images.

Status: in production at favicons.page as one Rust binary crate (`src/`), with a JavaScript client in `clients/js`. Run `mise run check` before considering a change done.

## Layout

- `src/`: the single binary crate (server, fetcher, render sandbox, catalogs)
- `fuzz/`: fuzz targets for every decoder of untrusted input; they compile `src/` modules through `fuzz/fuzz_targets/modules.rs` (see [docs/DECISIONS.md](docs/DECISIONS.md)); `mise run fuzz -- all 30` runs them
- `clients/js`: the npm client `favicons.page`
- `site/`: `robots.txt`, `llms.txt`, `sitemap.xml` and the icon of favicons.page, embedded in the binary
- `web/`: the Studio page (Preact, built with bun). `mise run web` builds the page that `build.rs` embeds when `web/dist` exists; `bun run build:site` builds favicons.page from the same source plus `web/site/` and `web/docs/`, which `src/` never imports but serves from `server.site_dir`
- `lists/`: builds the list of popular sites that `.github/workflows/lists.yml` publishes in the `lists` branch
- `catalogs/`, `compare/`, `loadtest/`: catalog builders, comparison and load scripts. `.birdcount/` holds the SVG templates of the README banner and the social picture, and the card of this project for "More projects" on other sites; [birdcount](https://github.com/kriakiku/birdcount) fills in the numbers and serves them at stats.favicons.page
- `docs/`: the documentation, plain Markdown. `web/docs/` turns it into the HTML pages of favicons.page/docs during `bun run build:site`; the server reads them from `docs/` in `server.site_dir`. The menu comes from the lists in `docs/README.md`, so a new page is added there; a dead link or a missing page fails the build. Top-level files other than `README.md` are not published. `mise run docs` serves it

## Rules for this repository

- Fetched HTML, manifests, SVG and raster icons are untrusted. They are parsed only inside the render worker (`src/sandbox.rs`): a separate process under rlimits, and under seccomp on Linux. The parent revalidates every worker response (`decode_vector`, `decode_page`, `decode_palette`) as if the worker were compromised.
- `robots.txt`, `sitemap.xml` and `llms.txt` in `site/` stay; they are part of the public service.
- A change to rendering output bumps `MONO_REVISION` in `src/render.rs` or `REVISION` in `src/palette.rs`, which the server uses to refresh cached icons made by older code.
- A change that users or operators notice adds a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md), or in `clients/js/CHANGELOG.md` for the npm client. A release renames that section to its version and date.
- Metric labels come only from fixed lists in `src/metrics.rs` or from the configuration, never from a request (SEC-3).
