---
title: "Favicon guide: the files and HTML tags to use today"
description: The favicon files a website needs today, the exact HTML for the head, why each file still exists, and how to check that browsers get them.
date: 2026-12-27
banner: A crumpled map in an airship cabin, its dashed path ends at a glowing orange tile
---

# Favicon guide: the files and HTML tags to use today

A website needs three favicon files and three `<link>` tags: `favicon.ico`, `icon.svg` and a 180 px `apple-touch-icon.png`. If people may install the site as an app, add a manifest with three more PNG files. Every other icon size and tag from older guides can go.

## Favicon HTML: copy this into the head

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

Put the files at the root of the site:

| File | Size | Needed |
| --- | --- | --- |
| `favicon.ico` | 32×32, better with 16 and 48 inside too | Always |
| `icon.svg` | Any, square `viewBox` | If you have a vector logo |
| `apple-touch-icon.png` | 180×180, no transparency | Always |
| `site.webmanifest` | | For an installable site |
| `icon-192.png`, `icon-512.png` | 192×192 and 512×512 | With the manifest |
| `icon-maskable-512.png` | 512×512, no transparency | With the manifest |

And this is `site.webmanifest`:

```json
{
  "name": "Example Shop",
  "short_name": "Shop",
  "start_url": "/",
  "display": "standalone",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" },
    {
      "src": "/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

If your site is built with a framework, it may write these tags for you. See [favicons in Next.js, Vite, WordPress and others](./favicon-frameworks.md).

## Why each favicon file still exists

![Five rows, each with a file and the place that shows it: favicon.ico as the fallback, icon.svg in browser tabs, apple-touch-icon.png on the iPhone and iPad Home Screen, the 192 and 512 px icons for an installed app on Windows and Linux, and the maskable icon for Android, where it is cut to a circle or a rounded square, and for Chrome on Mac and ChromeOS](images/favicon-guide-where-shown.svg)

### favicon.ico: the fallback

When a page has no icon link, browsers may [ask for `/favicon.ico`](https://html.spec.whatwg.org/multipage/links.html#rel-icon) on their own. A PDF or an image opened in a tab has no `<head>`, so it cannot name another one. Icon services may try it too; ours, favicons.page, [does](https://favicons.page/docs/guide/sources). Keep the name and keep it at the root.

The tag is still needed. Browsers make that request only when the page has no icon link at all. With an SVG link alone, a browser that cannot read SVG would never learn about the ICO.

`sizes="32x32"` is there for Chrome on desktop, which wants an icon for both 16 and 32 px. It gives an ICO without `sizes` [the top score](https://chromium.googlesource.com/chromium/src/+/main/components/favicon/core/favicon_handler.cc). So it downloads that file even after the SVG, and prefers it if 16 and 32 px images are inside. With only `32x32` stated, the ICO scores lower and Chrome stops at the SVG. Leave the other sizes out of the tag, even if the file holds them.

### icon.svg: sharp at every size

One small file can cover every tab, bookmark and screen density. Chrome has read SVG favicons since version 80, Firefox since 41 and Safari since 26. That is [about 92% of users](https://caniuse.com/link-icon-svg). Firefox [prefers an SVG](https://github.com/mozilla-firefox/firefox/blob/main/browser/modules/FaviconLoader.sys.mjs) over any other icon in the tab.

`type` names the format, and Firefox uses it to recognise the SVG. `sizes="any"` means that the drawing fits every size. Chrome on Android needs it: there, an icon link without `sizes` [gets the lowest score](https://chromium.googlesource.com/chromium/src/+/main/components/favicon/core/favicon_handler.cc), and the small ICO would win. The full rules are in [how browsers choose favicons](./how-browsers-choose-favicons.md).

Safari is less clear, because the code that makes the choice is closed. A developer's [WebKit bug report from May 2026](https://bugs.webkit.org/show_bug.cgi?id=315573) says Safari 26 still prefers an ICO to PNG and SVG. The SVG link in that test had the wrong type, so the SVG part is not settled. We found nothing newer about Safari 27. So draw the ICO with the same care.

An SVG can also [change colour with the dark theme](./svg-favicon-dark-mode.md), though [a WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=309949) about Safari ignoring this is still open. If your logo exists only as a bitmap, leave this tag out: the ICO covers tabs, and a PNG wrapped in an SVG gets no sharper.

### apple-touch-icon.png: the iPhone and iPad Home Screen

iOS uses this file when someone adds the site to the Home Screen. Apple's archived guide [lists several sizes](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html), of which 180×180 is the largest, and iOS scales it down for the rest. One file is enough.

Fill the whole square with colour. [Chrome's old Lighthouse guide](https://developer.chrome.com/docs/lighthouse/pwa/apple-touch-icon) gives the same advice: 180 or 192 px, no transparent background. Leave the corners square, because iOS [rounds app icons itself](https://developer.apple.com/design/human-interface-guidelines/app-icons).

Since Safari 15.4, iOS can take icons from the manifest, but [an apple-touch-icon wins](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/) when both exist.

### The manifest: icons for an installed app

Chrome asks for [a 192 px and a 512 px icon](https://web.dev/articles/install-criteria) before it offers to install a site. The maskable icon is mainly for Android, where each phone cuts icons to its own shape. Without one, Android puts your icon [on a white background](https://web.dev/articles/maskable-icon). Chrome on macOS and ChromeOS [prefers it too](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/web_applications/icons/trusted_icon_filter.cc).

If nobody will install your site, drop the manifest, its tag and its three PNG files. Tabs and iPhones do not need them. More in [web app manifest icons](./web-app-manifest-icons.md).

## How to make the files: two drawings are enough

![Two drawings side by side. icon.svg has transparent corners and a logo that fills the box; it makes favicon.ico, icon.svg, icon-192.png and icon-512.png. tile.svg has colour to every edge and the logo inside a dashed circle; it makes apple-touch-icon.png and icon-maskable-512.png](images/favicon-guide-two-drawings.svg)

The first drawing is for tabs: transparent around the logo, no margin. The second is a tile: colour to every edge and the logo in the middle. Keep the logo inside a circle 80% as wide as the tile. That is the [safe zone](https://www.w3.org/TR/appmanifest/#icon-masks), the part that no Android shape may cut.

With `rsvg-convert` (from librsvg) and ImageMagick 7, this makes every bitmap file:

```bash
for s in 16 32 48 192 512; do
  rsvg-convert -w $s -h $s icon.svg -o icon-$s.png
done
magick icon-16.png icon-32.png icon-48.png favicon.ico
rsvg-convert -w 180 -h 180 tile.svg -o apple-touch-icon.png
rsvg-convert -w 512 -h 512 tile.svg -o icon-maskable-512.png
```

Look at `icon-16.png` before you go on. If it is a blur, simplify the drawing: [designing a favicon for 16 px](./favicon-design-16px.md) shows how. The 16, 32 and 48 px PNG files only go into the ICO, so you do not need to upload them.

Without a command line, the [icon editor in our Studio](https://favicons.page/#/create) makes the same set from an open icon set or your own file. It is weak with photos and detailed pictures, because it traces them into flat shapes. [Its guide](https://favicons.page/docs/guide/create-icon) lists what it accepts.

## How to check your favicon

Start with what the server sends. This prints the icon tags of the home page, then the status and type of each file:

```bash
site=https://example.com

curl -sL "$site/" | grep -oiE '<link[^>]+(icon|manifest)[^>]*>'

for f in favicon.ico icon.svg apple-touch-icon.png site.webmanifest \
         icon-192.png icon-512.png icon-maskable-512.png; do
  curl -sL -o /dev/null -w "%{http_code} %{content_type} $f\n" "$site/$f"
done
```

A good answer looks like this:

```text
200 image/x-icon favicon.ico
200 image/svg+xml icon.svg
200 image/png apple-touch-icon.png
200 application/manifest+json site.webmanifest
200 image/png icon-192.png
200 image/png icon-512.png
200 image/png icon-maskable-512.png
```

`image/vnd.microsoft.icon` for the ICO and `application/json` for the manifest are fine too. `text/html` means the server sent a page instead of the icon.

Then look at the real thing:

- **Tab:** open the site in a private window, in Chrome, Firefox and Safari, with a light and a dark theme. An old icon in your normal window is usually [the browser's icon cache](./favicon-not-updating.md).
- **Manifest:** in Chrome DevTools, open Application, then Manifest. It shows load errors, and [a checkbox cuts maskable icons](https://developer.chrome.com/docs/devtools/progressive-web-apps) to the safe zone.
- **iPhone:** use Share, then Add to Home Screen.

## Common favicon mistakes

- **A relative path.** `href="favicon.ico"` on `/blog/post` asks for `/blog/favicon.ico`. Start the path with `/`.
- **A page instead of a 404.** Single-page apps often answer every unknown address with `index.html` and status 200. The icon is missing, but nothing looks broken in the logs.
- **A broken SVG link.** Firefox [does not try the next icon](https://github.com/mozilla-firefox/firefox/blob/main/browser/modules/FaviconLoader.sys.mjs) when the SVG fails to load. The tab gets no icon, even with a good ICO beside it.
- **The wrong type for SVG.** Chrome and Firefox [need `image/svg+xml`](https://caniuse.com/link-icon-svg). Sent as `text/plain`, the file is ignored.
- **One icon marked `any maskable`.** The maskable margin makes the icon [look too small](https://web.dev/articles/maskable-icon) everywhere else. Use two files.
- **A strict Content-Security-Policy.** Favicons fall under [`img-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/img-src), the manifest under [`manifest-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/manifest-src).
- **A manifest behind a login.** If the manifest needs cookies to load, its tag needs [`crossorigin="use-credentials"`](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), even on the same domain.
- **Only an SVG.** Google Search [does not list SVG](https://developers.google.com/search/docs/appearance/favicon-in-search) among its formats, and it recommends more than 48×48 px. It also reads `apple-touch-icon`, so the set above covers it. See [favicons in Google Search](./favicon-google-search.md).
- **Twenty tags from an old generator.** `mask-icon`, `browserconfig.xml` and a dozen Apple sizes [can be deleted](./obsolete-favicon-tags.md).
