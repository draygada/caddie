/**
 * The Bag (part 25): a small dialog over the map, opened by the mark button. The player is
 * standing at their ball; they say which club got it there, and Confirm records the shot.
 */
import { useEffect, useMemo, useRef, useState } from 'react'

import { allowedClubs, clubForDistance } from '../lib/aim'
import { clubDisplayName } from '../lib/tokens'
import type { Lie, Player, XY } from '../lib/types'
import { activeLog, markStart, useStore } from '../store'
import { chipText } from './AimPanel'
import { toYards } from './CaddiePanel'

/** The clubs that could have been hit from `lie`, in bag order. */
export function bagClubs(player: Player, lie: Lie): string[] {
  return allowedClubs(player, lie)
}

/** The club whose average distance from `lie` is closest to the distance covered. */
export function suggestedClub(player: Player, lie: Lie, from: XY, to: XY): string {
  return clubForDistance(player, lie, Math.hypot(to.x - from.x, to.y - from.y))
}

export function coveredText(distM: number, fromTee: boolean): string {
  return `${Math.round(toYards(distM))} yd from ${fromTee ? 'the tee' : 'your last spot'} to where you are standing.`
}

export interface ClubRow {
  label: string
  clubs: string[]
}

function rowOf(id: string): string {
  if (id === 'driver' || /^\d+(w|h)$/.test(id)) return 'Woods'
  if (/^\d+i$/.test(id)) return 'Irons'
  if (/^(pw|gw|aw|sw|lw)\d*$/.test(id)) return 'Wedges'
  return 'Other'
}

/** The clubs as a golfer sorts a bag: woods (with hybrids), irons, wedges. Empty rows are left out. */
export function clubRows(clubs: string[]): ClubRow[] {
  return ['Woods', 'Irons', 'Wedges', 'Other']
    .map((label) => ({ label, clubs: clubs.filter((id) => rowOf(id) === label) }))
    .filter((row) => row.clubs.length > 0)
}

/** Closer than this to where the shot started, there is no shot to record. */
export const MARK_MIN_M = 5

export function notMovedText(fromTee: boolean): string {
  return `You are still ${fromTee ? 'on the tee' : 'at your last spot'}. Walk to your ball, then mark it.`
}

const TILE = 'num flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl text-caption font-semibold transition-colors'

export function BagScreen({ onClose }: { onClose: () => void }) {
  const player = useStore((s) => s.player)
  const ball = useStore((s) => s.ball)
  const logs = useStore((s) => s.logs)
  const hole = useStore((s) => s.hole)
  const bundle = useStore((s) => s.bundle)
  const tee = useStore((s) => s.tee)
  // Built from stable store fields: a selector that returns a new object would loop.
  const from = useMemo(() => markStart({ logs, hole, bundle, tee }), [logs, hole, bundle, tee])
  const firstShot = useStore((s) => activeLog(s).length === 0)
  const markBall = useStore((s) => s.markBall)
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = player !== null && ball !== null && from !== null
  const [club, setClub] = useState<string | null>(() => (ready ? suggestedClub(player, from.lie, from.at, ball) : null))
  const [penalty, setPenalty] = useState(false)

  useEffect(() => {
    heading.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!ready) return null
  const distM = Math.hypot(ball.x - from.at.x, ball.y - from.at.y)
  const moved = distM >= MARK_MIN_M
  const confirm = () => {
    if (!club || !moved) return
    markBall(club, penalty)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bag-title"
        className="safe-bottom flex w-full max-w-md flex-col gap-4 rounded-t-2xl bg-surface px-4 pt-5 text-ink shadow-[0_-8px_32px_rgba(0,0,0,0.3)] sm:rounded-2xl sm:pb-4"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-col gap-1">
          <h1 id="bag-title" ref={heading} tabIndex={-1} className="outline-none" style={{ fontSize: '22px', fontWeight: 600, lineHeight: 1.2 }}>
            Which club did you hit?
          </h1>
          <p className="num text-caption text-ink-2" data-testid="covered">
            {moved ? coveredText(distM, firstShot) : notMovedText(firstShot)}
          </p>
        </header>

        <div className="flex flex-col gap-3" role="radiogroup" aria-label="Club">
          {clubRows(bagClubs(player, from.lie)).map((row) => (
            <div key={row.label} className="flex flex-col gap-1.5" role="group" aria-label={row.label}>
              <span className="label">{row.label}</span>
              <div className="flex gap-1.5">
                {row.clubs.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={id === club}
                    aria-label={clubDisplayName(id)}
                    className={`${TILE} ${id === club ? 'bg-ink text-surface' : 'border border-line bg-surface-2 text-ink'}`}
                    onClick={() => setClub(id)}
                  >
                    {chipText(id)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <label className="flex h-12 cursor-pointer items-center justify-between gap-3 border-t border-line pt-1 text-body text-ink">
          Penalty stroke on this shot
          <input type="checkbox" className="h-6 w-6 accent-[var(--color-ink)]" checked={penalty} onChange={(e) => setPenalty(e.target.checked)} />
        </label>

        <div className="flex gap-2 pb-2">
          <button type="button" className="flex h-14 w-28 items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!club || !moved}
            className="flex h-14 flex-1 items-center justify-center rounded-lg bg-rec text-body font-semibold text-rec-ink disabled:opacity-40"
            onClick={confirm}
            data-testid="bag-confirm"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  )
}
