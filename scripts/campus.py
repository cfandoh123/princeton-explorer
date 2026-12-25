"""Princeton footprints, paths, ground areas and trees from OpenStreetMap, in scene metres.

Run from the repository root: uv run --with shapely scripts/campus.py
Heights come from scripts/heights.json where the 2015 LiDAR measured the building, and
otherwise from OpenStreetMap tags or an estimate. Towers, stepped roofs and gable ends
come from scripts/parts.json. Run scripts/heights.py, scripts/surface.py and
scripts/parts.py to refresh the survey, then this script again to apply it.
"""

from collections import Counter
from pathlib import Path
from urllib.parse import quote
import json
import re
import xml.etree.ElementTree as ET

import shapely as s
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, substring, unary_union

import place
import schedule
from common import fetch, save

bbox = f"{place.SOUTH},{place.WEST},{place.NORTH},{place.EAST}"
# Whole ways and multipolygons, including their nodes outside the bounds, so that
# the lake and the streets can be clipped cleanly instead of losing vertices.
query = (
    "[out:xml][timeout:120];"
    f'(way({bbox});relation["type"="multipolygon"]({bbox});node["natural"="tree"]({bbox}););'
    "(._;>;);out body;"
)
try:
    root = ET.fromstring(
        fetch(
            "princeton-osm.xml",
            "https://overpass-api.de/api/interpreter",
            ("data=" + quote(query)).encode(),
        )
    )
    assert len(root.findall("way")) > 100
except Exception:
    root = ET.fromstring(
        fetch(
            "princeton-osm-api.xml",
            "https://api.openstreetmap.org/api/0.6/map?bbox="
            f"{place.WEST},{place.SOUTH},{place.EAST},{place.NORTH}",
        )
    )


def tags(e):
    return {t.get("k"): t.get("v") for t in e.findall("tag")}


frame = box(place.X0, place.Z0, place.X1, place.Z1)
nodes = {n.get("id"): place.xy(n.get("lon"), n.get("lat")) for n in root.findall("node")}
ways = {
    w.get("id"): (
        tags(w),
        [nodes[n.get("ref")] for n in w.findall("nd") if n.get("ref") in nodes],
    )
    for w in root.findall("way")
}


def ring(r):
    return [[round(x, 2), round(z, 2)] for x, z in list(r.coords)[:-1]]


def polygons(g):
    for part in s.get_parts(g.buffer(0)):
        if part.geom_type == "Polygon" and not part.is_empty:
            yield part


def assemble(ids):
    lines = [LineString(ways[i][1]) for i in ids if i in ways and len(ways[i][1]) > 1]
    return unary_union(list(polygonize(unary_union(lines)))) if lines else Polygon()


def ground(t):
    """Ground cover class for a closed shape, or None."""
    if (
        t.get("natural") == "water"
        or t.get("leisure") == "swimming_pool"
        or t.get("waterway") == "riverbank"
    ):
        return "water"
    if t.get("natural") == "wood" or t.get("landuse") == "forest":
        return "wood"
    if t.get("leisure") == "pitch":
        return "pitch"
    if (
        t.get("landuse") in ("grass", "meadow", "recreation_ground", "village_green")
        or t.get("leisure") in ("garden", "park", "golf_course")
        or t.get("natural") == "grassland"
    ):
        return "grass"
    if t.get("amenity") == "parking" and t.get("parking") not in (
        "multi-storey",
        "underground",
    ):
        return "lot"
    if t.get("highway") in ("pedestrian", "footway") and t.get("area") == "yes":
        return "paved"


# Every closed shape with its tags: multipolygon relations first, then plain ways.
shapes = []
borrowed = set()
for r in root.findall("relation"):
    t = tags(r)
    if t.get("type") != "multipolygon":
        continue
    members = [m for m in r.findall("member") if m.get("type") == "way"]
    outer = [m.get("ref") for m in members if m.get("role") != "inner"]
    g = assemble(outer)
    if g.is_empty:
        continue
    holes = assemble([m.get("ref") for m in members if m.get("role") == "inner"])
    if not holes.is_empty:
        g = g.difference(holes)
    # Older relations keep their tags on the outer way.
    if len(t) == 1 and outer and outer[0] in ways:
        t = {**ways[outer[0]][0], **t}
        borrowed.add(outer[0])
    shapes.append(("r" + r.get("id"), t, g))
for i, (t, p) in ways.items():
    if i not in borrowed and len(p) > 3 and p[0] == p[-1]:
        g = Polygon(p)
        if g.area > 0:
            shapes.append(("w" + i, t, g))

# University land decides which buildings count as campus rather than context.
# Princeton Theological Seminary is a separate institution and stays context.
grounds = unary_union(
    [
        g.buffer(0)
        for _, t, g in shapes
        if t.get("amenity") in ("university", "college")
        and "Princeton University" in t.get("name", "") + t.get("operator", "")
    ]
)

LEVEL = 3.7
LOW = {"garage", "garages", "shed", "hut", "kiosk", "greenhouse", "service"}
HOMES = {"house", "detached", "residential", "semidetached_house", "terrace", "bungalow"}
TALL = {"apartments", "dormitory", "hotel"}
SACRED = {"church", "chapel", "cathedral"}
ARENAS = {"stadium", "grandstand", "sports_hall", "sports_centre"}


def height(t, area, named):
    for k in ("height", "building:levels"):
        m = re.match(r"[\d.]+", t.get(k, ""))
        if m and float(m.group()) > 0:
            v = float(m.group())
            if k == "building:levels":
                return v * LEVEL, k
            return v * (0.3048 if "ft" in t[k] or "'" in t[k] else 1), k
    kind = t.get("building")
    if kind in LOW:
        h = 3.5
    elif kind in HOMES:
        h = 8 if area > 90 else 6
    elif kind in TALL:
        h = 13
    elif kind in SACRED:
        h = 18
    elif kind in ARENAS:
        h = 15
    elif named and area > 600:
        h = 14
    else:
        h = 10 if area > 400 else 7 if area > 120 else 4
    return h, "estimate"


buildings, areas = [], []
for key, t, shape in shapes:
    kind = t.get("building")
    if kind and kind not in ("roof", "carport", "no"):
        if not shape.intersects(frame):
            continue
        for n, g in enumerate(polygons(shape)):
            if g.area < 5:
                continue
            # Drop the corners a mapper left along a straight wall, so that a window
            # bay or an archway is laid out over the whole wall.
            straight = g.simplify(0.06)
            if straight.is_valid and straight.geom_type == "Polygon" and not straight.is_empty:
                g = straight
            name = t.get("name", "")
            h, source = height(t, g.area, bool(name))
            b = dict(
                p=ring(g.exterior),
                holes=[ring(r) for r in g.interiors],
                name=name,
                h=round(h, 2),
                source=source,
                id=key + ("." + str(n) if n else ""),
            )
            if "Princeton University" in t.get("operator", "") or (
                not grounds.is_empty and grounds.contains(g.representative_point())
            ):
                b["campus"] = 1
            if kind != "yes":
                b["kind"] = kind
            year = re.search(r"\d{4}", t.get("start_date", ""))
            if year:
                b["year"] = int(year.group())
            buildings.append((g, b))
        continue
    k = ground(t)
    if k:
        for g in polygons(shape.buffer(0).intersection(frame)):
            if g.area < 4:
                continue
            g = g.simplify(0.15)
            item = [ring(g.exterior), k, t.get("name") or t.get("sport", "")]
            if g.interiors:
                item.append([ring(r) for r in g.interiors])
            areas.append(item)

# A relation and its outer way are sometimes both tagged. Keep the larger record.
buildings.sort(key=lambda gb: -gb[0].area)
index = s.STRtree([g for g, _ in buildings])
dropped = set()
for n, (g, _) in enumerate(buildings):
    # Only a larger record that survived can replace this one.
    if any(
        i < n and i not in dropped and buildings[i][0].intersection(g).area > 0.9 * g.area
        for i in index.query(g)
    ):
        dropped.add(n)
buildings = [b for n, (_, b) in enumerate(buildings) if n not in dropped]

# Surveyed heights from scripts/heights.py replace the estimates. These buildings were
# finished or rebuilt after the spring 2015 survey, which shows the earlier site, so
# they keep an estimate until someone measures them another way.
AFTER_SURVEY = {
    "Princeton University Art Museum",
    "Wallace Dance Building and Theater",
    "Effron Music Building",
    "Arts Tower",
}
survey = Path("scripts/heights.json")
if survey.exists():
    measured = json.loads(survey.read_text(encoding="utf-8"))
    for b in buildings:
        row = measured.get(b["id"])
        if not row or b["name"] in AFTER_SURVEY or b.get("year", 0) > 2015:
            continue
        ground, level, low, high, flat, count = row[:6]
        b["h"], b["source"] = level, "lidar"
        # Lowest and highest roof levels, for pitched roofs, wings and towers.
        if high - low >= 2:
            b["roof"] = [low, high]
        # The share of the roof that slopes, and how steeply it does.
        if len(row) > 6:
            b["pitch"] = row[6:8]

# Towers, stepped roofs and gable ends from scripts/parts.py.
massing = Path("scripts/parts.json")
if massing.exists():
    measured = json.loads(massing.read_text(encoding="utf-8"))
    for b in buildings:
        row = measured.get(b["id"])
        if not row or b["source"] != "lidar":
            continue
        if "level" in row:
            b["h"] = row["level"]
        if "parts" in row:
            b["parts"] = row["parts"]
        if "gables" in row:
            b["gables"] = row["gables"]

# Princeton Stadium from scripts/stadium.py: the height of the seating at each wall of
# the bowl, and the wall building around it, which the map leaves out.
arena = Path("scripts/stadium.json")
if arena.exists():
    survey = json.loads(arena.read_text(encoding="utf-8"))
    for b in buildings:
        if b["id"] == survey["bowl"] and len(b["p"]) == len(survey["rim"]):
            b["rim"] = survey["rim"]
            b["name"] = b["name"] or "Princeton Stadium"
            for k, (outline, height) in enumerate(survey["walls"]):
                buildings.append(dict(p=outline, holes=[], name="", h=height, source="lidar", id=f"{b['id']}-wall-{k}",
                                      campus=1, kind="stadium wall", style=["precast", "concrete", "concrete", "flat", 5.5]))

# Measured roofs from scripts/shells.py, for the buildings whose roofs no family can
# draw. A tower still stands through the roof as a block of its own.
shells = Path("scripts/shells.json")
if shells.exists():
    roofs = json.loads(shells.read_text(encoding="utf-8"))
    for b in buildings:
        if b["id"] in roofs:
            b["shell"] = roofs[b["id"]]
            b.pop("gables", None)

# The family and materials of each campus building, from scripts/schedule.py.
styled, unmatched = schedule.apply(buildings, lambda b: Polygon(b["p"], b["holes"]).buffer(0))

WIDTH = {
    "footway": 2.6,
    "steps": 2.2,
    "cycleway": 3,
    "path": 2,
    "track": 3,
    "service": 4,
    "pedestrian": 5,
    "living_street": 6,
    "residential": 9,
    "unclassified": 8,
    "tertiary": 13,
    "secondary": 16,
    "primary": 18,
}
SKIP = {"construction", "proposed", "corridor", "elevator", "platform"}
paths, trees = [], []
for i, (t, p) in ways.items():
    k = t.get("highway")
    if len(p) > 1 and k and k not in SKIP and t.get("area") != "yes":
        if t.get("indoor") == "yes":
            continue
        width = WIDTH.get(k, 7)
        m = re.match(r"[\d.]+$", t.get("width", ""))
        if m and 1 <= float(m.group()) <= 30:
            width = float(m.group())
        cover = (
            "arch"
            if t.get("tunnel") == "building_passage" or t.get("covered") == "yes"
            else "tunnel"
            if t.get("tunnel") in ("yes", "culvert")
            else "bridge"
            if t.get("bridge") not in (None, "no")
            else ""
        )
        for part in s.get_parts(LineString(p).intersection(frame)):
            if part.geom_type == "LineString" and part.length > 1:
                item = [
                    [[round(x, 2), round(z, 2)] for x, z in part.coords],
                    width,
                    k,
                    t.get("name", ""),
                ]
                if cover:
                    item.append(cover)
                paths.append(item)
    elif t.get("natural") == "tree_row" and len(p) > 1:
        row = LineString(p)
        for d in range(0, int(row.length) + 1, 9):
            q = row.interpolate(d)
            if frame.contains(q):
                trees.append([round(q.x, 2), round(q.y, 2), False])
# A footpath that enters a building and leaves it again a short way on runs through an
# archway, whether or not the map tags one. That stretch becomes a passage, so the walls
# open for it. A longer run is an atrium, a garage or a mapping slip, and a shorter one
# only clips a corner. The map also tags many campus arches as tunnels: a footpath
# tunnel that lies inside a building is an archway too.
SOFT = {"footway", "path", "cycleway", "pedestrian", "track", "steps"}
solids = [Polygon(b["p"], b["holes"]) for b in buildings]
index = s.STRtree(solids)
opened = []
for item in paths:
    line = LineString(item[0])
    spans = []
    if item[2] in SOFT and item[4:] == ["tunnel"]:
        indoors = sum(line.intersection(solids[i]).length for i in index.query(line))
        if indoors > 0.6 * line.length:
            item = [*item[:4], "arch"]
    if item[2] in SOFT and len(item) == 4:
        for i in index.query(line):
            for part in s.get_parts(line.intersection(solids[i])):
                if part.geom_type != "LineString" or not 3 <= part.length <= 30:
                    continue
                a, b = sorted(line.project(Point(c)) for c in (part.coords[0], part.coords[-1]))
                # A path that starts or ends indoors leads to a door instead.
                if a > 0.3 and b < line.length - 0.3:
                    spans.append([max(0, a - 1), min(line.length, b + 1)])
    spans.sort()
    cuts = [0]
    for a, b in spans:
        if len(cuts) > 1 and a <= cuts[-1]:
            cuts[-1] = max(cuts[-1], b)
        else:
            cuts += [a, b]
    cuts.append(line.length)
    for n, (a, b) in enumerate(zip(cuts, cuts[1:])):
        if b - a < 0.2:
            continue
        points = [[round(x, 2), round(z, 2)] for x, z in substring(line, a, b).coords]
        opened.append([points, *item[1:4], *(["arch"] if n % 2 else item[4:])])
paths = opened

for n in root.findall("node"):
    t = tags(n)
    if t.get("natural") == "tree":
        x, z = nodes[n.get("id")]
        if frame.contains(Point(x, z)):
            # The third value marks an evergreen conifer.
            trees.append([round(x, 2), round(z, 2), t.get("leaf_type") == "needleleaved"])

# The surveyed canopy from scripts/canopy.py replaces the few trees the map records.
surveyed = Path("scripts/trees.json")
if surveyed.exists():
    trees = [tree for tree in json.loads(surveyed.read_text(encoding="utf-8")) if frame.contains(Point(tree[0], tree[1]))]

save(
    "campus",
    dict(
        buildings=buildings,
        paths=paths,
        areas=areas,
        trees=trees,
        grounds=[ring(g.exterior) for g in polygons(grounds.intersection(frame).simplify(0.5))],
        surfaces=[],
        dining={},
    ),
)
save("place", place.record())

campus = [b for b in buildings if b.get("campus")]
print("buildings", len(buildings), "on campus", len(campus), "named on campus", sum(1 for b in campus if b["name"]))
print("height source", dict(Counter(b["source"] for b in buildings)))
print("campus kinds", Counter(b.get("kind", "yes") for b in campus).most_common(12))
print("campus heights still estimated:", sorted(b["name"] or b["id"] for b in campus if b["source"] != "lidar"))
print("schedule", styled, "rows that match no building:", unmatched)
print("towers and blocks", sum(len(b.get("parts", [])) for b in buildings), "gable ends", sum(len(b.get("gables", [])) for b in buildings))
print("paths", len(paths), Counter(p[2] for p in paths).most_common(8))
print("covered", dict(Counter(p[4] for p in paths if len(p) > 4)))
print("areas", dict(Counter(a[1] for a in areas)), "trees", len(trees))
print("grounds", round(grounds.intersection(frame).area / 10000, 1), "ha inside the bounds")
