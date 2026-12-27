---
title: Configuration
description: The config file, environment variables, catalogs and upstream providers.
---

# Configuration

[config.example.toml](../../config.example.toml) lists every option with its default; the defaults are fine to start with. Every key can also be set as an environment variable `FAVICONS_<SECTION>__<KEY>`, for example `FAVICONS_FETCH__WORKERS=4`.

| Variable | What |
| -------- | ---- |
| `FAVICONS_CONFIG` | Path to the TOML file |
| `FAVICONS_LOG` | Log filter, e.g. `info,favicons=debug` |
| `FAVICONS_LOG_FORMAT=json` | JSON logs |
| `FAVICONS_CACHE__STORAGE` | `none`, a directory, or `s3://`, `gs://`, `az://` ([storage](./storage.md)) |
| `FAVICONS_OVERRIDES__DIR` | Folder with [your own icons](./overrides.md), `/etc/favicons/icons` by default |
| `FAVICONS_SITES__LISTS` | Lists of sites to [keep ready](./sites.md) in the background |
| `FAVICONS_TLS__ENABLED`, `FAVICONS_TLS__DOMAINS` | Built-in HTTPS ([TLS](./tls.md)) |
| `FAVICONS_POLICY__BLOCKLISTS` | Hosts, adblock or plain-domain lists to refuse |
| `FAVICONS_SERVER__PRIVATE_HOSTS` | Hosts that answer from the cache only ([private requests](../api/private.md)) |

## The Studio

Browsers that open `/` get the Studio: a page to look a site up, pick a style and copy the code with this server's own address in it. Other clients get a small JSON pointer there. The page asks search engines not to index it (`noindex`), so your address stays out of their results. At the bottom of the side panel it links to the maintainer's GitHub Sponsors page. It loads nothing from other hosts; the icons it shows, including the examples on first open, are fetched by your server like any other request.

`server.public_url` names the origin used in the pointer, `llms.txt`, `robots.txt`, `sitemap.xml` and `openapi.json`. The Studio uses the address in the browser instead. The old `server.landing` key is still accepted and ignored.

## Environment variables

Use `__` to descend into sections and nested tables. Any list option (`dns.servers`, `policy.deny_suffixes`, `policy.blocklists`, `fetch.allowed_ports`, `tls.domains`, `upstream.providers`, `catalogs`, …) accepts either an inline array or numeric indices (`__0`, `__1`, …), sorted numerically:

```bash
# Scalars and nested tables
FAVICONS_FETCH__WORKERS=4
FAVICONS_CACHE__OPTIONS__AWS_REGION=eu-central-1

# Lists as inline arrays (JSON/TOML syntax; use [] to clear a default list)
FAVICONS_DNS__PROVIDER=custom
FAVICONS_DNS__SERVERS='["194.242.2.2","2001:db8::1"]'
FAVICONS_POLICY__DENY_SUFFIXES='["onion","arpa","i2p"]'
FAVICONS_FETCH__ALLOWED_PORTS='[80,443]'
FAVICONS_UPSTREAM__PROVIDERS='["https://icons.example/{domain}"]'

# Or one item per variable with numeric indices
FAVICONS_DNS__SERVERS__0=194.242.2.2
FAVICONS_DNS__SERVERS__1=2001:db8::1
```

Setting a list through environment variables replaces the corresponding list from the TOML file. Inside inline arrays, quote strings containing `{` or `}` (such as `upstream.providers` templates). See [Catalogs](#catalogs) for `[[catalogs]]`.

## Policy

What the server may fetch. By default it takes any public domain and its subdomains:

- `policy.subdomains` (`true`): a subdomain has an icon of its own, and gets the one of its domain when it has none. `false` redirects it to the registrable domain and never contacts it.
- `policy.min_domain_age_days` (`0`, off): domains registered more recently than this are not fetched.
- `policy.blocklists` (empty): local files or URLs in hosts, adblock (`||domain^`) or plain formats, reloaded periodically. Suggested lists: abuse.ch URLhaus / ThreatFox, Phishing Army, OISD.
- `policy.allowlist`: overrides blocklists and domain age.
- `policy.collapse_private_suffixes` (`false`): `true` treats `someone.github.io` as a subdomain of `github.io` and redirects it there, also with `subdomains = true`.

### For mail and other private uses

An address in a message is chosen by its sender. With a subdomain or a fresh domain for every recipient, the sender learns from the fetch who opened the message. If your server shows icons for mail, close both ways:

```toml
[policy]
subdomains = false
min_domain_age_days = 30
```

[Private requests](../api/private.md) go further and never fetch at all. See [Privacy](../security/privacy.md) and [Malicious domains](../security/model.md#malicious-or-throw-away-domains).

## Catalogs

The `catalogs` image comes with [19 catalogs](../guide/catalogs.md) that need no configuration. Each `[[catalogs]]` entry adds one more, served at `/{style}/{id}/{slug}`; in the `latest` image it works the same way:

```toml
[[catalogs]]
id = "selfhst"
name = "selfh.st icons"
format = "selfhst"
index_url = "https://cdn.jsdelivr.net/gh/selfhst/icons@main/index.json"
base_url = "https://cdn.jsdelivr.net/gh/selfhst/icons@main/"
license = "CC-BY-4.0"
attribution = "https://selfh.st/icons/"
```

An entry with the `id` of a built-in catalog replaces it. An entry that defines the same catalog as the built-in one, as in the example above, changes nothing: its icons still come from the image.

`only_suffixes = ["-fill", "-bold"]` keeps only the slugs that end in one of these, for a set that has every icon in several styles.

In the environment, number the entries (`FAVICONS_CATALOGS__0__ID=selfhst`, `FAVICONS_CATALOGS__0__FORMAT=selfhst`, …) or put a JSON array of them into `FAVICONS_CATALOGS`. Either replaces `[[catalogs]]` from the TOML file; built-in catalogs stay.

The server downloads the list of a configured catalog at start and once a day (`reload_secs`). Its icons go through the same checks, sanitizer, palettes and caches as domains. Iconify catalogs are prerendered into the cache in the background when a storage is configured; `prerender = false` renders on first request instead. Formats are listed in [Catalog API](../api/catalogs.md#index-formats).

## Creating icons

[Create icon](../guide/create-icon.md) in the Studio is off by default, and the Studio shows this instead. The icons of websites open in the editor anyway, because that needs no uploads.

![A notice that creating icons is turned off, with the setting that turns it on](../brand/create-icon-off.png)

This turns it on:

```yaml
environment:
  FAVICONS_CREATE__ENABLED: "true"
```

or in `config.toml`:

```toml
[create]
enabled = true
```

| Key | Default | Meaning |
| --- | ------- | ------- |
| `max_bytes` | `1048576` | The largest file, up to 3 MiB. The Studio shrinks bigger pictures before it sends them. |
| `per_minute`, `burst` | `20`, `10` | Uploads per client subnet; `per_minute = 0` lifts the limit. |
| `concurrency` | `1` | Files in the sandbox at once, at most `render.decode_concurrency`. When they are equal, icons of websites may have to wait for an upload. |

Other websites cannot send files, and nothing is stored: see [Abuse resistance](../security/abuse.md#uploaded-files). Icon sets such as Phosphor and Lucide come with the `catalogs` image; without them the Studio offers only the upload. A proxy in front of the server has to let `POST /create` through with a body of `max_bytes`. Without HTTPS it also has to keep the `Host` header with its port (nginx: `proxy_set_header Host $http_host`), or set `server.public_url`.

## Upstream providers

Optional and off by default. When the site itself offers no usable icon, or cannot be reached, the URL templates in `upstream.providers` are tried in order, with `{domain}` replaced by the registrable domain:

```toml
[upstream]
providers = [
  "https://favicon.vemetric.com/{domain}?size=256&format=webp",
  "https://icons.duckduckgo.com/ip3/{domain}.ico",
  "https://www.google.com/s2/favicons?domain={domain}&sz=64",
]
```

> [!WARNING]
> These URLs are only examples of the template format. They are third-party services with their own terms of use, which may not allow this kind of access. Check their terms before enabling one, or point this at a service you run yourself.

Upstream responses get the same treatment as any foreign host: https only, SSRF rules, blocklists, domain age, DNS filter, checked redirects, size caps. A non-2xx answer moves on to the next provider. The image is vectorized in the sandbox and the response carries `X-Icon-Upstream`.

Providers are never asked about a domain that does not resolve. Once a day each provider is asked about a random domain that does not exist; an answer identical to that placeholder is skipped as if it were a `404`.
