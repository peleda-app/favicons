# Decisions

Decisions taken without the maintainer, with their reasons (WORK-6 in [RULES.md](RULES.md)).

## Fuzz targets compile `src/` modules by path

favicons is a single binary crate with no library target, and turning it into a library would make every `pub` item public API that `missing_docs` then requires documenting. The fuzz workspace instead compiles the decoder modules directly through `#[path]` declarations in `fuzz/fuzz_targets/modules.rs`: `sandbox`, `discover`, `render`, `vector`, `palette`, `slugs`, `policy`, `domain` and what they need. The server-side modules (`app`, `http`, `store`, `age`) stay out, because `store` pulls in `object_store`, whose `crc-fast` dependency builds a `cdylib` that cannot link with coverage instrumentation. `fuzz/Cargo.toml` repeats the dependencies those modules use; a new dependency of a fuzzed module goes there too.

## Toolchain pinned to 1.99

`rust-toolchain.toml` and `mise.toml` pin Rust 1.99 like the other repositories of the workspace (WORK-2). `rust-version` in `Cargo.toml` is 1.95: it is the minimum for crates.io users, not the development toolchain. It follows what the dependencies need, here `object_store`, so that their updates are not held back.

## One Studio in `web/`, built twice

Self-hosters asked for the page back ([issue 9](https://github.com/peleda-app/favicons/issues/9)). The page on favicons.page used to be built in a private repository on a private design system, and an open repository depends only on open ones, so `web/` started as a trimmed port. Two copies would drift, and the port turned out to be the better page: favicons.page loaded about 343 KB of brotli (214 KB of script, 116 KB of CSS, 13 KB of HTML), most of it React, Radix, an animation library and styles of components the page never shows. The port needs about 56 KB.

So `web/` is now the only source. `bun run build` makes the page embedded in the server, `bun run build:site` the one on favicons.page. The server can serve both: the Studio is embedded, the site is read from `server.site_dir`.

The notes hidden in the zoom are in both builds. Their picture used to be a frame from a TV series, which we cannot license. `web/src/squint.svg` is our own cartoon redraw of that meme: it copies no pixels, but it follows the pose, clothes and scene on purpose, so it is replaced if a rights holder objects.

Preact stays. It is a small part of the script; the rest is the Studio itself (canvas, export, zip, onboarding), which would have to be rewritten by hand in plain JavaScript, with its own bookkeeping of what to redraw.

Both pages carry their CSS and script inside. On favicons.page the styles and the prerendered content are about 14 KB of brotli at the start of the file, so the page is drawn without waiting for a second request, and the script comes last. A repeat visit costs a `304`; only a new version downloads the whole file again. The embedded page is served compressed from memory, and its policy allows only the hashed script.

## `web/dist` is built, not committed

A build without `web/dist` still works and serves only the JSON pointer, so `cargo build` needs no JavaScript toolchain. Where the page must be there (the image, CI, the crates.io release) `REQUIRE_STUDIO=1` turns a missing build into an error. The published crate contains `web/dist`, so `cargo install favicons` has the page; `cargo publish` needs `--allow-dirty` for that, because the files are ignored by git, and the workflows check that no tracked file changed first.

## `/` answers by `Accept`

Browsers ask for `text/html` and get the Studio; everything else, including `*/*` from curl and HTTP libraries, keeps getting the JSON pointer it always got. The page has no switch: `server.landing` stays retired, accepted and ignored.

A browser that asks for `/` with a query string is redirected to `/`. Cloudflare routes cannot match a query, so while a Worker answers the exact `/` of favicons.page, `/?utm_source=x` passes by it and reaches this server, which would otherwise show JSON or the `noindex` page instead of the site. Cloudflare also ignores `Vary: Accept` and used to keep the JSON for five minutes, so nothing at `/` may stay in a CDN.

## favicons.page is served by the server itself

`server.site_dir` replaces the Worker: the server answers `/` with the prerendered site, its headers and the old redirects. The page is a file next to the binary, not a second embedded page, because only favicons.page needs it; the `favicons:demo` image carries it in `/site`, and the ordinary image stays as small as it was. The server compresses it and hashes its script at start, so the build stays one `index.html`.

The documentation comes from the same folder. A separate docs.favicons.page on GitHub Pages was planned and dropped: it needed a second host, a domain and a deployment that could be out of step with the server, while the image already travels with everything. All its files, about 3 MB, are read into memory at start, and a request is only a lookup in that map, so no path in a request ever reaches the disk.

There is no redirect for a query here, since it would drop the campaign before it is counted. Clients that send `*/*` get the page, as they did from the Worker: link previews in chats and social networks ask that way and need its title and picture. Only a client that asks for `application/json` gets the pointer.

## Statistics hold only names fixed in advance

SEC-3 forbids addresses and content in metrics, and the referring site of a visit is an address. So a request's `Referer` and `utm_*` never become a label. The server compares them with lists from its configuration and counts the matching name, or `other`. An unknown value cannot be seen, only that there was one; whoever wants it counted adds it to the list. This needs no exception to the rule, and nobody can fill the metrics with text or new series. The lists are empty by default.

This covers only the page at `/` with `server.site_dir`. For icon requests these headers are not read at all: they would tell which websites use the service and what their visitors open. `Sec-Fetch-Site` answers the useful question, own page or another website, with one of a few fixed words.

Times are histograms, not ready percentiles, because percentiles of two servers cannot be combined afterwards. Only fetches caused by requests are measured: prerendering thousands of catalog icons after an update would otherwise drown them.

The source of each icon travels through the render worker with the other fields of a candidate. The parent accepts only the sources that task can produce, so a compromised worker cannot invent one. A worker of an older version sends none, and the parent fills in the usual source of the task.

## Overrides are a folder read once at startup

`overrides.dir` holds files named after hosts. They are rendered before the port opens and kept in a plain map that is never written again, so a request needs no lock and other icons pay for a few hash lookups. Putting them into the working cache instead would need a mark that keeps them from expiring and from eviction, would write them to shared storage, and would leave the old icon there after a file is removed. Watching the folder was left out: icons stay in browsers and CDNs for days anyway, so a restart is not what delays a change.

If the separate render server does not answer at startup, the process exits and is started again by its supervisor. Starting without the overrides would hand out wrong icons and redirects that clients cache for up to a year.

The files go through the render sandbox although the operator chose them, because icons are usually downloaded from somewhere.

An override matches the exact host before the name is reduced to the registrable domain. That gives subdomains and hosts such as `nas.home.lan`, which the service refuses otherwise, an icon without loosening the rules for fetching: nothing is ever fetched for them.

The icon of favicons.page is the one built-in override (`site/icon.svg`). The pages use `/color/favicons.page/superellipse` as their own favicon, so every server has to answer it at once and offline. The server would also fetch favicons.page, find that address as the site's icon, and draw its own output again.

`/favicon.ico` was a redirect to that address. DuckDuckGo had no icon for favicons.page, and it and other programs expect a bitmap there, so it is a real ICO now (`site/favicon.ico`), drawn from the same icon with 16, 32 and 48 px. Its pictures are plain bitmaps, not PNG, because old readers know only those. When `site/icon.svg` changes, draw this file again.

## Self-hosted Studios are `noindex`, without a canonical link

Copies of the page must not compete with favicons.page in search results. `rel="canonical"` across domains is only a signal that a search engine may overrule, and Google [advises against it for copies on other sites](https://developers.google.com/search/docs/crawling-indexing/canonicalization-troubleshooting), recommending that the copy blocks indexing. The page carries `X-Robots-Tag: noindex` and repeats it as a `robots` meta tag in case a proxy drops the header. A canonical link next to `noindex` would send two contradicting signals, so there is none. `robots.txt` keeps `/` crawlable, because a crawler has to read the page to see `noindex`.

## Bots may take everything

`robots.txt` used to keep crawlers away from `/color/` and `/mono/`, with exceptions for four AI agents, and icons carried `noindex`. Both are gone: icons are public, cheap to serve and useful in image search, and a list of allowed agents is always out of date. Bots pass the same rate limits as everybody. The one exception is the page of a self-hosted server, above.

## The 100 000 popular sites are no longer prerendered

The weekly `sites` workflow, its list builder, the `favicons-sites` image and the `prerender-domains` command are gone on the maintainer's request. With them went the `pinned` mark in `meta.json`, which only that command wrote: it made seed entries win over the working cache and never go stale. An old pack that still carries the mark loads as ordinary entries. Icon catalogs are prerendered as before.

## The documentation is plain HTML made at build time

`docs/` is both the Markdown people read on GitHub and the source of favicons.page/docs. `docs/README.md` is the home page and the source of the menu. The site used to be built in the private website repository, then here with VitePress. VitePress brought a second framework (Vue), a second lockfile and its own look that had to be restyled after ours, for features we removed one by one: search, a page router, a theme switch.

Now `web/docs/` renders every page with the components and the palette of the Studio, and Bun's built-in Markdown parser. There is no dependency to add and no framework in the page: links are links, and the only script adds copy buttons to code and the number of stars to the GitHub link. CSS and JavaScript are files with a hash in the name, shared by all pages, while the Studio page keeps them inline, because it is one page. The build fails on a dead link, a missing anchor or an image that does not exist. Every page is also there as Markdown, for agents. Built files are never committed.

Nothing of it reaches the ordinary image or the crate: `docs` is in `.dockerignore`, and the crate has an `include` list. A push that touches only `docs/` still runs the image workflow, because the `demo` image is built after it.

## One image name, and the old one says so

There were two images, `favicons` and `favicons.page`, and the second name said nothing about what was inside. Its content is now the `catalogs` tag of `favicons`: what differs for a self-hoster is the prerendered catalogs. The site works only on favicons.page, so it is only in `demo`, the image that site runs. It is the largest of the three, and nothing of the site gets into `latest` or `catalogs`.

`demo` looks like something to try out, so it refuses to start: it prints a warning that names `favicons:catalogs` and exits with an error. favicons.page sets an environment variable to run it. The variable is left out of the documentation on purpose, because nobody else needs it. The check looks only at what the image sets, so a build from source and the other images never stop.

`favicons.page` is still built, as one more layer on `favicons:catalogs`, so that people who follow it notice before updates stop on 31 March 2027. The workflow stops building it after that day by itself; the published image stays. The layer sets `server.retired_image`, which prints a notice at start and replaces the Studio with a page that shows the line to change. Icons are not touched: a warning must not break somebody's dashboard. With `server.site_dir` the site stays in place, so favicons.page itself can never show the notice to its visitors. With JSON logs the notice is one log record, because a banner would break log parsers.

## The catalogs image serves finished files

The first version of the image had finished icons, but the server still downloaded the lists of all 17 catalogs from jsDelivr at every start, and again every day, only to learn which names exist. That took over 100 MB of memory for a while, failed without a network, and could list icons that the image does not have. `prerender` now writes the lists too, with only the icons that were rendered, and the server reads them at start.

New icons arrive with a new image. That is why entries of these catalogs come from the image before the cache volume: otherwise an old copy in the volume would hide them. A catalog in the config is added to the built-in ones, because people who add their own rarely want to lose the rest. With the same `id` it replaces the built-in one, and with the same definition it is ignored, so configs written for the old `favicons.page` image do not start to download 39,000 icons.

`catalogs` follows releases, as `latest` does, and is what the docs recommend. `latest` stays without catalogs: many people run it already, and an update must not turn a 9 MB image into one of 190 MB. `demo` follows the main branch for favicons.page.

## The catalogs image is published only when something changed

A nightly run renders every catalog again and compares it with the hashes of icons and lists in the published image. Without a difference nothing is pushed, so people who update automatically do not restart for nothing. The time of the download is left out of the hash, because it always differs. A run that lost more than 2% of the icons fails instead of publishing: then a source is down, not smaller. After a catalog was removed on purpose, a run started by hand with `allow_removed` accepts it. The tags on GHCR move last, after signing and the mirror, so a run that failed halfway is repeated the next night. The image only adds files to the ordinary one, so arm64 needs no emulation.

## Counters come from the servers

A workflow used to add up the counters every ten minutes, draw them into the banner with a script that measured text itself, and publish everything on GitHub Pages. [birdcount](https://github.com/kriakiku/birdcount), a separate service on the servers of favicons.page, does that now. It counts at the source, keeps the earlier totals in its own settings, and publishes `stats.json`, the banner and the social picture under `https://stats.favicons.page/favicons/`. The old addresses are gone; nothing outside this repository was meant to use them.

The pictures are SVG templates in `.birdcount/`, read from the main branch, so a change to them is reviewed here like any other. Only Inter is there to draw text with, so the monospaced line is stored as outlines. The row with the numbers must not be scaled, which is why `og.svg` repeats it in its own coordinates instead of scaling the whole banner. The tiles are what this server draws for those logos, so the picture shows the real centring and plates.

The site takes the served count and the stars from that one `stats.json`. It asks neither the server's `/stats` nor GitHub, whose API limits requests per visitor address and learned about every visitor. Without the file, or with a `version` it does not know, the page shows no numbers.

Links to the sponsor page from favicons.page and to the site from the README go through a redirect that counts clicks and stores nothing about the visitor. The Studio of a self-hosted server links to GitHub directly: other people's visitors are not ours to count.

Nothing reads `compare.json` any more, so `compare.yml` keeps the measurement as an artifact of its run.

## Plates centre icons by weight, not by outline

Fitting an icon by its outline leaves the AtlasNode logo, three servers on a thin cable, 14% above the middle of its plate. Of 403 plated icons from the selfh.st catalog and the example sites, a quarter were off by more than 5%. The palette step already renders every colour icon at 64 px, so it also computes the centroid of the visible pixels.

The icon moves 60% of the way. Side by side, 35% left AtlasNode too high, and 85% pushed pointed logos such as Home Assistant visibly off the other way. Offsets under 1.5% are noise, 10% is the limit, and a shift shrinks until the icon keeps clear of the edge of a circle. Icons with a background of their own are not moved, and neither are bare ones, which have no spare room.

Colour and mono have separate headers because their outlines can differ. The palette is part of the `ETag` of a plated icon, so clients do not keep the old picture after it changes.

## Tiles of one colour become the plate

The Adobe Dreamweaver icon is a rounded tile with "DW" cut out of it. On a tinted plate its corners looked clipped, and inside a circle the letters touched the edge. A plate in the colour of the tile solves both: the tile ends where the plate ends, and the icon can shrink until its drawing stays within 40% of the plate's width from the centre, without a visible seam. It shrinks to 75% at most, and not at all when the drawing touches the edge of the tile, because then the seam would show.

A cut-out drawing would vanish on a plate of its own colour, so the holes get a layer in the contrasting colour. That layer is a disc or a box just large enough for the holes and completely hidden behind the tile. An icon where neither fits, or where less than 60% of the tile is left, keeps the ordinary plate.

The palette header changes only for tiles without holes. Whoever draws a plate from the headers cannot add the layer, so for cut-out tiles `…-Plate` still contrasts with the tile.

`X-Icon-Cutout` and `X-Icon-Mono-Cutout` carry the size of the tile and the place of that layer, and `X-Icon-Tile` the size and colour of a colour tile, because the Studio draws plates in the visitor's own colours and has to put everything where the server does. The JavaScript client does not read them: a badge made of CSS boxes has no place for the layer.

## Custom colours stay in the Studio

The Studio recolours icons in the browser, and the address of an icon takes no colours. Free colours and gradients would give every icon an endless number of variants, so neither the disk cache nor a CDN would ever hit, and anyone could fill both. People who need their own colours open the icon in the editor and download the files.

Colours used to be a section of the panel for websites as well. Two places to change the same colours were one too many, and the panel had grown too long to read, so the editor is the only one now. Links with the old colour parameters open the plain icon.

For a tile with the drawing cut out, "icon" in the editor means the holes and "plate" means the tile, since that is what a person sees. Without a plate the tile is the icon, as in the bare mask.

## The server draws circles too

Circles were composed in the browser from the palette headers, and every client had to repeat the padding, the offset and the clipping in CSS. The layer behind cut-out tiles cannot be done that way at all. `circle` is now a shape like the others, and the browser composes only bare mono icons, which it tints.

## The page names its author with established links only

`rel="author"`, `rel="license"` and `rel="payment"` are registered link relations, the last one for a place that accepts payment. `rel="vcs-git"` is a microformat for the source repository. There is no accepted `<meta>` for sponsorship. `funding.json` of FLOSS/fund was left out because it requires a public contact email. `/.well-known/api-catalog` and `/.well-known/security.txt` are the same on every server and point at this repository.

## The changelog is written by hand

`CHANGELOG.md` lists what changes for people who use or host the service, not every commit. The release workflow puts the section of the tagged version above GitHub's generated notes and fails when there is none. The npm client has its own file, because its versions are separate.

## Only a 404 that is the same for everyone is cached

Every `404` was `no-store`, so wrong addresses reached the server each time. An unknown style, shape, catalog or icon gives everybody the same answer, and it changes only when a catalog gets a new icon or the server a new release. Ten minutes in a CDN absorb the repeats and still let a new icon appear soon.

The `404` for `X-Favicons-Fetch` stays `no-store`: the same address without that header has an icon, and a CDN that ignores the header would hand the `404` to everybody. Paths outside `/color/` and `/mono/` that match no route are not cached either, because they may be files of a newer release during an update. An icon that is still being prepared is a `200` with ten seconds and is not affected.

## Subdomains are fetched and new domains allowed by default

Every subdomain used to redirect to its registrable domain, and domains younger than 30 days were refused. Both rules protect people who read mail from senders who want to know who opened it. Most servers show icons on dashboards, bookmarks and links, where the rules only hid `docs.github.com` or a week-old site. The maintainer decided that the defaults should serve them, and that mail is a documented setting of two lines.

A subdomain without an icon gets a copy of its domain's icon, marked `inherited` in `meta.json`. The mark matters on refresh: a failed fetch keeps an icon the subdomain had itself, but takes an inherited one from the domain again. A copy lives as long as the failure behind it, not as long as an icon: a subdomain that was down for a minute gets its own icon within the hour. It goes when the domain gets blocked. Subdomains asked at the same time wait for one fetch of their domain. Upstream providers are asked only about the domain, so they never learn of subdomains. A private request looks at the domain's entry when the subdomain has none, and that answer is `no-store`, or a CDN would show it to everybody.

The price is that a wildcard domain can be asked once per invented name. The per-subnet limits and the fair queue apply as they do to invented domains.

## The npm client filters SVGs again

The server already builds every SVG from paths and gradients, so on a normal day the filter in `clients/js/sanitize.js` changes nothing. It is there for the day somebody else controls the server: a page that inlines the SVG would run whatever it contains. The client therefore has its own allowlist of elements, attributes and values and does not trust any of the server's promises, the palette colours included.

It reads the text with a strict tokenizer instead of the browser's parser, because it also runs in Node and at the edge, and refuses what the server never writes, such as comments, entities and unquoted attributes. Guessing there is how filters get bypassed. A general sanitizer such as DOMPurify needs a DOM, is several times larger than the client and allows far more than an icon needs.

The price is that the two lists have to agree. Whoever adds an element or attribute to `src/vector.rs` or `src/plate.rs` has to add it to the client and release that first, or older clients drop it.

## AWS-LC instead of ring

*ring* has no post-quantum algorithms, and `rustls` deprecated it for that reason. All TLS now uses AWS-LC. Except for requests to sites, it offers `X25519MLKEM768` first, so traffic recorded today cannot be read later with a quantum computer. The hybrid includes `X25519`, so it is never weaker than before, and the other side may still choose plain `X25519`. Certificates are still classical: public authorities do not issue post-quantum ones.

Requests to sites for their icons offer it last. With it first, npmjs.com, which is behind bot protection, refused 15 of 46 fetches; with it last, none of 52. The classical groups keep the order of the library: with `X25519` moved to the front, 3 of 20 were refused. The protection is not ours and may change, so measure again before touching the order. Little is lost: icons are public, and the name of the site is usually readable at the start of the connection anyway. A site that insists on the post-quantum exchange still gets it.

The price is a longer build with more C code and a larger binary. *ring* is gone completely, because two crypto libraries in one binary would be more to audit and update.

## Uploads are cleaned and handed back, not kept

"Create icon" needs the server only for what the browser cannot do safely: read a hostile file and trace a bitmap. So `/create` is one request without state. It answers with the clean colour and mono SVG and the palette, and the browser draws everything else. Stored projects would need accounts, deletion, quotas and moderation, and would make every server a file host.

It is off by default, because it lets strangers spend CPU time and most servers only show icons. Turned on, it has its own rate limit and its own place in front of the sandbox, so uploads cannot starve the icons of websites. Other websites cannot use it; otherwise it would become their free tracing API. It is not in `openapi.json` for the same reason: it belongs to the page and may change with it.

The Studio shows the mode even when it is off, with a notice how to turn it on. A hidden mode would never be found by the people who run the server.

Phosphor and Lucide were added as the sets to pick from. Phosphor Fill reads best at 16 px, Duotone and Bold give two other moods, and Lucide covers thin outlines. Tabler looks too close to Lucide to be worth another 6,000 files. The thin styles of Phosphor are left out, because they disappear in a browser tab. Catalogs of brands stay out of the list.

The logo of a website or a brand can still be opened in the editor from its own page, because people use the Studio for their own sites too. The editor then says that the logo belongs to its owner. This needs no upload and costs the server nothing, so it works with `create.enabled` off.

## Agents get an object on the page, not a browser standard

Agents that drive a browser used to take screenshots of the Studio and guess where to click. `window.favicons` gives them the same actions as calls with plain JSON. It works in every browser that can run a script in the page, and tests and extensions can use it as well.

WebMCP is meant for this, but it is a draft. Its entry point has moved from `navigator.modelContext` to `document.modelContext` and then to `window.toolManager`, and no browser has it in a stable release. The object has everything such a tool needs, so registering it later is a small step.

The code is part of the page, which made it about 2.5 KB bigger. A separate file would have broken the rule that the self-hosted page is one file.

## The server keeps listed sites fresh itself

Icons of the 100,000 most popular sites used to be rendered in CI and shipped in an image. That made a large image for everybody and icons that aged until the next one. Now `sites.lists` names the sites and the running server fetches them. Nothing is listed by default.

The list has its own workers. The queue of visitors holds 10,000 entries and shares workers between clients, so a long list would fill it and take half of them. Its limits are a number of workers, a number of fetches a minute without bursts, and one place in the render sandbox. It stops while any visitor waits in the queue; under a constant flood it makes no progress, which is the right side to fail on.

The schedule is only in memory and is rebuilt from the dates in `meta.json`, so there is no second file that could disagree with the cache. Icons are checked at 80 to 95% of their life, at a place that depends on the name, so a list that was loaded in one go does not come back in one go. Failures are counted in `meta.json` and wait six times longer each time, up to the life of an icon. About a fifth of the popular sites have no usable icon, and with the hourly retry that visitors get they would cost far more than all the others.

Sites are kept in four queues: not read from the cache yet, never fetched, icons to refresh, and repeats of failures. One queue in the order of the list was not enough. The first repeat is due after an hour, so after a restart nearly every failure was overdue and stood in front of the new sites, and each held a worker until the timeout. Reading the cache is separate from fetching and never waits for it. New sites and refreshes alternate, so a long first pass does not let icons expire. Icons drawn by older code are redrawn after the new sites, because a visitor who asks for one gets it redrawn right away. A repeat starts only when no other repeat is running and seven other fetches came before it, or when nothing else is due. They still get a share, because during a first pass of a day or more they would otherwise not be tried at all. Their timeout is the usual one: a shorter one would turn slow sites into sites without an icon.

Background fetches skip upstream providers, or a third party would receive the list. The entry remembers that, and the first visitor who wants the site has them asked. They skip the age of the domain and of the hosts it points to: registries limit lookups, and the operator picked the sites.

A storage that cannot be read is not an empty one. The site waits for an hour, or an outage would download everything again and replace good icons with failures. For the same reason nothing starts before the blocklists are loaded.

An icon that did not change is written again, and so is one that could not be refreshed when the storage is not a local directory. Writing only its date would save requests to object storage, but the docs recommend lifecycle rules there, and those would then delete the images under a fresh `meta.json`.

The lists are in their own branch, `lists`, because their license, CC BY-SA, differs from the code and their updates would bury the history of `main`. The files are sorted by name and the branch keeps its history, so a diff shows which sites came and went. A file is replaced only when at least 3% of its sites differ from the published ones; smaller changes add up until they reach that. All ten files take about 7 MB compressed, and an update adds one or two. The workflow refuses lists that are too short or lost more than 30% of the previous top 100,000.

## The blog is a branch and only the demo image has it

Articles change on another schedule than the code, and their pictures would stay in the history of `main` for good. They live in the branch `blog`, and a push there builds the demo image again without a release. The image for everybody gets only the few lines that serve a second folder of pages. It reads the folder at start like the documentation, so the banners are kept small.

The articles are CC BY 4.0, not MIT like the code: anybody may reuse them, but has to name favicons.page and link to the article.

Views are counted by the name of the article. The names come from the files the image was built with, never from the request, so a made-up address cannot add a series.

An article needs a listed place, a banner, a description that fits a search result, and links that lead somewhere; otherwise the build fails.

## A build of the catalogs starts from the published ones

Three catalogs download every icon on its own from a CDN. One busy minute there lost 1,500 icons, and the build failed because of the limit on lost icons. Downloads that failed for a while are now repeated, and what is still missing comes from the published image. A `404` is an answer, not an outage: such an icon is not repeated and not brought back. Neither is one that the sanitizer refuses.

A build after a push reuses all icons whose address and drawing code are the same. The daily build and one started by hand download everything, because the address of an icon says nothing about its content, and because a change of the drawing code may lack a new revision. So a changed picture is at most a day late, as before.

The older icons come from the image, which the workflow pulls anyway to compare. A cache of GitHub Actions would hold the same data again, and the space for those is already full.
