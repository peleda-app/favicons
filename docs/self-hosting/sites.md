---
title: Keep sites ready
description: Download the icons of a list of websites in the background and keep them fresh, such as the 100,000 most popular sites.
---

# Keep sites ready

Normally the server fetches an icon when somebody asks for it the first time. Give it a list of websites and it downloads their icons in the background and refreshes each one before it expires.

```toml
[cache]
storage = "/var/cache/favicons"

[sites]
domains = ["example.com", "docs.example.org"]
lists = ["/etc/favicons/sites.txt"]
```

or with environment variables:

```yaml
environment:
  FAVICONS_CACHE__STORAGE: /var/cache/favicons
  FAVICONS_SITES__LISTS: '["https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt"]'
```

It needs a [storage](./storage.md); without one the server does not start, because every restart would download everything again.

## The most popular sites

The [`lists` branch](https://github.com/peleda-app/favicons/tree/lists) has ready lists of the 100, 500, 1,000, 10,000, 100,000, 200,000, 300,000, 400,000, 500,000 and 1,000,000 most popular sites: `top-100.txt`, `top-500.txt`, `top-1k.txt` and so on up to `top-1m.txt`.

```
https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt
```

They are combined from Majestic Million, Cisco Umbrella and the Chrome UX Report. Every week a file is updated if at least 3% of its sites changed.

The files are sorted by name. To fetch the most popular sites first, put a shorter list in front; a site in both is fetched once:

```toml
[sites]
lists = [
  "https://raw.githubusercontent.com/peleda-app/favicons/lists/top-1k.txt",
  "https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt",
]
```

Lists over 200,000 sites need a higher `max`, or the end of the alphabet is left out. The two largest also need more speed, or icons expire before their turn:

```toml
[sites]
lists = ["https://raw.githubusercontent.com/peleda-app/favicons/lists/top-1m.txt"]
max = 1000000
workers = 8
per_minute = 240
```

The license of the lists is CC BY-SA 4.0. Use a copy of a file if you want to decide yourself when it changes.

## The format

A list is a text file or an `https` address. Several can be used together, and the server reads them again once a day (`reload_secs`).

```
# comments and empty lines are fine
example.com
https://docs.example.org/start
3,example.net
```

`domains` come first, then the lists in their order, and the first lines are fetched first. A domain that is no longer listed stays in the cache like any other. When a list cannot be read, the server keeps its previous sites and tries again after five minutes, then less and less often. The other lists are not affected.

`favicons --check-config` reads the local files and says how many sites they have and which lines are not a domain.

## What it costs

| Key | Default | Meaning |
| --- | ------- | ------- |
| `workers` | `2` | Sites fetched at the same time. |
| `per_minute` | `60` | The most fetches a minute, spread evenly. |
| `max` | `200000` | Sites from all lists together. |

The top 100,000 with the defaults, estimated from 1,500 of them:

| | |
| --- | --- |
| First pass | 28 hours |
| After that | about 10 sites a minute |
| Traffic | about 8 GB for each pass, one pass a week |
| Disk | up to 2 GB and 350,000 small files |
| CPU | 0.07 seconds a site on an Apple M3 Pro; small servers take a few times longer |
| Sites with an icon | about 75% |

Traffic and disk grow with the list: a million sites are about 80 GB for each pass and up to 20 GB on disk.

Visitors go first: while one waits in the queue for a free worker, no site from the list is started. The list also never takes more than one place in the render sandbox. To finish the first pass sooner, raise both numbers: `workers = 8` and `per_minute = 240` need about 8 hours. More than 16 workers are not allowed, because only one site is rendered at a time.

- **After a restart** the server continues where it stopped. The date of every icon is in the cache. It reads them all without fetching anything again, which takes a few minutes for 100,000 sites on a local disk, and starts with new sites as soon as it finds them.
- **New sites and refreshes** take turns when both are due.
- **A site that fails** is tried again after an hour, then 6 hours, then a day and a half, then once a week. A site without an icon starts at one day. An icon that is already there stays. While other sites wait, such repeats get at most one worker and one fetch in eight, because they often run into the timeout.
- **With a [disk cap](./storage.md)** other sites are deleted first. When the list alone fills the disk, the server stops adding sites from it and writes a warning.

## What is different for listed sites

- [Blocklists](./configuration.md#policy) and [your own icons](./overrides.md) work as always. Nothing is fetched before the blocklists are loaded.
- `policy.min_domain_age_days` is not checked, also not for the hosts they point to, because you chose the sites and registries limit such lookups.
- [Upstream providers](./configuration.md#upstream-providers) are not asked in the background. When a visitor wants a site that has no icon of its own, they are asked then.

[Metrics](./metrics.md#listed-sites) show how far the server is.
