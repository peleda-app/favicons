---
title: How to build a favicon fetcher in TypeScript
description: Write a favicon fetcher for Bun or Node.js in about 190 lines, with limits, a real HTML parser, type detection, size choice, a cache and placeholders.
date: 2026-12-27
banner: A robot dog made of scrap runs home with an orange tile in its mouth
---

# How to build a favicon fetcher in TypeScript

A favicon fetcher downloads a site's HTML, collects the icons it links, adds `/favicon.ico` as a fallback, and keeps the file that best fits the size you need. The full program below does this in about 190 lines of TypeScript with one dependency. It runs on Bun and on Node.js 22.18 or later.

![Flow of the fetcher: host name, then the head of the page, then link tags, then the manifest if no linked icon is big enough, then default paths. Candidates are sorted by size, downloaded and checked by their bytes. The result goes to the cache; without an icon, a placeholder is drawn.](images/build-favicon-fetcher-flow.svg)

## Set up the project

Node.js [runs TypeScript files directly](https://nodejs.org/api/typescript.html) since 22.18, and [so does Bun](https://bun.com/docs/runtime). The one dependency is [parse5](https://www.npmjs.com/package/parse5), an HTML parser.

```bash
mkdir favicon-fetcher && cd favicon-fetcher
echo '{ "type": "module" }' > package.json
npm install parse5   # or: bun add parse5
```

Put the next nine blocks, in order, into one file called `favicon.ts`.

```ts
import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";

type Candidate = { url: URL; size: number };
type Icon = { type: string; size: number; bytes: Buffer; url: URL };
type Result = { status: "ok" | "missing" | "failed"; icon?: Icon };
```

## Turn the input into a host name

People paste `GitHub.com`, `https://github.com/login` and `bücher.example`. The URL parser lowercases the name, converts it to ASCII and drops the path, so all spellings of one site share a cache entry.

```ts
export function hostOf(input: string): string {
  const url = new URL(input.includes("://") ? input : `https://${input}`);
  const host = url.hostname.replace(/\.$/, "");
  const isName = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/\.\d+$/.test(host);
  if (!isName) throw new Error(`not a domain name: ${input}`);
  return host;
}
```

The parser also [rewrites odd IPv4 forms](https://url.spec.whatwg.org/#concept-ipv4-parser): `2130706433` and `0x7f.1` both become `127.0.0.1`. The last check rejects them together with ordinary IP addresses.

## Fetch with limits

Every address comes from a stranger, so every request needs limits on time, size and redirects.

```ts
async function get(url: URL, max: number, signal: AbortSignal, stop?: RegExp) {
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== "data:") {
      if (url.protocol !== "https:" || url.port) return null;
      hostOf(url.href);
    }
    const headers = { "user-agent": "favicon-fetcher/1.0" };
    const res = await fetch(url, { redirect: "manual", signal, headers });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      return null;
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    let tail = "";
    for await (const chunk of res.body) {
      chunks.push(chunk);
      length += chunk.length;
      tail = tail.slice(-8) + Buffer.from(chunk).toString("latin1");
      if (stop?.test(tail)) break;
      if (length > max) {
        if (stop) break;
        return null;
      }
    }
    return { url, bytes: Buffer.concat(chunks) };
  }
  return null;
}
```

- **Size** is counted while reading, because `Content-Length` can be missing or false. `fetch` has already decompressed the data, so a gzip bomb hits the same limit. We tried one with 200 MB of zeros.
- **Redirects** are followed by hand, so each new address passes the same checks: HTTPS, the standard port and a real domain name.
- **`stop`** ends the HTML download at `</head>`. When we ran this, the head of github.com ended at 27 KB of a 532 KB page. Eight characters of the previous chunk are kept, in case the tag is split between two.
- **The final address** is returned too. Relative links must be resolved against it.
- **Errors** differ: a 404 returns `null`, a server error throws. The cache needs this later.

Use your own name and a contact address in the `user-agent`.

## Read the link tags with a real parser

A simple regular expression finds icons inside comments, misses unquoted attributes and leaves `&amp;` in addresses. An HTML parser handles all three.

```ts
function largest(sizes = ""): number {
  return Math.max(...sizes.split(/\s+/).map((size) => parseInt(size) || 0));
}

function sizeOf(url: URL, want: number, type = "", sizes = "") {
  return type.includes("svg") || url.pathname.endsWith(".svg") ? want : largest(sizes);
}

function readPage(html: string, pageUrl: URL, want: number) {
  let base = "";
  const links: Record<string, string>[] = [];
  const queue: Tree.ParentNode[] = [parse(html)];
  for (const parent of queue) {
    for (const node of parent.childNodes) {
      if (!("attrs" in node)) continue;
      queue.push(node);
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
      if (node.tagName === "base") base ||= attrs.href ?? "";
      if (node.tagName === "link" && attrs.href && attrs.rel) links.push(attrs);
    }
  }
  const baseUrl = URL.parse(base, pageUrl) ?? pageUrl;
  const icons: Candidate[] = [];
  let manifest: URL | null = null;
  for (const { rel, href, type, sizes, media } of links) {
    const words = rel.toLowerCase().split(/\s+/);
    const url = URL.parse(href, baseUrl);
    if (!url || media?.includes("dark")) continue;
    if (words.includes("manifest")) manifest ??= url;
    if (words.includes("icon")) icons.push({ url, size: sizeOf(url, want, type, sizes) });
    const touch = words.some((word) => word.startsWith("apple-touch-icon"));
    if (touch) icons.push({ url, size: largest(sizes) || 180 });
  }
  return { icons: icons.reverse(), manifest };
}
```

- `rel` is a list of words. `shortcut icon` contains `icon`; `mask-icon` does not, which is right, because it is [a one-colour shape](./obsolete-favicon-tags.md).
- A `<base href>` changes where relative links point. Only [the first one counts](https://html.spec.whatwg.org/multipage/semantics.html#the-base-element).
- An SVG scales, so it counts as exactly the wanted size. A touch icon without `sizes` is assumed to be 180 px.
- Icons for the dark theme only are skipped.
- The list is reversed because, between equal icons, [the last one declared wins](https://html.spec.whatwg.org/multipage/links.html#rel-icon).
- The tree is walked with a queue. A recursive function ran out of stack when we gave it 100,000 nested `<div>` tags.

## Read the web app manifest only when needed

The [manifest](./web-app-manifest-icons.md) usually holds the large icons. Its addresses are relative to the manifest file, not to the page. Icons whose only purpose is `monochrome` are shapes without colour, so skip them.

```ts
function readManifest(json: string, manifestUrl: URL, want: number): Candidate[] {
  const { icons } = JSON.parse(json);
  return icons.flatMap(({ src, type, sizes, purpose }: Record<string, string>) => {
    const url = URL.parse(src, manifestUrl);
    if (!url || purpose === "monochrome") return [];
    return [{ url, size: sizeOf(url, want, type, sizes) }];
  });
}
```

## Detect the image type from the bytes

Do not trust the file name or `Content-Type`. In our run, `nytimes.com/favicon.ico` was a PNG and Microsoft's `apple-touch-icon.png` was a JPEG, 57 px wide. A site can also answer a missing icon with an HTML page and status 200.

The first bytes tell the truth. The [MIME Sniffing standard](https://mimesniff.spec.whatwg.org/#matching-an-image-type-pattern) lists them for the bitmap formats. SVG is text, so it needs a separate check.

```ts
function jpegWidth(b: Buffer): number {
  for (let i = 2; i + 9 <= b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    const isFrame = b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf;
    if (isFrame && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return b.readUInt16BE(i + 7);
  }
  return 0;
}

function webpWidth(b: Buffer): number {
  const kind = b.toString("latin1", 12, 16);
  if (kind === "VP8X") return b.readUIntLE(24, 3) + 1;
  if (kind === "VP8L") return (b.readUInt16LE(21) & 0x3fff) + 1;
  return b.readUInt16LE(26) & 0x3fff;
}

function sniff(b: Buffer, want: number): { type: string; size: number } | null {
  if (b.length < 30) return null;
  const hex = b.toString("hex", 0, 12);
  if (hex.startsWith("89504e470d0a1a0a")) {
    return { type: "image/png", size: b.readUInt32BE(16) };
  }
  if (hex.startsWith("47494638")) return { type: "image/gif", size: b.readUInt16LE(6) };
  if (hex.startsWith("ffd8ff")) return { type: "image/jpeg", size: jpegWidth(b) };
  if (/^52494646.{8}57454250/.test(hex)) {
    return { type: "image/webp", size: webpWidth(b) };
  }
  if (hex.startsWith("00000100")) {
    let size = 0;
    const end = Math.min(6 + 16 * b.readUInt16LE(4), b.length);
    for (let i = 6; i < end; i += 16) size = Math.max(size, b[i] || 256);
    return size ? { type: "image/x-icon", size } : null;
  }
  const text = b.toString("utf8", 0, 4096).toLowerCase();
  const isSvg = text.includes("<svg") && !/<html|<!doctype html/.test(text);
  return isSvg ? { type: "image/svg+xml", size: want } : null;
}
```

Every bitmap format stores its real width, so the code never relies on the declared one. JPEG keeps it in a [frame header](https://www.w3.org/Graphics/JPEG/itu-t81.pdf) behind other segments, and [WebP](https://www.rfc-editor.org/rfc/rfc9649) has three variants. An ICO holds several images, and [a width byte of 0 means 256](./favicon-formats.md). AVIF and BMP are not recognised here.

## Choose the icon by size

Pick the smallest icon that is at least as large as you need. If there is none, take the largest. Shrinking looks better than enlarging, and a 512 px file is wasted on a 32 px slot.

![Example for a wanted size of 64 px. Order of download: 64, 180, 192, 512, then 32, 16 and unknown size.](images/build-favicon-fetcher-order.svg)

```ts
const fit = (size: number, want: number) => (size >= want ? 1e6 - size : size);

async function lookup(host: string, want: number): Promise<Result> {
  const signal = AbortSignal.timeout(10_000);
  let failed = false;
  const attempt = (url: URL, max: number, stop?: RegExp) =>
    get(url, max, signal, stop).catch(() => void (failed = true));

  const home = new URL(`https://${host}/`);
  const page = await attempt(home, 512 * 1024, /<\/head|<body/i);
  const pageUrl = page?.url ?? home;
  const { icons, manifest } = readPage(page?.bytes.toString() ?? "", pageUrl, want);

  if (manifest && !icons.some((icon) => icon.size >= want)) {
    const file = await attempt(manifest, 64 * 1024);
    try {
      if (file) icons.push(...readManifest(file.bytes.toString(), file.url, want));
    } catch {}
  }
  icons.push({ url: new URL("/apple-touch-icon.png", pageUrl), size: 180 });
  icons.push({ url: new URL("/favicon.ico", pageUrl), size: 0 });
  icons.sort((a, b) => fit(b.size, want) - fit(a.size, want));

  let icon: Icon | undefined;
  const tried = new Set<string>();
  for (const candidate of icons) {
    if (tried.has(candidate.url.href)) continue;
    if (tried.size === 8) break;
    tried.add(candidate.url.href);
    const file = await attempt(candidate.url, 1024 * 1024);
    const found = file && sniff(file.bytes, want);
    if (!found) continue;
    if (!icon || fit(found.size, want) > fit(icon.size, want)) {
      icon = { ...found, bytes: file.bytes, url: file.url };
    }
    if (icon.size >= want) break;
  }
  if (icon) return { status: "ok", icon };
  return { status: failed ? "failed" : "missing" };
}
```

Declared sizes only set the order. The real size decides whether to stop, because tags and guesses can be wrong. Microsoft's touch icon was assumed to be 180 px and turned out to be 57 px, so the program went on to `favicon.ico`. No address is downloaded twice, and eight downloads are the limit. One 10-second deadline covers the whole lookup, so a slow site cannot use it up again for each file.

The default paths are tried even when the home page fails. During our test nytimes.com answered the program with 403 for its home page and 200 for `/favicon.ico`. A few sites answer only at `www.`; this program does not try that name for you.

## Cache icons, misses and failures

Without a negative cache, every view of a list asks a dead site again and waits for the timeout. Keep the three results for different times: an icon for a week, "no icon" for a day, a failure for ten minutes.

```ts
const MINUTE = 60_000;
const TTL = { ok: 7 * 24 * 60 * MINUTE, missing: 24 * 60 * MINUTE, failed: 10 * MINUTE };
const cache = new Map<string, { expires: number; result: Promise<Result> }>();

export async function favicon(input: string, want = 64): Promise<Result> {
  const host = hostOf(input);
  const key = `${host} ${want}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.result;
  const result = lookup(host, want).catch((): Result => ({ status: "failed" }));
  const entry = { expires: Infinity, result };
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  entry.expires = Date.now() + TTL[(await result).status];
  return result;
}
```

The map stores the promise, so ten simultaneous requests for one site cause one lookup. It holds 1,000 entries of up to 1 MB. For more, or to survive a restart, store the files on disk. A stored icon is also worth keeping when a later refresh fails; this program forgets it.

## Draw a placeholder when there is no icon

A letter on a colour derived from the name looks better than a broken image, and it is always the same for the same site.

```ts
export function placeholder(host: string): string {
  const letter = host.match(/[a-z0-9]/)?.[0].toUpperCase() ?? "?";
  const hue = [...host].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="12" fill="hsl(${hue} 55% 40%)"/>
<text x="32" y="44" text-anchor="middle" font-family="sans-serif" font-size="34"
 fill="#fff">${letter}</text></svg>`;
}
```

Only a letter or digit from the name reaches the SVG, so the input cannot add markup. Call it with the result of `hostOf` when `icon` is missing. Names with other alphabets start with `xn--` after conversion, so they all get an X.

## Run the favicon fetcher on real sites

Save this as `cli.ts`:

```ts
import { favicon } from "./favicon.ts";

for (const site of process.argv.slice(2)) {
  const start = Date.now();
  const { status, icon } = await favicon(site);
  console.log(site, `${status}, ${Date.now() - start} ms`);
  if (icon) console.log(`  ${icon.type}, ${icon.size} px, ${icon.bytes.length} bytes`);
  if (icon) console.log(`  ${icon.url}`);
}
```

This is the output of Node.js 24.8 on 27 December 2026, from one connection in Europe. Bun 1.5 and Node.js 22.24 work too.

```bash
node cli.ts github.com wikipedia.org nytimes.com microsoft.com postgresql.org \
  example.com no-such-name.example
```

```text
github.com ok, 227 ms
  image/svg+xml, 64 px, 959 bytes
  https://github.githubassets.com/favicons/favicon.svg
wikipedia.org ok, 396 ms
  image/png, 160 px, 1313 bytes
  https://www.wikipedia.org/static/apple-touch/wikipedia.png
nytimes.com ok, 637 ms
  image/png, 48 px, 1648 bytes
  https://www.nytimes.com/favicon.ico
microsoft.com ok, 857 ms
  image/x-icon, 128 px, 17174 bytes
  https://www.microsoft.com/favicon.ico?v2
postgresql.org ok, 449 ms
  image/x-icon, 48 px, 4846 bytes
  https://www.postgresql.org/favicon.ico
example.com missing, 104 ms
no-such-name.example failed, 6 ms
```

The first icon is an SVG, so its size is the wanted 64 px. `missing` means the site answered but gave no icon. `failed` means it could not be reached or answered with a server error.

## Before you let other people use it

> [!WARNING]
> This program is fine for a list of sites you wrote yourself. Do not put it behind a public endpoint as it is: a domain name can point to an address inside your network.

- **Private addresses.** `hostOf` rejects IP addresses, but not a name that resolves to `10.0.0.5`. Resolve the name yourself, check every address, and connect to exactly the address you checked. [SSRF in favicon fetchers](./favicon-ssrf.md) explains how.
- **SVG files.** The program returns the site's own file, and an SVG can contain scripts. Show it through `<img>` or clean it first, and never paste it into your page. If you serve it from your own domain, somebody can also open its address directly, and then the scripts run. [SVG favicon security](./svg-favicon-security.md) has the headers that stop this.
- **Load.** Limit how many lookups run at once and how many one client may start. Accept only a few values of `want`, because each has its own cache entry.

## What our service does beyond this

favicons.page is our own open source service, written in Rust. It [looks for icons](https://favicons.page/docs/guide/sources) in a similar way, with these differences:

| | This program | favicons.page |
|---|---|---|
| Before the site | nothing | the logo in the domain's BIMI record (made for mail clients) |
| No manifest link, no large icon | default paths only | also guesses three manifest paths |
| Site answers only at `www.` | fails | tries that name too |
| Choice | fits the wanted size | SVG first, then large bitmaps |
| Output | the site's file | always a new SVG |
| Parsing | in your process | in [a sandboxed process](https://favicons.page/docs/security/sandbox) |
| Hosts | names only | also [DNS filter and private address checks](https://favicons.page/docs/security/model) |

It has limits too. It never returns the original file or a PNG. A bitmap is traced into at most 12 colours, so smooth gradients turn into bands. The first request for an unknown site [may get a placeholder](https://favicons.page/docs/api/fallbacks) while the icon is being fetched.

If you need the exact file or a fixed pixel size, your own fetcher is the better choice. To run something ready-made instead, compare the [self-hosted favicon services](./self-hosted-favicon-services.md).
