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
- `site/` is what only favicons.page has: the header links with the star count, the served counter, and the document head. It fills the slots of `StudioProps` (`homeHref`, `links`, `marquee`, `sponsor`, `footer`, `boardEnd`).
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
- `scripts/build.ts` fails when the page grows over 128 KB of brotli.
- `src/reset.css` replaces Tailwind's preflight and covers only the elements the pages use; a test fails when a component brings one it does not cover. The bundle also drops Tailwind's `@property` fallback, which only browsers too old for the page need.
- The build inlines the script and writes its SHA-256 next to it, which the server puts into the policy instead of `'unsafe-inline'`.

## favicons.page

- The page is one prerendered file: styles in the head, the script at the end of the body, no preloads. The icon comes from the API, like any other. `scripts/site.tsx` fails when it grows over 128 KB of brotli.
- The first render patches the prerendered elements in place, so it must not depend on the address, storage or random values; those are read in effects.
- The server serves the build at `/` when `server.site_dir` points at `dist-site/`. Its policy allows the inline script by hash, and requests and pictures from the server itself and stats.favicons.page only.
- The served count and the stars both come from `https://stats.favicons.page/favicons/stats.json`, asked for once and again every 10 minutes while the tab is visible. On an error or an unknown `version` the page shows no numbers: the counter and the star count are left out. The strip of icons above the number reuses pictures the list has already loaded.
- "More projects" (`site/more-projects.tsx`) is on the canvas above "Details", as tiles with the title for a caption. Below `lg` there is no canvas, so the block is not there, and the served counter is hidden too. A self-hosted page has neither, and that corner of the canvas stays empty. The list comes from `https://stats.favicons.page/projects.json`, asked for once and shown in a random order on every load. An icon that fails is loaded again after 2 and 10 seconds, then the first letter of the title stands in. A card with a wrong field is skipped, and without cards the block is not there. The card of this project is `.birdcount/project.yaml`. To see the block while developing, point `FAVICONS_PROJECTS` at a folder with a `projects.json` and its icons.
- `docs/` holds the documentation pages, built into `dist-site/docs/` from the Markdown in the repository's `docs/`. The bar at the top is `docs/site-bar.tsx`, shared with the blog: it has a button back to the Studio next to the logo and the star count, which `docs/stars.ts` fills in from the same `stats.json`. The sponsor link ends the menu, and below `lg`, where the menu is folded, the page. An article of the blog ends with a quiet note about support instead (`SupportNote` in `blog/page.tsx`). They have no framework in the browser; see [docs/DECISIONS.md](../docs/DECISIONS.md).
- The catalog picker (`src/blocks/catalog-picker.tsx`) shows four sample icons per catalog, picked at random on every load from its well-known ones (`popularSlugs`), or from the whole catalog when it has too few of those. The other catalogs' lists are only fetched when the picker is first opened.

## Canvas

A server without catalogs shows an offer to add them instead of an empty list (`src/blocks/catalogs-offer.tsx`), but only in the embedded page. Its icons, `src/catalog-icons.svg`, come from the Simple Icons catalog (CC0) as this server draws them, and are built into the page, because such a server has none to serve.

A small note with a random line hides above every tile (`src/blocks/tile-note.tsx`). It takes less than one physical pixel at 100% even on 3x screens, shows its picture from 200%, clears up by 400%, is hidden from screen readers until 1000% and reaches its real size at 4500%. The picture, `src/squint.svg`, is a cartoon redraw of the "squinting at a tiny note" meme, made for this project with a language model.

The Studio canvas shows every variant of the current icon at once on desktop (`>= lg`): one group per shape in three columns (the previews on top, then superellipse, circle and the details, then rounded, square and no plate), opening on the color auto superellipse, a row per style (color, mono) and a column per theme (auto, light, dark; a bare icon has one tile for any theme). On narrow screens (`< lg`), the pan/zoom board and zoom controls are hidden in favour of a row of previews (`PreviewStrip`) and a single centred preview (`IconPreview`) of the active variant right above the shape, style and theme switchers. Each tile is a frame like the single-variant canvas had: light and dark tiles sit on their ground with the site name, auto and bare tiles on a checkerboard showing the version for the visitor’s system theme. The selected tile gets an accent outline. The board costs eighteen image requests per icon, since auto tiles reuse the pinned URLs. Clicking a tile selects it, and a selected tile that is off screen or under the bar at the bottom is panned into view (`inset` of `useCanvasView`). Drag or scroll to pan; pinch, Ctrl or ⌘ plus scroll, or the +/−/fit buttons zoom (70% minimum, 4500% maximum). Over-zooming below 70% or panning/scrolling past the edges stretches elastically and smoothly springs back once the gesture stops, until the scale is back to 70% and at least 60% of one icon tile is visible in the viewport. When fitting the board onto a viewport where the 70% floor still overflows an axis, `fitView` anchors that axis to the top-left padding (below the canvas heading) instead of centring the oversized board and forcing `revealView` to centre the first tile. The heading fades out while the board is under it (`covered` of `CanvasHeading`) and comes back when the top is free again. The combination list is `src/lib/studio-grid.ts`, the pan, zoom and reveal math is `src/lib/canvas-view.ts`, and the state hook is `src/data/canvas-view.ts`.

The Studio state lives in the URL fragment as the icon's API path, unencoded: `#/color/discord.com/superellipse/dark`, `#/mono/github.com/rounded`, `#/mono/selfhst/jellyfin`, `#/color/github.com` for a bare icon. The default state leaves the fragment empty. Parsing is in `src/data/query.ts`.

"Website icons" has no right panel on wide screens. What belongs to the selected icon is in a bar at the bottom of the canvas (`src/blocks/selection-bar.tsx`): copy the link, the code, the editor and the export. A failed download or a server that does not answer is reported above it. The palette and the server's answer are on the canvas in the cell above "No plate", at the size of two tiles; a click on a colour copies it. Below `lg` there is no board, so the switches of shape, style and theme, the icon sets and the details are under the icon, and the bar stays at the bottom of the screen. Colours are changed only in the editor, which keeps its panel.

## Downloads

A tile has an "Export" button next to its title on hover. It opens `src/blocks/export-dialog.tsx` with that icon picked; "Export" in the bar opens it with the selected one. The buttons next to the titles are hidden where there is no hover. The editor has a row in its panel, and below `lg` and on touch screens a floating "Export" at the bottom right (`FloatingExport`). Another icon can be picked in the dialog, or all of them. Formats and sizes are chips, so there can be several: 16, 32, 48, 64, 128, 180, 192, 256 and 512 px. WebP is offered when the browser's canvas really encodes it (`canvas.toBlob('image/webp')` must return a `image/webp` blob; Safari before 17 returns PNG and gets no WebP). One file is saved as it is, several are an archive with the files side by side (`exportFiles` in `src/lib/bundle.ts`, `exportIcon` in `src/data/download.ts`). Rasters cannot follow the system theme, so an auto tile and a bare mono icon give a light and a dark one. The editor has the same dialog for its one icon. Downloads and tiles tint bare mono icons with the same `tintOf` in `src/lib/studio.ts`, so a download matches its tile; plated and bare colour icons come from the server unchanged. Every raster is rendered from the vector SVG sized to the target dimensions (`sizeSvg` in `src/lib/compose-svg.ts`), never downscaled from 512 px, so small sizes stay crisp.

WebP is encoded at quality 1, which Chromium and Firefox treat as lossless. Measured with libwebp on 512 px Studio rasters: a plated icon is 4.1 KB as PNG, 1.1 KB as lossless WebP and 4.6 KB at q90; a circle with a detailed colour glyph is 25 KB as PNG, 5.4 KB lossless and 11.8 KB at q90. Flat icons compress better without loss, so lossy WebP would be larger and blurrier.

"All icons" builds one archive in the browser from the picked formats and sizes: every tile as SVG (including auto SVGs, which follow `prefers-color-scheme`), and explicit light, dark and bare colour rasters laid out by size folder (`png/32/…`, `webp/180/…`) with no auto raster duplicates, plus `README.md` (sizes, files with source URLs, palette, usage) and `LICENSE.md`. The licence text never claims a licence favicons.page does not have: a catalog icon gets its catalog name, the SPDX id from `X-Icon-License` (or the catalog's licence from `/catalogs.json`) and the catalog attribution, plus a trademark note; a site favicon is stated to belong to the site owner with no rights granted; the rendering software is named as MIT. The Response card also displays `X-Icon-License` as `license` whenever the API sends it. The writer is `src/lib/zip.ts` (about 150 lines, STORE plus deflate through the browser's `CompressionStream`, fixed DOS date, UTF-8 names), so no dependency was added. Contents are `src/lib/bundle.ts`, the build is `buildBundle` in `src/data/download.ts`.

## Icon set

An icon set is a ready set of files from the selected variant, made in the browser: for a website, for iOS and Android, and for macOS, Windows and Linux. In "Website icons" its buttons are at the right end of the titles of the previews, below `lg` under the icon; the editor lists them in its "Export" section (`ExportSection`), one row each, with the single picture as the last row. All of them open the same window (`useIconSet` in `src/blocks/icon-set.tsx`). The list of files is `src/lib/icon-set.ts`, the ICO, ICNS and opaque PNG writers are `src/lib/image-files.ts`, and `src/data/icon-set.ts` draws the pictures and packs them.

- The window is `src/blocks/icon-set-dialog.tsx`: the files, warnings about this icon, the name and folder for a website, and the code to paste. The download starts from there. The code follows the fields, the archive does not, so after a change the dialog asks for another download. All files with code lie in one grid cell and the others are hidden, so the dialog keeps its height when they are switched.
- The previews are in `src/blocks/icon-previews.tsx`. On desktop the canvas of both modes starts with a block of all of them: "Phones and browser" (phones, two to a column, and browser tabs) and "Desktop" (macOS, Windows, Linux). Both are a `VariantGroup`, so they stand right above "Superellipse" and "Circle" with the same columns, at about half the height of the icons; in the editor "Desktop" lies above "Phones and browser". Opening a set in the editor brings its group back into view behind the window, and zooms out when it does not fit. Below `lg` the same previews are one row above the icon that scrolls sideways (`PreviewStrip`); the panel never has them. Both canvases are `src/blocks/board-canvas.tsx`; in the editor the icon is under the block, and the view opens with the icon in the middle (`centerView` in `src/lib/canvas-view.ts`). In a low window it sits lower, so that the previews stay in view.
- "Open in editor" in the bar hands the icon with its look and name to "Create icon".
- Phones and macOS cut or draw the shape themselves, so iOS, `apple-touch-icon.png`, the maskable icon and Google Play get the square plate, and macOS the superellipse at 824 of 1024 px. The picked shape goes to the browser tab, Windows, Linux and Android before 8.
- An Android launcher never cuts the inner 66 dp of 108. The glyph is 43% wide, so its corners stay inside that circle; an icon with a background of its own covers the visible 72 dp instead. A gradient plate is a picture there, and runs over the visible part only. The maskable icon follows the same rule with its 80% circle.
- The App Store refuses icons with an alpha channel, and `canvas.toBlob` always writes one, so pictures with a background are written as RGB by `opaquePng`.
- Some brands have a white dark plate. Their dark iPhone icon and dark `theme-color` come from the mono plate. The editor has one colour per theme and keeps the white one.
- An automatic theme stays automatic only in `icon.svg`; pictures use the light plate.

## Create icon

The switch in the header opens the second mode, `src/create.tsx`. It asks `GET /create` first; when the server has the mode off, or is too old to know it, a notice says how to turn it on. The icon of a website needs nothing from `/create`, so it opens in any case, without sets and uploads.

- A project (`src/lib/create.ts`) is an icon, its colours for both themes, the plate, a size and a place in percent of the plate, and an angle. Without a size or place the icon sits where the server would put it. Dark follows light until it is changed.
- Only the Studio knows these colours. The server keeps drawing the site's own, because free colours in the address would give every icon endless variants and make its cache and a CDN useless.
- Everything is drawn in the browser by `customSvg` in `src/lib/custom-colors.ts`, so the canvas and the files are the same picture. `IconPalette.scale` is the size a person picked; the maskable and adaptive pictures shrink with it. One-colour layers use `monoScale`, so an icon that fills the plate keeps its margins there.
- The angle turns the bare icon before anything else sees it (`rotateSvg`, `rotatingFetcher`), so every file has it and the background stays straight. The icon shrinks to keep its corners inside its box, and the size makes up for that.
- `projectFromSite` turns a tile of the first mode into a project. Opened again without changes in the first mode, the editor goes on with the same project; Undo goes back to the one before it.
- A mono icon of a website with the drawing cut out is the plate itself: the background is the tile and the icon colour fills its holes. `X-Icon-Mono-Cutout` says where they are. Its size, angle and place are fixed. The colour version of such an icon keeps them: the background gets the colour of the tile, and `IconPalette.hole` paints the icon colour behind the holes.
- An icon from a set or a website is kept whole in the address (`#/create/phosphor/rocket-launch-fill?…`, `#/create/github.com?…`). An uploaded one is not, so its address is just `#/create`; it has a `localStorage` entry of its own, which only another upload or "Remove" replaces.
- An upload is served to the download code from memory under `/color/upload` and `/mono/upload` (`uploadFetcher`), so the icon sets need no second path.
- The browser redraws what the server would refuse: pictures over 1024 px or `max_bytes`, SVG over 256 KiB, and formats only the browser knows. JPEG is always redrawn, because the server ignores its rotation.
- Sets of brand logos are not offered: a logo of somebody else is not an icon for your app. One opens only from its own page or a link, with a note that it belongs to its owner.

## Page API

`src/data/agent-api.ts` puts `window.favicons` on the page for agents and scripts; [the guide](../docs/guide/agents.md) and `site/llms.txt` describe it. It moves the page by the address and by the same `change` the editor uses, so Undo and the drafts work, and builds files with the functions behind the buttons. `applyEdit` runs values through the parser of the address and compares what comes back, so there is one set of limits. A new option of the editor is added there and to both descriptions.

## Export

The code is the second tab of the export window (`src/blocks/site-export.tsx`), which "Code" in the bar opens. It follows the icon picked in the window and starts with the address of the picture. A single file can also be copied from the footer; several have a button each. When the browser refuses to copy the link, "Copy link" opens this tab, where it can be selected. Export snippets are generated by `src/lib/export-snippets.ts` from three choices:

- Target: HTML, CSS, Markdown, React, Vue, Svelte, web component, JavaScript, curl.
- Source: hosted (the favicons.page URL, stays current) or offline (the SVG embedded as a data URI, no request at all). HTML and CSS offer both; Markdown offers only hosted: one image link to favicons.page, never an embedded copy, inline HTML or CSS, and for bare mono icons, which an image link cannot tint, it links the plain `/mono/` icon and the window says the tint is left out; React, Vue, Svelte, the web component and JavaScript always load the icon at runtime through the `favicons.page` npm client, and curl fetches the URL, so the choice is not shown for them.
- CSS mode: icon (one self-contained `background-image` rule when the API serves the finished picture; for a tinted bare mono icon a shared `::after` rule draws the icon and the per-icon rule sets its colour, with `light-dark()` for auto themes) or mask (the bare mono glyph as `mask-image`, painted with `currentColor` or the palette mono colour through `--favicons-ink`).

The list, the welcome rows and the strip under the panel show the server's placeholder while an icon is still queued and swap in the real one when it is ready (`src/data/settled-icons.tsx`); the tiles wait for the first answer before they load their pictures.

Whenever the API URL already gives the final picture (square, rounded, superellipse and circle plates in every style and theme, and the bare colour icon), every hosted snippet is that picture and nothing more: one `<img>` in HTML, one image link in Markdown, one CSS rule, and a client component with the matching `shape` and `theme` props and no extra CSS. Only what the API does not serve, bare mono icons tinted from the palette, gets composed in CSS. HTML and CSS never use inline styles: shared CSS where it is needed (`.favicons` for composed icons, `.favicons-mask`, `.favicons-tint`) plus one rule per icon named `.favicons--<slug>`, where the slug is the punycode domain or `catalog-slug` lowercased with every other run of characters turned into one hyphen (`discord.com` → `favicons--discord-com`, `selfhst/jellyfin` → `favicons--selfhst-jellyfin`), at most 64 characters, and `icon` when nothing is left. A plain hosted or offline image in HTML stays a single `<img>`. Framework snippets for a bare mono icon wrap the client's image in a `.favicons-tint` span with its own CSS file. The SVG for offline snippets is fetched on demand and cached (16 entries).

Where the source came from and why it lives here: [docs/DECISIONS.md](../docs/DECISIONS.md).
