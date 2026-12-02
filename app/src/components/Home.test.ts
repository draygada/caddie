import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { testBundle } from '../lib/testBundle'
import { DATA_DIR } from '../lib/toyFiles'
import { COURSE_NAME, HOME_BUTTONS, HOME_LOGO, HOME_TAGLINE, MODES_ON_HOME, teeYards, SETUP_HOLES, startBlocked, teeLabel } from './Home'

describe('home page (part 21)', () => {
  it('offers Play course, then Simulate, then Profile', () => {
    expect(MODES_ON_HOME.map((m) => m.screen)).toEqual(['play', 'simulate'])
    expect(HOME_BUTTONS).toEqual(['Play course', 'Simulate', 'Profile'])
    expect(HOME_TAGLINE).toBe('The caddie in your pocket')
  })

  it('says on the setup step that Play asks for location, and Simulate does not', () => {
    expect(MODES_ON_HOME[0].body).toMatch(/location/)
    expect(MODES_ON_HOME[1].body).not.toMatch(/location|GPS/)
  })

  it('keeps to the copy rules: no exclamation marks, no dashes as punctuation', () => {
    for (const text of [HOME_TAGLINE, ...MODES_ON_HOME.flatMap((m) => [m.title, m.body, m.where])]) {
      const dashes = new RegExp(`!|${String.fromCharCode(0x2014)}|${String.fromCharCode(0x2013)}| - `)
      expect(text).not.toMatch(dashes)
      expect(text.length).toBeGreaterThan(0)
    }
  })
})

describe('setup step (part 21)', () => {
  it('offers all eighteen holes, in playing order (part 33)', () => {
    expect(SETUP_HOLES).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
  })

  it('names tees as a golfer would', () => {
    expect(teeLabel('black')).toBe('Black')
    expect(teeLabel('white')).toBe('White')
  })

  it('blocks Start until the chosen hole has loaded, and says why', () => {
    const b = testBundle({}, { hole: 11 })
    expect(startBlocked(b, 11, null)).toBeNull()
    expect(startBlocked(testBundle({}, { hole: '11' as unknown as number }), 11, null)).toBeNull() // as the solver writes it
    expect(startBlocked(null, 11, null)).toBe('Loading hole 11')
    expect(startBlocked(b, 12, null)).toBe('Loading hole 12') // the old hole is still in the store
    expect(startBlocked(null, 12, 'fetch /data/12/drop/meta.json: 404')).toBe('Hole 12 is not ready yet')
  })
})

describe('home logo (part 24)', () => {
  it('points at a file that ships in public/', () => {
    expect(HOME_LOGO).toBe('/icons/logo.png')
    expect(existsSync(join(DATA_DIR, '..', HOME_LOGO))).toBe(true)
  })
})

describe('setup step (part 25)', () => {
  it('names the one course and gives each tee its yardage', () => {
    expect(COURSE_NAME).toBe('Stanford Golf Course')
    const b = testBundle({}, { hole: 11 })
    expect(teeYards(b.meta, 'black')).toBe(`${Math.round(45 / 0.9144)} yd`)
  })
})
