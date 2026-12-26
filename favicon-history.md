---
title: "Favicon history: from Internet Explorer 5 to SVG"
description: When favicons appeared, who added them, and how favicon.ico, PNG, Apple touch icons, Windows tiles and SVG followed, with a source for every date.
date: 2026-12-27
banner: An old beige computer in an attic with one orange square glowing on its screen
---

# Favicon history: from Internet Explorer 5 to SVG

The favicon first shipped in Internet Explorer 5, released on 18 March 1999, as a small picture next to a bookmark. PNG icons and `rel="icon"` followed in Mozilla in 2001, the Apple touch icon in 2008, and SVG favicons between 2015 and 2025. Safari was the last major browser to accept SVG, in version 26.

![Timeline from 1999 to 2026. favicon.ico and rel="shortcut icon" start in 1999, rel="icon" with PNG in 2001, apple-touch-icon in 2008. All four are still accepted, "shortcut" only as an old spelling. Windows tile tags run from 2012 to Windows 11 in 2021. mask-icon starts in 2015 and is not needed since Safari 12 in 2018, but whether Safari still reads it is unknown. SVG favicons arrive in Firefox 41 in 2015, Chrome 80 in 2020 and Safari 26 in 2025](images/favicon-history-timeline.svg)

## Who invented the favicon

Ray Sun, then a junior program manager on the Internet Explorer team, [told the story in 2013](https://ruthlessray.wordpress.com/2013/09/02/inventing-favicon-ico/). One evening in 1998 a senior developer, Bharat Shyam, showed him a bookmark with an icon beside it and asked whether he could check the code in. Sun said yes. The next day his manager told him he should have refused such a late change.

This is one person's memory, written down 15 years later. We found no account by Shyam himself.

The name comes from "favorite icon": Internet Explorer calls bookmarks Favorites. Microsoft released the browser [on 18 March 1999](https://news.microsoft.com/source/1999/03/18/microsoft-delivers-worlds-fastest-modern-browser-available-today/). Its [developer page from that year](https://web.archive.org/web/19991117144733/http://msdn.microsoft.com/workshop/essentials/versions/ICPIE5.asp) told site owners to put a file called `favicon.ico` in the root of the domain.

## How favicon.ico first showed up in server logs

Site owners met the favicon as an error. Test versions of Internet Explorer 5 [had the feature by June 1998](https://www.tbtf.com/archive/1999-04-21.html), and almost no site had the file.

The April 1999 newsletter that says so points to a log report as its evidence. For the week of 28 June to 4 July 1998, more than eight months before the release, the report lists [three failed requests for `/favicon.ico`](https://web.archive.org/web/19991103000451/http://cooldoctor.com/wusage5.0/10040.html). It does not name the browsers that sent them. By April 1999 a search engine could find [hundreds of public logs with the same 404](https://www.tbtf.com/archive/1999-04-21.html).

Sun remembers a friend at Yahoo asking about a spike of such requests. Yahoo then added an icon that, in Sun's words, "might have been one of the first". We found no record of which site was really first.

### A privacy complaint and a security patch within three months

On 16 April 1999 Wired reported that the request [told a site when somebody bookmarked it](https://www.wired.com/1999/04/another-privacy-hole-in-ie-5-0/), and that users could not turn it off. Microsoft said it had not seen the privacy issue while building the feature.

On 27 May 1999 Microsoft [patched a second problem](https://learn.microsoft.com/en-us/security-updates/securitybulletins/1999/ms99-018). On Windows 95 and 98, a malformed icon could overrun a buffer in Internet Explorer 5 and run code on the user's computer.

For a while, a site could count its bookmarks by counting requests for `favicon.ico`. That stopped working long ago. Internet Explorer 7 already [loaded the icon on the first visit](https://learn.microsoft.com/en-us/archive/blogs/jeffdav/why-doesnt-the-favicon-for-my-site-appear-in-ie7), bookmark or not. A later misuse of icon caches is covered in [favicon supercookies](./favicon-supercookies.md).

## Where rel="shortcut icon" comes from

Internet Explorer 5 knew more than the fixed address. Microsoft's [1999 page](https://web.archive.org/web/19991117144733/http://msdn.microsoft.com/workshop/essentials/versions/ICPIE5.asp) also documents a tag, for people who could not put a file in the root of their server:

```html
<LINK REL="SHORTCUT ICON" href="/path/foo.ico">
```

The tag had a design mistake. `rel` holds a list of words separated by spaces, so this one says "shortcut" and "icon". Internet Explorer before version 9 [accepted only the full phrase](https://learn.microsoft.com/en-us/archive/blogs/ieinternals/fun-with-favicons).

"Shortcut" never had a meaning of its own on the web. Today's HTML standard [allows it before `icon`](https://html.spec.whatwg.org/multipage/links.html#rel-icon) "for historical reasons", so old pages stay valid. New pages can leave it out.

## When PNG favicons and rel="icon" arrived

Mozilla 0.9.6, the ancestor of Firefox, was released on [20 November 2001](https://web.archive.org/web/20050209233056/http://www.mozilla.org/releases/history.html). Its [release notes](https://www-archive.mozilla.org/releases/mozilla0.9.6/) announce page icons in the address bar and give this example, next to one with the older `SHORTCUT ICON`:

```html
<LINK REL="icon" HREF="images/mozilla-16.png" TYPE="image/png">
```

One release changed three things: the plain word `icon`, the PNG format, and an icon you could see without a bookmark. In Internet Explorer the icon stayed tied to bookmarks [until version 7](https://web.archive.org/web/20180105185417/https://msdn.microsoft.com/en-us/library/ms537656%28VS.85%29.aspx).

Microsoft took much longer over PNG. From Windows Vista on, its browser could read PNG images packed inside an `.ico` file. Internet Explorer 11, in 2013, was the first version that [accepted a link straight to a PNG or GIF file](https://learn.microsoft.com/en-us/archive/blogs/ieinternals/fun-with-favicons).

## Was the favicon part of HTML 4.01? No

Some histories say that the W3C [made the favicon a standard in HTML 4.01](https://www.20i.com/blog/what-is-a-favicon/) in December 1999. The [list of link types in HTML 4.01](https://www.w3.org/TR/1999/REC-html401-19991224/types.html#type-links) has `Stylesheet`, `Next`, `Copyright` and others, but no `icon`.

The standard came in steps:

- **October 2005:** a [W3C advice page](https://www.w3.org/2005/10/howto-favicon), marked as a draft, recommends `rel="icon"` and discourages the fixed address, because site owners should decide what their own addresses mean.
- **22 January 2008:** the [first W3C draft of HTML5](https://www.w3.org/TR/2008/WD-html5-20080122/) includes `icon` as a link type.
- **28 October 2014:** HTML5 becomes a [W3C Recommendation](https://www.w3.org/TR/2014/REC-html5-20141028/links.html#rel-icon), with `icon` and its `sizes` attribute.

The fixed address won anyway. The current standard says that a browser may [request `/favicon.ico`](https://html.spec.whatwg.org/multipage/links.html#rel-icon) when a page names no icon.

## Apple touch icon: January 2008, not 2007

The first iPhone went on sale in 2007, and some articles [date the touch icon to that launch](https://realfavicongenerator.net/favicon-guides/favicon-history). But websites could not be put on the Home Screen [before version 1.1.3](https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/) of the iPhone software, released on [15 January 2008](https://www.apple.com/newsroom/2008/01/15Apple-Enhances-Revolutionary-iPhone-with-Software-Update/).

Apple's web guide [gained its section on the icon](https://web.archive.org/web/20111011194042/https://developer.apple.com/library/safari/documentation/AppleApplications/Reference/SafariWebContent/RevisionHistory.html) the same day. The first icons were [57×57 px PNG files](https://daringfireball.net/linked/2008/01/15/webclip) called `apple-touch-icon.png`, in the root of the server. Apple had repeated the `favicon.ico` idea. For a single page, there was [a `<link>` tag](https://web.archive.org/web/20080725102942/http://developer.apple.com/documentation/AppleApplications/Reference/SafariWebContent/OptimizingforSafarioniPhone/chapter_3_section_4.html) too.

## Windows 8 tiles and Safari pinned tabs

Two later ideas needed their own artwork, and other browsers never had to support them.

**Windows 8 tiles, 2012.** Internet Explorer 10 could pin a site to the Start screen. In June 2012, before the release, Microsoft presented [two meta tags](https://learn.microsoft.com/en-us/archive/blogs/ie/high-quality-visuals-for-pinned-sites-in-windows-8) for a 144 px picture and a background color. Internet Explorer 11 then looked for [a file called `browserconfig.xml`](https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/dn320426%28v=vs.85%29) in the root. Windows 11 [has no Live Tiles](https://www.microsoft.com/en-us/windows/windows-11-specifications).

**Safari pinned tabs, 2015.** Safari 9 asked for a [one-color SVG with `rel="mask-icon"`](https://developer.apple.com/library/archive/releasenotes/General/WhatsNewInSafari/Articles/Safari_9_0.html). The test version had used `rel="icon"` with an extra `mask` attribute. Firefox took those files for normal icons, so Twitter, Yelp and Pinterest [got black favicons](https://lists.w3.org/Archives/Public/public-whatwg-archive/2015Jun/0011.html) in its test builds.

Safari 12 began to [show normal website icons in tabs](https://developer.apple.com/documentation/safari-release-notes/safari-12-release-notes) in September 2018. Since that version, [according to Evil Martians' favicon guide](https://evilmartians.com/chronicles/how-to-favicon-in-2021-six-files-that-fit-most-needs), pinned tabs accept a regular favicon, so `mask-icon` is no longer needed. We found no Apple statement on whether Safari still reads it. The HTML standard says that browsers are [not required to support it in any way](https://html.spec.whatwg.org/multipage/semantics.html#attr-link-color). You can [delete these tags](./obsolete-favicon-tags.md) today.

## When browsers began to support SVG favicons

| Browser | First full support | Released |
| --- | --- | --- |
| Firefox | [41](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/41) | 22 September 2015 |
| Chrome | [80](https://blog.chromium.org/2019/12/chrome-80-content-indexing-es-modules.html) | [4 February 2020](https://chromereleases.googleblog.com/2020/02/stable-channel-update-for-desktop.html) |
| Safari | [26](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes) | 15 September 2025 |

Firefox had half of it earlier. From [version 4](https://caniuse.com/link-icon-svg) it showed an SVG icon on the first load and [lost it when the icon came from the cache](https://bugzilla.mozilla.org/show_bug.cgi?id=366324).

Safari's `mask-icon` is often mistaken for SVG favicon support. It was a one-color stencil for pinned tabs. Full SVG icons, [favicons included](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), came ten years later. For what SVG adds, see [SVG favicons and the dark theme](./svg-favicon-dark-mode.md).

## Why the favicon left the address bar

A site chooses its favicon, and some chose a padlock. Next to an address, that looked like a sign of a secure connection. Firefox developer Jared Wein gave [this reason](https://msujaws.wordpress.com/2012/04/23/an-update-to-site-identity-in-desktop-firefox/) when he announced in April 2012 that the icon would leave the address bar. The change shipped [in Firefox 14](https://website-archive.mozilla.org/www.mozilla.org/firefox_releasenotes/en-us/firefox/14.0.1/releasenotes/) on 17 July 2012. Tabs and bookmarks kept their icons.

Chrome later gave up the real padlock. In May 2023 Google [explained why](https://blog.chromium.org/2023/05/an-update-on-lock-icon.html): in its 2021 study only 11% of participants correctly understood what the lock meant. [Chrome 117](https://www.google.com/chrome/whats-new/m117/), released that September, put a neutral settings symbol in its place. For icons used to deceive, see [favicons in phishing](./favicon-phishing-malware.md).

## What is left of favicon history today

Three files are enough for most sites in 2026, and each comes from a different period: `favicon.ico` from 1999, `apple-touch-icon.png` from 2008, and an SVG that all major browsers have accepted only since 2025. The [favicon guide](./favicon-guide.md) has the tags to copy.
