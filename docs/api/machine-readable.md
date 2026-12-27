---
title: Machine-readable docs
description: OpenAPI, llms.txt, robots and security.txt.
---

# Machine-readable docs

All compiled into the binary. Names and absolute URLs come from `server.public_url`, else `https://{tls.domains[0]}`, else the request's `Host` header (validated, never cached).

| Path | What |
| ---- | ---- |
| `/` | JSON pointer: `name`, `version`, `description`, `docs`, `openapi`, `llms`, `example`, `source`, `author` and `sponsor`. Browsers (`Accept: text/html`) get the [Studio](../self-hosting/configuration.md#the-studio) instead; with a query string they are sent to the plain `/` first. A CDN must not store this address, and `CDN-Cache-Control: no-store` says so. |
| `/openapi.json` | OpenAPI 3.1, generated at start from the config: its origin, version and configured catalogs (as an enum). |
| `/llms.txt` | How to use the API, and how to [make an icon](../guide/create-icon.md) for somebody's site or app and [control the Studio](../guide/agents.md), for language models and agents ([llmstxt.org](https://llmstxt.org)). |
| `/sitemap.xml` | The URLs of `/openapi.json` and `/llms.txt`. |
| `/robots.txt` | Every bot may fetch and index everything, icons included. |
| `/.well-known/security.txt` | Where to report vulnerabilities ([RFC 9116](https://www.rfc-editor.org/rfc/rfc9116)), with an `Expires` six months ahead. |
| `/.well-known/api-catalog` | Links to the API description, its documentation, the health check, the license, the author and the sponsor page, as a link set ([RFC 9727](https://www.rfc-editor.org/rfc/rfc9727)). |

These docs are served at favicons.page/docs with their own [`llms.txt`](https://favicons.page/docs/llms.txt); add `.md` to a page's address for its Markdown.

With [`server.site_dir`](../self-hosting/site.md) the page at `/` is a build of the favicons.page site: search engines may index it, a query string does not redirect, and only clients that ask for `application/json` get the JSON pointer.

Pages name these addresses in their `<head>`, and `/` repeats them in a `Link` header: `service-desc` (OpenAPI), `service-doc`, `alternate` (`llms.txt`) and `api-catalog`. A documentation page also links to itself as Markdown. `/favicon.ico` is the service's own icon as a real ICO of 16, 32 and 48 px.

`GET /healthz` and `GET /metrics` are described in [Health and metrics](../self-hosting/metrics.md).
