/**
 * The caddie's pick (part 26): the right half of the top bar on the Play map. It says what the
 * caddie recommends from here, whatever the player has done with the ring. Not a button.
 */
import type { Aim } from '../lib/aim'
import { clubDisplayName } from '../lib/tokens'
import { recommendedAim, useStore } from '../store'
import { toYards } from './CaddiePanel'

export interface CaddieBoxLines {
  label: string
  club: string
  distance: string
}

/** The three lines. Without a shot to recommend they still fill the space, so the bar keeps its shape. */
export function caddieBoxLines(aim: Aim | null): CaddieBoxLines {
  if (!aim) return { label: 'Caddie', club: 'No pick yet', distance: '' }
  return { label: 'Caddie', club: clubDisplayName(aim.club), distance: `${Math.round(toYards(aim.stopM))} yd to zone` }
}

export function CaddieBox() {
  const aim = useStore(recommendedAim)
  const hasBall = useStore((s) => s.ball !== null)
  const lines = caddieBoxLines(hasBall ? aim : null)
  return (
    <section
      aria-label="Caddie's recommendation"
      aria-live="polite"
      data-testid="caddie-box"
      className="flex min-w-0 flex-1 flex-col justify-center self-stretch border-l border-line py-1 pl-3 pr-3 leading-tight"
    >
      <span className="label">{lines.label}</span>
      <span className={`truncate text-body font-semibold ${lines.distance ? 'text-ink' : 'text-ink-2'}`}>{lines.club}</span>
      {lines.distance && <span className="num truncate text-caption text-ink-2">{lines.distance}</span>}
    </section>
  )
}
