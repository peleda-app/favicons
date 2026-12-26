# Studio page

The Studio: type a site, look at its icon in every style, and copy the code. One Preact source, two builds:

| Build                | Output                                                       | Where it runs                                                                                                     |
| -------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `bun run build`      | `dist/`: one self-contained, precompressed HTML file         | Embedded in the server binary by `build.rs`, shown to browsers at `/`, with that server's own address in the code |
| `bun run build:site` | `dist-site/`: `index.html` with its styles and script inside | favicons.page                                                                                                     |

```bash
mise run web        # build dist/, then `cargo run` serves it
mise run web-check  # format, types, tests and both builds
cd web && bun run dev       # the self-hosted page
cd web && bun run dev:site  # favicons.page
```

Both rebuild on every change; reload the page to see it. `dev` forwards API calls to a favicons server (`FAVICONS_API`, favicons.page by default). `dev:site` talks to favicons.page, like the real site, unless `FAVICONS_API` is set. `FAVICONS_STATS` replaces the address of the published counters.

## Layout

- `src/` is the page both builds share. It never imports from `site/`.
- `site/` is what only favicons.page has: the header links with the star count, the served counter, and the document head. It fills the slots of `StudioProps` (`homeHref`, `links`, `marquee`, `footer`).
- `scripts/` has the two builds (`build.ts`, `site.tsx`) on shared helpers (`bundle.ts`).
- React's API comes from Preact through the `react` and `react-dom` aliases in `package.json`.
- Licenses of what ends up in the page are in `licenses/` and in [NOTICE](../NOTICE).

## Fonts

The pages and the documentation load no fonts and use the ones of the system.

## Outgoing links

The GitHub and sponsor links say which edition they were clicked in: `utm_source` is `favicons-page`, `favicons-self-hosted` or `favicons-docs`. They never carry the address of the server. The sponsor link repeats it as `metadata_source`, which GitHub puts into the export of sponsorship transactions.

On favicons.page the sponsor link goes through `https://stats.favicons.page/favicons/go/sponsor`, which counts the click and redirects to GitHub. The page of a self-hosted server links to GitHub directly, so nobody's own server sends its visitors through ours.

## The self-hosted page

- It only ever talks to the server it came from. A test fails on any other origin, and the content security policy blocks it.
- `scripts/build.ts` fails when the page grows over 64 KB of brotli.
- `src/reset.css` replaces Tailwind's preflight and covers only the elements the pages use; a test fails when a component brings one it does not cover. The bundle also drops Tailwind's `@property` fallback, which only browsers too old for the page need.
- The build inlines the script and writes its SHA-256 next to it, which the server puts into the policy instead of `'unsafe-inline'`.

## favicons.page

- The page is one prerendered file: styles in the head, the script at the end of the body, no preloads. The icon comes from the API, like any other. `scripts/site.tsx` fails when it grows over 72 KB of brotli.
- The first render patches the prerendered elements in place, so it must not depend on the address, storage or random values; those are read in effects.
- The server serves the build at `/` when `server.site_dir` points at `dist-site/`. Its policy allows the inline script by hash, and requests and pictures from the server itself and stats.favicons.page only.
- The served count and the stars both come from `https://stats.favicons.page/favicons/stats.json`, asked for once and again every 10 minutes while the tab is visible. On an error or an unknown `version` the page shows no numbers: the counter and the star count are left out. The strip of icons above the number reuses pictures the list has already loaded.
- "More projects" at the bottom of the right panel (`site/more-projects.tsx`), fixed there on wide screens, comes from `https://stats.favicons.page/projects.json`, asked for once and shown in a random order on every load. An icon that fails is loaded again after 2 and 10 seconds, then the first letter of the title stands in. A card with a wrong field is skipped, and without cards the block is not there. The card of this project is `.birdcount/project.yaml`. To see the block while developing, point `FAVICONS_PROJECTS` at a folder with a `projects.json` and its icons.
- `docs/` holds the documentation pages, built into `dist-site/docs/` from the Markdown in the repository's `docs/`. They have no framework in the browser; see [docs/DECISIONS.md](../docs/DECISIONS.md).
- The catalog picker (`src/blocks/catalog-picker.tsx`) shows four sample icons per catalog, picked at random on every load from its well-known ones (`popularSlugs`), or from the whole catalog when it has too few of those. The other catalogs' lists are only fetched when the picker is first opened.

## Canvas

A server without catalogs shows an offer to add them instead of an empty list (`src/blocks/catalogs-offer.tsx`), but only in the embedded page. Its icons, `src/catalog-icons.svg`, come from the Simple Icons catalog (CC0) as this server draws them, and are built into the page, because such a server has none to serve.

A small note with a random line hides above every tile (`src/blocks/tile-note.tsx`). It takes less than one physical pixel at 100% even on 3x screens, shows its picture from 200%, clears up by 400%, is hidden from screen readers until 1000% and reaches its real size at 4500%. The picture, `src/squint.svg`, is a cartoon redraw of the "squinting at a tiny note" meme, made for this project with a language model.

The Studio canvas shows every variant of the current icon at once on desktop (`>= lg`): one group per shape in three columns (superellipse, circle and no plate on top, rounded and square below), opening on the color auto superellipse, a row per style (color, mono) and a column per theme (auto, light, dark; a bare icon has one tile for any theme). On narrow screens (`< lg`), the pan/zoom board and zoom controls are hidden in favour of a single centred preview (`IconPreview`) of the active variant right above the inspector's shape, style and theme switchers. Each tile is a frame like the single-variant canvas had: light and dark tiles sit on their ground with the site name, auto and bare tiles on a checkerboard showing the version for the visitor’s system theme. The selected tile gets an accent outline. The board costs eighteen image requests per icon, since auto tiles reuse the pinned URLs. Clicking a tile selects it in the settings panel, and choosing shape, style or theme in the panel selects the matching tile and pans to it smoothly when it is off screen. Drag or scroll to pan; pinch, Ctrl or ⌘ plus scroll, or the +/−/fit buttons zoom (70% minimum, 4500% maximum). Over-zooming below 70% or panning/scrolling past the edges stretches elastically and smoothly springs back once the gesture stops, until the scale is back to 70% and at least 60% of one icon tile is visible in the viewport. When fitting the board onto a viewport where the 70% floor still overflows an axis, `fitView` anchors that axis to the top-left padding (below the canvas heading) instead of centring the oversized board and forcing `revealView` to centre the first tile. The combination list is `src/lib/studio-grid.ts`, the pan, zoom and reveal math is `src/lib/canvas-view.ts`, and the state hook is `src/data/canvas-view.ts`.

The Studio state lives in the URL fragment as the icon's API path, unencoded: `#/color/discord.com/superellipse/dark`, `#/mono/github.com/rounded`, `#/mono/selfhst/jellyfin`, `#/color/github.com` for a bare icon. The default state leaves the fragment empty. Parsing is in `src/data/query.ts`.

## Downloads

Every tile has an SVG download button next to its title; explicit light, dark and bare tiles also offer PNG, and WebP when the browser's canvas really encodes it (`canvas.toBlob('image/webp')` must return a `image/webp` blob; Safari before 17 returns PNG and gets no WebP button). Plated auto tiles offer SVG only, because rasters cannot follow the system theme and the pinned light and dark tiles already sit beside them; in the inspector, PNG, WebP and the raster size picker stay disabled with a hint while an auto tile is selected, and bare mono downloads both explicit light and dark rasters. A size picker in the inspector sets the raster resolution for single-file downloads (16, 32, 48, 64, 128, 180, 192, 256 or 512 px, default 512 px). Downloads and tiles tint bare mono icons with the same `tintOf` in `src/lib/studio.ts`, so a download matches its tile; plated and bare colour icons come from the server unchanged. Every raster is rendered from the vector SVG sized to the target dimensions (`sizeSvg` in `src/lib/compose-svg.ts`), never downscaled from 512 px, so small sizes stay crisp.

WebP is encoded at quality 1, which Chromium and Firefox treat as lossless. Measured with libwebp on 512 px Studio rasters: a plated icon is 4.1 KB as PNG, 1.1 KB as lossless WebP and 4.6 KB at q90; a circle with a detailed colour glyph is 25 KB as PNG, 5.4 KB lossless and 11.8 KB at q90. Flat icons compress better without loss, so lossy WebP would be larger and blurrier.

"Download all (.zip)" builds one archive in the browser: every tile as SVG (including auto SVGs, which follow `prefers-color-scheme`), plus explicit light, dark and bare colour rasters in PNG (and WebP when supported) at 16, 32, 48, 64, 128, 180, 192, 256 and 512 px laid out by size folder (`png/32/…`, `webp/180/…`) with no auto raster duplicates, plus `README.md` (sizes, files with source URLs, palette, usage) and `LICENSE.md`. The licence text never claims a licence favicons.page does not have: a catalog icon gets its catalog name, the SPDX id from `X-Icon-License` (or the catalog's licence from `/catalogs.json`) and the catalog attribution, plus a trademark note; a site favicon is stated to belong to the site owner with no rights granted; the rendering software is named as MIT. The inspector's Response section also displays `X-Icon-License` as `license` whenever the API sends it. The writer is `src/lib/zip.ts` (about 150 lines, STORE plus deflate through the browser's `CompressionStream`, fixed DOS date, UTF-8 names), so no dependency was added. Contents are `src/lib/bundle.ts`, the build is `buildBundle` in `src/data/download.ts`.

## Export

Export snippets are generated by `src/lib/export-snippets.ts` from three choices that follow the selected tile:

- Target: HTML, CSS, Markdown, React, Vue, Svelte, web component, JavaScript, curl.
- Source: hosted (the favicons.page URL, stays current) or offline (the SVG embedded as a data URI, no request at all). HTML and CSS offer both; Markdown offers only hosted: one image link to favicons.page, never an embedded copy, inline HTML or CSS, and for bare mono icons, which an image link cannot tint, it links the plain `/mono/` icon and the panel says the tint is left out; React, Vue, Svelte, the web component and JavaScript always load the icon at runtime through the `favicons.page` npm client, and curl fetches the URL, so Offline is shown disabled.
- CSS mode: icon (one self-contained `background-image` rule when the API serves the finished picture; for a tinted bare mono icon a shared `::after` rule draws the icon and the per-icon rule sets its colour, with `light-dark()` for auto themes) or mask (the bare mono glyph as `mask-image`, painted with `currentColor` or the palette mono colour through `--favicons-ink`).

The list, the welcome rows and the strip under the panel show the server's placeholder while an icon is still queued and swap in the real one when it is ready (`src/data/settled-icons.tsx`); the tiles wait for the first answer before they load their pictures.

Whenever the API URL already gives the final picture (square, rounded, superellipse and circle plates in every style and theme, and the bare colour icon), every hosted snippet is that picture and nothing more: one `<img>` in HTML, one image link in Markdown, one CSS rule, and a client component with the matching `shape` and `theme` props and no extra CSS. Only what the API does not serve, bare mono icons tinted from the palette, gets composed in CSS. HTML and CSS never use inline styles: shared CSS where it is needed (`.favicons` for composed icons, `.favicons-mask`, `.favicons-tint`) plus one rule per icon named `.favicons--<slug>`, where the slug is the punycode domain or `catalog-slug` lowercased with every other run of characters turned into one hyphen (`discord.com` → `favicons--discord-com`, `selfhst/jellyfin` → `favicons--selfhst-jellyfin`), at most 64 characters, and `icon` when nothing is left. A plain hosted or offline image in HTML stays a single `<img>`. Framework snippets for a bare mono icon wrap the client's image in a `.favicons-tint` span with its own CSS file. The SVG for offline snippets is fetched on demand and cached (16 entries).

Where the source came from and why it lives here: [docs/DECISIONS.md](../docs/DECISIONS.md).
