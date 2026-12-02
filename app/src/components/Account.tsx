/**
 * Part 35: sign in to back up the bag and the shot log. Reached from Profile, and only when
 * this build has a project configured. Nothing here is needed to play.
 */
import { useState } from 'react'

import { activeClient, type SyncStatus, syncNow, useAccount } from '../lib/cloud'

export function emailError(text: string): string | null {
  const t = text.trim()
  if (t === '') return 'Enter your email'
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? null : 'That does not look like an email'
}

export function statusLine(status: SyncStatus, syncedAt: number | null, now = Date.now()): string {
  if (status === 'syncing') return 'Backing up'
  if (status === 'error') return 'Could not back up. It will try again.'
  if (syncedAt === null) return 'Not backed up yet'
  const min = Math.floor((now - syncedAt) / 60_000)
  if (min < 1) return 'Backed up just now'
  if (min < 60) return `Backed up ${min} ${min === 1 ? 'minute' : 'minutes'} ago`
  const h = Math.floor(min / 60)
  if (h < 24) return `Backed up ${h} ${h === 1 ? 'hour' : 'hours'} ago`
  return 'Backed up more than a day ago'
}

const PRIMARY = 'flex h-14 w-full items-center justify-center rounded-lg bg-rec text-body font-semibold text-rec-ink transition-colors disabled:opacity-40'
const PLAIN = 'flex h-14 w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink transition-colors disabled:opacity-40'

export function Account({ onBack }: { onBack: () => void }) {
  const email = useAccount((s) => s.email)
  const status = useAccount((s) => s.status)
  const syncedAt = useAccount((s) => s.syncedAt)
  const [typed, setTyped] = useState('')
  const [pressed, setPressed] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const err = emailError(typed)

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true)
    setFailed(null)
    try {
      await fn()
    } catch {
      setFailed(what)
    } finally {
      setBusy(false)
    }
  }
  const send = () => {
    setPressed(true)
    const client = activeClient()
    if (err || !client) return
    const to = typed.trim()
    void run('Could not send the link. Check your connection and try again.', async () => {
      await client.signIn(to, window.location.origin)
      setSentTo(to)
    })
  }

  let body: React.ReactNode
  if (email) {
    body = (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1 border-y border-line py-4">
          <span className="label">Signed in as</span>
          <span className="truncate text-body font-medium text-ink">{email}</span>
          <span className={`text-caption ${status === 'error' ? 'text-bad' : 'text-ink-2'}`} role="status">
            {statusLine(status, syncedAt)}
          </span>
        </div>
        {status === 'error' && (
          <button type="button" className={PLAIN} onClick={() => void syncNow()}>
            Try again now
          </button>
        )}
        <button type="button" className={PLAIN} disabled={busy} onClick={() => void run('Could not sign out. Try again.', () => activeClient()?.signOut() ?? Promise.resolve())}>
          Sign out
        </button>
        {confirmDelete ? (
          <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
            <p className="text-body text-ink">Delete your backup from the server? Your bag and shots stay on this phone.</p>
            <div className="flex gap-2">
              <button type="button" className={PLAIN} onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
              <button
                type="button"
                className={`${PLAIN} !border-bad !text-bad`}
                disabled={busy}
                onClick={() =>
                  void run('Could not delete the backup. Try again.', async () => {
                    const client = activeClient()
                    await client?.remove()
                    await client?.signOut()
                    setConfirmDelete(false)
                  })
                }
              >
                Delete backup
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="h-12 text-body text-ink-2 underline" onClick={() => setConfirmDelete(true)}>
            Delete my cloud data
          </button>
        )}
        <p className="text-caption text-ink-2">To remove the account itself, ask the person who runs this app.</p>
      </div>
    )
  } else if (sentTo) {
    body = (
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1 border-y border-line py-4" role="status">
          <span className="text-body font-medium text-ink">Check your email</span>
          <span className="text-body text-ink-2">A sign-in link is on its way to {sentTo}. Open it on this phone.</span>
        </div>
        <button
          type="button"
          className={PLAIN}
          onClick={() => {
            setSentTo(null)
            setPressed(false)
          }}
        >
          Use a different email
        </button>
      </div>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="account-email" className="label">
            Email
          </label>
          <input
            id="account-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            className={`h-14 rounded-lg border bg-surface-2 px-4 text-body text-ink ${pressed && err ? 'border-bad' : 'border-line'}`}
            value={typed}
            aria-invalid={pressed && err !== null}
            aria-describedby={pressed && err ? 'account-email-error' : undefined}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') send()
            }}
          />
          {pressed && err && (
            <p id="account-email-error" className="text-caption text-bad" role="alert">
              {err}
            </p>
          )}
        </div>
        <button type="button" className={PRIMARY} disabled={busy} onClick={send}>
          {busy ? 'Sending' : 'Send sign-in link'}
        </button>
        <p className="text-caption text-ink-2">
          No password. Signing in stores your bag and your logged shots, including where on the course each was hit, so they can be restored on another phone.
        </p>
      </div>
    )
  }

  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink" data-testid="account">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <header className="flex flex-col gap-2 pt-8 pb-5">
          <h1 style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>{email ? 'Your account' : 'Back up your bag'}</h1>
          <p className="max-w-[36ch] text-body text-ink-2">
            {email ? 'Your bag and shots are kept on this phone and backed up in the background.' : 'Sign in to keep your bag and shots if you change phones. The app works the same without it.'}
          </p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {body}
          {failed && (
            <p className="pt-4 text-body text-bad" role="alert">
              {failed}
            </p>
          )}
        </div>
        <div className="py-4">
          <button type="button" className={PLAIN} onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    </main>
  )
}
