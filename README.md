# Top sites

The most popular websites, one domain per line. A workflow rebuilds the lists every week
and updates a file when at least 3% of its sites changed.

| Websites | File |
| -------: | ---- |
| 100 | [top-100.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100.txt) |
| 500 | [top-500.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-500.txt) |
| 1,000 | [top-1k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-1k.txt) |
| 10,000 | [top-10k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-10k.txt) |
| 100,000 | [top-100k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt) |
| 200,000 | [top-200k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-200k.txt) |
| 300,000 | [top-300k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-300k.txt) |
| 400,000 | [top-400k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-400k.txt) |
| 500,000 | [top-500k.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-500k.txt) |
| 1,000,000 | [top-1m.txt](https://raw.githubusercontent.com/peleda-app/favicons/lists/top-1m.txt) |

Every file has the most popular sites of its size, sorted by name, so that a diff shows
which ones came and went.

[favicons](https://github.com/peleda-app/favicons) can keep the icons of a list ready:

```toml
[sites]
lists = ["https://raw.githubusercontent.com/peleda-app/favicons/lists/top-100k.txt"]
```

## How it is made

The lists below are combined with the Dowdall rule that [Tranco](https://tranco-list.eu)
uses: a domain scores 1/rank in every list it appears in, and the scores add up. Only
domains that Majestic or the Chrome UX Report know as websites are kept, because
Umbrella counts DNS queries and also has API hosts.

| Source | License |
| ------ | ------- |
| [Majestic Million](https://majestic.com/reports/majestic-million) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [Cisco Umbrella Popularity List](https://umbrella.cisco.com/blog/cisco-umbrella-1-million) | [free of charge](https://umbrella.cisco.com/blog/cisco-umbrella-1-million) |
| [Chrome UX Report top origins](https://github.com/zakird/crux-top-lists) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

The lists are licensed [CC BY-SA 4.0](LICENSE), because they are derived from the Chrome UX
Report. They say how popular a site is, not whether it is safe or suitable for everyone.
