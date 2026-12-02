import { describe, expect, it } from 'vitest'

import { testBundle } from '../lib/testBundle'
import { nextHole, prevHole } from './HoleScreen'
import { pillLine } from './HolePill'
import { barClub, gpsShortText, swipeResult } from './PlaySheet'

describe('hole pill (part 25)', () => {
  it('shows the yardage from the selected tee and the par', () => {
    const b = testBundle({}, { hole: 11 })
    expect(pillLine(b.meta, Object.keys(b.meta.tees)[0])).toMatch(/^\d+ yd · Par \d$/)
  })

  it('steps through holes 10, 11, 12 and stops at the ends', () => {
    expect(prevHole(10)).toBeNull()
    expect(prevHole(11)).toBe(10)
    expect(prevHole(12)).toBe(11)
    expect(nextHole(12)).toBeNull()
    expect(prevHole('toy')).toBeNull()
  })
})

describe('play bar (part 25)', () => {
  it('names the recommended club as it is stamped on the stick', () => {
    expect(barClub({ hasBall: true, onGreen: false, club: 'pw', own: false })).toEqual({ label: 'Club', value: 'PW', tone: 'rec' })
    expect(barClub({ hasBall: true, onGreen: false, club: 'driver', own: false }).value).toBe('Driver')
  })

  it('says so when the club is the player own choice', () => {
    expect(barClub({ hasBall: true, onGreen: false, club: '7i', own: true })).toEqual({ label: 'Your club', value: '7i', tone: 'ink' })
  })

  it('reads Putt on the green, and waits quietly without a position or a shot', () => {
    expect(barClub({ hasBall: true, onGreen: true, club: null, own: false }).value).toBe('Putt')
    expect(barClub({ hasBall: false, onGreen: false, club: null, own: false })).toEqual({ label: 'Club', value: 'Finding you', tone: 'quiet' })
    expect(barClub({ hasBall: true, onGreen: false, club: null, own: false }).value).toBe('No shot')
  })

  it('opens on a swipe up, closes on a swipe down, and toggles on a tap', () => {
    expect(swipeResult(false, -40)).toBe(true)
    expect(swipeResult(true, 40)).toBe(false)
    expect(swipeResult(true, -40)).toBe(true)
    expect(swipeResult(false, 3)).toBe(true)
    expect(swipeResult(true, -3)).toBe(false)
  })

  it('says in one line that location is off and what to do instead', () => {
    expect(gpsShortText('User denied Geolocation')).toBe('Location is off for this site. Tap the map to place your ball.')
    expect(gpsShortText('Timeout expired')).toBe('Cannot find you yet. Tap the map to place your ball.')
  })
})
