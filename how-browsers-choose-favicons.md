---
title: "How browsers choose a favicon: Chrome, Firefox, Safari"
description: How Chrome, Firefox and Safari pick one of several favicons, read from their source code, and the three tags that give each of them an icon it can use.
date: 2026-12-27
banner: A claw machine made of scrap lifts one glowing orange tile out of a heap
---

# How browsers choose a favicon: Chrome, Firefox, Safari

When a page links several icons, browsers choose a favicon by different rules. Chrome on desktop scores each icon by how well it fits 16 and 32 px, Firefox takes an SVG if there is one, and WebKit sorts the list and leaves the choice to Safari. These three tags work with all of those rules:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

`sizes="32x32"` on the ICO matters most. Without it, desktop Chrome can download your SVG and then show the ICO.

Unless another source is linked, everything below comes from the code of Chrome 159.0.8154.113, Firefox 162.0.2 and WebKit-7626.1.17. We matched that WebKit tag to [Safari 27.3](https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes) by its build number, 20626.1.17. Chrome and Firefox for iOS are not covered.

## How the three browsers choose a favicon

| | Chrome (desktop) | Firefox (desktop) | WebKit |
|---|---|---|---|
| Target size | 16 and 32 px together | 16 px at 1x, 32 px above 1x up to 2x | none, larger first |
| Prefers SVG | no | yes, always | no |
| `type` | ignored | used | passed to the app |
| `media` | respected | ignored | passed to the app |
| Equal icons | last one | last one | no fixed order in 27.3 |
| Linked icon fails | tries the next link | stops, no tab icon | up to the app |
| `/favicon.ico` | only without `rel="icon"` | only without `rel="icon"` | only without `rel="icon"` |

## What the HTML specification says

[The specification](https://html.spec.whatwg.org/multipage/links.html#rel-icon) gives four rules:

- The browser picks the most appropriate icon by `type`, `media` and `sizes`.
- If several are equally appropriate, the last one in the document wins.
- If the chosen icon turns out to be unusable, the browser tries the next best one.
- If the page has no `rel="icon"` link at all, the browser may request `/favicon.ico`.

It never defines "most appropriate". That gap is where browsers differ.

## Chrome: a score for 16 and 32 px

Blink first [collects the links](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/dom/document.cc#L8356) that are direct children of `<head>`. It drops those whose `media` does not match and puts the last declared icon first. The [data it passes on](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/public/mojom/favicon/favicon_url.mojom#L31) has the address, the kind of icon and the sizes, but not `type`.

Then each icon [gets a score](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc#L122) from its tag. On desktop, no `sizes` and `sizes="any"` both give 1, the maximum. For declared sizes, Chrome [rates the best size](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon_base/select_favicon_frames.cc#L57) for 16 px and for 32 px, then takes the average:

| Declared `sizes` | Score on desktop |
|---|---|
| none, or `any` | 1.00 |
| `16x16 32x32` | 1.00 |
| `32x32` | 0.58 |
| `16x16` | 0.55 |
| `48x48` | 0.16 |
| `192x192` | 0.08 |

An exact match scores 1. Shrinking a larger icon scores better than enlarging a small one. An icon eight or more times the target size scores close to zero, because, as the code comment says, huge icons often have "a completely different visual style".

### Why Chrome shows favicon.ico instead of the SVG

Chrome downloads the first candidate and scores it again, now by its real size. It [continues](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc#L258) only if the next tag promises a higher score.

An SVG is [drawn once](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/modules/image_downloader/image_downloader_impl.cc#L43), at 32 px. So its real score is 0.58, the same as a 32 px PNG. An ICO with real 16 and 32 px images scores 1 and wins.

![Two cases with the ICO linked before the SVG. Without sizes the ICO promises 1.00, the downloaded SVG gets 0.58, so Chrome also loads the ICO and shows it. With sizes 32x32 the ICO promises only 0.58, so Chrome stops at the SVG.](images/how-browsers-choose-favicons-chrome-scoring.svg)

A complete, honest `sizes="16x16 32x32 48x48"` on the ICO has the same effect: Chrome shows the ICO. Declaring only `32x32` is still valid if the file contains that size. The specification forbids listing sizes that are missing, and does not require listing all of them.

### Chrome on Android wants 192 px

On Android phones, Chrome [looks for one large icon](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc#L29) of 192 px. There an icon without `sizes` scores 0, because it is probably small, while `sizes="any"` scores 1.

That is why the SVG above has `sizes="any"`. Without it, the 32 px ICO wins on Android. [A separate handler](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_driver_impl.cc#L37) deals with touch icons and [manifest icons](./web-app-manifest-icons.md).

## Firefox: SVG first, then the exact size

Firefox decides in one function, [`selectIcons`](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L483). For the tab it takes the first of these that exists:

1. An SVG, recognised by `type`, or by the `.svg` extension when `type` is missing.
2. An icon whose first declared width is exactly the target. The target is 16 px times the device pixel ratio, with the ratio [rounded up first](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L682): 32 px at 1.5x.
3. An ICO file.
4. The icon with the smallest declared width above the target.
5. The last remaining icon under 96 px or without a size.

Between equals, the last declared icon wins. Two ICO links count as equals even if only one has the exact size. An SVG beats everything, wherever it stands.

Firefox [reads only the first value](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L400) in `sizes`: `16x16 32x32` counts as 16. It also loads a second, large icon, chosen from touch icons and icons declared at 96 px or more.

> [!WARNING]
> Firefox does not try another icon when the chosen one fails. The [load function](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L566) reports the failure and stops. A broken SVG link leaves the tab without an icon, even with a good ICO beside it.

## Safari: WebKit sorts, Safari decides

WebKit is open source, but the Safari app is not. WebKit [builds a sorted list](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/html/LinkIconCollector.cpp#L52) and hands it to the app with all the attributes of each link. The code that picks the tab icon is not public.

The best public evidence is [a WebKit bug from May 2026](https://bugs.webkit.org/show_bug.cgi?id=315573). It reports that Safari 16 to 26 prefers an ICO to PNG and SVG, and uses the largest image inside. The SVG in that test had the wrong type, `image/svg`, so the SVG part is not settled. We found no test of Safari 27. Assume that Safari users may see the ICO, and draw the same design in every file.

In WebKit's list touch icons come first, then larger icons before smaller ones. Only the first number in `sizes` counts, so `any` is treated like a missing size, and an SVG does not get a better place.

For equal icons, do not rely on order in Safari 27.3. Its WebKit uses a sort that does not keep the order of equal items, then [sends the list as a hash map](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebKit/UIProcess/WebPageProxy.messages.in#L558). A [change from November 2026](https://commits.webkit.org/325705@main) puts the last declared icon first, as the specification asks. It is not in the 27.3 tag.

Safari [accepts SVG icons since version 26.0](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes). Older versions need the ICO or a PNG.

## When /favicon.ico is requested

[Chrome](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/dom/document.cc#L8422), [Firefox](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/actors/LinkHandlerChild.sys.mjs#L26) and [WebKit](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/loader/DocumentLoader.cpp#L2480) turn to `/favicon.ico` only when the page has no usable `rel="icon"` link. An `apple-touch-icon` does not count as one.

The file is not a safety net for a broken link. If your only icon link returns 404, none of the three engines falls back to `/favicon.ico`. To have a fallback in Chrome, link the ICO.

## When favicons load

![Timeline: Firefox starts right after the head is parsed, with low priority. WebKit starts just before the load event. Chrome starts after the load event.](images/how-browsers-choose-favicons-load-timing.svg)

- **Firefox** starts [when `<head>` is parsed](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/actors/LinkHandlerChild.sys.mjs#L42) and marks the request as low priority. If the head is slow, it can start [about 100 ms after the first icon link](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L666) and choose from the links seen so far. Keep your icon links next to each other.
- **WebKit** starts [just before it fires the `load` event](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/dom/Document.cpp#L4438).
- **Chrome** waits [until the `load` event has finished](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/frame/local_frame.cc#L3572). A page that hangs on one slow image gets its icon late.

A cached icon can appear earlier. That cache is also why [a new favicon may not show up](./favicon-not-updating.md).

## Does media work on a favicon link?

Only in Chrome can you count on it. Firefox ignores the attribute, and [the request to support it](https://bugzilla.mozilla.org/show_bug.cgi?id=1603885) is still open. With a light and a dark SVG in two links, Firefox always takes the last one.

Put the media query inside one SVG instead. That works in Chrome and Firefox. Safari ignores it and shows the default colours, according to [an open WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=309949). See [SVG favicons and dark mode](./svg-favicon-dark-mode.md).

## Which icon wins for common tags

We ran Firefox's `selectIcons` unchanged on these sets, and a JavaScript port of Chrome's scoring. This tests the selection code, not a running browser. Safari is missing because its choice is not public. The Android column covers only the 192 px search among `rel="icon"` links. Links are in the order shown, and the ICO contains 16, 32 and 48 px.

| Links in the page | Chrome desktop | Chrome Android | Firefox |
|---|---|---|---|
| ICO `32x32`, SVG `any` | SVG | SVG | SVG |
| ICO `32x32`, SVG without `sizes` | SVG | ICO | SVG |
| ICO `any`, SVG without `sizes` | ICO | ICO | SVG |
| ICO `16x16 32x32`, SVG `any` | ICO | SVG | SVG |
| PNG `32x32`, PNG `192x192` | 32 px | 192 px | 32 px |
| PNG `32x32`, PNG `192x192`, ICO without `sizes` | ICO | 192 px | ICO at 1x, 32 px PNG at 2x |

## Checks before you publish

- Give every icon link a `sizes` value. In Chrome, a link without one competes at full score on desktop and at zero on Android.
- Put the SVG after the ICO, so that it also wins where the last icon wins.
- Send the SVG with `Content-Type: image/svg+xml`. [Chrome](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/modules/image_downloader/image_downloader_impl.cc#L43) and [Firefox](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L351) check that header before they treat the file as SVG, whatever `type` says.
- Keep the links directly inside `<head>`. Chrome and WebKit look only there.
- Open every icon address and check for status 200. In Firefox one wrong path is enough to lose the icon.

```bash
curl -sIL https://example.com/icon.svg | grep -iE '^(HTTP|content-type)'
```

For the files themselves, see [favicon sizes](./favicon-sizes.md) and [the complete guide](./favicon-guide.md).
