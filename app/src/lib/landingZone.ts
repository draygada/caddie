/**
 * The landing zone (part 26): the cells the current club and aim can reach, each with how
 * good it is to finish there and how likely. Built from the finishes the aim already draws.
 * Pure TypeScript.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { gridToLonLat } from './geo'
import { rampColour, type RGB, STOPS } from './heatmap'
import type { HoleBundle, Meta } from './types'

/** The ramp spans the typical finish of the shot to this many strokes worse: what a penalty costs. */
export const ZONE_SPAN_STROKES = 1
/**
 * Reached where most shots finish. Above the 0.55 of docs/design.md section 5: the zone is a
 * small patch and has to read in sunlight.
 */
export const ZONE_MAX_OPACITY = 0.7

const LIE_WATER = 6
const LIE_OB = 7

export interface ZoneCell {
  r: number
  c: number
  /** 0 is as good as the typical finish or better, 1 is `ZONE_SPAN_STROKES` or more worse. */
  t: number
  opacity: number
  /** Water or out of bounds: drawn in the last stop, red, whatever `t` is. */
  penalty: boolean
}

/**
 * A good spot takes the yellow stop and a stroke worse the blue one. The dark blue stop is
 * left out: over grass it reads as shadow.
 */
const BEST_STOP = 3
const WORST_STOP = 1

/** Hot is where to land. Red is kept for penalty cells. */
export function zoneColour(z: Pick<ZoneCell, 't' | 'penalty'>): RGB {
  if (z.penalty) return STOPS[STOPS.length - 1]
  return rampColour((BEST_STOP - z.t * (BEST_STOP - WORST_STOP)) / (STOPS.length - 1))
}

/** The legend bar: a good spot on the left, a stroke worse on the right. */
export function zoneGradientCss(): string {
  const stops = STOPS.slice(WORST_STOP, BEST_STOP + 1).reverse()
  return `linear-gradient(90deg, ${stops.map((s, k) => `rgb(${s[0]} ${s[1]} ${s[2]}) ${(100 * k) / (stops.length - 1)}%`).join(', ')})`
}

export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): ZoneCell[] {
  const { rows, cols, cell_m } = b.meta
  // near[i]: finishes in cell i and its eight neighbours.
  const near = new Map<number, number>()
  for (const f of finishes) {
    const r0 = Math.floor(f.y / cell_m)
    const c0 = Math.floor(f.x / cell_m)
    if (r0 < 0 || r0 >= rows || c0 < 0 || c0 >= cols) continue
    for (let r = Math.max(r0 - 1, 0); r <= Math.min(r0 + 1, rows - 1); r++) {
      for (let c = Math.max(c0 - 1, 0); c <= Math.min(c0 + 1, cols - 1); c++) {
        const i = r * cols + c
        near.set(i, (near.get(i) ?? 0) + 1)
      }
    }
  }
  if (near.size === 0) return []

  const penalty = (i: number) => b.lie[i] === LIE_WATER || b.lie[i] === LIE_OB || b.lie[i] === 0
  // A cell with no value that is not a penalty cell is one the ball cannot rest in (trees, part 17).
  for (const i of [...near.keys()]) if (!penalty(i) && Number.isNaN(b.value[i])) near.delete(i)
  if (near.size === 0) return []
  // The yardstick is the typical result of this shot: the median strokes to go over the
  // finishes. The single best cell would be one lucky spot and would dim everything else.
  const landed: number[] = []
  for (const f of finishes) {
    const r = Math.floor(f.y / cell_m)
    const c = Math.floor(f.x / cell_m)
    if (r < 0 || r >= rows || c < 0 || c >= cols) continue
    const v = b.value[r * cols + c]
    if (!penalty(r * cols + c) && !Number.isNaN(v)) landed.push(v)
  }
  landed.sort((p, q) => p - q)
  let best = landed.length > 0 ? landed[Math.floor((landed.length - 1) / 2)] : Infinity
  let most = 0
  for (const [i, n] of near) {
    // Every finish was a penalty: fall back to the best cell beside them.
    if (landed.length === 0 && !penalty(i)) best = Math.min(best, b.value[i])
    most = Math.max(most, n)
  }
  const cells: ZoneCell[] = []
  for (const [i, n] of near) {
    const t = penalty(i) ? 1 : Math.min(Math.max((b.value[i] - best) / ZONE_SPAN_STROKES, 0), 1)
    // Square root: the count falls off fast from the middle, and a linear scale leaves the zone too faint to read.
    cells.push({ r: Math.floor(i / cols), c: i % cols, t, opacity: ZONE_MAX_OPACITY * Math.sqrt(n / most), penalty: penalty(i) })
  }
  return cells.sort((p, q) => p.r - q.r || p.c - q.c)
}

export type ZoneFeature = Feature<Polygon, { colour: string; opacity: number }>

/** One square per cell, drawn as the 5 m cell it is (docs/design.md section 5: do not smooth). */
export function zoneFeatures(meta: Meta, cells: ZoneCell[]): FeatureCollection<Polygon, { colour: string; opacity: number }> {
  const m = meta.cell_m
  const corner = (x: number, y: number) => {
    const { lon, lat } = gridToLonLat(meta, { x, y })
    return [lon, lat]
  }
  const features: ZoneFeature[] = cells.map((z) => {
    const x = z.c * m
    const y = z.r * m
    const [red, green, blue] = zoneColour(z)
    return {
      type: 'Feature',
      properties: { colour: `rgb(${red},${green},${blue})`, opacity: z.opacity },
      geometry: { type: 'Polygon', coordinates: [[corner(x, y), corner(x + m, y), corner(x + m, y + m), corner(x, y + m), corner(x, y)]] },
    }
  })
  return { type: 'FeatureCollection', features }
}
