/**
 * Part 34: a player's own profile, made from a few typed answers and the shipped player.
 * Pure, no React. The rules are in docs/parts/34-onboarding.md.
 */
import type { ClubParams, Player } from './types'

export type Spread = 'tight' | 'average' | 'wide'

export interface Profile {
  /** Stored in the player; it does not change the model yet. */
  handicap: number | null
  spread: Spread
  /** The carries the player typed, in meters, by club id. Every other club is estimated. */
  carries_m: Record<string, number>
}

/** The three clubs the flow asks for; any other club can be typed on the bag list. */
export const ANCHOR_CLUBS: readonly string[] = ['driver', '7i', 'sw']

/** Placeholder to be confirmed: the solver's PARTIAL_SPREAD_FACTOR, reused. */
export const SPREAD_FACTOR: Record<Spread, number> = { tight: 1 / 1.2, average: 1, wide: 1.2 }

export const HANDICAP_RANGE: readonly [number, number] = [0, 54]
export const CARRY_RANGE_YD: readonly [number, number] = [10, 400]

export const EMPTY_PROFILE: Profile = { handicap: null, spread: 'average', carries_m: {} }

/** The typed clubs that are in the bag, shortest first by the shipped carry. */
function knots(base: Player, carries_m: Record<string, number>): { club: string; from: number; to: number }[] {
  return Object.keys(carries_m)
    .filter((c) => c in base.clubs && Number.isFinite(carries_m[c]) && carries_m[c] > 0)
    .map((c) => ({ club: c, from: base.clubs[c].mu_c, to: carries_m[c] }))
    .sort((a, b) => a.from - b.from)
}

/**
 * Every club's carry in meters. A typed club is itself; a club between two typed clubs keeps
 * its place between them; beyond the ends it is scaled by the nearest typed club.
 */
export function estimateCarries(base: Player, carries_m: Record<string, number>): Record<string, number> {
  const ks = knots(base, carries_m)
  const out: Record<string, number> = {}
  for (const id of base.club_order) {
    if (!(id in base.clubs)) continue
    const x = base.clubs[id].mu_c
    const own = ks.find((k) => k.club === id)
    if (own) out[id] = own.to
    else if (ks.length === 0) out[id] = x
    else if (x <= ks[0].from) out[id] = x * (ks[0].to / ks[0].from)
    else if (x >= ks[ks.length - 1].from) out[id] = x * (ks[ks.length - 1].to / ks[ks.length - 1].from)
    else {
      const i = ks.findIndex((k) => k.from > x)
      const lo = ks[i - 1]
      const hi = ks[i]
      out[id] = lo.to + ((x - lo.from) / (hi.from - lo.from)) * (hi.to - lo.to)
    }
  }
  return out
}

/** The player in force for a profile. `base` is the shipped player and is not changed. */
export function makePlayer(base: Player, profile: Profile): Player {
  const carries = estimateCarries(base, profile.carries_m)
  const k = SPREAD_FACTOR[profile.spread]
  const clubs: Record<string, ClubParams> = {}
  for (const id of Object.keys(carries)) {
    const b = base.clubs[id]
    clubs[id] = {
      mu_c: carries[id],
      sigma_theta_deg: b.sigma_theta_deg * k,
      sigma_d: b.sigma_d * k,
      p: b.p,
      mu_r: b.mu_r * (carries[id] / b.mu_c),
      sigma_r: b.sigma_r,
      sampled: false,
      stats: null,
    }
  }
  return {
    handicap: profile.handicap ?? base.handicap,
    clubs,
    club_order: [...base.club_order],
    lie: base.lie,
    putting: base.putting,
  }
}

/** Typed clubs that do not carry less than the next longer typed club. */
export function carryWarnings(base: Player, carries_m: Record<string, number>): string[] {
  const ks = knots(base, carries_m)
  return ks.filter((k, i) => i + 1 < ks.length && k.to >= ks[i + 1].to).map((k) => k.club)
}
