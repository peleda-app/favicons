---
title: Privacy
description: Why the service cannot become a read receipt or tracking oracle.
---

# Privacy

Icons are often shown for addresses that strangers choose, such as the sender of a mail. The service must not tell them who looked.

> [!IMPORTANT]
> The defaults suit dashboards, bookmarks and links. For mail, turn subdomains off and set a minimum domain age: [For mail and other private uses](../self-hosting/configuration.md#for-mail-and-other-private-uses).

| Leak | Mitigation |
| ---- | ---------- |
| Recipient's IP reaching the sender | Users never contact the sender's server; the service fetches on their behalf. |
| Per-recipient subdomains (`u-48213.spam.tld`) | With `policy.subdomains = false` a subdomain redirects to its **registrable domain** and is never resolved or fetched. By default subdomains are fetched, so the sender can see that someone asked for this one. `someone.github.io` counts as a domain; `policy.collapse_private_suffixes = true` folds it into `github.io`. |
| One fresh registrable domain per recipient | `policy.min_domain_age_days` (off by default) and blocklists. The fetch is shared across all users and cached for `cache.ttl_secs`, so at most one request per domain per TTL reaches the sender. |
| Timing correlation | Queue, shared cache and `stale-while-revalidate` mean origin fetches aren't tied to a user request. A CDN decouples further. |
| BIMI and catalog | BIMI is a TXT lookup through the DoH resolver plus a download from the host the record names, which passes every foreign-host check. theSVG comes from GitHub and reveals only which brand slug is fetched. |
| Upstream providers | Off by default. When enabled, only the registrable domain is sent, never a subdomain, and only for sites with no usable icon of their own. |
| Our own logs | Raw client IPs are never logged or stored. Rate limiting uses `blake3_keyed(random_per_process_key, subnet)`; the key never leaves memory and changes on restart. Every fetch writes one line with the domain, the result and the duration, without an address; answers from the cache write none. |
| Statistics about visitors | Metrics hold counts under names fixed in advance: no address, domain, path or text of a request. `Referer`, `Origin` and `utm_*` of icon requests are never read. Whether a request came from another website is taken from `Sec-Fetch-Site` alone. |
| Files uploaded to Create icon | Cleaned in memory and sent back, never stored or logged. The Studio does not send the name of the file. The browser keeps the result in its own storage. |
| Page views on favicons.page | The page at `/` counts its views by referring site and campaign, but only by names the operator listed; everything else is `other`. Off unless `page_metrics` is configured. Articles of the blog are counted the same way, by the name of the article. The Studio and the JavaScript client ask for icons with `no-referrer`. |
| Referer and cookies to origins | Outbound requests send no `Referer`, no cookies and a fixed User-Agent. |

For stricter needs, [private requests](../api/private.md) answer from the cache only and make no outbound connection at all.
