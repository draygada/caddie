/**
 * Part 34: the first-run flow. Five steps turn a few typed answers into the player's own
 * profile; every optional answer can be skipped and every club can be typed over on the bag
 * step. The pure helpers at the top carry the rules and are what the tests cover.
 */
import { useEffect, useState } from 'react'

import { ANCHOR_CLUBS, CARRY_RANGE_YD, carryWarnings, estimateCarries, HANDICAP_RANGE, type Profile, type Spread } from '../lib/profile'
import { clubDisplayName } from '../lib/tokens'
import type { Player } from '../lib/types'
import { useStore } from '../store'
import { toYards } from './CaddiePanel'

export const STEPS = ['welcome', 'about', 'distances', 'bag', 'done'] as const
export type Step = (typeof STEPS)[number]

const M_PER_YD = 0.9144
const DRAFT_KEY = 'caddie.onboarding'

export function handicapError(text: string): string | null {
  const t = text.trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= HANDICAP_RANGE[0] && n <= HANDICAP_RANGE[1]
    ? null
    : `Enter a handicap from ${HANDICAP_RANGE[0]} to ${HANDICAP_RANGE[1]}, or leave it empty`
}

export function carryError(text: string): string | null {
  const t = text.trim()
  const n = Number(t)
  if (t === '' || !Number.isFinite(n)) return 'Enter a distance in yards'
  return n >= CARRY_RANGE_YD[0] && n <= CARRY_RANGE_YD[1] ? null : `Enter ${CARRY_RANGE_YD[0]} to ${CARRY_RANGE_YD[1]} yards`
}

/** The valid typed fields, in meters. Empty and bad fields are left to the estimate. */
export function carriesFromText(text: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, t] of Object.entries(text)) if (carryError(t) === null) out[id] = Number(t.trim()) * M_PER_YD
  return out
}

export interface BagRow {
  id: string
  name: string
  yards: number
  source: 'entered' | 'estimated'
  tag: string
}

export function bagRows(base: Player, carries_m: Record<string, number>): BagRow[] {
  const all = estimateCarries(base, carries_m)
  return base.club_order
    .filter((id) => id in all)
    .map((id) => {
      const entered = id in carries_m
      return { id, name: clubDisplayName(id), yards: Math.round(toYards(all[id])), source: entered ? 'entered' : 'estimated', tag: entered ? 'You entered' : 'Estimated' }
    })
}

export function doneLine(base: Player, carries_m: Record<string, number>): string {
  const rows = bagRows(base, carries_m)
  const entered = rows.filter((r) => r.source === 'entered').length
  if (entered === 0) return `All ${rows.length} clubs are estimates from a typical player.`
  return `${entered} ${entered === 1 ? 'club' : 'clubs'} entered, ${rows.length - entered} estimated from ${entered === 1 ? 'it' : 'them'}.`
}

interface Draft {
  step: Step
  handicap: string
  spread: Spread
  /** Typed carries in yards, as text, by club id. */
  carries: Record<string, string>
}

function yardsText(m: number): string {
  return String(Math.round(toYards(m)))
}

function draftFrom(base: Player, profile: Profile | null, step: Step): Draft {
  const carries: Record<string, string> = {}
  if (profile) for (const [id, m] of Object.entries(profile.carries_m)) carries[id] = yardsText(m)
  else for (const id of ANCHOR_CLUBS) if (id in base.clubs) carries[id] = yardsText(base.clubs[id].mu_c)
  return { step, handicap: profile?.handicap != null ? String(profile.handicap) : '', spread: profile?.spread ?? 'average', carries }
}

function readDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    const d = raw ? (JSON.parse(raw) as Draft) : null
    return d && STEPS.includes(d.step) ? d : null
  } catch {
    return null
  }
}

function writeDraft(d: Draft | null): void {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* private mode: the flow still works for this visit */
  }
}

const SPREADS: { id: Spread; label: string; sub: string }[] = [
  { id: 'tight', label: 'Tight', sub: 'Most shots finish close together' },
  { id: 'average', label: 'Average', sub: 'A typical spread' },
  { id: 'wide', label: 'Wide', sub: 'Misses go a long way' },
]

const PRIMARY = 'flex h-14 min-w-0 flex-1 items-center justify-center rounded-lg bg-rec text-body font-semibold text-rec-ink transition-colors disabled:opacity-40'
const PLAIN = 'flex h-14 items-center justify-center rounded-lg border border-line bg-surface-2 px-5 text-body font-medium text-ink transition-colors'
const INPUT_BASE = 'num rounded-lg border bg-surface-2 px-3 text-right text-body text-ink'
const INPUT = `${INPUT_BASE} h-14 w-28 font-semibold`

function NumberField({
  id,
  label,
  value,
  error,
  suffix,
  placeholder,
  onChange,
}: {
  id: string
  label: string
  value: string
  error: string | null
  suffix?: string
  placeholder?: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-body text-ink">
          {label}
        </label>
        <span className="flex items-center gap-2">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            className={`${INPUT} ${error ? 'border-bad' : 'border-line'}`}
            value={value}
            placeholder={placeholder}
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
          {suffix && <span className="w-6 text-caption text-ink-2">{suffix}</span>}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-right text-caption text-bad" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export interface OnboardingProps {
  /** `bag` opens on the bag step with the saved profile, for editing. */
  start?: Step
  /** Called once a profile (or the typical player) is in force. */
  onDone: () => void
  /** Shown as Cancel when the flow was opened from the Profile screen. */
  onCancel?: () => void
}

export function Onboarding({ start = 'welcome', onDone, onCancel }: OnboardingProps) {
  const base = useStore((s) => s.basePlayer)
  const profile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  // Opened from Profile it can be cancelled, and its draft is not kept across a reload.
  const firstRun = !onCancel
  const [draft, setDraft] = useState<Draft | null>(null)
  // A touched field shows its error; an untouched one waits for Next.
  const [pressed, setPressed] = useState(false)

  useEffect(() => {
    if (!base || draft) return
    // First run resumes a draft left by a reload; an edit or a redo starts from the saved profile.
    setDraft((firstRun && readDraft()) || draftFrom(base, profile, start))
  }, [base, draft, profile, start, firstRun])
  useEffect(() => {
    if (firstRun && draft && draft.step !== 'done') writeDraft(draft)
  }, [draft, firstRun])

  if (!base || !draft) return null
  const d = draft
  const patch = (p: Partial<Draft>) => setDraft({ ...d, ...p })
  const go = (step: Step) => {
    setPressed(false)
    patch({ step })
  }
  const carries_m = carriesFromText(d.carries)
  const hcpError = handicapError(d.handicap)
  const anchors = ANCHOR_CLUBS.filter((id) => id in base.clubs)
  const anchorErrors = Object.fromEntries(anchors.map((id) => [id, carryError(d.carries[id] ?? '')]))
  const warned = carryWarnings(base, carries_m)
  const i = STEPS.indexOf(d.step)

  const finish = () => {
    const h = d.handicap.trim()
    setProfile({ handicap: h === '' ? null : Number(h), spread: d.spread, carries_m })
    writeDraft(null)
    go('done')
  }
  const typical = () => {
    setProfile(null)
    writeDraft(null)
    onDone()
  }

  let title = ''
  let body = ''
  let content: React.ReactNode = null
  let actions: React.ReactNode = null

  if (d.step === 'welcome') {
    title = 'Set up your bag'
    body = 'Tell the caddie how far you hit three clubs. It takes about a minute and you will not hit a shot.'
    actions = (
      <div className="flex flex-col gap-3">
        <button type="button" className={PRIMARY} style={{ flex: 'none' }} onClick={() => go('about')}>
          Start
        </button>
        <button type="button" className={PLAIN} onClick={typical}>
          Use a typical player
        </button>
        {onCancel && (
          <button type="button" className="h-12 text-body text-ink-2" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    )
  } else if (d.step === 'about') {
    title = 'About you'
    body = 'Both answers are optional. You can change them later in Profile.'
    content = (
      <div className="flex flex-col gap-6">
        <NumberField id="ob-handicap" label="Handicap" value={d.handicap} placeholder="Optional" error={pressed || d.handicap.trim() !== '' ? hcpError : null} onChange={(v) => patch({ handicap: v })} />
        <div className="flex flex-col gap-2">
          <span className="label" id="ob-spread">
            Ball striking
          </span>
          <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="ob-spread">
            {SPREADS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={d.spread === s.id}
                className={`flex h-16 flex-col items-start justify-center rounded-lg px-4 text-left transition-colors ${d.spread === s.id ? 'bg-ink text-surface' : 'border border-line bg-surface-2 text-ink'}`}
                onClick={() => patch({ spread: s.id })}
              >
                <span className="text-body font-medium">{s.label}</span>
                <span className={`text-caption ${d.spread === s.id ? 'opacity-80' : 'text-ink-2'}`}>{s.sub}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    )
    actions = (
      <div className="flex gap-2">
        <button type="button" className={PLAIN} onClick={() => go('welcome')}>
          Back
        </button>
        <button type="button" className={PRIMARY} onClick={() => (hcpError ? setPressed(true) : go('distances'))}>
          Next
        </button>
      </div>
    )
  } else if (d.step === 'distances') {
    title = 'Three distances'
    body = 'How far each club carries in the air on a normal swing, in yards. A good guess is fine: the caddie corrects it from the shots you log.'
    const blocked = anchors.some((id) => anchorErrors[id] !== null)
    content = (
      <div className="flex flex-col gap-4">
        {anchors.map((id) => (
          <NumberField
            key={id}
            id={`ob-${id}`}
            label={clubDisplayName(id)}
            suffix="yd"
            value={d.carries[id] ?? ''}
            error={pressed || (d.carries[id] ?? '') !== '' ? anchorErrors[id] : null}
            onChange={(v) => patch({ carries: { ...d.carries, [id]: v } })}
          />
        ))}
        {warned.length > 0 && (
          <p className="text-caption text-ink-2" role="status">
            {clubDisplayName(warned[0])} is not shorter than the next longer club. Check the numbers, or carry on if that is right.
          </p>
        )}
      </div>
    )
    actions = (
      <div className="flex gap-2">
        <button type="button" className={PLAIN} onClick={() => go('about')}>
          Back
        </button>
        <button type="button" className={PRIMARY} onClick={() => (blocked ? setPressed(true) : go('bag'))}>
          Next
        </button>
      </div>
    )
  } else if (d.step === 'bag') {
    title = 'Your bag'
    body = 'The other clubs are estimated from yours. Type over any distance you know.'
    const rows = bagRows(base, carries_m)
    const bad = rows.some((r) => r.id in d.carries && d.carries[r.id].trim() !== '' && carryError(d.carries[r.id]) !== null)
    content = (
      <ul className="border-t border-line">
        {rows.map((r) => {
          const text = d.carries[r.id]
          const typed = text !== undefined && text.trim() !== ''
          const err = typed ? carryError(text) : null
          return (
            <li key={r.id} className="flex flex-col gap-1 border-b border-line py-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`ob-bag-${r.id}`} className="flex min-w-0 flex-col">
                  <span className="truncate text-body text-ink">{r.name}</span>
                  <span className="text-caption text-ink-2">{typed ? 'You entered' : 'Estimated'}</span>
                </label>
                <span className="flex items-center gap-2">
                  {typed && (
                    <button
                      type="button"
                      className="h-11 px-2 text-caption text-ink-2 underline"
                      aria-label={`Reset ${r.name} to the estimate`}
                      onClick={() => {
                        patch({ carries: Object.fromEntries(Object.entries(d.carries).filter(([id]) => id !== r.id)) })
                      }}
                    >
                      Reset
                    </button>
                  )}
                  <input
                    id={`ob-bag-${r.id}`}
                    inputMode="decimal"
                    autoComplete="off"
                    className={`${INPUT_BASE} h-11 w-20 ${err ? 'border-bad' : 'border-line'} ${typed ? 'font-semibold' : ''}`}
                    value={typed ? text : ''}
                    placeholder={String(r.yards)}
                    aria-invalid={err !== null}
                    onChange={(e) => patch({ carries: { ...d.carries, [r.id]: e.target.value } })}
                  />
                  <span className="w-6 text-caption text-ink-2">yd</span>
                </span>
              </div>
              {err && (
                <p className="text-right text-caption text-bad" role="alert">
                  {err}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    )
    actions = (
      <div className="flex gap-2">
        <button type="button" className={PLAIN} onClick={() => (onCancel && start === 'bag' ? onCancel() : go('distances'))}>
          {onCancel && start === 'bag' ? 'Cancel' : 'Back'}
        </button>
        <button type="button" className={PRIMARY} disabled={bad} onClick={finish}>
          Save
        </button>
      </div>
    )
  } else {
    title = 'You are set'
    body = doneLine(base, profile?.carries_m ?? {})
    content = (
      <ul className="flex flex-col gap-3 text-body text-ink-2">
        <li>The caddie keeps learning your distances from the shots you log in Play.</li>
        <li>Club and aim use your numbers for the next shot. What comes after that shot is still judged with a typical player.</li>
        <li>Your bag is saved on this phone only. Clearing the browser data removes it.</li>
      </ul>
    )
    actions = (
      <button type="button" className={PRIMARY} style={{ flex: 'none', width: '100%' }} onClick={onDone}>
        Done
      </button>
    )
  }

  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink" data-testid="onboarding" data-step={d.step}>
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <header className="flex flex-col gap-2 pt-8 pb-5">
          {d.step !== 'welcome' && d.step !== 'done' && (
            <p className="label" aria-label={`Step ${i} of 3`}>
              Step {i} of 3
            </p>
          )}
          <h1 style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>{title}</h1>
          <p className="max-w-[36ch] text-body text-ink-2">{body}</p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">{content}</div>
        <div className="py-4">{actions}</div>
      </div>
    </main>
  )
}
