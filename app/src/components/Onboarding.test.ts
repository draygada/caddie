import { describe, expect, it } from 'vitest'

import { emptyBag, setCarry, toggleClub } from '../lib/bag'
import type { Bag, BagEntry, CleanShot } from '../lib/bag'
import {
  applyCarryText,
  carriesMessage,
  carrySourceLabel,
  clubsMessage,
  nextStep,
  ONBOARDING_STEPS,
  prevStep,
  slideDirection,
  stepProgress,
  tickedRows,
  yardsText,
} from './Onboarding'

const NOW = '2026-12-10T00:00:00.000Z'
const tick = (bag: Bag, ...clubs: string[]): Bag => clubs.reduce((b, c) => toggleClub(b, c, NOW), bag)
const YD = 0.9144
const entryOf = (bag: Bag, club: string): BagEntry => {
  const e = bag.clubs.find((c) => c.club === club)
  if (!e) throw new Error(`no ${club} in the bag`)
  return e
}
const shot = (club: string, carry_m: number): CleanShot => ({ club, carry_m, total_m: carry_m + 5, lateral_m: 0, lie: 'mat', date: '2026-11-23' })

describe('onboarding steps (part 36)', () => {
  it('runs welcome, clubs, carries, import, review, done', () => {
    expect([...ONBOARDING_STEPS]).toEqual(['welcome', 'clubs', 'carries', 'import', 'review', 'done'])
  })

  it('goes forward in order, and shows review only after an import', () => {
    expect(nextStep('welcome', false)).toBe('clubs')
    expect(nextStep('clubs', false)).toBe('carries')
    expect(nextStep('carries', false)).toBe('import')
    expect(nextStep('import', false)).toBe('done')
    expect(nextStep('import', true)).toBe('review')
    expect(nextStep('review', true)).toBe('done')
    expect(nextStep('done', false)).toBeNull()
  })

  it('goes back one step, and never back from welcome', () => {
    expect(prevStep('welcome')).toBeNull()
    expect(prevStep('clubs')).toBe('welcome')
    expect(prevStep('carries')).toBe('clubs')
    expect(prevStep('import')).toBe('carries')
    expect(prevStep('review')).toBe('import')
    expect(prevStep('done')).toBe('import')
  })

  it('fills the progress bar from empty to full', () => {
    const p = ONBOARDING_STEPS.map(stepProgress)
    expect(p[0]).toBe(0)
    expect(p[p.length - 1]).toBe(1)
    expect([...p].sort((a, b) => a - b)).toEqual(p)
  })

  it('slides left going forward, right going back, and not at all when nothing moves', () => {
    expect(slideDirection('clubs', 'carries')).toBe('left')
    expect(slideDirection('carries', 'clubs')).toBe('right')
    expect(slideDirection('clubs', 'clubs')).toBe('none')
  })
})

describe('clubs step', () => {
  it('lists ticked clubs without the SW partials', () => {
    const bag = tick(emptyBag(NOW), 'driver', 'sw', '7i')
    expect(bag.clubs.map((e) => e.club)).toEqual(['driver', '7i', 'sw', 'sw70', 'sw50', 'sw30'])
    expect(tickedRows(bag).map((e) => e.club)).toEqual(['driver', '7i', 'sw'])
  })

  it('blocks Next with no club ticked, in plain words', () => {
    expect(clubsMessage(emptyBag(NOW))).toBe('Tick at least one club.')
    expect(clubsMessage(tick(emptyBag(NOW), '7i'))).toBeNull()
  })
})

describe('carries step', () => {
  it('stores yards typed as meters', () => {
    const bag = applyCarryText(tick(emptyBag(NOW), 'driver', '7i'), '7i', '150', NOW)
    expect(bag.clubs.find((e) => e.club === '7i')).toEqual({ club: '7i', carry_m: 150 * YD, source: 'typed' })
  })

  it('shows meters as whole yards', () => {
    expect(yardsText(150 * YD)).toBe('150')
    expect(yardsText(null)).toBe('')
  })

  it('prefills every other club from the driver', () => {
    const bag = applyCarryText(tick(emptyBag(NOW), 'driver', '7i', 'sw'), 'driver', '230', NOW)
    const seven = entryOf(bag, '7i')
    expect(seven.source).toBe('prefilled')
    expect(seven.carry_m).toBeCloseTo(0.65 * 230 * YD, 6)
    expect(carrySourceLabel(seven, bag)).toBe('from driver')
    expect(carrySourceLabel(bag.clubs[0], bag)).toBe('typed')
  })

  it('labels a club with shots "from N shots"', () => {
    let bag = applyCarryText(tick(emptyBag(NOW), 'driver', '7i'), '7i', '150', NOW)
    bag = { ...bag, shots: [shot('7i', 140), shot('7i', 141), shot('driver', 200)] }
    const e = entryOf(bag, '7i')
    expect(carrySourceLabel(e, bag)).toBe('from 2 shots')
    expect(carrySourceLabel({ ...e }, { ...bag, shots: [shot('7i', 140)] })).toBe('from 1 shot')
  })

  it('asks for 4i, gw and lw instead of prefilling them', () => {
    const bag = applyCarryText(tick(emptyBag(NOW), 'driver', '4i', 'gw', 'lw'), 'driver', '230', NOW)
    for (const club of ['4i', 'gw', 'lw']) expect(bag.clubs.find((e) => e.club === club)?.carry_m).toBeNull()
    expect(carriesMessage(bag, {})).toBe('Add a carry for 4 iron.')
  })

  it('blocks Next until every ticked club has a carry above zero', () => {
    const base = tick(emptyBag(NOW), 'driver', '4i')
    expect(carriesMessage(emptyBag(NOW), {})).toBe('Tick at least one club.')
    expect(carriesMessage(base, {})).toBe('Add a carry for driver.')
    const withDriver = applyCarryText(base, 'driver', '230', NOW)
    expect(carriesMessage(withDriver, {})).toBe('Add a carry for 4 iron.')
    const full = applyCarryText(withDriver, '4i', '180', NOW)
    expect(carriesMessage(full, {})).toBeNull()
    expect(carriesMessage(full, { '4i': '' })).toBe('Add a carry for 4 iron.')
    expect(carriesMessage(full, { '4i': '0' })).toBe('Add a carry for 4 iron.')
    expect(carriesMessage(full, { '4i': 'abc' })).toBe('Add a carry for 4 iron.')
  })

  it('ignores text that is not a carry above zero and leaves the bag as it was', () => {
    const bag = applyCarryText(tick(emptyBag(NOW), 'driver'), 'driver', '230', NOW)
    for (const text of ['', '0', '-5', 'abc']) expect(applyCarryText(bag, 'driver', text, NOW)).toBe(bag)
  })

  it('allows a bag with no driver, every carry typed', () => {
    let bag = tick(emptyBag(NOW), '7i', 'pw')
    expect(carriesMessage(bag, {})).toBe('Add a carry for 7 iron.')
    bag = applyCarryText(applyCarryText(bag, '7i', '150', NOW), 'pw', '110', NOW)
    expect(carriesMessage(bag, {})).toBeNull()
    expect(setCarry(bag, '7i', 150 * YD, NOW).clubs[0].carry_m).toBeCloseTo(150 * YD, 6)
  })

  it('keeps to the copy rules: no dashes as punctuation', () => {
    const dashes = new RegExp(`${String.fromCharCode(0x2014)}|${String.fromCharCode(0x2013)}| - `)
    for (const text of [clubsMessage(emptyBag(NOW)), carriesMessage(tick(emptyBag(NOW), '4i'), {})]) expect(text).not.toMatch(dashes)
  })
})
