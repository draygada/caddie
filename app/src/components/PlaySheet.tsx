/**
 * The Play panel (part 25): one thin bar over the map (the club, the score, the mark
 * button) that swipes up into a sheet. The bar is all a golfer needs between shots; the
 * sheet holds what explains the pick. `children` is the sheet body.
 */
import { type PointerEvent, type ReactNode, useRef, useState } from 'react'

import { useGpsStatus } from '../hooks/useGps'
import { lieAt } from '../lib/grid'
import type { Lie } from '../lib/types'
import { currentAim, holeScore, useStore } from '../store'
import { chipText } from './AimPanel'

export interface BarClub {
  label: string
  value: string
  /** `rec` only while the club is the caddie's own pick. */
  tone: 'rec' | 'ink' | 'quiet'
}

export function barClub(s: { hasBall: boolean; onGreen: boolean; club: string | null; own: boolean }): BarClub {
  if (!s.hasBall) return { label: 'Club', value: 'Finding you', tone: 'quiet' }
  if (s.onGreen) return { label: 'On the green', value: 'Putt', tone: 'ink' }
  if (!s.club) return { label: 'Club', value: 'No shot', tone: 'quiet' }
  return s.own ? { label: 'Your club', value: chipText(s.club), tone: 'ink' } : { label: 'Club', value: chipText(s.club), tone: 'rec' }
}

/** A drag shorter than this is a tap. */
export const SWIPE_MIN_PX = 24

/** Whether the sheet is open after a drag of `dy` px on the handle (negative is up). */
export function swipeResult(open: boolean, dy: number): boolean {
  if (Math.abs(dy) < SWIPE_MIN_PX) return !open
  return dy < 0
}

const TONE: Record<BarClub['tone'], string> = { rec: 'text-rec', ink: 'text-ink', quiet: 'text-ink-2' }

function MarkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
    </svg>
  )
}

/** "Location is off" in the fewest words that still say what to do next. */
export function gpsShortText(error: string): string {
  return /denied|permission/i.test(error) ? 'Location is off for this site. Tap the map to place your ball.' : 'Cannot find you yet. Tap the map to place your ball.'
}

/** One row above the bar when the GPS watch has failed. The press is a fresh user gesture. */
export function GpsRow({ onRetry }: { onRetry: () => void }) {
  const error = useGpsStatus((s) => s.error)
  if (!error) return null
  return (
    <div className="flex items-center gap-3" role="alert">
      <p className="min-w-0 flex-1 text-caption text-ink">{gpsShortText(error)}</p>
      <button type="button" className="h-12 shrink-0 rounded-lg border border-line bg-surface-2 px-3 text-caption font-medium text-ink" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

export interface PlaySheetProps {
  /** Opens the Bag. */
  onMark: () => void
  /** Above the bar whatever the sheet's state: a GPS problem, a hole that failed to load. */
  notice?: ReactNode
  /** The sheet body; `editing` is true while the score is being corrected. */
  children?: (state: { open: boolean; editing: boolean }) => ReactNode
}

export function PlaySheet({ onMark, notice, children }: PlaySheetProps) {
  const bundle = useStore((s) => s.bundle)
  const ball = useStore((s) => s.ball)
  const lieOverride = useStore((s) => s.lieOverride)
  const recommendation = useStore((s) => s.recommendation)
  const aim = useStore(currentAim)
  const score = useStore((s) => holeScore(s))
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const dragFrom = useRef<number | null>(null)

  const lie: Lie | null = bundle && ball ? (lieOverride ?? lieAt(bundle, ball)) : null
  const club = barClub({
    hasBall: ball !== null,
    onGreen: lie === 5,
    club: aim?.club ?? recommendation?.club ?? null,
    own: aim?.custom ?? false,
  })

  const setSheet = (next: boolean) => {
    setOpen(next)
    if (!next) setEditing(false)
  }
  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    dragFrom.current = e.clientY
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* no capture for this pointer: the drag still ends on the handle or is cancelled */
    }
  }
  const onUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (dragFrom.current === null) return
    setSheet(swipeResult(open, e.clientY - dragFrom.current))
    dragFrom.current = null
  }

  return (
    <section
      aria-label="Caddie"
      className="pointer-events-auto mx-auto flex max-h-[72dvh] w-full max-w-md flex-col rounded-t-2xl border-t border-line bg-surface shadow-[0_-4px_20px_rgba(0,0,0,0.14)] md:mb-4 md:rounded-2xl md:border"
    >
      {notice && <div className="flex flex-col gap-2 px-4 pt-2 empty:hidden">{notice}</div>}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-end gap-3 px-4 pt-5 pb-2" data-testid="play-bar">
        <button
          type="button"
          className="absolute inset-x-0 top-0 flex h-12 touch-none items-start justify-center pt-2"
          aria-expanded={open}
          aria-controls="play-details"
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerCancel={() => (dragFrom.current = null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSheet(!open)
            }
          }}
        >
          <span className="h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
          <span className="sr-only">{open ? 'Show less' : 'Show more'}</span>
        </button>

        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="label">{club.label}</span>
          <span
            className={`num truncate leading-none ${TONE[club.tone]}`}
            style={{ fontSize: club.tone === 'quiet' ? 'var(--text-body)' : '28px', fontWeight: club.tone === 'quiet' ? 500 : 700, lineHeight: '32px' }}
            data-testid="club"
          >
            {club.value}
          </span>
        </div>

        <div className="relative z-10 flex flex-col items-center gap-0.5">
          <div className="flex items-center gap-1">
            <span className="num text-ink" style={{ fontSize: '28px', fontWeight: 700, lineHeight: '32px' }} data-testid="score">
              {score}
            </span>
            {open && (
              <button
                type="button"
                className={`-my-2 -mr-12 flex h-12 w-12 items-center justify-center rounded-lg ${editing ? 'text-ink' : 'text-ink-2'}`}
                aria-pressed={editing}
                aria-label="Correct the score"
                onClick={() => setEditing((v) => !v)}
              >
                <PencilIcon />
              </button>
            )}
          </div>
          <span className="label">Score</span>
        </div>

        <div className="relative z-10 flex justify-end">
          <button
            type="button"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-surface transition-transform active:scale-95 disabled:opacity-40"
            disabled={ball === null}
            aria-label="Mark my ball here"
            onClick={onMark}
            data-testid="mark"
          >
            <MarkIcon />
          </button>
        </div>
      </div>

      <div
        id="play-details"
        className={`play-details grid min-h-0 ${open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <div className="flex flex-col gap-5 px-4 pt-3 pb-2">{children?.({ open, editing })}</div>
        </div>
      </div>
      <div className="safe-bottom" />
    </section>
  )
}
