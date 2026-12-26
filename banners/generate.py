#!/usr/bin/env python3
"""Draw banners with the model, style and scenes of banners.json.

  OPENROUTER_API_KEY=... python3 banners/generate.py favicon-sizes favicon-hash

Writes images/<address>.jpg (1200x630) and images/<address>.webp (480x252).
Needs ffmpeg, cjpeg and cwebp. With RAW=<folder> the answers of the model are kept
there and used again.
"""
import base64
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).parent
CONFIG = json.loads((HERE / "banners.json").read_text())


def draw(slug):
    body = {
        "model": CONFIG["model"],
        "messages": [{"role": "user", "content": f"{CONFIG['style']} The main object: {CONFIG['scenes'][slug]}."}],
        "modalities": ["image", "text"],
        "max_tokens": 4096,
        "image_config": {"aspect_ratio": CONFIG["aspect_ratio"]},
        "usage": {"include": True},
    }
    request = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        json.dumps(body).encode(),
        {"Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}", "Content-Type": "application/json"},
    )
    for attempt in range(3):
        with urllib.request.urlopen(request, timeout=300) as response:
            answer = json.load(response)
        images = answer["choices"][0]["message"].get("images") if answer.get("choices") else None
        if images:
            break
    else:
        sys.exit(f"{slug}: the model returned no picture")
    image = images[0]["image_url"]["url"]
    return base64.b64decode(image.split(",", 1)[1]), answer["usage"].get("cost", 0)


def save(picture, out):
    with tempfile.TemporaryDirectory() as tmp:
        source, large, small = (pathlib.Path(tmp, name) for name in ("in", "large.ppm", "small.png"))
        source.write_bytes(picture)
        run = lambda *command: subprocess.run(command, check=True)
        ffmpeg = ("ffmpeg", "-v", "error", "-y", "-i")
        run(*ffmpeg, source, "-vf", "scale=1200:-2:flags=lanczos,crop=1200:630", large)
        run(*ffmpeg, large, "-vf", "scale=480:252:flags=lanczos", small)
        run("cjpeg", "-quality", "70", "-optimize", "-progressive", "-outfile", f"{out}.jpg", large)
        run("cwebp", "-quiet", "-q", "78", "-m", "6", small, "-o", f"{out}.webp")


def banner(slug):
    folder = os.environ.get("RAW")
    kept = pathlib.Path(folder, slug) if folder else None
    if kept and kept.exists():
        picture, cost = kept.read_bytes(), 0
    else:
        picture, cost = draw(slug)
        if kept:
            kept.write_bytes(picture)
    save(picture, HERE.parent / "images" / slug)
    print(f"{slug}: ${cost:.3f}", flush=True)


if __name__ == "__main__":
    slugs = sys.argv[1:] or sys.exit(__doc__)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(banner, slugs))
