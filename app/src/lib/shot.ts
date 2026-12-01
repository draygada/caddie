/**
 * The generative shot model, mirroring solver/caddie/online.py `sample_landing` (and
 * mdp.step_batch) for one draw. Draw order per shot: theta normal, mixture uniform,
 * carry normal, roll normal. docs/fixtures/shot_samples.json is the parity fixture.
 */
import { cellOf, centreOf } from './grid'
import { normal } from './rng'
import type { HoleBundle, Lie, LieMultipliers, LieName, Mode, Player, XY } from './types'

/** Mishit mixture mean, fixed in the solver (dispersion.MISHIT_MEAN). */
export const MISHIT_MEAN = -2

export interface Landing {
  x: number
  y: number
  lie: Lie
  reward: number
  /** Where the ball plays from after the terrain rule. */
  next: XY
}

const FROM_LIE_NAME: Partial<Record<Lie, LieName>> = {
  1: 'tee',
  2: 'fairway',
  3: 'rough',
  4: 'bunker',
  5: 'fairway',
  8: 'rough', // part 17: only the app can put a ball in the trees; it plays as rough
}

/** Roll multiplier of the lie the ball lands on; hazards and trees give no roll. */
export function rollMultiplier(player: Player, landingLie: Lie): number {
  switch (landingLie) {
    case 1:
      return player.lie.tee.roll
    case 2:
      return player.lie.fairway.roll
    case 3:
      return player.lie.rough.roll
    case 4:
      return player.lie.bunker.roll
    case 5:
      return 1
    default:
      return 0
  }
}

/** Part 32: mishit probability from a lie, the lie's `p` when it sets one, else the club's. */
export function lieP(clubP: number, mult: LieMultipliers): number {
  return mult.p ?? clubP
}

/** Part 32: roll multiplier for shots played from a lie (`roll_from`, default `roll`). */
export function lieRollFrom(mult: LieMultipliers): number {
  return mult.roll_from ?? mult.roll
}

/** Part 32: cap on carry plus roll from a lie in meters, Infinity when there is none. */
export function lieMaxTotal(mult: LieMultipliers): number {
  return mult.max_total_m ?? Infinity
}

/** Bearing from `p` to the pin in degrees, 0 along +y, positive to the right. */
export function pinBearingDeg(b: HoleBundle, p: XY): number {
  const [px, py] = b.meta.pin_xy
  return (Math.atan2(px - p.x, py - p.y) * 180) / Math.PI
}

/** Flat index and lie at `p`; outside the grid or an OUT cell reads as OB (7). */
export function locate(b: HoleBundle, p: XY): { i: number; lie: Lie; outside: boolean } {
  const { rows, cols, cell_m } = b.meta
  const r = Math.floor(p.y / cell_m)
  const c = Math.floor(p.x / cell_m)
  const outside = r < 0 || r >= rows || c < 0 || c >= cols
  const { i } = cellOf(b, p)
  const raw = b.lie[i] as Lie
  const lie: Lie = outside || raw === 0 ? 7 : raw
  return { i, lie, outside: outside || raw === 0 }
}

// --- part 17: trees block the ball -----------------------------------------------------------

export const TREE_STEP_BACK_M = 2.5
export const RAY_STEP_M = 1
export const RAY_MAX_M = 320
const LIE_TREES = 8

function isTree(b: HoleBundle, x: number, y: number): boolean {
  const { rows, cols, cell_m } = b.meta
  const r = Math.floor(y / cell_m)
  const c = Math.floor(x / cell_m)
  if (r < 0 || r >= rows || c < 0 || c >= cols) return false
  return b.lie[r * cols + c] === LIE_TREES
}

/**
 * Distance to the first tree point along the ray from `from` at absolute bearing
 * `bearingDeg` (clockwise from +y), sampled every `RAY_STEP_M`; Infinity when none within
 * `maxM`. A ray that starts inside a tree cell ignores trees until it leaves that clump.
 * Same march as `first_tree_distance` in the solver's mdp.py.
 */
export function firstTreeDistance(b: HoleBundle, from: XY, bearingDeg: number, maxM = RAY_MAX_M): number {
  const rad = (bearingDeg * Math.PI) / 180
  const sx = Math.sin(rad)
  const sy = Math.cos(rad)
  let inStartClump = isTree(b, from.x, from.y)
  const steps = Math.floor(maxM / RAY_STEP_M)
  for (let k = 1; k <= steps; k++) {
    const d = k * RAY_STEP_M
    const tree = isTree(b, from.x + d * sx, from.y + d * sy)
    if (inStartClump) {
      if (tree) continue
      inStartClump = false
    } else if (tree) return d
  }
  return Infinity
}

// Flight height (part 17, amended): three estimates of ours, the same as the solver's.
export const TREE_HEIGHT_M = 15
export const APEX_MAX_M = 24
export const APEX_PER_CARRY = 0.3
export const DESCENT_STEP_M = 5

/**
 * Meters of a carry spent below the canopy at each end. The carry is a parabola with apex
 * min(APEX_MAX_M, APEX_PER_CARRY x carry); a shot whose apex does not clear TREE_HEIGHT_M
 * is low for its whole carry. Same formula as `low_flight_m` in the solver.
 */
export function lowFlightM(carry: number): number {
  const apex = Math.min(APEX_MAX_M, APEX_PER_CARRY * carry)
  if (apex <= TREE_HEIGHT_M) return Math.max(carry, 0)
  return (carry * (1 - Math.sqrt(1 - TREE_HEIGHT_M / apex))) / 2
}

/** The point `TREE_STEP_BACK_M` before distance `hit` on the line, walked back out of any tree cell. */
function restBefore(b: HoleBundle, from: XY, bearingDeg: number, hit: number): XY {
  const rad = (bearingDeg * Math.PI) / 180
  const sx = Math.sin(rad)
  const sy = Math.cos(rad)
  let d = Math.max(hit - TREE_STEP_BACK_M, 0)
  while (d > 0 && isTree(b, from.x + d * sx, from.y + d * sy)) d = Math.max(d - TREE_STEP_BACK_M, 0)
  return { x: from.x + d * sx, y: from.y + d * sy }
}

/**
 * Where trees stop a carry of length `carry` from `from` along `bearingDeg`, or null when
 * the ball gets through. Climb: any tree point within the low part of the carry. Descent:
 * the landing point, or the points one and two DESCENT_STEP_M short of it when they are
 * past the low part, taking the first on the line.
 */
function carryStop(b: HoleBundle, from: XY, bearingDeg: number, carry: number, teed: boolean): XY | null {
  if (carry <= 0) return null
  const low = lowFlightM(carry)
  // Part 30: a ball hit from a tee is never stopped on the climb.
  const climb = teed ? Infinity : firstTreeDistance(b, from, bearingDeg, low)
  if (climb !== Infinity) return restBefore(b, from, bearingDeg, climb)
  const rad = (bearingDeg * Math.PI) / 180
  const sx = Math.sin(rad)
  const sy = Math.cos(rad)
  for (const j of [2, 1, 0]) {
    const s = carry - j * DESCENT_STEP_M
    if (s <= 0 || (j > 0 && s <= low)) continue
    if (isTree(b, from.x + s * sx, from.y + s * sy)) return restBefore(b, from, bearingDeg, s)
  }
  return null
}

/** A mean shot counts as blocked when trees stop it in the first half of its carry. */
const BLOCKED_FRACTION = 0.5

function meanShotBlocked(b: HoleBundle, from: XY, bearingDeg: number, carry: number, teed: boolean): boolean {
  const stop = carryStop(b, from, bearingDeg, carry, teed)
  return stop !== null && Math.hypot(stop.x - from.x, stop.y - from.y) < BLOCKED_FRACTION * carry
}

/**
 * The aim to play when following the value grid from an exact ball position. The grid's
 * aim is solved for the cell centre; from a spot right behind a tree the same aim can run
 * straight into it, and a ball that does so stops where it started. If the mean shot of
 * `club` at `dirDeg`, or the shot one sigma of direction either side of it, is blocked
 * from `from`, return the nearest 2 degree step (within plus or minus 90) where none of
 * the three is; otherwise `dirDeg` unchanged.
 */
export function clearAim(b: HoleBundle, player: Player, from: XY, lie: Lie, club: string, dirDeg: number): number {
  const params = player.clubs[club]
  if (!params) return dirDeg
  const mult = player.lie[FROM_LIE_NAME[lie] ?? 'fairway']
  const carry = Math.min(params.mu_c * mult.carry, lieMaxTotal(mult))
  const spread = params.sigma_theta_deg * mult.sigma
  // The mean flight is the aim plus the club's offset (part 28).
  const bearing = pinBearingDeg(b, from) + (params.mu_theta_deg ?? 0)
  // Clear means the mean shot and the shots one sigma either side of it all get through.
  const blocked = (d: number) =>
    [0, -spread, spread].some((off) => meanShotBlocked(b, from, bearing + d + off, carry, lie === 1))
  if (!blocked(dirDeg)) return dirDeg
  for (let step = 2; step <= 180; step += 2) {
    for (const d of [dirDeg - step, dirDeg + step]) {
      if (d < -90 || d > 90) continue
      if (!blocked(d)) return d
    }
  }
  return dirDeg
}

/** Where trees stop a roll of `length` from the landing point (always on the ground), or null. */
function rollStop(b: HoleBundle, land: XY, bearingDeg: number, length: number): XY | null {
  let hit = firstTreeDistance(b, land, bearingDeg, length)
  if (hit === Infinity) {
    // The end point can sit in a tree cell between two march samples.
    const rad = (bearingDeg * Math.PI) / 180
    if (!isTree(b, land.x + length * Math.sin(rad), land.y + length * Math.cos(rad))) return null
    hit = length
  }
  return restBefore(b, land, bearingDeg, hit)
}

/**
 * Drop cell for a water landing: the nearest fairway or rough cell at or below the
 * water cell's row (the tee side), as geometry.compute_drop_index.
 */
export function waterDropCell(b: HoleBundle, waterIndex: number): number {
  const { rows, cols } = b.meta
  const wr = Math.floor(waterIndex / cols)
  const wc = waterIndex % cols
  let best = -1
  let bestD = Infinity
  for (let r = 0; r <= Math.min(wr, rows - 1); r++)
    for (let c = 0; c < cols; c++) {
      const lie = b.lie[r * cols + c]
      if (lie !== 2 && lie !== 3) continue
      const d = (r - wr) ** 2 + (c - wc) ** 2
      if (d < bestD) {
        bestD = d
        best = r * cols + c
      }
    }
  if (best < 0) throw new Error(`water cell ${waterIndex} has no tee-side fairway or rough cell`)
  return best
}

/** Drop cell for an OB landing: the nearest tee, fairway, rough, bunker or green cell, as mdp.ob_drop_lookup. */
export function obDropCell(b: HoleBundle, index: number): number {
  const { rows, cols } = b.meta
  const ir = Math.floor(index / cols)
  const ic = index % cols
  let best = -1
  let bestD = Infinity
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const lie = b.lie[r * cols + c]
      if (lie < 1 || lie > 5) continue
      const d = (r - ir) ** 2 + (c - ic) ** 2
      if (d < bestD) {
        bestD = d
        best = r * cols + c
      }
    }
  if (best < 0) throw new Error('grid has no playable cell')
  return best
}

export function sampleShot(
  b: HoleBundle,
  player: Player,
  from: XY,
  fromLie: Lie,
  club: string,
  dir_deg: number,
  mode: Mode,
  rng: () => number,
): Landing {
  const params = player.clubs[club]
  if (!params) throw new Error(`player has no club ${club}`)
  const mult = player.lie[FROM_LIE_NAME[fromLie] ?? 'fairway']
  const thetaZ = normal(rng)
  const u = rng()
  const xZ = normal(rng)
  const rollZ = normal(rng)
  const xmix = u < lieP(params.p, mult) ? xZ + MISHIT_MEAN : xZ
  // The offset is the golfer's, so the lie does not scale it (part 28).
  const theta = (params.mu_theta_deg ?? 0) + params.sigma_theta_deg * mult.sigma * thetaZ
  const cap = lieMaxTotal(mult)
  const carry = Math.min(params.mu_c * mult.carry * (1 + params.sigma_d * mult.sigma * xmix), cap)
  const bearing = pinBearingDeg(b, from)
  const a = ((bearing + dir_deg + theta) * Math.PI) / 180
  const land = { x: from.x + carry * Math.sin(a), y: from.y + carry * Math.cos(a) }
  const landLie = locate(b, land).lie
  const rawRoll = (params.mu_r + params.sigma_r * rollZ) * lieRollFrom(mult) * rollMultiplier(player, landLie)
  const roll = Math.min(rawRoll, Math.max(cap - carry, 0)) // part 32: carry plus roll within the cap
  const ua = ((bearing + dir_deg) * Math.PI) / 180
  let to = { x: land.x + roll * Math.sin(ua), y: land.y + roll * Math.cos(ua) }
  // Part 17: trees stop a ball that is below the canopy. Carry first, then the roll.
  const stopped = carryStop(b, from, bearing + dir_deg + theta, carry, fromLie === 1)
  if (stopped) to = stopped
  else if (roll !== 0) to = rollStop(b, land, bearing + dir_deg + (roll < 0 ? 180 : 0), Math.abs(roll)) ?? to
  const final = locate(b, to)
  const water = final.lie === 6
  const ob = final.lie === 7
  let reward = -1
  let next: XY = to
  if (water || ob) {
    reward = mode === 'mulligan' ? -1 : -2
    if (mode === 'drop') {
      const target = water ? waterDropCell(b, final.i) : obDropCell(b, final.i)
      next = centreOf(b, Math.floor(target / b.meta.cols), target % b.meta.cols)
    } else {
      next = { x: from.x, y: from.y }
    }
  }
  return { x: to.x, y: to.y, lie: final.lie, reward, next }
}

/** Expected putts from `d_m` on the player's putting table: linear inside, clamped below, extrapolated beyond. */
export function expectedPutts(player: Player, d_m: number): number {
  const xs = player.putting.distance_m
  const ys = player.putting.expected_putts
  const n = xs.length
  if (n === 0) throw new Error('player.putting is empty')
  if (n === 1 || d_m <= xs[0]) return ys[0]
  if (d_m >= xs[n - 1]) {
    const slope = (ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2])
    return ys[n - 1] + slope * (d_m - xs[n - 1])
  }
  let k = 0
  while (xs[k + 1] < d_m) k++
  const t = (d_m - xs[k]) / (xs[k + 1] - xs[k])
  return ys[k] + t * (ys[k + 1] - ys[k])
}
