/**
 * The Play panel (part 25): one thin bar over the map (the club, the score, the mark
 * button) that swipes up into a sheet. The bar is all a golfer needs between shots; the
 * sheet holds what explains the pick. `children` is the sheet body. The sheet is the
 * 21st.dev drawer in `ui/drawer`: always open, resting on the bar or at 72% of the screen.
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useGpsStatus } from '../hooks/useGps'
import { lieAt } from '../lib/grid'
import type { Lie } from '../lib/types'
import { currentAim, holeScore, useStore } from '../store'
import { chipText } from './AimPanel'
import { Drawer, DrawerScrollBody, DrawerSheet } from './ui/drawer'
import NumberFlow from './ui/number-flow'

export interface BarClub {
  label: string
  value: string
  /** `rec` only while the club is the caddie's own pick. */
  tone: 'rec' | 'ink' | 'quiet'
}

export function barClub(s: { hasBall: boolean; onGreen: boolean; club: string | null; own: boolean; putts?: number | null }): BarClub {
  // Part 29: in Simulate a shot onto the green ends the hole, with the expected putts.
  if (s.putts != null) return { label: 'On the green', value: `${s.putts.toFixed(1)} putts`, tone: 'ink' }
  if (!s.hasBall) return { label: 'Club', value: 'Finding you', tone: 'quiet' }
  if (s.onGreen) return { label: 'On the green', value: 'Putt', tone: 'ink' }
  if (!s.club) return { label: 'Club', value: 'No shot', tone: 'quiet' }
  return s.own ? { label: 'Your club', value: chipText(s.club), tone: 'ink' } : { label: 'Club', value: chipText(s.club), tone: 'rec' }
}

/** Part 29: what the right button says in Simulate. */
export function simActionLabel(done: boolean, hasNext: boolean): string {
  return !done ? 'Hit' : hasNext ? 'Next hole' : 'Again'
}

/** The share of the screen the sheet takes when it is swiped up. */
export const SHEET_OPEN_SHARE = 0.72

/** A typed score: whole strokes from 0 to 99, or null for anything else. */
export function parseScore(text: string): number | null {
  const t = text.trim()
  if (!/^\d{1,2}$/.test(t)) return null
  return Number(t)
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
  /** Opens the club dialog. */
  onMark: () => void
  /** Above the bar whatever the sheet's state: a GPS problem, a hole that failed to load. */
  notice?: ReactNode
  /** The sheet body. */
  children?: (state: { open: boolean }) => ReactNode
  /**
   * Part 29: Simulate. The score is the simulated one and is not typed, the club opens the
   * club picker, and the right button hits a shot (or starts again once holed out).
   */
  sim?: { score: number; putts: number | null; hasNext: boolean; onClub: () => void; onAction: () => void }
}

/** The score as a number field: Enter or leaving it saves, Escape leaves it as it was. */
function ScoreField({ score, onDone }: { score: number; onDone: (n: number | null) => void }) {
  const [text, setText] = useState(String(score))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  return (
    <input
      ref={input}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      maxLength={2}
      aria-label="Score for this hole"
      className="num h-10 w-14 rounded-lg border border-ink bg-surface-2 text-center text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink"
      style={{ fontSize: '24px', fontWeight: 700 }}
      value={text}
      onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
      onBlur={() => onDone(parseScore(text))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          e.stopPropagation()
          onDone(null)
        }
      }}
      data-testid="score-input"
    />
  )
}

export function PlaySheet({ onMark, notice, children, sim }: PlaySheetProps) {
  const bundle = useStore((s) => s.bundle)
  const ball = useStore((s) => s.ball)
  const lieOverride = useStore((s) => s.lieOverride)
  const recommendation = useStore((s) => s.recommendation)
  const aim = useStore(currentAim)
  const marked = useStore((s) => holeScore(s))
  const score = sim ? sim.score : marked
  const setScore = useStore((s) => s.setScore)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  // The lowest snap point is the bar's own height. The bar mounts in a portal, after this
  // component, so it is held in state and not in a ref.
  const [bar, setBar] = useState<HTMLDivElement | null>(null)
  const [barPx, setBarPx] = useState(96)
  useLayoutEffect(() => {
    if (!bar || typeof ResizeObserver === 'undefined') return
    const measure = () => setBarPx(Math.ceil(bar.getBoundingClientRect().height))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [bar])

  const lie: Lie | null = bundle && ball ? (lieOverride ?? lieAt(bundle, ball)) : null
  const club = barClub({
    hasBall: ball !== null,
    onGreen: lie === 5,
    club: aim?.club ?? recommendation?.club ?? null,
    own: aim?.custom ?? false,
    putts: sim?.putts ?? null,
  })

  const low = `${barPx}px`
  const setSheet = (next: boolean) => {
    setOpen(next)
    if (!next) setEditing(false)
  }

  return (
    <Drawer snapPoints={[low, SHEET_OPEN_SHARE]} snapPoint={open ? SHEET_OPEN_SHARE : low} onSnapPointChange={(p) => setSheet(p !== low)}>
      <DrawerSheet
        title="Caddie"
        height={`${SHEET_OPEN_SHARE * 100}dvh`}
        className="rounded-t-2xl border-t border-line bg-surface text-ink shadow-[0_-4px_20px_rgba(0,0,0,0.14)]"
      >
        <div ref={setBar} data-sheet-bar="" className="shrink-0">
          {notice && <div className="flex flex-col gap-2 px-4 pt-2 empty:hidden">{notice}</div>}
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-end gap-3 px-4 pt-5 pb-2" data-testid="play-bar">
            <button
              type="button"
              className="absolute inset-x-0 top-0 flex h-12 items-start justify-center pt-2"
              aria-expanded={open}
              aria-controls="play-details"
              onClick={() => setSheet(!open)}
            >
              <span className="h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
              <span className="sr-only">{open ? 'Show less' : 'Show more'}</span>
            </button>

            {sim && sim.putts === null ? (
              <button
                type="button"
                className="relative z-10 flex min-w-0 flex-col items-start gap-0.5 rounded-lg text-left active:opacity-70"
                aria-label={`Club: ${club.value}. Change club`}
                onClick={sim.onClub}
                data-testid="club-button"
              >
                <span className="label">{club.label}</span>
                <span
                  className={`num truncate leading-none ${TONE[club.tone]}`}
                  style={{ fontSize: club.tone === 'quiet' ? 'var(--text-body)' : '28px', fontWeight: club.tone === 'quiet' ? 500 : 700, lineHeight: '32px' }}
                  data-testid="club"
                >
                  {club.value}
                </span>
              </button>
            ) : (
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
            )}

            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <div className="flex h-10 items-center gap-1">
                {editing ? (
                  <ScoreField
                    score={score}
                    onDone={(n) => {
                      if (n !== null) setScore(n)
                      setEditing(false)
                    }}
                  />
                ) : (
                  <span className="text-ink" style={{ fontSize: '28px', fontWeight: 700, lineHeight: '32px' }} data-testid="score">
                    {sim && sim.putts !== null ? <span className="num">{score.toFixed(1)}</span> : <NumberFlow value={score} />}
                  </span>
                )}
                {open && !editing && !sim && (
                  <button
                    type="button"
                    className="-my-2 -mr-12 flex h-12 w-12 items-center justify-center rounded-lg text-ink-2"
                    aria-label="Type the score"
                    onClick={() => setEditing(true)}
                    data-testid="score-edit"
                  >
                    <PencilIcon />
                  </button>
                )}
              </div>
              <span className="label">Score</span>
            </div>

            <div className="relative z-10 flex justify-end">
              {sim ? (
                <button
                  type="button"
                  className="flex h-14 min-w-14 items-center justify-center rounded-2xl bg-ink px-4 text-body font-semibold text-surface transition-transform active:scale-95 disabled:opacity-40"
                  disabled={ball === null}
                  onClick={sim.onAction}
                  data-testid="sim-action"
                >
                  {simActionLabel(sim.putts !== null, sim.hasNext)}
                </button>
              ) : (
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
              )}
            </div>
          </div>
          {!open && <div className="safe-bottom" />}
        </div>

        <DrawerScrollBody id="play-details" {...(open ? {} : { inert: '' })}>
          <div className="safe-bottom flex flex-col gap-5 px-4 pt-3">{children?.({ open })}</div>
        </DrawerScrollBody>
      </DrawerSheet>
    </Drawer>
  )
}
