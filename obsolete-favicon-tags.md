---
title: Obsolete favicon tags and files you can delete today
description: Which favicon tags you can delete today, from mask-icon to browserconfig.xml, which few still work, and a clean head to replace the old block.
date: 2026-12-27
banner: An overfull rubbish bin in a back alley with rusty square tiles sticking out
---

# Obsolete favicon tags and files you can delete today

You can delete most obsolete favicon tags without breaking anything: `mask-icon`, all `msapplication-*` tile tags, `browserconfig.xml`, `apple-touch-icon-precomposed`, `fluid-icon` and every extra `apple-touch-icon` size. Keep one 180×180 `apple-touch-icon`. `apple-touch-startup-image` is old but not obsolete, and only an installable web app needs it. Where these tags came from is told in [favicon history](./favicon-history.md).

| Tag or file | Made for | Today |
| --- | --- | --- |
| `mask-icon` | Pinned tabs in Safari, from version 9 | Delete |
| `msapplication-TileImage`, `TileColor` | Windows 8 and 10 Start tiles | Delete |
| `browserconfig.xml` | Tiles from Internet Explorer 11 | Delete |
| `apple-touch-icon-precomposed` | iOS 6 and older | Delete |
| Several `apple-touch-icon` sizes | One file per iPhone and iPad screen | Keep one, 180×180 |
| `shortcut icon` | Old Internet Explorer | Write `icon` |
| `fluid-icon` | The Fluid app for Mac | Delete |
| `apple-touch-startup-image` | iOS web app launch screen | Keep if you have an installable app |
| `icon` with `sizes="228x228"` | Opera Coast | Delete |
| `yandex-tableau-widget` | Yandex Browser new tab page | Delete, unless you tested it |

![Timeline of when each tag stopped being needed. 2013: iOS 7 stops adding effects, so precomposed is not needed. 2018: Safari 12 shows normal icons in tabs, so mask-icon is not needed. 2021: old Edge ends and Windows 11 drops Live Tiles. 2022: Internet Explorer 11 is retired, and browserconfig.xml with it. 2025: Windows 10 support ends](images/obsolete-favicon-tags-timeline.svg)

## The head before and after

This head collects what old generators and guides told people to add:

```html
<link rel="shortcut icon" href="/favicon.ico">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
<link rel="apple-touch-icon" sizes="57x57" href="/apple-touch-icon-57x57.png">
<!-- the same line for 60, 72, 76, 114, 120, 144 and 152 -->
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-180x180.png">
<link rel="apple-touch-icon-precomposed" href="/apple-touch-icon-precomposed.png">
<link rel="mask-icon" href="/safari-pinned-tab.svg" color="#e8613c">
<link rel="fluid-icon" href="/fluidicon.png" title="Example">
<link rel="yandex-tableau-widget" href="/tableau.json">
<link rel="manifest" href="/site.webmanifest">
<meta name="msapplication-TileColor" content="#e8613c">
<meta name="msapplication-TileImage" content="/mstile-144x144.png">
<meta name="msapplication-config" content="/browserconfig.xml">
```

This replaces it:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

Drop the manifest line if your site is not installable. If you have no SVG logo, drop the second line too, because the ICO covers tabs. [The complete favicon guide](./favicon-guide.md) explains the `sizes` values and shows how to make each file.

![Before: 21 files and 21 tags. After: 4 files and 4 tags: favicon.ico, icon.svg, apple-touch-icon.png and site.webmanifest. Icons named inside the manifest are not counted](images/obsolete-favicon-tags-files.svg)

## Find obsolete favicon tags on your site

This prints the old tags in the HTML your server sends, and nothing if it finds none:

```bash
old='mask-icon|precomposed|fluid-icon|shortcut icon|msapplication|tableau'
curl -sL https://example.com/ | tr '\n' ' ' \
  | grep -oiE "<(link|meta)[^>]*($old)[^>]*>"
```

It does not see tags that JavaScript adds later, and it does not list extra `apple-touch-icon` sizes. Big sites have leftovers too: on 27 December 2026 it found `fluid-icon` and `mask-icon` on github.com, and `mask-icon` with tile tags on opera.com.

Remove the tags first and the files later, because cached pages still point to the files. Then check the site root: `browserconfig.xml` and `apple-touch-icon-*.png` can be found there without any tag.

## mask-icon: Safari pinned tabs

[Safari 9](https://developer.apple.com/library/archive/releasenotes/General/WhatsNewInSafari/Articles/Safari_9_0.html) introduced `mask-icon` for pinned tabs. It needed [a black, single-layer SVG](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/pinnedTabs/pinnedTabs.html) and painted it with the `color` attribute. In September 2018, [Safari 12](https://developer.apple.com/documentation/safari-release-notes/safari-12-release-notes) began to show normal website icons in tabs. Evil Martians' favicon guide says [pinned tabs accept a regular favicon since that version](https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs).

No other browser has to care. The HTML standard says browsers are [not required to support `mask-icon` in any way](https://html.spec.whatwg.org/multipage/semantics.html#attr-link-color), and [Firefox's code skips it](https://github.com/mozilla-firefox/firefox/blob/main/browser/actors/LinkHandlerChild.sys.mjs).

We found no Apple statement that Safari now ignores the tag. WebKit's [list of link types](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/LinkRelAttribute.cpp) does not contain it, but [Safari's own code makes the final choice of icon](https://bugs.webkit.org/show_bug.cgi?id=315573), and that code is closed. A pinned tab may therefore change from the mask to your normal icon when you delete it.

A bad mask can do harm. In January 2023 a user reported [a solid green square in Safari](https://discuss.bitrise.io/t/favicon-is-a-green-square-in-safari/21980) because the site's mask had no transparent area.

**Delete it.** One side effect: some tools use the mask as a ready one-colour logo. Our own service, favicons.page, [reads it for monochrome icons](https://favicons.page/docs/guide/monochrome) and has to derive the shape from the normal icon when it is missing.

## msapplication-TileImage and TileColor: Windows tiles

These tags set the picture and background of a site pinned to the Windows Start screen. Microsoft's reference says both are [only supported in Microsoft Edge on Windows 10](https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/dn255024%28v=vs.85%29). That page dates from 2015, so it means the old Edge, before the move to Chromium. Since then:

- The old Edge [lost support on 9 March 2021](https://learn.microsoft.com/en-us/lifecycle/announcements/edge-legacy-eos-details).
- In Windows 11, [Live Tiles are no longer available](https://www.microsoft.com/en-us/windows/windows-11-specifications).
- Windows 10 itself [reached end of support on 14 October 2025](https://learn.microsoft.com/en-us/lifecycle/products/windows-10-home-and-pro).

**Delete them**, together with `msapplication-square150x150logo` and the other sizes. `TileColor` is not `theme-color`, which is a [standard tag](https://html.spec.whatwg.org/multipage/semantics.html#meta-theme-color) and can stay.

WordPress [still prints `msapplication-TileImage`](https://github.com/WordPress/WordPress/blob/master/wp-includes/general-template.php) when you set a site icon. It is harmless. A plugin can remove it with the [`site_icon_meta_tags` filter](https://developer.wordpress.org/reference/hooks/site_icon_meta_tags/).

## browserconfig.xml: the same tiles in a file

`browserconfig.xml` held the tile images, colour and notification addresses outside the HTML. Internet Explorer 11 [looked for it in the site root](https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/dn320426%28v=vs.85%29) even when no tag named it. Support for the IE11 desktop app on the usual Windows 10 versions [ended on 15 June 2022](https://learn.microsoft.com/en-us/lifecycle/products/internet-explorer-11).

**Delete the file, the `msapplication-config` tag and the `mstile-*.png` images.**

## apple-touch-icon-precomposed: iOS 6 and older

Old iPhones added effects to Home Screen icons, and "precomposed" asked them not to. [iOS 7 stopped adding effects](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) in 2013, so both names now give the same picture.

WebKit still reads the old name, and that is a reason to remove it. When both icons have the same size, [WebKit sorts the precomposed one first](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/html/LinkIconCollector.cpp). Safari makes the final choice, so we cannot say which one wins, but a forgotten precomposed tag may show your old logo.

**Delete it**, and make sure a normal `apple-touch-icon` exists.

## Many apple-touch-icon sizes: keep one

Apple's rule is that when no icon has the right size, [iOS takes the smallest larger one](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html). The largest size in Apple's list is 180×180, so that one file serves every device.

More sizes may even look worse: one developer reported that Safari picked a file that was too small. The details are in [favicon sizes](./favicon-sizes.md).

**Keep one 180×180 PNG** at `/apple-touch-icon.png`. iOS also looks for that name when a page has no tag.

## shortcut icon: drop the first word

`shortcut` does nothing. The HTML standard [allows `shortcut icon` for historical reasons](https://html.spec.whatwg.org/multipage/links.html#rel-icon), and [Chromium ignores the extra word](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/link_rel_attribute.cc). Internet Explorer needed the full phrase [before version 9](https://learn.microsoft.com/en-us/archive/blogs/ieinternals/fun-with-favicons). Versions 9 and 10 took plain `icon` if the tag had a `type`, and version 11 needs neither.

**Write `rel="icon"` in new code.** Old pages need no urgent fix. If you have both lines for the same file, remove the `shortcut` one. The exception is a site that depends on the Korean search engine Naver, which [allows one tag per `rel` value](./favicon-google-search.md).

## fluid-icon: a Mac app from another time

[Fluid](https://fluidapp.com/) turns a website into a Mac app, and `fluid-icon` [gave it a large picture](https://davidwalsh.name/fluid-app). Fluid can still be downloaded, but its site carries a 2019 copyright.

Firefox also reads the tag, but [treats it like `apple-touch-icon`](https://github.com/mozilla-firefox/firefox/blob/main/browser/actors/LinkHandlerChild.sys.mjs), which you already have. **Delete it.**

## apple-touch-startup-image: old but not obsolete

This tag sets the picture iOS shows while a web app opens from the Home Screen. MDN says iOS [uses this tag for the start-up placeholder](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel#icon), and WebKit bug reports from 2023 and 2024 show it in use. We did not test it on the newest iOS. Without a matching image, people see [a white screen while the app loads](https://web.dev/learn/pwa/enhancements).

It takes work. One report says you need [a separate PNG for each screen size](https://bugs.webkit.org/show_bug.cgi?id=280262), because generated `data:` images stopped working in iOS 17.6.1. Another says the app [keeps the light or dark picture it was installed with](https://bugs.webkit.org/show_bug.cgi?id=259328).

**Keep it for a web app that people install.** Delete it on a blog, shop or documentation site. For the other app icons, see [web app manifest icons](./web-app-manifest-icons.md).

## Opera and Yandex icons

**Opera.** Opera 11.10 to 12.16 had its own rules for Speed Dial icons, which [do not work in Opera 15 and later](https://web.archive.org/web/20140330062531/http://dev.opera.com/articles/view/opera-speed-dial-enhancements/). The 228×228 icon was for [Opera Coast](https://web.archive.org/web/20230724163646/https://dev.opera.com/blog/introducing-coast-by-opera/), an iOS browser that [no longer exists](https://en.wikipedia.org/wiki/Opera_Coast). Delete tags made for either.

**Yandex Browser.** A `yandex-tableau-widget` file set the logo and colour of your tile on the new tab page. Yandex [still offered it in 2018](https://web.archive.org/web/20181123214010/https://tech.yandex.ru/browser/tableau/), but [today's developer page](https://yandex.ru/dev/browser/) lists only a content blocking API. In January 2023 a developer wrote that [the file still worked](https://habr.com/ru/articles/712064/) (in Russian). We do not know if it works now. Keep it only if you have visitors there and can test it.

**Yandex Search** needs no special tag. It reads `icon` and `shortcut icon`, can use `apple-touch-icon`, and [recommends SVG or 120×120 pixels](https://yandex.com/support/webmaster/en/search-results/favicon).
