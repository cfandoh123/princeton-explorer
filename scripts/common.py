from pathlib import Path
from urllib.request import urlopen, Request
import json
import place

cache = Path(".cache")
cache.mkdir(exist_ok=True)
out = Path(place.OUT)


def fetch(name, url, data=None):
    path = cache / name
    if not path.exists():
        body = urlopen(
            Request(url, data=data, headers={"User-Agent": "campus-explorer-pipeline/0.1"}),
            timeout=180,
        ).read()
        if not body:
            raise ValueError("No data: " + url)
        path.write_bytes(body)
    return path.read_bytes()


def save(name, d):
    out.mkdir(parents=True, exist_ok=True)
    (out / (name + ".json")).write_text(
        json.dumps(d, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
