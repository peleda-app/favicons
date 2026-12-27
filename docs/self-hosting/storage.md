---
title: Storage and cache
description: Cache backends, TTLs, disk caps, prerendered icons and the storage layout.
---

# Storage and cache

## Backends

`cache.storage` picks where icons live:

| Value | Store |
| ----- | ----- |
| `none` | Memory only, lost on restart |
| `/var/cache/favicons` | A local directory (also `file://…`) |
| `s3://bucket/prefix` | S3 or any S3-compatible store (MinIO, R2, Ceph, …) |
| `gs://bucket/prefix` | Google Cloud Storage |
| `az://container/prefix` | Azure Blob Storage |

`[cache.options]` is passed to `object_store` for regions, endpoints and credentials. TTLs are separate for real icons (`ttl_secs`, 7 days), missing icons, failures, too-new and blocked domains. Storage misses are remembered in memory for `absent_ttl_secs`.

On a local disk, cap the cache with `cache.max_disk_bytes` or `cache.max_disk_entries`: the least recently used domains are deleted until usage is back under 90% of the cap; [listed sites](./sites.md) go last. The cap costs no memory per icon; a background pass walks the directory when usage crosses it, at most once a minute, otherwise once an hour. On object storage use lifecycle rules.

## Prerendered icons

`cache.seed` points at a read-only directory consulted when the working cache has no entry: `.pack` files made by `favicons pack DIR OUT.pack`, then a `v4/` tree. The directory is never written to or evicted. For sites, a copy of the same entry in the working cache wins.

The `favicons:catalogs` image has its icon catalogs in `/catalogs`, in one `.pack` file: a sorted index plus the data, instead of tens of thousands of small files. Sites are not prerendered: the server fetches each one on its first request, or in the background when it is [on a list](./sites.md).

The lists of those catalogs are next to the pack, in `lists/`. The server reads them at start and serves their icons only from the image: it never downloads, renders or refreshes them, and an old copy in the cache volume is ignored. So an updated image shows its new icons at once.

`FAVICONS_CACHE__SEED=/catalogs` is set in the image, so a config file of your own does not switch the catalogs off. An empty `FAVICONS_CACHE__SEED=` does. A bundle of your own comes from the same two commands the image is built with:

```bash
favicons prerender --config catalogs.toml   # writes v4/ and lists/ into cache.storage
favicons pack DIR DIR/catalogs.pack         # then v4/ can be deleted
```

An icon that cannot be downloaded is tried again twice, after 15 seconds and after a minute. With `--previous DIR`, a folder with an older pack, an icon that still cannot be downloaded is taken from there. `--reuse` takes every icon with an unchanged address from the older pack and downloads only the rest. That is much faster, but misses a picture that changed under the same address, so leave it out now and then. Icons that were drawn by older code or are no longer in the catalog are never taken over.

## Layout

```
{prefix}/v4/{domain}/meta.json
{prefix}/v4/{domain}/{color|mono}.svg
```

A new layout version starts with an empty cache. On a local directory the server removes older layouts (`v3`, …) in the background on start; object stores keep them until you delete them.

```json
{
  "domain": "github.com",
  "fetched_at": 1795132800,
  "status": "ok",
  "color": "original",
  "mono": "original",
  "mono_source": "mask-icon",
  "etags": { "color.svg": "…", "mono.svg": "…" }
}
```

`status` is one of `ok`, `not-found`, `fetch-failed`, `too-new`, `blocked`. Each slot holds the vector origin (`original` / `traced`) or `null`. The service always serves icons itself; storage is never exposed to clients.
