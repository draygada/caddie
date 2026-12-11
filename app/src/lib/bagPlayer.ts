/**
 * The golfer's player from their bag (part 36). Pure, no React.
 *
 * Each club with a carry gets a prior worth PRIOR_KAPPA pseudo-shots, centred on the bag carry,
 * with the sample golfer's spreads for that club (or for the sample club with the nearest carry
 * when the sample lacks it). The bag's shots are folded in by the conjugate update; `p` comes
 * from the sample and is never learned on the phone.
 */
import type { Bag } from './bag'
import { paramsFromStats, PRIOR_KAPPA, statsFromParams, updateClubStats } from './learn'
import { TEE_ONLY_CLUBS } from './rollout'
import type { ClubParams, Lie, Player } from './types'

/**
 * A player built from a bag. It keeps the sample golfer it was built on, because the shipped
 * grids were solved for the sample: `playableClub` needs the sample's carries to read them.
 */
export interface GolferPlayer extends Player {
  sample: Player
}

/** True for a player built from a bag (or learned on top of one), false for the sample golfer. */
export function isGolfer(player: Player): player is GolferPlayer {
  return 'sample' in player
}

/** Id of the club in `clubs` whose carry is nearest `carryM`; ties go to the first in `order`. */
function nearestByCarry(clubs: Record<string, ClubParams>, order: readonly string[], carryM: number): string | null {
  let best: string | null = null
  let bestGap = Infinity
  for (const id of order) {
    const club = clubs[id]
    if (!club) continue
    const gap = Math.abs(club.mu_c - carryM)
    if (gap < bestGap) {
      best = id
      bestGap = gap
    }
  }
  return best
}

/** The sample's club params whose spreads a bag club borrows. */
function spreadSource(sample: Player, club: string, carryM: number): ClubParams {
  const own = sample.clubs[club]
  if (own) return own
  const nearest = nearestByCarry(sample.clubs, sample.club_order, carryM)
  if (nearest === null) throw new Error('the sample player has no clubs')
  return sample.clubs[nearest]
}

/** Prior point estimates for a bag club: the bag carry with the borrowed spreads, roll scaled to the carry. */
function priorParams(source: ClubParams, carryM: number): ClubParams {
  return {
    mu_c: carryM,
    sigma_theta_deg: source.sigma_theta_deg,
    sigma_d: source.sigma_d,
    p: source.p,
    mu_r: (source.mu_r * carryM) / source.mu_c,
    sigma_r: source.sigma_r,
    sampled: false,
    stats: null,
    ...(source.mu_theta_deg === undefined ? {} : { mu_theta_deg: source.mu_theta_deg }),
  }
}

/**
 * The player the caddie plans with for this bag. Clubs whose carry is still null are left out
 * (they cannot be planned with). Handicap, lie multipliers and putting come from the sample,
 * which is not modified.
 */
export function bagPlayer(sample: Player, bag: Bag): GolferPlayer {
  const clubs: Record<string, ClubParams> = {}
  const order: string[] = []
  for (const entry of bag.clubs) {
    if (entry.carry_m === null) continue
    const prior = priorParams(spreadSource(sample, entry.club, entry.carry_m), entry.carry_m)
    const shots = bag.shots.filter((s) => s.club === entry.club)
    if (shots.length === 0) {
      clubs[entry.club] = prior
    } else {
      const muTheta = prior.mu_theta_deg ?? 0
      let stats = statsFromParams(prior, PRIOR_KAPPA)
      for (const s of shots) stats = updateClubStats(stats, s.carry_m, s.total_m, s.lateral_m, muTheta)
      // The offset is not learned on the phone: it stays as borrowed.
      clubs[entry.club] = {
        ...paramsFromStats(stats, prior.p),
        ...(prior.mu_theta_deg === undefined ? {} : { mu_theta_deg: prior.mu_theta_deg }),
      }
    }
    order.push(entry.club)
  }
  return { ...sample, clubs, club_order: order, sample }
}

/** Clubs in the bag with no shots yet: their carry and spreads are estimates, shown as "estimated". */
export function estimatedClubs(bag: Bag): Set<string> {
  const withShots = new Set(bag.shots.map((s) => s.club))
  return new Set(bag.clubs.filter((e) => !withShots.has(e.club)).map((e) => e.club))
}

/**
 * The golfer's club to use where the sample grid names `sampleClub`: the same club when the
 * golfer carries it, otherwise the golfer's club whose carry is nearest the sample club's.
 * Null when the golfer has no clubs. With `lie`, a tee-only club (the driver) is not offered off
 * the tee unless the golfer carries nothing else.
 */
export function nearestBagClub(player: Player, sampleClub: string, sample: Player, lie?: Lie): string | null {
  if (player.clubs[sampleClub]) return sampleClub
  const ref = sample.clubs[sampleClub]
  if (!ref) throw new Error(`club ${sampleClub} is not in the sample player`)
  const offTee = player.club_order.filter((id) => !TEE_ONLY_CLUBS.includes(id))
  const order = lie === undefined || lie === 1 || offTee.length === 0 ? player.club_order : offTee
  return nearestByCarry(player.clubs, order, ref.mu_c)
}

/**
 * The club to hit where a shipped grid names `gridClub`: for a golfer, one from their bag; for
 * the sample golfer, and for a club the sample does not know (the toy hole), `gridClub` itself.
 */
export function playableClub(player: Player, gridClub: string, lie: Lie): string {
  if (!isGolfer(player) || !player.sample.clubs[gridClub]) return gridClub
  return nearestBagClub(player, gridClub, player.sample, lie) ?? gridClub
}
