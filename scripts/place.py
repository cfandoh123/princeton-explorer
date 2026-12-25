"""Where the simulator is. Every script takes its origin, bounds and output folder from here.

Positive x points east and positive z points south, in metres from the origin.
"""

import math

NAME = "princeton"
TIMEZONE = "America/New_York"

# Scene origin, between Frist Campus Center and McCosh Walk.
LAT0, LON0 = 40.3460, -74.6560

# Nassau Street to Lake Carnegie, the Graduate College to the stadium.
SOUTH, WEST, NORTH, EAST = 40.336, -74.673, 40.354, -74.643

# The generated campus files are written here.
OUT = "public/data/princeton"

_p = math.radians(LAT0)
# Metres per degree on the WGS84 ellipsoid at the origin's latitude.
M_LAT = round(
    111132.92 - 559.82 * math.cos(2 * _p) + 1.175 * math.cos(4 * _p)
    - 0.0023 * math.cos(6 * _p)
)
M_LON = round(
    111412.84 * math.cos(_p) - 93.5 * math.cos(3 * _p) + 0.118 * math.cos(5 * _p)
)


def xy(lon, lat):
    return (float(lon) - LON0) * M_LON, (LAT0 - float(lat)) * M_LAT


def lonlat(x, z):
    return LON0 + x / M_LON, LAT0 - z / M_LAT


# Scene rectangle covered by the bounds: west, north, east, south in metres.
X0, Z0 = xy(WEST, NORTH)
X1, Z1 = xy(EAST, SOUTH)


def record():
    """The constants the browser needs to agree with the scripts."""
    return dict(
        name=NAME,
        timezone=TIMEZONE,
        origin=[LAT0, LON0],
        scale=[M_LON, M_LAT],
        bounds=[SOUTH, WEST, NORTH, EAST],
        extent=[round(X0, 1), round(Z0, 1), round(X1, 1), round(Z1, 1)],
    )
