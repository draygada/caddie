import { describe, expect, it } from 'vitest'

import { testBundle } from '../lib/testBundle'
import { nextHole, prevHole } from './HoleScreen'
import { pillLine } from './HolePill'
import { barClub, gpsShortText, parseScore, SHEET_OPEN_SHARE, simActionLabel } from './PlaySheet'
import { digitSlots } from './ui/number-flow'

describe('hole pill (part 25)', () => {
  it('shows the yardage from the selected tee and the par', () => {
    const b = testBundle({}, { hole: 11 })
    expect(pillLine(b.meta, Object.keys(b.meta.tees)[0])).toMatch(/^\d+ yd · Par \d$/)
  })

  it('steps back through holes 12, 11, 10, 3, 2, 1 and stops at the ends', () => {
    expect(prevHole(1)).toBeNull()
    expect(prevHole(2)).toBe(1)
    expect(prevHole(3)).toBe(2)
    expect(prevHole(10)).toBe(3)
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

  it('reads a typed score: whole strokes from 0 to 99, nothing else', () => {
    expect(parseScore('5')).toBe(5)
    expect(parseScore(' 12 ')).toBe(12)
    expect(parseScore('0')).toBe(0)
    expect(parseScore('')).toBeNull()
    expect(parseScore('4.5')).toBeNull()
    expect(parseScore('-1')).toBeNull()
    expect(parseScore('100')).toBeNull()
    expect(parseScore('five')).toBeNull()
  })

  it('opens the sheet to 72% of the screen', () => {
    expect(SHEET_OPEN_SHARE).toBe(0.72)
  })

  it('rolls only the digits that changed, and in the direction the score moved', () => {
    expect(digitSlots(4, 5)).toEqual([{ digit: '5', from: '4', rolls: true }])
    expect(digitSlots(9, 10)).toEqual([
      { digit: '1', from: '', rolls: true },
      { digit: '0', from: '9', rolls: true },
    ])
    expect(digitSlots(12, 13)).toEqual([
      { digit: '1', from: '1', rolls: false },
      { digit: '3', from: '2', rolls: true },
    ])
    expect(digitSlots(7, 7)).toEqual([{ digit: '7', from: '7', rolls: false }])
  })

  it('says in one line that location is off and what to do instead', () => {
    expect(gpsShortText('User denied Geolocation')).toBe('Location is off for this site. Tap the map to place your ball.')
    expect(gpsShortText('Timeout expired')).toBe('Cannot find you yet. Tap the map to place your ball.')
  })
})

describe('the bar in Simulate (part 29)', () => {
  it('reads the expected putts when the hole is finished, whatever the club was', () => {
    expect(barClub({ hasBall: true, onGreen: true, club: 'sw', own: false, putts: 1.87 })).toEqual({ label: 'On the green', value: '1.9 putts', tone: 'ink' })
    expect(barClub({ hasBall: true, onGreen: true, club: 'sw', own: false, putts: 1 }).value).toBe('1.0 putts')
    expect(barClub({ hasBall: true, onGreen: false, club: 'sw', own: false, putts: null }).value).toBe('SW')
  })

  it('the button hits, then offers the next hole, or to go again on the last', () => {
    expect(simActionLabel(false, true)).toBe('Hit')
    expect(simActionLabel(false, false)).toBe('Hit')
    expect(simActionLabel(true, true)).toBe('Next hole')
    expect(simActionLabel(true, false)).toBe('Again')
  })
})
