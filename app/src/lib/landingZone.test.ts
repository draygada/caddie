import { describe, expect, it } from 'vitest'

import { lonLatToGrid } from './geo'
import { type Zone, zoneDistance, zoneFeatures } from './landingZone'
import { readToyBundle } from './toyFiles'

const b = readToyBundle()
const zone: Zone = { cx: 25, cy: 20, theta: Math.PI / 6, a: 12, b: 5, scale: 1.5, penalty: [14] }

describe('zoneDistance', () => {
  it('is 0 at the centre and 1 one semi-axis out along either axis', () => {
    expect(zoneDistance(zone, { x: 25, y: 20 })).toBe(0)
    expect(zoneDistance(zone, { x: 25 + 12 * Math.cos(Math.PI / 6), y: 20 + 12 * Math.sin(Math.PI / 6) })).toBeCloseTo(1, 9)
    expect(zoneDistance(zone, { x: 25 - 5 * Math.sin(Math.PI / 6), y: 20 + 5 * Math.cos(Math.PI / 6) })).toBeCloseTo(1, 9)
  })
})

describe('zoneFeatures', () => {
  const fc = zoneFeatures(b.meta, zone)
  const kinds = (kind: string) => fc.features.filter((f) => f.properties.kind === kind)

  it('is one closed ring, every point at the ellipse\'s scale', () => {
    expect(kinds('ring')).toHaveLength(1)
    const ring = kinds('ring')[0].geometry.coordinates[0]
    expect(ring.length).toBeGreaterThanOrEqual(49)
    expect(ring[0]).toEqual(ring[ring.length - 1])
    for (const [lon, lat] of ring) expect(zoneDistance(zone, lonLatToGrid(b.meta, lon, lat))).toBeCloseTo(zone.scale, 3)
  })

  it('is one square per penalty cell, and nothing for no zone', () => {
    expect(kinds('penalty')).toHaveLength(1)
    expect(kinds('penalty')[0].geometry.coordinates[0]).toHaveLength(5)
    expect(zoneFeatures(b.meta, null).features).toEqual([])
  })
})
