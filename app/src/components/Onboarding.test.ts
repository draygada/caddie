import { describe, expect, it } from 'vitest'

import { toyPlayerDoc } from '../lib/toyFiles'
import { bagRows, carriesFromText, carryError, doneLine, handicapError, STEPS } from './Onboarding'

const YD = 0.9144

describe('onboarding fields (part 34)', () => {
  it('a handicap may be left empty, and must be 0 to 54 when given', () => {
    expect(handicapError('')).toBeNull()
    expect(handicapError('  ')).toBeNull()
    expect(handicapError('0')).toBeNull()
    expect(handicapError('18.4')).toBeNull()
    expect(handicapError('54')).toBeNull()
    expect(handicapError('55')).toBe('Enter a handicap from 0 to 54, or leave it empty')
    expect(handicapError('-2')).not.toBeNull()
    expect(handicapError('abc')).not.toBeNull()
  })

  it('a carry must be a number from 10 to 400 yards', () => {
    expect(carryError('150')).toBeNull()
    expect(carryError('10')).toBeNull()
    expect(carryError('400')).toBeNull()
    expect(carryError('')).toBe('Enter a distance in yards')
    expect(carryError('9')).toBe('Enter 10 to 400 yards')
    expect(carryError('401')).toBe('Enter 10 to 400 yards')
    expect(carryError('long')).toBe('Enter a distance in yards')
  })

  it('typed yards become meters, and empty or bad fields are left out', () => {
    expect(carriesFromText({ driver: '250', '7i': '', sw: 'x', pw: '5' })).toEqual({ driver: 250 * YD })
  })
})

describe('the bag list (part 34)', () => {
  // The toy bag has one club; give it two shorter ones.
  const toy = toyPlayerDoc()
  const one = toy.clubs[toy.club_order[0]]
  const base = {
    ...toy,
    clubs: { ...toy.clubs, mid: { ...one, mu_c: one.mu_c * 0.8 }, short: { ...one, mu_c: one.mu_c * 0.5 } },
    club_order: [...toy.club_order, 'mid', 'short'],
  }
  const [first, second] = base.club_order

  it('lists every club in bag order with its carry in yards and where the number came from', () => {
    const rows = bagRows(base, { [first]: 100 * YD })
    expect(rows.map((r) => r.id)).toEqual(base.club_order)
    expect(rows[0]).toMatchObject({ id: first, yards: 100, source: 'entered', tag: 'You entered' })
    expect(rows[1]).toMatchObject({ id: second, source: 'estimated', tag: 'Estimated' })
    expect(rows[1].name.length).toBeGreaterThan(0)
  })

  it('counts both kinds for the last step, with no dash', () => {
    expect(doneLine(base, { [first]: 100 * YD })).toBe(`1 club entered, ${base.club_order.length - 1} estimated from it.`)
    expect(doneLine(base, {})).toBe(`All ${base.club_order.length} clubs are estimates from a typical player.`)
    expect(doneLine(base, { [first]: 100 * YD, [second]: 90 * YD })).toMatch(/^2 clubs entered, \d+ estimated from them\.$/)
  })
})

describe('the flow', () => {
  it('has five steps in order', () => {
    expect(STEPS).toEqual(['welcome', 'about', 'distances', 'bag', 'done'])
  })
})
