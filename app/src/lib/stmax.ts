// STMax launch monitor export -> clean shots for the golfer's bag (part 36).
//
// Pure: file text in, a result out. The file is read in the browser and never uploaded. The
// rules are shared with solver/scripts/stmax_to_shots.py and checked by both against
// docs/fixtures/stmax/ (part 36 slices 3 and 4).
//
// Layout, as found in part 27: title rows (one carries "PRACTICE: m/d/yyyy"), a row starting
// SHOT with the column names, a row starting # with the units, a row with only a club name,
// shot rows, then a row starting AVG that is not a shot.

import type { Bag, CleanShot } from './bag'

export const YARD_M = 0.9144

/** Distance units a file may use for OFFLINE, CARRY and TOTAL. */
export type Units = 'YD' | 'M'

const UNIT_M: Readonly<Record<Units, number>> = { YD: YARD_M, M: 1 }

export type SkipReason = 'no carry' | 'carry not above zero' | 'no total' | 'no offline'

/** A shot row left out, with its 1-based line in the file, its club name and shot number. */
export interface SkippedRow { line: number; name: string; shot: string; reason: SkipReason }

/**
 * The shots under one club name as printed in the file. `club` is the matched club id, or null
 * when the name matches no pattern; then each shot keeps the raw name as its `club` until the
 * golfer matches it on the review screen.
 */
export interface ClubGroup { name: string; club: string | null; shots: CleanShot[] }

export type UnreadableReason = 'no shot row' | 'missing column' | 'unknown units' | 'no date' | 'no club name'

/** What reading a file gives: either its shots and skipped rows, or why it cannot be read. */
export type StmaxResult =
  | { kind: 'read'; units: Units; groups: ClubGroup[]; skipped: SkippedRow[] }
  | { kind: 'unreadable'; reason: UnreadableReason }

const CLUB_PATTERNS: readonly [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^DRIVER$/, () => 'driver'],
  [/^(\d+) WOOD$/, (m) => `${m[1]}w`],
  [/^(\d+) HYBRID$/, (m) => `${m[1]}h`],
  [/^(\d+) IRON$/, (m) => `${m[1]}i`],
  [/^(PW|GW|SW|LW)$/, (m) => m[1].toLowerCase()],
]

/** The club id for a club name as the monitor prints it, or null when no pattern matches. */
export function matchClub(name: string): string | null {
  const upper = name.trim().toUpperCase()
  for (const [pattern, id] of CLUB_PATTERNS) {
    const m = upper.match(pattern)
    if (m) return id(m)
  }
  return null
}

const DATE = /^PRACTICE:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/
const NEEDED = ['OFFLINE', 'CARRY', 'TOTAL'] as const

/** A cell as a number, or null when it is blank or not a number. */
function numberOf(cell: string | undefined): number | null {
  if (cell === undefined || cell === '') return null
  const x = Number(cell)
  return Number.isFinite(x) ? x : null
}

const unreadable = (reason: UnreadableReason): StmaxResult => ({ kind: 'unreadable', reason })

/** Read one STMax export. Tops and thin shots stay; only rows without a usable carry are skipped. */
export function readStmax(text: string): StmaxResult {
  let columns: Record<(typeof NEEDED)[number], number> | null = null
  let scale: number | null = null
  let units: Units | null = null
  let date: string | null = null
  let group: ClubGroup | null = null
  const groups: ClubGroup[] = []
  const skipped: SkippedRow[] = []

  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim())
    const head = cells[0]
    if (cells.every((c) => c === '')) continue

    const found = head.match(DATE)
    if (found) {
      const [, month, day, year] = found
      date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
      continue
    }
    if (head === 'SHOT') {
      const offline = cells.indexOf('OFFLINE')
      const carry = cells.indexOf('CARRY')
      const total = cells.indexOf('TOTAL')
      if (offline < 0 || carry < 0 || total < 0) return unreadable('missing column')
      columns = { OFFLINE: offline, CARRY: carry, TOTAL: total }
      continue
    }
    if (columns === null) continue // title rows above the column names
    if (head === '#') {
      const cols = columns
      const seen = new Set(NEEDED.map((c) => cells[cols[c]]))
      const unit = seen.size === 1 ? [...seen][0] : null
      if (unit !== 'YD' && unit !== 'M') return unreadable('unknown units')
      units = unit
      scale = UNIT_M[unit]
      continue
    }
    if (head === 'AVG') continue
    if (cells.slice(1).every((c) => c === '')) {
      // A row with only its first cell names the club of the shots below it.
      const name = head
      group = groups.find((g) => g.name === name) ?? null
      if (group === null) {
        group = { name, club: matchClub(name), shots: [] }
        groups.push(group)
      }
      continue
    }
    if (units === null || scale === null) return unreadable('unknown units')
    if (date === null) return unreadable('no date')
    if (group === null) return unreadable('no club name')

    const row = { line: i + 1, name: group.name, shot: head }
    const carry = numberOf(cells[columns.CARRY])
    const total = numberOf(cells[columns.TOTAL])
    const offline = numberOf(cells[columns.OFFLINE])
    if (carry === null) skipped.push({ ...row, reason: 'no carry' })
    else if (carry <= 0) skipped.push({ ...row, reason: 'carry not above zero' })
    else if (total === null) skipped.push({ ...row, reason: 'no total' })
    else if (offline === null) skipped.push({ ...row, reason: 'no offline' })
    else {
      const club = group.club ?? group.name
      group.shots.push({
        club,
        carry_m: carry * scale,
        total_m: total * scale,
        lateral_m: offline * scale,
        lie: club === 'driver' ? 'tee' : 'mat', // driver off a tee, everything else off the mat
        date,
      })
    }
  }

  if (columns === null) return unreadable('no shot row')
  if (units === null) return unreadable('unknown units')
  return { kind: 'read', units, groups, skipped }
}

/** A shot kept out of the bag when it joins, because the bag already has it. */
export interface DuplicateShot { shot: CleanShot; reason: 'already in your bag' }

const shotKey = (s: CleanShot): string => [s.club, s.date, s.carry_m, s.total_m, s.lateral_m].join('|')

/**
 * Fold imported shots into the bag. A shot is a duplicate when the bag already has one with the
 * same club, date, carry, total and lateral. Each shot in the bag cancels at most one incoming
 * shot, so identical swings within one session (the SW export has two) both stay, and importing
 * the same file twice adds nothing the second time.
 */
export function addShots(
  bag: Bag,
  shots: readonly CleanShot[],
  now: string = new Date().toISOString(),
): { bag: Bag; added: number; skipped: DuplicateShot[] } {
  const unmatched = new Map<string, number>()
  for (const s of bag.shots) unmatched.set(shotKey(s), (unmatched.get(shotKey(s)) ?? 0) + 1)
  const kept: CleanShot[] = []
  const skipped: DuplicateShot[] = []
  for (const s of shots) {
    const left = unmatched.get(shotKey(s)) ?? 0
    if (left > 0) {
      unmatched.set(shotKey(s), left - 1)
      skipped.push({ shot: s, reason: 'already in your bag' })
    } else {
      kept.push(s)
    }
  }
  return { bag: { ...bag, shots: [...bag.shots, ...kept], updatedAt: now }, added: kept.length, skipped }
}
