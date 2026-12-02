/**
 * The club picker (part 29): a small dialog opened from the club in the Simulate bar. It sets
 * the club for the next shot (`aimClub`, part 22) or hands it back to the caddie.
 */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'

import { lieAt } from '../lib/grid'
import type { Lie, Player } from '../lib/types'
import { currentAim, recommendedAim, useStore } from '../store'
import { chipText } from './AimPanel'
import { bagClubs, type ClubRow, clubRows } from './BagScreen'

/** The clubs the player may hit from `lie`, in the three rows of part 25. */
export function pickerRows(player: Player, lie: Lie): ClubRow[] {
  return clubRows(bagClubs(player, lie))
}

const TILE = 'num flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl text-caption font-semibold transition-colors'

export function ClubPicker({ onClose }: { onClose: () => void }) {
  const player = useStore((s) => s.player)
  const bundle = useStore((s) => s.bundle)
  const ball = useStore((s) => s.ball)
  const lieOverride = useStore((s) => s.lieOverride)
  const aim = useStore(currentAim)
  const caddie = useStore(recommendedAim)
  const aimClub = useStore((s) => s.aimClub)
  const setAimClub = useStore((s) => s.setAimClub)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!player || !bundle || !ball) return null
  const lie = lieOverride ?? lieAt(bundle, ball)
  const rows = pickerRows(player, lie)
  const pick = (club: string | null) => {
    setAimClub(club)
    onClose()
  }
  // In the body: the sheet it is opened from is transformed, which would trap a fixed box.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        className="safe-bottom flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-surface p-4 text-ink shadow-[0_8px_32px_rgba(0,0,0,0.3)]"
        onClick={(e) => e.stopPropagation()}
        data-testid="club-picker"
      >
        <h2 id="picker-title" style={{ fontSize: '20px', fontWeight: 600, lineHeight: 1.2 }}>
          Club for this shot
        </h2>
        <button
          type="button"
          className={`${TILE} flex-none ${aimClub === null ? 'bg-ink text-surface' : 'border border-line bg-surface-2 text-ink'}`}
          aria-pressed={aimClub === null}
          onClick={() => pick(null)}
        >
          Caddie&apos;s pick{caddie ? `: ${chipText(caddie.club)}` : ''}
        </button>
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-1.5">
            <span className="label">{row.label}</span>
            <div className="flex gap-1.5">
              {row.clubs.map((id) => {
                const on = aimClub !== null && aim?.club === id
                return (
                  <button
                    key={id}
                    type="button"
                    className={`${TILE} ${on ? 'bg-ink text-surface' : 'border border-line bg-surface-2 text-ink'}`}
                    aria-pressed={on}
                    onClick={() => pick(id)}
                  >
                    {chipText(id)}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        <button type="button" className="flex h-12 items-center justify-center rounded-lg border border-line bg-surface-2 px-3 text-body text-ink" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  )
}
