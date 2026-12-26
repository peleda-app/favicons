---
title: "Favicon API comparison: 9 endpoints tested on 60 sites"
description: "Nine keyless favicon endpoints tested on the same 60 sites: icons found, pixel size, speed, status codes, caching and CORS, plus which one to use."
date: 2026-12-27
banner: A vending machine on a railway platform has dropped a sharp, a blurred and a blank tile
---

# Favicon API comparison: 9 endpoints tested on 60 sites

For small icons next to links, Google's faviconV2 was the fastest favicon API on a first request in our test, but Google does not document it. Vemetric, Icon Horse and favicons.page let your JavaScript see whether an icon is real. For company logos in a commercial product, look at Logo.dev or Brandfetch, which need a free key.

favicons.page is our own service. It did worst on the first request, as the chart shows.

## Which favicon APIs still work

These services answered without a key on 26 December 2026, and we measured them:

- Google `s2/favicons`, and `faviconV2`, the address it redirects to
- DuckDuckGo `icons.duckduckgo.com`
- Yandex `favicon.yandex.net`
- [Icon Horse](https://icon.horse/docs.html)
- [favicon.im](https://favicon.im/), which redirects to `a.favicon.im`, the address its page now recommends
- [Vemetric Favicon API](https://vemetric.com/favicon-api)
- [Twenty Icons](https://github.com/twentyhq/favicon)
- favicons.page

These we did not measure:

- **Clearbit Logo API is closed.** Clearbit [ended it after 8 December 2025](https://clearbit.com/changelog), and `logo.clearbit.com` no longer has an IP address.
- **Favicon Kit is closed.** Its author [retired it in March 2025](https://github.com/faviconkit). The API address now redirects to a 1×1 pixel image.
- **Logo.dev and Brandfetch need a key.** Their terms are below.
- **unavatar** allows [25 anonymous requests a day](https://unavatar.io/docs) per IP address, fewer than this test needs.
- **favicon.is** [asks Google's favicon cache](https://favicon.is/) before it looks at the site, so we expected mostly Google's icons again.

Some of the tested services share a source too. Vemetric [falls back to Google](https://github.com/vemetric/favicon-api#fallback-strategy) when a site gives it nothing. The published code of Twenty Icons [asks both the site and Google](https://github.com/twentyhq/favicon/blob/main/src/favicon/favicon.service.ts).

## Icons found: first request and a later one

![Bar chart of icons found for 60 sites. Twenty Icons 51, Icon Horse 49, favicon.im 48 and later 50, Google s2 48, Google faviconV2 47, DuckDuckGo 46 and later 47, Vemetric 46, Yandex 45, favicons.page 34 and later 53. At least one service had an icon for 54 sites.](images/favicon-api-comparison-found.svg)

Times are medians over all 60 sites, each on a new connection. The last two columns describe the second round.

| Service | First request | Second request | 128 px or larger | Format |
| --- | ---: | ---: | ---: | --- |
| Google s2 | 0.18 s | 0.17 s | 28 of 48 | PNG, some JPEG |
| Google faviconV2 | 0.09 s | 0.08 s | 28 of 47 | PNG, some JPEG |
| DuckDuckGo | 0.21 s | 0.19 s | 6 of 47 | ICO or PNG |
| Yandex | 0.34 s | 0.35 s | none, all 120 px | PNG |
| Icon Horse | 0.45 s | 0.08 s | 29 of 49 | PNG |
| favicon.im | 0.33 s | 0.16 s | 25 of 50 | PNG, ICO, SVG, JPEG |
| Vemetric | 0.69 s | 0.06 s | 46 of 46, resized | PNG, some SVG, JPEG, WebP |
| Twenty Icons | 0.24 s | 0.08 s | 36 of 51 | PNG |
| favicons.page | 0.80 s | 0.10 s | 53 of 53, vector | SVG |

A gap of two or three icons means little with 60 sites. These differences are larger:

- **The first request can be slow.** At Icon Horse and favicon.im, seven of the 60 first requests each took more than 7 seconds. All seven at Icon Horse were sites where it found nothing.
- **Large does not mean sharp.** Yandex and Vemetric enlarge small originals. The 16 px icon of bafa.de arrived as a blurred 120 px or 128 px picture. An SVG traced from a small bitmap has no more detail either.
- **An icon can be wrong.** Yandex returned a colourful letter S for bit.ly, where the others had Bitly's logo. Twenty Icons squashed a wide newspaper logo into a square.

At Google, `http` and `https` can give different results. `s2/favicons` asks for `http://` unless you pass a full address with `https://`, and we gave faviconV2 `https://`. Of 80 sites, these 60 and the 20 below, one had an icon only with `http://` and two only with `https://`.

We also tried 20 obscure sites, ranked between 500,000 and 1,000,000. In the second round Google faviconV2 and favicons.page found 16, Vemetric 15, and Icon Horse only 7.

### Where favicons.page loses

- **The first answer is often a placeholder.** If the icon is not ready after 1.5 seconds, you get [a generated pattern marked `queued`](https://favicons.page/docs/api/fallbacks). That happened for 20 of the 60 sites. A later request got the icon for 19 of them.
- **Tracing is not pixel exact.** Bitmaps are [redrawn as vectors](https://favicons.page/docs/guide/sources), as 40 of the 53 icons were. The eagle of bafa.de became a blob, and the play button of youtube-nocookie.com lost its shape. One of the 20 obscure sites came back as a plain white square, although we counted it as found.
- **Five of the 53 icons came from rivals.** When a site gives us nothing, our server asks Vemetric, which may ask Google in turn, or DuckDuckGo. The `X-Icon-Upstream` header names the source.
- **It is one small operator.** There is no uptime promise and no support contract.

## What each API returns for an unknown site

We asked each service for five domain names that do not exist. The cache column is the browser lifetime of a real icon.

| Service | Unknown site | How to get a 404 | Cache | CORS |
| --- | --- | --- | --- | --- |
| Google, both | 404 with a 16 px globe | default | 7 days | no |
| DuckDuckGo | 404 with a grey arrow | default | 30 days | no |
| Yandex | 200 with a 1×1 PNG | no way known | 12 hours | yes |
| Icon Horse | 200 with a letter tile | `?fallback=404` | 1 day | yes |
| favicon.im | 200 with a grey "f" | `?throw-error-on-404=true` | 7 to 9 days | no |
| Vemetric | 200 with a grey globe | `?default=none` | 7 days | yes |
| Twenty Icons | 404 with plain text | default | 186 days | no |
| favicons.page | 200 with a pattern | not possible | 7 days | yes |

Three traps follow from this:

- **A 404 with a picture does not trigger `onerror`.** The HTML standard tells browsers to [ignore the status of an image](https://html.spec.whatwg.org/multipage/images.html#images-processing-model) and display it. With Google and DuckDuckGo, your `<img>` shows their placeholder. The [Google article](./google-favicon-api.md) has a workaround. The 404 answers of the other services are not images, so `onerror` works.
- **Misses can stick.** Twenty Icons lets browsers keep its 404 for 186 days too. Vemetric's placeholder stays for 7 days.
- **Without CORS, a script cannot read the answer.** An `<img>` works everywhere, but `fetch()` from your page fails and shows neither the status nor the pixels. A script can still read `naturalWidth` of a loaded `<img>`, which is 1 for Yandex's placeholder.

Icon Horse and favicons.page both send CORS headers and `X-Icon-Fallback: true` with a placeholder, so you can draw your own. Vemetric sends CORS headers with its `?default=none` 404, so there `res.ok` is enough.

```js
async function siteIcon(domain) {
  const res = await fetch(`https://icon.horse/icon/${domain}`);
  if (!res.ok || res.headers.get("x-icon-fallback") === "true") return null;
  return URL.createObjectURL(await res.blob());
}
```

## Keys, limits and terms

| Service | Key | Published limit or condition |
| --- | --- | --- |
| Google | no | No terms for this API; the [general terms](https://policies.google.com/terms) forbid automated access against `robots.txt`, which [disallows `/s2`](https://www.google.com/robots.txt) |
| DuckDuckGo, Yandex | no | We found no terms for use by other sites |
| Icon Horse | no | [1,000 icons a month](https://icon.horse/) free, [about 60 uncached requests a minute](https://icon.horse/docs.html) per IP address, [no uptime guarantee](https://icon.horse/privacy.html) |
| favicon.im | no | [Rate limited](https://favicon.im/), the number is not published |
| Vemetric | no | [States that it has no rate limits](https://vemetric.com/favicon-api) |
| Twenty Icons | no | None in its [README](https://github.com/twentyhq/favicon) |
| favicons.page | no | [Rate limit per network](https://favicons.page/docs/api/overview), no monthly quota |
| Logo.dev | yes | [500,000 requests a month](https://www.logo.dev/pricing) free, with a link back in commercial projects |
| Brandfetch | yes | [1,000,000 requests a month](https://docs.brandfetch.com/logo-api/overview) free, no link back |

DuckDuckGo [describes its icon service](https://duckduckgo.com/duckduckgo-help-pages/privacy/favicons/) as a part of its own search. Treat all three search engine addresses as things that may change without notice.

With both logo services, the browser must load the image from their address. [Logo.dev](https://www.logo.dev/pricing) asks you not to proxy or copy images from its CDN, but lets you store what its separate, credit-based API returns. [Brandfetch](https://docs.brandfetch.com/logo-api/overview) redirects requests that look automated, and sells self-hosted logos only in its Enterprise plan.

A free API does not give you rights to the logos. See [copyright and trademarks](./favicon-copyright-trademark.md).

## Which favicon API to use

- **Small icons in an internal tool or prototype:** Google faviconV2. Read [its parameters, traps and terms](./google-favicon-api.md) first.
- **Company logos in a commercial product:** Logo.dev or Brandfetch. We have not measured their coverage or quality.
- **You must know whether the icon is real:** Vemetric with `?default=none`, or Icon Horse within its free quota. Icon Horse can take several seconds for a site without an icon.
- **One PNG size for a layout:** Vemetric. Small originals will look soft.
- **SVG at any size:** favicons.page, if a placeholder on the first request and traced shapes are acceptable.
- **Private lists, such as mail or passwords:** none of them directly. The service sees each domain and your user's address. [What favicon services learn](./favicon-service-privacy.md) shows the alternatives.
- **It must keep working for years:** [run a service yourself](./self-hosted-favicon-services.md), or store the icons on your own server where the terms allow it.

Whichever you choose, keep the address in one setting. Clearbit's users had to replace theirs everywhere.

## How we measured

- **When and where:** 26 December 2026, 22:47 to 22:56 UTC, from one connection in Europe. Your times will differ.
- **Sites:** 60 names from our [popularity lists](https://github.com/peleda-app/favicons/tree/f5117a9fd55d7d9ee2a6907fbc84e337180965de), fixed at that version. We took every fifth name of `top-100.txt`, starting with the third. From `top-10k.txt` without those 100, we took every 247th name, starting with the 125th, until we had 40.
- **Sites without an icon stayed in.** Six of the 60, such as gstatic.com, gave no icon at any service.
- **Requests:** curl with a new connection each time, two rounds, at most about one lookup a second per service. We asked for 128 px where a size can be set, 120 px at Yandex, the larger option at favicon.im, and the default at Icon Horse. DuckDuckGo has no size option. Times include redirects, which Google s2 and favicon.im have.
- **What counts as found:** a 200 answer with a readable image that is not the service's placeholder. We looked at all pictures side by side, but did not subtract wrong or damaged ones.
- **Our own cache:** four of the 60 icons were already stored on our server. We cannot see how many the others had.
