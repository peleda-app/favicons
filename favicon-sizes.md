---
title: Which favicon sizes to make and where each is shown
description: Every place a favicon is shown, from the browser tab to the taskbar and Home Screen, with the pixels it needs, the file that serves it and sizes to skip.
date: 2026-12-27
banner: Three metal tiles, small, medium and large, with the same leaf on a rooftop at sunset
---

# Which favicon sizes to make and where each is shown

Six favicon sizes cover everything: 16, 32 and 48 px inside `favicon.ico`, a 180 px `apple-touch-icon.png`, and 192 and 512 px PNG files for the web app manifest. Add one SVG and browser tabs stay sharp on any screen. The other sizes that generators make are either scaled from these or meant for systems that are gone.

| File | Pixels | Serves |
| --- | --- | --- |
| `favicon.ico` | 16, 32, 48 | Tabs and bookmarks when the SVG is not used |
| `icon.svg` | any | Tabs, bookmarks, history |
| `apple-touch-icon.png` | 180 | iPhone and iPad Home Screen |
| `icon-192.png` | 192 | Android Home screen without a maskable icon |
| `icon-512.png` | 512 | Android splash screen, installed desktop apps |
| `icon-maskable-512.png` | 512 | Android icons cut to a shape, macOS apps from Chrome |

The last three matter only [if people can install your site](./web-app-manifest-icons.md).

![Six squares drawn to scale: 16, 32 and 48 px from favicon.ico, 180 px from apple-touch-icon.png, and 192 and 512 px from the manifest](images/favicon-sizes-to-scale.svg)

## Favicon size chart: every place an icon is shown

The second column is the size in the interface, before screen density: CSS pixels on the web, points at Apple, dp on Android. The third is how many real pixels that takes. The Chrome and Firefox values come from the source code of Chrome 159 and Firefox 162, the stable releases on 27 December 2026.

### Browser tabs, bookmarks and new tab page

| Place | Interface size | Pixels needed | Served by |
| --- | --- | --- | --- |
| Chrome tab, [bookmarks bar](https://github.com/chromium/chromium/blob/159.0.8154.113/chrome/browser/ui/views/bookmarks/bookmark_bar_view.cc) and [history](https://github.com/chromium/chromium/blob/159.0.8154.113/ui/webui/resources/js/icon.ts) | 16 | 16 or 32 | SVG or ICO |
| Chrome [new tab page](https://github.com/chromium/chromium/blob/159.0.8154.113/ui/webui/resources/cr_components/most_visited/most_visited.ts) shortcut | 24 | 24, or 48 at 2x | SVG or ICO |
| Firefox [tab](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs) | 16 | 16, 32 or 48 | SVG or ICO |
| Firefox [bookmarks toolbar](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/themes/shared/toolbarbuttons.css) | 16 | 16, 32 or 48 | SVG or ICO |
| Firefox [new tab page](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/extensions/newtab/content-src/components/TopSites/_TopSites.scss) shortcut | 40 | 40, or 80 at 2x | SVG or `apple-touch-icon.png` |
| Safari tab and start page | not published | unknown | SVG since Safari 26, ICO, `apple-touch-icon.png` |

For the new tab page Firefox stores a second, large icon: a touch icon, or an icon [declared at 96 px or more](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs). The 180 px touch icon does this job.

Apple gives no sizes for Safari. It only says that icons appear [in tabs, menus and the start page "at wildly different sizes"](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), and suggests an SVG for that reason. A [WebKit bug report from May 2026](https://bugs.webkit.org/show_bug.cgi?id=315573) says that Safari 16 to 26 takes the largest image inside an ICO on every screen, so the 48 px one.

### iPhone, iPad and Android home screens

| Place | Interface size | Pixels needed | Served by |
| --- | --- | --- | --- |
| iPhone Home Screen | 60 | [120 or 180](https://web.archive.org/web/20211107054950/https://developer.apple.com/library/archive/qa/qa1686/_index.html) | `apple-touch-icon.png` |
| iPad Home Screen | 76 | 152 | `apple-touch-icon.png` |
| iPad Pro Home Screen | 83.5 | 167 | `apple-touch-icon.png` |
| Android Home screen, plain icon | [48](https://github.com/chromium/chromium/blob/159.0.8154.113/components/webapps/browser/android/java/res/values/dimens.xml) | [48 to 192](https://developer.android.com/training/multiscreen/screendensities) | `icon-192.png` |
| Android Home screen, maskable icon | [83](https://github.com/chromium/chromium/blob/159.0.8154.113/components/webapps/browser/android/java/res/values/dimens.xml) | 83 to 332 | `icon-maskable-512.png` |
| Android splash screen | [128](https://github.com/chromium/chromium/blob/159.0.8154.113/components/webapk/android/libs/common/res_splash/values/common_dimens.xml) | 128 to 512 | `icon-512.png` |

These numbers match the usual 192 and 512. The densest Android class draws 4 pixels per dp, so 48 dp takes 192 px and 128 dp takes 512 px. When the manifest has a maskable icon, Chrome [prefers it](https://github.com/chromium/chromium/blob/159.0.8154.113/components/webapps/browser/installable/installable_icon_fetcher.cc) for the Home screen. Without a manifest it falls back to the icons of the page.

The iPhone and iPad numbers come from Apple's table for native app icons, archived in 2021. Apple's current guidelines give only [a 1024 px layout size](https://developer.apple.com/design/human-interface-guidelines/app-icons). Apple's page for websites [names 152, 167 and 180](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) too.

### Windows taskbar, Start and macOS

These apply to a site installed as an app. For its shortcut, Chrome takes one manifest icon and scales it: [the largest one, or on macOS a maskable icon of at least 256 px](https://github.com/chromium/chromium/blob/159.0.8154.113/chrome/browser/web_applications/icons/trusted_icon_filter.h). The icon in the window comes from the [closest image that is not smaller](https://github.com/chromium/chromium/blob/159.0.8154.113/chrome/browser/web_applications/web_app_icon_generator.h). We read this in the code and did not test it on a device. Edge may differ.

| Place | Interface size | Pixels needed | Served by |
| --- | --- | --- | --- |
| Windows title bar | 16 | 16 to 64 | `icon-192.png` |
| Windows taskbar and search | 24 | 24 to 96 | `icon-512.png` |
| Windows Start pins | 32 | 32 to 96, or 256 at 400% | `icon-512.png` |
| macOS app icon from Chrome | varies | [16 to 512](https://github.com/chromium/chromium/blob/159.0.8154.113/chrome/browser/web_applications/os_integration/web_app_shortcut.cc) | `icon-maskable-512.png`, else `icon-512.png` |

The Windows numbers are [Microsoft's, for display scales from 100% to 400%](https://learn.microsoft.com/en-us/windows/apps/design/style/iconography/app-icon-construction). For a Windows shortcut, Chrome itself writes an icon file with [13 sizes from 8 to 256 px](https://github.com/chromium/chromium/blob/159.0.8154.113/ui/gfx/win/icon_util.cc). You do not have to supply them.

### Google Search results

Google does not publish the size it draws. It asks for a square icon of [at least 8 px, and recommends more than 48 px](https://developers.google.com/search/docs/appearance/favicon-in-search). The page has no rule about multiples of 48.

The same page lists the accepted formats, and SVG is not among them. It does accept `apple-touch-icon`, so the 180 px PNG meets the recommendation. More in [favicons in Google Search](./favicon-google-search.md).

## What size is a favicon on a HiDPI or Retina screen?

A tab icon is 16 CSS pixels wide on every screen. The pixels needed are that size multiplied by the screen's scale.

![One 16 px tab icon at three screen scales: the same physical size holds 16 by 16 pixels at 1x, 32 by 32 at 2x and 48 by 48 at 3x](images/favicon-sizes-hidpi.svg)

Browsers do not ask for every fraction:

- **Chrome** on desktop prepares two versions, [16 and 32 px](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc). Above a scale of 1.2 it [takes the larger one](https://github.com/chromium/chromium/blob/159.0.8154.113/ui/base/resource/resource_scale_factor.cc) and resizes it. At 150% on Windows, your 32 px image is drawn at 24 px. The new tab page uses the same two copies, so at 2x its 48 px icon is the 32 px one enlarged.
- **Chrome** on Android phones looks for [one icon of 192 px](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc) instead.
- **Firefox** [rounds the scale up](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs), so 125% and 150% both ask for 32 px, and 250% asks for 48 px.

So a separate 20, 24 or 40 px favicon gains nothing in a tab. Spend that time on [making the 16 and 32 px versions readable](./favicon-design-16px.md).

## Is one large PNG enough?

It works, but it is not the best choice. A browser shrinks a 512 px picture to 16 px, and thin details blur.

Desktop Chrome also avoids very large images. When it compares declared sizes, anything [8 times larger than it needs](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon_base/select_favicon_frames.cc) ranks last, because big icons often have a different style. For a 16 px tab that starts at 128 px. [How browsers choose favicons](./how-browsers-choose-favicons.md) explains the full order.

## Do you need several apple-touch-icon sizes?

No. One 180 px file is enough. If no icon matches, iOS [takes the smallest one that is larger](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) than it needs, and 180 px is larger than every other size in the table.

Several sizes may even hurt. In the [same WebKit bug report](https://bugs.webkit.org/show_bug.cgi?id=315573), a developer offered 120, 152, 167 and 180 px together. They say Safari 16 to 18 always took the 120 px file on iPhones, even those that need 180, and the 152 px file on every iPad. With one file there is nothing to pick wrong.

## Favicon sizes you can skip

We ran the npm package [`favicons`](https://github.com/itgalaxy/favicons) 7.3.1 with its default settings on a simple logo. It made 66 images, between 2 and 3 MB in total, and 60 HTML tags. Of those images, 34 are iOS launch screens. The rest are mostly these sizes:

| Size | Made for | Today |
| --- | --- | --- |
| 57, 72, 114, 144 (Apple) | [iOS 6.1 and earlier](https://web.archive.org/web/20211107054950/https://developer.apple.com/library/archive/qa/qa1686/_index.html) | Delete |
| 60, 76 | Screens without Retina, such as old iPads | Delete |
| 120, 152, 167 | Current Apple devices | Scaled from 180 |
| 1024 (Apple) | The App Store icon of a native app | Delete |
| 36, 48, 72, 96, 144 (Android) | One file for each screen density | [Chrome scales 192 and 512](https://web.dev/articles/add-manifest) |
| 256, 384 (Android) | Steps between 192 and 512 | Optional |
| 70, 144, 150, 310, 310×150 | Windows tiles | [Windows 11 does not use them](https://learn.microsoft.com/en-us/windows/apps/design/style/iconography/app-icon-construction) |

Unused icons cost visitors little, because a browser downloads only what it picks. The cost is yours: 60 tags in every page, and dozens of files to replace when the logo changes. The matching tags are in [obsolete favicon tags](./obsolete-favicon-tags.md).

Not every generator does this. RealFaviconGenerator now makes [a 96 px PNG, an SVG and an ICO with 16, 32 and 48 px](https://github.com/RealFaviconGenerator/core/blob/main/packages/generate-favicon/src/generation/desktop.ts) for browsers.

> [!NOTE]
> Microsoft still [lists dozens of sizes](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/icon-theme-color) for web apps on Windows. Its first level, a single 512 px image, is enough for the rest to be generated.

## Make all favicon sizes from one SVG

You need [`resvg`](https://github.com/linebender/resvg) and Python with Pillow. The `--background` colour fills the transparent corners, which the Apple icon should not have.

```bash
for size in 16 32 48; do
  resvg --width $size --height $size icon.svg ico-$size.png
done
resvg --width 180 --height 180 --background "#e8613c" icon.svg apple-touch-icon.png
resvg --width 192 --height 192 icon.svg icon-192.png
resvg --width 512 --height 512 icon.svg icon-512.png
```

Then pack the three small files into one ICO:

```python
from PIL import Image

small, medium, large = (Image.open(f"ico-{s}.png") for s in (16, 32, 48))
large.save(
    "favicon.ico",
    sizes=[(16, 16), (32, 32), (48, 48)],
    append_images=[small, medium],
)
```

`append_images` keeps your own 16 and 32 px drawings, so you can correct them by hand first. Without it, Pillow shrinks the 48 px one. The maskable icon needs [its own drawing with wider margins](./web-app-manifest-icons.md).

Put this in the `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

The ICO declares only `32x32` on purpose. If it lists all three sizes, it matches Chrome's needs exactly and [can win over the SVG](./how-browsers-choose-favicons.md).
