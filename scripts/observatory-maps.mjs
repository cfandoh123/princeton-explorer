// Optional asset preparation. From the checkout, use Node 24, curl and
// ImageMagick 7 (Q16, with TIFF and WebP support). No build-time network.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'

const lro = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/'
const usgs = 'https://astrogeology.usgs.gov/ckan/dataset/'
const opal = 'https://archive.stsci.edu/missions/hlsp/opal/cycle32/jupiter/'
const cache = '.cache/realism/lunar'
mkdirSync(cache, { recursive: true })
if (!execFileSync('magick', ['-version'], { encoding: 'utf8' }).includes('Q16'))
  throw Error('Use ImageMagick Q16')

// Keep all longitudes. Even an Earth observer can see over the pole
// at some librations. Zero longitude is centered and north is at top.
function convert(url, sha, filters, name, quality) {
  const file = cache + '/' + url.split('/').at(-1)
  if (!existsSync(file))
    execFileSync('curl', [
      '--fail',
      '--location',
      '--show-error',
      '--retry',
      '2',
      '--output',
      file,
      url,
    ])
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== sha)
    throw Error('Inspect the revised map before converting ' + file)
  execFileSync('magick', [
    file,
    ...filters,
    '-strip',
    '-quality',
    String(quality),
    'src/observatory/' + name + '.webp',
  ])
}
convert(
  lro + 'lroc_color_16bit_srgb_4k.tif',
  '9731fa8af425b6c2f88f277ecca82bf8c603f3743894f64ed7b25c5bfefa22ff',
  ['-filter', 'Lanczos', '-resize', '2048x1024!'],
  'moon',
  84,
)
// LOLA's zero elevation is 20000 half-metres. Retain about ±6144 m
// around that datum for shading, with clipped extremes at the poles.
convert(
  lro + 'ldem_16_uint.tif',
  '45a2b32d56e81ed30db07fead8abc842b249b6511219d9ca2c53f81bc2dc5d62',
  ['-resize', '2048x1024!', '-level', '11.768%,49.268%'],
  'relief',
  86,
)
// USGS Astropedia public-domain basemaps, planetocentric latitude.
// The gamma adjustments are display choices, not calibrated photometry.
convert(
  usgs +
    '279e5d50-ff2f-4250-bde3-bb510096079e/resource/2b5865c2-bd0d-4962-bdb0-c12f0502def1/download/mercury_messenger_mosaic_global_1024.jpg',
  'c9f5848c66ecc6c2a87f058ab4633506dcfc4b2f0ba6aa5ac258ba1c81468b22',
  ['-resize', '1024x512!', '-gamma', '1.54'],
  'mercury',
  83,
)
convert(
  usgs +
    'dfdc2242-52dc-4126-bc89-03af8253ae79/resource/0d7b31dc-0b2e-4ca6-89dc-e3c1404c0232/download/mars_viking_clrmosaic_global_1024.jpg',
  '1368021e0416da0f626a337bd79d8b26e6e67b2b8b49cccb6103dad25b333a9b',
  ['-gamma', '1.34'],
  'mars',
  86,
)
// HST OPAL rotation 1, 2025 Dec 11. Left edge is System III 0° W,
// decreasing to the right. Bring that meridian to the center.
convert(
  opal + 'hlsp_opal_hst_wfc3-uvis_jupiter-2025a_f395n-f502n-f631n_v1_globalmap.tif',
  '52b6cc32639f699ff5614b169c4c2727fff98e7eb432aff7c718177191716e6c',
  ['-roll', '+1800+0', '-resize', '1280x640!', '-gamma', '1.25'],
  'jupiter',
  88,
)
