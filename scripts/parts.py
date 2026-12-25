"""Towers and stepped roofs, measured from the 2015 LiDAR surface.

Run from the repository root, after scripts/surface.py:
uv run --with numpy --with scipy --with "shapely>=2" --with rasterio scripts/parts.py
Then run scripts/campus.py again to apply the result.

scripts/heights.py gives each building one height. A hall with a tower, or a laboratory
that steps up in blocks, needs more. For each measured building this script lays the roof
returns on a one-metre grid turned to the building's longest wall and writes, by building
id, to scripts/parts.json:

level  for a flat roof, the lowest level that covers a fair share of the footprint. It
       replaces the single height
parts  the parts that stand above the rest, each an outline in scene metres and the
       height of its top above the building's ground. Then the height of its eaves where
       the part has a pitched roof of its own, as a dining hall does, and otherwise 0.
       Then the height of the pinnacles or turrets on a tower, or the top again
gables for a pitched roof, the walls of the outline, counted from 0, that end a wing in a
       gable and not a hip

A pitched roof is compared with the roof the engine will draw: a slope climbing from every
eave at the measured pitch. A part is whatever stands more than three metres above that
and reaches two metres above its ridge. A tower is peeled from a higher roof beside it
where three metres of height hold almost no returns, as a tower's sheer walls do not.
A wing ends in a gable where the roof just inside its end wall is nearer the ridge than
the eaves. A flat roof is split at each step of two and a half metres or more.

The survey was flown in spring 2015. A tree that overhangs a roof can read as a part, so
a part whose height carries on beyond the wall is dropped. Check anything surprising by
hand, and list a building in SKIP to leave it alone.
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
import shapely as s
from rasterio.features import rasterize, shapes
from scipy import ndimage
from shapely import affinity
from shapely.geometry import Polygon

from common import cache, out

STEP = 2.5  # a flat roof steps by at least this much between levels
RISE = 3.0  # a part stands at least this far above a pitched roof
SMALLEST = 9  # square metres
UTILITY = {"storage_tank", "shed", "utility", "garage", "stadium", "roof", "construction"}
SKIP = set()

grid = json.loads((out / "relief.json").read_text(encoding="utf-8"))
datum = grid["origin"]
buildings = json.loads((out / "campus.json").read_text(encoding="utf-8"))["buildings"]
measured = json.loads(Path("scripts/heights.json").read_text(encoding="utf-8"))
roofs = np.load(cache / "roofs.npz")
surface = np.load(cache / "surface.npz")
last, x0, z0 = surface["last"], float(surface["x0"]), float(surface["z0"])
# Returns are filed under the order the buildings had when scripts/surface.py ran.
filed = {str(name): k for k, name in enumerate(roofs["ids"])}
starts = np.searchsorted(roofs["label"], np.arange(len(filed) + 1))
solid = [Polygon(b["p"], b["holes"]).buffer(0) for b in buildings]
everything = s.STRtree(solid)
debug = set(sys.argv[1:])


def longest_wall(ring):
    best, angle = 0, 0
    for (x, z), (X, Z) in zip(ring, ring[1:] + ring[:1]):
        length = math.hypot(X - x, Z - z)
        if length > best:
            best, angle = length, math.degrees(math.atan2(Z - z, X - x))
    return angle


def tidy(mask, least):
    """Fill pinholes and drop specks, keeping steps square."""
    mask = ndimage.binary_closing(mask, np.ones((3, 3)), border_value=0)
    mask = ndimage.binary_opening(mask, np.ones((2, 2)))
    regions, count = ndimage.label(mask)
    sizes = ndimage.sum_labels(mask, regions, np.arange(1, count + 1))
    return np.isin(regions, 1 + np.flatnonzero(sizes >= least))


def outlines(mask, left, upper, footprint):
    """Outlines of the true cells, squared to the walls of the footprint."""
    found = []
    for shape, value in shapes(mask.astype(np.uint8), mask=mask):
        part = affinity.translate(s.geometry.shape(shape), left, upper).intersection(footprint)
        # A strip of lower roof under two and a half metres wide between a part and the
        # wall is a parapet or a measuring error, so the part runs to the wall.
        rest = footprint.difference(part).buffer(-1.25, join_style="mitre").buffer(1.3, join_style="mitre")
        part = footprint.difference(rest).buffer(-0.8, join_style="mitre").buffer(0.8, join_style="mitre")
        for piece in s.get_parts(part.intersection(footprint)):
            if piece.geom_type == "Polygon" and piece.area >= SMALLEST:
                found.append(Polygon(piece.exterior).simplify(0.7))
    return found


def peel(mask, top):
    """The tower in a group of high cells: what stands above three metres of thin air."""
    heights = top[mask]
    if len(heights) < 2 * SMALLEST:
        return None, math.inf
    low = float(heights.min())
    bins = np.bincount(((heights - low) * 2).astype(int))
    sparse = bins <= max(1, 0.012 * len(heights))
    run = 0
    for k in range(len(bins)):
        run = run + 1 if sparse[k] else 0
        if run >= 6 and bins[k + 1:].sum() >= SMALLEST and bins[:k - run + 1].sum() >= SMALLEST:
            cut = low + (k - run / 2 + 0.5) / 2
            upper = tidy(mask & (top > cut), SMALLEST)
            if upper.any():
                return upper, cut
            return None, math.inf
    return None, math.inf


def gable_ends(ring, centre, spin, top, left, upper_edge, eave, slope, ridge):
    """Walls that end a wing and have the roof standing high just inside them."""
    points = np.array(ring, dtype=float) - [centre.x, centre.y]
    points = np.column_stack([
        centre.x + points[:, 0] * math.cos(spin) - points[:, 1] * math.sin(spin),
        centre.y + points[:, 0] * math.sin(spin) + points[:, 1] * math.cos(spin),
    ])
    count = len(points)
    area = sum(points[k][0] * points[(k + 1) % count][1] - points[(k + 1) % count][0] * points[k][1] for k in range(count))
    sign = -1 if area < 0 else 1
    cross = lambda p, q: p[0] * q[1] - p[1] * q[0]
    ends = []
    for k in range(count):
        a, c = points[k], points[(k + 1) % count]
        along, before, after = c - a, a - points[k - 1], points[(k + 2) % count] - c
        length, first, second = (float(np.hypot(*v)) for v in (along, before, after))
        if not 3.2 <= length <= 16 or min(first, second) < max(2.5, 0.35 * length):
            continue
        if np.dot(before, after) / (first * second) > -0.8:
            continue
        # Both corners turn outwards.
        if cross(before, along) * sign <= 0 or cross(along, after) * sign <= 0:
            continue
        inward = np.array([along[1], -along[0]]) / length * (-sign)
        seen = []
        for share in (0.3, 0.4, 0.5, 0.6, 0.7):
            for depth in (0.8, 1.6, 2.4):
                u, v = a + along * share + inward * depth
                col, line = int(u - left), int(v - upper_edge)
                if 0 <= line < top.shape[0] and 0 <= col < top.shape[1]:
                    seen.append(top[line, col])
        if not seen:
            continue
        peak = min(slope * length / 2, ridge - eave)
        if np.mean(seen) - eave > max(1.2, 0.5 * peak):
            ends.append(k)
    return ends


result = {}
for i, b in enumerate(buildings):
    row = measured.get(b["id"])
    if not row or b["source"] != "lidar" or b["name"] in SKIP or b.get("kind") in UTILITY:
        continue
    if b["id"] not in filed:
        continue
    lo, hi = starts[filed[b["id"]]], starts[filed[b["id"]] + 1]
    if hi - lo < 60:
        continue
    turn = longest_wall(b["p"])
    centre = solid[i].centroid
    footprint = affinity.rotate(solid[i], -turn, origin=centre)
    spin = math.radians(-turn)
    dx, dz = roofs["x"][lo:hi] - centre.x, roofs["z"][lo:hi] - centre.y
    u = centre.x + dx * math.cos(spin) - dz * math.sin(spin)
    v = centre.y + dx * math.sin(spin) + dz * math.cos(spin)
    ground = row[0] - datum
    up = roofs["y"][lo:hi] - ground
    left, upper_edge, right, lower = footprint.bounds
    left, upper_edge = math.floor(left), math.floor(upper_edge)
    wide, deep = math.ceil(right) - left, math.ceil(lower) - upper_edge
    within = rasterize([(footprint, 1)], out_shape=(deep, wide), fill=0, dtype="uint8",
                       transform=(1, 0, left, 0, 1, upper_edge), all_touched=False).astype(bool)
    if within.sum() < 12:
        continue
    col, line = (u - left).astype(int), (v - upper_edge).astype(int)
    ok = (col >= 0) & (col < wide) & (line >= 0) & (line < deep)
    col, line, up = col[ok], line[ok], up[ok]
    if len(up) < 60:
        continue
    # The median return in each cell, so one stray point does not make a spike.
    order = np.lexsort((up, line * wide + col))
    cell = (line * wide + col)[order]
    first = np.flatnonzero(np.r_[True, cell[1:] != cell[:-1]])
    count = np.diff(np.r_[first, len(cell)])
    top = np.full(deep * wide, np.nan, dtype=np.float32)
    top[cell[first]] = up[order][first + count // 2]
    top = top.reshape(deep, wide)
    # The highest return in each cell, which keeps the pinnacles the median loses.
    tip = np.full(deep * wide, -np.inf, dtype=np.float32)
    np.maximum.at(tip, line * wide + col, up.astype(np.float32))
    tip = tip.reshape(deep, wide)
    empty = np.isnan(top)
    if empty.all():
        continue
    near = ndimage.distance_transform_edt(empty, return_distances=False, return_indices=True)
    top = ndimage.median_filter(top[tuple(near)], size=3)

    share, slope = (row[6:8] if len(row) > 6 else (0, 0))
    pitched = share >= 0.42 and slope >= 0.2
    found = []
    entry = {}
    if pitched:
        # The roof the engine draws: see fabric() in src/walls.js.
        inset = ndimage.distance_transform_edt(within)
        slope = min(1.3, max(0.3, slope))
        rise = slope * float(inset.max())
        level, low, high = row[1], row[2], row[3]
        if high - low < 2:
            low, high = level - 1, level + 1
        eave = max(2.4, min(low, level - 0.4), level - rise / 2)
        cap = max(1, high + 0.6 - eave)
        ridge = eave + min(rise, cap)
        model = eave + np.minimum(slope * inset, min(rise, cap))
        queue = [tidy(within & (top - model > RISE), SMALLEST)]
        while queue:
            mask = queue.pop()
            upper, ceiling = peel(mask, top)
            if upper is not None:
                queue.append(upper)
            for part in outlines(mask, left, upper_edge, footprint):
                found.append(dict(part=part, ceiling=ceiling, floor=ridge + 2))
        entry["gables"] = gable_ends(b["p"], centre, spin, top, left, upper_edge, eave, slope, ridge)
    else:
        heights = top[within]
        # Levels are the peaks of the height histogram that are a step apart.
        bins = np.bincount(np.clip(np.rint(heights * 2), 0, 400).astype(int), minlength=402)
        smooth = np.convolve(bins, [1, 2, 3, 2, 1], mode="same")
        least = max(SMALLEST, 0.03 * len(heights))
        peaks = [k for k in range(1, 401)
                 if smooth[k] >= smooth[k - 1] and smooth[k] > smooth[k + 1] and bins[max(0, k - 2):k + 3].sum() >= least]
        levels = []
        for k in sorted(peaks, key=lambda k: -smooth[k]):
            if all(abs(k / 2 - other) >= STEP for other in levels):
                levels.append(k / 2)
        levels.sort()
        if not levels:
            continue
        # The roof starts at the lowest level that covers a tenth of the footprint.
        covers = [np.mean(np.abs(heights - level) < STEP / 2) for level in levels]
        base = next((level for level, cover in zip(levels, covers) if cover >= 0.1), levels[0])
        entry["level"] = round(float(np.median(heights[np.abs(heights - base) < STEP / 2])), 2)
        for level in levels:
            if level - base < STEP:
                continue
            mask = tidy(within & (top > level - STEP / 2), SMALLEST)
            for part in outlines(mask, left, upper_edge, footprint):
                found.append(dict(part=part, level=level))

    parts = []
    for item in found:
        part, level = item["part"], item.get("level")
        cells = rasterize([(part, 1)], out_shape=(deep, wide), fill=0, dtype="uint8",
                          transform=(1, 0, left, 0, 1, upper_edge)).astype(bool) & within
        inside = top[cells & (top < item.get("ceiling", math.inf))]
        if len(inside) < SMALLEST * 0.6:
            continue
        eaves = None
        if level is None:
            height = float(np.quantile(inside, 0.8))
            if height < item["floor"]:
                continue
            # A large part whose upper half is spread over several metres has a pitched
            # roof of its own. A tower's returns crowd at its deck.
            if len(inside) >= 150 and height - float(np.quantile(inside, 0.3)) >= 2.5:
                eaves = float(np.quantile(inside, 0.12))
        else:
            near_level = inside[np.abs(inside - level) < STEP / 2]
            height = float(np.median(near_level)) if len(near_level) else level
        back = affinity.rotate(part, turn, origin=centre)
        # A tree that overhangs the roof carries on at the same height beyond the wall.
        rim = back.buffer(3).difference(solid[i].buffer(0.8))
        for j in everything.query(rim):
            rim = rim.difference(solid[j].buffer(0.8))
        beyond = 0.0
        if rim.area > 4:
            l, t, r, d = (int(math.floor(value)) for value in rim.bounds)
            l, t = max(l, int(x0)), max(t, int(z0))
            r, d = min(r, int(x0) + last.shape[1] - 1), min(d, int(z0) + last.shape[0] - 1)
            if r > l and d > t:
                window = rasterize([(rim, 1)], out_shape=(d - t + 1, r - l + 1), fill=0, dtype="uint8",
                                   transform=(1, 0, l, 0, 1, t)).astype(bool)
                tall = last[t - int(z0):d - int(z0) + 1, l - int(x0):r - int(x0) + 1] > height - 3
                beyond = float((tall & window).sum()) / max(1, window.sum())
        if beyond > 0.3 and rim.area > 0.25 * back.buffer(3).area:
            if b["name"] in debug:
                print("   dropped as canopy", round(back.area), round(height, 1), round(beyond, 2))
            continue
        ring = [[round(x, 2), round(z, 2)] for x, z in list(s.geometry.polygon.orient(back, -1).exterior.coords)[:-1]]
        # Pinnacles and turrets stand above the deck of a tower.
        tips = tip[cells & np.isfinite(tip)]
        peak = float(np.quantile(tips, 0.97)) if level is None and not eaves and len(tips) else height
        parts.append([ring, round(height, 2), round(eaves or 0, 2), round(max(peak, height), 2)])
    # A turret on a tower is part of the tower: its height becomes the tower's peak.
    shapes_ = [Polygon(part[0]) for part in parts]
    for small, turret in zip(shapes_, parts):
        if small.area >= 25:
            continue
        for big, tower in zip(shapes_, parts):
            if tower is not turret and 25 <= big.area < 400 and not tower[2] and big.intersection(small).area > 0.6 * small.area:
                tower[3] = max(tower[3], turret[1])
                turret[1] = None
                break
    parts = [part for part in parts if part[1] is not None]
    if parts:
        entry["parts"] = sorted(parts, key=lambda part: part[1])
    if entry:
        result[b["id"]] = entry
    if b["name"] in debug:
        print(b["name"], b["id"], "pitched" if pitched else "flat", "h", b["h"], entry.get("level"),
              [(round(Polygon(part[0]).area), *part[1:]) for part in entry.get("parts", [])], "gables", entry.get("gables"))

Path("scripts/parts.json").write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
with_parts = [b for b in buildings if "parts" in result.get(b["id"], {})]
gabled = [b for b in buildings if result.get(b["id"], {}).get("gables")]
print("pitched roofs", sum(1 for e in result.values() if "gables" in e), "with a gable", len(gabled),
      "gable ends", sum(len(result[b["id"]]["gables"]) for b in gabled),
      "on campus", sum(1 for b in gabled if b.get("campus")))
print("buildings with parts", len(with_parts), "of", len(result), "measured; on campus",
      sum(1 for b in with_parts if b.get("campus")))
print("parts", sum(len(result[b["id"]]["parts"]) for b in with_parts))
