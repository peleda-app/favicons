---
title: Your own icons
description: Replace the icon of a site, or add one for an internal host, with a file.
---

# Your own icons

Put files named after domains into one folder and restart the server:

```
icons/
  example.com.svg         # replaces the icon of example.com
  example.com.mono.svg    # optional: its monochrome version
  wiki.example.com.png    # a subdomain with an icon of its own
  nas.home.lan.svg        # a host that exists only in your network
```

```bash
docker run -p 8080:8080 -v ./icons:/etc/favicons/icons:ro ghcr.io/peleda-app/favicons
```

The folder is `/etc/favicons/icons`; `overrides.dir` changes it, and an empty value turns it off. Without the folder nothing changes.

- **Names.** The file name is the host. `example.com.svg` also covers the subdomains of `example.com` that have no file of their own. Hosts of a private network need a file each: `corp.lan.svg` does not cover `wiki.corp.lan`. The host needs a dot in it, so `localhost` and IP addresses do not work.
- **Formats.** SVG is best. PNG, WebP, ICO, JPEG, GIF and BMP are traced into vectors. When a domain has several files, the SVG wins. An SVG may be up to `render.max_svg_bytes` (256 KB by default), other files up to `fetch.max_icon_bytes` (1 MB).
- **Monochrome.** `.mono` files are used by their shape only. Without one it is derived from the colour icon.
- **Everything else works as usual**: shapes, themes, palettes and the Studio.

## How it works

At startup, before the port opens, every file goes through the same sandbox and SVG sanitizer as a fetched icon. The results stay in memory: they never expire, are never evicted, and are not written to the cache. A request for them touches neither the disk nor the network, and works for [private requests](../api/private.md) too. For all other icons the folder costs a few lookups in a table in memory, however many files it holds. Loading takes roughly 15 to 30 ms per file, so a thousand icons delay the start by up to half a minute.

An override wins over blocklists, domain age and `policy.deny_suffixes`. A file that cannot be used is skipped with a warning in the log, and the server starts anyway. With a separate render server, the API waits for it for up to a minute and exits if it does not answer, instead of starting without your icons.

Responses carry `X-Icon-Provenance: override`.

## Changing an icon

Restart the server after a change. Browsers and CDNs keep the old picture for as long as [Caching](../api/caching.md) allows: a week in browsers and 30 days in a CDN by default, so clear the CDN for that address. If a subdomain was redirected to its site before, that redirect is cached even longer.

The server has one override built in: its own icon, `/color/favicons.page`. A `favicons.page.svg` in the folder replaces it.
