import { describe, expect, it } from 'vitest'

import { lonLatToGrid } from './geo'
import { landingZone, ZONE_LEVELS, zoneDistance, zoneFeatures } from './landingZone'
import { readToyBundle } from './toyFiles'

const b = readToyBundle()
const COLS = 10
const cell = (r: number, c: number) => r * COLS + c
/** `n` finishes in the middle of cell (r, c). */
const at = (r: number, c: number, n: number) => Array.from({ length: n }, () => ({ x: c * 5 + 2.5, y: r * 5 + 2.5 }))

// Twenty shots strung along the hole (+y), a little side to side, and one stray far right.
const shots = [
  ...Array.from({ length: 19 }, (_, k) => ({ x: 22 + (k % 3) * 2, y: 8 + k * 1.5 })),
  { x: 41, y: 20 },
]

describe('landingZone', () => {
  it('no finishes, or only finishes off the grid, is no zone', () => {
    expect(landingZone(b, [])).toBeNull()
    expect(landingZone(b, [{ x: -40, y: 900 }])).toBeNull()
  })

  it('the levels are half and nine in ten', () => {
    expect(ZONE_LEVELS).toEqual({ inner: 0.5, outer: 0.9 })
  })

  it('half of the finishes are inside the inner ellipse and nine in ten inside the outer', () => {
    const zone = landingZone(b, shots)
    if (!zone) throw new Error('no zone')
    const inside = (scale: number) => shots.filter((p) => zoneDistance(zone, p) <= scale + 1e-9).length
    expect(inside(zone.inner)).toBe(10)
    expect(inside(zone.outer)).toBe(18)
    expect(zone.outer).toBeGreaterThan(zone.inner)
    // The stray is one of the two left outside.
    expect(zoneDistance(zone, shots[19])).toBeGreaterThan(zone.outer)
  })

  it('is centred on the mean finish and long where the shots spread long', () => {
    const zone = landingZone(b, shots)
    if (!zone) throw new Error('no zone')
    expect(zone.cx).toBeCloseTo(shots.reduce((s, p) => s + p.x, 0) / 20, 9)
    expect(zone.cy).toBeCloseTo(shots.reduce((s, p) => s + p.y, 0) / 20, 9)
    expect(zone.a).toBeGreaterThan(zone.b)
    // The long axis runs up the hole, give or take: more along y than along x.
    expect(Math.abs(Math.sin(zone.theta))).toBeGreaterThan(Math.abs(Math.cos(zone.theta)))
  })

  it('a single finish still has a shape: half a cell of spread each way', () => {
    const zone = landingZone(b, at(2, 2, 1))
    if (!zone) throw new Error('no zone')
    expect(zone.a).toBeCloseTo(2.5, 9)
    expect(zone.b).toBeCloseTo(2.5, 9)
    expect(zoneDistance(zone, { x: 15, y: 12.5 })).toBeCloseTo(1, 9)
  })

  it('lists the water and out of bounds cells a shot finished in', () => {
    // Column 9 of the toy hole is out of bounds.
    const zone = landingZone(b, [...at(4, 9, 2), ...at(4, 8, 4)])
    expect(zone?.penalty).toEqual([cell(4, 9)])
    expect(landingZone(b, at(2, 2, 4))?.penalty).toEqual([])
  })
})

describe('zoneFeatures', () => {
  const zone = landingZone(b, [...shots, ...at(4, 9, 1)])
  if (!zone) throw new Error('no zone')
  const fc = zoneFeatures(b.meta, zone)
  const kinds = (kind: string) => fc.features.filter((f) => f.properties.kind === kind)

  it('is one closed ring per ellipse, every point at that ellipse\'s scale', () => {
    for (const kind of ['inner', 'outer'] as const) {
      const [f] = kinds(kind)
      expect(kinds(kind)).toHaveLength(1)
      const ring = f.geometry.coordinates[0]
      expect(ring.length).toBeGreaterThanOrEqual(49)
      expect(ring[0]).toEqual(ring[ring.length - 1])
      for (const [lon, lat] of ring) expect(zoneDistance(zone, lonLatToGrid(b.meta, lon, lat))).toBeCloseTo(zone[kind], 3)
    }
  })

  it('is one square per penalty cell', () => {
    expect(kinds('penalty')).toHaveLength(1)
    expect(kinds('penalty')[0].geometry.coordinates[0]).toHaveLength(5)
  })
})
