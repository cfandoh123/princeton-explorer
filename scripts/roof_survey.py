# /// script
# requires-python = ">=3.10"
# dependencies = ["laspy[lazrs]>=2.5,<3", "numpy>=1.26,<3", "shapely>=2,<3"]
# ///
"""Estimate dominant roof planes from public USGS LA B23 lidar.

Run `uv run scripts/roof_survey.py` at the repository root. Results are indexed
by raw campus.json footprint. Each row records local median ground and dominant
return elevation (both absolute metres), the fraction within 0.4 m of that
peak, 90th percentile elevation and sample count. Confirm estimates visually.
Solar panels, trees and rooftop equipment can all obscure a roof. Pass
--all for the wider Pasadena context and the exterior comparison ledger.
"""

import io
import json
import math
import sys
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

import laspy
import numpy as np
from shapely import Polygon, contains_xy

CACHE = Path(".cache/roofs")
URL = "https://usgs-lidar-public.s3.amazonaws.com/CA_LosAngeles_1_B23/"
R = 6378137
X0 = R * math.radians(-118.1253)
Y0 = R * math.asinh(math.tan(math.radians(34.1377)))


def fetch(key: str) -> bytes:
    path = CACHE / key
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(URL + key, timeout=45) as response:
            path.write_bytes(response.read())
    return path.read_bytes()


def tiles(full=False) -> Iterator[str]:
    # EPT is a progressive octree. Include coarse nodes as well as leaves.
    x, y, z, right, _, _ = json.loads(fetch("ept.json"))["bounds"]
    pending = ["0-0-0-0"]
    while pending:
        key = pending.pop()
        nodes = json.loads(fetch("ept-hierarchy/" + key + ".json"))
        for name, count in nodes.items():
            depth, i, j, k = map(int, name.split("-"))
            step = (right - x) / (2**depth)
            a, b, h = x + i * step, y + j * step, z + k * step
            if (
                a > X0 + (930 if full else 515)
                or a + step < X0 - (710 if full else 530)
                or b > Y0 + (1070 if full else 680)
                or b + step < Y0 - 680
                or h > 307
                or h + step < 195
            ):
                continue
            if count == -1:
                pending.append(name)
            elif count and depth <= 11:
                yield name


def load(key: str, full=False) -> np.ndarray:
    cloud = laspy.read(io.BytesIO(fetch("ept-data/" + key + ".laz")))
    x = np.degrees((np.asarray(cloud.x) - X0) / R) * 92240
    z = (34.1377 - np.degrees(np.arctan(np.sinh(np.asarray(cloud.y) / R)))) * 110935
    if full:
        keep = (x > -575) & (x < 755) & (z > -875) & (z < 550)
    else:
        keep = (abs(x) < 430) & (abs(z) < 565)
    return np.stack(
        [
            x[keep],
            z[keep],
            np.asarray(cloud.z)[keep],
            np.asarray(cloud.classification)[keep],
        ],
        axis=1,
    )


def survey(points: np.ndarray, building: dict) -> list[float] | None:
    shape = Polygon(building["p"], building["holes"]).buffer(0)
    a, b, c, d = shape.bounds
    x, z, _, _ = points.T
    near = points[(x > a - 5) & (x < c + 5) & (z > b - 5) & (z < d + 5)]
    x, z, y, kind = near.T
    grade = y[(kind == 2) & contains_xy(shape.buffer(4), x, z)]
    if not len(grade):
        return None
    ground = np.median(grade)
    roof = y[contains_xy(shape.buffer(-1), x, z) & (y > ground + 2.0)]
    if len(roof) < 20:
        return None
    # Reject sparse returns and show dispersion for stepped roofs and trees.
    buckets = np.bincount(np.rint(roof * 4).astype(int))
    peak = np.argmax(np.convolve(buckets, [1, 1, 1], mode="same")) / 4
    band = roof[np.abs(roof - peak) < 0.4]
    return [
        round(float(v), 2)
        for v in [
            ground,
            np.median(band),
            len(band) / len(roof),
            np.quantile(roof, 0.9),
            len(roof),
        ]
    ]


if __name__ == "__main__":
    full = "--all" in sys.argv
    keys = list(tiles(full))
    print(len(keys), "tiles", flush=True)
    with ThreadPoolExecutor(6) as pool:
        points = np.concatenate(list(pool.map(lambda key: load(key, full), keys)))
    print(
        len(points), "points", np.unique(points[:, 3], return_counts=True), flush=True
    )
    buildings = json.loads(Path("public/data/campus.json").read_text())["buildings"]
    # Sort once so each footprint only scans points in its own north/south strip.
    points = points[points[:, 1].argsort()]
    results = {}
    for i, b in enumerate(buildings):
        if full or b.get("code") or b["p"][0][0] < -305 or b.get("name") or 290 < b["p"][0][0] < 350:
            z = [v[1] for v in b["p"]]
            a, c = np.searchsorted(points[:, 1], [min(z) - 5, max(z) + 5])
            results[str(i)] = survey(points[a:c], b)
    output = "all.json" if full else "estimates.json"
    (CACHE / output).write_text(json.dumps(results, indent=2))
