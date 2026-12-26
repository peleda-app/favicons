---
title: "Favicon supercookies: how they worked and who fixed them"
description: How a favicon supercookie could recognize you in incognito mode, how Chrome, Firefox, Safari and Brave responded, and what still works today.
date: 2026-12-27
banner: A bitten cookie under a cracked glass dome in a night cafe
---

# Favicon supercookies: how they worked and who fixed them

A favicon supercookie is an ID that a website hides in your browser's store of saved icons. In 2021 it survived clearing your data and could recognize you in incognito mode. Chrome closed both holes in version 91. Firefox was not affected in the researchers' tests. Safari is less clear, because Apple has said little in public.

## How a favicon supercookie worked

The method comes from the paper [Tales of Favicons and Caches](https://www.cs.uic.edu/~polakis/papers/favicon.pdf) by four researchers at the University of Illinois at Chicago, presented at the NDSS conference in February 2021.

Browsers save favicons so that they do not have to download them again. When a page's icon is already saved, the server sees a request for the page and none for the icon. That is one bit of information: this browser has been here before, or it has not.

One page gives one bit. A row of pages, each with its own icon, gives a number.

![Four pages, a to d, store the number 0101. On the first visit the server skips pages a and c, and the browser saves the icons of pages b and d. On a return visit the browser goes through all four pages. It asks for the icons of a and c and makes no request for b and d. The server reads 0101 from its log.](images/favicon-supercookies-four-bits.svg)

- **Writing.** On the first visit the site redirects the browser through the pages that stand for a 1. Their icons are saved.
- **Reading.** On a later visit the site redirects the browser through all the pages and notes which icons it asks for. The server answers those requests with a 404, so nothing new is saved and the number stays intact.

32 pages are enough for about 4.3 billion different numbers.

## Why incognito mode and clearing data did not help

Chrome keeps favicons in [a database of their own](./favicon-not-updating.md), apart from the normal HTTP cache. The paper found two gaps in how browsers treated such stores:

- **Clearing data skipped it.** Deleting cookies, cache and history left the icons in place.
- **Incognito mode could read it.** Private windows saved no new icons, but they used those from normal windows. One visit in a normal window was enough to be recognized later in a private one.

A VPN changed nothing, because the ID was in the browser. The extensions the authors tried (Ghostery, uBlock and Privacy Badger) did not stop it either. The attack worked in the versions of Chrome, Safari, Edge and Brave they tested.

## Limits of the attack

- **It was slow and visible.** On a desktop computer, 32 bits took about 2.5 seconds to write and 5 seconds to read, with the address changing all the way. Adding stable facts about the device, such as its graphics hardware, cut reading to about 2 seconds.
- **It worked for one site.** As published, it let a site recognize its own returning visitor. It did not follow people from site to site. That came later, as described below.
- **It expired.** Browsers kept an icon for a year at most.

We searched for reports of a real site using it and found none. That does not prove that nobody did.

## What supercookie.me showed

In January 2021 a German student, Jonas Strehle, published [a working demo with source code](https://github.com/jonasstrehle/supercookie), and the idea reached the news.

The demo is a poor test of a browser today. In 2022 its author wrote that in newer browsers [it runs forever](https://github.com/jonasstrehle/supercookie/issues/30) and that Firefox was no longer vulnerable. In March 2023 he added that a recent Chrome seemed vulnerable again, without details. On 27 December 2026 we opened supercookie.me with curl from one connection in Europe. It answered with a self-signed default certificate, which browsers warn about.

## How Chrome, Firefox, Safari and Brave fixed it

| Browser | What changed | When |
|---|---|---|
| Brave | Asks for the icon again on every visit | [1.15](https://github.com/brave/brave-core/pull/6435), autumn 2020 |
| Firefox | Keeps a separate favicon cache for each site you visit | [85](https://blog.mozilla.org/security/2021/01/26/supercookie-protections/), January 2021 |
| Chrome | Clearing the cache marks icons as expired, and incognito downloads them again | 91, May 2021 |
| Chrome | One site can no longer use an icon saved by another | [106](https://chromium-review.googlesource.com/c/chromium/src/+/3822882), September 2022 |
| Safari | Clearing history removes icons | By version 15, according to researchers |

### Chrome

The researchers reported the problem in June 2020 as [Chromium issue 40136308](https://issues.chromium.org/issues/40136308), formerly 1096660. Two changes landed on 19 March 2021. One [marks saved icons as expired when the cache is deleted](https://chromium-review.googlesource.com/c/chromium/src/+/2756151). The other [treats every saved icon as expired in incognito mode](https://chromium-review.googlesource.com/c/chromium/src/+/2772700). In both cases the browser asks for the icons again, so the site reads no number.

A [2023 study](https://www.securitee.org/files/murkywaters_ndss2023.pdf) with authors from the same university adds a warning: the options Chrome and Brave selected by default for clearing data did not clear the icons. It does not say why. The settings that matter are [described below](#how-to-clear-favicon-tracking-data).

Edge uses the same engine. Its team told the researchers that this was Chromium's problem to solve.

### Firefox

In the paper's tests Firefox saved icons but asked for them again anyway, so there was nothing to read. The authors had reported this as [an ordinary bug](https://bugzilla.mozilla.org/show_bug.cgi?id=1618257) in February 2020. They did not tell Mozilla that fixing it could open the door to their attack. The conference added [a statement about this](https://dev.ndss-symposium.org/wp-content/uploads/ndss2021_1C-5_24202_paper.pdf) to the paper, and the authors called it an oversight.

The demo's [table of browsers](https://github.com/jonasstrehle/supercookie#-target) disagrees with the paper. It lists Firefox 86 on Windows and macOS as affected, with a different ID in private windows.

The bug is still open. Two Mozilla engineers wrote there in 2021 that they could not reproduce it. By their account tab icons use the normal network cache, which Firefox now splits by site.

### Safari

The 2023 study found that Safari 14 kept icons after clearing and Safari 15 removed them. Apple now lists ["Icons for webpages"](https://support.apple.com/guide/safari/clear-your-browsing-history-sfri47acf5d6/mac) among the data that **Clear History** deletes.

The same study found that private windows in Safari 15 still read icons from normal windows. In January 2023 its authors listed Apple as working on a fix for the favicon problems they had reported. We found no public note from Apple that says this one is done.

### Brave

Brave shipped first, with its own patch. In December 2023 it [removed that patch](https://github.com/brave/brave-core/pull/21264) and now relies on Chrome's fix.

## The second leak: icons shared between sites

The 2023 study also found something worse. In Chrome and Safari, any site could point its favicon at another site's icon file. If the browser did not download it, you had been to that other site. A page could go through a list of well-known sites this way and learn parts of your history. In Chrome it did not even need redirects.

Chrome 106 stopped this by using a saved icon only for sites that have already loaded it themselves. Apple has announced no fix that we could find, but current Safari versions pass the public test shown below.

## Do favicon supercookies still work in 2026?

The original attack should not work in a current desktop Chrome, Edge, Brave or Firefox once you clear the whole cache or open a private window. We conclude this from the code and the reports linked above; we did not test it. If you do neither, a site can still recognize your browser, but an ordinary cookie does that more easily.

Small gaps keep turning up. Chrome's developers wrote fixes for three this year, listed here by release:

- **July, Chrome 151:** icons from a web app manifest [were still read from the store in incognito](https://chromium-review.googlesource.com/c/chromium/src/+/7921032).
- **November, Chrome 157:** the list of icons that failed to download [survived clearing data](https://chromium-review.googlesource.com/c/chromium/src/+/8484321). The change says it could be used to re-identify people.
- **January, Chrome 160:** redirects [could get around the separation between sites](https://chromium-review.googlesource.com/c/chromium/src/+/8426250). A [small share of users](https://chromiumdash.appspot.com/releases?platform=Mac) got this version in December 2026. The full release is [planned for 5 January 2027](https://chromiumdash.appspot.com/schedule).

Several phone browsers are behind. The independent project PrivacyTests checks whether two sites share a saved icon. These are its results for the best-known browsers, updated on 9 November 2026:

| System | Kept apart | Shared |
|---|---|---|
| [Desktop](https://privacytests.org/) | Chrome, Edge, Firefox, Safari, Brave, Tor Browser | DuckDuckGo |
| [Android](https://privacytests.org/android.html) | Chrome, Edge, Brave, Samsung Internet | Firefox, DuckDuckGo, Tor Browser |
| [iOS](https://privacytests.org/ios.html) | Safari | Chrome, Edge, Brave, Vivaldi |

Mozilla has had [an open bug for Firefox on Android](https://bugzilla.mozilla.org/show_bug.cgi?id=1813780) since January 2023. The test gave no result for Firefox on iOS. It does not cover clearing data, or reading normal icons from a private window.

## How to clear favicon tracking data

In Chrome, open **Delete browsing data**, choose **All time** and keep **Cached images and files** selected. Both choices matter. In [Chrome's code](https://github.com/chromium/chromium/blob/main/chrome/browser/browsing_data/chrome_browsing_data_remover_delegate.cc), deleting the cache marks as expired only the icons saved in the chosen period, and the dialog [starts with a much shorter period](https://github.com/chromium/chromium/blob/main/components/browsing_data/core/pref_names.cc). Deleting the browsing history for all time also removes icons, but [those of bookmarked pages stay](https://github.com/chromium/chromium/blob/main/components/history/core/browser/history_backend.cc). Deleting cookies alone, or the data of a single site, does neither.

In Safari on a Mac, use **History > Clear History** and choose all history. In Firefox, open **Clear browsing data** in the settings and select **Temporary files** ([its current name](https://github.com/mozilla-firefox/firefox/blob/release/browser/locales/en-US/browser/sanitize.ftl)). Choose the longest period there too.

## The older leak: favicons that reveal a login

Favicons were also used to find out where you are logged in. Robin Linus [described the trick in 2016](https://robinlinus.github.io/socialmedia-leak/).

Many login pages take a return address and send users who are already logged in straight to it. A foreign page could load such a login address as an image, with the site's `favicon.ico` as the return address. If you were logged in, an image came back. If not, the login page came back and the image failed. Favicons were handy because nearly every site has one on its main domain.

The trick needs your login cookie to travel with an image request from another site. Chrome stopped sending cookies that way by default [in 2020](https://www.chromium.org/updates/same-site/), unless the site marks them `SameSite=None`.

If you run a site with logins, set the attribute yourself, because [not every browser uses that default](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#samesitesamesite-value):

```text
Set-Cookie: session=abc123; Path=/; Secure; HttpOnly; SameSite=Lax
```

Your own favicon needs no change. Long cache times and different icons for different parts of a site are normal, and they track nobody on their own. If you load other sites' icons through an outside service, that is a different question: see [what favicon services learn about your users](./favicon-service-privacy.md).
