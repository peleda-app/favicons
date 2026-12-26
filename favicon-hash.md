---
title: "Favicon hash: find servers and phishing sites by icon"
description: How Shodan's favicon hash works, code in Python and JavaScript with test values, search syntax for seven engines, and how to protect your own servers.
date: 2026-12-27
banner: A mechanical stamp presses a glowing fingerprint on an orange tile in a detective's office
---

# Favicon hash: find servers and phishing sites by icon

A favicon hash is a short number calculated from an icon file. Search engines for internet-connected servers, such as Shodan, store it for every icon they find, so one number lists the servers that send the same icon. Defenders use it to find forgotten admin panels, servers exposed behind a CDN, and phishing pages that copy a brand.

## How the Shodan favicon hash is calculated

Shodan [encodes the icon as base64 and runs MurmurHash3 over that text](https://blog.shodan.io/deep-dive-http-favicon/). The result is searchable as `http.favicon.hash`. MurmurHash3 is a fast hash without any security promise; Shodan says it chose it for speed and a short result.

![Three steps. The icon file, here 256 test bytes, becomes base64 text with 76 characters a line and a line break after every line. MurmurHash3 with 32 bits and seed 0 turns the text into the signed number -757223386. Without the line breaks the same bytes give -741843482.](images/favicon-hash-steps.svg)

Four details decide whether you get the same number:

- The input is the base64 text, not the icon's bytes.
- The text has a line break after every 76 characters [and one at the end](https://hdm.io/posts/20231029111316239658766956/).
- The line break is `\n`, not `\r\n`.
- The hash is the 32-bit version with seed 0, written as a signed number, so it can be negative.

The line breaks come from Python. Its [`base64.encodebytes`](https://docs.python.org/3/library/base64.html#base64.encodebytes) follows the old mail format, which wraps lines. Most other base64 functions do not wrap.

## Calculate a favicon hash in Python

Install the hash with `pip install mmh3` and save this as `favhash.py`:

```python
import base64
import sys

import mmh3


def favicon_hash(body: bytes) -> int:
    return mmh3.hash(base64.encodebytes(body))


if __name__ == "__main__":
    print(favicon_hash(sys.stdin.buffer.read()))
```

```bash
curl -sL https://www.google.com/favicon.ico | python3 favhash.py
```

On 27 December 2026 this printed `708578229`, the number in [Shodan's own example for Google](https://datapedia.shodan.io/property/http.html).

Shodan also offers [`favscan`](https://blog.shodan.io/deep-dive-http-favicon/), a small program that prints the hash for a file, hostname or address.

The icon is often not at `/favicon.ico`. Look for `<link rel="icon">` in the page, or see [how to write a favicon fetcher](./build-favicon-fetcher.md). Always hash the original file. Favicon APIs may resize or convert icons, and ours, favicons.page, [rebuilds every icon as a new SVG](https://favicons.page/docs/security/images), so its output never has the site's hash.

## Calculate it in JavaScript without packages

Save as `favhash.mjs`. It runs in Node.js and Bun:

```js
import { readFileSync } from "node:fs";

function murmur3(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const rotl = (x, r) => (x << r) | (x >>> (32 - r));
  const mix = (k) => Math.imul(rotl(Math.imul(k, 0xcc9e2d51), 15), 0x1b873593);
  const tail = bytes.length & ~3;
  let h = 0;
  for (let i = 0; i < tail; i += 4) {
    h = rotl(h ^ mix(view.getUint32(i, true)), 13);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  for (let i = bytes.length - 1; i >= tail; i--) k = (k << 8) | bytes[i];
  h ^= mix(k) ^ bytes.length;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

function faviconHash(body) {
  const text = body.toString("base64").replace(/.{1,76}/g, "$&\n");
  return murmur3(Buffer.from(text));
}

console.log(faviconHash(readFileSync(0)));
```

```bash
curl -sL https://www.google.com/favicon.ico | node favhash.mjs
```

We compared it with the Python version on 402 inputs, including every length from 0 to 399 bytes. All results were equal.

## Test values, and what a wrong number means

Test your own code without downloading anything. The input is the 256 bytes from 0 to 255:

```bash
python3 -c "import sys; sys.stdout.buffer.write(bytes(range(256)))" > test.bin
python3 favhash.py < test.bin
```

| You get | What happened |
|---|---|
| `-757223386` | Correct |
| `3537743910` | Correct, but unsigned. Subtract 4294967296 |
| `-741843482` | No line breaks at all |
| `1735831151` | The last line break is missing |
| `-2070642236` | `\r\n` instead of `\n` |
| `-2104358993` | Lines of 64 characters, as `openssl base64` makes them |
| `-469103018` | Raw bytes hashed, without base64 |

One bug hides from this test. Some code adds a second line break when the last line is exactly 76 characters long, which happens when the file size is a multiple of 57 bytes. Test it with the 57 bytes from 0 to 56, `bytes(range(57))`: the correct hash is `459585070`, and the extra line break gives `329978790`. [FOFA's own command-line tool](https://github.com/FofaInfo/GoFOFA/blob/main/iconhash.go) has this bug. We do not know whether FOFA's index does the same.

## Favicon hash search in Shodan, Censys, FOFA and ZoomEye

This is how to search for Google's icon. The syntax comes from each engine's documentation or code; we did not run the searches, because they need an account ([Shodan's does](https://www.shodan.io/search?query=http.favicon.hash%3A708578229)).

| Engine | Query | Hash |
|---|---|---|
| [Shodan](https://www.shodan.io/search/filters) | `http.favicon.hash:708578229` | MurmurHash3 |
| [Censys](https://docs.censys.com/reference/v3-globaldata-asset-host) | `host.services.endpoints.http.favicons.hash_shodan: 708578229` | Shodan's; also MD5, SHA-256, perceptual |
| [FOFA](https://github.com/FofaInfo/GoFOFA/blob/main/cmd/fofa/cmd/icon.go) | `icon_hash="708578229"` | MurmurHash3 |
| [ZoomEye](https://github.com/zoomeye-ai/mcp_zoomeye/blob/main/src/mcp_server_zoomeye/prompts.py) | `iconhash="708578229"` | MurmurHash3 or MD5 |
| [Criminal IP](https://www.criminalip.io/knowledge-hub/blog/5556) | `favicon: 2a3c0bb5` | MurmurHash3 in hexadecimal (guide from 2022) |
| [Netlas](https://docs.netlas.io/knowledge-base/field-reference/responses/) | `http.favicon.hash_sha256:6da56208...` | SHA-256, perceptual |
| [Driftnet](https://driftnet.io/api-docs/favicon-fingerprints) | API parameter `murmur3=708578229` | Also MD5, SHA-1, SHA-256 |

For the hexadecimal form in Python, use `format(h & 0xffffffff, "08x")`. MD5 and SHA-256 are taken from the raw file, without base64. Censys hashes only [the first 384 kilobytes](https://docs.censys.com/docs/platform-host-dataset) of an icon.

A perceptual hash describes how the picture looks, so a resized copy can still match. Bishop Fox tried it on favicons and called it ["hit or miss"](https://bishopfox.com/blog/on-favicons-from-browser-icons-to-attack-surface-intelligence): it worked for icons that look like letters, and poorly for abstract ones.

## What defenders use favicon hashes for

### An inventory of your own servers

Hash your company icon, then search for it. Hosts you do not recognise are forgotten test servers, agency projects, or someone else's copy. In June 2026 a SANS handler [did this with the Canadian government's icon](https://isc.sans.edu/diary/33110) and got 363 hostnames, with a few false matches.

For servers you already know, group them by icon. Save this as `inventory.py` next to `favhash.py`. It reads one address per line, such as `https://git.example.com`, from `python3 inventory.py < sites.txt`:

```python
import sys
import urllib.request
from collections import defaultdict
from http.client import HTTPException

from favhash import favicon_hash

groups = defaultdict(list)
for line in sys.stdin:
    site = line.strip().rstrip("/")
    try:
        with urllib.request.urlopen(site + "/favicon.ico", timeout=5) as answer:
            is_page = "html" in answer.headers.get("Content-Type", "")
            key = "page" if is_page else favicon_hash(answer.read())
    except (OSError, ValueError, HTTPException) as error:
        key = str(error)
    groups[key].append(site)

for key, sites in sorted(groups.items(), key=lambda item: -len(item[1])):
    print(key, *sites, sep="\n  ")
```

A hash of `0` means an empty answer. `page` means the server sent HTML instead of an icon. Servers with a self-signed certificate are listed under the certificate error.

### Forgotten admin panels

Products ship with their own icon, and few people change it. Take the hash from your own installation and limit the search to your network: `http.favicon.hash:81586312 net:203.0.113.0/24` looks for Jenkins. To name an unknown hash, try [Bishop Fox's list of about 3,300 icons](https://github.com/BishopFox/Favicons), published in July 2026 under the MIT license. An AI pipeline named the products, so check what it says.

Shodan cannot see internal networks. There, Nmap's [`http-favicon` script](https://nmap.org/nsedoc/scripts/http-favicon.html) compares icons with a list of known applications.

### The server behind your CDN

![A visitor reaches your server through the CDN, which filters requests. A scanner asks the server's IP address directly and gets the same icon, so the address can be found by searching for the icon's hash.](images/favicon-hash-origin.svg)

If your server answers everyone, a scan of all IP addresses finds it, and the icon says whose it is. Attackers can then go around the CDN's firewall. Shodan names [checking this](https://blog.shodan.io/deep-dive-http-favicon/) as one of the two reasons it built the search.

Test your own server from a network outside your company:

```bash
curl -sk -m 10 --resolve www.example.com:443:203.0.113.10 \
  https://www.example.com/favicon.ico | python3 favhash.py
```

If this prints your icon's hash, the server is open. `0` means no content arrived; run `curl -vk` with the same options to see whether the connection was refused, which is what you want. Any other number is a different answer, such as an error page. Repeat the test with `http://` and port 80.

The `-k` matters. A server behind a CDN may use a certificate that browsers and curl do not trust, such as one from [Cloudflare Origin CA](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/). Without `-k`, curl stops at the certificate and an open server also gives `0`.

### Phishing pages

A copied login page often keeps the original icon. Search for your icon's hash and exclude your own networks. A SANS handler [showed this for fake Microsoft logins](https://isc.sans.edu/diary/27326) in 2021, with extra conditions such as the text "Sign in" on the page. Treat each match as something to check. How attackers use icons is covered in [favicons in phishing and malware](./favicon-phishing-malware.md).

## Why a favicon hash misses or misleads

- **Any changed byte changes the hash.** A resized or recompressed copy looks the same and does not match.
- **One product has several hashes.** Bishop Fox's list has four for GitLab. Search for all of them.
- **One site has several icons.** The SVG, the PNG and the `.ico` have different hashes. We found no Shodan document that says which one its crawler picks, but each result [names the icon's address](https://blog.shodan.io/deep-dive-http-favicon/) in `http.favicon.location`.
- **A shared icon is not a shared owner.** Default icons of frameworks, themes and hosting panels appear on unrelated sites.
- **Honeypots copy icons.** These are fake servers that attract attackers. In February 2024 VulnCheck counted [about 236,000 fake Confluence servers and some 4,200 real ones](https://www.vulncheck.com/blog/too-many-honeypots). One claimed to be Confluence, showed an F5 icon and also claimed to be a QNAP device.
- **Scanners miss sites.** A scan by IP address does not know every hostname on a shared server or CDN.
- **The hash can be forged.** With 32 bits there are only about 4.3 billion values. One developer [made an icon with the hash 1337](https://jorianwoltjer.com/blog/p/coding/shodan-favicon-preimage) in seconds. Never use the hash to decide that a site is genuine.

Confirm a match with something independent: the certificate, the page title, the network owner.

## How to protect your own servers

**Close the panel first.** Put it behind a VPN or an access proxy, and check that the icon is closed too. Login rules [often leave static files open](https://bishopfox.com/blog/on-favicons-from-browser-icons-to-attack-surface-intelligence), so the icon can name the product while the page asks for a password.

**Let only the CDN reach your server.** Cloudflare's [list of options](https://developers.cloudflare.com/fundamentals/security/protect-your-origin-server/) includes a tunnel, which needs no public address, and client certificates. An allowlist of the CDN's IP addresses helps, but other customers use the same addresses. If the server was open before, change its IP address too, because old scan results and DNS records still list it.

**Do not answer unknown names.** In nginx, a default server can refuse requests that arrive by IP address:

```nginx
server {
    listen 80 default_server;
    listen 443 ssl default_server;
    listen [::]:80 default_server;
    listen [::]:443 ssl default_server;
    ssl_reject_handshake on;
    return 444;
}
```

[`ssl_reject_handshake`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_reject_handshake) needs nginx 1.19.4 or later. Anyone who knows the hostname still gets in, so this does not replace a firewall.

**Change default icons last.** Some products have a setting, such as [GitLab's appearance page](https://docs.gitlab.com/administration/appearance/#customize-the-favicon). For others, replace the file in the proxy:

```nginx
location = /favicon.ico {
    alias /etc/nginx/icons/panel.ico;
}
```

If the page names another icon in `<link rel="icon">`, replace that file as well. This takes you out of one kind of search. The page title, headers and certificate still name the product, and an unpatched panel stays unpatched. Use a separate icon for internal tools: your public company icon would link them to you.

**Repeat the search.** Save the hashes of your public icon and your panels, and run the same queries every month. A new address in the results is the one to look at.
