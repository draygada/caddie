/**
 * The landing zone (part 26): where the caddie's recommended shot is likely to finish, as an
 * ellipse fitted to the simulated finishes and drawn at two scales, one holding half of them
 * and one holding nine in ten. Pure TypeScript.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { gridToLonLat } from './geo'
import type { HoleBundle, Meta, XY } from './types'

/** The usual pair for a spread: the likely result, and nearly all results. */
export const ZONE_LEVELS = { inner: 0.5, outer: 0.9 }

const LIE_WATER = 6
const LIE_OB = 7
const RING_POINTS = 64

export interface Zone {
  /** The mean finish, grid metres. */
  cx: number
  cy: number
  /** Direction of the long axis, radians from +x. */
  theta: number
  /** Standard deviation along the long and the short axis, metres. */
  a: number
  b: number
  /** Scale of each ellipse, in standard deviations. */
  inner: number
  outer: number
  /** Flat indices of the water and out of bounds cells a shot finished in. */
  penalty: number[]
}

/** How far `p` is from the centre in the ellipse's own shape, in standard deviations. */
export function zoneDistance(zone: Zone, p: XY): number {
  const dx = p.x - zone.cx
  const dy = p.y - zone.cy
  const u = dx * Math.cos(zone.theta) + dy * Math.sin(zone.theta)
  const v = -dx * Math.sin(zone.theta) + dy * Math.cos(zone.theta)
  return Math.hypot(u / zone.a, v / zone.b)
}

export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): Zone | null {
  const { rows, cols, cell_m } = b.meta
  const pts: XY[] = []
  const penalty = new Set<number>()
  for (const f of finishes) {
    const r = Math.floor(f.y / cell_m)
    const c = Math.floor(f.x / cell_m)
    if (r < 0 || r >= rows || c < 0 || c >= cols) continue
    pts.push({ x: f.x, y: f.y })
    const i = r * cols + c
    if (b.lie[i] === LIE_WATER || b.lie[i] === LIE_OB || b.lie[i] === 0) penalty.add(i)
  }
  const n = pts.length
  if (n === 0) return null

  let cx = 0
  let cy = 0
  for (const p of pts) {
    cx += p.x / n
    cy += p.y / n
  }
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const p of pts) {
    sxx += (p.x - cx) ** 2 / n
    syy += (p.y - cy) ** 2 / n
    sxy += ((p.x - cx) * (p.y - cy)) / n
  }
  // Principal axes of the covariance: the long one first.
  const theta = sxy === 0 && sxx >= syy ? 0 : 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const mid = (sxx + syy) / 2
  const half = Math.hypot((sxx - syy) / 2, sxy)
  // Half a cell of spread at least, so the shape never collapses to a line or a point.
  const floor = cell_m / 2
  const zone: Zone = {
    cx,
    cy,
    theta,
    a: Math.max(Math.sqrt(mid + half), floor),
    b: Math.max(Math.sqrt(Math.max(mid - half, 0)), floor),
    inner: 1,
    outer: 1,
    penalty: [...penalty].sort((p, q) => p - q),
  }
  // Scale each ellipse to what the shots actually did, not to what a bell curve would predict.
  const d = pts.map((p) => zoneDistance(zone, p)).sort((p, q) => p - q)
  const scale = (share: number) => Math.max(d[Math.max(Math.ceil(share * n) - 1, 0)], 1)
  zone.inner = scale(ZONE_LEVELS.inner)
  zone.outer = Math.max(scale(ZONE_LEVELS.outer), zone.inner)
  return zone
}

export type ZoneKind = 'inner' | 'outer' | 'penalty'

/** The two ellipses as polygons, and a square for every penalty cell. */
export function zoneFeatures(meta: Meta, zone: Zone | null): FeatureCollection<Polygon, { kind: ZoneKind }> {
  const features: Feature<Polygon, { kind: ZoneKind }>[] = []
  if (!zone) return { type: 'FeatureCollection', features }
  const at = (x: number, y: number) => {
    const { lon, lat } = gridToLonLat(meta, { x, y })
    return [lon, lat]
  }
  const cos = Math.cos(zone.theta)
  const sin = Math.sin(zone.theta)
  for (const kind of ['outer', 'inner'] as const) {
    const ring: number[][] = []
    for (let k = 0; k < RING_POINTS; k++) {
      const t = (2 * Math.PI * k) / RING_POINTS
      const u = zone[kind] * zone.a * Math.cos(t)
      const v = zone[kind] * zone.b * Math.sin(t)
      ring.push(at(zone.cx + u * cos - v * sin, zone.cy + u * sin + v * cos))
    }
    ring.push(ring[0])
    features.push({ type: 'Feature', properties: { kind }, geometry: { type: 'Polygon', coordinates: [ring] } })
  }
  const m = meta.cell_m
  for (const i of zone.penalty) {
    const x = (i % meta.cols) * m
    const y = Math.floor(i / meta.cols) * m
    features.push({
      type: 'Feature',
      properties: { kind: 'penalty' },
      geometry: { type: 'Polygon', coordinates: [[at(x, y), at(x + m, y), at(x + m, y + m), at(x, y + m), at(x, y)]] },
    })
  }
  return { type: 'FeatureCollection', features }
}
