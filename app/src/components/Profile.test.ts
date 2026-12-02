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
