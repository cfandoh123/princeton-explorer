"""Princeton Stadium, measured from the 2015 LiDAR surface.

Run from the repository root, after scripts/surface.py and scripts/campus.py:
uv run --with numpy --with scipy --with "shapely>=2" --with rasterio scripts/stadium.py
Then run scripts/campus.py again to apply the result.

The map draws the seating bowl as one footprint with the field as its courtyard. It
leaves out the wall building that wraps the bowl on three sides. This script measures
both and writes scripts/stadium.json:

bowl   the id of the seating bowl on the map
rim    for each outer wall of the bowl, in the order of its ring, how high the seating
       stands above the ground just inside that wall. The engine slopes the seating
       from there down to the field
walls  the wall building, traced where solid surface stands 16 m or more above the
       ground around the bowl: each piece is a ring and its height

A tree that tall beside the wall is left out because pulses pass through it: only
cells where the last return lies within two metres of the first are counted.
"""

import json
import math
from pathlib import Path

import numpy as np
import shapely as s
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage
from shapely.geometry import Polygon, shape

from common import cache, out

TALL = 16.0  # metres above the ground: the wall building, clear of the seating below it
REACH = 48  # metres around the bowl to look for the wall

campus = json.loads((out / "campus.json").read_text(encoding="utf-8"))
bowl = next(b for b in campus["buildings"] if b.get("kind") == "stadium" and b["holes"])
ring = bowl["p"]
surface = np.load(cache / "surface.npz")
first, last = surface["canopy"], surface["last"]
x0, z0 = float(surface["x0"]), float(surface["z0"])

# Seating height just inside each outer wall of the bowl.
rim = []
for (x, z), (X, Z) in zip(ring, ring[1:] + ring[:1]):
    length = math.hypot(X - x, Z - z)
    a, c = (X - x) / length, (Z - z) / length
    heights = []
    for u in np.arange(min(2, length / 2), max(length - 2, length / 2) + 0.01, 1.0):
        for inwards in (1.0, 2.0, 3.0):
            # The outward normal of a wall running along (a, c) is (-c, a).
            px, pz = x + a * u + c * inwards, z + c * u - a * inwards
            heights.append(float(first[int(pz - z0), int(px - x0)]))
    rim.append(round(float(np.quantile(heights, 0.7)), 1))

footprint = Polygon(ring)
l, t, r, d = footprint.buffer(REACH).bounds
rows, cols = slice(int(t - z0), int(d - z0)), slice(int(l - x0), int(r - x0))
solid = (last[rows, cols] >= TALL) & (first[rows, cols] - last[rows, cols] < 2.0)
transform = (1, 0, int(l - x0) + x0, 0, 1, int(t - z0) + z0)
near = rasterize([(footprint.buffer(REACH), 1)], out_shape=solid.shape, transform=transform, fill=0, dtype="uint8").astype(bool)
inside = rasterize([(footprint.buffer(-1.0), 1)], out_shape=solid.shape, transform=transform, fill=0, dtype="uint8").astype(bool)
mask = ndimage.binary_opening(ndimage.binary_closing(solid & near & ~inside, iterations=2), iterations=2)

walls = []
heights = first[rows, cols]
labels, count = ndimage.label(mask)
for geometry, value in shapes(labels.astype("int32"), mask=mask, transform=Affine(*transform)):
    piece = shape(geometry).buffer(1.5).buffer(-1.5).simplify(1.2)
    if piece.geom_type != "Polygon" or piece.area < 250:
        continue
    piece = s.geometry.polygon.orient(Polygon(piece.exterior), -1.0)
    height = float(np.median(heights[labels == value]))
    walls.append([[[round(x, 2), round(z, 2)] for x, z in list(piece.exterior.coords)[:-1]], round(height, 2)])
walls.sort(key=lambda wall: -Polygon(wall[0]).area)

Path("scripts/stadium.json").write_text(
    json.dumps({"bowl": bowl["id"], "rim": rim, "walls": walls}, separators=(",", ":")), encoding="utf-8")
print("bowl", bowl["id"], "outer walls", len(ring), "rim heights", rim)
for wall in walls:
    print("wall piece", round(Polygon(wall[0]).area), "m2", len(wall[0]), "corners", wall[1], "m high")
