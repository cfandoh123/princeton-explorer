# /// script
# dependencies = ["astropy>=7,<9"]
# ///
"""Run with uv run scripts/check_sky.py. Compare unrefracted positions offline."""

import json
import subprocess
from pathlib import Path

import astropy.units as u
import numpy as np
from astropy.coordinates import AltAz, EarthLocation, SkyCoord, get_body
from astropy.time import Time
from astropy.utils import iers

iers.conf.auto_download = False
dates = ["2025-03-20T13:00", "2025-06-21T04:00", "2025-09-22T10:00", "2025-12-21T06:00"]
site = EarthLocation.from_geodetic(-118.1253 * u.deg, 34.1377 * u.deg, 230 * u.m)
stars = json.loads(Path("public/data/stars.json").read_text())
ra, dec, _, _, _, pm_ra, pm_dec = zip(*stars)
catalog = SkyCoord(
    ra=ra * u.deg,
    dec=dec * u.deg,
    obstime=Time("J2000"),
    pm_ra_cosdec=pm_ra * u.mas / u.yr,
    pm_dec=pm_dec * u.mas / u.yr,
    # Only tangent-plane motion is available. A common distance limits
    # reference parallax to 0.1 arcsec without extreme space velocities.
    distance=10 * u.pc,
    radial_velocity=0 * u.km / u.s,
)
check = """
import {bodyPosition, planets, lunar, solar, skyRotation, starVector, toHorizon} from './src/astro.js'
import catalog from './public/data/stars.json' with {type:'json'}
const dates = JSON.parse(process.argv[1])
console.log(JSON.stringify(dates.map(date => {
  const ms = Date.parse(date+'Z'), m = skyRotation(ms)
  const bodies = { Moon: lunar(ms).dir, Sun: solar(ms).dir }
  for (const name of planets) bodies[name] = toHorizon(m, bodyPosition(name, ms).eq)
  return { stars: catalog.map(row => toHorizon(m, starVector(row, ms))), bodies }
})))
"""
results = json.loads(
    subprocess.check_output(
        ["node", "--input-type=module", "-e", check, json.dumps(dates)]
    )
)


def verify(reference: SkyCoord, directions: np.ndarray, label: str) -> float:
    # The Astropy AltAz frame is north, east, up. Canvas is east, up, south.
    north, east, up = reference.cartesian.xyz.value
    truth = np.array([east, up, -north]).T
    if truth.shape != directions.shape or not np.allclose(
        np.linalg.norm(directions, axis=-1), 1, rtol=0, atol=1e-9
    ):
        raise ValueError(f"{label} expected one unit vector per object")
    dot = np.sum(truth * directions, axis=-1) / np.linalg.norm(truth, axis=-1)
    error = np.rad2deg(np.arccos(np.clip(dot, -1, 1)))
    if not np.all(error < 0.1):
        raise ValueError(f"{label} maximum error {np.max(error)} degrees")
    return float(np.max(error))


for date, result in zip(dates, results, strict=True):
    time = Time(date)
    frame = AltAz(obstime=time, location=site, pressure=0 * u.hPa)
    reference = catalog.apply_space_motion(new_obstime=time).transform_to(frame)
    visible = reference.alt > 0 * u.deg
    peak = verify(
        reference[visible], np.array(result["stars"])[visible], f"{date} stars"
    )
    print(date, int(visible.sum()), f"stars max {peak:.5f} deg")
    for name, direction in result["bodies"].items():
        reference = get_body(name.lower(), time, site).transform_to(frame)
        peak = verify(reference, np.array(direction), f"{date} {name}")
        print(f"  {name:8} {peak:.5f} deg")
