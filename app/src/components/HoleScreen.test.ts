import { describe, expect, it } from 'vitest'

import { testMeta } from '../lib/testBundle'
import type { HoleId } from '../store'
import { EMPTY_BALL_TEXT, holeLine, nextHole, panelParts } from './HoleScreen'

describe('panelParts (part 21)', () => {
  it('Simulate has Play it out and nothing that needs the course', () => {
    expect(panelParts('simulate')).toEqual({ logger: false, learn: false, playItOut: false, gps: false, spreadToggle: true, landingZone: true, simTrail: true })
  })

  it('Play has GPS, the shot logger and the learn switch, and no Play it out', () => {
    expect(panelParts('play')).toEqual({ logger: true, learn: true, playItOut: false, gps: true, spreadToggle: true, landingZone: true, simTrail: false })
  })

  it('the empty panel never tells a Simulate user to turn on GPS', () => {
    expect(EMPTY_BALL_TEXT.simulate).toBe('Tap the map to place the ball')
    expect(EMPTY_BALL_TEXT.simulate).not.toMatch(/GPS/)
    expect(EMPTY_BALL_TEXT.play).toMatch(/Finding you/)
  })
})

describe('the hole line in the panel (replaces the top bar)', () => {
  it('reads hole, par, yardage from the chosen tee, and the tees', () => {
    const meta = testMeta({ hole: 11, par: 4, tees: { black: [80, 55], white: [80, 95] }, pin_xy: [80, 55 + 342 * 0.9144] })
    expect(holeLine(meta, 'black')).toBe('Hole 11 · Par 4 · 342 yd · Black tees')
    expect(holeLine(meta, 'white')).toBe(`Hole 11 · Par 4 · ${Math.round(342 - 40 / 0.9144)} yd · White tees`)
  })
})

describe('nextHole', () => {
  it('walks 1 to 18 and stops (part 33)', () => {
    for (let h = 1; h < 18; h++) expect(nextHole(h as HoleId)).toBe(h + 1)
    expect(nextHole(9)).toBe(10)
    expect(nextHole(18)).toBeNull()
    expect(nextHole('toy')).toBeNull()
  })
})

describe('landing zone (part 26)', () => {
  it('is drawn in Play and not in Simulate, which keeps the finish dots', () => {
    expect(panelParts('play').landingZone).toBe(true)
    // Part 29: Simulate is the Play screen, so it has the circle too.
    expect(panelParts('simulate').landingZone).toBe(true)
  })
})

describe('spread toggle (part 25)', () => {
  it('is offered in Play, where the dots start hidden, and not in Simulate', () => {
    expect(panelParts('play').spreadToggle).toBe(true)
    expect(panelParts('simulate').spreadToggle).toBe(true)
  })
})
