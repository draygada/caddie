/** The profile (part 25): the player's bag, each club with its average carry. Read-only. */
import { clubDisplayName } from '../lib/tokens'
import type { Player } from '../lib/types'
import { useStore } from '../store'
import { toYards } from './CaddiePanel'

export interface ProfileRow {
  id: string
  name: string
  carry: string
}

export function profileRows(player: Player): ProfileRow[] {
  return player.club_order
    .filter((id) => id in player.clubs)
    .map((id) => ({ id, name: clubDisplayName(id), carry: `${Math.round(toYards(player.clubs[id].mu_c))} yd` }))
}

export function Profile({ onBack }: { onBack: () => void }) {
  const player = useStore((s) => s.player)
  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <header className="flex flex-col gap-2 pt-8 pb-5">
          <h1 style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>Your bag</h1>
          <p className="text-body text-ink-2">How far each club carries on average. The caddie plans every shot from these.</p>
        </header>
        {player ? (
          <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line pr-1">
            {profileRows(player).map((row) => (
              <li key={row.id} className="flex h-14 items-center justify-between border-b border-line">
                <span className="text-body text-ink">{row.name}</span>
                <span className="num text-body font-semibold text-ink">{row.carry}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex-1 text-body text-ink-2" role="status">
            Loading your bag
          </p>
        )}
        <div className="py-4">
          <button type="button" className="flex h-14 w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    </main>
  )
}
