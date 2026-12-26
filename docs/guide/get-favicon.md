---
title: Get the favicon of any website
description: One URL returns any site's favicon as an SVG. Examples for HTML, JavaScript, Python and curl, and a comparison with the Google and DuckDuckGo favicon URLs.
---

# Get the favicon of any website

Put the domain after `/color/`. There is no key, and any page may load it:

```
https://favicons.page/color/github.com
```

The answer is an SVG, so it is sharp at any size. The server reads the site's HTML and manifest, takes its best icon and [cleans it](../security/images.md). A site without an icon gets a pattern of its own instead of an error.

## HTML

```html
<img src="https://favicons.page/color/github.com" width="32" height="32" alt="" />
```

On a rounded background that follows the light or dark theme of the visitor:

```html
<img src="https://favicons.page/color/github.com/rounded" width="40" height="40" alt="" />
```

## JavaScript

```js
const response = await fetch('https://favicons.page/color/github.com')
const svg = await response.text()
const background = response.headers.get('x-icon-light-plate')
```

The [npm package](../clients/javascript.md) also asks again when an icon is still being fetched.

## Python

```python
from urllib.request import Request, urlopen

request = Request(
    "https://favicons.page/color/github.com",
    headers={"User-Agent": "my-script/1.0"},
)
with urlopen(request) as response:
    svg = response.read()
```

## curl

```bash
curl -o github.svg https://favicons.page/color/github.com
```

The first request for a site that nobody asked about before may bring a placeholder with `X-Icon-Fallback-Reason: queued`. Ask again in a few seconds.

## Compared with Google and DuckDuckGo

| | favicons.page | Google `s2/favicons` | DuckDuckGo `ip3` |
| --- | --- | --- | --- |
| Address | `/color/github.com` | `?domain=github.com&sz=64` | `/ip3/github.com.ico` |
| Format | SVG, any size | PNG, up to 256 px | ICO |
| Colours for light and dark | yes | no | no |
| One-colour version | [yes](monochrome.md) | no | no |
| Site without an icon | its own pattern, and [the reason](../api/fallbacks.md) | `404` and a globe | `404` and a generic image |
| Your own server | [yes](../self-hosting/install.md) | no | no |

Take one of the others when you need a bitmap from a URL: favicons.page serves only SVG. For a few icons, the [Studio](https://favicons.page/) downloads PNG and WebP too. The blog has [a test of nine favicon APIs on 60 sites](https://favicons.page/blog/favicon-api-comparison).

## An icon for your own site

See [Create a favicon or app icon](create-icon.md).
