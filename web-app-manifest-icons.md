---
title: Web app manifest icons for Chrome, Android and iOS
description: Which web app manifest icons to ship, how the maskable safe zone works, what Chrome checks before install, and which icon iPhones really use.
date: 2026-12-27
banner: A chunky phone built of scrap with one round leaf icon on its screen
---

# Web app manifest icons for Chrome, Android and iOS

Ship three web app manifest icons: a 192 px and a 512 px PNG with `"purpose": "any"`, and a 512 px PNG with `"purpose": "maskable"`. Add a 180 px `apple-touch-icon` in the HTML, because iPhones and iPads prefer it to the manifest. Everything else is optional.

## Web app manifest icons: an example to copy

Save this as `/site.webmanifest`:

```json
{
  "id": "/",
  "name": "Example Notes",
  "short_name": "Notes",
  "start_url": "/",
  "display": "standalone",
  "icons": [
    {
      "src": "/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

Link it from every page, next to the Apple icon:

```html
<link rel="manifest" href="/site.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

Two SVG drawings are enough to make the four files. `icon.svg` has a transparent background, `tile.svg` a full square of color. We ran these commands with [resvg](https://github.com/linebender/resvg) 0.51.0:

```bash
resvg -w 192 -h 192 icon.svg icon-192.png
resvg -w 512 -h 512 icon.svg icon-512.png
resvg -w 512 -h 512 tile.svg icon-maskable-512.png
resvg -w 180 -h 180 tile.svg apple-touch-icon.png
```

This script catches a common mistake, a `sizes` value that does not match the file. We ran it on the manifest above and all three icons passed.

```python
import json, struct, sys

manifest = json.load(open(sys.argv[1]))
root = sys.argv[2]
for icon in manifest["icons"]:
    head = open(root + icon["src"], "rb").read(24)
    assert head[:8] == b"\x89PNG\r\n\x1a\n", icon["src"] + " is not a PNG"
    width, height = struct.unpack(">II", head[16:24])
    assert icon["sizes"] == f"{width}x{height}", icon["src"] + " has a wrong size"
    print(icon["src"], f"{width}x{height}", icon.get("purpose", "any"))
```

Run it as `python3 check.py site.webmanifest .`, where the last argument is the web root.

These files do not replace the icon in the browser tab. For that, see [the complete favicon guide](./favicon-guide.md).

## Which platform uses which icon

![Four rows. Purpose any feeds Chrome's install check, Windows, Linux, and iOS as a fallback. Purpose maskable feeds Android launchers and Chrome on macOS and ChromeOS. The apple-touch-icon feeds the iPhone and iPad Home Screen. Purpose monochrome feeds ChromeOS notifications.](images/web-app-manifest-icons-who-reads-what.svg)

The [manifest specification](https://www.w3.org/TR/appmanifest/#purpose-member) defines three purposes:

- `any` is the default. The icon is shown as it is.
- `maskable` means the system may cut the image to its own shape.
- `monochrome` means only the transparency counts. The system picks the color.

A purpose can hold several words, but avoid `"any maskable"`. A maskable image has extra space around the logo, so it [looks too small where no mask is applied](https://web.dev/articles/maskable-icon).

## Maskable icon safe zone: a circle 80% wide

Android launchers cut icons into circles, rounded squares and other shapes. Without a maskable icon, Android [puts your icon on a white background](https://web.dev/articles/maskable-icon).

The [safe zone](https://www.w3.org/TR/appmanifest/#icon-masks) is a centered circle with a radius of 40% of the icon size. A mask may remove anything outside it and nothing inside it. The background must therefore fill the whole square, with no transparent pixels and no rounded corners of your own.

![Three panels. First, a square icon filled with color, with a dashed circle at 80% of its width around a small logo. Second, the same icon under a circular mask, with the logo complete. Third, a logo that is too large, with its corners cut off by the mask.](images/web-app-manifest-icons-safe-zone.svg)

In a 512 px file the circle is about 410 px across. A square logo that fits inside it is at most 289 px wide, because its corners must stay inside too.

To check yours, open the Application panel in Chrome DevTools and choose [the option that shows only the minimum safe area](https://web.dev/articles/maskable-icon). [Maskable.app](https://maskable.app/) previews the common shapes.

Chrome uses maskable icons on the desktop too: it [prefers a maskable icon of at least 256 px on macOS and ChromeOS](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/web_applications/icons/trusted_icon_filter.cc).

## Chrome install criteria for icons today

Chrome's documentation asks for [a 192 px and a 512 px icon](https://web.dev/articles/install-criteria) before it promotes installation and fires `beforeinstallprompt`. It also wants HTTPS, a name, a `start_url`, a suitable `display` value and some user activity on the page. A service worker is not on that list.

The code accepts smaller icons but has other conditions. As of 27 December 2026, [Chromium's check](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/browser/installable/installable_evaluator.cc) of the manifest icons needs one icon that:

- includes the purpose `any`, so a manifest with only maskable icons fails;
- is square and at least 144 px, or has `"sizes": "any"`;
- is [PNG, SVG or WebP](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/common/manifest/manifest_icon_selector.cc);
- is [no larger than 1024 px on desktop](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/browser/installable/installable_evaluator.h).

Keep the documented pair anyway. Firefox for Android looks for [an icon of at least 192 px](https://github.com/mozilla-firefox/firefox/blob/main/mobile/android/android-components/components/feature/pwa/src/main/java/mozilla/components/feature/pwa/ext/WebAppManifest.kt), and Chrome [builds the splash screen from the same icons](https://web.dev/articles/add-manifest).

These rules decide when Chrome offers installation. Users can also [install any website from Chrome's menu](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), with or without a manifest. On Android phones the result may be [a plain shortcut that opens in a tab](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/_agents/designs/2026-10-07-android-install-any-page-mergeable-design.md). Code that installs a real app instead landed in October 2026, but it is [off by default on phones](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/browser/features.cc).

## Does Safari on iOS use manifest icons?

Yes, but only as a fallback. Since iOS 15.4, Safari uses manifest icons [when there is no `apple-touch-icon` and the purpose is `any` or missing](https://developer.apple.com/documentation/safari-release-notes/safari-15_4-release-notes). It ignores a maskable-only icon.

Keep the `apple-touch-icon` for two reasons:

- **Background.** iOS rounds the corners itself, so it needs a full square. With a transparent manifest PNG, one developer got [a black border on iOS 16.4](https://bugs.webkit.org/show_bug.cgi?id=255596), and an opaque `apple-touch-icon` fixed it. The bug is still open.
- **SVG.** Safari 26 [added SVG icons](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes). According to [Maximiliano Firtman's tests](https://firt.dev/notes/pwa-ios/), an SVG works on the Home Screen only from the manifest, not from `apple-touch-icon`.

One 180 px file is enough. Offering several sizes may not help: one tester [saw Safari pick the 120 px file on iPhones](https://bugs.webkit.org/show_bug.cgi?id=315573) when a 180 px file was there too.

Since iOS 26, [every site added to the Home Screen opens as a web app by default](https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/), so this icon matters even for a site with no manifest.

## iOS dark and tinted icons: no setting for web apps

Native apps can supply dark, clear and tinted versions of their icon. We found no Apple documentation that offers the same to websites. Developers [asked in Apple's forum in 2024](https://developer.apple.com/forums/thread/761615), got no official answer, and described different results on their phones.

The manifest cannot express it either. The December 2026 draft has [`color_scheme_dark`](https://www.w3.org/TR/appmanifest/#color_scheme_dark-member), but it covers only `theme_color` and `background_color`. A [proposal to add icons](https://github.com/w3c/manifest/pull/1205) is still an open draft. In August 2026 a reviewer called it "shelved until we get more requests for better icon support".

One developer in the Apple thread swaps the `apple-touch-icon` link with a script for dark mode, but the choice is fixed when the user adds the app. A single icon that works on light and dark wallpapers is safer. Browser tabs are different: there, [an SVG favicon can follow the dark theme](./svg-favicon-dark-mode.md).

## Android themed icons and monochrome

Since Android 13, users can tint icons to match their wallpaper. Native apps support this with [a `monochrome` layer](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive).

The manifest purpose with the same name looks like the web version, but Chrome's code does not connect the two. When Chrome asks Google's server to build the installed app, [the request format](https://chromium.googlesource.com/chromium/src/+/main/components/webapk/webapk.proto) marks the monochrome purpose as "not currently used". The [app's icon template](https://chromium.googlesource.com/chromium/src/+/main/chrome/android/webapk/shell_apk/res/mipmap-anydpi-v26/ic_launcher.xml) has a background and a foreground, and no monochrome layer. Chromium does use monochrome icons [in tabbed apps and for ChromeOS notifications](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/web_applications/web_app_icon_manager.cc).

From Android 16 QPR2, the system [themes icons automatically](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive) when an app has no monochrome layer. That should include installed web apps, but we have not tested it.

## How to change the icon of an installed web app

**Chrome on desktop.** Give the new file a new URL. Since version 144, Chrome [treats icon URLs as immutable](https://developer.chrome.com/blog/improvements-to-web-app-updates), so replacing the file under the old name does nothing. A change below 10% in a pixel comparison is applied silently. Anything larger waits for the user's approval in the menu.

**Chrome on Android.** The version 144 change [was announced for desktop only](https://groups.google.com/a/chromium.org/g/blink-dev/c/3h-Rx2kVQow). There, Chrome [applies an icon that differs by less than 11%](https://github.com/chromium/chromium/commit/cf878758d8dea6d94050da836e452c17fd9ea182) without asking. As of 27 December 2026, [the update code](https://chromium.googlesource.com/chromium/src/+/main/chrome/android/java/src/org/chromium/chrome/browser/webapps/WebApkUpdateManager.java) keeps the old icon when the difference is larger.

**iOS.** The icon seems to stay forever. In an [open WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=325369), one developer reports that iOS 27.2 still does not pick up new icons. Apple has not confirmed it.

Deleting and adding the app again brings the new icon, but on iOS it also wipes the app's storage. Get the icon right before launch. For ordinary tab icons, see [why a favicon does not update](./favicon-not-updating.md).

## Icons for native iOS and Android apps

Store apps do not read the manifest. They need separate files:

| Where | What to supply |
| --- | --- |
| iOS, iPadOS, macOS | [1024 × 1024 px square, corners not rounded](https://developer.apple.com/design/human-interface-guidelines/app-icons), as layers in Icon Composer or as one bitmap. The system generates the dark, clear and tinted versions you leave out. |
| Android launcher | [Foreground and background layers of 108 × 108 dp](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive), with the logo inside the central 66 dp. Add a monochrome layer for themed icons. |
| Google Play listing | [512 × 512 px, 32-bit PNG, up to 1024 KB](https://developer.android.com/distribute/google-play/resources/icon-design-specifications), without rounded corners or a shadow. |

Do not reuse the Android foreground layer as your maskable icon. It has no background of its own. Android's safe zone is also 61% of the width and the web's is 80%, so the logo would look small. Chrome [adds the missing padding itself](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/browser/android/java/src/org/chromium/components/webapps/WebappsIconUtils.java) when it turns a maskable icon into an Android one.
