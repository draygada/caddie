/**
 * The caddie's pick (part 26): the right half of the top bar on the Play map. It says what the
 * caddie recommends from here, whatever the player has done with the ring. Not a button.
 */
import type { Aim } from '../lib/aim'
import { clubDisplayName } from '../lib/tokens'
import { recommendedAim, useStore } from '../store'
import { toYards } from './CaddiePanel'

export interface CaddieBoxLines {
  club: string
  /** "Caddie pick · 229 yd": whose pick it is and how far to the middle of its zone. */
  note: string
}

/** The two lines. Without a shot to recommend they still fill the space, so the bar keeps its shape. */
export function caddieBoxLines(aim: Aim | null): CaddieBoxLines {
  if (!aim) return { club: 'No pick yet', note: 'Caddie pick' }
  return { club: clubDisplayName(aim.club), note: `Caddie pick · ${Math.round(toYards(aim.stopM))} yd` }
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
      className="flex min-w-0 flex-1 flex-col justify-center self-stretch border-l border-line pl-3 pr-3 leading-tight"
    >
      <span className={`truncate text-body font-semibold ${aim && hasBall ? 'text-ink' : 'text-ink-2'}`}>{lines.club}</span>
      <span className="num truncate text-caption text-ink-2">{lines.note}</span>
    </section>
  )
}
