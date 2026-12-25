"""One-metre ground heights for the campus from the 2015 DVRPC LiDAR survey.

New Jersey Office of GIS publishes the bare-earth model as 1,500 m tiles in UTM zone 18N,
NAD83(2011), heights in metres above NAVD88. A tile is named for its south-west corner in
whole kilometres, for example 18TWK528465 for 528.0 km east, 4,465.5 km north.

Run from the repository root:
uv run --with numpy --with scipy --with rasterio --with pyproj scripts/relief.py
Writes relief.bin, signed 16-bit little-endian centimetres above NAVD88, west to east in
rows from north to south, and relief.json with the grid it describes.
"""

import math
from urllib.request import urlretrieve

import numpy as np
import rasterio
from pyproj import Transformer
from scipy.ndimage import map_coordinates, median_filter

import place
from common import cache, out, save

SOURCE = "https://njogis-elevation.s3.us-west-2.amazonaws.com/DVRPC_2015_QL2/ERDAS_IMG_Raster_DEM/"
TILE = 1500
STEP = 1

x = np.arange(math.floor(place.X0), math.ceil(place.X1) + 1, STEP)
z = np.arange(math.floor(place.Z0), math.ceil(place.Z1) + 1, STEP)
gx, gz = np.meshgrid(x, z)
project = Transformer.from_crs(4326, 6347, always_xy=True)
east, north = project.transform(place.LON0 + gx / place.M_LON, place.LAT0 - gz / place.M_LAT)

grid = np.full(gx.shape, np.nan)
for e in range(int(east.min() // TILE) * TILE, int(east.max()) + 1, TILE):
    for n in range(int(north.min() // TILE) * TILE, int(north.max()) + 1, TILE):
        name = f"18TWK{e // 1000 % 1000:03d}{n // 1000 % 1000:03d}.img"
        path = cache / name
        if not path.exists():
            urlretrieve(SOURCE + name, path)
        with rasterio.open(path) as src:
            b = src.bounds
            assert abs(b.left - e) < 2 and abs(b.bottom - n) < 2, (name, b)
            inside = (east >= b.left) & (east < b.right) & (north > b.bottom) & (north <= b.top)
            if not inside.any():
                continue
            image = src.read(1).astype(float)
            if src.nodata is not None:
                image[image == src.nodata] = np.nan
            image[image < -100] = np.nan
            col, row = (~src.transform) * (east[inside], north[inside])
            grid[inside] = map_coordinates(image, [row - 0.5, col - 0.5], order=1, mode="nearest")
        print(name, int(inside.sum()), "samples")

missing = np.isnan(grid)
assert missing.mean() < 0.001, f"{missing.mean():.2%} of the grid has no survey"
grid[missing] = np.nanmedian(grid)
# Replace isolated spikes with the local median, as the survey leaves a few.
smooth = median_filter(grid, 3)
grid = np.where(abs(grid - smooth) > 0.6, smooth, grid)
assert grid.min() > -5 and grid.max() < 120, (grid.min(), grid.max())

out.mkdir(parents=True, exist_ok=True)
np.rint(grid * 100).astype("<i2").tofile(out / "relief.bin")
origin = grid[int(round(-z[0] / STEP)), int(round(-x[0] / STEP))]
save(
    "relief",
    dict(
        x0=int(x[0]),
        z0=int(z[0]),
        width=len(x),
        height=len(z),
        step=STEP,
        unit="cm above NAVD88",
        origin=round(float(origin), 2),
        low=round(float(grid.min()), 2),
        high=round(float(grid.max()), 2),
        survey="DVRPC 2015 QL2, flown 12 April to 23 May 2015",
    ),
)
print("grid", grid.shape, "low", grid.min().round(2), "high", grid.max().round(2), "origin", origin.round(2))


def spot(label, lat, lon):
    sx, sz = place.xy(lon, lat)
    print(label, grid[int(round((sz - z[0]) / STEP)), int(round((sx - x[0]) / STEP))].round(1), "m")


spot("Nassau Hall front lawn", 40.3490, -74.6593)
spot("Princeton Stadium field", 40.3457, -74.6500)
spot("Lake Carnegie at Washington Road", 40.3385, -74.6497)
