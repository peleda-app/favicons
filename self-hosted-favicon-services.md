---
title: "Self-hosted favicon service: 10 open source options"
description: Ten open source favicon services you can run yourself, compared by icon sources, output formats, cache and image size, with a test for SSRF protection.
date: 2026-12-27
banner: A crooked shed on stilts by a lake with a small server glowing in its door
---

# Self-hosted favicon service: 10 open source options

If you want a self-hosted favicon service that returns plain PNG or ICO files from one small container, start with besticon. If you need resizing and conversion, take Vemetric's favicon-api and turn its Google fallback off. A code filter for private addresses can always miss a case, so keep whichever you choose away from your internal network.

We read the source of each project on 27 December 2026: the newest release where there is one, the main branch otherwise. Image sizes are the compressed amd64 downloads reported by the registries that day. We did not run the images. We did build besticon 3.23.0 from source and send it requests; everything else comes from reading code. One of the ten, favicons, is ours.

## Self-hosted favicon services compared

| Project | Language, license | Last release | Image | Cache |
| --- | --- | --- | --- | --- |
| [besticon](https://github.com/mat/besticon) | Go, MIT | [3.23.0, Sep 2026](https://github.com/mat/besticon/releases) | [10 MB](https://hub.docker.com/r/matthiasluedtke/iconserver/tags) | Memory |
| [Vemetric favicon-api](https://github.com/vemetric/favicon-api) | TypeScript, MIT | [1.3.1, Dec 2026](https://github.com/vemetric/favicon-api/releases) | [141 MB](https://hub.docker.com/r/vemetric/favicon-api/tags) | None |
| [Twenty favicon](https://github.com/twentyhq/favicon) | TypeScript, MIT | None, last commit Nov 2026 | Build it | Disk, S3 |
| [Faser](https://github.com/pirsch-analytics/faser) | Go, MIT | [1.8.0, Nov 2026](https://github.com/pirsch-analytics/faser/releases) | [21 MB](https://hub.docker.com/r/pirsch/faser/tags) | Disk, emptied at start |
| [xinac721 favicon-api](https://github.com/xinac721/favicon-api) | Python, MIT | [4.3, Sep 2026](https://github.com/xinac721/favicon-api/releases) | [75 MB](https://hub.docker.com/r/xinac721/favicon-api/tags) | Memory, disk |
| [FaviconAPI](https://github.com/R0GGER/favicon-api) | JavaScript, MIT | [3.1.4, Oct 2026](https://github.com/R0GGER/favicon-api/blob/main/CHANGELOG.md) | 83 MB | Memory, disk |
| [Sigil](https://github.com/ciphera-net/sigil) | Go, Apache-2.0 | None, last commit Nov 2026 | Build it | Memory |
| [Vaultwarden](https://github.com/dani-garcia/vaultwarden) | Rust, AGPL-3.0 | [1.38.0, Dec 2026](https://github.com/dani-garcia/vaultwarden/releases) | [102 MB](https://hub.docker.com/r/vaultwarden/server/tags) | Disk |
| [Bitwarden Icons](https://github.com/bitwarden/server/tree/main/src/Icons) | C#, AGPL-3.0 | [2026.11.4, Dec 2026](https://github.com/bitwarden/server/releases) | 111 MB | Memory |
| [favicons](https://github.com/peleda-app/favicons) (ours) | Rust, MIT | [2.3.0, Dec 2026](https://github.com/peleda-app/favicons/releases) | [11 MB](https://hub.docker.com/r/favicons/favicons/tags) | Memory, disk, S3 |

The Vaultwarden image holds the whole password manager. Its Alpine variant is 76 MB.

## Where each service finds icons and what it returns

All ten read the `<link>` icons of the page, Apple touch icons included, and try `/favicon.ico`. The differences are in the rest.

| Project | Other sources | Returns |
| --- | --- | --- |
| besticon | `/apple-touch-icon.png` | A redirect, or the original PNG, ICO, JPEG or GIF |
| Vemetric | `/manifest.json`, `/apple-touch-icon.png`, Google as a fallback | The original, or PNG, JPEG or WebP at 16 to 512 px |
| Twenty | Google, for every new domain | PNG at six fixed sizes |
| Faser | None | The original, with bitmaps shrunk on request |
| xinac721 | Google's servers and favicon.im as fallbacks | The original |
| FaviconAPI | Manifest, `og:image`, more than ten public favicon services | Mostly PNG |
| Sigil | `/apple-touch-icon.png` | PNG at 16, 32, 64 or 128 px |
| Vaultwarden | `/apple-touch-icon.png` | The original, with SVG sanitized |
| Bitwarden | Google first, unless switched off | PNG, ICO or JPEG, no SVG |
| favicons | Manifest, `/apple-touch-icon.png`, BIMI mail logo | SVG only |

"The original" can be an SVG exactly as the site wrote it, and an SVG can carry scripts. Whichever service you run, give it a hostname of its own, away from your app's cookies. [What an SVG favicon can do](./svg-favicon-security.md) has the details.

A service that asks Google hides your users from the sites, but still tells Google which sites they look up. [What favicon services learn about your users](./favicon-service-privacy.md) covers that trade.

## SSRF protection: what to look for in the code

A favicon service fetches addresses that strangers choose. A stranger can choose a name that points to `127.0.0.1` or to your cloud's metadata server. This is server-side request forgery, or SSRF, and [a separate article](./favicon-ssrf.md) explains it in full. The question to ask of the code is when it checks the address.

![Three ways to handle the address of a site: never check it, check it and then look the name up again, or connect only to the address that was checked. Only the last one is safe.](images/self-hosted-favicon-services-address-check.svg)

The safe way is to test the address at the moment of connecting, on every redirect too. There are two common places for it: just before the socket opens, as in [besticon](https://github.com/mat/besticon/blob/v3.23.0/besticon/http.go), or inside the resolver that the HTTP client uses, as in [favicons](https://github.com/peleda-app/favicons/blob/main/src/dns.rs). These are two examples to read, not a list of the safe projects.

A check that happens earlier is weaker. If the name is looked up a second time to connect, a DNS server can give another answer in between. This is called DNS rebinding.

This article does not rate the projects on this point, and a project that is not named here is not therefore unsafe. Run the test at the end of this page on whichever service you pick.

> [!WARNING]
> Run any of these services where the container cannot reach anything private. A firewall rule outside the container works even when the code misses a case.

## Which favicon server fits your case

### besticon: small, old and maintained

besticon has existed [since 2015](https://github.com/mat/besticon) and draws a letter icon when no icon fits. Know this before you rely on it:

- `SERVER_MODE` is `redirect`, so the visitor's browser [loads the icon from the site itself](https://github.com/mat/besticon#configuration). Set `download` to hide visitors. If that download fails, [the code](https://github.com/mat/besticon/blob/v3.23.0/besticon/iconserver/server.go) still redirects them to the site.
- The memory cache does not serve the file in download mode. In our test the second request for the same icon downloaded it from the site again, so put an HTTP cache in front.
- It leaves SVG out unless you ask for it with `formats`. In download mode an SVG arrived as `text/plain`, which browsers do not show as an image, so stay with bitmaps there.
- The author calls the Docker image [not well tested](https://github.com/mat/besticon#docker), because the public demo does not run on it.

It does not read the web app manifest and cannot resize.

### Vemetric favicon-api: resizing and conversion

This is the most complete choice for PNG or WebP at an exact size. It has [no cache of its own](https://github.com/vemetric/favicon-api#architecture), so put a CDN or nginx in front. Set `USE_FALLBACK_API=false` to stop asking Google. An SVG passes through unchanged unless you add `format=png`.

### Twenty favicon: PNG files in your own bucket

It stores every icon on disk or in S3 and refreshes the oldest ones on a schedule. The code [resizes every PNG, ICO and SVG to 128 px](https://github.com/twentyhq/favicon/blob/e625aede7f33a0bcf894742a50c3c98617508cbc/src/favicon/favicon.service.ts) before storing it. A request for 180 or 192 px therefore usually gets the 128 px file, and a 16 px icon is enlarged. There is no setting to leave Google out. If Google answers with an error, as it does for sites it does not know, the code stores nothing, even when the site has an icon.

### Faser: pin the version

Faser is easy to read and to change. Its README uses `pirsch/faser` without a tag, but on Docker Hub [`latest` is still version 1.6.0](https://hub.docker.com/r/pirsch/faser/tags) from March 2024. Ask for `pirsch/faser:1.8.0`.

### xinac721 favicon-api: disk cache and blocklist

It answers from an old copy while it fetches a new one, and it can refuse listed domains. The documentation is in Chinese. The two fallback services are [a list in `setting.py`](https://github.com/xinac721/favicon-api/blob/v4.3/setting.py), so removing them means changing the code.

### FaviconAPI: icons for a home dashboard

It adds an optional admin page and catalogs of app icons, so `/jellyfin` works as well as a domain. The supplied Compose file [runs besticon next to it](https://github.com/R0GGER/favicon-api#docker-composeyml). With the supplied settings it asks the site first and public services after that. We would keep it on a home network, behind a login.

### Sigil: the strictest PNG service

Sigil draws every icon again as a new PNG, SVG included, and has a [written threat model](https://github.com/ciphera-net/sigil/blob/main/THREAT-MODEL.md). It asks no third party. It is also young: it appeared in July 2026, has no tagged release, and its authors say it is not meant as a public API.

### Vaultwarden and Bitwarden: use them if you already run them

Both answer at `/{domain}/icon.png` (Vaultwarden under `/icons`) and take no size. Neither is worth installing for icons alone.

- **Vaultwarden** fetches icons itself by default. It blocks private addresses by default too, but [not for requests that go through an outbound proxy](https://github.com/dani-garcia/vaultwarden/blob/1.38.0/.env.template).
- **Bitwarden** asks Google first in its [default settings](https://github.com/bitwarden/server/blob/v2026.11.4/src/Icons/appsettings.json); the [self-hosted settings](https://github.com/bitwarden/server/blob/v2026.11.4/src/Icons/appsettings.SelfHosted.json) turn that off. A [change made a day after 2026.11.4](https://github.com/bitwarden/server/commit/8a61dbf0) redraws every icon as a PNG of up to 64 px; it was not in a release on 27 December.

### favicons: SVG with colours for light and dark

Ours returns every icon as a sanitized SVG and decodes images in a sandbox. Its weak points:

- There is no PNG or ICO output. Do not choose it for mail clients or anything else that cannot show SVG.
- Bitmaps are traced with a small palette, so photos and fine gradients lose detail.
- The first request for a site [may bring a placeholder](https://favicons.page/docs/guide/get-favicon).
- Its first release was in November 2026, so it has little history.
- Lookups go to [Cloudflare's DNS](https://favicons.page/docs/security/model) unless you change the setting.

## A safer besticon setup with Docker Compose

This hides visitors from the sites unless a download fails, turns off the HTML and metrics pages, and drops the privileges the server does not need. We checked the file with `docker compose config` and ran the same settings with a binary built from the 3.23.0 source, on another port. We did not start the container.

```yaml
services:
  iconserver:
    image: matthiasluedtke/iconserver:v3.23.0
    restart: unless-stopped
    ports: ["127.0.0.1:8080:8080"]
    user: "65534:65534"
    read_only: true
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    environment:
      SERVER_MODE: download
      DISABLE_BROWSE_PAGES: "true"
      METRICS_PATH: disable
      CACHE_SIZE_MB: "256"
```

Ask for an icon between 32 and 128 px, ideally 64. The `-L` follows the redirect to the letter icon when nothing fits:

```bash
curl -L -o icon "http://127.0.0.1:8080/icon?url=wikipedia.org&size=32..64..128"
```

Whichever service you choose, do three things before you open it to the internet:

1. Start a test web server at a private address that the container can reach. Point a name you own at that address and ask for its icon. The log of the test server must stay empty. Do not test with `127.0.0.1`: inside a container that is the container itself, so an unprotected service looks safe.
2. Put a cache and a rate limit in front, so that nobody can use your server to flood another site.
3. Ask for a site without an icon and watch the outgoing requests. Google should not be among them unless you want it there.

## Projects we left out

Two older projects have not changed in years: [favicongrabber.com](https://github.com/antongunov/favicongrabber.com) since 2018 and [splitbee/favicon-resolver](https://github.com/splitbee/favicon-resolver) since 2021. If you have no server at all, [vaultwarden-icons-worker](https://github.com/7a6163/vaultwarden-icons-worker) runs on Cloudflare Workers and was updated in November 2026. For services that somebody else runs, see [favicon APIs compared](./favicon-api-comparison.md).
