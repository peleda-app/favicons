---
title: Favicon not updating? Find the stale cache and fix it
description: Find which cache still holds your old favicon, then fix it with a new file name, the right headers and working steps for Chrome, Firefox and Safari.
date: 2026-12-27
banner: A grey tile frozen in a block of ice inside an old fridge
---

# Favicon not updating? Find the stale cache and fix it

A favicon that is not updating is almost always an old copy in a cache: in the browser's HTTP cache, in its separate icon database, or on your CDN. The fix that works for every visitor is to give the new icon a new URL:

```html
<!-- before -->
<link rel="icon" href="/icons/favicon-v2.svg" type="image/svg+xml" sizes="any">

<!-- after -->
<link rel="icon" href="/icons/favicon-v3.svg" type="image/svg+xml" sizes="any">
```

If only your own browser is behind, press Ctrl+Shift+R (Cmd+Shift+R on a Mac) in Chrome or Firefox. In Firefox this needs version 154 or later.

## Where favicons are cached

![Diagram: a favicon request passes the browser's icon database, the browser's HTTP cache and the CDN before it reaches the server. Service workers, home screens and Google Search keep separate copies.](images/favicon-not-updating-layers.svg)

| Copy | How long it can stay old | What clears it |
| --- | --- | --- |
| Chrome's icon database | 7 days, then Chrome asks again on the next visit | Reload, new URL |
| Browser HTTP cache | Until `max-age` ends, longer in Firefox | Hard reload, new URL |
| CDN | Until its own time limit ends | Purge, new URL |
| Service worker cache | As long as its code says | A fix in the worker |
| Home screen icon | Often until the user acts | See [below](#favicon-on-the-home-screen-does-not-change) |
| Google Search | Until the next crawl, days to weeks | A recrawl request |

## Find the cache that holds the old favicon

Work from the server towards the browser. Replace the address and the local path with yours:

```bash
url=https://example.com/favicon.ico

# 1. Status, redirects, type and age
curl -s -o /dev/null -D - "$url" |
  grep -iE '^(HTTP|location|content-type|cache-control|age|last-modified)'

# 2. What visitors get, what an uncached URL gets, what you built
curl -sL "$url" | shasum -a 256
curl -sL "$url?check=$(date +%s)" | shasum -a 256
shasum -a 256 public/favicon.ico
```

Then take the first line that matches:

- **The status is not 200, or the type is `text/html`.** The file is missing or redirected. See [404 and 301 traps](#404-and-301-traps).
- **The first hash is old, the second is new.** The CDN holds the old file. Purge that URL.
- **Both hashes are old.** The new file is not deployed, or the CDN ignores query strings. Purge the URL and test again.
- **All hashes match, but the page source names another icon.** The HTML is old, or your framework or CMS writes its own tag. See [favicons in frameworks](./favicon-frameworks.md).
- **The page has several icon tags.** The browser may use one you did not replace. Update every file, and read [how browsers choose a favicon](./how-browsers-choose-favicons.md).
- **Everything is new, and a private window shows the new icon.** Only your normal browser profile is behind. Clear it as described below.
- **Everything is new, and a private window is wrong too.** Open the icon URL in a tab. The file itself may be broken or the wrong picture. If Chrome got a 404 for this URL earlier, restart it, because [it remembers that](#404-and-301-traps).

## Change the file name, or add a query string

A new URL works because caches find files by URL. Chrome's icon database does too: its source says it [uses the icon URL as a key](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/image_downloader/multi_resolution_image_resource_fetcher.cc).

`favicon.svg?v=3` is enough for browsers. A new file name is safer, because some CDNs drop the query string. CloudFront's `CachingOptimized` policy [includes no query strings in the cache key](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-cache-policies.html), so `?v=3` can return the same old file. Cloudflare [includes the query string by default](https://developers.cloudflare.com/cache/how-to/cache-keys/).

Change the URL only when the picture changes. Google asks for a [stable favicon URL](https://developers.google.com/search/docs/appearance/favicon-in-search), so do not put a build number or a timestamp in it.

Replace `/favicon.ico` as well and purge it on the CDN. Its name cannot change, and browsers [may ask for it when a page names no icon](https://html.spec.whatwg.org/multipage/links.html#rel-icon).

## Set cache headers for favicons

Three rules cover it:

- HTML: `no-cache`, so that visitors see the new `<link>` at once. The browser may store the page but must check it before use.
- Icons with a version in the name: one year and `immutable`.
- `/favicon.ico`: one day, because its URL stays the same.

In nginx, inside `server`:

```nginx
location ~ \.html$ {
  add_header Cache-Control "no-cache";
}
location = /favicon.ico {
  add_header Cache-Control "public, max-age=86400";
}
location ~ "^/icons/.+-v\d+\.(svg|png|ico)$" {
  add_header Cache-Control "public, max-age=31536000, immutable";
}
```

We ran this in nginx 1.31.11 and read the headers with curl. If your HTML comes from an application, set its header there.

> [!WARNING]
> An `add_header` inside a `location` [cancels every `add_header` from the levels above](https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header). If your `server` block sets security headers, repeat them in these locations. In nginx 1.29.3 and later, `add_header_inherit merge;` in the `server` block keeps them.

Sending no header does not mean "do not cache". Chrome then keeps a file for [a tenth of the time since its `Last-Modified` date](https://github.com/chromium/chromium/blob/main/net/http/http_response_headers.cc). An icon last changed 300 days ago counts as fresh for 30 days.

CDNs have defaults too. Without cache headers from your server, Cloudflare keeps an `.ico`, `.png` or `.svg` file [for 120 minutes](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/).

There is more on lifetimes in [favicon performance](./favicon-performance.md).

## Refresh the favicon in Chrome

Press Ctrl+Shift+R, or Cmd+Shift+R on a Mac. Chrome's code [marks the stored icon as out of date and skips the HTTP cache](https://github.com/chromium/chromium/blob/main/components/favicon/content/content_favicon_driver.cc) for the new download.

A normal reload does only half of this. It marks the stored icon as out of date, but the download may still come from the HTTP cache. With a long `max-age` you get the old picture again.

If the hard reload does not help, open **Delete browsing data**, pick **All time** and select only **Cached images and files**. Chrome then [marks all stored icons as expired](https://github.com/chromium/chromium/blob/main/chrome/browser/browsing_data/chrome_browsing_data_remover_delegate.cc) and fetches each one on the next visit to its site.

The database is an SQLite file named `Favicons` in the profile folder. `chrome://version` shows the exact folder as **Profile Path**. The [default locations](https://chromium.googlesource.com/chromium/src/+/HEAD/docs/user_data_dir.md) for the first profile are:

| System | File |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Google\Chrome\User Data\Default\Favicons` |
| macOS | `~/Library/Application Support/Google/Chrome/Default/Favicons` |
| Linux | `~/.config/google-chrome/Default/Favicons` |

You should not need to delete it. If you do, quit Chrome first. Sites once abused this separate store to recognize visitors: see [favicon supercookies](./favicon-supercookies.md).

History and bookmarks use the same database, which [stores the icon per page address](https://github.com/chromium/chromium/blob/main/components/favicon/core/favicon_database.cc). After a change of the icon URL, a page can keep its old icon there until you open that page again.

## Refresh the favicon in Firefox

In Firefox 154 and later, press Ctrl+Shift+R or Cmd+Shift+R. Before that, a hard reload left favicons alone. The [bug report was opened in 2008 and fixed in July 2026](https://bugzilla.mozilla.org/show_bug.cgi?id=418144), and the [Firefox 154 release notes](https://www.firefox.com/en-US/firefox/154.0/releasenotes/) list the change. The current extended support release, 153, [does not have it](https://github.com/mozilla-firefox/firefox/blob/esr153/browser/modules/FaviconLoader.sys.mjs).

In 153, go to **Settings > Privacy & Security**, choose **Clear browsing data**, set the time range to **Everything** and select only **Temporary cached files and pages**. Then reload the page.

On a normal visit, Firefox asks for the icon with a flag that [accepts any cached copy](https://github.com/mozilla-firefox/firefox/blob/release/browser/modules/FaviconLoader.sys.mjs), and that flag [skips all checks, even for an expired file](https://github.com/mozilla-firefox/firefox/blob/release/netwerk/base/nsIRequest.idl). A short `max-age` on an unchanged URL therefore does not guarantee an update. A new URL does.

Icons for history and bookmarks are in `favicons.sqlite` in the profile folder. Find the folder at `about:support`, next to **Profile Folder**.

## Refresh the favicon in Safari

Safari is closed source, so its exact rules are unknown. Try these in order:

1. In **Safari > Settings > Advanced**, turn on [**Show features for web developers**](https://developer.apple.com/documentation/safari-developer-tools/enabling-developer-features). Choose [**Develop > Empty Caches**](https://developer.apple.com/documentation/safari-developer-tools/develop-menu) and reload the page.
2. Choose **History > Clear History**. Apple lists ["Icons for webpages"](https://support.apple.com/guide/safari/clear-your-browsing-history-sfri47acf5d6/mac) among the data this removes. You also lose the history for the period you select, on all your devices if Safari syncs through iCloud.
3. Quit Safari and move the contents of `~/Library/Safari/Favicon Cache` to the Trash. This comes from a [Macworld guide of 2019](https://www.macworld.com/article/233243/how-to-refresh-the-tiny-tab-icons-in-safari-when-they-start-disappearing.html), and Apple does not document the folder. The folder still exists with Safari 27.3, but we could not confirm that this version uses it.

## 404 and 301 traps

**A 404 is remembered.** When an icon URL returns 404, Chrome [puts it on a list in memory](https://github.com/chromium/chromium/blob/main/components/favicon/core/favicon_handler.cc) and stops asking. If you opened the page before the icon was deployed, a normal reload keeps failing. Incognito windows [share the list](https://github.com/chromium/chromium/blob/main/chrome/browser/favicon/favicon_utils.cc), so they fail too. A hard reload in a normal window or a browser restart clears it. Upload the icon first and change the HTML second.

**A CDN can hold the 404 as well.** Cloudflare's default is [3 minutes](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/) when your server sends no cache headers.

**A 301 can stay for good.** Chrome treats a 301 or 308 without a lifetime as [never stale](https://github.com/chromium/chromium/blob/main/net/http/http_response_headers.cc). If `/favicon.ico` once redirected to an old logo, returning visitors may keep following that redirect after you remove it. Use a 302 for icon redirects, or link the final file directly. For visitors who already have the 301, use a new URL.

**A 200 can be an error page.** Single-page apps often answer unknown paths with `index.html` and status 200. The `content-type: text/html` line in the first check gives it away.

## A service worker can serve the old favicon

Chrome sends favicon requests from your own origin through your service worker, and [skips it only for icons from other origins](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/image_downloader/multi_resolution_image_resource_fetcher.cc). A worker that answers from its cache first will return the old icon until that cache changes.

Let icons go to the network:

```js
const ICONS = /^\/(favicon|apple-touch-icon|icons\/)/;

self.addEventListener("fetch", (event) => {
  const { pathname } = new URL(event.request.url);
  if (ICONS.test(pathname)) return;
  event.respondWith(
    caches.match(event.request).then((hit) => hit ?? fetch(event.request)),
  );
});
```

If the worker also caches HTML, visitors keep the old `<link>` too. A hard reload [bypasses the worker](https://www.w3.org/TR/service-workers/), so a page that is right after a hard reload and wrong after a normal one points here.

## Favicon on the home screen does not change

**iPhone and iPad:** changing `apple-touch-icon` may not change an icon that is already on the home screen. A [WebKit report from 2020](https://webkit.org/b/216197) was closed in 2022 because the fix belongs outside WebKit. A [newer report](https://bugs.webkit.org/show_bug.cgi?id=325369) about installed web apps is open, and its author still saw the old icon on iOS 27.2. Removing the icon and adding it again brings the new one, but for a web app it also deletes the app's stored data.

**Installed web apps in Chrome on a computer:** since Chrome 144, [a changed icon URL in the manifest](https://developer.chrome.com/blog/improvements-to-web-app-updates) offers the user an app update, which they can ignore. If you only replace the file under the same URL, Chrome sees no change and does not download it. See [web app manifest icons](./web-app-manifest-icons.md).

## Google Search still shows the old favicon

Google has its own copy. Ask for a new crawl of your home page with the URL Inspection tool in Search Console, then wait. Google says it can take [several days to several weeks](https://developers.google.com/search/docs/appearance/favicon-in-search). If nothing changes after that, check the [requirements for favicons in Google Search](./favicon-google-search.md).

Apps that show your icon through a favicon service depend on that service's cache. Ours, favicons.page, [looks for a new icon after 7 days](https://favicons.page/docs/guide/troubleshooting), and browsers and CDNs can keep their copy longer. It has no button to refresh a site sooner.
