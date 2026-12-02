import { describe, expect, it } from 'vitest'

import { toyPlayerDoc } from '../lib/toyFiles'
import { profileRows } from './Profile'

describe('profile (part 25)', () => {
  it('lists each club in bag order with its average carry in yards', () => {
    const player = toyPlayerDoc()
    const rows = profileRows(player)
    expect(rows).toHaveLength(player.club_order.length)
    expect(rows[0].id).toBe(player.club_order[0])
    expect(rows[0].carry).toBe(`${Math.round(player.clubs[player.club_order[0]].mu_c / 0.9144)} yd`)
  })
})

describe('profile tags (part 34)', () => {
  const toy = toyPlayerDoc()
  const player = { ...toy, clubs: { ...toy.clubs, mid: { ...toy.clubs[toy.club_order[0]], mu_c: 50 } }, club_order: [...toy.club_order, 'mid'] }
  const [first, second] = player.club_order

  it('says where each number came from', () => {
    expect(profileRows(player)[0].tag).toBe('Typical player')
    expect(profileRows(player, null)[0].tag).toBe('Typical player')
    const rows = profileRows(player, { handicap: null, spread: 'average', carries_m: { [first]: 100 } })
    expect(rows.find((r) => r.id === first)?.tag).toBe('You entered')
    expect(rows.find((r) => r.id === second)?.tag).toBe('Estimated')
  })
})
