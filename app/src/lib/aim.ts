/**
 * The player's own aim (part 22): a target they move on the map, the club that reaches it,
 * and the two distances a golfer reads off a course app. Pure, no React.
 */
import { TEE_ONLY_CLUBS } from './rollout'
import { lieMaxTotal, lieRollFrom, pinBearingDeg } from './shot'
import type { HoleBundle, Lie, LieName, Player, XY } from './types'

/** The aim returns to the caddie's once the ball has moved this far from where it was set. */
export const TARGET_RESET_M = 15

const LIE_NAMES: Partial<Record<Lie, LieName>> = { 1: 'tee', 2: 'fairway', 3: 'rough', 4: 'bunker', 5: 'fairway', 8: 'rough' }

/** Clubs the player may hit from `lie`: tee-only clubs only on the tee (part 17). */
export function allowedClubs(player: Player, lie: Lie): string[] {
  const bag = player.club_order.filter((id) => lie === 1 || !TEE_ONLY_CLUBS.includes(id))
  return bag.length > 0 ? bag : player.club_order
}

/**
 * Where a club finishes on average from `lie`: mean carry plus mean roll, with that lie's
 * multipliers, within the lie's cap on carry plus roll (part 32).
 */
export function meanTotalM(player: Player, club: string, lie: Lie): number {
  const c = player.clubs[club]
  if (!c) throw new Error(`player has no club ${club}`)
  const mult = player.lie[LIE_NAMES[lie] ?? 'fairway']
  return Math.min(c.mu_c * mult.carry + c.mu_r * lieRollFrom(mult), lieMaxTotal(mult))
}

/** The allowed club whose mean total from `lie` is closest to `distM`. */
export function clubForDistance(player: Player, lie: Lie, distM: number): string {
  let best = ''
  let gap = Infinity
  for (const id of allowedClubs(player, lie)) {
    const g = Math.abs(meanTotalM(player, id, lie) - distM)
    if (g < gap) {
      gap = g
      best = id
    }
  }
  return best
}

export interface Aim {
  club: string
  /** Offset from the pin line in degrees, positive to the right, as the solver's actions. */
  dir_deg: number
  target: XY
  toTargetM: number
  /** From the target to the pin. */
  toPinM: number
  /** Part 26: where the ball stops on the aim line on average. The target unless it is out of the club's reach. */
  stop: XY
  /** Part 26: from the ball to `stop`. */
  stopM: number
  /** Part 26: from `stop` to the pin. */
  restM: number
  /** False while this is exactly the caddie's club and aim. */
  custom: boolean
}

/**
 * The aim in force. With `target` null it is the caddie's direction, and the target sits at
 * the club's mean total along it. A moved target sets the direction, and the club is the
 * one for that distance unless the player chose one (`aimClub`) they may hit from here.
 * The target is an aim point and may be past every club; `stop` is where the ball ends up on
 * that line (part 26).
 */
export function resolveAim(
  b: HoleBundle,
  player: Player,
  ball: XY,
  lie: Lie,
  rec: { club: string; dir_deg: number },
  target: XY | null,
  aimClub: string | null,
): Aim {
  const [px, py] = b.meta.pin_xy
  const chosen = aimClub !== null && allowedClubs(player, lie).includes(aimClub) ? aimClub : null
  if (target === null) {
    const club = chosen ?? rec.club
    const toTargetM = meanTotalM(player, club, lie)
    const a = ((pinBearingDeg(b, ball) + rec.dir_deg) * Math.PI) / 180
    const at = { x: ball.x + toTargetM * Math.sin(a), y: ball.y + toTargetM * Math.cos(a) }
    const toPinM = Math.hypot(px - at.x, py - at.y)
    return { club, dir_deg: rec.dir_deg, target: at, toTargetM, toPinM, stop: at, stopM: toTargetM, restM: toPinM, custom: club !== rec.club }
  }
  const dragged = Math.hypot(target.x - ball.x, target.y - ball.y)
  const bearing = (Math.atan2(target.x - ball.x, target.y - ball.y) * 180) / Math.PI
  const dir_deg = ((bearing - pinBearingDeg(b, ball) + 540) % 360) - 180
  const club = chosen ?? clubForDistance(player, lie, dragged)
  // Part 26: the ring goes where the player puts it, as an aim point. The ball stops where the
  // club gets it on that line: at a chosen club's distance, else at the ring, unless the ring
  // is past the longest club the player may hit from here.
  const reach = Math.max(...allowedClubs(player, lie).map((id) => meanTotalM(player, id, lie)))
  const stopM = chosen ? meanTotalM(player, chosen, lie) : Math.min(dragged, reach)
  const at = { x: target.x, y: target.y }
  const share = dragged > 0 ? stopM / dragged : 1
  const stop = share === 1 ? at : { x: ball.x + (target.x - ball.x) * share, y: ball.y + (target.y - ball.y) * share }
  return {
    club,
    dir_deg,
    target: at,
    toTargetM: dragged,
    toPinM: Math.hypot(px - at.x, py - at.y),
    stop,
    stopM,
    restM: Math.hypot(px - stop.x, py - stop.y),
    custom: true,
  }
}
