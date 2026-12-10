// Part 36 slice 3: the STMax reader against docs/fixtures/stmax/.
//
// One folder per case: export.csv (the file a golfer picks) and expected.json (what the reader
// returns). Part 36 slice 4 makes solver/scripts/stmax_to_shots.py pass the same folders.
//
// Cases: 9i_2026-11-23 and sw_2026-11-23 are the real exports from solver/data/raw/stmax/;
// sw_2026-11-23_meters is the SW export with every YD column converted to meters (2 decimals)
// and its units set to M; broken_rows has 9 iron shots 1 to 5 with a blank, a text and a zero
// carry, then two SW shots under the unknown name CHIPPER; unknown_units has FT in its units
// row; not_a_launch_monitor is the canonical shots CSV.
//
// Rounding: expected meters are yards x 0.9144 rounded to 4 decimals (exact for whole yards);
// the reader's meters are rounded to 4 decimals the same way before comparing.

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { emptyBag } from './bag'
import type { CleanShot } from './bag'
import { addShots, matchClub, readStmax, YARD_M } from './stmax'
import type { ClubGroup, SkippedRow, StmaxResult, UnreadableReason, Units } from './stmax'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'fixtures', 'stmax')
const CASES = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()

const NOW = '2026-12-09T12:00:00.000Z'

const round4 = (x: number): number => {
  const v = Math.round(x * 1e4) / 1e4
  return v === 0 ? 0 : v // -0 and 0 compare unequal in toEqual
}

function rounded(result: StmaxResult): StmaxResult {
  if (result.kind === 'unreadable') return result
  const shot = (s: CleanShot): CleanShot => ({
    ...s,
    carry_m: round4(s.carry_m),
    total_m: round4(s.total_m),
    lateral_m: round4(s.lateral_m),
  })
  const groups = result.groups.map((g): ClubGroup => ({ ...g, shots: g.shots.map(shot) }))
  return { ...result, groups }
}

type ExpectedJson =
  | { outcome: 'read'; units: Units; groups: ClubGroup[]; skipped: SkippedRow[] }
  | { outcome: 'unreadable'; reason: UnreadableReason }

/** expected.json in the shape the reader returns (`outcome` there is `kind` here). */
function expectedOf(name: string): StmaxResult {
  const raw = JSON.parse(readFileSync(join(DIR, name, 'expected.json'), 'utf8')) as ExpectedJson
  if (raw.outcome === 'unreadable') return { kind: 'unreadable', reason: raw.reason }
  return { kind: 'read', units: raw.units, groups: raw.groups, skipped: raw.skipped }
}

describe('docs/fixtures/stmax', () => {
  it('has the six cases', () => {
    expect(CASES).toEqual([
      '9i_2026-11-23',
      'broken_rows',
      'not_a_launch_monitor',
      'sw_2026-11-23',
      'sw_2026-11-23_meters',
      'unknown_units',
    ])
  })

  it.each(CASES)('%s reads as its expected.json', (name) => {
    const text = readFileSync(join(DIR, name, 'export.csv'), 'utf8')
    expect(rounded(readStmax(text))).toEqual(expectedOf(name))
  })
})

describe('readStmax', () => {
  const nineIron = readFileSync(join(DIR, '9i_2026-11-23', 'export.csv'), 'utf8')

  it('converts yards with 0.9144 and keeps the sign of OFFLINE', () => {
    const r = readStmax(nineIron)
    if (r.kind !== 'read') throw new Error('expected a read file')
    const first = r.groups[0].shots[0]
    // Shot 1: carry 120 yd, total 121 yd, offline -26 yd.
    expect(YARD_M).toBe(0.9144)
    expect(first.carry_m).toBeCloseTo(120 * 0.9144, 9)
    expect(first.total_m).toBeCloseTo(121 * 0.9144, 9)
    expect(first.lateral_m).toBeCloseTo(-26 * 0.9144, 9)
  })

  it('keeps tops and thin shots', () => {
    const r = readStmax(nineIron)
    if (r.kind !== 'read') throw new Error('expected a read file')
    // Shot 31 carried 54 yd and ran 48 more: a thin shot, and it stays.
    expect(r.groups[0].shots).toHaveLength(50)
    expect(r.skipped).toEqual([])
  })

  it('reads Windows line endings the same way', () => {
    expect(readStmax(nineIron.replace(/\n/g, '\r\n'))).toEqual(readStmax(nineIron))
  })

  it('gives a driver the tee lie', () => {
    const text = nineIron.replace('9 IRON,', 'DRIVER,')
    const r = readStmax(text)
    if (r.kind !== 'read') throw new Error('expected a read file')
    expect(r.groups[0].club).toBe('driver')
    expect(new Set(r.groups[0].shots.map((s) => s.lie))).toEqual(new Set(['tee']))
    expect(new Set(r.groups[0].shots.map((s) => s.club))).toEqual(new Set(['driver']))
  })

  it('cannot read an empty file', () => {
    expect(readStmax('')).toEqual({ kind: 'unreadable', reason: 'no shot row' })
  })
})

describe('matchClub', () => {
  it.each([
    ['DRIVER', 'driver'],
    ['3 WOOD', '3w'],
    ['5 HYBRID', '5h'],
    ['4 IRON', '4i'],
    ['9 IRON', '9i'],
    ['PW', 'pw'],
    ['GW', 'gw'],
    ['SW', 'sw'],
    ['LW', 'lw'],
    ['sw', 'sw'],
    [' 7 iron ', '7i'],
  ])('%s is %s', (name, club) => {
    expect(matchClub(name)).toBe(club)
  })

  it.each(['CHIPPER', 'PUTTER', 'IRON', '9IRON', 'AW', ''])('%s is not matched', (name) => {
    expect(matchClub(name)).toBeNull()
  })
})

describe('addShots', () => {
  const shot = (carry: number): CleanShot => ({
    club: '9i',
    carry_m: carry,
    total_m: carry + 1,
    lateral_m: -2,
    lie: 'mat',
    date: '2026-11-23',
  })

  it('adds new shots and moves updatedAt', () => {
    const { bag, added, skipped } = addShots(emptyBag('2026-12-01T00:00:00.000Z'), [shot(100), shot(110)], NOW)
    expect(bag.shots).toEqual([shot(100), shot(110)])
    expect(added).toBe(2)
    expect(skipped).toEqual([])
    expect(bag.updatedAt).toBe(NOW)
  })

  it('drops a shot already in the bag, with its reason', () => {
    const first = addShots(emptyBag(NOW), [shot(100)], NOW).bag
    const { bag, added, skipped } = addShots(first, [shot(100), shot(110)], NOW)
    expect(bag.shots).toEqual([shot(100), shot(110)])
    expect(added).toBe(1)
    expect(skipped).toEqual([{ shot: shot(100), reason: 'already in your bag' }])
  })

  it('a shot that differs in any one field is not a duplicate', () => {
    const base = addShots(emptyBag(NOW), [shot(100)], NOW).bag
    const variants: CleanShot[] = [
      { ...shot(100), club: '8i' },
      { ...shot(100), date: '2026-11-24' },
      { ...shot(100), total_m: 105 },
      { ...shot(100), lateral_m: 3 },
    ]
    expect(addShots(base, variants, NOW).added).toBe(4)
  })

  it('keeps identical shots within one import, and drops them all on a second import', () => {
    // The real SW export has two identical shots (13 and 18); both are real swings.
    const sw = readStmax(readFileSync(join(DIR, 'sw_2026-11-23', 'export.csv'), 'utf8'))
    if (sw.kind !== 'read') throw new Error('expected a read file')
    const shots = sw.groups[0].shots
    const once = addShots(emptyBag(NOW), shots, NOW)
    expect(once.added).toBe(40)
    const twice = addShots(once.bag, shots, NOW)
    expect(twice.added).toBe(0)
    expect(twice.skipped).toHaveLength(40)
    expect(twice.bag.shots).toHaveLength(40)
  })

  it('adds one more copy of a shot the bag has once when the import has it twice', () => {
    const base = addShots(emptyBag(NOW), [shot(100)], NOW).bag
    const { bag, added } = addShots(base, [shot(100), shot(100)], NOW)
    expect(added).toBe(1)
    expect(bag.shots).toEqual([shot(100), shot(100)])
  })
})
