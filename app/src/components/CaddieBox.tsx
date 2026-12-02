/**
 * The caddie box (part 26): a small card at the top left of the Play map that says what the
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

/** The three lines of the box, or null when there is no shot to recommend. */
export function caddieBoxLines(aim: Aim | null): CaddieBoxLines | null {
  if (!aim) return null
  return { label: 'Caddie', club: clubDisplayName(aim.club), distance: `${Math.round(toYards(aim.stopM))} yd to zone` }
}

export function CaddieBox() {
  const lines = caddieBoxLines(useStore(recommendedAim))
  const hasBall = useStore((s) => s.ball !== null)
  if (!lines || !hasBall) return null
  return (
    <section
      aria-label="Caddie's recommendation"
      data-testid="caddie-box"
      className="pointer-events-none absolute left-2 z-10 flex max-w-[46vw] flex-col rounded-xl bg-surface-2 px-3 py-2 text-ink shadow-[0_1px_2px_rgba(0,0,0,0.2),0_4px_12px_rgba(0,0,0,0.12)]"
      style={{ top: 'calc(env(safe-area-inset-top) + 72px)' }}
    >
      <span className="label">{lines.label}</span>
      <span className="truncate text-body font-semibold leading-tight">{lines.club}</span>
      <span className="num text-caption text-ink-2">{lines.distance}</span>
    </section>
  )
}
