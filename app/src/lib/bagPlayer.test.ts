import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import type { Bag, BagEntry, CleanShot } from './bag'
import { bagPlayer, estimatedClubs, nearestBagClub } from './bagPlayer'
import type { Player } from './types'

const PLAYER = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'data', 'player.json')
const sample = JSON.parse(readFileSync(PLAYER, 'utf8')) as Player

const NOW = '2026-12-09T00:00:00.000Z'

function bagOf(clubs: BagEntry[], shots: CleanShot[] = []): Bag {
  return { clubs, shots, updatedAt: NOW }
}

const typed = (club: string, carry_m: number | null): BagEntry => ({ club, carry_m, source: 'typed' })

/** `n` shots of one club, carries spread evenly around `mean` (so their mean is exactly `mean`). */
function shotsAround(club: string, mean: number, n: number): CleanShot[] {
  return Array.from({ length: n }, (_, i) => {
    const carry = mean + (i % 2 === 0 ? 3 : -3)
    return { club, carry_m: carry, total_m: carry + 5, lateral_m: 0, lie: 'mat', date: '2026-11-23' }
  })
}

describe('bagPlayer', () => {
  it('gives a typed carry with no shots that carry and the sample spreads', () => {
    const p = bagPlayer(sample, bagOf([typed('7i', 140)]))
    const c = p.clubs['7i']
    const s = sample.clubs['7i']
    expect(c.mu_c).toBeCloseTo(140, 9)
    expect(c.sigma_d).toBeCloseTo(s.sigma_d, 9)
    expect(c.sigma_theta_deg).toBeCloseTo(s.sigma_theta_deg, 9)
    expect(c.sigma_r).toBeCloseTo(s.sigma_r, 9)
    expect(c.p).toBe(s.p)
    expect(c.mu_r).toBeCloseTo((s.mu_r * 140) / s.mu_c, 9)
    expect(c.mu_theta_deg ?? 0).toBe(s.mu_theta_deg ?? 0)
    expect(p.club_order).toEqual(['7i'])
    expect(p.lie).toEqual(sample.lie)
    expect(p.putting).toEqual(sample.putting)
    expect(p.handicap).toBe(sample.handicap)
  })

  it('moves the carry close to the shots mean with 50 shots and only part way with 8', () => {
    const prior = 140
    const mean = 120
    const fifty = bagPlayer(sample, bagOf([typed('7i', prior)], shotsAround('7i', mean, 50))).clubs['7i']
    const eight = bagPlayer(sample, bagOf([typed('7i', prior)], shotsAround('7i', mean, 8))).clubs['7i']
    expect(Math.abs(fifty.mu_c - mean)).toBeLessThan(2.5)
    expect(eight.mu_c).toBeGreaterThan(mean + 5)
    expect(eight.mu_c).toBeLessThan(prior - 5)
    // p is never learned on the phone.
    expect(fifty.p).toBe(sample.clubs['7i'].p)
  })

  it('lends a club the sample lacks the spreads of the sample club with the nearest carry', () => {
    // 4i at 140 m: the nearest sample carry is 6i (about 136 m).
    // gw at 85 m: pw (about 93 m) is farther than sw (about 80 m).
    // lw at 60 m: sw70 (about 62 m).
    const p = bagPlayer(sample, bagOf([typed('4i', 140), typed('gw', 85), typed('lw', 60)]))
    for (const [club, from] of [['4i', '6i'], ['gw', 'sw'], ['lw', 'sw70']] as const) {
      expect(p.clubs[club].sigma_d).toBeCloseTo(sample.clubs[from].sigma_d, 9)
      expect(p.clubs[club].sigma_theta_deg).toBeCloseTo(sample.clubs[from].sigma_theta_deg, 9)
      expect(p.clubs[club].p).toBe(sample.clubs[from].p)
    }
    expect(p.clubs['4i'].mu_c).toBeCloseTo(140, 9)
  })

  it('leaves out a club with no carry yet', () => {
    const p = bagPlayer(sample, bagOf([typed('driver', 200), typed('4i', null)]))
    expect(p.club_order).toEqual(['driver'])
    expect(p.clubs['4i']).toBeUndefined()
  })

  it('does not modify the sample', () => {
    const before = JSON.stringify(sample)
    bagPlayer(sample, bagOf([typed('7i', 140)], shotsAround('7i', 120, 8)))
    expect(JSON.stringify(sample)).toBe(before)
  })
})

describe('estimatedClubs', () => {
  it('marks every club without shots as estimated', () => {
    const bag = bagOf([typed('driver', 200), typed('7i', 140), typed('gw', 85)], shotsAround('7i', 130, 8))
    expect([...estimatedClubs(bag)].sort()).toEqual(['driver', 'gw'])
  })
})

describe('nearestBagClub', () => {
  const player = bagPlayer(sample, bagOf([typed('driver', 200), typed('4i', 150), typed('9i', 105), typed('gw', 85)]))

  it('maps a sample club the golfer lacks to the golfer club with the nearest carry', () => {
    expect(nearestBagClub(player, '6i', sample)).toBe('4i') // 136 m: 4i (150) beats 9i (105)
    expect(nearestBagClub(player, 'sw', sample)).toBe('gw') // 80 m
    expect(nearestBagClub(player, 'sw30', sample)).toBe('gw') // 26 m: the shortest club
    expect(nearestBagClub(player, '3w', sample)).toBe('driver')
  })

  it('keeps a club the golfer carries', () => {
    expect(nearestBagClub(player, '9i', sample)).toBe('9i')
  })

  it('gives null when the golfer has no clubs', () => {
    expect(nearestBagClub(bagPlayer(sample, bagOf([])), '7i', sample)).toBeNull()
  })
})
