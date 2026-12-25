"""Regional ground heights from AWS Terrain Tiles, for the land around the surveyed campus.

Run from the repository root: uv run --with numpy --with scipy --with pillow scripts/terrain.py
"""

from io import BytesIO

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, median_filter

import place
from common import fetch, save


def grid(zoom, n, step):
    a = np.arange(-n, n + 1) * step
    px = ((place.LON0 + a / place.M_LON) + 180) / 360 * 2**zoom
    py = (
        (1 - np.arcsinh(np.tan(np.radians(place.LAT0 - a / place.M_LAT))) / np.pi)
        / 2
        * 2**zoom
    )

    def tile(x, y):
        data = fetch(
            f"{zoom}-{x}-{y}.png",
            f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png",
        )
        return (
            np.array(Image.open(BytesIO(data)), dtype=float)[:, :, :3]
            @ [256, 1, 1 / 256]
            - 32768
        )

    h = np.vstack(
        [
            np.hstack([tile(x, y) for x in range(int(px.min()), int(px.max()) + 1)])
            for y in range(int(py.min()), int(py.max()) + 1)
        ]
    )
    val = map_coordinates(
        h,
        np.meshgrid(
            (py - int(py.min())) * 256 - 0.5,
            (px - int(px.min())) * 256 - 0.5,
            indexing="ij",
        ),
        order=1,
        mode="nearest",
    )
    # The tiles carry a few isolated spikes and pits hundreds of metres tall.
    # Nothing in central New Jersey stands 30 m clear of its neighbours at this spacing.
    typical = median_filter(val, 5, mode="nearest")
    wrong = np.abs(val - typical) > 30
    val[wrong] = typical[wrong]
    print(
        zoom, "min", val.min().round(1), "max", val.max().round(1),
        "origin", val[n, n].round(1), "despiked", int(wrong.sum()),
    )
    return dict(step=step, n=n, h=val.round(2).ravel().tolist())


# The near grid covers the game's ground mesh, which runs 600 m past the
# 2.56 km textured frame; the far grid spans 60 km.
save("terrain", dict(near=grid(14, 160, 15), far=grid(10, 150, 200)))
