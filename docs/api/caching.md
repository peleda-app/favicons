---
title: Caching
description: Browser and CDN cache profiles, ETags and compression.
---

# Caching

Every icon response carries `Cache-Control` for browsers and `CDN-Cache-Control` for CDNs from one of the `http_cache.*` profiles: `icon`, `canonical` (redirects), `fallback_transient`, `fallback_stable` and `not_found`. Errors are always `no-store`; the old `http_cache.error` key is accepted and ignored. Real icons stay in CDNs for 30 days by default.

- Use the full URL as the cache key; there is no `Vary` except for compression. Only `/` also varies on `Accept` (the Studio for browsers, JSON for others) and is sent with `no-cache`; keep it out of a cache-everything rule.
- `fallback_transient` responses live for 10 seconds, so a flood or a cold queue is never cached for long. On `queued` or `overloaded`, retry after a short pause with `cache: "reload"`.
- A `404` for an unknown style, shape, catalog or icon is kept for 5 minutes in browsers and 10 in CDNs, so an icon that a catalog has just added can take up to 15 minutes to appear at an address somebody asked for before. A `404` that depends on the request, such as the answer to `X-Favicons-Fetch`, is `no-store`, and so are `429` and `503`.
- Honour `ETag` / `If-None-Match`; revalidation is cheap.
- Stored icons are sent gzipped to clients that send `Accept-Encoding: gzip`, with `Vary: Accept-Encoding` and their own `ETag` (suffix `-gz`). Generated fallbacks are never compressed. `http_cache.compression = "off"` sends raw SVG.
- A stale entry is served with `X-Icon-Stale: true` while a refresh runs in the background.

Server-side cache backends and TTLs are in [Storage and cache](../self-hosting/storage.md).
