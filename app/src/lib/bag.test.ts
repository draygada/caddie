import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  BAG_ORDER,
  emptyBag,
  NOMINAL_CARRY,
  NOMINAL_REF,
  OFFERED_CLUBS,
  prefill,
  PRIOR_CARRY_FRACTION_OF_DRIVER,
  setCarry,
  setDriver,
  SW_PARTIALS,
  toggleClub,
} from './bag'
import type { Bag, BagEntry } from './bag'

interface CarryRatios {
  club_order: string[]
  prior_carry_fraction_of_driver: Record<string, number>
  nominal_carry: Record<string, number>
  nominal_ref: Record<string, string>
}

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'fixtures', 'carry_ratios.json')
const fx = JSON.parse(readFileSync(FIXTURE, 'utf8')) as CarryRatios

const NOW = '2026-12-09T12:00:00.000Z'
const LATER = '2026-12-09T12:05:00.000Z'

function entry(bag: Bag, club: string): BagEntry {
  const e = bag.clubs.find((c) => c.club === club)
  if (!e) throw new Error(`${club} not in bag`)
  return e
}

function bagWith(clubs: string[]): Bag {
  return clubs.reduce((b, c) => toggleClub(b, c, NOW), emptyBag(NOW))
}

describe('docs/fixtures/carry_ratios.json (written from solver dispersion.py)', () => {
  it('matches the ratios mirrored in bag.ts', () => {
    expect(PRIOR_CARRY_FRACTION_OF_DRIVER).toEqual(fx.prior_carry_fraction_of_driver)
    expect(NOMINAL_CARRY).toEqual(fx.nominal_carry)
    expect(NOMINAL_REF).toEqual(fx.nominal_ref)
  })

  it('every solver club is offered or is an SW partial', () => {
    for (const club of fx.club_order) {
      expect([...OFFERED_CLUBS, ...SW_PARTIALS]).toContain(club)
    }
  })
})

describe('offered clubs', () => {
  it('are the twelve in bag order', () => {
    expect(OFFERED_CLUBS).toEqual(['driver', '3w', '5h', '4i', '6i', '7i', '8i', '9i', 'pw', 'gw', 'sw', 'lw'])
  })

  it('bag order puts the SW partials right after sw', () => {
    expect(BAG_ORDER.slice(BAG_ORDER.indexOf('sw'))).toEqual(['sw', 'sw70', 'sw50', 'sw30', 'lw'])
  })
})

describe('prefill', () => {
  it('scales every solver club from the driver carry with the fixture ratios', () => {
    const p = prefill(200)
    for (const [club, f] of Object.entries(fx.prior_carry_fraction_of_driver)) {
      if (club === 'driver') continue
      expect(p[club]).toBeCloseTo(f * 200, 9)
    }
    for (const [club, r] of Object.entries(fx.nominal_carry)) {
      const ref = fx.nominal_ref[club]
      expect(p[club]).toBeCloseTo(r * fx.prior_carry_fraction_of_driver[ref] * 200, 9)
    }
  })

  it('gives 7i 130 m and 6i 140.4 m for a 200 m driver', () => {
    const p = prefill(200)
    expect(p['7i']).toBeCloseTo(130, 9)
    expect(p['6i']).toBeCloseTo(140.4, 9)
  })

  it('never prefills the driver, 4i, gw or lw', () => {
    const p = prefill(200)
    for (const club of ['driver', '4i', 'gw', 'lw']) expect(p[club]).toBeUndefined()
  })
})

describe('toggleClub', () => {
  it('adds clubs in bag order whatever the tick order', () => {
    const bag = bagWith(['9i', 'driver', '7i'])
    expect(bag.clubs.map((c) => c.club)).toEqual(['driver', '7i', '9i'])
  })

  it('a club ticked before the driver carry is known is prefilled with no carry yet', () => {
    const bag = bagWith(['7i'])
    expect(entry(bag, '7i')).toEqual({ club: '7i', carry_m: null, source: 'prefilled' })
  })

  it('a club ticked after the driver carry takes its prefill', () => {
    const bag = toggleClub(setDriver(bagWith(['driver']), 200, NOW), '7i', NOW)
    expect(entry(bag, '7i').carry_m).toBeCloseTo(130, 9)
    expect(entry(bag, '7i').source).toBe('prefilled')
  })

  it('4i, gw and lw start with no carry even when the driver is known', () => {
    let bag = setDriver(bagWith(['driver']), 200, NOW)
    for (const club of ['4i', 'gw', 'lw']) bag = toggleClub(bag, club, NOW)
    for (const club of ['4i', 'gw', 'lw']) expect(entry(bag, club).carry_m).toBeNull()
  })

  it('ticking SW adds sw70, sw50 and sw30 at the NOMINAL_CARRY ratios of the SW carry', () => {
    const bag = toggleClub(setDriver(bagWith(['driver']), 200, NOW), 'sw', NOW)
    expect(bag.clubs.map((c) => c.club)).toEqual(['driver', 'sw', 'sw70', 'sw50', 'sw30'])
    expect(entry(bag, 'sw').carry_m).toBeCloseTo(80, 9)
    expect(entry(bag, 'sw70').carry_m).toBeCloseTo(0.78 * 80, 9)
    expect(entry(bag, 'sw50').carry_m).toBeCloseTo(0.56 * 80, 9)
    expect(entry(bag, 'sw30').carry_m).toBeCloseTo(0.33 * 80, 9)
  })

  it('unticking removes the club, and unticking SW removes its partials too', () => {
    let bag = bagWith(['driver', '7i', 'sw'])
    bag = toggleClub(toggleClub(bag, '7i', NOW), 'sw', NOW)
    expect(bag.clubs.map((c) => c.club)).toEqual(['driver'])
  })

  it('rejects a club that is not offered, partials included', () => {
    expect(() => toggleClub(emptyBag(NOW), 'sw70', NOW)).toThrow()
    expect(() => toggleClub(emptyBag(NOW), '2i', NOW)).toThrow()
  })

  it('stamps updatedAt and does not change the bag it was given', () => {
    const before = bagWith(['driver'])
    const after = toggleClub(before, '7i', LATER)
    expect(after.updatedAt).toBe(LATER)
    expect(before.clubs.map((c) => c.club)).toEqual(['driver'])
    expect(before.updatedAt).toBe(NOW)
  })
})

describe('setDriver', () => {
  it('types the driver and re-prefills only clubs still prefilled', () => {
    let bag = setDriver(bagWith(['driver', '7i', '9i', 'gw']), 200, NOW)
    bag = setCarry(bag, '9i', 105, NOW)
    bag = setCarry(bag, 'gw', 95, NOW)
    bag = setDriver(bag, 220, LATER)
    expect(entry(bag, 'driver')).toEqual({ club: 'driver', carry_m: 220, source: 'typed' })
    expect(entry(bag, '7i').carry_m).toBeCloseTo(0.65 * 220, 9)
    expect(entry(bag, '7i').source).toBe('prefilled')
    expect(entry(bag, '9i')).toEqual({ club: '9i', carry_m: 105, source: 'typed' })
    expect(entry(bag, 'gw')).toEqual({ club: 'gw', carry_m: 95, source: 'typed' })
    expect(bag.updatedAt).toBe(LATER)
  })

  it('moves prefilled SW partials with a prefilled SW', () => {
    const bag = setDriver(bagWith(['driver', 'sw']), 250, NOW)
    expect(entry(bag, 'sw').carry_m).toBeCloseTo(100, 9)
    expect(entry(bag, 'sw50').carry_m).toBeCloseTo(56, 9)
  })

  it('leaves a bag without a driver unchanged', () => {
    const bag = bagWith(['7i'])
    expect(setDriver(bag, 200, LATER)).toBe(bag)
  })
})

describe('setCarry', () => {
  it('marks the club typed', () => {
    const bag = setCarry(setDriver(bagWith(['driver', '7i']), 200, NOW), '7i', 140, LATER)
    expect(entry(bag, '7i')).toEqual({ club: '7i', carry_m: 140, source: 'typed' })
    expect(bag.updatedAt).toBe(LATER)
  })

  it('a typed SW carry moves its prefilled partials and keeps a typed partial', () => {
    let bag = bagWith(['sw'])
    bag = setCarry(bag, 'sw30', 25, NOW)
    bag = setCarry(bag, 'sw', 90, NOW)
    expect(entry(bag, 'sw70').carry_m).toBeCloseTo(0.78 * 90, 9)
    expect(entry(bag, 'sw30')).toEqual({ club: 'sw30', carry_m: 25, source: 'typed' })
  })

  it('on the driver behaves as setDriver', () => {
    const bag = setCarry(bagWith(['driver', '7i']), 'driver', 200, NOW)
    expect(entry(bag, '7i').carry_m).toBeCloseTo(130, 9)
  })

  it('rejects a club not in the bag and a carry not above zero', () => {
    const bag = bagWith(['7i'])
    expect(() => setCarry(bag, '9i', 100, NOW)).toThrow()
    expect(() => setCarry(bag, '7i', 0, NOW)).toThrow()
    expect(() => setCarry(bag, '7i', Number.NaN, NOW)).toThrow()
  })
})
