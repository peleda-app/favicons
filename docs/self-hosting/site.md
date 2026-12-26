---
title: Running the site
description: How favicons.page serves its own page and this documentation.
---

# Running the site

Only favicons.page needs this. Your own server has the [Studio](./configuration.md#the-studio) without any setup.

`server.site_dir` names a folder with the favicons.page site: the `index.html` that `bun run build:site` in [`web/`](../../web) writes to `web/dist-site/` together with this documentation. The server then answers `/` with that page instead of the Studio, and `/docs/` with the documentation. This is how favicons.page runs; the `favicons:demo` image has it in `/site`. That image is only for favicons.page and stops at start with a warning; use `favicons:catalogs` on your own server. The files are read into memory once, and a missing page or missing documentation stops the start. Hidden files, symbolic links and unknown file types are skipped.

It works only on `https://favicons.page`: its links and requests name that address, and the policy blocks it elsewhere. Other hosts keep the built-in Studio.

The page differs from the Studio: it may be indexed, keeps its query string, carries the headers of a public website (`Strict-Transport-Security`, `Permissions-Policy` and so on) and reads its public numbers from stats.favicons.page. Old addresses of documentation pages and `/favicon.svg` redirect to their new places.

## Blog

The articles of [favicons.page/blog](https://favicons.page/blog/) are in their own branch, [`blog`](https://github.com/peleda-app/favicons/tree/blog), and only the `favicons:demo` image contains them. To build them into `web/dist-site/blog/`, check the branch out into `blog/`:

```bash
git worktree add blog blog
cd web && bun run build:site
```

A push to that branch checks the articles and builds the demo image again. The server serves `/blog/` when `site_dir` has a `blog` folder, and counts its [views](./metrics.md#blog-views).

## Page views

`[page_metrics]` counts views of the page on [`/metrics`](./metrics.md#page-views). All three lists are empty by default, and then nothing is counted:

| Key | What |
| --- | ---- |
| `referrers` | Registrable domain to a short name, such as `"github.com" = "github"`. Several domains may share a name. |
| `sources` | Allowed values of `utm_source`. |
| `campaigns` | Allowed values of `utm_campaign`. |

Each list holds up to 100 entries. Names have 1 to 40 lowercase letters, digits, dots, dashes or underscores; `none`, `internal` and `other` are taken. The server checks this at start. [config.example.toml](../../config.example.toml) has a list of common referrers to begin with. As an environment variable, `referrers` is `FAVICONS_PAGE_METRICS__REFERRERS='{"github.com"="github"}'`.
