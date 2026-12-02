import { describe, expect, it } from 'vitest'

import { carryWarnings, estimateCarries, makePlayer, type Profile, SPREAD_FACTOR } from './profile'
import type { ClubParams, Player } from './types'

function club(mu_c: number, mu_r: number, extra: Partial<ClubParams> = {}): ClubParams {
  return { mu_c, sigma_theta_deg: 8, sigma_d: 0.1, p: 0.05, mu_r, sigma_r: 6, sampled: true, stats: null, ...extra }
}

const base: Player = {
  handicap: 15,
  clubs: {
    driver: club(200, 16, { mu_theta_deg: 2 }),
    '5h': club(160, 12),
    '7i': club(130, 10),
    sw: club(80, 2),
    sw50: club(40, 1),
  },
  club_order: ['driver', '5h', '7i', 'sw', 'sw50'],
  lie: {
    tee: { carry: 1, sigma: 1, roll: 1 },
    fairway: { carry: 1, sigma: 1, roll: 1 },
    rough: { carry: 0.9, sigma: 1.3, roll: 0.5 },
    bunker: { carry: 0.8, sigma: 1.6, roll: 0 },
  },
  putting: { distance_m: [1], expected_putts: [1.5] },
}

describe('estimateCarries', () => {
  it('with nothing typed it is the shipped bag', () => {
    expect(estimateCarries(base, {})).toEqual({ driver: 200, '5h': 160, '7i': 130, sw: 80, sw50: 40 })
  })

  it('a typed club is itself, and a club between two typed clubs keeps its place between them', () => {
    const c = estimateCarries(base, { driver: 240, '7i': 150 })
    expect(c.driver).toBe(240)
    expect(c['7i']).toBe(150)
    // 5h sits 30/70 of the way from 7i to driver in the shipped bag.
    expect(c['5h']).toBeCloseTo(150 + (30 / 70) * 90, 9)
  })

  it('beyond the typed clubs the carry is scaled by the nearest typed club', () => {
    const c = estimateCarries(base, { '7i': 143, sw: 72 })
    expect(c.driver).toBeCloseTo(200 * 1.1, 9)
    expect(c.sw50).toBeCloseTo(40 * 0.9, 9)
  })

  it('one typed club scales the whole bag', () => {
    const c = estimateCarries(base, { '7i': 117 })
    expect(c.driver).toBeCloseTo(180, 9)
    expect(c.sw).toBeCloseTo(72, 9)
  })

  it('ignores a typed club that is not in the bag', () => {
    expect(estimateCarries(base, { '2i': 190 })).toEqual(estimateCarries(base, {}))
  })
})

describe('makePlayer', () => {
  const profile: Profile = { handicap: 22, spread: 'wide', carries_m: { driver: 180, '7i': 117, sw: 72 } }
  const p = makePlayer(base, profile)

  it('uses the estimated carries and scales the roll with them', () => {
    expect(p.clubs.driver.mu_c).toBe(180)
    expect(p.clubs.driver.mu_r).toBeCloseTo(16 * 0.9, 9)
    expect(p.clubs['5h'].mu_c).toBeCloseTo(144, 9)
    expect(p.clubs['5h'].mu_r).toBeCloseTo(12 * 0.9, 9)
    expect(p.clubs.driver.sigma_r).toBe(6)
  })

  it('widens or tightens both spreads and leaves the mishit rate', () => {
    expect(p.clubs['7i'].sigma_d).toBeCloseTo(0.1 * SPREAD_FACTOR.wide, 9)
    expect(p.clubs['7i'].sigma_theta_deg).toBeCloseTo(8 * SPREAD_FACTOR.wide, 9)
    expect(p.clubs['7i'].p).toBe(0.05)
    const tight = makePlayer(base, { ...profile, spread: 'tight' })
    expect(tight.clubs['7i'].sigma_d).toBeCloseTo(0.1 / 1.2, 9)
    expect(makePlayer(base, { ...profile, spread: 'average' }).clubs['7i'].sigma_d).toBe(0.1)
  })

  it('drops the shipped shot shape and starts every club unlearned', () => {
    expect(p.clubs.driver.mu_theta_deg).toBeUndefined()
    for (const c of Object.values(p.clubs)) {
      expect(c.stats).toBeNull()
      expect(c.sampled).toBe(false)
    }
  })

  it('keeps the bag order, the lies and the putting table, and takes the handicap', () => {
    expect(p.club_order).toEqual(base.club_order)
    expect(p.lie).toEqual(base.lie)
    expect(p.putting).toEqual(base.putting)
    expect(p.handicap).toBe(22)
    expect(makePlayer(base, { ...profile, handicap: null }).handicap).toBe(15)
  })

  it('does not change the shipped player', () => {
    expect(base.clubs.driver.mu_c).toBe(200)
    expect(base.clubs.driver.mu_theta_deg).toBe(2)
  })
})

describe('carryWarnings', () => {
  it('is empty when longer clubs carry farther', () => {
    expect(carryWarnings(base, { driver: 220, '7i': 140, sw: 75 })).toEqual([])
  })

  it('names a club typed no longer than a shorter club', () => {
    expect(carryWarnings(base, { driver: 220, '7i': 140, sw: 150 })).toEqual(['sw'])
    expect(carryWarnings(base, { driver: 120, '7i': 140 })).toEqual(['7i'])
  })
})
