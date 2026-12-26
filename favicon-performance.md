---
title: "Favicon performance: size, 404s, caching and priority"
description: "What a favicon costs your page and your server: load timing, weights measured on 65 popular sites, 404 pages, compression, caching and pages full of icons."
date: 2026-12-27
banner: A home-made rocket sled races over a salt flat with one small orange tile on top
---

# Favicon performance: size, 404s, caching and priority

A favicon does not block rendering, so it will not slow down your first paint. The favicon performance problems worth fixing are on the server: a missing `/favicon.ico` that is answered with a full 404 page, and an `.ico` file sent without compression. A page that lists many sites' icons is a separate case, covered at the end.

We requested the icons of 65 popular sites to see how common this is:

- 13 sites had no image at `/favicon.ico`.
- For a missing icon, the median answer was 6,042 bytes. The median real `/favicon.ico` was 2,743 bytes.
- 14 of 43 ICO files came uncompressed. Gzip would cut them by 87%.

## Does a favicon block rendering?

No. In the HTML specification an element blocks rendering [only if its type says so](https://html.spec.whatwg.org/multipage/urls-and-fetching.html#blocking-attributes) or the page asks for it, and icon links do neither. Browsers also start the download late or give it a low priority:

| Browser | Starts | Priority |
| --- | --- | --- |
| Chrome 159 | [after the `load` event](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/frame/local_frame.cc#L3572) | High |
| Firefox 162 | [once `<head>` is parsed](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/actors/LinkHandlerChild.sys.mjs#L42) | [Behind other requests](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L203) |
| WebKit in Safari 27.3 | [just before the `load` event](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/dom/Document.cpp#L4438) | [Low](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/loader/icon/IconLoader.cpp#L72) |

This comes from the source code, not from a running browser. Chrome's "High" looks odd, but it is a side effect. Chrome loads the icon as [raw data](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/loader/threadable_loader.cc#L215), and raw data [is High by default](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/platform/loader/fetch/resource_fetcher.cc#L179). By then the page has loaded, so there is little left to compete with.

Chrome also keeps icons in its own database and [asks again after 7 days](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_backend.cc#L35). So a repeat visit in the same week usually causes no icon request at all.

### Do not preload the favicon or put it in Early Hints

Preloading moves a request that can wait to the front, where it competes with your CSS and main image. Chrome's guide to [103 Early Hints](https://developer.chrome.com/docs/web-platform/early-hints), which let a server name files before the page is ready, recommends them for render-blocking files and for whatever drives your paint metrics. A favicon is neither.

## A missing favicon.ico can cost more than the icon

When a page has no `rel="icon"` link, browsers [may ask for `/favicon.ico`](https://html.spec.whatwg.org/multipage/links.html#rel-icon). If the file is missing, many servers pass the request to the application. That can mean a session, a database query and a branded "page not found" that nobody will see.

![Bytes sent for one icon request. SVG icon: median 824, upper quarter from 1,049. favicon.ico: median 2,743, upper quarter from 5,267. Missing icon: median 6,042, upper quarter from 21,552.](images/favicon-performance-missing-icon.svg)

We asked each site for an `.ico` file that does not exist:

- 56 sites answered 404 and 9 answered 200.
- 59 of the 65 answers were HTML pages.
- 28 answers were over 10 KB as sent. The largest was 170 KB, sent without compression. Another was 115 KB and unpacks to 1.3 MB.

A 200 with HTML is the worst answer, because your logs show no error. Chrome also [remembers a 404](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc#L536) and [skips that icon](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc#L735) until it is restarted or the page is hard reloaded. It does not remember a 200 without an image, so later pages can ask again. Single-page apps send such answers when every unknown path returns `index.html`.

To find these requests in an access log in the common format, with status and bytes sent:

```bash
awk '$7 ~ /^\/favicon\.ico/ {n[$9]++; b[$9]+=$10}
  END {for (s in n) print s, n[s] " requests", b[s] " bytes"}' access.log
```

### Answer favicon.ico in nginx

The fix is to put a real file there, in the folder that `root` names. This block also keeps a missing one away from the application:

```nginx
location = /favicon.ico {
  try_files $uri @no_icon;
  access_log off;
  add_header Cache-Control "public, max-age=86400";
}

location @no_icon {
  access_log off;
  add_header Cache-Control "public, max-age=3600" always;
  return 404 "no icon";
}
```

The text after `404` matters. Without it, a server-wide `error_page 404` takes over and sends the big page again. An `add_header` in a location also [switches off the ones inherited](https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header) from the server block, so repeat any security headers you need. Leave out `access_log off` until you have fixed what the log shows.

### Answer favicon.ico in Caddy

```text
example.com {
	encode

	handle /favicon.ico {
		root /srv/www
		@found file
		handle @found {
			header Cache-Control "public, max-age=86400"
			file_server
		}
		handle {
			header Cache-Control "public, max-age=3600"
			respond "no icon" 404
		}
	}

	handle {
		reverse_proxy localhost:3000
	}
}
```

We ran both on nginx 1.31.11 and Caddy 2.11.9. A missing icon costs 7 bytes plus headers.

For an internal tool with no icon at all, `<link rel="icon" href="data:,">` in the page stops the automatic request. One of the 65 sites does this.

## How big should a favicon be?

No standard sets a limit. We suggest under 2 KB for an SVG and under 5 KB for an ICO, both as sent, because most sites in the sample manage that:

| File | Count | Median size | Median sent | Largest sent |
| --- | --- | --- | --- | --- |
| `/favicon.ico`, any format | 52 | 5,430 B | 2,743 B | 91,302 B |
| Linked SVG | 9 | 1,741 B | 824 B | 1,554 B |
| Linked PNG | 55 | 1,352 B | 1,352 B | 84,434 B |
| Linked ICO | 36 | 8,754 B | 3,648 B | 62,699 B |

The extreme case was a 728 KB `favicon.ico` holding seven uncompressed images of up to 196 px. Gzip hides it well: 14 KB are sent. The browser still has to unpack all of it for a 16 px picture.

An ICO needs [16, 32 and 48 px](./favicon-sizes.md) at most. Larger pictures belong in separate PNG files.

## Compress ICO and SVG files

SVG is text, so gzip helps. ICO is less obvious: people treat it as a finished image format, but 39 of the 43 ICO files we got held only uncompressed bitmaps. That is why so many weigh about 15 KB: 16, 32 and 48 px at four bytes per pixel, plus a mask.

![The same icon in four forms: ICO with bitmaps 15,086 bytes, ICO with PNG inside 1,987, ICO with bitmaps after gzip 1,176, SVG 368.](images/favicon-performance-ico-weight.svg)

Bitmaps plus gzip beat PNG inside the ICO here, because PNG data hardly shrinks again. Our logo is a very simple shape, so expect smaller savings on a detailed icon. [Favicon formats](./favicon-formats.md) explains what an ICO can hold.

nginx compresses [only `text/html` by default](https://nginx.org/en/docs/http/ngx_http_gzip_module.html#gzip_types). Add both icon types to your existing list:

```nginx
gzip on;
gzip_vary on;
gzip_min_length 512;
gzip_types image/x-icon image/svg+xml;
```

This took our 15,086 byte ICO to 1,495 bytes at nginx's default level 1, and to 1,176 at level 6. In Caddy, `encode` alone is enough: [its default list](https://caddyserver.com/docs/caddyfile/directives/encode) has both types. Leave PNG and WebP out, as they are already compressed.

Check your own site. For an ICO with bitmaps the second number should be far smaller:

```bash
url=https://example.com/favicon.ico
curl -so /dev/null -w '%{size_download} plain\n' "$url"
curl -so /dev/null -w '%{size_download} gzip\n' -H 'Accept-Encoding: gzip' "$url"
```

## Cache headers for favicons

Of the 52 working `/favicon.ico` files, 21 could be cached for a week or longer. Another 11 had no `max-age`, 8 had less than an hour, and one forbade caching. We suggest:

| File | Header |
| --- | --- |
| `/favicon.ico` | `public, max-age=86400` |
| Icon with a version in its name | `public, max-age=31536000, immutable` |
| Missing icon | `public, max-age=3600` |

A day is a compromise for `/favicon.ico`, whose name cannot change. If your logo changes once in five years, a week is fine. To replace an icon that is already cached, see [favicon not updating](./favicon-not-updating.md).

## Is a data: URI favicon faster?

Usually not. It saves one request that nobody was waiting for, and adds its weight to every HTML page, inside the `<head>`, before the browser gets to your content. HTML is often not cached, so visitors pay on each page view.

We put our logo into the home page of nginx.org as base64 and compressed the result with gzip:

| Icon | File | Added to the HTML | Added after gzip |
| --- | --- | --- | --- |
| SVG | 368 B | 543 B | 358 B |
| ICO, 32 px | 4,286 B | 5,766 B | 669 B |
| ICO, 16, 32 and 48 px | 15,086 B | 20,166 B | 1,724 B |

A tiny SVG is harmless. It makes sense for a single HTML file that must work alone, such as a report or an offline tool. A strict Content-Security-Policy needs `data:` in [`img-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/img-src) for it.

## Pages that show many favicons at once

In a link list, a search page or a feed reader, favicons are ordinary `<img>` elements. They start early and compete with your content.

```html
<img src="/icons/example.com.svg" alt="" width="16" height="16"
     loading="lazy" decoding="async">
```

- **Set `width` and `height`.** The space is reserved, so [the text does not jump](https://web.dev/articles/browser-level-image-lazy-loading). Chrome also raises the priority of the first five images it finds, unless it knows [they are small](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/platform/loader/fetch/resource_fetcher.cc#L751). With no size in the HTML, five favicons can use up that boost before your main image gets it.
- **Use `loading="lazy"` below the first screen.** Chrome then loads an icon when it is [within 1,250 px of the screen on a fast connection](https://web.dev/articles/browser-level-image-lazy-loading), or 2,500 px on 3G.
- **Leave `alt` empty** when the site's name stands beside the icon.
- **Serve them from one host over HTTP/2 or HTTP/3.** With HTTP/1.1, browsers open [about six connections per host](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Connection_management_in_HTTP_1.x). A hundred icons then need at least 17 rounds, or 1.7 seconds at 100 ms each. HTTP/2 sends them side by side on one connection, and its specification recommends allowing [at least 100 at a time](https://www.rfc-editor.org/rfc/rfc9113.html#section-6.5.2).

Do not link to each site's own `/favicon.ico`. Every new host needs its own DNS lookup, connection and TLS handshake, and you inherit every weight in the table above. Fetch the icons on your server and cache them, or use a favicon service.

favicons.page is ours and sends all icons from one host as SVG. It has two weak spots: a third party [sees which icons your visitors load](./favicon-service-privacy.md), and an icon nobody has asked for before can first come back as [a generated placeholder](https://favicons.page/docs/api/fallbacks). See [favicon APIs compared](./favicon-api-comparison.md) for the alternatives.

## How we measured

On 27 December 2026 we took [our list of 100 popular sites](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100.txt) and opened each home page with curl from one connection in Europe, with the User-Agent of desktop Chrome. 29 domains gave no usable page: they refused the script, showed a bot check, or are not websites. Six more led to a site we already had. That left 65.

For each site we requested the linked `rel="icon"` files (at most eight), `/favicon.ico` and one `.ico` name that does not exist, at most one request a second per site. We offered gzip, Brotli and Zstandard. "Sent" is the response body as transferred, without headers. "Size" is the same file unpacked.

Large sites answer differently by region and client. We repeated the run with two other User-Agent strings, which left 63 and 64 usable sites. The median `/favicon.ico` was then 3.1 and 3.2 KB, and the median answer for a missing icon 8.7 and 6.1 KB.
