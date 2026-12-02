/**
 * The body of the Play sheet (part 25): the score stepper while the score is being
 * corrected, the simulated scores for the hole from here, why the caddie picked this shot,
 * and the round's housekeeping. Nothing here is needed to hit the next shot.
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import { lieAt } from '../lib/grid'
import type { FinishKind } from '../lib/rollout'
import { histogram, type HistogramBin, histogramBins } from '../lib/simulate'
import { clubDisplayName } from '../lib/tokens'
import type { Lie } from '../lib/types'
import { activeLog, currentAim, currentOutcome, holeScore, useStore } from '../store'
import { CaddiePick } from './AimPanel'
import { aimOffsetYd, aimText, lieLine } from './CaddiePanel'
import { GpsStatusText } from './GpsBadge'
import { shotLabel } from './ShotLogger'

export const SCORE_RUNS = 1000

/** Histogram bars for the hole score: strokes from here plus the strokes already taken. */
export function scoreBins(fromHere: Map<number, number>, taken: number, par: number): HistogramBin[] {
  const shifted = new Map<number, number>()
  for (const [strokes, count] of fromHere) shifted.set(strokes + taken, count)
  return histogramBins(shifted, par)
}

/** What the recommended club aimed at the pin would cost against the caddie's aim. */
export function pinCostText(expected: number, pinStrokes: number | undefined, clubName: string): string | null {
  if (pinStrokes === undefined) return null
  const cost = pinStrokes - expected
  if (cost < 0.05) return `${clubName} straight at the pin is just as good from here.`
  return `${clubName} straight at the pin costs ${cost.toFixed(1)} more strokes.`
}

const KIND_LABEL: Record<FinishKind, string> = { fairway: 'Fairway', rough: 'Rough', bunker: 'Bunker', green: 'Green', penalty: 'Penalty' }
const KIND_COLOUR: Record<FinishKind, string> = {
  fairway: 'var(--t-fairway)',
  rough: 'var(--t-rough)',
  bunker: 'var(--t-bunker)',
  green: 'var(--t-green)',
  penalty: 'var(--color-bad)',
}

export interface ShareSegment {
  kind: FinishKind
  label: string
  percent: number
}

/** Where the simulated shots finish, largest first; anything that rounds to 0% is left out. */
export function shareSegments(share: Record<FinishKind, number>): ShareSegment[] {
  return (Object.keys(share) as FinishKind[])
    .map((kind) => ({ kind, label: KIND_LABEL[kind], percent: Math.round(share[kind] * 100) }))
    .filter((s) => s.percent > 0)
    .sort((a, b) => b.percent - a.percent)
}

const STEP = 'flex h-14 w-14 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink disabled:opacity-40'
const PLAIN = 'flex h-12 items-center justify-center rounded-lg border border-line bg-surface-2 px-3 text-body text-ink'

function ScoreEditor() {
  const score = useStore((s) => holeScore(s))
  const log = useStore((s) => activeLog(s))
  const setScore = useStore((s) => s.setScore)
  const dropLastShot = useStore((s) => s.dropLastShot)
  const last = log[log.length - 1]
  return (
    <div className="flex flex-col gap-3" data-testid="score-editor">
      <div className="flex items-center justify-center gap-4">
        <button type="button" className={STEP} aria-label="One stroke fewer" disabled={score === 0} onClick={() => setScore(score - 1)}>
          <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M5 12h14" />
          </svg>
        </button>
        <span className="num w-16 text-center text-ink" style={{ fontSize: 'var(--text-hero)', fontWeight: 700, lineHeight: 1 }} aria-live="polite">
          {score}
        </span>
        <button type="button" className={STEP} aria-label="One stroke more" onClick={() => setScore(score + 1)}>
          <svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M5 12h14M12 5v14" />
          </svg>
        </button>
      </div>
      <p className="text-center text-caption text-ink-2">Add your putts here. Shots you mark are counted for you.</p>
      {last && (
        <div className="flex items-center justify-between gap-3">
          <span className="num min-w-0 truncate text-caption text-ink-2">{shotLabel(last, log.length - 1)}</span>
          <button type="button" className={`${PLAIN} shrink-0 text-caption font-medium`} onClick={() => dropLastShot()}>
            Undo last shot
          </button>
        </div>
      )}
    </div>
  )
}

/** The simulated hole scores from here and their mean. Runs only while the sheet is open. */
function FromHere({ open }: { open: boolean }) {
  const bundle = useStore((s) => s.bundle)
  const player = useStore((s) => s.player)
  const ball = useStore((s) => s.ball)
  const mode = useStore((s) => s.mode)
  const lieOverride = useStore((s) => s.lieOverride)
  const recommendation = useStore((s) => s.recommendation)
  const aim = useStore(currentAim)
  const outcome = useStore(currentOutcome)
  const taken = useStore((s) => holeScore(s))

  const lie: Lie | null = bundle && ball ? (lieOverride ?? lieAt(bundle, ball)) : null
  const club = aim?.club ?? null
  const dir = aim?.dir_deg ?? null
  const fromHere = useMemo(() => {
    if (!open || !bundle || !player || !ball || lie === null || lie < 1 || lie > 5) return null
    const first = club !== null && dir !== null ? { club, dir_deg: dir } : undefined
    return histogram(bundle, player, ball, lie, mode, SCORE_RUNS, 7, first)
  }, [open, bundle, player, ball, lie, mode, club, dir])

  if (!bundle || !ball || !recommendation) return null
  const par = bundle.meta.par
  const own = aim?.custom ?? false
  const expected = taken + (own && outcome ? outcome.expected : recommendation.expected_strokes)
  const bins = fromHere ? scoreBins(fromHere, taken, par) : null
  const max = bins ? Math.max(1, ...bins.map((b) => b.count)) : 1

  return (
    <section aria-labelledby="from-here" className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4">
        <h2 id="from-here" className="text-body font-semibold text-ink">
          Your score on this hole
        </h2>
        <div className="flex flex-col items-end">
          <span className="label">Expected</span>
          <span className={`num ${own ? 'text-ink' : 'text-rec'}`} style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }} data-testid="expected">
            {expected.toFixed(1)}
          </span>
        </div>
      </div>
      {bins && (
        <div data-testid="histogram">
          <div className="flex h-24 items-end gap-1" role="img" aria-label={`${SCORE_RUNS} simulated scores for this hole, par ${par}`}>
            {bins.map((b) => (
              <div key={b.label} className="flex flex-1 flex-col items-center justify-end gap-1">
                <div className={`w-full rounded-t ${b.isPar ? 'bg-ink' : 'bg-ink-2 opacity-35'}`} style={{ height: `${Math.max(2, Math.round((72 * b.count) / max))}px` }} />
                <div className={`num text-caption ${b.isPar ? 'font-semibold text-ink' : 'text-ink-2'}`}>{b.label}</div>
              </div>
            ))}
          </div>
          <p className="num mt-1 text-caption text-ink-2">
            {SCORE_RUNS} simulated finishes from here. Par {par} is the solid bar.
          </p>
        </div>
      )}
    </section>
  )
}

function WhyThisShot() {
  const bundle = useStore((s) => s.bundle)
  const player = useStore((s) => s.player)
  const ball = useStore((s) => s.ball)
  const lieOverride = useStore((s) => s.lieOverride)
  const recommendation = useStore((s) => s.recommendation)
  const aim = useStore(currentAim)
  const outcome = useStore(currentOutcome)
  if (!bundle || !ball) return null
  const lie = lieOverride ?? lieAt(bundle, ball)
  const segments = outcome ? shareSegments(outcome.share) : []
  const own = aim?.custom ?? false
  const pinCost = recommendation && !own ? pinCostText(recommendation.expected_strokes, recommendation.baseline_pin_strokes, clubDisplayName(recommendation.club)) : null

  return (
    <section aria-labelledby="why" className="flex flex-col gap-3">
      <h2 id="why" className="text-body font-semibold text-ink">
        {own ? 'Your shot' : 'Why this shot'}
      </h2>
      <p className="num text-body text-ink" data-testid="why-aim">
        {lieLine(lie)}.{' '}
        {aim && player ? `${clubDisplayName(aim.club)}. ${aimText(aimOffsetYd(player, aim.club, lie, aim.dir_deg))}.` : lie === 5 ? 'Putt it out.' : 'No shot to advise from here.'}
      </p>
      {segments.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="why-share">
          <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
            {segments.map((s) => (
              <div key={s.kind} style={{ width: `${s.percent}%`, background: KIND_COLOUR[s.kind] }} />
            ))}
          </div>
          <ul className="num flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-2" aria-label="Where 200 shots like this finish">
            {segments.map((s) => (
              <li key={s.kind} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND_COLOUR[s.kind] }} aria-hidden="true" />
                {s.label} {s.percent}%
              </li>
            ))}
          </ul>
        </div>
      )}
      {pinCost && (
        <p className="num text-caption text-ink-2" data-testid="why-pin">
          {pinCost}
        </p>
      )}
      <CaddiePick />
    </section>
  )
}

export const END_ROUND = {
  title: 'End this round?',
  body: 'Your score and the shots you marked stay saved on this phone.',
  stay: 'Keep playing',
  leave: 'End round',
}

/** Asks before leaving the round. Opens on the safe choice; Escape and the backdrop keep playing. */
function EndRoundDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const stay = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    stay.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onStay()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onStay])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={onStay}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="end-title"
        aria-describedby="end-body"
        className="safe-bottom flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-surface p-5 text-ink shadow-[0_8px_32px_rgba(0,0,0,0.3)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-1">
          <h2 id="end-title" style={{ fontSize: '22px', fontWeight: 600, lineHeight: 1.2 }}>
            {END_ROUND.title}
          </h2>
          <p id="end-body" className="text-body text-ink-2">
            {END_ROUND.body}
          </p>
        </div>
        <div className="flex gap-2">
          <button ref={stay} type="button" className={`${PLAIN} h-14 flex-1 font-medium`} onClick={onStay}>
            {END_ROUND.stay}
          </button>
          <button type="button" className="flex h-14 flex-1 items-center justify-center rounded-lg bg-bad px-3 text-body font-semibold text-white" onClick={onLeave} data-testid="end-confirm">
            {END_ROUND.leave}
          </button>
        </div>
      </div>
    </div>
  )
}

export function PlayDetails({ open, editing, onEnd }: { open: boolean; editing: boolean; onEnd: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      {editing && <ScoreEditor />}
      <FromHere open={open} />
      <WhyThisShot />
      <section aria-label="Round" className="flex flex-col gap-2 border-t border-line pt-4">
        <button type="button" className="flex h-14 items-center justify-center rounded-lg bg-bad px-3 text-body font-semibold text-white" onClick={() => setAsking(true)} data-testid="end-round">
          End round
        </button>
        <p className="num pt-1 text-caption text-ink-2" role="status">
          <GpsStatusText />
        </p>
      </section>
      {asking && <EndRoundDialog onStay={() => setAsking(false)} onLeave={onEnd} />}
    </>
  )
}
