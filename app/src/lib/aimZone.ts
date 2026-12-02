/**
 * The aim zone (part 26): the circle on the Play map. It is where to aim: an ellipse around
 * the aim points whose expected score is within a tenth of a stroke of the best. Pure TypeScript.
 */
import { allowedClubs, meanTotalM } from './aim'
import type { Zone } from './landingZone'
import { actionOutcome } from './rollout'
import { pinBearingDeg } from './shot'
import type { HoleBundle, Lie, Meta, Mode, Player, XY } from './types'

/** How much worse than the best an aim may be and still be in the circle. A display choice. */
export const AIM_ZONE_STROKES = 0.1
/** Offsets from the pin line that are scored: 30 degrees each way in 2 degree steps. */
export const AIM_ZONE_DIRS: number[] = Array.from({ length: 31 }, (_, k) => -30 + 2 * k)
/** Margin around the good aim points, in cells: nobody aims to within less than about 10 m. */
export const AIM_ZONE_MARGIN_CELLS = 2
/** Shots drawn per option; the same draws for every option, so they are compared on the same luck. */
const DRAWS = 200
const SEED = 1

export interface AimOption {
  club: string
  dir_deg: number
  /** Expected strokes to hole out with this club on this line. */
  expected: number
  /** The aim point: the club's average distance along the line. */
  at: XY
}

/** Every club the player may hit from `lie`, at every direction in `AIM_ZONE_DIRS`, scored. */
export function aimOptions(b: HoleBundle, player: Player, ball: XY, lie: Lie, mode: Mode): AimOption[] {
  const toPin = pinBearingDeg(b, ball)
  const options: AimOption[] = []
  for (const club of allowedClubs(player, lie)) {
    const reach = meanTotalM(player, club, lie)
    for (const dir_deg of AIM_ZONE_DIRS) {
      const a = ((toPin + dir_deg) * Math.PI) / 180
      options.push({
        club,
        dir_deg,
        expected: actionOutcome(b, player, ball, lie, club, dir_deg, mode, DRAWS, SEED).expected,
        at: { x: ball.x + reach * Math.sin(a), y: ball.y + reach * Math.cos(a) },
      })
    }
  }
  return options
}

/** The aim points within `AIM_ZONE_STROKES` of the best, plus `keep` (the caddie's own aim point). */
export function goodAims(options: AimOption[], keep?: XY): XY[] {
  if (options.length === 0) return keep ? [keep] : []
  let best = Infinity
  for (const o of options) best = Math.min(best, o.expected)
  const points = options.filter((o) => o.expected < best + AIM_ZONE_STROKES).map((o) => o.at)
  return keep ? [...points, keep] : points
}

/** The ellipse around `points`: turned to lie along them, with a margin, every point inside. */
export function aimZone(meta: Meta, points: XY[]): Zone | null {
  const n = points.length
  if (n === 0) return null
  let mx = 0
  let my = 0
  for (const p of points) {
    mx += p.x / n
    my += p.y / n
  }
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const p of points) {
    sxx += (p.x - mx) ** 2
    syy += (p.y - my) ** 2
    sxy += (p.x - mx) * (p.y - my)
  }
  // The direction the points are strung out along.
  const theta = sxy === 0 && sxx >= syy ? 0 : 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  // Their extent along and across that direction; the centre is the middle of it.
  let u0 = Infinity
  let u1 = -Infinity
  let v0 = Infinity
  let v1 = -Infinity
  for (const p of points) {
    const u = (p.x - mx) * cos + (p.y - my) * sin
    const v = -(p.x - mx) * sin + (p.y - my) * cos
    u0 = Math.min(u0, u)
    u1 = Math.max(u1, u)
    v0 = Math.min(v0, v)
    v1 = Math.max(v1, v)
  }
  const cu = (u0 + u1) / 2
  const cv = (v0 + v1) / 2
  const margin = AIM_ZONE_MARGIN_CELLS * meta.cell_m
  const zone: Zone = {
    cx: mx + cu * cos - cv * sin,
    cy: my + cu * sin + cv * cos,
    theta,
    a: (u1 - u0) / 2 + margin,
    b: (v1 - v0) / 2 + margin,
    scale: 1,
    penalty: [],
  }
  // A point in a corner of that box can sit just outside the ellipse: grow it to take them all.
  for (const p of points) {
    const dx = p.x - zone.cx
    const dy = p.y - zone.cy
    zone.scale = Math.max(zone.scale, Math.hypot((dx * cos + dy * sin) / zone.a, (-dx * sin + dy * cos) / zone.b))
  }
  return zone
}
