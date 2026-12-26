---
title: "Favicon in Google Search: rules, timing and fixes"
description: What Google needs to show your favicon in search results, how long an update takes, why you see a globe instead, and how to find the step that fails.
date: 2026-12-27
banner: A magnifying glass on three mechanical legs bends over an orange tile in the fog
---

# Favicon in Google Search: rules, timing and fixes

To show a favicon in Google Search, put a `<link rel="icon">` on your home page that points to a square PNG or ICO file, larger than 48×48 pixels, and let Google crawl both. A new or changed icon takes from several days to several weeks. If you see a globe, Google has no usable icon for that hostname, or has a bug of its own.

## Google's favicon requirements

These are the rules in [Google's favicon documentation](https://developers.google.com/search/docs/appearance/favicon-in-search), read on 27 December 2026:

| Rule | What Google says |
| --- | --- |
| Shape | Square, 1:1 |
| Size | At least 8×8 px, larger than 48×48 px recommended |
| Format | BMP, GIF, ICO, PNG, JPEG, PPM or TIFF |
| Tag | On the home page: `icon`, `shortcut icon`, `apple-touch-icon` or `apple-touch-icon-precomposed` |
| Address | Stable, any host, a CDN is fine |
| Crawling | Googlebot can reach the home page, Googlebot-Image can reach the icon |
| Number | One icon per hostname |
| Content | Represents your brand; no pornography or hate symbols |

Meeting all of them makes you eligible. Google says plainly that the icon is not guaranteed.

### An SVG favicon alone is not enough

SVG, WebP and AVIF are not in the format list. Google [wrote the list out in August 2026](https://developers.google.com/search/updates#updated-the-favicon-documentation) because the older text had caused confusion, and said that support itself had not changed. In October, Google's John Mueller [told a site owner](https://bsky.app/profile/johnmu.com/post/3my42ayzifk2i) to make bitmap versions of an SVG favicon "so that they work in search".

Keep the SVG for browsers and give Google a PNG or ICO next to it:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

The ICO passes the 8 px minimum. The usual 180×180 `apple-touch-icon.png` also meets the size advice. Google does not document which file it picks when a page offers several, so make every one of them presentable. The [favicon guide](./favicon-guide.md) covers how to make this set.

### Use the tag, not only /favicon.ico

When a page names no icon, browsers look for `/favicon.ico` on their own. Google's page describes only the `<link>` tag, so do not count on the bare file.

## How Google finds your favicon

![Flow in three steps. Googlebot fetches the home page and follows redirects, reads the link tag there, then Googlebot-Image fetches the icon file. Under each step is what breaks it: a blocked or wrong home page, a missing tag or an SVG only, a blocked or broken file. Any failure can lead to the default globe.](images/favicon-google-search-two-crawlers.svg)

Two crawlers have to succeed. Googlebot reads the home page, and Googlebot-Image downloads the icon. In October 2026 Google [reworded this rule](https://www.seroundtable.com/googlebot-redirects-from-homepage-to-favicon-42396.html) to add that Googlebot must be able to follow redirects from the home page to the page that names the icon.

If `/` redirects to `/en/`, the tag must be on `/en/`. If it redirects to a login page, the tag must be there.

## How long a favicon takes to appear in Google

Google's figure is ["several days to several weeks"](https://developers.google.com/search/docs/appearance/favicon-in-search), because it has to crawl the home page again. You can ask for that in Search Console:

1. Open URL Inspection and enter your home page address.
2. Choose **Request indexing**.
3. Wait. Asking again for the same address [does not make it faster](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).

Google asks for a stable icon URL and says [not to change it frequently](https://developers.google.com/search/docs/appearance/favicon-in-search). A new name for a new picture is fine. A build that renames the icon on every deploy is not. If the old icon is still in your browser tab, that is a different cache: see [why a favicon does not update](./favicon-not-updating.md).

## Why Google shows a globe instead of your favicon

The globe is Google's default icon. Check these causes in this order, because the first ones are quick to rule out:

- **Google has not crawled the change yet.** Normal for the first weeks.
- **Only an SVG or WebP is offered.** Add a PNG or ICO.
- **The tag or the file is wrong.** The home page has no tag, the icon answers 404, or the image is not square.
- **robots.txt blocks the icon.** See the next section.
- **A firewall blocks the crawler.** Bot protection may challenge Googlebot-Image while browsers get the file.
- **An old HTTP page is still alive.** Mueller [described a site](https://bsky.app/profile/johnmu.com/post/3mel6dn4ncc2g) that used HTTPS but still served the server's default page over HTTP. Chrome upgraded to HTTPS and hid it. Googlebot saw it, and it influenced the site name and favicon.
- **Google rejected the image.** It [replaces icons it finds inappropriate](https://developers.google.com/search/docs/appearance/favicon-in-search) with the default one.
- **Google has a bug.** In August 2026 many sites lost their icons for about a week, until [Google fixed it](https://www.seroundtable.com/google-fix-favicon-crawl-stats-41928.html). If nothing changed on your side, look for similar reports before you edit anything.

A ranking update is not a cause. When someone suspected one, Mueller answered that a lost favicon is ["unrelated to anything around a core update"](https://www.seroundtable.com/google-core-updates-favicons-40767.html).

## robots.txt mistakes that block a favicon

Rules for `Googlebot-Image` [also control favicons in Search](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), so a rule meant for Google Images can remove your icon. This file blocks it:

```text
User-agent: *
Allow: /favicon.ico

User-agent: Googlebot-Image
Disallow: /
```

The `Allow` line does nothing here. A Google crawler [obeys only the most specific group](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec) that names it, and groups for named crawlers are not combined with `*`. Put the exception in the same group:

```text
User-agent: Googlebot-Image
Allow: /favicon.ico
Allow: /apple-touch-icon.png
Disallow: /
```

Four more ways to block an icon by accident:

- `User-agent: Googlebot` with `Disallow: /assets/`, and no group for `Googlebot-Image`. The image crawler [also answers to the name `Googlebot`](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers).
- `Disallow: /assets/` when the icon is `/assets/favicon.png`. Add `Allow: /assets/favicon.png`.
- `Disallow: /*?` when the tag says `/favicon.ico?v=3`.
- An icon on `cdn.example.com`. That host's own robots.txt applies, not the one on your main site.

We ran the rules on this page, except the CDN case, through [a Go port of Google's robots.txt parser](https://github.com/jimsmart/grobotstxt) as `Googlebot-Image` with `Googlebot` as its second name. They behave as described.

After a fix, Google may use its stored copy of robots.txt [for up to 24 hours](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec), or longer if it cannot fetch a new one. The [robots.txt report](https://support.google.com/webmasters/answer/6062598) in Search Console can request a new crawl of the file.

## How to check your favicon for Google

Search Console has no favicon report, so check each step yourself. Replace `example.com` with the exact hostname shown in the search result.

```bash
# 1. The HTTP address must redirect to HTTPS, not answer 200
curl -sI http://example.com/ | grep -iE '^(HTTP|location)'

# 2. Where the home page ends up
curl -sIL https://example.com/ | grep -iE '^(HTTP|location)'

# 3. The icon tags in the HTML of that page
curl -sL https://example.com/ | \
  grep -ioE '<link[^>]+rel=.?[a-z -]*icon[^>]*>'

# 4. The icon file, at the address from step 3: 200 and an image type
curl -sIL https://example.com/favicon.ico | grep -iE '^(HTTP|content-type)'

# 5. The rules for crawlers
curl -s https://example.com/robots.txt
```

Step 3 misses a tag that is split over several lines, or one that a script adds later.

Then look in your server log for the crawler that matters:

```bash
grep 'Googlebot-Image' access.log | grep -i 'icon'
```

A 200 or 304 there is good evidence that Google got the file. A 403 points to the firewall. Anyone can send that name, so [verify the IP address](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests) before you trust the line. For the same reason, a firewall may refuse your own `curl` with a Googlebot name and still let the real one in.

> [!WARNING]
> A passed live test in URL Inspection does not prove that the icon is reachable. That test uses [its own crawler, Google-InspectionTool](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), and your `Googlebot-Image` rules do not apply to it.

An icon returned by [Google's favicon API](./google-favicon-api.md) is no proof either. Google's favicon rules for Search do not mention that service.

If every step passes and nothing has changed after several weeks, use Google's [favicon feedback form](https://forms.gle/KVBeuGWTg1yTwy7p9). Google does not promise to act on each report.

## Subdomains can have their own favicon, subfolders cannot

![Three addresses. www.example.com has icon A. www.example.com/shop is a folder of the same hostname and also gets icon A. docs.example.com is another hostname and gets its own icon B.](images/favicon-google-search-hostnames.svg)

Google keeps one icon per hostname. `docs.example.com` can differ from `www.example.com`, but `www.example.com/shop` always gets the icon of `www.example.com`. A different `<link>` on the pages of `/shop` changes the browser tab, not the search result. If a section needs its own icon in Google, it needs its own subdomain.

`example.com` and `www.example.com` are two hostnames as well. Redirect one to the other, or put the same tag on both.

Every subdomain needs the tag on its own home page, and its own robots.txt applies.

## Favicons in Bing, DuckDuckGo, Yandex and Naver

| Search engine | Formats | Size | Time to update |
| --- | --- | --- | --- |
| Google | BMP, GIF, ICO, PNG, JPEG, PPM, TIFF | 8 px minimum, over 48 px advised | Days to weeks |
| Bing | Not documented | Not documented | Not documented |
| [DuckDuckGo](https://duckduckgo.com/duckduckgo-help-pages/privacy/favicons) | Not documented | Not documented | A few weeks, automatic |
| [Yandex](https://yandex.com/support/webmaster/en/search-results/favicon) | SVG (recommended), ICO, GIF, JPEG, PNG, BMP | 16, 32 or 120 px | Within two weeks of the crawl |
| [Naver](https://searchadvisor.naver.com/guide/markup-favicon) | ICO, PNG, GIF, JPEG, APNG, SVG, WebP | 16 px minimum, 96 px or more advised | No figure given |

**Bing** has no public favicon rules that we could find. On 27 December 2026 we searched the text of the [Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a) and the other articles listed in Bing Webmaster Tools help, 52 in all, and none contains the word. The advice that Bing needs an `.ico` file comes from [forum answers](https://learn.microsoft.com/en-us/answers/questions/800228/how-to-display-favicon-in-bing-search-engine), not from documentation. An `.ico` costs little, so having one is still sensible. If the icon stays wrong, use the [support form](https://www.bing.com/webmasters/support), which needs a sign-in. The site's code lists "Issue with Favicon" there under "Bad Search Result".

**DuckDuckGo** serves icons from its own servers and asks you to contact it if a problem persists.

**Yandex** updates within three days if you submit the home page for reindexing in Yandex Webmaster. It wants the file to answer 200 directly, without a redirect.

**Naver** asks for only one tag per `rel` value and warns that several may stop the icon from being used. The common pair of `rel="icon"` tags for ICO and SVG breaks that rule. If Naver matters to you, write the ICO tag as `rel="shortcut icon"`. Naver ranks that value first, Google supports it, and the HTML standard [treats it as `icon`](https://html.spec.whatwg.org/multipage/links.html#rel-icon).
