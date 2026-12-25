"""Roof and canopy surfaces from the 2015 DVRPC LiDAR point cloud, in scene metres.

Run from the repository root, after scripts/campus.py and scripts/relief.py:
uv run --with "laspy>=2.5,<3" --with numpy --with "shapely>=2" --with rasterio --with pyproj scripts/surface.py

One pass over the nine point-cloud tiles in .cache/las writes two working files that
scripts/parts.py and scripts/canopy.py read. Neither is committed.

.cache/surface.npz  one-metre rasters over the survey grid of public/data/<place>/relief.json.
                    Cell [row, col] covers x0 + col to x0 + col + 1 and z0 + row to z0 + row + 1.
    canopy   highest first return above the bare-earth model, in metres
    last     highest last return above the bare-earth model
    shots    number of last returns
    through  number of last returns within a metre of the ground. Under a bare tree most
             pulses reach the ground, and under an evergreen few do
.cache/roofs.npz    every last return over a building footprint and clear of the ground
    label    index of the building in ids
    ids      the id of each building, in the order campus.json had when this ran
    x, z     scene position
    y        height above the scene origin
"""

import json

import laspy
import numpy as np
import rasterio
import shapely as s
from affine import Affine
from pyproj import Transformer
from rasterio.features import rasterize

import place
from common import cache, out

TILE = 1500
CLEAR = 2.5
NOISE = (7, 18)
FINE = 0.5

grid = json.loads((out / "relief.json").read_text(encoding="utf-8"))
x0, z0, width, height, datum = grid["x0"], grid["z0"], grid["width"], grid["height"], grid["origin"]
buildings = json.loads((out / "campus.json").read_text(encoding="utf-8"))["buildings"]
to_survey = Transformer.from_crs(4326, 6347, always_xy=True)
to_globe = Transformer.from_crs(6347, 4326, always_xy=True)

# Footprints on a half-metre grid, so a return is given to the right roof at a party wall.
label = rasterize(
    [(s.Polygon(b["p"], b["holes"]).buffer(0), i + 1) for i, b in enumerate(buildings)],
    out_shape=(int(height / FINE), int(width / FINE)),
    transform=Affine(FINE, 0, x0, 0, FINE, z0),
    fill=0,
    dtype="int32",
)

canopy = np.zeros((height, width), dtype=np.float32)
last = np.zeros((height, width), dtype=np.float32)
shots = np.zeros((height, width), dtype=np.uint16)
through = np.zeros((height, width), dtype=np.uint16)
kept = []

corners = np.array([[x0, z0], [x0 + width, z0], [x0, z0 + height], [x0 + width, z0 + height]])
lon = place.LON0 + corners[:, 0] / place.M_LON
lat = place.LAT0 - corners[:, 1] / place.M_LAT
east, north = to_survey.transform(lon, lat)
for e in range(int(min(east) // TILE) * TILE, int(max(east)) + 1, TILE):
    for n in range(int(min(north) // TILE) * TILE, int(max(north)) + 1, TILE):
        name = f"18TWK{e // 1000 % 1000:03d}{n // 1000 % 1000:03d}"
        with rasterio.open(cache / (name + ".img")) as src:
            dem = src.read(1).astype(np.float32)
            left, upper = src.bounds.left, src.bounds.top
        count = 0
        with laspy.open(cache / "las" / (name + ".las")) as reader:
            for points in reader.chunk_iterator(4_000_000):
                e_, n_, h = np.asarray(points.x), np.asarray(points.y), np.asarray(points.z)
                count += len(h)
                number = np.asarray(points.return_number)
                final = number == np.asarray(points.number_of_returns)
                ok = ~np.isin(np.asarray(points.classification), NOISE)
                col = (e_ - left).astype(int)
                row = (upper - n_).astype(int)
                ok &= (col >= 0) & (col < TILE) & (row >= 0) & (row < TILE)
                e_, n_, h, number, final = e_[ok], n_[ok], h[ok], number[ok], final[ok]
                above = h - dem[row[ok], col[ok]]
                lon, lat = to_globe.transform(e_, n_)
                x = (lon - place.LON0) * place.M_LON
                z = (place.LAT0 - lat) * place.M_LAT
                inside = (x >= x0) & (x < x0 + width) & (z >= z0) & (z < z0 + height) & (above < 90)
                x, z, h, above, number, final = (a[inside] for a in (x, z, h, above, number, final))
                cell = ((z - z0).astype(int), (x - x0).astype(int))
                first = number == 1
                np.maximum.at(canopy, (cell[0][first], cell[1][first]), above[first].astype(np.float32))
                np.maximum.at(last, (cell[0][final], cell[1][final]), above[final].astype(np.float32))
                np.add.at(shots, (cell[0][final], cell[1][final]), 1)
                low = final & (above < 1)
                np.add.at(through, (cell[0][low], cell[1][low]), 1)
                tag = label[((z - z0) / FINE).astype(int), ((x - x0) / FINE).astype(int)]
                roof = final & (tag > 0) & (above > CLEAR)
                kept.append(
                    np.column_stack([tag[roof] - 1, x[roof], z[roof], h[roof] - datum]).astype(np.float32)
                )
        print(name, f"{count:,} points", flush=True)

np.savez_compressed(
    cache / "surface.npz", canopy=canopy, last=last, shots=shots, through=through,
    x0=x0, z0=z0,
)
kept = np.concatenate(kept)
order = np.argsort(kept[:, 0], kind="stable")
kept = kept[order]
np.savez_compressed(
    cache / "roofs.npz",
    label=kept[:, 0].astype(np.int32), x=kept[:, 1], z=kept[:, 2], y=kept[:, 3],
    ids=np.array([b["id"] for b in buildings]),
)
print("roof returns", f"{len(kept):,}", "cells with a return", int((shots > 0).sum()), "of", shots.size)
