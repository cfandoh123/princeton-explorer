"""Measure building heights from the 2015 DVRPC LiDAR point cloud.

Run from the repository root, after scripts/campus.py and scripts/relief.py:
uv run --with "laspy>=2.5,<3" --with numpy --with "shapely>=2" --with rasterio --with pyproj scripts/heights.py
Then run scripts/campus.py again to apply the result.

The nine 1,500 m point-cloud tiles total 3.2 GB and are cached in .cache/las. For each
footprint, inset by one metre, the script takes the last return of every pulse that lies
more than 2.5 m above the bare-earth model. Last returns pass through much of a tree
canopy, so overhanging branches bias a roof less. scripts/heights.json then records, by
building id: ground, height, eave, ridge, flat share, sample count, pitched share and slope.

ground  median bare-earth elevation under the footprint, metres above NAVD88
height  the dominant roof level above ground when at least 45% of returns lie within
        0.4 m of it (a flat roof), otherwise the median return (a pitched roof)
eave    10th percentile of the returns above ground
ridge   97th percentile, which also catches towers and roof equipment
flat    share of returns within 0.4 m of the dominant level
pitched share of the roof, on a one-metre grid of its highest returns, that climbs between
        0.3 and 2.5 m per metre. A pitched roof slopes nearly everywhere. A stepped flat
        roof slopes only at its steps
slope   median of that climb over the pitched part, in metres of rise per metre

The survey was flown in April and May 2015. A building finished later shows whatever
stood on its site then, so check anything newer by hand. Trees, solar arrays and
rooftop plant can all read as roof.
"""

import json
from pathlib import Path
from urllib.request import urlretrieve

import laspy
import numpy as np
import rasterio
import shapely as s
from affine import Affine
from pyproj import Transformer
from rasterio.features import rasterize

import place
from common import cache, out

SOURCE = "https://njogis-elevation.s3.us-west-2.amazonaws.com/DVRPC_2015_QL2/Classified_LAS/"
TILE = 1500
CELL = 0.5
CLEAR = 2.5
NOISE = (7, 18)

buildings = json.loads((out / "campus.json").read_text(encoding="utf-8"))["buildings"]
project = Transformer.from_crs(4326, 6347, always_xy=True)


def survey_grid(c):
    lon = place.LON0 + c[:, 0] / place.M_LON
    lat = place.LAT0 - c[:, 1] / place.M_LAT
    return np.column_stack(project.transform(lon, lat))


shapes = []
for b in buildings:
    g = s.transform(s.Polygon(b["p"], b["holes"]).buffer(0), survey_grid)
    inset = g.buffer(-1)
    if inset.is_empty or inset.area < 0.3 * g.area:
        inset = g.buffer(-0.3)
    shapes.append(inset if not inset.is_empty else g)

# Tiles that cover the place bounds. A footprint that crosses the edge is measured
# from the part inside.
corners = survey_grid(
    np.array([[place.X0, place.Z0], [place.X1, place.Z0], [place.X0, place.Z1], [place.X1, place.Z1]])
)
west, south = corners.min(axis=0)
east, north = corners.max(axis=0)
(cache / "las").mkdir(exist_ok=True)
labels, roofs, grounds = [], [], {}
cells = np.zeros(len(buildings) + 1)
graded, grades = [], []
for e in range(int(west // TILE) * TILE, int(east) + 1, TILE):
    for n in range(int(south // TILE) * TILE, int(north) + 1, TILE):
        name = f"18TWK{e // 1000 % 1000:03d}{n // 1000 % 1000:03d}"
        with rasterio.open(cache / (name + ".img")) as src:
            assert abs(src.bounds.left - e) < 2 and abs(src.bounds.bottom - n) < 2, name
            dem = src.read(1).astype(np.float32)
            left, upper = src.bounds.left, src.bounds.top
        size = int(TILE / CELL)
        tile = s.box(left, upper - TILE, left + TILE, upper)
        inside = [(g, i + 1) for i, g in enumerate(shapes) if g.intersects(tile)]
        if not inside:
            continue
        label = rasterize(
            inside,
            out_shape=(size, size),
            transform=Affine(CELL, 0, left, 0, -CELL, upper),
            fill=0,
            dtype="int32",
        )
        # Bare earth beneath each footprint, sampled once per label cell.
        rows, cols = np.nonzero(label)
        under = dem[(rows * CELL).astype(int), (cols * CELL).astype(int)]
        for i in np.unique(label[rows, cols]):
            grounds.setdefault(int(i), []).append(under[label[rows, cols] == i])

        path = cache / "las" / (name + ".las")
        if not path.exists():
            urlretrieve(SOURCE + name + ".las", path)
        count = kept = 0
        # The highest roof return in each square metre, and whose roof it is.
        surface = np.full((TILE, TILE), -np.inf, dtype=np.float32)
        owner = np.zeros((TILE, TILE), dtype=np.int32)
        with laspy.open(path) as reader:
            for points in reader.chunk_iterator(3_000_000):
                x, y, z = np.asarray(points.x), np.asarray(points.y), np.asarray(points.z)
                last = np.asarray(points.return_number) == np.asarray(points.number_of_returns)
                last &= ~np.isin(np.asarray(points.classification), NOISE)
                col = ((x - left) / CELL).astype(int)
                row = ((upper - y) / CELL).astype(int)
                last &= (col >= 0) & (col < size) & (row >= 0) & (row < size)
                col, row, z = col[last], row[last], z[last]
                tag = label[row, col]
                above = z - dem[(row * CELL).astype(int), (col * CELL).astype(int)]
                keep = (tag > 0) & (above > CLEAR) & (above < 90)
                labels.append(tag[keep])
                roofs.append(z[keep].astype(np.float32))
                metre = (row[keep] // 2, col[keep] // 2)
                np.maximum.at(surface, metre, z[keep].astype(np.float32))
                owner[metre] = tag[keep]
                count += len(x)
                kept += int(keep.sum())
        # Climb to the next cell east and the next cell south, within one roof.
        here = owner[:-1, :-1]
        same = (here > 0) & (here == owner[:-1, 1:]) & (here == owner[1:, :-1])
        climb = np.hypot(
            surface[:-1, 1:] - surface[:-1, :-1], surface[1:, :-1] - surface[:-1, :-1]
        )[same]
        cells += np.bincount(here[same], minlength=len(cells))
        pitched = (climb >= 0.3) & (climb <= 2.5)
        graded.append(here[same][pitched])
        grades.append(climb[pitched])
        print(name, f"{count:,} points, {kept:,} roof returns", flush=True)

labels = np.concatenate(labels)
roofs = np.concatenate(roofs)
order = np.argsort(labels, kind="stable")
labels, roofs = labels[order], roofs[order]
starts = np.searchsorted(labels, np.arange(1, len(buildings) + 2))
graded, grades = np.concatenate(graded), np.concatenate(grades)
order = np.argsort(graded, kind="stable")
graded, grades = graded[order], grades[order]
slopes = np.searchsorted(graded, np.arange(1, len(buildings) + 2))

result = {}
for i, b in enumerate(buildings):
    z = roofs[starts[i] : starts[i + 1]]
    under = grounds.get(i + 1)
    # Enough returns to trust: a few dozen, and a fair share of the roof area.
    if under is None or len(z) < max(30, 0.5 * shapes[i].area):
        continue
    ground = float(np.median(np.concatenate(under)))
    buckets = np.bincount(np.rint((z - z.min()) * 4).astype(int))
    peak = np.argmax(np.convolve(buckets, [1, 1, 1], mode="same")) / 4 + z.min()
    band = z[np.abs(z - peak) < 0.4]
    flat = len(band) / len(z)
    level = float(np.median(band)) if flat >= 0.45 else float(np.median(z))
    result[b["id"]] = [
        round(ground, 2),
        round(level - ground, 2),
        round(float(np.quantile(z, 0.1)) - ground, 2),
        round(float(np.quantile(z, 0.97)) - ground, 2),
        round(flat, 2),
        len(z),
    ]
    climbs = grades[slopes[i] : slopes[i + 1]]
    if cells[i + 1] >= 20:
        result[b["id"]] += [
            round(len(climbs) / cells[i + 1], 2),
            round(float(np.median(climbs)), 2) if len(climbs) else 0,
        ]

Path("scripts/heights.json").write_text(
    json.dumps(result, separators=(",", ":")), encoding="utf-8"
)
campus = [b for b in buildings if b.get("campus")]
print("measured", len(result), "of", len(buildings), "buildings")
print("campus measured", sum(b["id"] in result for b in campus), "of", len(campus))
print("campus without a measurement:")
for b in campus:
    if b["id"] not in result:
        print("  ", b["id"], b["name"] or "(unnamed)", round(s.Polygon(b["p"]).area), "m2")
