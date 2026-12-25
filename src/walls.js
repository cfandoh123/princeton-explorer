import { glassTones, leadedTones, masonry, roofing, sashTones } from './glazing'
import { inPassage } from './geo'
import { reach } from './roofs'
import { arch, archedWindow, battlements, buttress, crownOf, doorway, mullioned } from './gothic'

// Building fabric. A campus building takes its family, wall, trim, roof and
// bay width from the schedule in scripts/schedule.py, which the pipeline
// writes into the campus data as style. Any other building gets a family
// from what the map and the LiDAR survey say about it: what kind of
// building it is, how large it is and whether its roof is pitched. A
// landmark that needs more than a family gets its own module.
const families = {
  gothic: { wall: 'argillite', trim: 'limestone', roof: 'slate', bay: 3.4, floor: 3.6 },
  georgian: { wall: 'redbrick', trim: 'limestone', roof: 'slate', bay: 2.9, floor: 3.5 },
  classical: { wall: 'marble', trim: 'marble', roof: 'slate', bay: 3.2, floor: 4.6 },
  brick: { wall: 'redbrick', trim: 'limestone', roof: 'slate', bay: 3.6, floor: 3.8 },
  ribbon: { wall: 'concrete', trim: 'concrete', roof: 'slate', bay: 6.2, floor: 3.9 },
  glass: { wall: 'metal', trim: 'metal', roof: 'metalroof', bay: 3.2, floor: 4.1 },
  precast: { wall: 'precast', trim: 'precast', roof: 'slate', bay: 3, floor: 3.4 },
  colonnade: { wall: 'precast', trim: 'precast', roof: 'slate', bay: 2.9, floor: 4.2 },
  house: { wall: 'clapboard', trim: 'white', roof: 'shingle', bay: 3, floor: 2.9 },
  shop: { wall: 'shopfront', trim: 'concrete', roof: 'shingle', bay: 4.4, floor: 3.6 },
  deck: { wall: 'concrete', trim: 'concrete', roof: 'slate', bay: 6, floor: 3.1 },
  plain: { wall: 'concrete', trim: 'concrete', roof: 'slate', bay: 6, floor: 3.9 },
}
export const familyNames = Object.keys(families)
// Which families have small panes: leaded lights or painted sashes.
const glazingOf = { gothic: leadedTones, georgian: sashTones, classical: sashTones, house: sashTones, shop: sashTones }

// A stable choice from the building's id, so a rebuild or a new neighbour
// never reshuffles the rest of the campus.
function chooser(id) {
  let seed = 7
  for (const ch of String(id)) seed = (seed * 131 + ch.charCodeAt(0)) % 2147483647
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

export function fabric(o) {
  const rnd = chooser(o.id ?? o.bounds.join())
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const area = o.area
  const [scheduled, wallKey, trimKey, roofKey, bayWidth, options = {}] = o.style ?? []
  const home = ['house', 'detached', 'residential', 'semidetached_house', 'apartments', 'Appartment'].includes(o.kind) ||
    (!o.campus && !o.kind && area < 420)
  const utility = ['storage_tank', 'shed', 'utility', 'garage', 'stadium', 'roof', 'construction'].includes(o.kind) || area < 22
  // The survey says how much of the roof slopes and how steeply. Most of a
  // pitched roof slopes. A stepped flat roof slopes only at its steps. A
  // home the survey missed gets the pitch typical of its neighbours. The
  // schedule can give a pitch where the survey cannot tell.
  const [share, measured] = options.pitch ? [1, options.pitch] : o.pitch ?? (home ? [1, .67] : [0, 0])
  const pitched = roofKey !== 'flat' && (!!scheduled || !utility) && share >= .42 && measured >= .2
  const brick = rnd() < .5
  let family = scheduled
  if (!family) {
    if (utility) family = o.kind === 'garage' && area > 900 ? 'deck' : 'plain'
    else if (o.campus || o.kind === 'church' || o.kind === 'school') family = pitched ? 'gothic' : brick ? 'brick' : 'ribbon'
    else if (o.kind === 'retail' || o.kind === 'commercial' || o.kind === 'office') family = 'shop'
    else if (home || area <= 600) family = 'house'
    else family = brick ? 'brick' : 'ribbon'
  }
  const kin = families[family] ?? families.plain
  let eave = o.h, ridge = o.h, slope = 0, cap = Infinity
  if (pitched) {
    // The roof climbs at the measured slope from every eave to the middle
    // of the widest wing. The median return lies halfway up a gable, the
    // lowest tenth just above the eaves and the highest just under the
    // ridge, or on a tower the roof does not reach.
    const [low, high] = o.roof ?? [o.h - 1, o.h + 1]
    slope = Math.min(1.3, Math.max(.3, measured))
    const rise = slope * reach(o)
    eave = Math.max(2.4, Math.min(low, o.h - .4), o.h - rise / 2)
    // Where the survey's ridge is lower than the slope would reach, the
    // roof stops there in a level deck.
    const limit = Math.max(1, high + .6 - eave)
    // Nothing stands above the ridge either. A corner of the roof that no
    // wall holds down ends in a level deck just over it.
    cap = Math.min(rise + .05, limit)
    ridge = eave + Math.min(rise, limit)
  }
  // One home in eight is brick, and half the unscheduled shops.
  const walling = wallKey ?? (
    family === 'house' ? (rnd() < .12 ? 'redbrick' : 'clapboard')
    : family === 'shop' ? (rnd() < .55 ? 'redbrick' : 'shopfront')
    : kin.wall)
  return {
    family,
    pitched,
    eave,
    ridge,
    slope,
    cap,
    wall: pick(masonry[walling] ?? masonry.concrete),
    trim: (masonry[trimKey ?? kin.trim] ?? masonry.limestone)[0],
    // A measured roof shows, so it takes the scheduled covering as a pitched roof does.
    roof: pitched || o.shell ? pick(roofing[roofKey ?? kin.roof] ?? roofing.slate) : pick(roofing.membrane),
    glass: pick(glazingOf[family] ?? glassTones),
    floor: options.floor ?? kin.floor,
    bay: bayWidth ?? kin.bay,
    // Window heads on a Gothic wall: square under a label mould, pointed or round.
    head: options.head ?? 'square',
    // One tall window to a bay, as in a chapel or a dining hall.
    tall: !!options.tall,
    rnd,
  }
}

// The fabric of a tower or a higher block that stands on a building.
export function partFabric(f, top, eaves) {
  const pitched = eaves > 0 && top - eaves > 1
  return {
    ...f,
    pitched,
    eave: pitched ? eaves : top,
    ridge: top,
    slope: pitched ? Math.max(f.slope, .6) : 0,
    cap: pitched ? top - eaves : Infinity,
    roof: pitched ? (f.pitched ? f.roof : roofing.slate[0]) : roofing.membrane[0],
  }
}

// One wall, from u = 0 to w.len along it and from 0 up to w.height. d
// places geometry in wall coordinates: along, up, out.
export function facade(o, f, w, d) {
  if (w.opening) return passage(f, w, d)
  d.plane(0, -w.skirt, w.len, w.height + w.skirt, 0, f.wall, .52)
  if (w.len < 2.4 || w.height < 2.3) return
  ;(draw[f.family] ?? draw.plain)(f, w, d, o)
}

// A mapped archway. Leave the way through open and dress its head. An
// opening that runs to the end of the wall carries on round the corner, so
// only an end within the wall gets a jamb.
function passage(f, w, d) {
  const { wall, trim } = f, { len, height, skirt } = w
  const [a, c, head, crown = 0] = w.opening, rise = Math.min(head, height - .6)
  const left = a > .05, right = c < len - .05
  if (left) d.plane(0, -skirt, a, height + skirt, 0, wall, .52)
  if (right) d.plane(c, -skirt, len - c, height + skirt, 0, wall, .52)
  const from = a - (left ? .25 : 0), to = c + (right ? .25 : 0)
  const lift = Math.min(crown, height - .5 - rise)
  if (lift > .2 && left && right) {
    // A pointed arch. The wall fills in above it, a fan of masonry on each
    // side of the crown, and a moulding follows the curve.
    const span = c - a, mid = (a + c) / 2
    const curve = arch(span, 1, lift / crownOf(span), 8).map(([x, y]) => [mid + x, rise + y])
    const top = rise + lift
    d.plane(a, top, span, height - top, 0, wall, .6)
    const half = curve.length >> 1
    d.poly([[a, top], ...curve.slice(0, half + 1)], 0, wall, .6)
    d.poly([[c, top], ...curve.slice(half)], 0, wall, .6)
    for (let k = 1; k < curve.length; k++) d.beam(curve[k - 1], curve[k], .3, .34, trim)
  } else {
    d.plane(a, rise, c - a, height - rise, 0, wall, .6)
    // A wall that stands wholly inside the passage has no head to dress.
    if (left || right) d.box((from + to) / 2, rise + .16, to - from, .32, .06, .34, trim)
  }
  // The ground may lie below the building's base, so a jamb runs down the skirt.
  for (const u of [left && a, right && c])
    if (u !== false) d.box(u, (rise - skirt) / 2, .34, rise + skirt, .05, .3, trim)
}

const floorsOf = (f, height) => Math.max(1, Math.min(14, Math.round(height / f.floor)))
// How many bays fit a wall, however long it is.
export const baysOf = (len, width, margin = .8) => Math.max(1, Math.floor((len - margin) / width))

const draw = {
  plain() {},

  // Open parking levels behind a continuous spandrel.
  deck(f, { len, height }, d) {
    const levels = Math.max(1, Math.round(height / 3.1)), rise = height / levels
    for (let j = 0; j < levels; j++) {
      d.plane(.3, j * rise + 1.15, len - .6, rise - 1.5, .05, '#2b3033')
      d.box(len / 2, j * rise + .55, len, 1.1, .05, .12, '#cfcabd')
    }
  },

  // Collegiate Gothic, Tudor and Romanesque: a stone or brick wall with a
  // water table, grouped lights in stone surrounds, buttresses on the
  // longer ranges and a doorway to each entry.
  gothic(f, { len, height, lift, index, gable, tower }, d) {
    const { wall, trim } = f
    if (tower) {
      // A tower: narrow lights up the shaft and tall louvred openings in the
      // belfry, between corner piers.
      const stage = Math.min(7.5, height * .36), count = len > 9 ? 2 : 1
      const w = Math.min(1.7, (len / count) * .34)
      d.box(len / 2, height - stage - .1, len + .12, .2, .06, .16, trim)
      d.box(len / 2, height - .12, len + .12, .24, .06, .16, trim)
      for (let k = 0; k < count; k++) {
        const u = (len * (k + .5)) / count, tall = stage - 1.9 - crownOf(w)
        if (tall > .8 && w > .5) archedWindow(d, u, height - stage + .9, w, tall, f)
      }
      for (let v = 1.6; v < height - stage - 2.6; v += 4.3) {
        d.plane(len / 2 - .36, v - .12, .72, 1.9, .035, trim, .9)
        d.plane(len / 2 - .22, v, .44, 1.66, .07, f.glass)
      }
      for (const u of [0, len]) d.box(u, height / 2, .9, height, .16, .5, wall)
      return
    }
    const floors = floorsOf(f, height), rise = height / floors
    if (!lift) d.box(len / 2, .95, len + .1, .2, .05, .14, trim)
    d.box(len / 2, height - .12, len + .12, .24, .06, .16, trim)
    const bays = baysOf(len, f.bay), span = len / bays
    const sharp = f.head === 'round' ? .5 : 1
    for (let k = 0; k < bays; k++) {
      const u = (k + .5) * span
      if (f.tall && height > 6.5) {
        // One tall traceried window between buttresses.
        const w = Math.min(span - 1.3, 2.9), base = lift ? .8 : 2.1
        const tall = height - base - 1.1 - crownOf(w, sharp)
        if (w > .9 && tall > 1.2) archedWindow(d, u, base, w, tall, f, sharp)
      } else {
        for (let j = 0; j < floors; j++) {
          const y = j * rise + rise * .27, tall = Math.min(1.9, rise * .48)
          // An entry on the ground floor of every fourth bay.
          if (!lift && !j && (k + index) % 4 === 1 && span > 2.4) doorway(d, u, 1.35, 1.75, f)
          else if (f.head === 'square') mullioned(d, u, y, span > 3 && (k + j + index) % 3 ? 3 : 2, tall, f)
          else archedWindow(d, u, y, Math.min(1.5, span - 1), tall * .78, f, sharp)
        }
      }
      // Buttresses mark every other bay on the longer ranges.
      if (!lift && k && len > 14 && (f.tall || k % 2 === 0)) buttress(d, k * span, height, f)
    }
    if (!lift) for (const u of [0, len]) d.box(u, height / 2, .7, height, .1, .3, wall)
    // A large window fills the head of a gable.
    if (gable && len > 5.5) {
      const w = Math.min(2.6, len * .28), peak = gable(len / 2)
      const tall = Math.min(2.6, peak * .45 + 1), base = height - 1.2
      if (peak > 2.2 && base + tall + crownOf(w, sharp) < height + peak - .9)
        archedWindow(d, len / 2, base, w, tall, f, sharp)
    }
  },

  // Georgian and Colonial: sash windows in even bays, a belt course over
  // the ground floor, a cornice and a pedimented door in the middle.
  georgian(f, { len, height, lift }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    d.box(len / 2, height - .16, len + .24, .32, .12, .34, trim)
    if (floors > 1 && !lift) d.box(len / 2, rise, len + .06, .14, .04, .1, trim)
    const bays = baysOf(len, f.bay, .6), span = len / bays, w = Math.min(1.1, span * .46)
    const middle = !lift && len > 12 && bays % 2 === 1 ? bays >> 1 : -1
    for (let k = 0; k < bays; k++) {
      const u = (k + .5) * span
      for (let j = 0; j < floors; j++) {
        const tall = Math.min(j === floors - 1 && floors > 2 ? 1.45 : 1.95, rise * .56), y = j * rise + rise * .26
        if (k === middle && !j) {
          d.plane(u - .95, 0, 1.9, 2.75, .04, trim, .95)
          d.plane(u - .6, 0, 1.2, 2.3, .08, '#54302a', .8)
          d.box(u, 2.9, 2.5, .3, .14, .4, trim)
          d.box(u, .12, 2.6, .24, .5, 1.1, trim)
          continue
        }
        d.plane(u - w / 2 - .09, y - .08, w + .18, tall + .3, .035, trim, .92)
        d.plane(u - w / 2, y, w, tall, .07, f.glass)
        d.box(u, y - .12, w + .3, .09, .06, .2, trim)
      }
    }
  },

  // A temple front: pilasters between tall windows under a deep entablature.
  classical(f, { len, height, lift }, d) {
    const { trim } = f
    d.box(len / 2, height - .55, len + .3, 1.1, .16, .5, trim)
    if (!lift) d.box(len / 2, .35, len + .5, .7, .3, .8, trim)
    const bays = baysOf(len, f.bay, .4), span = len / bays
    for (let k = 0; k <= bays; k++) d.post(k * span, .7, .2, .42, height - 1.8, trim)
    for (let k = 0; k < bays; k++) {
      const u = (k + .5) * span, w = Math.min(1.3, span * .4), tall = Math.min(3.4, height - 4)
      if (tall < 1.2) continue
      d.plane(u - w / 2 - .1, 1.5, w + .2, tall + .2, .035, trim, .9)
      d.plane(u - w / 2, 1.6, w, tall, .07, f.glass)
    }
  },

  // A modern brick range: single windows in a regular grid, each with a
  // stone sill and lintel, under a stone coping.
  brick(f, { len, height, lift }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    d.box(len / 2, height - .1, len + .1, .2, .05, .14, trim)
    if (!lift) d.box(len / 2, .3, len + .06, .6, .04, .1, trim)
    const bays = baysOf(len, f.bay), span = len / bays, w = Math.min(1.9, span * .5)
    for (let k = 0; k < bays; k++)
      for (let j = 0; j < floors; j++) {
        const u = (k + .5) * span, y = j * rise + rise * .26, tall = rise * .5
        d.plane(u - w / 2, y, w, tall, .06, f.glass)
        d.box(u, y - .07, w + .16, .12, .06, .16, trim)
        d.box(u, y + tall + .09, w + .16, .16, .04, .1, trim)
      }
  },

  // Ribbon glazing between solid spandrels, one band to a floor.
  ribbon(f, { len, height }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    d.box(len / 2, height - .1, len + .1, .2, .05, .14, trim)
    const piers = Math.max(1, Math.floor(len / f.bay)), span = len / piers
    for (let j = 0; j < floors; j++) {
      const y = j * rise + rise * .3, tall = rise * .46
      for (let k = 0; k < piers; k++) d.plane(k * span + .45, y, span - .9, tall, .06, f.glass)
      d.plane(.2, y - .12, len - .4, .1, .08, trim)
    }
  },

  // A curtain wall: glass from floor to floor behind slender mullions, with
  // a band at each floor.
  glass(f, { len, height }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    for (let j = 0; j < floors; j++) {
      d.plane(.12, j * rise + .55, len - .24, rise - .6, .05, f.glass)
      d.plane(0, j * rise, len, .5, .06, trim, .9)
    }
    d.plane(0, height - .12, len, .12, .07, trim, .9)
    const bays = Math.max(1, Math.round(len / f.bay)), span = len / bays
    for (let k = 0; k <= bays; k++) d.box(k * span, height / 2, .09, height, .08, .16, trim)
  },

  // A precast frame: a pier to every bay and a deep-set window between.
  precast(f, { len, height }, d) {
    const { wall } = f
    const floors = floorsOf(f, height), rise = height / floors
    const bays = baysOf(len, f.bay, .3), span = len / bays
    for (let j = 0; j < floors; j++) {
      for (let k = 0; k < bays; k++) d.plane(k * span + .3, j * rise + .95, span - .6, rise - 1.3, .04, f.glass)
      d.box(len / 2, j * rise + rise - .16, len, .32, .1, .26, wall)
    }
    for (let k = 0; k <= bays; k++) d.box(k * span, height / 2, .5, height, .12, .34, wall)
  },

  // A colonnade: tall columns in front of a glass wall, carrying a solid
  // upper storey.
  colonnade(f, { len, height }, d) {
    const { wall, trim } = f
    const attic = Math.min(4.2, height * .3), tall = height - attic
    const bays = Math.max(1, Math.round(len / f.bay)), span = len / bays
    // A stone wall behind the columns, with a tall slot of glass in each bay.
    for (let k = 0; k < bays; k++) d.plane((k + .5) * span - .32, .5, .64, tall - 1, .05, f.glass)
    d.box(len / 2, tall + attic / 2, len + 2.4, attic, 0, 2.6, wall)
    d.box(len / 2, height - .1, len + 2.6, .2, 0, 2.8, trim)
    // The top storey: close-set fins in front of a band in shadow.
    d.plane(-1.1, tall + attic * .2, len + 2.2, attic * .62, 1.32, '#2a2d30')
    const fins = Math.max(2, Math.round((len + 2.2) / .95))
    for (let k = 0; k <= fins; k++)
      d.box(-1.1 + (len + 2.2) * k / fins, tall + attic * .51, .24, attic * .66, 1.36, .16, trim)
    // Slender columns that spread as they meet the storey above.
    for (let k = 0; k <= bays; k++) {
      d.box(k * span, tall * .4, .36, tall * .8, 1, .36, trim)
      d.box(k * span, tall * .86, .58, tall * .12, 1, .58, trim)
      d.box(k * span, tall * .96, .95, tall * .08, 1, .95, trim)
    }
  },

  // Glazed shopfronts under a signboard, with sash windows above.
  shop(f, { len, height }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    const bays = Math.max(1, Math.floor(len / f.bay)), span = len / bays
    for (let k = 0; k < bays; k++) {
      d.plane(k * span + .35, .45, span - .7, Math.min(2.5, rise - 1), .06, f.glass)
      for (let j = 1; j < floors; j++) {
        const y = j * rise + rise * .28
        for (const side of [-1, 1]) {
          d.plane(k * span + span / 2 + side * span * .24 - .5, y - .06, 1, 1.72, .04, trim, .9)
          d.plane(k * span + span / 2 + side * span * .24 - .42, y, .84, 1.6, .07, f.glass)
        }
      }
    }
    d.box(len / 2, Math.min(3.25, rise - .25), len - .3, .5, .08, .16, '#3d3a37')
    d.box(len / 2, height - .1, len + .1, .2, .05, .16, trim)
  },

  // A house: evenly spaced sash windows with painted casings, and a small
  // window under the peak of a gable.
  house(f, { len, height, gable }, d) {
    const { trim } = f
    const floors = floorsOf(f, height), rise = height / floors
    const bays = Math.max(1, Math.floor(len / f.bay)), span = len / bays
    for (let k = 0; k < bays; k++)
      for (let j = 0; j < floors; j++) {
        const u = (k + .5) * span, y = j * rise + rise * .3
        d.plane(u - .52, y - .07, 1.04, 1.5, .04, trim, .9)
        d.plane(u - .43, y, .86, 1.36, .07, f.glass)
      }
    if (gable && gable(len / 2) > 2.3) {
      d.plane(len / 2 - .42, height + .35, .84, 1.1, .04, trim, .9)
      d.plane(len / 2 - .34, height + .43, .68, .94, .07, f.glass)
    }
  },
}

// The head of a flat-roofed wall: battlements on a Gothic hall, and on any
// other a low parapet under a metal cap.
export function parapet(f, { len, height }, d) {
  if (len < 1.1 || f.family === 'plain' || f.family === 'colonnade') return
  if (f.family === 'gothic') return battlements(d, len, height, f)
  d.box(len / 2, height + .2, len + .05, .42, 0, .24, f.wall)
  d.box(len / 2, height + .43, len + .08, .06, 0, .3, '#d9d6cd')
}

export { inPassage }
