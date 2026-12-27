---
title: Health and metrics
description: The health check and every Prometheus metric with its labels.
---

# Health and metrics

`GET /healthz` answers `200 ok` on the public and the admin listener.

`GET /metrics` is Prometheus text on the admin listener only (`server.admin_listen`). Never expose it publicly.

| Metric | Type |
| ------ | ---- |
| `favicons_requests_total` | counter |
| `favicons_served_cache_total`, `favicons_canonical_redirects_total` | counter |
| `favicons_rate_limited_total`, `favicons_shed_total` | counter |
| `favicons_fetch_{ok,not_found,failed,too_new,blocked}_total` | counter |
| `favicons_decode_errors_total` | counter |
| `favicons_fallback_total{reason}` | counter |
| `favicons_queue_length`, `favicons_fetch_running` | gauge |
| `favicons_blocklist_entries`, `favicons_catalog_entries` | gauge |
| `favicons_responses_total{kind,client}` | counter |
| `favicons_response_seconds{kind}` | histogram |
| `favicons_fetch_stage_seconds{stage}` | histogram |
| `favicons_icon_source_total{source}` | counter |
| `favicons_candidates_total{source,result}` | counter |
| `favicons_fetch_errors_total{stage,reason}` | counter |
| `favicons_fetch_results_total{result,refresh}` | counter |
| `favicons_create_total{result}` | counter |
| `favicons_sites{state}` | gauge |
| `favicons_sites_fetched_total{result}` | counter |
| `favicons_sites_retries_total` | counter |
| `favicons_page_views_total{referrer}` | counter |
| `favicons_page_campaigns_total{source,campaign}` | counter |
| `favicons_blog_views_total{article,referrer}` | counter |

Every label value comes from a fixed list: no domain, address or text of a request ever appears. Histograms have `_bucket`, `_sum` and `_count`, so percentiles can be computed over several servers:

```
histogram_quantile(0.95, sum by (le, kind) (rate(favicons_response_seconds_bucket[5m])))
```

## Requests

`favicons_responses_total` counts every icon request once, by its final answer. `favicons_requests_total` is older and also counts redirects and refusals; `/stats` still reports it. The JSON, text and page addresses are not icon requests, and neither are CORS preflights.

| `kind` | Answer |
| ------ | ------ |
| `icon` | `200` with a real icon. |
| `fallback` | `200` with a generated one. |
| `not_modified` | `304`. |
| `redirect` | `301` to the canonical address. |
| `not_found` | `404`, also for any path the server does not know, and any other refusal such as `405`. |
| `rate_limited` | `429`. |
| `unavailable` | `503`: overload, a timeout or a catalog that is still loading. |
| `nested` | Any answer to a request from another favicons server (`X-Favicons-Fetch`). |

`client` is read from the `Sec-Fetch-Site` header and nothing else: `first_party` for `same-origin` and `same-site`, `third_party` for `cross-site`, `unknown` for everything else, such as apps, servers, image proxies and an address opened directly. `Referer`, `Origin` and `utm_*` parameters of icon requests are never read.

`favicons_response_seconds` is the time until the answer is ready, by the same `kind`.

## Fetching

These count the fetches that requests cause. Prerendered catalogs, overrides read at start, probes for placeholder icons and jobs that only recompute the colours of a cached icon are left out.

| `stage` | Time spent |
| ------- | ---------- |
| `queue` | Waiting for a free worker. |
| `age` | Looking up the age of the domain. |
| `dns` | Checking that the site resolves; a second observation for its BIMI record. |
| `connect` | A new connection: DNS, TCP and TLS together. Reused connections are not counted. |
| `html`, `manifest`, `image` | One download each, with its redirects and connections. |
| `decode_wait` | Waiting for a free decoder; not part of the stages below. |
| `parse` | Reading HTML or a manifest in the sandbox. |
| `render` | Turning an image into an SVG. |
| `palette`, `mono` | Reading the colours, making the monochrome icon. |
| `total` | The whole job after the queue, up to the stored icon. |

`favicons_fetch_results_total` counts every fetch once: `result` is `ok`, `not_found`, `failed`, `too_new` or `blocked`, and `refresh="true"` means that the server already had an icon. A failed refresh keeps the old icon but counts as a failure, here and in the older `favicons_fetch_*_total`.

`favicons_icon_source_total` counts which source gave the colour icon, once per successful job; `favicons_candidates_total` counts every image tried, with the `result` `ok`, `fetch_failed` or `rejected`.

| `source` | Where the image was named |
| -------- | ------------------------- |
| `link_icon`, `apple_touch` | A `<link>` in the page. |
| `manifest`, `manifest_guessed` | A web app manifest the page links to, or one found at a usual address. |
| `default_path` | `/favicon.ico` or `/apple-touch-icon.png`, not named anywhere. |
| `bimi`, `thesvg`, `catalog`, `upstream` | The BIMI record, theSVG, an icon catalog, an upstream provider. |

`reason` of `favicons_fetch_errors_total` is `dns`, `connect`, `timeout`, `status_4xx`, `status_5xx`, `too_large`, `redirects`, `forbidden` (an address the fetch policy refuses), `decode` or `other`. Its `stage` is where the error ended the step, so a failed connection counts under `html`, `manifest` or `image`, and a job over `fetch.job_timeout_ms` under `total`.

## Listed sites

`favicons_sites` counts the sites of [`sites.lists`](./sites.md) by `state`: `ready` has an icon, `missing` was checked and has none or is blocked, `waiting` was never fetched, or the server has not read it from the cache since the start. `favicons_sites_fetched_total` counts their background fetches with the same `result` as above. `favicons_sites_retries_total` counts those among them for a site that failed or had no icon the last time; when `failed` grows together with it, old failures are repeated and the network is probably fine. Background fetches are left out of every other fetch metric except `favicons_fetch_running` and `favicons_decode_errors_total`.

## Uploads

`favicons_create_total` counts the files sent to [Create icon](./configuration.md#creating-icons): `ok`, `unreadable` (not a picture the server can read), `refused` (too large, too many, or not from the Studio of this server) and `busy` (no free place, or the render server did not answer). Uploads are not part of the request and fetch metrics.

## Page views

Both exist only when [`page_metrics`](./site.md#page-views) has lists, and count only browsers that open `/` with `server.site_dir` set. A `304` is a view too.

- `referrer` is `none` without a `Referer`, `internal` for the server's own domain and its subdomains, the name from `page_metrics.referrers`, or `other`.
- `source` and `campaign` are the values of `utm_source` and `utm_campaign` when they are listed, `none` when missing, else `other`. A request with neither is not counted, and other `utm_*` parameters are ignored.

## Blog views

`favicons_blog_views_total` counts browsers that open an article of the [blog](./site.md#blog). `article` is the name of its file, `index` for the list of articles; unknown addresses are not counted. `referrer` is the same as above, and without `page_metrics.referrers` every other site is `other`. Crawlers that ask for HTML are counted too.

```
topk(10, sum by (article) (increase(favicons_blog_views_total[7d])))
sum by (referrer) (increase(favicons_blog_views_total{article!="index"}[7d]))
```
