/**
 * The profile (part 25): the player's bag, each club with its average carry. Part 34 adds
 * where each number came from, and the way back into the setup flow.
 */
import { useState } from 'react'

import { clubDisplayName } from '../lib/tokens'
import type { Profile as PlayerProfile } from '../lib/profile'
import type { Player } from '../lib/types'
import { useAccount } from '../lib/cloud'
import { useStore } from '../store'
import { Account } from './Account'
import { toYards } from './CaddiePanel'
import { Onboarding, type Step } from './Onboarding'

export interface ProfileRow {
  id: string
  name: string
  carry: string
  /** Part 34: Typical player, Estimated or You entered. */
  tag: string
}

export function profileRows(player: Player, profile: PlayerProfile | null = null): ProfileRow[] {
  const tag = (id: string) => (!profile ? 'Typical player' : id in profile.carries_m ? 'You entered' : 'Estimated')
  return player.club_order
    .filter((id) => id in player.clubs)
    .map((id) => ({ id, name: clubDisplayName(id), carry: `${Math.round(toYards(player.clubs[id].mu_c))} yd`, tag: tag(id) }))
}

export function Profile({ onBack }: { onBack: () => void }) {
  const player = useStore((s) => s.player)
  const profile = useStore((s) => s.profile)
  const [setup, setSetup] = useState<Step | null>(null)
  // Part 35: the account screen, offered only when this build has a project configured.
  const accounts = useAccount((s) => s.configured)
  const email = useAccount((s) => s.email)
  const [account, setAccount] = useState(false)
  if (account) return <Account onBack={() => setAccount(false)} />
  if (setup) return <Onboarding key={setup} start={setup} onDone={() => setSetup(null)} onCancel={() => setSetup(null)} />
  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <header className="flex flex-col gap-2 pt-8 pb-5">
          <h1 style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>Your bag</h1>
          <p className="text-body text-ink-2">How far each club carries on average. The caddie plans every shot from these.</p>
        </header>
        {player ? (
          <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line pr-1">
            {profileRows(player, profile).map((row) => (
              <li key={row.id} className="flex h-14 items-center justify-between border-b border-line">
                <span className="flex flex-col">
                  <span className="text-body text-ink">{row.name}</span>
                  <span className="text-caption text-ink-2">{row.tag}</span>
                </span>
                <span className="num text-body font-semibold text-ink">{row.carry}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex-1 text-body text-ink-2" role="status">
            Loading your bag
          </p>
        )}
        <div className="flex flex-col gap-2 py-4">
          <div className="flex gap-2">
            <button type="button" className="flex h-14 flex-1 items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={() => setSetup('bag')}>
              Edit distances
            </button>
            <button type="button" className="flex h-14 flex-1 items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={() => setSetup('welcome')}>
              Redo setup
            </button>
          </div>
          {accounts && (
            <button type="button" className="flex h-14 w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={() => setAccount(true)}>
              {email ? 'Account' : 'Sign in to back up'}
            </button>
          )}
          <button type="button" className="flex h-14 w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    </main>
  )
}
