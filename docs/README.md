---
title: Overview
description: Any website's icon as a clean, safe SVG, with colours that fit every theme.
---

# favicons documentation

One URL per site, no key, no query parameters and open CORS:

```html
<img src="https://favicons.page/color/github.com" width="32" height="32" alt="" />
<img src="https://favicons.page/color/github.com/superellipse" width="40" height="40" alt="" />
```

- **Vector output.** Sites that publish SVG keep their exact shapes. Bitmaps are traced, so even a 32 px `favicon.ico` scales to any size.
- **Colours for both themes.** Every response names a badge fill, a readable text colour and a mask tint for light and dark.
- **Badges and masks.** The server draws the icon on a plate, or returns a single-colour shape for CSS.
- **Icons by name.** About 46,000 self-hosted apps, brands and symbols from open catalogs.
- **Hardened.** Every image is decoded in a sandbox and rebuilt by an allowlist writer.

Start with the [Quick start](guide/quick-start.md), or [run your own server](self-hosting/install.md).

## Guide

- [Quick start](guide/quick-start.md)
- [Get the favicon of any website](guide/get-favicon.md)
- [Create a favicon or app icon](guide/create-icon.md)
- [Control the Studio from JavaScript](guide/agents.md)
- [Where icons come from](guide/sources.md)
- [Themes and palettes](guide/themes.md)
- [Monochrome masks](guide/monochrome.md)
- [Badges and shapes](guide/badges.md)
- [Catalogs](guide/catalogs.md)
- [Troubleshooting](guide/troubleshooting.md)

## HTTP API

- [Overview](api/overview.md)
- [Response headers](api/headers.md)
- [Palette headers](api/palette.md)
- [Fallbacks](api/fallbacks.md)
- [Caching](api/caching.md)
- [Private requests](api/private.md)
- [Catalog API](api/catalogs.md)
- [Machine-readable docs](api/machine-readable.md)

## Clients

- [JavaScript](clients/javascript.md)
- [Component props](clients/components.md)
- [React](clients/react.md), [Vue](clients/vue.md), [Svelte](clients/svelte.md), [Web component](clients/web-component.md)

## Self-hosting

- [Install](self-hosting/install.md)
- [Configuration](self-hosting/configuration.md)
- [Your own icons](self-hosting/overrides.md)
- [Keep sites ready](self-hosting/sites.md)
- [Storage and cache](self-hosting/storage.md)
- [HTTPS](self-hosting/tls.md)
- [Small servers](self-hosting/small-server.md)
- [Health and metrics](self-hosting/metrics.md)
- [Running the site](self-hosting/site.md)

## Security

- [Security model](security/model.md)
- [Images and SVG](security/images.md)
- [Abuse resistance](security/abuse.md)
- [Render sandbox](security/sandbox.md)
- [Privacy](security/privacy.md)
- [Hardening](security/hardening.md)

## Performance

- [Benchmarks](performance/benchmarks.md)
- [Load testing](performance/load-testing.md)
