---
title: "Google favicon API: sizes, parameters and traps"
description: "How the Google favicon API behaves today: which sizes really work, what the globe and its 404 mean, plus caching, CORS, robots.txt, terms and privacy."
date: 2026-12-27
banner: A huge brass machine in a factory hall drops one tiny orange tile from its funnel
---

# Google favicon API: sizes, parameters and traps

The Google favicon API is one URL that returns a site's icon as a small PNG, sometimes a JPEG: `https://www.google.com/s2/favicons?domain=github.com&sz=64`. It needs no key, but Google does not document it. Ask for 16, 24, 32, 48, 64, 96, 128, 180 or 256 pixels: other sizes, such as 100 or 512, silently give you 16.

```html
<img src="https://www.google.com/s2/favicons?domain=mozilla.org&sz=64"
     width="32" height="32" alt="" loading="lazy" referrerpolicy="no-referrer">
```

We tested everything below with curl on 27 December 2026, from one connection in Europe. Any of it can change without notice.

## What Google documents about it

Almost nothing. We found no documentation for this URL on Google's developer or support sites. Google's page on [favicons in Search](https://developers.google.com/search/docs/appearance/favicon-in-search) covers your own site's icon and does not mention it.

The best public source is Chrome's code, which [calls the same service](https://github.com/chromium/chromium/blob/main/components/favicon/core/large_icon_service_impl.cc) at `t0.gstatic.com/faviconV2`. It shows the service is in real use. It promises nothing to other callers.

## How the s2/favicons redirect works

![Diagram: www.google.com/s2/favicons answers with a 301 that is cached for 30 minutes and points to faviconV2 on t0 to t3.gstatic.com. That address returns either an icon with status 200, cached for 7 days, or a 16 by 16 globe with status 404 and no cache header.](images/google-favicon-api-redirect.svg)

```bash
curl -sIL "https://www.google.com/s2/favicons?domain=github.com&sz=128" |
  grep -iE '^(HTTP|location|cache-control|content-(type|location))'
```

The output, with the long address wrapped:

```text
HTTP/2 301
location: https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON
          &fallback_opts=TYPE,SIZE,URL&url=http://github.com&size=128
cache-control: public, max-age=1800
content-type: text/html; charset=UTF-8
HTTP/2 200
content-location: https://github.githubassets.com/favicons/favicon.svg
cache-control: public, max-age=604800
content-type: image/png
```

`content-location` names the file Google used, which helps when the icon looks wrong. The number after `t` varies from 0 to 3 between requests.

If your site has a Content Security Policy, `img-src` must allow both hosts, because [redirect targets are checked too](https://www.w3.org/TR/CSP3/#source-list-paths-and-redirects):

```nginx
add_header Content-Security-Policy
  "img-src 'self' https://www.google.com https://*.gstatic.com";
```

## Parameters

| `s2/favicons` | `faviconV2` | What it does |
| --- | --- | --- |
| `domain` | `url` | The site. `domain` takes a host or a full URL, `url` needs `http://` or `https://` |
| `domain_url` | `url` | Works like `domain` with a full URL |
| `sz` | `size` | Size in pixels, 16 if missing |
| none | `client` | Required. `SOCIAL` and `chrome` work, a made-up value gives the globe |
| none | `fallback_opts` | What may differ from the request. Without `SIZE`, GitHub at 64 px gave the globe |
| none | `min_size` | Smallest icon you accept. Google looks for a larger file or sends the globe |
| none | `drop_404_icon` | `true` removes the globe and leaves an empty 404 |

The names on the left are not interchangeable: `s2/favicons` ignores `size`, `min_size` and `drop_404_icon`. Chrome's code sends `min_size` and `fallback_opts` but does not explain them, so their meaning here is our reading of the results.

Encode international names. `m%C3%BCnchen.de` and `xn--mnchen-3ya.de` worked, a raw `münchen.de` in curl got a 400. `github.com:443` got an HTML 404 page, while `https://github.com:443` worked.

## Sizes the Google favicon API really returns

We requested every size from 1 to 300 for mozilla.org and vuejs.org. The same thirteen values are served for both. Everything else came back as 16 px, including 320, 384, 512 and 1024.

![Chart of requested against returned size for mozilla.org. Only 12, 16, 24, 28, 32, 40, 48, 50, 64, 96, 128, 180 and 256 are served; 256 returns 196 pixels. All other values return 16 pixels.](images/google-favicon-api-sizes.svg)

Chrome's code [lists ten of them](https://github.com/chromium/chromium/blob/main/components/favicon/core/large_icon_service_impl.cc) as supported: 16, 24, 32, 48, 50, 64, 96, 128, 180 and 256. We would not rely on 12, 28 and 40. Note that 120, 152 and 192, common icon sizes elsewhere, are missing.

```bash
for s in 48 64 100 128 192 256; do
  curl -sL "https://www.google.com/s2/favicons?domain=mozilla.org&sz=$s" -o icon.png
  echo "sz=$s: $(file -b icon.png | cut -d, -f2)"
  sleep 1
done
```

```text
sz=48:  48 x 48
sz=64:  64 x 64
sz=100:  16 x 16
sz=128:  128 x 128
sz=192:  16 x 16
sz=256:  196 x 196
```

A supported size is still only a wish. Chrome's own header file calls it [a hint, with no guarantee](https://github.com/chromium/chromium/blob/main/components/favicon/core/large_icon_service.h). Google often returned a smaller icon:

| Site | `sz=64` | `sz=128` | `sz=256` |
| --- | --- | --- | --- |
| wikipedia.org | 64 | 128 | 160 |
| stackoverflow.com | 64 | 128 | 180 |
| nytimes.com | 64 | 128 | 144 |
| github.com | 32 | 32 | 32 |
| news.ycombinator.com | 18 | 18 | 18 |
| docs.python.org | 16 | 16 | 16 |

The last three sites have SVG icons, which could be drawn at any size. Their files declare a `width` and `height` of 32, 18 and 16, and Google stopped there. The SVG of vuejs.org has only a `viewBox`, and it came back at 256 px.

### Get a larger icon with min_size

A small answer does not prove that the site has nothing larger. Call `faviconV2` with `min_size`, and Google skips files below that size:

| Site at `size=64` | Without `min_size` | `min_size=32` |
| --- | --- | --- |
| docs.python.org | 16, from an SVG | 48, from `favicon.ico` |
| news.ycombinator.com | 18, from an SVG | 64, from `favicon.ico` |
| ebay.com | 16 | the globe, status 404 |

### Shape and format vary

Icons are not always square: pypi.org returned 32 × 30. Set `width` and `height` on the `<img>`, and add `object-fit: contain`.

At 128 px, imdb.com and vitejs.dev came back as JPEG, which has no transparency. Read `Content-Type` before you save the file as `.png`.

### Pick a size for sharp screens

This helper picks the next served size:

```ts
const SIZES = [16, 24, 32, 48, 64, 96, 128, 180, 256];

function googleIcon(host: string, cssPixels: number, density = 2): string {
  const wanted = cssPixels * density;
  const size = SIZES.find((s) => s >= wanted) ?? 256;
  const url = new URL("https://www.google.com/s2/favicons");
  url.searchParams.set("domain", host);
  url.searchParams.set("sz", String(size));
  return url.href;
}
```

## The default globe is a 404 with a picture

When Google has no icon, it sends a grey-blue globe with status 404. The globe is always 16 × 16 and 726 bytes, even at `sz=128`:

```bash
curl -sIL "https://www.google.com/s2/favicons?domain=example.com&sz=128" |
  grep -iE '^(HTTP|cache-control|content-(type|length))'
```

```text
HTTP/2 301
content-length: 332
cache-control: public, max-age=1800
content-type: text/html; charset=UTF-8
HTTP/2 404
content-type: image/png
content-length: 726
```

**`onerror` does not fire for it.** The HTML standard tells browsers to [ignore the response status](https://html.spec.whatwg.org/multipage/images.html#images-processing-model) when they decide whether an image is valid. Checking for a width of 16 is not safe, because real icons can be 16 px too.

To show your own placeholder, call `faviconV2` directly with `drop_404_icon=true`. The body is then empty, which is not a valid image, so `onerror` runs:

```js
const query = new URLSearchParams({
  client: "SOCIAL",
  type: "FAVICON",
  fallback_opts: "TYPE,SIZE,URL",
  url: "https://example.com",
  size: "64",
  drop_404_icon: "true",
});
const img = document.querySelector("#site-icon");
img.onerror = () => {
  img.onerror = null;
  img.src = "/icons/placeholder.svg";
};
img.src = `https://t1.gstatic.com/faviconV2?${query}`;
```

Add `min_size: "32"` to get the placeholder instead of a tiny icon as well. `drop_404_icon` appears in no Google source we could find, so keep a check that it still works.

A new or private site gets the globe as well. A comment in Chrome's code says the service [never triggers a crawl](https://github.com/chromium/chromium/blob/main/components/favicon/core/large_icon_service_impl.cc) of the URL you ask for, so asking again should not help. `localhost`, `192.168.1.1` and `8.8.8.8` returned the globe too, but `1.1.1.1` had an icon.

## http, https, subdomains and paths

**http and https can differ.** A bare domain is sent on as `http://`. For nine of ten sites we got the same icon with both schemes, but `www.google.com` returned two different ones. In our [test of 80 sites](./favicon-api-comparison.md), one had an icon only with `http://` and two only with `https://`. If you get the globe, try the other scheme before you give up.

**Subdomains are separate sites.** `docs.github.com` has its own icon. An invented subdomain of github.com got the globe, not GitHub's icon. If you want a fallback to the main domain, make that second request yourself.

**Login pages leak through.** `mail.google.com` returned the icon of `accounts.google.com`, where signed-out visitors land. Expect the same for other apps behind a login.

**Paths can matter.** `google.com/maps` returned the Maps icon, but `https://www.google.com/maps` returned the Google "G". Send only the scheme and host unless you need a path. It is more predictable and reveals less.

## Caching and stale icons

| Response | Browser may keep it |
| --- | --- |
| The 301 from `s2/favicons` | 30 minutes |
| An icon | 7 days |
| The globe | No lifetime given |

Icons carry `Last-Modified`, and a request with `If-Modified-Since` got a 304. How often Google looks for a new icon is unknown, and we found no way to force it. If the old icon is your own, see [favicon not updating](./favicon-not-updating.md).

Rate limits are not published. Several hundred requests at roughly one a second all got a normal answer, which says nothing about heavier use.

## CORS: fine in an img tag, blocked in fetch()

Neither address sends `Access-Control-Allow-Origin`. An `<img>` works. Reading the image from JavaScript with `fetch()` does not, and drawing it on a canvas [taints the canvas](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image), so you cannot read a dominant colour from it. Do not add `crossorigin` to the tag: the image then fails to load.

## Terms: robots.txt disallows both addresses

Google's terms forbid [automated access that violates robots.txt](https://policies.google.com/terms) and similar machine-readable instructions. For all crawlers without their own rules, [www.google.com](https://www.google.com/robots.txt) has `Disallow: /s2`, with exceptions that do not include favicons. [gstatic.com](https://t1.gstatic.com/robots.txt) disallows everything except `/images`.

We found no statement from Google on how this applies to a server job that collects icons, or to an `<img>` in a visitor's browser. This is a description of the published rules, not legal advice. Ask a lawyer before you build a product on it. The icons also belong to their owners: see [favicon copyright and trademarks](./favicon-copyright-trademark.md).

## Privacy: Google sees the domain and your visitor

With an `<img>`, each visitor's browser tells Google which domain you show. Google's privacy policy says its services collect [the IP address, time and referrer URL](https://policies.google.com/privacy) of requests. `referrerpolicy="no-referrer"` hides your page, not the domain or the IP address.

`s2/favicons` is on google.com, so cookies of that domain can go along where the browser allows [third-party cookies](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies). A direct request to gstatic.com does not carry them.

Chrome's developers left themselves [a warning](https://github.com/chromium/chromium/blob/main/components/favicon/core/large_icon_service.h) about this: use the function only for URLs that are not privacy sensitive, or for users who already sync their history with Google. For bookmarks, mail or passwords, read [what favicon services learn about your users](./favicon-service-privacy.md) first.

## Alternatives to Google's favicon API

- **In a Chrome extension:** the [`_favicon` API](https://developer.chrome.com/docs/extensions/how-to/ui/favicons) is documented. It needs the `favicon` permission.
- **DuckDuckGo:** `https://icons.duckduckgo.com/ip3/github.com.ico` returns the icon file. A missing icon is a 404 with a picture here as well, and there is no size parameter.
- **favicons.page, which is ours:** [documented and open source](https://favicons.page/docs/guide/get-favicon), with CORS, and it returns SVG. It has no PNG output, and the first request for an unknown site may return a placeholder.
- **Your own server:** [run an open source service](./self-hosted-favicon-services.md) or [write a fetcher](./build-favicon-fetcher.md). This keeps the domains private.

The [favicon API comparison](./favicon-api-comparison.md) runs these on the same set of sites.
