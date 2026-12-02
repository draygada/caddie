import { describe, expect, it } from 'vitest'

import type { Aim } from '../lib/aim'
import { testMeta } from '../lib/testBundle'
import { gridToLonLat } from '../lib/geo'
import { aimFeatures, restLabel, targetLabel } from './AimTarget'

const aim: Aim = { club: '7i', dir_deg: 3, target: { x: 30, y: 40 }, toTargetM: 137.16, toPinM: 91.44, stop: { x: 30, y: 40 }, stopM: 137.16, restM: 91.44, custom: true }

describe('labels on the map (part 22)', () => {
  it('the target reads the club and the distance to it; the second line reads what is left', () => {
    expect(targetLabel(aim)).toBe('7 iron · 150 yd')
    // Part 26: one absolute number, the fairway share, or the green share when it is at least as large.
    expect(targetLabel(aim, { fairway: 0.5, rough: 0.42, bunker: 0.08, green: 0, penalty: 0 })).toBe('7 iron · 150 yd · fairway 50%')
    expect(targetLabel(aim, { fairway: 0.2, rough: 0.23, bunker: 0.06, green: 0.506, penalty: 0 })).toBe('7 iron · 150 yd · green 51%')
    expect(restLabel(aim)).toBe('100 yd to pin')
    // Part 26: with the ring out of reach the pills say what the club does.
    const far = { ...aim, toTargetM: 300, toPinM: 10, stopM: 137.16, restM: 182.88 }
    expect(targetLabel(far)).toBe('7 iron · 150 yd')
    expect(restLabel(far)).toBe('200 yd to pin')
  })
})

describe('aimFeatures', () => {
  const meta = testMeta()
  const ball = { x: 27.5, y: 2.5 }

  it('draws the aim line, the line on to the pin, and one dot per finish', () => {
    const finishes = [
      { x: 29, y: 38, penalty: false },
      { x: 33, y: 41, penalty: false },
      { x: 47, y: 30, penalty: true },
    ]
    const fc = aimFeatures(meta, ball, aim, finishes)
    const kinds = fc.features.map((f) => f.properties.kind)
    expect(kinds.filter((k) => k === 'aim')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'rest')).toHaveLength(1)
    expect(kinds.filter((k) => k === 'dot')).toHaveLength(3)
    expect(fc.features.filter((f) => f.properties.penalty)).toHaveLength(1)
  })

  it('the solid line ends where the ball stops; a reach line runs on to a ring placed farther (part 26)', () => {
    const coords = (fc: ReturnType<typeof aimFeatures>, kind: string) => {
      const f = fc.features.find((x) => x.properties.kind === kind)
      return f && f.geometry.type === 'LineString' ? f.geometry.coordinates : null
    }
    const ll = (p: { x: number; y: number }) => {
      const { lon, lat } = gridToLonLat(meta, p)
      return [lon, lat]
    }
    const pin = { x: meta.pin_xy[0], y: meta.pin_xy[1] }
    const near = aimFeatures(meta, ball, aim, [])
    expect(coords(near, 'aim')).toEqual([ll(ball), ll(aim.target)])
    expect(coords(near, 'reach')).toBeNull()
    const far = { ...aim, stop: { x: 28, y: 20 } }
    const fc = aimFeatures(meta, ball, far, [])
    expect(coords(fc, 'aim')).toEqual([ll(ball), ll(far.stop)])
    expect(coords(fc, 'reach')).toEqual([ll(far.stop), ll(far.target)])
    // The lines meet at the ring: ball to stop, stop on to the ring, ring to the pin.
    expect(coords(fc, 'rest')).toEqual([ll(far.target), ll(pin)])
  })

  it('is empty with no aim', () => {
    expect(aimFeatures(meta, ball, null, []).features).toEqual([])
  })
})
