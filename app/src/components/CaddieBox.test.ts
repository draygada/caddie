import { describe, expect, it } from 'vitest'

import type { Aim } from '../lib/aim'
import { caddieBoxLines } from './CaddieBox'

const aim: Aim = {
  club: 'driver',
  dir_deg: 2,
  target: { x: 30, y: 210 },
  toTargetM: 209.4,
  toPinM: 187,
  stop: { x: 30, y: 210 },
  stopM: 209.4,
  restM: 187,
  custom: false,
}

describe('caddie box (part 26)', () => {
  it('names the recommended club and the distance to the middle of its zone', () => {
    expect(caddieBoxLines(aim)).toEqual({ label: 'Caddie', club: 'Driver', distance: '229 yd to zone' })
    expect(caddieBoxLines({ ...aim, club: '9i', stopM: 112.47 })).toEqual({ label: 'Caddie', club: '9 iron', distance: '123 yd to zone' })
  })

  it('keeps its shape without a shot to recommend', () => {
    expect(caddieBoxLines(null)).toEqual({ label: 'Caddie', club: 'No pick yet', distance: '' })
  })
})
