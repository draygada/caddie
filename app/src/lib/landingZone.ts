/**
 * The landing zone (part 26): the cells the current club and aim can reach, each with how
 * good it is to finish there and how likely. Built from the finishes the aim already draws.
 * Pure TypeScript.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { gridToLonLat } from './geo'
import { rampColour } from './heatmap'
import type { HoleBundle, Meta } from './types'

/** The ramp spans the best cell in the zone to this many strokes worse: what a penalty costs. */
export const ZONE_SPAN_STROKES = 1
/** The heat map opacity of docs/design.md section 5, reached where most shots finish. */
export const ZONE_MAX_OPACITY = 0.55

const LIE_WATER = 6
const LIE_OB = 7

export interface ZoneCell {
  r: number
  c: number
  /** 0 is the best spot in the zone, 1 is a stroke or more worse, or a penalty cell. */
  t: number
  opacity: number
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

  const penalty = (i: number) => b.lie[i] === LIE_WATER || b.lie[i] === LIE_OB || b.lie[i] === 0 || Number.isNaN(b.value[i])
  let best = Infinity
  let most = 0
  for (const [i, n] of near) {
    if (!penalty(i)) best = Math.min(best, b.value[i])
    most = Math.max(most, n)
  }
  const cells: ZoneCell[] = []
  for (const [i, n] of near) {
    const t = penalty(i) ? 1 : Math.min(Math.max((b.value[i] - best) / ZONE_SPAN_STROKES, 0), 1)
    cells.push({ r: Math.floor(i / cols), c: i % cols, t, opacity: (ZONE_MAX_OPACITY * n) / most })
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
    const [red, green, blue] = rampColour(z.t)
    return {
      type: 'Feature',
      properties: { colour: `rgb(${red},${green},${blue})`, opacity: z.opacity },
      geometry: { type: 'Polygon', coordinates: [[corner(x, y), corner(x + m, y), corner(x + m, y + m), corner(x, y + m), corner(x, y)]] },
    }
  })
  return { type: 'FeatureCollection', features }
}
