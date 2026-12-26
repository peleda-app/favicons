---
title: SVG favicon in dark mode, browser by browser
description: How to make an SVG favicon follow dark mode, which browsers honour it, when they redraw it, and which fallback keeps the icon visible elsewhere.
date: 2026-12-27
banner: A street lamp with a sun and a moon, half of the sky is day and half is night
---

# SVG favicon in dark mode, browser by browser

To make an SVG favicon follow dark mode, put a `prefers-color-scheme` media query inside the SVG file. Chrome and Firefox honour it. Safari shows SVG favicons but still ignores the query, so your default colours must be visible on a dark tab too.

## The complete example

Save this as `/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <style>
    .mark { fill: #e8613c }
    @media (prefers-color-scheme: dark) {
      .mark { fill: #ff8a5c }
    }
  </style>
  <path class="mark" d="M7 5h19v6H14v4h10v6H14v7H7z"/>
</svg>
```

Put this in the `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any"
  media="(prefers-color-scheme: light)">
<link rel="icon" href="/icon.svg?dark" type="image/svg+xml" sizes="any"
  media="(prefers-color-scheme: dark)">
```

Both SVG links load the same file. The second address exists only to make Chrome redraw the icon when the theme changes, as explained below. If you can live with an old icon until the next reload, use one SVG link without `media`. The `sizes` values keep Chrome from [choosing the `.ico` instead](./how-browsers-choose-favicons.md).

Serve the file as `image/svg+xml`, because [Chrome and Firefox require that type](https://caniuse.com/link-icon-svg).

## Which browsers support dark mode favicons

| Desktop browser | Query inside the SVG | `media` on the link | Open tab after a theme change |
|---|---|---|---|
| Chrome 159 | yes | yes, since 91 | redrawn only if the icon's address changes |
| Firefox 162 | yes | ignored | redrawn |
| Safari 27 | no, open bug | not evaluated by WebKit | default colours stay |

The table comes from source code and bug trackers, read in December 2026, not from tests in running browsers. Edge and Opera share Chrome's engine, but we did not check them separately. We did not check mobile browsers either.

### Chrome: drawn once, then stored

Chrome turns the SVG into a bitmap when it downloads it. It [copies the colour scheme at that moment](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/third_party/blink/renderer/core/svg/graphics/isolated_svg_document_host.cc#198), and the stored picture does not change later.

When the theme changes, Chrome [collects the page's icons again](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/third_party/blink/renderer/core/css/media_query_matcher.cc#130). If the list is the same as before, it [ignores the update](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/components/favicon/core/favicon_handler.cc#349). A single `/icon.svg` therefore keeps its old colours.

The old bitmap can also outlive the tab. Chrome keeps favicons in a database and treats them as [fresh for seven days](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/components/favicon/core/favicon_backend.cc#36). A normal visit reuses the stored one, and [a reload marks it as out of date](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/components/favicon/content/content_favicon_driver.cc#235).

Two links with `media` avoid both problems. Chrome has [honoured `media` on icon links since version 91](https://chromestatus.com/feature/5728508477177856), so the theme change gives it a new address to fetch and store. A script that changes the `href` does the same, but needs JavaScript. We derived this from the code and have not tested it in a running Chrome.

![Two flows in Chrome after a switch to dark. With one link the address stays the same and the old picture remains until a reload. With two media links the address changes and a new picture is drawn.](images/svg-favicon-dark-mode-chrome-switch.svg)

Incognito windows are a special case. Their [tab strip is always dark](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/chrome/browser/themes/theme_service.cc#822), while the query [follows the device](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/chrome/browser/chrome_content_browser_client.cc#4135). On a light system, your light colours land on a dark tab.

### Firefox: the query must be inside the file

Firefox [does not support `media` on icon links](https://bugzilla.mozilla.org/show_bug.cgi?id=1603885). Of several SVG icons it [takes the last one](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs#L483). If you link a light-only and a dark-only file, everyone on Firefox gets the second one. [One site showed a white icon on light tabs](https://bugzilla.mozilla.org/show_bug.cgi?id=2082919) for this reason. In the example above both links lead to a file that adapts, so the choice does not matter.

The query inside the SVG follows [the browser's theme, not the page's](https://bugzilla.mozilla.org/show_bug.cgi?id=1764354). That is what you want, because the icon sits on the browser's tab strip. When the theme changes, Firefox [draws the SVG icons in open tabs again](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/components/tabbrowser/Tabbrowser.sys.mjs#L1698).

For the same reason, do not connect the favicon to a theme switch on your own site. The switch changes your page, and the tab strip stays as it was.

### Safari: plan for the default colours

Safari has [supported SVG icons since version 26](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes). But those icons [ignore the dark mode query](https://bugs.webkit.org/show_bug.cgi?id=309949). WebKit confirmed that bug in March 2026, and it was still open on 27 December 2026.

WebKit [collects icon links without checking `media`](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/html/LinkIconCollector.cpp#L85) and passes them to Safari, whose own code is closed. One developer [reported that Safari 16 to 26 prefers an ICO](https://bugs.webkit.org/show_bug.cgi?id=315573) to PNG and SVG, but the SVG link in that test had the wrong type. Apple has not documented this. Assume that Safari users may see your `.ico`.

[How browsers choose favicons](./how-browsers-choose-favicons.md) covers the rest of the selection.

## A favicon that works on light and dark without a media query

The default look is what Safari, old browsers, the `.ico` and some tools show. Make it readable on both backgrounds first, then use the query to improve it.

![A letter F on a light and a dark tab in five versions. The dark letter almost disappears on the dark tab. The version with a media query changes colour. The mid tone, outlined and plate versions stay visible on both.](images/svg-favicon-dark-mode-approaches.svg)

### Mid tone: one colour for both themes

The accessibility guidelines ask for a [contrast of at least 3:1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) for graphics. Logos are exempt, but it is a good target. We calculated the contrast with [Chrome's default tab colours](./favicon-design-16px.md):

| Colour | Light, active `#ffffff` | Light, inactive `#d3e3fd` | Dark, active `#3c3c3c` | Dark, inactive `#1f2020` |
|---|---|---|---|---|
| `#1c1c1e` near black | 17.0 | 13.1 | 1.5 | 1.0 |
| `#2563eb` blue | 5.2 | 4.0 | 2.1 | 3.2 |
| `#3b82f6` lighter blue | 3.7 | 2.8 | 3.0 | 4.4 |
| `#d9480f` dark orange | 4.3 | 3.3 | 2.6 | 3.8 |
| `#e8613c` orange | 3.4 | 2.6 | 3.3 | 4.8 |

No single colour reaches 3:1 on all four. A mid tone stays visible, but a plate or an outline is safer.

### Plate: the safest fallback

A filled shape behind the mark brings its own background. The mark only has to contrast with the plate.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="7" fill="#e8613c"/>
  <path fill="#fff" d="M7 5h19v6H14v4h10v6H14v7H7z"/>
</svg>
```

Use this version for the `.ico`, even if the SVG has no plate. With [resvg](https://github.com/linebender/resvg) and Python's Pillow:

```bash
resvg -w 48 plate.svg plate-48.png
python3 -c "
from PIL import Image
sizes = [(16, 16), (32, 32), (48, 48)]
Image.open('plate-48.png').save('favicon.ico', sizes=sizes)"
```

### Outline: for a mark that must stay dark

A light outline is invisible on a light tab and separates the mark from a dark one.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <path fill="#1c1c1e" stroke="#fff" stroke-width="4" stroke-linejoin="round"
    paint-order="stroke" d="M7 5h19v6H14v4h10v6H14v7H7z"/>
</svg>
```

`paint-order="stroke"` draws the outline behind the fill, so half of its width shows. Here that is 2 units of 32, or one pixel at 16 px. Leave that much room at the edges. [Designing for 16 px](./favicon-design-16px.md) has more on small shapes.

## Why currentColor makes a favicon black

`currentColor` means the value of the CSS `color` property. A favicon is a separate document, so it inherits nothing from your page. Without a colour of its own, the icon normally comes out black in both themes.

Set `color` inside the file:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <style>
    svg { color: #e8613c }
    @media (prefers-color-scheme: dark) {
      svg { color: #ff8a5c }
    }
  </style>
  <path fill="currentColor" d="M7 5h19v6H14v4h10v6H14v7H7z"/>
</svg>
```

CSS variables from your page do not reach the file either. Watch for `style="fill:#000"` on a shape, too. An inline style beats the rule in your media query, while a plain `fill="#000"` attribute loses to it.

## Optimise the SVG without losing dark mode

> [!WARNING]
> SVGO 4.1.0 with default settings broke dark mode in both adaptive icons on this page. In the one with a class it deleted the media query. In the `currentColor` one it moved the light colour into a `style` attribute, which overrides the query.

The cause is the [inlineStyles](https://svgo.dev/docs/plugins/inlineStyles/) plugin. Turn it off in `svgo.config.mjs`:

```js
export default {
  multipass: true,
  plugins: [
    {
      name: 'preset-default',
      params: { overrides: { inlineStyles: false } },
    },
  ],
}
```

```bash
bunx svgo --config svgo.config.mjs icon.svg -o icon.min.svg
grep -c prefers-color-scheme icon.min.svg
```

With this config both icons kept their query. The `grep` should print `1`. Run it in your build, because a lost query is easy to miss.

## Keep the viewBox, and make it square

`viewBox` tells the browser which part of the drawing to scale into the icon. Without it, results depend on the program that draws the icon. Chromium [makes one up from `width` and `height`](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/third_party/blink/renderer/core/svg/svg_svg_element.cc#634). When we replaced the plate icon's `viewBox` with `width="16" height="16"`, resvg drew only its top left quarter.

SVGO removed `viewBox` by default [until version 4](https://svgo.dev/docs/migrations/migration-from-v3-to-v4/) when it matched `width` and `height`. With an older version, turn off `removeViewBox`.

Use a square such as `0 0 32 32`. A wide logo in a wide `viewBox` is shrunk until its width fits, and becomes a thin strip.

## Check the icon in both themes

1. Open `/icon.svg` directly in a tab and switch the system theme. If the colours do not change, the problem is in the file.
2. Open your page and switch the theme again. If only the tab icon is stale, reload. [Why a favicon does not update](./favicon-not-updating.md) covers stubborn cases.
3. Look at the `.ico` on a dark tab in Safari.

Programs that fetch your icon may ignore the query too. resvg 0.51 skips `@media` rules with a warning and draws the default colours. Our own service, favicons.page, uses the same renderer and never shows the dark variant from inside an SVG.
