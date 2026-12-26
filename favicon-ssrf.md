---
title: "Favicon SSRF: how icon fetchers are abused and fixed"
description: Why a favicon fetcher is open to SSRF, ten published vulnerabilities and what each filter missed, tested Go code that blocks them, and a checklist.
date: 2026-12-27
banner: A small courier robot with a parcel stands before a heavy vault door
---

# Favicon SSRF: how icon fetchers are abused and fixed

A favicon fetcher is open to SSRF (server-side request forgery) because a stranger picks the address and your server makes the request. Without a filter, that address can be your database, your router or your cloud's metadata service. The fix is to check the IP address at the moment of connecting, for the page, the icon and every redirect, and to run the fetcher on a network that cannot reach anything private.

## Why a favicon fetcher is an SSRF risk

One icon takes several requests, and the other side chooses the address of each. The user types a domain. The page names an icon in `<link rel="icon">`. Either server can answer with a redirect.

![Your server makes three requests: the page typed in the request, the icon named in that page, and the redirect target named in the Location header. Any of the three can be 127.0.0.1, 10.0.0.5 or 169.254.169.254](images/favicon-ssrf-attack-points.svg)

Icon endpoints are often public too. Vaultwarden's was [unauthenticated and had no rate limit](https://github.com/dani-garcia/vaultwarden/security/advisories/GHSA-x9cq-f669-vrr4).

"We only return images" limits the damage but does not remove it. AliasVault [returned any valid image from an internal host](https://github.com/aliasvault/aliasvault/security/advisories/GHSA-7hm6-fj4m-pf6f) to the attacker, and timing and errors revealed which hosts exist.

## Favicon SSRF vulnerabilities and what each filter missed

| Project | What was missed | Fixed in |
| --- | --- | --- |
| Bitwarden server, [CVE-2020-15879](https://www.shielder.com/advisories/bitwarden-server-blind-ssrf/) | `0.0.0.0` and `169.254.0.0/16` were not on the blocklist | 1.36.0 |
| Appwrite, [CVE-2024-1063](https://www.tenable.com/security/research/tra-2024-03) | An incomplete fix of [CVE-2023-27159](https://nvd.nist.gov/vuln/detail/CVE-2023-27159) | 1.5.0 |
| AliasVault, [CVE-2025-59344](https://github.com/aliasvault/aliasvault/security/advisories/GHSA-f253-f7xc-w7pj) | Internal ranges, and redirects to them | 0.23.1 |
| AliasVault, [CVE-2026-94621](https://github.com/aliasvault/aliasvault/security/advisories/GHSA-7hm6-fj4m-pf6f) | DNS rebinding | 0.30.3 |
| Vaultwarden, [CVE-2026-47160](https://github.com/dani-garcia/vaultwarden/security/advisories/GHSA-72vh-x5jq-m82g) | IP addresses written in decimal, hex or octal | 1.36.0 |
| Vaultwarden, [CVE-2026-116678](https://github.com/dani-garcia/vaultwarden/security/advisories/GHSA-hw4g-2v3f-74x5) | The icon address inside the page | 1.37.0 |
| Karakeep, [GHSA-7rx4-c5vx-g8w3](https://github.com/karakeep-app/karakeep/security/advisories/GHSA-7rx4-c5vx-g8w3) | A library fetched icons with its own HTTP client | 0.32.0 |
| PlaywrightCapture, [CVE-2026-73210](https://nvd.nist.gov/vuln/detail/CVE-2026-73210) | Icons were fetched outside the guarded browser | 1.40.6 |
| PlaywrightCapture, [CVE-2026-85242](https://nvd.nist.gov/vuln/detail/CVE-2026-85242) | Redirects | 1.41.2 |
| Miniflux, [GHSA-fxf9-xrcf-cjcm](https://github.com/miniflux/v2/security/advisories/GHSA-fxf9-xrcf-cjcm) | NAT64, Azure and Oracle Cloud addresses | 2.3.4 |

Most of these projects already had a filter. It ran in the wrong place, or its list had a hole. At least five of the seven projects had to fix the same feature twice.

## How attackers get past an SSRF filter

### IP addresses in decimal, hex or octal

`2130706433`, `0x7f000001` and `0177.0.0.1` all mean `127.0.0.1`. The [URL standard](https://url.spec.whatwg.org/#concept-ipv4-parser) tells parsers to accept them, so a filter that compares strings misses them.

There is a second trap. When a URL contains an IP address, there is no name to resolve. Vaultwarden kept its check in a custom DNS resolver, and [its HTTP client never called that resolver](https://github.com/dani-garcia/vaultwarden/security/advisories/GHSA-hw4g-2v3f-74x5) for such URLs.

### DNS rebinding

Your code resolves the name, sees a public address and approves it. Then the HTTP client resolves the name again. The attacker runs the DNS server and answers `127.0.0.1` the second time.

![Check then fetch uses two DNS lookups: the filter approves 8.8.8.8, the second lookup returns 127.0.0.1 and the client connects there. Checking while connecting uses one lookup and connects only to the checked address](images/favicon-ssrf-dns-rebinding.svg)

A caching resolver can hide this, but it is not a fix. Resolve once, check the result, and connect to that same address.

### Redirects and icon links

A public URL can redirect to a private one, and a public page can name a private icon. Every hop needs the full check. The safest place is the layer that opens connections, because redirects and libraries that share your client pass through it too.

### IPv6 and mapped addresses

IPv6 has several ways to write an IPv4 address, and many blocklists forget some of them:

| Range | What it is |
| --- | --- |
| `::ffff:0:0/96` | IPv4-mapped: `::ffff:127.0.0.1` is loopback |
| `64:ff9b::/96`, `64:ff9b:1::/48` | NAT64, with an IPv4 address inside |
| `2002::/16` | 6to4, with an IPv4 address inside |
| `::1`, `::` | Loopback and "unspecified", which can also reach loopback |
| `fc00::/7`, `fe80::/10` | Private and link-local |

Other fetchers fell into the same holes. Mastodon missed [`::`](https://github.com/mastodon/mastodon/security/advisories/GHSA-crr4-7rm4-8gpw) and, on older Ruby versions, [mapped addresses](https://github.com/mastodon/mastodon/security/advisories/GHSA-xx55-4rrg-8xg6). FreshRSS blocked one NAT64 range and [forgot the other](https://github.com/FreshRSS/FreshRSS/security/advisories/GHSA-xw7h-4v58-4p3p).

For IPv6, allow instead of block: accept only `2000::/3`, then remove the special ranges inside it. IANA keeps the full lists for [IPv4](https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml) and [IPv6](https://www.iana.org/assignments/iana-ipv6-special-registry/iana-ipv6-special-registry.xhtml).

### Cloud metadata addresses

Cloud servers can ask a local address about themselves, and the answer may include credentials.

| Cloud | Address |
| --- | --- |
| [AWS](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html) | `169.254.169.254`, `fd00:ec2::254` |
| [Google Cloud](https://docs.cloud.google.com/compute/docs/metadata/querying-metadata) | `169.254.169.254`, `fd20:ce::254` |
| [Alibaba Cloud](https://www.alibabacloud.com/help/en/ecs/user-guide/view-instance-metadata) | `100.100.100.200` |
| [Azure](https://learn.microsoft.com/en-us/azure/virtual-machines/instance-metadata-service) | `169.254.169.254` |
| [Azure platform service](https://learn.microsoft.com/en-us/azure/virtual-network/what-is-ip-address-168-63-129-16) | `168.63.129.16` |

Azure's second address is formally public, so an "is this IP private?" function lets it through. List it yourself.

On AWS, also [require IMDSv2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html). It needs a token from a PUT request, which a plain icon fetcher never sends.

### Ports

Icons live on 80 and 443. Allow only those. Karakeep's redirect hole [reached a search engine on port 7700 and a browser's debugging port 9222](https://github.com/karakeep-app/karakeep/security/advisories/GHSA-g647-327m-79g9).

## Go code that checks the address while connecting

In Go, `net.Dialer` has a [`Control` hook](https://pkg.go.dev/net#Dialer). It runs after DNS, once for each connection attempt, with the address about to be used. Miniflux checks in the same place, which is why its advisory says [rebinding was not possible](https://github.com/miniflux/v2/security/advisories/GHSA-fxf9-xrcf-cjcm).

```go
package icon

import (
    "errors"
    "fmt"
    "io"
    "net"
    "net/http"
    "net/netip"
    "syscall"
    "time"
)

const maxBody = 1 << 20

var (
    errBlocked = errors.New("address not allowed")
    publicV6   = netip.MustParsePrefix("2000::/3")
    ports      = map[uint16]bool{80: true, 443: true}
    blocked    = prefixes(
        "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
        "168.63.129.16/32", "169.254.0.0/16", "172.16.0.0/12",
        "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16",
        "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/3",
        "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20",
    )
)

func prefixes(list ...string) (out []netip.Prefix) {
    for _, s := range list {
        out = append(out, netip.MustParsePrefix(s))
    }
    return out
}

func isPublic(ip netip.Addr) bool {
    ip = ip.Unmap() // ::ffff:127.0.0.1 becomes 127.0.0.1
    if ip.Is6() && !publicV6.Contains(ip) {
        return false
    }
    for _, p := range blocked {
        if p.Contains(ip) {
            return false
        }
    }
    return true
}

// Runs for every connection, after DNS, with the address about to be dialed.
func checkDial(_, address string, _ syscall.RawConn) error {
    ap, err := netip.ParseAddrPort(address)
    if err != nil || !ports[ap.Port()] || !isPublic(ap.Addr()) {
        return fmt.Errorf("%w: %s", errBlocked, address)
    }
    return nil
}

var client = &http.Client{
    Timeout: 8 * time.Second, // the whole job, redirects and body included
    Transport: &http.Transport{
        DialContext:            (&net.Dialer{Control: checkDial}).DialContext,
        MaxResponseHeaderBytes: 32 << 10,
        MaxIdleConns:           50,
        IdleConnTimeout:        15 * time.Second,
    },
    CheckRedirect: func(_ *http.Request, via []*http.Request) error {
        if len(via) > 3 {
            return errors.New("too many redirects")
        }
        return nil
    },
}

func fetch(raw string) ([]byte, error) {
    resp, err := client.Get(raw)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    if resp.StatusCode != http.StatusOK {
        return nil, fmt.Errorf("status %d", resp.StatusCode)
    }
    body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
    if err != nil {
        return nil, err
    }
    if len(body) > maxBody {
        return nil, errors.New("response too large")
    }
    return body, nil
}
```

We ran it with Go 1.27.5 against local test servers. Their ports were added to `ports`, and the redirect and limit tests allowed `127.0.0.1` as a stand-in for a public server.

- Loopback written as `127.0.0.1`, `localhost`, `2130706433`, `0x7f000001`, `127.1`, `[::ffff:127.0.0.1]`, `0.0.0.0` and `[::]`: a plain client reached all eight, this one none.
- A DNS server that answers `8.8.8.8` first and `127.0.0.1` second: "check, then fetch" reached loopback, this client refused.
- A redirect from an allowed address to `[::1]`: refused.
- 100 MiB of zeros sent as gzip: stopped at 1 MiB, because the limit counts unpacked bytes.
- A server that sends one byte every 200 ms: cut off after 8 seconds.

Know its limits:

- Do not add an HTTP proxy to this client. The hook would then see the proxy's address, not the target's.
- Add your own public ranges to `blocked` if internal services listen there.
- On an IPv6-only network with NAT64, IPv4 sites arrive as `64:ff9b::` addresses and are refused. Check the IPv4 address inside instead of removing the rule.

In another language, look for the same place: the function that opens the socket. If there is none, resolve the name yourself, check every address, and connect to a checked one while keeping the original name for `Host` and TLS. For the rest of the fetcher, see [how to build a favicon fetcher](./build-favicon-fetcher.md).

## Limits against decompression bombs and slow servers

- **Size.** Count bytes after decompression and stop reading at the cap. `Content-Length` is only a claim.
- **Pixels.** A small file can hold a huge picture. We made a PNG of 16,384 × 16,384 pixels that weighs 32 KB and needs 1 GiB as RGBA. Read the dimensions from the header and refuse large ones before decoding.
- **Time.** Set one deadline for the whole job. A timeout per read never fires if a byte arrives now and then.
- **State.** Keep no cookies. Vaultwarden's shared cookie jar [let strangers fill the server's memory](https://github.com/dani-garcia/vaultwarden/security/advisories/GHSA-x9cq-f669-vrr4) until 1.37.5.
- **Parallel work.** Cap concurrent fetches and requests per client, and remember failures for a while.

An SVG icon brings its own dangers: see [SVG favicon security](./svg-favicon-security.md).

## Network isolation for the fetcher

Code filters fail, as the table shows. Add a second wall that does not depend on them.

- Run the fetcher as its own process or container, with no cloud role and no secrets.
- Block outgoing traffic to the ranges above in the firewall, for the fetcher only. Allow the DNS resolver first, because it often has a private address. On Azure the resolver can be `168.63.129.16` itself, and [the VM agent needs its ports 80 and 32526](https://learn.microsoft.com/en-us/azure/virtual-network/what-is-ip-address-168-63-129-16), so never block that address for the whole machine.
- Or send everything through a filtering proxy such as Stripe's [Smokescreen](https://github.com/stripe/smokescreen), which resolves names and refuses internal addresses itself. The proxy then does the job of the `Control` hook.

Using someone else's service moves this risk off your network, at a [privacy cost](./favicon-service-privacy.md). favicons.page is ours and open source, so you can [read how it handles SSRF](https://favicons.page/docs/security/model): it refuses IP addresses in URLs, filters DNS answers and checks each redirect. By default it connects only to port 443.

## Favicon SSRF checklist

- The address is checked when the connection opens, not before.
- The page, icon, manifest and redirects all use the same guarded client.
- No library fetches icons with a client of its own.
- IPv6 is limited to `2000::/3`, minus its special ranges.
- The filter refuses `168.63.129.16` and your own public ranges.
- Only `http` and `https`, only ports 80 and 443, at most a few redirects.
- Limits exist for unpacked bytes, pixels, total time and parallel jobs.
- No cookies, no credentials, no proxy taken from the environment.
- Callers get one generic error; the reason goes to your log.
- The firewall blocks private ranges, and AWS requires IMDSv2.
- Tests cover each trick on this page, so the next refactoring cannot reopen it.
