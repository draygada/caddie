/**
 * The home page (part 21): the first screen, every time. Two cards, one per posture in
 * docs/design.md section 1; picking one opens the setup step, which asks for the starting
 * hole and the tees. They are asked here because the hole screen cannot change them. The
 * Start tap is also the user gesture iOS Safari needs before it hands out a position.
 */
import { useEffect, useState } from 'react'

import type { HoleBundle, Meta } from '../lib/types'
import { type HoleId, roundToday, type Screen, useStore } from '../store'
import { distanceToPinM, toYards } from './CaddiePanel'
import { Profile } from './Profile'

/** The Caddie mark (part 24), served from public/. */
export const HOME_LOGO = '/icons/logo.png'

export const HOME_TAGLINE = 'The caddie in your pocket'

/** The three home buttons, top to bottom (part 25). */
export const HOME_BUTTONS = ['Play course', 'Simulate', 'Profile'] as const

/** The only course there is; shown on the setup step, not a choice. */
export const COURSE_NAME = 'Stanford Golf Course'

export const MODES_ON_HOME: { screen: Exclude<Screen, 'home'>; where: string; title: string; body: string }[] = [
  {
    screen: 'play',
    where: 'On the course',
    title: 'Play course',
    body: 'Follows you as you walk and keeps your score. Asks for your location.',
  },
  {
    screen: 'simulate',
    where: 'At a desk',
    title: 'Simulate',
    body: 'Put the ball anywhere on a hole. See the best club and aim from there, then play the hole out.',
  },
]

/** Shown on the Play setup step when today already has a score or a recorded shot. */
export const RESUME_NOTE = 'You have a round from today. Continue keeps its score; Start over sets it back to zero.'

/** "342 yd": the hole from this tee. */
export function teeYards(meta: Meta, tee: string): string {
  const xy = meta.tees[tee] ?? meta.tee_xy
  return `${Math.round(toYards(distanceToPinM(meta, { x: xy[0], y: xy[1] })))} yd`
}

/** The round: the only holes the app offers. */
export const SETUP_HOLES: HoleId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]

export function teeLabel(tee: string): string {
  return tee.charAt(0).toUpperCase() + tee.slice(1)
}

/** Why Start is disabled, or null when the chosen hole is loaded and ready. */
export function startBlocked(bundle: HoleBundle | null, hole: HoleId, error: string | null): string | null {
  if (error) return `Hole ${hole} is not ready yet`
  // The solver writes `meta.hole` as a string ("11"), so compare as text.
  if (!bundle || String(bundle.meta.hole) !== String(hole)) return `Loading hole ${hole}`
  return null
}

const SEGMENT = 'flex h-14 min-w-0 flex-1 items-center justify-center rounded-lg text-body font-medium transition-colors'
const ON = 'bg-ink text-surface'
const OFF = 'border border-line bg-surface-2 text-ink'

function Choice<T extends string | number>({
  label,
  options,
  value,
  onPick,
  render,
  sub,
  grid,
}: {
  label: string
  options: readonly T[]
  value: T
  onPick: (v: T) => void
  render?: (v: T) => string
  /** A second, smaller line under each option. */
  sub?: (v: T) => string
  /** Part 33: six to a row and 44 px tall, for the eighteen holes. */
  grid?: boolean
}) {
  const id = `setup-${label.replace(/\s+/g, '-')}`
  return (
    <div className="flex flex-col gap-2">
      <span className="label" id={id}>
        {label}
      </span>
      <div className={grid ? 'grid grid-cols-6 gap-2' : 'flex gap-2'} role="radiogroup" aria-labelledby={id}>
        {options.map((o) => (
          <button
            key={String(o)}
            type="button"
            role="radio"
            aria-checked={o === value}
            className={`num ${SEGMENT} flex-col ${sub ? 'h-16' : ''} ${grid ? '!h-11' : ''} ${o === value ? ON : OFF}`}
            onClick={() => onPick(o)}
          >
            {render ? render(o) : String(o)}
            {sub && <span className={`text-caption font-normal ${o === value ? 'opacity-80' : 'text-ink-2'}`}>{sub(o)}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

export interface HomeProps {
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  /** The bundle load error for the selected hole, if any. */
  error: string | null
}

export function Home({ theme, onToggleTheme, error }: HomeProps) {
  const setScreen = useStore((s) => s.setScreen)
  const hole = useStore((s) => s.hole)
  const tee = useStore((s) => s.tee)
  const bundle = useStore((s) => s.bundle)
  const setHole = useStore((s) => s.setHole)
  const setTee = useStore((s) => s.setTee)
  const [picked, setPicked] = useState<Exclude<Screen, 'home'> | null>(null)
  const [profile, setProfile] = useState(false)
  const logs = useStore((s) => s.logs)
  const scoreFix = useStore((s) => s.scoreFix)
  const startOver = useStore((s) => s.startOver)

  // The round is SETUP_HOLES: entering setup from anything else starts on its first hole.
  useEffect(() => {
    if (picked && !SETUP_HOLES.includes(hole)) setHole(SETUP_HOLES[0])
  }, [picked, hole, setHole])

  if (profile) return <Profile onBack={() => setProfile(false)} />

  const mode = MODES_ON_HOME.find((m) => m.screen === picked)
  if (picked && mode) {
    const blocked = startBlocked(bundle, hole, error)
    const meta = !blocked && bundle ? bundle.meta : null
    // Only Play keeps a score, so only Play can have a round to pick up.
    const resume = picked === 'play' && roundToday({ logs, scoreFix })
    return (
      <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink">
        <div className="mx-auto flex h-full w-full max-w-md flex-col">
          <header className="flex flex-1 flex-col justify-center gap-2 py-6">
            <h1 style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>{mode.title}</h1>
            <p className="max-w-[34ch] text-body text-ink-2">{mode.body}</p>
          </header>
          <div className="flex flex-col gap-5 pb-6">
            {meta ? (
              <Choice label="Tees" options={Object.keys(meta.tees)} value={tee} onPick={setTee} render={teeLabel} sub={(t) => teeYards(meta, t)} />
            ) : (
              <p className={`text-body ${error ? 'text-bad' : 'text-ink-2'}`} role="status">
                {blocked}
              </p>
            )}
            <Choice label="Start at hole" options={SETUP_HOLES} value={hole} onPick={setHole} grid />
            <div className="flex flex-col gap-2">
              <span className="label">Course</span>
              <div className="flex h-14 items-center justify-between rounded-lg border border-line px-4 text-body text-ink-2" data-testid="course">
                {COURSE_NAME}
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="The only course">
                  <rect x="5" y="11" width="14" height="9" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
              </div>
            </div>
            {resume && (
              <p className="text-caption text-ink-2" role="status" data-testid="resume-note">
                {RESUME_NOTE}
              </p>
            )}
            <div className="flex gap-2 pt-2">
              <button type="button" className={`${SEGMENT} ${OFF} ${resume ? 'max-w-[72px]' : 'max-w-[112px]'}`} onClick={() => setPicked(null)}>
                Back
              </button>
              {resume && (
                <button
                  type="button"
                  disabled={blocked !== null}
                  className={`${SEGMENT} ${OFF} disabled:opacity-40`}
                  onClick={() => {
                    startOver()
                    setScreen(picked)
                  }}
                  data-testid="start-over"
                >
                  Start over
                </button>
              )}
              <button
                type="button"
                disabled={blocked !== null}
                className={`${SEGMENT} bg-rec font-semibold text-rec-ink disabled:opacity-40`}
                onClick={() => setScreen(picked)}
              >
                {resume ? 'Continue' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      </main>
    )
  }

  const HOME_BUTTON = 'flex h-14 w-full items-center justify-center rounded-xl text-body font-semibold transition-colors'
  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <div className="flex justify-end pt-3">
          <button
            type="button"
            className="flex h-12 w-12 items-center justify-center rounded-full text-ink-2 transition-colors hover:text-ink"
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={onToggleTheme}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {theme === 'dark' ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </>
              ) : (
                <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
              )}
            </svg>
          </button>
        </div>
        <header className="flex flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
          <img src={HOME_LOGO} alt="" width={112} height={112} className="h-28 w-28" />
          <h1 className="sr-only">Caddie</h1>
          <p className="text-ink" style={{ fontSize: '22px', fontWeight: 600, lineHeight: 1.25 }}>
            {HOME_TAGLINE}
          </p>
        </header>
        <nav className="flex flex-col gap-3 pb-10" aria-label="Choose what to do">
          <button type="button" className={`${HOME_BUTTON} bg-ink text-surface`} onClick={() => setPicked('play')}>
            {HOME_BUTTONS[0]}
          </button>
          <button type="button" className={`${HOME_BUTTON} border border-line bg-surface-2 text-ink`} onClick={() => setPicked('simulate')}>
            {HOME_BUTTONS[1]}
          </button>
          <button type="button" className={`${HOME_BUTTON} border border-line bg-surface-2 text-ink`} onClick={() => setProfile(true)}>
            {HOME_BUTTONS[2]}
          </button>
        </nav>
      </div>
    </main>
  )
}
