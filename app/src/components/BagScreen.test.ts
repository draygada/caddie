import { describe, expect, it } from 'vitest'

import { toyPlayerDoc } from '../lib/toyFiles'
import { bagClubs, coveredText, MARK_MIN_M, notMovedText, suggestedClub } from './BagScreen'

const player = {
  ...toyPlayerDoc(),
  club_order: ['driver', '7i', 'sw'],
  clubs: {
    driver: { ...toyPlayerDoc().clubs.test7i, mu_c: 200, mu_r: 20 },
    '7i': { ...toyPlayerDoc().clubs.test7i, mu_c: 130, mu_r: 5 },
    sw: { ...toyPlayerDoc().clubs.test7i, mu_c: 70, mu_r: 2 },
  },
}

describe('bag (part 25)', () => {
  it('suggests the club whose average distance is closest to the distance covered', () => {
    expect(suggestedClub(player, 2, { x: 0, y: 0 }, { x: 0, y: 128 })).toBe('7i')
    expect(suggestedClub(player, 2, { x: 0, y: 0 }, { x: 0, y: 60 })).toBe('sw')
  })

  it('offers the driver only for a shot that started on a tee', () => {
    expect(bagClubs(player, 1)).toEqual(['driver', '7i', 'sw'])
    expect(bagClubs(player, 2)).toEqual(['7i', 'sw'])
  })

  it('says how far the ball went and from where', () => {
    expect(coveredText(137.16, true)).toBe('150 yd from the tee to where you are standing.')
    expect(coveredText(91.44, false)).toBe('100 yd from your last spot to where you are standing.')
  })

  it('will not record a shot that went nowhere, and says what to do', () => {
    expect(MARK_MIN_M).toBe(5)
    expect(notMovedText(true)).toBe('You are still on the tee. Walk to your ball, then mark it.')
    expect(notMovedText(false)).toBe('You are still at your last spot. Walk to your ball, then mark it.')
  })
})
