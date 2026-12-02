import { describe, expect, it } from 'vitest'

import { meanTotalM } from './aim'
import { AIM_ZONE_DIRS, AIM_ZONE_MARGIN_CELLS, AIM_ZONE_STROKES, type AimOption, aimOptions, aimZone, goodAims } from './aimZone'
import { zoneDistance, zoneFeatures } from './landingZone'
import { pinBearingDeg } from './shot'
import { readToyBundle, toyPlayerDoc } from './toyFiles'

const b = readToyBundle()
const player = toyPlayerDoc()
const ball = { x: 27.5, y: 2.5 }

describe('aimOptions', () => {
  it('scores every allowed club from 30 degrees left of the pin to 30 right in 2 degree steps', () => {
    expect(AIM_ZONE_DIRS).toHaveLength(31)
    expect([AIM_ZONE_DIRS[0], AIM_ZONE_DIRS[15], AIM_ZONE_DIRS[30]]).toEqual([-30, 0, 30])
    const options = aimOptions(b, player, ball, 2, 'drop')
    expect(options).toHaveLength(31 * player.club_order.length)
    for (const o of options) expect(Number.isFinite(o.expected)).toBe(true)
  })

  it('puts each aim point at the club\'s average distance along its line', () => {
    const straight = aimOptions(b, player, ball, 2, 'drop').find((o) => o.dir_deg === 0)
    if (!straight) throw new Error('no straight option')
    const reach = meanTotalM(player, straight.club, 2)
    const bearing = (pinBearingDeg(b, ball) * Math.PI) / 180
    expect(straight.at.x).toBeCloseTo(ball.x + reach * Math.sin(bearing), 9)
    expect(straight.at.y).toBeCloseTo(ball.y + reach * Math.cos(bearing), 9)
  })
})

describe('goodAims', () => {
  const option = (expected: number, x: number): AimOption => ({ club: '7i', dir_deg: 0, expected, at: { x, y: 100 } })

  it('keeps the best and everything within a tenth of a stroke of it', () => {
    expect(AIM_ZONE_STROKES).toBe(0.1)
    const kept = goodAims([option(4.0, 10), option(4.1, 20), option(4.11, 30), option(4.6, 40), option(3.95, 50)])
    // Best is 3.95: 4.0 is in, 4.1 and worse are out.
    expect(kept.map((p) => p.x).sort((p, q) => p - q)).toEqual([10, 50])
  })

  it('always keeps the caddie\'s own aim point', () => {
    const kept = goodAims([option(4.0, 10), option(4.6, 40)], { x: 99, y: 100 })
    expect(kept).toContainEqual({ x: 99, y: 100 })
    expect(kept).toHaveLength(2)
  })

  it('nothing to choose from is nothing', () => {
    expect(goodAims([])).toEqual([])
  })
})

describe('aimZone', () => {
  it('no points is no circle', () => {
    expect(aimZone(b.meta, [])).toBeNull()
  })

  it('a lone point is a circle of two cells radius', () => {
    const zone = aimZone(b.meta, [{ x: 20, y: 30 }])
    if (!zone) throw new Error('no zone')
    expect([zone.cx, zone.cy]).toEqual([20, 30])
    expect(AIM_ZONE_MARGIN_CELLS).toBe(2)
    expect(zone.a * zone.scale).toBeCloseTo(10, 9)
    expect(zone.b * zone.scale).toBeCloseTo(10, 9)
  })

  it('holds every point, and lies along points strung across the hole', () => {
    const points = [10, 16, 22, 28, 34, 40].map((x) => ({ x, y: 30 + 0.02 * (x - 25) ** 2 }))
    const zone = aimZone(b.meta, points)
    if (!zone) throw new Error('no zone')
    for (const p of points) expect(zoneDistance(zone, p)).toBeLessThanOrEqual(zone.scale + 1e-9)
    expect(zone.a).toBeGreaterThan(zone.b)
    // The long axis runs across the hole: more along x than along y.
    expect(Math.abs(Math.cos(zone.theta))).toBeGreaterThan(Math.abs(Math.sin(zone.theta)))
    // Two cells of margin past the outermost point, not much more.
    expect(zone.a * zone.scale).toBeGreaterThanOrEqual(15 + 10 - 1e-9)
    expect(zone.a * zone.scale).toBeLessThan(15 + 10 + 4)
  })

  it('draws as one closed ring', () => {
    const zone = aimZone(b.meta, [{ x: 20, y: 30 }, { x: 30, y: 30 }])
    const fc = zoneFeatures(b.meta, zone)
    expect(fc.features).toHaveLength(1)
    expect(fc.features[0].properties.kind).toBe('ring')
  })
})
