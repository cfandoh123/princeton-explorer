"""Measured roofs for the buildings whose roofs no wall family can draw.

Run from the repository root, after scripts/surface.py and scripts/campus.py:
uv run --with numpy --with scipy --with "shapely>=2" --with rasterio scripts/shells.py
Then run scripts/campus.py again to apply the result.

Jadwin Gymnasium is three shells that step down the hill, and Lewis Library is a
cluster of curved metal volumes around a tower. For each building named in SHELLS, this
script reads the 2015 LiDAR surface over its footprint and writes scripts/shells.json:

id -> [x0, z0, step, columns, rows, heights]

heights are decimetres above the ground at the nodes of a square grid that starts at
x0, z0 in scene metres, row by row from the north-west corner. A node outside the
footprint takes the height of the nearest roof, so that the roof meets each wall at the
height the survey found there. A tower that scripts/parts.py found is left out in the
same way: the engine draws it as a block with walls, and the roof runs on beneath it.
"""

import json
import math
from pathlib import Path

import numpy as np
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy import ndimage
from shapely.geometry import Polygon

from common import cache, out

# Map id: the grid step in metres. A finer grid keeps more of a small, curved roof.
SHELLS = {
    "w27341529": 3.0,  # Jadwin Gymnasium
    "w131929874": 1.5,  # Lewis Library
}
CLEAR = 2.5  # metres above the ground: lower than this is a gap, not a roof

campus = json.loads((out / "campus.json").read_text(encoding="utf-8"))
surface = np.load(cache / "surface.npz")
last = surface["last"]
x0, z0 = float(surface["x0"]), float(surface["z0"])

result = {}
for b in campus["buildings"]:
    step = SHELLS.get(b["id"])
    if not step:
        continue
    footprint = Polygon(b["p"], b["holes"])
    l, t, r, d = footprint.bounds
    reach = step + 3
    col, row = math.floor(l - reach - x0), math.floor(t - reach - z0)
    patch = last[row : math.ceil(d + reach - z0), col : math.ceil(r + reach - x0)].astype(np.float64)
    # Cell (row, col) of the patch covers one square metre from this corner.
    corner = Affine.translation(x0 + col, z0 + row)
    within = rasterize([(footprint.buffer(-1.0), 1)], out_shape=patch.shape, transform=corner, fill=0).astype(bool)
    towers = [(Polygon(part[0]).buffer(1.5), 1) for part in b.get("parts", [])]
    if towers:
        within &= ~rasterize(towers, out_shape=patch.shape, transform=corner, fill=0).astype(bool)
    roof = ndimage.median_filter(patch, size=3)
    solid = within & (roof > CLEAR)
    nearest = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    filled = ndimage.uniform_filter(roof[tuple(nearest)], size=max(1, round(step)))

    gx, gz = l - step / 2, t - step / 2
    columns, rows = math.ceil((r - l) / step) + 2, math.ceil((d - t) / step) + 2
    xs, zs = gx + step * np.arange(columns), gz + step * np.arange(rows)
    # The middle of patch cell (i, j) lies half a metre in from its corner.
    grid = np.meshgrid(zs - (z0 + row) - 0.5, xs - (x0 + col) - 0.5, indexing="ij")
    heights = ndimage.map_coordinates(filled, grid, order=1, mode="nearest")
    result[b["id"]] = [round(gx, 2), round(gz, 2), step, columns, rows, [int(round(h * 10)) for h in heights.ravel()]]
    print(f"{b['name']}: {columns} x {rows} nodes at {step} m, {heights.min():.1f} to {heights.max():.1f} m above the ground")

Path("scripts/shells.json").write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")
