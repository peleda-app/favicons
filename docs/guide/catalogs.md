---
title: Catalogs
description: Icons of self-hosted apps and brands by name.
---

# Catalogs

Catalogs serve icons by slug instead of by domain, with the same palettes, masks and badges. favicons.page carries about 46,000 of them, each response naming its license:

```html
<img src="https://favicons.page/color/simple-icons/github" width="32" height="32" alt="" />
<img src="https://favicons.page/color/selfhst/jellyfin/superellipse" width="40" height="40" alt="" />
```

| Catalog | License |
| ------- | ------- |
| [selfh.st icons](https://selfh.st/icons/) | CC BY 4.0 |
| [Simple Icons](https://simpleicons.org) | CC0 |
| [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons) | Apache-2.0 |
| [Devicon](https://devicon.dev) | MIT |
| [theSVG](https://github.com/GLINCKER/thesvg) | per icon |
| [Phosphor](https://phosphoricons.com): Fill, Duotone and Bold | MIT |
| [Lucide](https://lucide.dev) | ISC |
| [Iconify](https://github.com/iconify/icon-sets) sets such as Fluent Emoji | per set |

`/catalogs.json` lists the catalogs and `/catalogs/{id}.json` their slugs. The route, statuses and index formats are in [Catalog API](../api/catalogs.md).

On your own server, the [`catalogs` image](../self-hosting/install.md#images) has all of them built in, and [`[[catalogs]]`](../self-hosting/configuration.md#catalogs) adds others.

## Dashboards

Any dashboard that takes an icon URL works: [Homepage](https://gethomepage.dev) with ready-made badges, [Glance](https://github.com/glanceapp/glance) with monochrome masks tinted to its theme.

![Homepage before and after](../brand/homepage.png)

Logos stay trademarks of their owners whatever the file's license; show them to identify the brand, not to imply endorsement.
