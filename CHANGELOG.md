# Changelog

What changed for people who use or host favicons. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The npm client has [its own](clients/js/CHANGELOG.md).

## [Unreleased]

### Added

- `favicons prerender` tries failed downloads again. `--previous DIR` takes icons that cannot be downloaded from an older pack, and `--reuse` takes all unchanged ones from it.

## [2.8.0] - 2026-12-27

### Changed

- "Website icons" has no right panel any more, so the canvas takes the whole width. A bar at the bottom belongs to the selected icon: copy the link, get the code, open it in the editor, export it. On phones it stays at the bottom of the screen, and the switches of shape, style and theme stay under the icon.
- The code for HTML, CSS, React and the others is in the export window, on the "Code" tab, for whichever icon you pick there.
- The icon sets for websites, phones and desktops are buttons next to the previews. Their window also tells when an icon is hard to see or was traced.
- "Website icons" and "Create icon" show the same previews on the canvas, above the icons: macOS, Windows, Linux, iPhone and Android with their dark and themed looks, and light and dark browser tabs. On narrow screens they are a row above the icon that scrolls sideways.
- Files are exported from a window. "Export" next to a tile opens it with that icon picked. In "Create icon" it opens from the panel, and on phones and touch screens from a button that floats at the bottom right. Take one icon or all of them, in several formats and sizes at once. One file is saved as it is, several come as a `.zip`.
- PNG and WebP of an icon that follows the theme come as a light and a dark file. Before, you had to pick Light or Dark first.
- The zoom buttons stop at 100%, where the previews have their real size.
- The canvas of "Create icon" can be moved and zoomed like the one of "Website icons". It opens with your icon in the middle and the previews above it, and "Safe zone" is on. Its dashes are black or white, whichever is easier to see on the colours below.
- In the CSS code the picture is the last line of its rule. Embedded SVG is long, and the colour and the note about your own plate were easy to miss below it.
- The palette and the server's answer are next to "Circle", and "No plate" is below them.
- "More projects" on favicons.page is on the canvas, above "Details". Phones show neither it nor the number of served icons.
- The docs and the blog have a "Back to Studio" button next to the logo and show the number of stars on GitHub, and the docs end their menu with the sponsor link. Articles end with a short note about supporting the project.
- The heading on the canvas fades out when the icons move under it, and comes back when there is room for it.
- The editor has one "Export" list in its panel: website, mobile, desktop and a single picture. A click opens the window of that export, so there is no set to choose first.
- The left panel of "Create icon" ends with the sponsor link, like the one of "Website icons".

## [2.7.0] - 2026-12-27

### Changed

- The palette and the server's answer are on the canvas, under "No plate", instead of the right panel. "Details" in the panel moves the canvas there, and a click on a colour copies it.
- The button of an icon set opens a window with its settings, files and code first, and the download starts from there. "Setup guide" is gone, because it opened the same window.
- The window keeps its height when you switch between `index.html` and `site.webmanifest`.

## [2.6.0] - 2026-12-27

### Added

- `favicons_sites_retries_total` counts how many background fetches of [listed sites](docs/self-hosting/sites.md) were for sites without a usable answer the last time.

### Fixed

- After a restart, sites of `sites.lists` that had failed before no longer hold up the ones that were never fetched. The server reads the dates of all listed sites from the cache first, so `favicons_sites` is right again within minutes, and gives failed sites at most one worker and one fetch in eight while others wait.
- Icons of listed sites are refreshed during the first pass too, not only after it.

## [2.5.0] - 2026-12-27

### Added

- [`window.favicons`](docs/guide/agents.md) in the Studio: AI agents and scripts open, edit and export icons with calls instead of screenshots and clicks. `/llms.txt` explains it.

### Fixed

- The "Web component" code loads version 1 of the client instead of 0, which has no circle and square.

## [2.4.0] - 2026-12-27

### Added

- [Lists of the most popular websites](docs/self-hosting/sites.md#the-most-popular-sites) in ten sizes, from 100 to 1,000,000.
- [A blog](https://favicons.page/blog/) about favicon formats, APIs and security, on favicons.page only. `favicons_blog_views_total` counts its readers.
- "Open in editor" in the Studio takes the icon of any website into "Create icon", to change its colours, size and background. It works with `create.enabled` off too.
- "Create icon" can rotate the icon.
- Downloading an icon set shows its files, the code for your site or app and where everything goes.
- "Export" starts with the link to the icon.
- `X-Icon-Tile`: the size of an icon with its own background on a plate, and its colour when the drawing is cut out.

### Changed

- The right panel of the Studio is shorter: look, icon set, export and download, with the palette and the server's answer in "Details".
- The header links only to the docs, the blog and GitHub.
- The HTML of "Create icon" has `sizes="any"` on the SVG, so Chrome on Android takes it instead of the small ICO.
- Sites that resolve to the Azure platform address `168.63.129.16` are refused like private addresses.
- `top-100k.txt` is sorted by name instead of popularity. Put `top-1k.txt` in front of it to fetch the most popular sites first.

### Removed

- The "Colors" section for websites; colours are changed in the editor. Links with colours of the old section open the plain icon.

### Fixed

- The right panel of favicons.page no longer scrolls sideways when "More projects" shows star counts.

## [2.3.0] - 2026-12-26

### Added

- [`sites.lists`](docs/self-hosting/sites.md) and `sites.domains`: the server downloads the icons of these websites in the background and refreshes them before they expire. Lists are text files or addresses. The speed is limited and visitors go first.
- A list of the 100,000 most popular websites, updated every week in the [`lists` branch](https://github.com/peleda-app/favicons/tree/lists).
- `favicons --check-config` also reads the local lists and names the lines that are not a domain.
- `favicons_sites` and `favicons_sites_fetched_total` show how far the server is with the lists.

### Changed

- "Create icon" shows more icons of a set by itself when you scroll to the end.

## [2.2.0] - 2026-12-26

### Added

- The Studio makes a ready icon set from any variant: `favicon.ico`, SVG, PNG, a web manifest and the HTML for a website; an Xcode icon set with dark and tinted looks and Android adaptive and themed icons; `.icns`, `.ico` and PNG for desktop apps, with the settings for Tauri and Electron. Everything is made in the browser.
- The Studio can recolour an icon: your own colour for a mono icon and your own plate, plain or a gradient, for each theme. They go into downloads, icon sets and embedded code, and into the address, so a link shows the same icon.
- "Create icon" in the Studio: pick an icon from a set or upload your own SVG or picture, change its colours, size, place and background, and download it as an icon set for a website, phones or desktop apps. It is off by default; `FAVICONS_CREATE__ENABLED=true` turns it on. Uploaded files are cleaned in the sandbox and not stored.
- `/llms.txt` teaches AI assistants to make an icon: they pick a symbol and colours and answer with a link to the Studio.
- A guide to [getting the favicon of any website](https://favicons.page/docs/guide/get-favicon) from HTML, JavaScript, Python and curl.
- The `catalogs` image has two more catalogs: Phosphor (Fill, Duotone and Bold) and Lucide.
- `only_suffixes` for a catalog keeps only the slugs that end in one of them.
- `favicons_create_total` counts uploaded files by result.
- `X-Icon-Cutout` and `X-Icon-Mono-Cutout`: how a plate shows a tile with the drawing cut out of it.

### Changed

- `/favicon.ico` is a real icon file of 16, 32 and 48 px instead of a redirect to an SVG, so search engines and other programs that cannot read SVG show it.
- A separate render server that cannot start a worker logs it, instead of reporting the image as broken.
- The page and the documentation of favicons.page describe themselves better to search engines.

## [2.1.1] - 2026-12-26

### Changed

- favicons.page shows the other projects in a random order each time it is opened.

### Fixed

- favicons.page loads the icon of a project again when it fails, instead of showing a letter until the page is reloaded.

## [2.1.0] - 2026-12-26

### Added

- Post-quantum key exchange (`X25519MLKEM768`) in the built-in HTTPS, encrypted DNS, object storage, and downloads of catalogs and blocklists. Sides that do not support it still connect with `X25519`. Requests to sites for their icons use it only when the site asks for it, because some bot protection refuses clients that offer it first. Stored certificates and Let's Encrypt accounts keep working.

### Changed

- Building from source and `cargo install favicons` need Rust 1.95 or newer. Images and release binaries are not affected.

## [2.0.0] - 2026-12-26

### Upgrading from 1.5

For most setups nothing has to change in the config, and the cache volume and the icon addresses stay as they are. Go through the points that fit your setup.

**You use the `favicons.page` image.** It has a new name:

```diff
- image: ghcr.io/peleda-app/favicons.page:latest
+ image: ghcr.io/peleda-app/favicons:catalogs
```

The old name gets updates until 31 March 2027.

If your config has `[[catalogs]]` entries copied from ours, or `seed = "/catalogs"`, you can delete them: the image has both built in. Entries you leave there do no harm. A `seed` in the config file that points at a bundle of your own no longer counts, because the image sets that option itself: use `FAVICONS_CACHE__SEED=/my-bundle`, or the `latest` image.

The image no longer brings icons of 100,000 popular sites. A site is fetched on its first request, and a private request for a site that is not in your cache yet gets the generated icon.

**You use `latest`.** It works as before. For the ready-made catalogs change the tag to `catalogs`. Then `[[catalogs]]` and `FAVICONS_CATALOGS` add to the 17 built-in ones instead of being the whole list. To run that image without them, set `FAVICONS_CACHE__SEED=` to nothing.

**A browser that opens `/` now gets the Studio** instead of JSON. Other clients still get the JSON; send `Accept: application/json` to be sure. If a CDN caches everything, leave `/` out, because its answer depends on `Accept`.

**Your icons are for mail.** Two defaults changed: subdomains are fetched, and new domains are no longer refused. A sender could use either to see who opened a message. Bring the old behaviour back:

```toml
[policy]
subdomains = false
min_domain_age_days = 30
```

**A CDN is in front.** Redirects from subdomains to their domain are kept for up to a year; purge them if you want the new icons of subdomains. Shapes and colours of plated icons changed, and a CDN keeps the old ones for up to 30 days. Purge `/color/` and `/mono/` to see the new ones at once.

**You prerender catalogs yourself.** Run `favicons prerender` again into the same folder and pack it again. It adds a `lists/` folder; copy it into `cache.seed`, next to the `.pack` file, and the server no longer downloads those catalogs. Without `lists/` the bundle works as before, with your `[[catalogs]]`.

**You used `favicons prerender-domains`.** The command is gone. Remove it from your scripts. Site icons in a bundle you made with it are now ordinary cache entries: they expire after `cache.ttl_secs`, are fetched again from the site, and a copy in the working cache wins over them. To keep an icon fixed, put it into `overrides.dir`.

**You watch the metrics.** A failed refresh that kept the old icon moved from `favicons_fetch_ok_total` to the failures, so an alert on the failure rate may need a new threshold.

### Added

- Subdomains have icons of their own: `/color/docs.github.com` no longer redirects to `github.com`. One without an icon gets that of its domain. `policy.subdomains = false` brings the redirect back.
- The Studio is back in the server: browsers that open `/` can look a site up, compare every variant and copy the code. It loads nothing from other hosts ([#9](https://github.com/peleda-app/favicons/issues/9)).
- A server without catalogs shows in the Studio how to add them.
- `square` and `circle` plates, next to `rounded` and `superellipse`.
- Your own icons: files in `overrides.dir` replace what a site serves, subdomains and local names included.
- `X-Icon-Offset` and `X-Icon-Mono-Offset`: how far to move an icon so that it looks centred.
- Metrics: answers by kind and visitor type, histograms of response and fetch stage times, where icons come from, and why fetches fail. See [Health and metrics](https://github.com/peleda-app/favicons/blob/main/docs/self-hosting/metrics.md).
- `server.site_dir` serves a build of the favicons.page site at `/` and its documentation at `/docs/`; `[page_metrics]` counts its views by names from your own lists.
- `/.well-known/api-catalog` ([RFC 9727](https://www.rfc-editor.org/rfc/rfc9727)) links to the API description, the docs, the license and the sponsor page. The JSON at `/` names the author and the sponsor page too.
- The `favicons:catalogs` image: the newest release with 17 icon catalogs inside, for amd64 and arm64. It needs no configuration and downloads nothing for them. It is updated with releases and whenever the catalogs have new icons, and is now the recommended image; `latest` stays the small one without catalogs.
- `[[catalogs]]` add to the catalogs of the image. One with the same `id` replaces the built-in catalog.
- `/favicon.ico` redirects to the server's own icon.
- Pages and the `Link` header of `/` point agents to `llms.txt`, `openapi.json` and the API catalog. The Studio links to them and to the npm package.
- The Studio shows `X-Icon-Offset`, and its examples for a bare icon tell how to centre it on your own plate.
- favicons.page shows other projects of the author at the bottom of the right panel.
- Documentation at [favicons.page/docs](https://favicons.page/docs/), built from this repository.

### Changed

- Bots may fetch and index everything, icons included: `robots.txt` has no `Disallow`, and icons no longer carry `X-Robots-Tag: noindex`.
- New domains are fetched too: `policy.min_domain_age_days` is now `0` (off) instead of `30`.
- Plated icons are centred by weight instead of by outline.
- An icon that is a tile of one colour gives that colour to its plate, and holes in it stay visible.
- A `404` for an unknown style, shape, catalog or icon is cached for 5 minutes in browsers and 10 in CDNs instead of never. `[http_cache.not_found]` changes that.
- The JSON at `/` is no longer cached, because browsers get a page at the same address.

### Deprecated

- The `ghcr.io/peleda-app/favicons.page` image is now `ghcr.io/peleda-app/favicons:catalogs`. The old name gets updates until 31 March 2027, with a notice at start and on its start page. See [how to move](https://github.com/peleda-app/favicons/blob/main/docs/self-hosting/install.md#moving-from-the-faviconspage-image).

### Fixed

- A link to `/` with a query string, such as `/?utm_source=x`, opens the page in browsers instead of JSON.
- Catalogs that are in `cache.seed` no longer keep a second copy of their icons in memory when `cache.storage` is not set.
- Reading a large catalog list no longer holds up requests.
- A failed refresh that kept the old icon was counted in `favicons_fetch_ok_total`; it now counts as the failure it was.

### Security

- Dependencies are up to date, among them `serde_json` with fixes for three advisories.

### Removed

- Prerendered icons of the 100,000 most popular sites, with the `prerender-domains` command. Icon catalogs are prerendered as before.

## [1.5.1] - 2026-12-05

### Changed

- The `latest` image tag points at the newest release; the main branch has its own `main` tag.

## [1.5.0] - 2026-12-05

### Added

- Every list option can be set with numbered environment variables, such as `FAVICONS_DNS__SERVERS__0`.

### Changed

- Private entries of the Public Suffix List count as public suffixes, so `someone.github.io` has its own icon. `policy.collapse_private_suffixes` brings the old behaviour back.

## [1.4.0] - 2026-12-01

### Added

- Private requests, by header or by host: answered from the cache only, the site is never contacted.
- Catalogs can be configured with environment variables.
- `/.well-known/security.txt`.

### Changed

- The server answers the API only; the website moved to its own project.

### Fixed

- Monochrome icons keep coloured parts, light glyphs, fading shapes and dark outlines, and drop rounded tile plates.
- Icons waiting for a new render are cached for a short time only.
- A stored certificate that misses a configured domain is issued again.
- Plain HTTP redirects keep a configured host.

## [1.3.0] - 2026-11-22

### Added

- The [`favicons.page`](https://www.npmjs.com/package/favicons.page) npm client.
- Seed packs: prerendered icons in one indexed file.
- SVGs that can be inlined into one page without clashing and follow the system theme.
- Monochrome masks keep distinct parts of a logo as shades.

### Changed

- The cache layout is `v4`; older layouts are removed at start.

## [1.2.1] - 2026-11-21

### Added

- Plates follow the system theme when the address names none.

### Changed

- Higher default rate limits: 1000 requests per second per subnet.

### Fixed

- Raster icons that trace into too large an SVG are traced more coarsely.

## [1.2.0] - 2026-11-21

### Added

- The `favicons.page` image with every catalog prerendered, and images on Docker Hub.

## [1.1.0] - 2026-11-21

### Added

- Iconify catalogs, and catalogs prerendered into an image.
- The number of served icons at `/stats`.
- Cached icons cost a fraction of a rate limit token.

### Fixed

- Requests from another favicons server get cached icons only.
- Placeholder icons of upstream providers are skipped.

## [1.0.0] - 2026-11-21

### Added

- Icon catalogs with every variant, plates by shape and theme.

### Changed

- Fallbacks that may soon be replaced by a real icon are cached for a short time only.

[Unreleased]: https://github.com/peleda-app/favicons/compare/v2.5.0...HEAD
[2.5.0]: https://github.com/peleda-app/favicons/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/peleda-app/favicons/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/peleda-app/favicons/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/peleda-app/favicons/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/peleda-app/favicons/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/peleda-app/favicons/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/peleda-app/favicons/compare/v1.5.1...v2.0.0
[1.5.1]: https://github.com/peleda-app/favicons/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/peleda-app/favicons/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/peleda-app/favicons/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/peleda-app/favicons/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/peleda-app/favicons/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/peleda-app/favicons/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/peleda-app/favicons/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/peleda-app/favicons/compare/v0.1.1...v1.0.0
