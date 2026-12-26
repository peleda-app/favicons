#!/usr/bin/env python3
import argparse
import csv
import gzip
import io
import ipaddress
import pathlib
import shutil
import sys
import urllib.request
import zipfile

SOURCES = {
    "majestic": {
        "name": "Majestic Million",
        "url": "https://downloads.majestic.com/majestic_million.csv",
        "license": "CC BY 3.0",
        "license_url": "https://creativecommons.org/licenses/by/3.0/",
        "home": "https://majestic.com/reports/majestic-million",
    },
    "umbrella": {
        "name": "Cisco Umbrella Popularity List",
        "url": "https://s3-us-west-1.amazonaws.com/umbrella-static/top-1m.csv.zip",
        "license": "free of charge",
        "license_url": "https://umbrella.cisco.com/blog/cisco-umbrella-1-million",
        "home": "https://umbrella.cisco.com/blog/cisco-umbrella-1-million",
    },
    "crux": {
        "name": "Chrome UX Report top origins",
        "url": "https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/current.csv.gz",
        "license": "CC BY-SA 4.0",
        "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "home": "https://github.com/zakird/crux-top-lists",
    },
}
PSL_URL = "https://publicsuffix.org/list/public_suffix_list.dat"
DEPTH = 1_000_000
SIZES = [100, 500, 1_000, 10_000, 100_000, 200_000, 300_000, 400_000, 500_000, 1_000_000]
CHECKED = 100_000
RAW = "https://raw.githubusercontent.com/peleda-app/favicons/lists"
MIN_KEPT = 0.7
MIN_CHANGED = 0.03


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "favicons-lists-ci"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


class Suffixes:
    def __init__(self, text):
        self.rules, self.wild, self.exceptions = set(), set(), set()
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("//"):
                continue
            rule = line.split()[0].lower()
            try:
                rule = rule.encode("idna").decode("ascii")
            except UnicodeError:
                pass
            if rule.startswith("!"):
                self.exceptions.add(rule[1:])
            elif rule.startswith("*."):
                self.wild.add(rule[2:])
            else:
                self.rules.add(rule)

    def registrable(self, host):
        labels = host.split(".")
        for i in range(len(labels)):
            candidate = ".".join(labels[i:])
            parent = ".".join(labels[i + 1:])
            if candidate in self.exceptions:
                return candidate
            if candidate in self.rules or (parent and parent in self.wild):
                return ".".join(labels[i - 1:]) if i > 0 else None
        return ".".join(labels[-2:]) if len(labels) >= 2 else None


def host_of(entry):
    entry = entry.strip().lower()
    if "://" in entry:
        entry = entry.split("://", 1)[1]
    entry = entry.split("/", 1)[0].split(":", 1)[0].rstrip(".")
    if not entry or "." not in entry:
        return None
    try:
        ipaddress.ip_address(entry)
        return None
    except ValueError:
        pass
    if not all(c.isalnum() or c in "-." for c in entry):
        return None
    return entry


def majestic(raw):
    rows = csv.reader(io.StringIO(raw.decode("utf-8", "replace")))
    next(rows, None)
    for row in rows:
        if len(row) > 2 and row[0].isdigit():
            yield int(row[0]), row[2]


def umbrella(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        text = z.read(z.namelist()[0]).decode("utf-8", "replace")
    for row in csv.reader(io.StringIO(text)):
        if len(row) > 1 and row[0].isdigit():
            yield int(row[0]), row[1]


def crux(raw):
    rows = csv.reader(io.StringIO(gzip.decompress(raw).decode("utf-8", "replace")))
    next(rows, None)
    for row in rows:
        if len(row) > 1 and row[1].isdigit():
            yield int(row[1]), row[0]


PARSERS = {"majestic": majestic, "umbrella": umbrella, "crux": crux}


def ranks(entries, suffixes):
    best = {}
    for rank, entry in entries:
        if rank > DEPTH:
            continue
        host = host_of(entry)
        domain = host and suffixes.registrable(host)
        if domain and rank < best.get(domain, DEPTH + 1):
            best[domain] = rank
    return best


def combine(lists, limit):
    score = {}
    for best in lists.values():
        for domain, rank in best.items():
            score[domain] = score.get(domain, 0.0) + 1.0 / rank
    web = lists["majestic"].keys() | lists["crux"].keys()
    return sorted((d for d in score if d in web), key=lambda d: (-score[d], d))[:limit]


def name(size):
    if size % 1_000_000 == 0:
        return f"top-{size // 1_000_000}m.txt"
    return f"top-{size // 1_000}k.txt" if size % 1_000 == 0 else f"top-{size}.txt"


def page(sites, size):
    return "\n".join([
        f"# The {size:,} most popular websites, in alphabetical order.",
        "# From Majestic Million, the Cisco Umbrella Popularity List and the Chrome UX Report.",
        "# License: CC BY-SA 4.0. How it is made: https://github.com/peleda-app/favicons/tree/lists",
        *sorted(sites),
        "",
    ])


def readme():
    lines = [
        "# Top sites",
        "",
        "The most popular websites, one domain per line. A workflow rebuilds the lists every week",
        f"and updates a file when at least {MIN_CHANGED:.0%} of its sites changed.",
        "",
        "| Websites | File |",
        "| -------: | ---- |",
        *(f"| {size:,} | [{name(size)}]({RAW}/{name(size)}) |" for size in SIZES),
        "",
        "Every file has the most popular sites of its size, sorted by name, so that a diff shows",
        "which ones came and went.",
        "",
        "[favicons](https://github.com/peleda-app/favicons) can keep the icons of a list ready:",
        "",
        "```toml",
        "[sites]",
        f'lists = ["{RAW}/{name(CHECKED)}"]',
        "```",
        "",
        "## How it is made",
        "",
        "The lists below are combined with the Dowdall rule that [Tranco](https://tranco-list.eu)",
        "uses: a domain scores 1/rank in every list it appears in, and the scores add up. Only",
        "domains that Majestic or the Chrome UX Report know as websites are kept, because",
        "Umbrella counts DNS queries and also has API hosts.",
        "",
        "| Source | License |",
        "| ------ | ------- |",
    ]
    for meta in SOURCES.values():
        lines.append(
            f"| [{meta['name']}]({meta['home']}) | "
            f"[{meta['license']}]({meta['license_url']}) |"
        )
    lines += [
        "",
        "The lists are licensed [CC BY-SA 4.0](LICENSE), because they are derived from the Chrome UX",
        "Report. They say how popular a site is, not whether it is safe or suitable for everyone.",
        "",
    ]
    return "\n".join(lines)


def domains(path):
    lines = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    return [line for line in lines if line and not line.startswith("#")]


def problem(top, old):
    if len(top) < max(SIZES):
        return f"only {len(top):,} of {max(SIZES):,} domains"
    if old and len(set(top[:CHECKED]) & set(old)) < len(old) * MIN_KEPT:
        return f"less than {MIN_KEPT:.0%} of the previous list is left; a source is probably broken"
    return None


def current(path, sites, size):
    old = domains(path)
    if len(old) == size and path.read_text(encoding="utf-8") == page(old, size):
        if len(set(sites) - set(old)) < size * MIN_CHANGED:
            return page(old, size)
    return page(sites, size)


def write(out, top, previous):
    out.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        text = current(previous / name(size), top[:size], size)
        (out / name(size)).write_text(text, encoding="utf-8")
    (out / "README.md").write_text(readme(), encoding="utf-8")
    shutil.copyfile(pathlib.Path(__file__).with_name("LICENSE"), out / "LICENSE")


def main():
    ap = argparse.ArgumentParser(description="Build the list of popular sites in the lists branch")
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("out"), help="a directory")
    ap.add_argument("--previous", type=pathlib.Path, default=pathlib.Path("previous"),
                    help="a directory with the published lists, to notice a broken source")
    ap.add_argument("--input", nargs=2, action="append", metavar=("SOURCE", "FILE"), default=[],
                    help="use a downloaded copy instead of fetching, e.g. --input majestic majestic.csv")
    ap.add_argument("--psl", help="a downloaded public_suffix_list.dat")
    args = ap.parse_args()

    local = {k: v for k, v in args.input}
    suffixes = Suffixes(open(args.psl, encoding="utf-8").read() if args.psl else fetch(PSL_URL).decode())
    lists = {}
    for key, meta in SOURCES.items():
        raw = open(local[key], "rb").read() if key in local else fetch(meta["url"])
        best = ranks(PARSERS[key](raw), suffixes)
        if not best:
            sys.exit(f"{key}: no domains parsed")
        lists[key] = best
        print(f"{key}: {len(best):,} registrable domains", file=sys.stderr)

    top = combine(lists, max(SIZES))
    wrong = problem(top, domains(args.previous / name(CHECKED)))
    if wrong:
        sys.exit(wrong)
    write(args.out, top, args.previous)
    print(f"wrote {len(SIZES)} lists to {args.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
