"""Every tree on the survey, measured from the 2015 LiDAR canopy.

Run from the repository root, after scripts/surface.py:
uv run --with numpy --with scipy --with "shapely>=2" --with rasterio scripts/canopy.py
Then run scripts/campus.py again to apply the result.

OpenStreetMap maps about a hundred of the campus's trees. The point cloud saw all of
them. This script takes the one-metre canopy raster, removes buildings and water, smooths
it and takes each local peak as a tree top. A tall tree claims a wider circle than a
short one, so a broad oak is one tree and not five. scripts/trees.json then lists each
tree as x, z, evergreen, height and crown radius, in scene metres.

evergreen  1 where few pulses reached the ground under the crown. The survey was flown
           from 12 April to 23 May 2015, before most leaves were out, so a bare oak lets
           most pulses through and a pine or a spruce stops them
height     the highest first return within a metre and a half of the top
radius     how far the crown stays above 60% of the tree's height, up to half the
           distance to the next tree

A lamp post, a flagpole or a wire also returns a pulse well above the ground. A peak
with nothing around it at half its height is dropped as one of those. Trees planted or
felled since 2015 are not corrected.
"""

import json
from pathlib import Path

import numpy as np
import shapely as s
from rasterio.features import rasterize
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.geometry import Polygon

from common import cache, out

LOWEST = 4.0  # metres: anything shorter is a shrub or a hedge
EVERGREEN = 0.1  # share of pulses reaching the ground, below which a crown is evergreen

surface = np.load(cache / "surface.npz")
canopy, shots, through = surface["canopy"].astype(np.float32), surface["shots"], surface["through"]
x0, z0 = float(surface["x0"]), float(surface["z0"])
campus = json.loads((out / "campus.json").read_text(encoding="utf-8"))

solid = [(Polygon(b["p"], b["holes"]).buffer(1.5), 1) for b in campus["buildings"]]
solid += [(Polygon(a[0], a[3] if len(a) > 3 else None).buffer(0.5), 1) for a in campus["areas"] if a[1] in ("water", "pitch")]
blocked = rasterize(solid, out_shape=canopy.shape, transform=(1, 0, x0, 0, 1, z0), fill=0, dtype="uint8").astype(bool)
# Nothing in Princeton grows past forty metres: a taller return is a mast or a crane.
canopy[blocked | (canopy > 40)] = 0

smooth = ndimage.gaussian_filter(canopy, 1.1)
tops = np.zeros(canopy.shape, dtype=bool)
# A taller tree is the only peak in a wider window.
for low, high, size in ((LOWEST, 8, 5), (8, 14, 7), (14, 21, 9), (21, 60, 11)):
    band = (smooth >= low) & (smooth < high)
    tops |= band & (smooth == ndimage.maximum_filter(smooth, size=size))
rows, cols = np.nonzero(tops)

# Crowns are broad. A pole or a wire is one cell wide.
body = ndimage.uniform_filter((canopy >= 0.5 * np.maximum(smooth, 1)).astype(np.float32), size=5) * 25
keep = body[rows, cols] >= 7
rows, cols = rows[keep], cols[keep]

height = ndimage.maximum_filter(canopy, size=3)[rows, cols]
keep = height >= LOWEST
rows, cols, height = rows[keep], cols[keep], height[keep]

# Ground returns under the crown, over a five-metre window.
reached = ndimage.uniform_filter(through.astype(np.float32), size=5)
fired = ndimage.uniform_filter(shots.astype(np.float32), size=5)
open_share = reached[rows, cols] / np.maximum(fired[rows, cols], 1e-3)
evergreen = (open_share < EVERGREEN) & (height >= 6)

# Crown radius: outwards along eight spokes until the canopy falls below 60% of the top.
radius = np.zeros(len(rows), dtype=np.float32)
spokes = [(np.cos(a), np.sin(a)) for a in np.arange(8) * np.pi / 4]
for k, (r, c, h) in enumerate(zip(rows, cols, height)):
    reach = []
    for du, dv in spokes:
        step = 1
        while step < 12:
            rr, cc = int(round(r + dv * step)), int(round(c + du * step))
            if not (0 <= rr < canopy.shape[0] and 0 <= cc < canopy.shape[1]) or canopy[rr, cc] < 0.6 * h:
                break
            step += 1
        reach.append(step - 0.5)
    radius[k] = np.median(reach)
points = np.column_stack([cols + x0 + 0.5, rows + z0 + 0.5])
gap, _ = cKDTree(points).query(points, k=2)
radius = np.minimum(radius, np.maximum(1.2, gap[:, 1] * 0.62))

trees = [
    [round(float(x), 1), round(float(z), 1), int(e), round(float(h), 1), round(float(r), 1)]
    for (x, z), e, h, r in zip(points, evergreen, height, radius)
]
Path("scripts/trees.json").write_text(json.dumps(trees, separators=(",", ":")), encoding="utf-8")
grounds = s.union_all([Polygon(ring) for ring in campus["grounds"]])
on_campus = int(s.contains_xy(grounds, points[:, 0], points[:, 1]).sum())
print("trees", len(trees), "on University land", on_campus, "evergreen", int(evergreen.sum()))
print("height: median", round(float(np.median(height)), 1), "90th percentile", round(float(np.quantile(height, 0.9)), 1),
      "tallest", round(float(height.max()), 1))
print("crown radius: median", round(float(np.median(radius)), 1), "ground reached under crowns: quartiles",
      [round(float(q), 2) for q in np.quantile(open_share, [0.1, 0.25, 0.5, 0.75])])
