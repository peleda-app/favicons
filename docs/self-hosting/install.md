---
title: Install
description: Docker Compose, a single container, release binaries or cargo.
---

# Install

## Docker Compose

```bash
curl -O https://raw.githubusercontent.com/peleda-app/favicons/main/docker-compose.yml
docker compose up -d
```

This uses the `catalogs` image: the server together with 39,000 ready-made icons. For a 9 MB download without them, change the tag to `latest` in both places; see [Images](#images).

It starts `api` and an isolated `renderer` with no network, a read-only root, no capabilities and a seccomp-confined worker process per image. See [Render sandbox](../security/sandbox.md).

## A single container

Images are still decoded in seccomp-confined child processes:

```bash
docker run -d --name favicons -p 8080:8080 \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  -v favicons-cache:/var/cache/favicons \
  -e FAVICONS_CACHE__STORAGE=/var/cache/favicons \
  favicons/favicons:catalogs
```

```bash
curl -sI http://localhost:8080/color/github.com
```

```
HTTP/1.1 200 OK
content-type: image/svg+xml
etag: "b154cb1768af4678af57"
cache-control: public, max-age=604800, stale-while-revalidate=86400
cdn-cache-control: public, max-age=2592000, stale-while-revalidate=604800, stale-if-error=604800
x-icon-source: cache
x-icon-domain: github.com
x-icon-style: color
x-icon-vector: original
```

Open `http://localhost:8080/` in a browser for the Studio: look a site up, pick a style and copy the code with your server's address in it.

## Images

`ghcr.io/peleda-app/favicons`, also on Docker Hub as `favicons/favicons`, is a `scratch` image with one static binary, running as uid 65534.

- **`catalogs`** is the one to start with. It adds [17 icon catalogs](../guide/catalogs.md), already rendered: the server reads them from the image and downloads nothing for them. They take about 180 MB of disk and 10 MB of memory. To get new icons, update the image.
- **`latest`** is the server alone, about 9 MB to download, for small machines or when icons of sites are all you need.

Both take [catalogs of your own](./configuration.md#catalogs).

| Tag | Follows |
| --- | ------- |
| `catalogs` | The newest release with every catalog, updated when the catalogs change |
| `catalogs-1.2.3` | The same for one release |
| `latest` | The newest release without catalogs |
| `1`, `1.2`, `1.2.3` | Releases without catalogs |
| `main` | The main branch, ahead of the newest release |
| `demo` | The main branch with every catalog and [the site](./site.md). Only for favicons.page: it does not start on other servers, use `catalogs` instead. |
| `sha-<commit>` | One exact build |

Every tag is for amd64 and arm64. The catalogs are checked every night, and the `catalogs` tags move when icons were added, updated or removed, not only when the code changes. That includes `catalogs-1.2.3`, so pin a digest when the content must not change. `/catalogs/manifest.txt` in the image lists every icon with a hash.

Every image is signed; see [Verifying builds](../security/hardening.md#verifying-builds).

### Moving from the favicons.page image

`ghcr.io/peleda-app/favicons.page` is now the `catalogs` tag of the same image as everything else. Change one line and restart; the config, the cache volume and the icon URLs stay the same:

```diff
- image: ghcr.io/peleda-app/favicons.page:latest
+ image: ghcr.io/peleda-app/favicons:catalogs
```

The old name gets the same updates until 31 March 2027; after that the image stays available but no longer changes. It prints a notice at start and shows one instead of the Studio; icons are served as before.

## Binaries and cargo

Each [release](https://github.com/peleda-app/favicons/releases) carries static binaries as `favicons-<version>-<arch>-linux-musl` (x86_64 and aarch64) with a `SHA256SUMS` file. `cargo install favicons` builds the API from crates.io. From a checkout, with [bun](https://bun.sh) to build the Studio page (skip the first line to run the API alone):

```bash
(cd web && bun install --frozen-lockfile && bun run build)
cargo run --release -- --config config.example.toml
```

## Next

- [Configuration](./configuration.md)
- [Storage and cache](./storage.md)
- [HTTPS](./tls.md)
- [Small servers](./small-server.md)
