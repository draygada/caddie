/**
 * An ellipse on the hole and how it is drawn (part 26). The aim zone (`aimZone.ts`) is one.
 * Pure TypeScript.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { gridToLonLat } from './geo'
import type { Meta, XY } from './types'

const RING_POINTS = 64

export interface Zone {
  /** The centre, grid metres. */
  cx: number
  cy: number
  /** Direction of the long axis, radians from +x. */
  theta: number
  /** Half length along the long and the short axis at scale 1, metres. */
  a: number
  b: number
  /** What the axes are multiplied by when it is drawn. */
  scale: number
  /** Flat indices of cells to mark as trouble (red squares). */
  penalty: number[]
}

/** How far `p` is from the centre in the ellipse's own shape: `scale` on the outline. */
export function zoneDistance(zone: Zone, p: XY): number {
  const dx = p.x - zone.cx
  const dy = p.y - zone.cy
  const u = dx * Math.cos(zone.theta) + dy * Math.sin(zone.theta)
  const v = -dx * Math.sin(zone.theta) + dy * Math.cos(zone.theta)
  return Math.hypot(u / zone.a, v / zone.b)
}

export type ZoneKind = 'ring' | 'penalty'

/** The ellipse as a polygon, and a square for every penalty cell. */
export function zoneFeatures(meta: Meta, zone: Zone | null): FeatureCollection<Polygon, { kind: ZoneKind }> {
  const features: Feature<Polygon, { kind: ZoneKind }>[] = []
  if (!zone) return { type: 'FeatureCollection', features }
  const at = (x: number, y: number) => {
    const { lon, lat } = gridToLonLat(meta, { x, y })
    return [lon, lat]
  }
  const cos = Math.cos(zone.theta)
  const sin = Math.sin(zone.theta)
  const ring: number[][] = []
  for (let k = 0; k < RING_POINTS; k++) {
    const t = (2 * Math.PI * k) / RING_POINTS
    const u = zone.scale * zone.a * Math.cos(t)
    const v = zone.scale * zone.b * Math.sin(t)
    ring.push(at(zone.cx + u * cos - v * sin, zone.cy + u * sin + v * cos))
  }
  ring.push(ring[0])
  features.push({ type: 'Feature', properties: { kind: 'ring' }, geometry: { type: 'Polygon', coordinates: [ring] } })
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
