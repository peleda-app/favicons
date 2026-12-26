# Top sites

`top-100k.txt` holds the 100,000 most popular websites, one domain per line, most popular
first. A workflow rebuilds it every week; this copy is from 2026-12-26. The branch has a
single commit that each run replaces, so it never grows.

[favicons](https://github.com/peleda-app/favicons) can keep the icons of all of them ready:

```toml
[sites]
lists = ["https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt"]
```

## How it is made

The lists below are combined with the Dowdall rule that [Tranco](https://tranco-list.eu)
uses: a domain scores 1/rank in every list it appears in, and the scores add up. Only
domains that Majestic or the Chrome UX Report know as websites are kept, because
Umbrella counts DNS queries and also has API hosts.

| Source | Domains used | License |
| ------ | ------------ | ------- |
| [Majestic Million](https://majestic.com/reports/majestic-million) | 997,055 | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [Cisco Umbrella Popularity List](https://umbrella.cisco.com/blog/cisco-umbrella-1-million) | 319,859 | [free of charge](https://umbrella.cisco.com/blog/cisco-umbrella-1-million) |
| [Chrome UX Report top origins](https://github.com/zakird/crux-top-lists) | 767,613 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

The list is licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/),
because it is derived from the Chrome UX Report. It says how popular a site is, not
whether it is safe or suitable for everyone.
