/**
 * The hole pill at the top of the Play screen (part 25): the hole, its yardage and par, and
 * an arrow each side to step through the round. Part 26 widens it into one top bar with the
 * caddie's pick on the right.
 */
import type { ReactNode } from 'react'

import type { Meta } from '../lib/types'
import { type HoleId, useStore } from '../store'
import { distanceToPinM, toYards } from './CaddiePanel'

/** "432 yd · Par 4", from the selected tee. */
export function pillLine(meta: Meta, tee: string): string {
  const xy = meta.tees[tee] ?? meta.tee_xy
  const yd = Math.round(toYards(distanceToPinM(meta, { x: xy[0], y: xy[1] })))
  return `${yd} yd · Par ${meta.par}`
}

const ARROW = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink transition-colors active:bg-line disabled:text-line'

function Chevron({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={back ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  )
}

export interface HolePillProps {
  prev: HoleId | null
  next: HoleId | null
  /** Part 26: the right half of the bar (the caddie's pick). With it the bar spans the screen. */
  aside?: ReactNode
}

export function HolePill({ prev, next, aside }: HolePillProps) {
  const hole = useStore((s) => s.hole)
  const tee = useStore((s) => s.tee)
  const bundle = useStore((s) => s.bundle)
  const setHole = useStore((s) => s.setHole)
  const ready = bundle !== null && String(bundle.meta.hole) === String(hole)
  return (
    <nav
      aria-label="Hole"
      className={`pointer-events-auto flex items-center border border-line bg-surface shadow-[0_2px_10px_rgba(0,0,0,0.18)] ${aside ? 'w-full rounded-2xl' : 'rounded-full'}`}
    >
      <button type="button" className={ARROW} disabled={prev === null} aria-label="Previous hole" onClick={() => prev !== null && setHole(prev)}>
        <Chevron back />
      </button>
      <div className={`flex flex-col items-center px-1 leading-tight ${aside ? 'min-w-[92px]' : 'min-w-[104px]'}`} aria-live="polite">
        <span className="num text-body font-semibold text-ink">Hole {hole}</span>
        <span className="num text-caption text-ink-2" data-testid="pill-line">
          {ready ? pillLine(bundle.meta, tee) : 'Loading'}
        </span>
      </div>
      <button type="button" className={ARROW} disabled={next === null} aria-label="Next hole" onClick={() => next !== null && setHole(next)}>
        <Chevron />
      </button>
      {aside}
    </nav>
  )
}
