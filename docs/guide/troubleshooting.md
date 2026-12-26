---
title: Troubleshooting
description: Why an icon is missing, old or wrong, and what to do about it.
---

# Troubleshooting

The response headers usually hold the answer:

```bash
curl -sI https://favicons.page/color/example.com | grep -i -e x-icon -e cache-control -e age
```

## A pattern instead of the logo

`X-Icon-Fallback-Reason` says why. The common ones:

| Reason | What to do |
| ------ | ---------- |
| `queued` | The first request for this site. Ask again in a few seconds; the [JavaScript client](../clients/javascript.md) does that for you. In a browser, ask with `cache: "reload"`. |
| `not-found` | The site names no usable icon. Your own server can take one from [a file](../self-hosting/overrides.md) or from an [upstream provider](../self-hosting/configuration.md#upstream-providers). |
| `fetch-failed` | The site did not answer, or refused the server. It is tried again later. |
| `not-cached` | A [private request](../api/private.md) for a site that nobody has asked about in the ordinary way. |
| `domain-too-new`, `blocklisted`, `dns-blocked` | The [policy](../self-hosting/configuration.md#policy) of the server refuses the domain. `policy.allowlist` overrides the first two. |

All of them are in [Fallbacks](../api/fallbacks.md).

## The icon is old

The server looks for a new icon after 7 days, in the background, and browsers and CDNs keep their copy for longer. See [Caching](../api/caching.md). On your own server, delete the folder of the site in the cache (`v4/example.com`), restart and purge the address in the CDN.

## The wrong icon, or the icon of another site

- `X-Icon-Provenance` names the source. `bimi` is the logo the owner publishes for mail, which can differ from the one in the browser tab.
- A subdomain without an icon gets the one of its domain. See [Subdomains](../api/overview.md#subdomains).
- To decide yourself, put [your own file](../self-hosting/overrides.md) on the server.

## The logo is hard to see

Bare icons have no background. Use a [badge](./badges.md), or give the icon the plate colour from its [palette](./themes.md).

## Off-centre or clipped on your own plate

Follow `X-Icon-Fill` and `X-Icon-Offset`, or let [`badgeStyles`](../clients/javascript.md#your-own-badge) do it. See [Your own badge](./badges.md#your-own-badge).

## Everybody gets `429`

Behind a proxy the server sees one address for all visitors. Set `client_ip.source`; see [Behind a proxy](../self-hosting/tls.md#behind-a-proxy).
