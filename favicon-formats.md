---
title: Favicon formats and browser support, from ICO to AVIF
description: Which favicon formats Chrome, Firefox, Safari and Google Search accept, what the type attribute does, and how to read an ICO file byte by byte.
date: 2026-12-27
banner: A scrap-metal toaster with four tiles popping out, from coarse blocks to a smooth one
---

# Favicon formats and browser support, from ICO to AVIF

The safest favicon formats are ICO and PNG: every current browser takes them, and so does Google Search. Add an SVG for sharp icons at any size. WebP, AVIF and JPEG XL also decode in current Chrome and Firefox, but Safari does not document them for tab icons. At tab size, WebP and JPEG XL save about 200 bytes over PNG, and AVIF can be larger.

For most sites, two lines are enough:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
```

The [favicon guide](./favicon-guide.md) covers the other files, such as the iOS icon.

## Favicon format support by browser

MDN's compatibility data has [one entry for `rel="icon"`](https://github.com/mdn/browser-compat-data/blob/main/html/elements/link.json) and does not split it by format. The table combines four sources: caniuse for PNG, SVG and WebP, WebKit's release notes for SVG in Safari, MDN for AVIF and JPEG XL, and the source code of Chrome 159 and Firefox 162.

| Format | Chrome | Firefox | Safari | Google Search |
| --- | --- | --- | --- | --- |
| ICO | yes | yes | yes | yes |
| PNG | [4](https://caniuse.com/link-icon-png) | 2 | 3.1 | yes |
| SVG | [80](https://caniuse.com/link-icon-svg) | 41 | [26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) | not listed |
| JPEG, GIF | yes, GIF is still | yes, GIF is still | not documented | yes |
| WebP | [32](https://caniuse.com/webp) | 65 | not documented | not listed |
| AVIF | [85](https://github.com/mdn/browser-compat-data/blob/main/mediatypes/image/avif.json) | 93 | not documented | not listed |
| JPEG XL | [155](https://github.com/mdn/browser-compat-data/blob/main/mediatypes/image/jxl.json) | 158 | not documented | not listed |

For WebP, AVIF and JPEG XL, the numbers say when the browser could show the format on a page. In the Chrome and Firefox versions we read, tab icons go through the same decoders. We read the code and did not test the icons in a browser, and older releases may differ.

Four details matter:

- **Safari.** Its engine, WebKit, only [collects and sorts the icon links](https://bugs.webkit.org/show_bug.cgi?id=315573); Safari itself picks one. A WebKit developer called favicons ["a Safari feature"](https://bugs.webkit.org/show_bug.cgi?id=136059) in 2018, and Safari's code is closed. Safari shows WebP, AVIF and JPEG XL on pages, which does not prove it shows them in a tab.
- **Edge.** It shares Chrome's engine, but MDN lists [no JPEG XL support in Edge](https://github.com/mdn/browser-compat-data/blob/main/mediatypes/image/jxl.json), and AVIF only from version 121.
- **Google Search.** Its [list of favicon formats](https://developers.google.com/search/docs/appearance/favicon-in-search) is BMP, GIF, ICO, PNG, JPEG, PPM and TIFF. SVG is missing, so keep an ICO or PNG next to it. More in [favicons in Google Search](./favicon-google-search.md).
- **Icon fetchers.** Tools that read your icon can lag behind browsers. Our own service, favicons.page, [does not accept AVIF or JPEG XL](https://favicons.page/docs/security/images).

## Which favicon format to choose

| Format | Good for | Weak point |
| --- | --- | --- |
| ICO | `/favicon.ico`, several sizes in one file | heavy when it holds BMP images and is sent without gzip |
| PNG | any fixed size, transparency | one size per file |
| SVG | every size from one file, [dark theme](./svg-favicon-dark-mode.md) | Safari only since version 26 |
| WebP, JPEG XL | smaller than PNG | Safari undocumented, not in Google's list |
| AVIF | photos on pages | can be larger than PNG at icon size |
| JPEG | nothing here | no transparency, blurs hard edges |
| GIF | nothing here | 256 colors, still in Chrome and Firefox |

### WebP and AVIF save very little on a favicon

We drew one flat icon, a letter on a rounded square, and saved it at 32 px in each format.

![Bar chart of file sizes for one flat 32 px icon. WebP 154 bytes, JPEG XL 154, SVG 172, PNG 347, ICO with a PNG inside 369, AVIF 684, ICO with a BMP inside 4,286, or 213 after gzip.](images/favicon-formats-file-size.svg)

AVIF was the largest compressed file. For a second icon, a circle with a gradient, PNG took 800 bytes, WebP 612 and lossless AVIF 2,132. Lossy AVIF at quality 80 took 953, still more than PNG. At 180 px the lossy AVIF did beat PNG: 2,883 bytes against 4,556.

These are two drawings, encoded on 27 December 2026 with cwebp 1.6.0, avifenc 1.4.2 (`-s 0`) and cjxl 0.13.0. Your icon will give other numbers.

The large saving is in ICO files that hold BMP images. Gzip cut ours from 4,286 to 213 bytes, and a PNG inside the ICO made it 369. nginx does not compress ICO files by default; [favicon performance](./favicon-performance.md) shows how to turn it on.

### Animated GIF favicons no longer work

Firefox used to play them. Since version 147 it shows [a still image, on purpose](https://bugzilla.mozilla.org/show_bug.cgi?id=2013731): raster icons are now [decoded in the page's process](https://bugzilla.mozilla.org/show_bug.cgi?id=1586083) and passed on as plain pixels.

Chrome keeps [only the first frame of each size](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/exported/web_image.cc). All frames of a GIF have the same size, so one remains. The same code handles animated WebP and PNG.

## Favicon MIME types and the type attribute

| Format | `Content-Type` |
| --- | --- |
| ICO | `image/x-icon` or `image/vnd.microsoft.icon` |
| PNG | `image/png` |
| SVG | `image/svg+xml` |
| WebP | `image/webp` |
| AVIF | `image/avif` |
| JPEG XL | `image/jxl` |

ICO has two names. IANA registered [`image/vnd.microsoft.icon`](https://www.iana.org/assignments/media-types/image/vnd.microsoft.icon) in 2003. The [WHATWG sniffing standard](https://mimesniff.spec.whatwg.org/) and [nginx](https://github.com/nginx/nginx/blob/master/conf/mime.types) use `image/x-icon`. Both work.

**The header decides only for SVG.** Chrome and Firefox recognize raster formats by their first bytes. On 27 December 2026, `developer.mozilla.org/favicon.ico` was a PNG labelled `image/x-icon`. An SVG has no such signature, so [Chrome](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/modules/image_downloader/image_downloader_impl.cc) and [Firefox](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs) check for `image/svg+xml`. Served as `text/plain`, it fails. Check yours:

```bash
curl -sI https://example.com/icon.svg | grep -i content-type
```

**The `type` attribute is only a hint.** HTML says it helps browsers [avoid files they do not support](https://html.spec.whatwg.org/multipage/semantics.html#attr-link-type). In practice:

- Chrome ignores it for icons. The [message that carries icons to the browser](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/public/mojom/favicon/favicon_url.mojom) holds the address and sizes, with no field for the MIME type.
- Firefox uses it to spot SVG and ICO files, which it [ranks specially](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs). Without `type`, it looks at the file extension. Set it when your SVG address does not end in `.svg`.

> [!WARNING]
> `type="image/avif"` plus a PNG is not a safe fallback. If an icon cannot be decoded, [Chrome tries the next one](https://github.com/chromium/chromium/blob/159.0.8154.113/components/favicon/core/favicon_handler.cc). Firefox picks one tab icon and [stops there](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_162_0_2_RELEASE/browser/modules/FaviconLoader.sys.mjs).

[How browsers choose favicons](./how-browsers-choose-favicons.md) explains the full order.

## What is inside an ICO file

An ICO file is a small container: a header, a directory, then the images. [Raymond Chen of Microsoft](https://devblogs.microsoft.com/oldnewthing/20101018-00/?p=12513) documents the fields.

![Layout of an ICO file: a 6-byte header, a directory of four 16-byte entries, three BMP images and one PNG. Below, the fourth directory entry byte by byte, where width 0 means 256 and the offset is 15,102.](images/favicon-formats-ico-layout.svg)

**The header** has three 16-bit numbers: 0, then 1 for an icon, then the number of images. So every ICO starts with `00 00 01 00`.

**Each directory entry** has 16 bytes:

| Offset | Bytes | Field |
| --- | --- | --- |
| 0 | 1 | width, 0 means 256 |
| 1 | 1 | height, 0 means 256 |
| 2 | 1 | number of colors, 0 for 8 bits and more |
| 3 | 1 | reserved, 0 |
| 4 | 2 | color planes |
| 6 | 2 | bits per pixel |
| 8 | 4 | size of the image in bytes |
| 12 | 4 | where the image starts in the file |

**The image** is a BMP or a PNG:

- A BMP comes without its usual 14-byte file header. Its own header states double the height, because a one-bit transparency mask follows the pixels.
- A PNG is stored whole, signature included. Windows has read these [since Vista](https://devblogs.microsoft.com/oldnewthing/20101022-00/?p=12473), and expects them to be 32-bit.

A 32-bit BMP is not compressed, so you can compute its size. At 32 px it takes 40 bytes of header, 4,096 of pixels and 128 of mask: 4,264. An ICO with such images at 16, 32 and 48 px comes to 15,086 bytes. We found exactly that size on python.org, w3.org and curl.se, and in the starter templates of Next.js and Angular.

## List the images in an ICO file with Python

This script needs only the standard library. It prints what the directory claims and what the image itself says.

```python
import struct
import sys

data = open(sys.argv[1], "rb").read()
reserved, kind, count = struct.unpack_from("<HHH", data)
if reserved != 0 or kind != 1:
    sys.exit("not an ICO file")

print(f"{len(data)} bytes, {count} images")
for i in range(count):
    entry = struct.unpack_from("<BBBBHHII", data, 6 + 16 * i)
    width, height, _, _, _, depth, size, offset = entry
    image = data[offset:offset + size]
    if image.startswith(b"\x89PNG\r\n\x1a\n"):
        form, real = "PNG", struct.unpack_from(">II", image, 16)
    else:
        w, h = struct.unpack_from("<ii", image, 4)
        form, real = "BMP", (w, h // 2)
    print(f"#{i} {width or 256}x{height or 256} {depth} bit {form}",
          f"{size} bytes at {offset}, really {real[0]}x{real[1]}")
```

Here it reads [the icon of IDLE](https://github.com/python/cpython/blob/main/Lib/idlelib/Icons/idle.ico), the editor that ships with Python:

```bash
$ python3 icols.py idle.ico
57746 bytes, 4 images
#0 16x16 32 bit BMP 1128 bytes at 70, really 16x16
#1 32x32 32 bit BMP 4264 bytes at 1198, really 32x32
#2 48x48 32 bit BMP 9640 bytes at 5462, really 48x48
#3 256x256 32 bit PNG 42644 bytes at 15102, really 256x256
```

As a BMP, the 256 px image would take 270,376 bytes. If the script says "not an ICO file", look at the first bytes: some `favicon.ico` files are renamed PNGs.

The script trusts its input. For files from strangers, first check the image count and every offset and size against the length of the file.

### Keep an ICO to a few sizes

Chrome sorts the images from large to small and [reads at most eight](https://github.com/chromium/chromium/blob/159.0.8154.113/third_party/blink/renderer/core/exported/web_image.cc). Color-depth duplicates count too. In an icon with 12 images, the small ones a tab needs may never be read.

Safari has another habit. A [WebKit bug report from May 2026](https://bugs.webkit.org/show_bug.cgi?id=315573) says it prefers the ICO over PNG and SVG, and always takes the largest image inside. The SVG link in that test had the wrong type, so the SVG part is not settled. The report is still open. For a website, 16, 32 and 48 px are enough, and a 256 px image is dead weight. See [favicon sizes](./favicon-sizes.md) for what is shown where.
