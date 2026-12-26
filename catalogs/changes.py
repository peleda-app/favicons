import collections
import hashlib
import json
import os
import pathlib
import sys

MAX_LOST = 0.02
LISTS = "lists"


def entry_hash(folder):
    digest = hashlib.sha256()
    for file in sorted(folder.iterdir()):
        data = file.read_bytes()
        if file.name == "meta.json":
            meta = json.loads(data)
            meta.pop("fetched_at", None)
            data = json.dumps(meta, sort_keys=True).encode()
        digest.update(f"{file.name}\0{len(data)}\0".encode())
        digest.update(data)
    return digest.hexdigest()[:16]


def read(path):
    if not path.is_file():
        return {}
    return dict(line.rsplit(" ", 1) for line in path.read_text().splitlines())


def compare(old, new):
    counts = collections.Counter()
    for key in old.keys() | new.keys():
        if key not in old:
            counts["added"] += 1
        elif key not in new:
            counts["removed"] += 1
        elif old[key] != new[key]:
            counts["updated"] += 1
    return counts


def lists_hash(folder):
    digest = hashlib.sha256()
    for file in sorted(folder.iterdir()):
        digest.update(f"{file.name}\0".encode())
        digest.update(hashlib.sha256(file.read_bytes()).digest())
    return digest.hexdigest()[:16]


def main(bundle, published, manifest):
    bundle = pathlib.Path(bundle)
    old = read(pathlib.Path(published))
    new = {p.name: entry_hash(p) for p in (bundle / "v4").iterdir() if p.is_dir()}
    lists = {LISTS: lists_hash(bundle / LISTS)}
    everything = new | lists
    pathlib.Path(manifest).write_text(
        "".join(f"{k} {everything[k]}\n" for k in sorted(everything))
    )
    lists_changed = old.pop(LISTS, None) != lists[LISTS]
    counts = compare(old, new)
    print(f"icons={len(new)}")
    for name in ("added", "updated", "removed"):
        print(f"{name}={counts[name]}")
    print(f"lists={'changed' if lists_changed else 'same'}")
    print(f"changed={'true' if counts or lists_changed else 'false'}")
    allowed = os.environ.get("ALLOW_REMOVED") == "true"
    if old and counts["removed"] > len(old) * MAX_LOST and not allowed:
        sys.exit(f"{counts['removed']} of {len(old)} icons are gone; a source is probably down. If they were removed on purpose, run the workflow by hand with allow_removed")


if __name__ == "__main__":
    main(*sys.argv[1:])
