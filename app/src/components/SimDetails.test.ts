import { describe, expect, it } from 'vitest'

import { testMeta } from '../lib/testBundle'
import { gridToLonLat } from '../lib/geo'
import { pickerRows } from './ClubPicker'
import { penaltyNotice, puttLine, replayLabel, simShotLine } from './SimDetails'
import { simTrailFeatures } from './SimTrail'

const shot = { from: { x: 20, y: 5 }, to: { x: 24, y: 205 }, club: 'driver', lie: 1 as const, endLie: 3 as const, penalty: false }

describe('the shots taken (part 29)', () => {
  it('reads the number, the club, how far it went and where it finished', () => {
    // 200.04 m is 219 yards.
    expect(simShotLine(shot, 0)).toBe('1. Driver, 219 yd, rough')
    expect(simShotLine({ ...shot, club: 'sw30', endLie: 5 }, 2)).toBe('3. SW 30, 219 yd, green')
  })

  it('says so when it cost a penalty stroke', () => {
    expect(simShotLine({ ...shot, endLie: 6, penalty: true }, 1)).toBe('2. Driver, 219 yd, water, penalty')
    expect(simShotLine({ ...shot, endLie: 7, penalty: true }, 1)).toBe('2. Driver, 219 yd, out of bounds, penalty')
  })
})

describe('the trail on the map (part 29)', () => {
  it('is one line per shot from where it was hit to where it came to rest, flagged when a penalty', () => {
    const meta = testMeta()
    const fc = simTrailFeatures(meta, [shot, { ...shot, from: shot.to, to: { x: 40, y: 300 }, penalty: true }])
    expect(fc.features).toHaveLength(2)
    const ll = (p: { x: number; y: number }) => {
      const { lon, lat } = gridToLonLat(meta, p)
      return [lon, lat]
    }
    expect(fc.features[0].geometry.coordinates).toEqual([ll(shot.from), ll(shot.to)])
    expect(fc.features.map((f) => f.properties.penalty)).toEqual([false, true])
    expect(simTrailFeatures(meta, []).features).toEqual([])
  })
})

describe('the club picker (part 29)', () => {
  const player = { club_order: ['driver', '3w', '5h', '7i', '9i', 'pw', 'sw', 'sw50'] }
  it('lists the clubs for the lie in the three rows, the driver only on the tee', () => {
    expect(pickerRows(player as never, 1)).toEqual([
      { label: 'Woods', clubs: ['driver', '3w', '5h'] },
      { label: 'Irons', clubs: ['7i', '9i'] },
      { label: 'Wedges', clubs: ['pw', 'sw', 'sw50'] },
    ])
    expect(pickerRows(player as never, 2)[0]).toEqual({ label: 'Woods', clubs: ['3w', '5h'] })
  })
})

describe('puttLine', () => {
  it('says how far the ball is from the pin in feet and the putts expected from there', () => {
    expect(puttLine(6.096, 1.87)).toBe('20 ft from the pin, 1.9 putts expected')
    expect(puttLine(0.3, 1)).toBe('1 ft from the pin, 1.0 putts expected')
  })
})

describe('penaltyNotice', () => {
  const base = { from: { x: 0, y: 0 }, to: { x: 0, y: 200 }, club: 'driver', lie: 1 as const }
  const out = { ...base, endLie: 7 as const, penalty: true }

  it('offers the choice when the last shot went out, on the map or off it', () => {
    const choose = { title: 'Out of bounds', message: 'One penalty stroke added. Re-tee or take a drop.', relief: 'choose' }
    expect(penaltyNotice(out, 'choose')).toEqual(choose)
    expect(penaltyNotice({ ...out, endLie: 0 }, 'choose')).toEqual(choose)
  })

  it('asks for the spot while a drop is waiting', () => {
    expect(penaltyNotice(out, 'drop')).toEqual({ title: 'Take a drop', message: 'Tap the course where you are dropping.', relief: 'drop' })
  })

  it('says nothing about out of bounds once the choice is made', () => {
    expect(penaltyNotice(out, null)).toBeNull()
  })

  it('says in the water for water', () => {
    expect(penaltyNotice({ ...base, endLie: 6, penalty: true }, null)).toEqual({
      title: 'In the water',
      message: 'One penalty stroke added. Your next shot is from the drop.',
      relief: null,
    })
  })

  it('says nothing after a clean shot or before any shot', () => {
    expect(penaltyNotice({ ...base, endLie: 3, penalty: false }, null)).toBeNull()
    expect(penaltyNotice(undefined, null)).toBeNull()
  })

  it('names the replay button for where the shot was hit from', () => {
    expect(replayLabel(out)).toBe('Re-tee')
    expect(replayLabel({ ...out, lie: 3 })).toBe('Replay shot')
  })
})
