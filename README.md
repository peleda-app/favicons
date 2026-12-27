<div align="center">

[![favicons.page: any website's icon as a clean, safe SVG](https://stats.favicons.page/favicons/banner.png)](https://stats.favicons.page/favicons/go/website?utm_source=github)

**Any website's icon as a clean, safe SVG, with colours that fit every theme.**

[![CI](https://github.com/peleda-app/favicons/actions/workflows/ci.yml/badge.svg)](https://github.com/peleda-app/favicons/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/ghcr.io-peleda--app%2Ffavicons-2496ED?logo=docker&logoColor=white)](https://github.com/peleda-app/favicons/pkgs/container/favicons)
[![Docker Hub](https://img.shields.io/badge/docker.io-favicons%2Ffavicons-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/favicons/favicons)
[![npm](https://img.shields.io/npm/v/favicons.page?logo=npm&label=npm&color=CB3837)](https://www.npmjs.com/package/favicons.page)
[![License: MIT](https://img.shields.io/badge/license-MIT-ffb38a)](LICENSE)

[**Try it on favicons.page**](https://favicons.page) · [Docs](https://favicons.page/docs/) · [API](docs/api/overview.md) · [Self-hosting](docs/self-hosting/install.md) · [Security](docs/security/model.md)

</div>

## One URL per site

```html
<img src="https://favicons.page/color/discord.com" width="32" height="32" alt="">
```

No key, no query parameters, CORS open. Every response is an edge-to-edge SVG,
and its headers carry the colours to put around it:

```
x-icon-shape: square            x-icon-light-plate: #ebecfa
x-icon-fill: bleed              x-icon-dark-plate:  #181b3f
x-icon-accent: #5a67f2          x-icon-dark-text:   #6b77f3
```

Or let the server draw the badge for you, on a square, a rounded
square, an iOS-style superellipse or a circle. It follows the viewer's light or dark theme
by itself; add `/light` or `/dark` to pin one:

```html
<img src="https://favicons.page/color/discord.com/superellipse" width="40" height="40" alt="">
```

Need a single-colour icon for a toolbar or a tab bar? Ask for the mask and tint it with CSS:

```css
.icon {
  background: currentColor;
  mask: url(https://favicons.page/mono/discord.com) center / contain no-repeat;
}
```

![Favicons of any site, 17 icon packs, ready-made badges and monochrome masks](docs/brand/showcase.png)

## Follows your theme

![A mail client switching from light to dark, then to monochrome icons tinted in brand, orange and violet](docs/brand/link-previews.svg)

Icons are made to switch with your interface, not to fight it.

- **Automatic light and dark.** Leave the theme out, as in
  `/color/github.com/superellipse`, and the SVG carries both palettes and
  switches them with the viewer's `prefers-color-scheme`. One URL for light and
  dark pages, and it flips the moment the operating system does.
- **Your own theme switch.** If your app has a toggle of its own, pin a version
  with `/light` or `/dark` and swap the URL. Every version has a stable URL and
  its own cache entry, so icons look the same on every visit.
- **Any colour you like.** `/mono/{site}` is a mask: tint it with your accent
  or with the `X-Icon-*-Mono` colour from the headers. `X-Icon-*-Text` and
  `X-Icon-*-Mono-Plate` colour the sender name and the link chip around it.
- **Safe to inline.** Ids and classes inside every SVG are unique to that icon,
  so dozens of them can sit in one page without clashing.

```html
<img src="https://favicons.page/color/github.com/superellipse" width="40" height="40" alt="">      <!-- follows the OS -->
<img src="https://favicons.page/color/github.com/superellipse/dark" width="40" height="40" alt=""> <!-- pinned -->
```

## From JavaScript

[`favicons.page`](clients/js) on npm has no dependencies and works in
browsers, Node 18+, Deno, Bun and edge runtimes. It builds URLs, reads the SVG
with its palette, waits out the first `queued` response for you, and points at
your own instance with one option. Components for React and Vue, a Svelte
action and a web component come in the same package:

```bash
npm install favicons.page
```

```js
import { iconUrl, getIcon } from "favicons.page";

iconUrl("github.com", { shape: "superellipse" });
// https://favicons.page/color/github.com/superellipse

const icon = await getIcon("discord.com");
icon.palette.dark.plate; // "#181b3f"
```

```jsx
import { Favicon } from "favicons.page/react";

<Favicon domain="github.com" shape="superellipse" size={40} alt="GitHub" />
<Favicon domain="github.com" mono size="1em" />  {/* a mask in the text colour */}
```

## The Studio

Every server comes with a page for people. It does two things.

### Find the icon of a site

Every shape and theme side by side, a link, the code or a ready icon set to take away, and an editor to change it.
Open [discord.com in the Studio](https://favicons.page/#/color/discord.com/superellipse), or put in another site:

![The Studio with the icon of discord.com on every plate, in colour and mono, its previews on desktops, phones and in browser tabs, and the example sites](docs/brand/studio.png)

### Create icons for your own sites and apps

Pick a symbol from Phosphor, Lucide or an emoji set, or upload your own file. Set its colours, size, angle and background,
see it in a browser tab, on a phone and in a dock, and download everything the project needs:

- **Website:** `favicon.ico`, `icon.svg`, `apple-touch-icon.png`, PNG, a maskable icon, a web manifest and the HTML
- **Mobile app:** an Xcode icon set with dark and tinted looks, Android adaptive and themed icons, the Google Play picture
- **Desktop app:** `.icns`, `.ico` and PNG for macOS, Windows and Linux, with the settings for Tauri and Electron

![The icon editor: a white rocket on a gradient, with previews on desktops, phones and in browser tabs](docs/brand/create-icon.png)

[Create an icon](https://favicons.page/#/create) or [read the guide](docs/guide/create-icon.md).
On your own server this part is off until you set `FAVICONS_CREATE__ENABLED=true`.

## Why favicons

- **Vector, always.** Sites that ship SVG keep their exact shapes. Bitmaps are
  traced into smooth vectors, so even a 32 px `favicon.ico` scales to any size.
- **Looks right on light and dark.** Badge, text and mask colours for both
  themes, checked against WCAG contrast. No more black logo on a black row.
- **The real logo first.** The owner's BIMI mail logo, then the site's own icons
  and manifests, then optional fallback providers. A generated identicon only
  when nothing exists, and the headers say why.
- **Built to be attacked.** Every image is decoded in a throw-away seccomp
  sandbox with no files, network or exec, then rebuilt by an allowlist SVG
  writer. No SSRF, no decompression bombs, no scripts in your icons.
- **Private by design.** Your visitors never contact the sites they look at.
  Lookups go over encrypted, malware-filtering DNS. Client IPs are never logged.
  For stricter needs, `private.favicons.page` answers from the cache only and
  never contacts the site, and [two settings](docs/self-hosting/configuration.md#for-mail-and-other-private-uses)
  keep icons in mail from becoming read receipts.
- **Fast and small.** About 170 000 cached icons per second on a laptop,
  10 000 on a 4-core Celeron thin client, in about 50 MB of RAM.
  [Benchmarks](docs/performance/benchmarks.md).

### Compared with the usual favicon URLs

| | favicons.page | Google `s2/favicons` | DuckDuckGo `ip3` |
|---|---|---|---|
| Format | SVG, any size | PNG, up to 256 px | ICO |
| Colours for light and dark themes | yes, in headers and ready-made badges | no | no |
| Monochrome mask | yes | no | no |
| Icons by app name | about 46,000 | no | no |
| Self-hostable, open source | yes, MIT | no | no |
| Unknown site | unique identicon, `X-Icon-Fallback-Reason` says why | `404` and a generic globe | `404` and a generic image |

## Self-hosted apps by name

Catalogs serve icons by slug, with the same palettes, masks and plates.
favicons.page carries about 46,000 of them: [Simple Icons](https://simpleicons.org),
[selfh.st](https://selfh.st/icons/), [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons),
[Devicon](https://devicon.dev), [theSVG](https://github.com/GLINCKER/thesvg) and a dozen emoji and
icon sets, each response naming its license:

```html
<img src="https://favicons.page/color/simple-icons/github" width="32" height="32" alt="">
<img src="https://favicons.page/color/selfhst/jellyfin/superellipse" width="40" height="40" alt="">
```

![The same selfh.st icons as they come and through favicons.page](docs/brand/before-after.png)

## On your dashboard

Any dashboard that takes an icon URL works:
[Homepage](https://gethomepage.dev) with ready-made badges,
[Glance](https://github.com/glanceapp/glance) with monochrome masks tinted to its theme.

![Homepage before and after](docs/brand/homepage.png)

![Glance before and after](docs/brand/glance.png)

## Self-host in one command

```bash
curl -O https://raw.githubusercontent.com/peleda-app/favicons/main/docker-compose.yml
docker compose up -d
```

Then open `http://localhost:8080/` for the Studio, which writes the code with your own address in it.

Two containers from one image: the API, and a renderer with no network, a
read-only root and no capabilities. Pick the tag, on GHCR or as `favicons/favicons` on Docker Hub:

- `catalogs`, the default here: 46,000 ready-made icons from 19 catalogs are inside, about 200 MB. A new image brings the new ones.
- `latest`: the same server without catalogs, a 9 MB download.

Release binaries are on [GitHub Releases](https://github.com/peleda-app/favicons/releases),
and `cargo install favicons` builds the API. Built-in Let's Encrypt, local
disk or S3, GCS and Azure caches, blocklists and every other option are in
the [self-hosting docs](docs/self-hosting/install.md).

## For agents and automations

[`/llms.txt`](https://favicons.page/llms.txt) explains the API to language
models, [`/openapi.json`](https://favicons.page/openapi.json) describes it for
tools, and every response exposes its headers and timings to any origin.

## Documentation

Read it at [favicons.page/docs](https://favicons.page/docs/) or in [docs/](docs/README.md):

- [Guide](docs/guide/quick-start.md): sources, tracing, palettes, masks, badges, catalogs
- [HTTP API](docs/api/overview.md): routes, headers, palettes, fallback reasons, caching
- [Clients](docs/clients/javascript.md): the `favicons.page` npm package with React, Vue, Svelte and web components
- [Self-hosting](docs/self-hosting/install.md): Docker, binaries, configuration, storage, TLS, small servers
- [Security](docs/security/model.md): threats, sandbox, privacy, hardening, signed builds
- [Performance](docs/performance/benchmarks.md): wrk numbers and the k6 load test suite
- [Changelog](CHANGELOG.md)

```bash
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

## Thanks

🥫 A huge thank-you to [selfh.st](https://selfh.st/) for mentioning
favicons.page <img src="https://cdn.betterttv.net/emote/5eaa12a074046462f768344b/2x" height="20" alt="peepoShy"> Full transparency: one mention from selfh.st turned out to
be worth about four cans of Monster in motivation, and I've done the math
twice. The €0.40 server didn't notice a thing; I did. Bonus: selfh.st also
keeps one of the icon catalogs served here, so they were quietly helping long
before they said hello. ⚡

[MIT](LICENSE). The banner shows logos of open-source self-hosted projects, each a trademark of its project ([list](docs/brand/LOGOS.md)); page icons by [Phosphor](https://phosphoricons.com) ([MIT](docs/brand/LICENSE-phosphor-icons)) and [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) ([MIT](docs/brand/LICENSE-fluent-emoji)).
