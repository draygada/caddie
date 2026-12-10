// The golfer's bag, kept on the phone (part 36). Carries are in meters; yards only on screen.
//
// Prefill ratios mirror solver/caddie/dispersion.py. bag.test.ts checks them against
// docs/fixtures/carry_ratios.json, which a solver test writes from that module.

/** How a carry got its value: typed by the golfer, or prefilled from the driver carry. */
export type CarrySource = 'typed' | 'prefilled'

/**
 * One ticked club. `carry_m` is null until a carry is known: 4i, gw and lw until the golfer
 * types one, and every prefilled club until the driver carry is typed.
 */
export interface BagEntry { club: string; carry_m: number | null; source: CarrySource }

/** One shot kept from a launch monitor import, in the canonical CSV columns, meters. */
export interface CleanShot {
  club: string
  carry_m: number
  total_m: number
  lateral_m: number
  lie: 'tee' | 'mat'
  date: string
}

export interface Bag { clubs: BagEntry[]; shots: CleanShot[]; updatedAt: string }

/** Clubs offered in the picker, in bag order. */
export const OFFERED_CLUBS = ['driver', '3w', '5h', '4i', '6i', '7i', '8i', '9i', 'pw', 'gw', 'sw', 'lw'] as const

/** Partial SW swings, added and removed with SW and never shown in the picker. */
export const SW_PARTIALS = ['sw70', 'sw50', 'sw30'] as const

/** Every club a bag can hold, in bag order: the offered clubs with the SW partials after sw. */
export const BAG_ORDER: readonly string[] = [
  ...OFFERED_CLUBS.slice(0, OFFERED_CLUBS.indexOf('sw') + 1),
  ...SW_PARTIALS,
  ...OFFERED_CLUBS.slice(OFFERED_CLUBS.indexOf('sw') + 1),
]

/** dispersion.py PRIOR_CARRY_FRACTION_OF_DRIVER (placeholders there, used as is). */
export const PRIOR_CARRY_FRACTION_OF_DRIVER: Readonly<Record<string, number>> = {
  driver: 1.0,
  '5h': 0.8,
  '7i': 0.65,
  '9i': 0.55,
  sw: 0.4,
}

/** dispersion.py NOMINAL_CARRY without its None entries: carry as a fraction of NOMINAL_REF's. */
export const NOMINAL_CARRY: Readonly<Record<string, number>> = {
  '3w': 0.92,
  '6i': 1.08,
  '8i': 0.92,
  pw: 0.9,
  sw70: 0.78,
  sw50: 0.56,
  sw30: 0.33,
}

/** dispersion.py NOMINAL_REF: the club each NOMINAL_CARRY ratio is taken of. */
export const NOMINAL_REF: Readonly<Record<string, string>> = {
  '3w': 'driver',
  '6i': '7i',
  '8i': '7i',
  pw: '9i',
  sw70: 'sw',
  sw50: 'sw',
  sw30: 'sw',
}

const isPartial = (club: string): boolean => (SW_PARTIALS as readonly string[]).includes(club)

/** Carry of a club as a fraction of the driver carry, or null when it has no sourced ratio. */
function fractionOfDriver(club: string): number | null {
  const direct = PRIOR_CARRY_FRACTION_OF_DRIVER[club]
  if (direct !== undefined) return direct
  const ratio = NOMINAL_CARRY[club]
  const ref = NOMINAL_REF[club]
  if (ratio === undefined || ref === undefined) return null
  const refFraction = fractionOfDriver(ref)
  return refFraction === null ? null : ratio * refFraction
}

/**
 * Prefilled carries in meters for every solver club but the driver, from a driver carry.
 * 4i, gw and lw have no sourced ratio and are absent; the golfer types them.
 */
export function prefill(driverM: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const club of BAG_ORDER) {
    if (club === 'driver') continue
    const f = fractionOfDriver(club)
    if (f !== null) out[club] = f * driverM
  }
  return out
}

export function emptyBag(now: string = new Date().toISOString()): Bag {
  return { clubs: [], shots: [], updatedAt: now }
}

function carryOf(clubs: BagEntry[], club: string): number | null {
  return clubs.find((e) => e.club === club)?.carry_m ?? null
}

/** The carry a prefilled club should have now: partials follow sw, the rest follow the driver. */
function prefilledCarry(clubs: BagEntry[], club: string): number | null {
  if (isPartial(club)) {
    const sw = carryOf(clubs, 'sw')
    return sw === null ? null : NOMINAL_CARRY[club] * sw
  }
  const driver = carryOf(clubs, 'driver')
  if (driver === null) return null
  return prefill(driver)[club] ?? null
}

/** Recompute every prefilled entry, the SW partials after sw so they see its new carry. */
function refill(clubs: BagEntry[]): BagEntry[] {
  const out = clubs.map((e) => ({ ...e }))
  const ordered = [...out.filter((e) => !isPartial(e.club)), ...out.filter((e) => isPartial(e.club))]
  for (const e of ordered) {
    if (e.source === 'prefilled') e.carry_m = prefilledCarry(out, e.club)
  }
  return out
}

const byBagOrder = (a: BagEntry, b: BagEntry): number => BAG_ORDER.indexOf(a.club) - BAG_ORDER.indexOf(b.club)

/** Tick or untick an offered club. Ticking SW adds its partials; unticking removes them. */
export function toggleClub(bag: Bag, club: string, now: string = new Date().toISOString()): Bag {
  if (!(OFFERED_CLUBS as readonly string[]).includes(club)) throw new Error(`club ${club} is not offered`)
  const has = bag.clubs.some((e) => e.club === club)
  const family = club === 'sw' ? ['sw', ...SW_PARTIALS] : [club]
  let clubs: BagEntry[]
  if (has) {
    clubs = bag.clubs.filter((e) => !family.includes(e.club))
  } else {
    const added = family.map((c): BagEntry => ({ club: c, carry_m: null, source: 'prefilled' }))
    clubs = refill([...bag.clubs, ...added].sort(byBagOrder))
  }
  return { ...bag, clubs, updatedAt: now }
}

/** Type the driver carry and re-prefill every club still prefilled. No driver in the bag: unchanged. */
export function setDriver(bag: Bag, driverM: number, now: string = new Date().toISOString()): Bag {
  if (!bag.clubs.some((e) => e.club === 'driver')) return bag
  return setCarry(bag, 'driver', driverM, now)
}

/** Type a carry for a club in the bag; it becomes `typed`, and clubs prefilled from it follow. */
export function setCarry(bag: Bag, club: string, carryM: number, now: string = new Date().toISOString()): Bag {
  if (!Number.isFinite(carryM) || carryM <= 0) throw new Error(`carry must be above zero, got ${carryM}`)
  if (!bag.clubs.some((e) => e.club === club)) throw new Error(`club ${club} is not in the bag`)
  const typed = bag.clubs.map((e): BagEntry => (e.club === club ? { club, carry_m: carryM, source: 'typed' } : e))
  return { ...bag, clubs: refill(typed), updatedAt: now }
}
