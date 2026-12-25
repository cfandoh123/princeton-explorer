"""Draw the generated campus data as a flat map to check it before the 3D build.

Run from the repository root: uv run --with pillow scripts/preview.py
Writes .cache/<place>-preview.png. Buildings are shaded by height.
"""

import json
from pathlib import Path

from PIL import Image, ImageDraw

import place
from common import cache, out

SCALE = 1.1  # pixels per metre
data = json.loads((out / "campus.json").read_text(encoding="utf-8"))
w = int((place.X1 - place.X0) * SCALE)
h = int((place.Z1 - place.Z0) * SCALE)
image = Image.new("RGB", (w, h), "#eef0ea")
draw = ImageDraw.Draw(image)


def px(points):
    return [((x - place.X0) * SCALE, (z - place.Z0) * SCALE) for x, z in points]


for ring in data.get("grounds", []):
    draw.polygon(px(ring), fill="#f7f3e8")
GROUND = {
    "grass": "#cfe3b4",
    "wood": "#a9c98f",
    "pitch": "#b7dba0",
    "water": "#9cc7e6",
    "lot": "#d9d9d6",
    "paved": "#e8ddc9",
}
for kind in ("grass", "wood", "pitch", "lot", "paved", "water"):
    for item in data["areas"]:
        if item[1] == kind and len(item[0]) > 2:
            draw.polygon(px(item[0]), fill=GROUND[kind])
            for hole in item[3] if len(item) > 3 else []:
                draw.polygon(px(hole), fill="#eef0ea")
for points, width, kind, *_ in data["paths"]:
    street = kind not in ("footway", "steps", "path", "cycleway", "pedestrian")
    draw.line(
        px(points),
        fill="#ffffff" if street else "#cbb994",
        width=max(1, round(width * SCALE * (0.8 if street else 0.5))),
    )
for points, width, kind, *rest in data["paths"]:
    if len(rest) > 1 and rest[1] == "arch":
        draw.line(px(points), fill="#c0392b", width=3)
for b in data["buildings"]:
    shade = max(60, 200 - int(b["h"] * 5))
    fill = (shade + 40, shade - 10, shade - 40) if b.get("campus") else (shade + 20,) * 3
    draw.polygon(px(b["p"]), fill=fill, outline="#5b534a")
    for hole in b["holes"]:
        draw.polygon(px(hole), fill="#eef0ea", outline="#5b534a")
for x, z, evergreen in data["trees"]:
    cx, cy = px([(x, z)])[0]
    draw.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill="#2f6b3a" if evergreen else "#4f9a4a")
for b in data["buildings"]:
    if b.get("campus") and b["name"] and len(b["p"]) > 2:
        xs = [p[0] for p in b["p"]]
        zs = [p[1] for p in b["p"]]
        if (max(xs) - min(xs)) * (max(zs) - min(zs)) > 1800:
            cx, cy = px([(sum(xs) / len(xs), sum(zs) / len(zs))])[0]
            draw.text((cx, cy), b["name"][:26], fill="#1d1d1b", anchor="mm")
path = Path(cache) / f"{place.NAME}-preview.png"
image.save(path)
print(path, image.size)
