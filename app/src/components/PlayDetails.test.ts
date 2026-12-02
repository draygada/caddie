import { describe, expect, it } from 'vitest'

import { END_ROUND, pinCostText, scoreBins, shareSegments, ZONE_LEGEND } from './PlayDetails'

describe('sheet details (part 25)', () => {
  it('shifts the simulated strokes by the strokes already taken', () => {
    const fromHere = new Map([
      [2, 300],
      [3, 500],
      [4, 200],
    ])
    const bins = scoreBins(fromHere, 2, 4)
    expect(bins.find((b) => b.label === '4')).toMatchObject({ count: 300, isPar: true })
    expect(bins.find((b) => b.label === '5')?.count).toBe(500)
    expect(bins.find((b) => b.label === '6')?.count).toBe(200)
  })

  it('says what the same club at the pin would cost, or that it costs nothing', () => {
    expect(pinCostText(3.8, 4.1, '7 iron')).toBe('7 iron straight at the pin costs 0.3 more strokes.')
    expect(pinCostText(3.8, 3.82, '7 iron')).toBe('7 iron straight at the pin is just as good from here.')
    expect(pinCostText(3.8, undefined, '7 iron')).toBeNull()
  })

  it('orders where the shots finish largest first and drops what rounds to nothing', () => {
    const segments = shareSegments({ fairway: 0.62, rough: 0.25, bunker: 0.001, green: 0.05, penalty: 0.079 })
    expect(segments.map((s) => s.label)).toEqual(['Fairway', 'Rough', 'Penalty', 'Green'])
    expect(segments.map((s) => s.percent)).toEqual([62, 25, 8, 5])
  })

  it('asks before ending the round and says nothing is lost', () => {
    expect(END_ROUND.title).toBe('End this round?')
    expect(END_ROUND.body).toMatch(/stay saved/)
    expect([END_ROUND.stay, END_ROUND.leave]).toEqual(['Keep playing', 'End round'])
  })
})

describe('landing zone legend (part 26)', () => {
  it('says what the two lines hold', () => {
    expect(ZONE_LEGEND).toEqual({ title: 'Landing zone', inner: 'Solid line: half of these shots finish inside', outer: 'Dashed line: nine in ten' })
  })
})
