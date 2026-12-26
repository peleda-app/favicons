---
title: "SVG favicon security: can an icon run code?"
description: What an SVG favicon can and cannot do in the browser, when the same file becomes an XSS hole or a server risk, and the headers and checks that stop it.
date: 2026-12-27
banner: A boxing glove on a spring bursts out of a framed picture of a leaf
---

# SVG favicon security: can an icon run code?

An SVG favicon can contain JavaScript, but browsers do not run it when they draw the file as an icon. The same file becomes dangerous when someone opens it at its own address, when you paste it into HTML, or when a server converts it. For an icon you drew yourself, a quick check is enough. Icons from strangers need safe headers, rebuilding or both.

## What an SVG favicon can contain

SVG is XML that browsers treat as a document, close to an HTML page. What works depends on how the file is loaded:

| In the file | Drawn as an icon or `<img>` | Opened at its address | Pasted into HTML |
|---|---|---|---|
| `<script>` | off | runs | runs, except through `innerHTML` |
| `onload`, `onclick` | off | runs | runs |
| HTML in `<foreignObject>` | drawn without scripts | works, forms included | works, forms included |
| External images and styles | not loaded | loaded | loaded |
| `<style>` | styles the icon | styles the file | styles your whole page |
| `<!ENTITY>` | expanded | expanded | not expanded |

The first column follows [SVG 2's secure modes](https://www.w3.org/TR/SVG2/conform.html#secure-static-mode) and [MDN's list of limits for SVG images](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image). `innerHTML` [skips `<script>` but not event handlers](https://developer.mozilla.org/en-US/docs/Web/API/Element/innerHTML), so it protects nothing.

![One icon.svg loaded three ways. As a tab icon or img it is only drawn. Opened at its own address it runs scripts on the site that hosts it. Pasted into HTML it is part of your page.](images/svg-favicon-security-three-ways.svg)

## Why scripts do not run in a favicon

SVG 2 defines "secure" modes for SVG used as a picture: no scripts, no external files, no interaction. Browsers build this in:

- Chromium draws the image in an isolated document with [scripts switched off](https://github.com/chromium/chromium/blob/6fd67057f6adc56161e2bcab2b74966370db6e2d/third_party/blink/renderer/core/svg/graphics/isolated_svg_document_host.cc#L121) and [every request except `data:` addresses blocked](https://github.com/chromium/chromium/blob/6fd67057f6adc56161e2bcab2b74966370db6e2d/third_party/blink/renderer/core/svg/graphics/isolated_svg_document_host.cc#L68). Downloaded icons [go through the same image class](https://github.com/chromium/chromium/blob/6fd67057f6adc56161e2bcab2b74966370db6e2d/third_party/blink/renderer/core/exported/web_image.cc#L100).
- Firefox gives SVG images [no script environment at all](https://github.com/mozilla-firefox/firefox/blob/99264c48ab0630977891fc2733fb5751f5344637/image/VectorImage.cpp#L1476) and [refuses to load remote files for them](https://github.com/mozilla-firefox/firefox/blob/76999b4411327f534f20584b0607c617e22f11cc/dom/base/nsDataDocumentContentPolicy.cpp#L102).
- WebKit, Safari's engine, also [turns scripts off for SVG images](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/svg/graphics/SVGImage.cpp#L599) and [allows only `data:` addresses](https://github.com/WebKit/WebKit/blob/WebKit-7626.1.17/Source/WebCore/loader/cache/CachedResourceLoader.cpp#L645). The Safari app picks and draws tab icons with its own closed code, so we could not confirm that they take this path.

> [!WARNING]
> The protection belongs to the way the file is loaded, not to the file. `<iframe>`, `<object>` and `<embed>` load an SVG as a document, with scripts.

## How to check an SVG favicon before you use it

For a file from a designer or an icon site, search for anything active:

```bash
grep -Eio '<script|<foreignObject|<!ENTITY|<image|@import|javascript:'\
'|(^|[[:space:]])on[a-z]+[[:space:]]*=|href=.[^#]|url\(.?(http|//)' icon.svg
```

No output is the normal result for a simple icon. If something appears, open the file in a text editor, not in a browser. This finds leftovers in files you mostly trust. It is no filter for uploads, because an attacker can write the same things in ways `grep` does not see.

## When an SVG icon becomes an XSS hole

### Someone opens the file on your domain

If users can upload an icon, an attacker uploads an SVG with a script and sends a victim the link to it. The script runs on your origin, so it can call your API as the logged-in visitor. Your `<img>` tags being safe does not help.

This keeps happening to icons and avatars:

- [Open VSX before 0.34.1](https://gitlab.eclipse.org/security/cve-assignment/-/work_items/91) (CVE-2026-4983) served extension icons as uploaded. On servers with local storage, a script in one could steal sessions and publish extensions.
- [Open WebUI before 0.9.6](https://github.com/open-webui/open-webui/security/advisories/GHSA-v2qm-5wxj-qhj7) (CVE-2026-54013) had fixed the hole for user pictures and forgotten model pictures.
- [authentik before 2024.10.4](https://docs.goauthentik.io/security/audits-and-certs/2024-11-cobalt) (CVE-2024-11623) had it in application icons, though only administrators could upload them.

### A favicon proxy passes the file on

A favicon proxy needs no upload form. It fetches whatever another site calls its icon and returns it from your domain.

[OpenPanel before 2.3.0](https://github.com/Openpanel-dev/openpanel/security/advisories/GHSA-r7hx-q6f4-vj6h) (CVE-2026-85613) converted every icon to PNG except SVG, which it returned unchanged. Anyone could make the API's own address deliver a script. Plausible has a similar proxy and [sends SVG icons with a script-blocking policy, as a download](https://github.com/plausible/analytics/blob/04ed48c1f6c1aa3b7ee22a0f7730c8d7bb29b3fa/lib/plausible_web/plugs/favicon.ex).

![A script in another site's icon.svg passes through a favicon proxy on your domain and runs when a visitor opens the proxy address. Rebuilding the file, sending headers or using a separate domain each breaks the chain.](images/svg-favicon-security-proxy.svg)

The proxy also makes requests that a stranger controls. That is a separate problem, covered in [SSRF in favicon fetchers](./favicon-ssrf.md).

### You paste it into a page

Inline SVG is part of your HTML. React's `dangerouslySetInnerHTML`, Vue's `v-html` and a template that prints the file all count. Show untrusted icons with `<img src>` unless you must recolour their parts. A [strict CSP on the page](https://web.dev/articles/strict-csp) blocks inline handlers and `javascript:` links if one slips through.

## What an SVG can do to a server

Converting SVG to PNG removes the script, but now your converter reads a hostile file:

- **Read local files.** [librsvg before 2.56.3](https://www.canva.dev/blog/engineering/when-url-parsers-disagree-cve-2023-38633/) (CVE-2023-38633) could be tricked into drawing the contents of a server file into the picture. Canva found the hole; it uses librsvg to turn users' SVGs into thumbnails.
- **Corrupt memory.** A [use-after-free in librsvg](https://rustsec.org/advisories/RUSTSEC-2026-0305.html) (CVE-2026-96889), reported in September 2026, needs only nested includes and a duplicate entity name. Use 2.63.2 or later, or [a patched older branch](https://gnome.pages.gitlab.gnome.org/librsvg/devel-docs/security.html).
- **Send requests from inside your network.** [CairoSVG before 2.7.0](https://github.com/Kozea/CairoSVG/security/advisories/GHSA-rwmf-w63j-p7gv) (CVE-2023-27586) loaded external addresses named in the file.
- **Burn CPU.** In [CairoSVG before 2.9.0](https://github.com/Kozea/CairoSVG/security/advisories/GHSA-f38f-5xpm-9r7c) (CVE-2026-31899), each level of nested `<use>` elements can multiply the work by ten. Our 1.6 KB test file kept version 2.8.2 busy for 85 seconds; 2.9.0 refused it. Version 2.9.1 fixed [another slow case, long paths](https://github.com/Kozea/CairoSVG/security/advisories/GHSA-c3jg-qh8m-j3h2).

"Billion laughs" is the older version of that last trick. A few XML entities refer to each other, and a tiny file expands to gigabytes. We made an SVG of under 500 bytes that would expand to 100 MB and tried it on 27 December 2026. xmllint (libxml2 2.9.13), rsvg-convert 2.63.4, resvg 0.51.0 and Python with Expat 2.9.0 all refused it.

rsvg-convert and resvg also stopped a 2 KB file with eleven levels of `<use>`. librsvg still warns that it has [no overall limit on memory or CPU time](https://gnome.pages.gitlab.gnome.org/librsvg/devel-docs/security.html), so set your own.

## How to serve untrusted SVG icons safely

| Your case | Do this |
|---|---|
| Your own icon file | Check it once, as above |
| Users upload icons | Convert to PNG or rebuild the SVG, and send the headers |
| You proxy other sites' icons | The same, plus a separate domain if you can |
| You must inline them | Strict allowlist, no exceptions |

### Send headers that switch scripts off

This is the cheapest fix, and it covers files you already store. For nginx:

```nginx
location /uploads/icons/ {
  types { image/svg+xml svg; image/png png; }
  default_type application/octet-stream;

  add_header Content-Security-Policy
    "default-src 'none'; style-src 'unsafe-inline'; sandbox" always;
  add_header X-Content-Type-Options nosniff always;
  add_header Content-Disposition attachment always;
}
```

- `default-src 'none'` blocks scripts and all loading.
- [`sandbox`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox) blocks scripts too, and separates the file from your origin's cookies and storage.
- `attachment` turns opening the address into a download. Pages can still load the file as an image.
- `style-src 'unsafe-inline'` matters if you leave `attachment` out. Without it, [Firefox and Chrome ignore `style` attributes](https://bugzilla.mozilla.org/show_bug.cgi?id=1844907) when the file is opened directly.

In nginx, `add_header` inside a `location` [cancels the ones inherited from the server block](https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header), so repeat headers such as HSTS there.

Google describes [nearly the same headers for user files](https://web.dev/articles/securely-hosting-user-data). They protect only the address that sends them. Once you inline the file, they are gone.

### Rebuild the SVG from an allowlist

Listing bad elements fails, because there is always one more. List the few shapes an icon needs and drop the rest. With [DOMPurify](https://github.com/cure53/DOMPurify), in the browser or on a server with jsdom:

```js
const PAINT = /^(#[0-9a-f]{3,8}|[a-z]+)$/i;

DOMPurify.addHook("uponSanitizeAttribute", (node, attr) => {
  const isPaint = ["fill", "stroke"].includes(attr.attrName);
  if (isPaint && !PAINT.test(attr.attrValue)) attr.keepAttr = false;
});

const clean = DOMPurify.sanitize(svg, {
  ALLOWED_TAGS: ["svg", "g", "path", "circle", "rect", "ellipse", "polygon"],
  ALLOWED_ATTR: [
    "xmlns", "viewBox", "width", "height", "transform", "d", "points",
    "x", "y", "cx", "cy", "r", "rx", "ry", "fill", "fill-rule",
    "fill-opacity", "stroke", "stroke-width",
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
});
```

The hook allows only hex and named colours, because `fill` can also hold a `url()`, and CSS escapes such as `u\72l()` hide it from a simple search. It applies to every later call on that DOMPurify instance. This list also drops gradients, `rgb()` colours and `<style>`, so an icon that [follows the dark theme](./svg-favicon-dark-mode.md) loses that.

The defaults are looser. We ran DOMPurify 3.5.2 on a hostile test file. It removed the script, the handlers and the `javascript:` link, but kept an `<image>` and an `@import` pointing to another site. That is documented: the project says it [does not reliably stop external requests and does not clean CSS](https://github.com/cure53/DOMPurify/wiki/Security-Goals-&-Threat-Model). Inlined, those send your visitors' IP addresses to that site.

Update sanitizers quickly and keep the headers as a second wall. [svg-sanitize for PHP before 1.0.0](https://github.com/darylldoyle/svg-sanitizer/security/advisories/GHSA-9rjx-3jch-6vjf) (CVE-2026-107380) let a `javascript:` link through, hidden with an XML entity. It worked once the cleaned file was inlined.

Our own service, favicons.page, goes further and [writes a new SVG that can only hold paths and gradients](https://favicons.page/docs/security/images). The price is fidelity: text and a site's own dark mode rule are lost, and an icon that cannot be rebuilt closely is traced from pixels.

### Convert to PNG in a locked-down process

A freshly drawn PNG carries no script, so this is the simplest answer when you do not need sharp scaling. Run the converter without network access or secrets, with limits on time, memory and pixels.

OpenPanel shows why. Two months after the SVG advisory came [a second advisory](https://github.com/Openpanel-dev/openpanel/security/advisories/GHSA-49hg-9qhc-4623): a memory bug in an image decoder let anyone run code in the API's container, through the same favicon address. Decoding had been done inside the API process, next to its secrets.

### Use a separate domain

A script on `example-usercontent.com` cannot reach cookies on `example.com`. Use a different registered domain, not a subdomain, which can receive cookies set for all of `example.com`. User files on the separate domain [can still attack each other](https://web.dev/articles/securely-hosting-user-data), so keep the headers. GitHub [moved its image proxy off github.com](https://bounty.github.com/researchers/soaj1664.html) after a researcher reported in 2014 that an SVG could run scripts there.
