"""Pack BSC5 positions, photometry and motions for the offline planetarium."""
import hashlib
import json
import re

from common import fetch, save


def degrees(a):
    h, m, s = map(float, re.findall(r"[\d.]+", a))
    return (-1 if a[0] == "-" else 1) * (h + m / 60 + s / 3600)


source = fetch(
    "stars",
    "https://raw.githubusercontent.com/brettonw/YaleBrightStarCatalog/master/bsc5.json",
)
if hashlib.sha256(source).hexdigest() != "08b019f560a20fdf67565604b2ad04c3e40938f71a4a7c187af2b88fad1a6e8b":
    raise ValueError("BSC5 source changed. Check the catalog and units before repacking.")

# J2000 degrees, V magnitude, Harvard Revised ID, B-V, and projected proper
# motions (mu-alpha*cos(delta), mu-delta) in milliarcseconds per year.
stars = [
    [
        round(degrees(s["RA"]) * 15, 6),
        round(degrees(s["Dec"]), 6),
        float(s["Vmag"]),
        int(s["HR"]),
        float(s["B-V"]) if "B-V" in s else None,
        round(float(s["pmRA"]) * 1000),
        round(float(s["pmDE"]) * 1000),
    ]
    for s in json.loads(source)
    if s.get("RA") and float(s.get("Vmag", 99)) <= 6.5
]
if len(stars) != 8404 or len({star[3] for star in stars}) != len(stars):
    raise ValueError("Incomplete or duplicate BSC5 entries")
save("stars", stars)
print(len(stars))
