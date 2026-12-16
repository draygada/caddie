/**
 * Onboarding (part 36 slice 6): welcome, clubs, carries, import (skippable), review (only after
 * an import), done. What the golfer enters lives in the store's `onboarding` draft, saved after
 * every change, and becomes their bag only at Done, so a half filled bag never changes the
 * player the caddie plans with. Meters in the store, yards on screen.
 *
 * Not here yet: the review screen (slice 7; see `ReviewStep`), and the routing from Home and
 * App.tsx (slice 8), which calls `openOnboarding` and renders this when `onboarding` is set.
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { type Bag, type BagEntry, OFFERED_CLUBS, setCarry, setDriver, SW_PARTIALS, toggleClub } from '../lib/bag'
import { addShots, readStmax, type StmaxResult } from '../lib/stmax'
import { clubDisplayName } from '../lib/tokens'
import { type OnboardingStep, useStore } from '../store'
import { toYards } from './CaddiePanel'

/** M per yard, the inverse of `toYards`. */
const M_PER_YD = 0.9144

export const ONBOARDING_STEPS: readonly OnboardingStep[] = ['welcome', 'clubs', 'carries', 'import', 'review', 'done']

/** The step after `step`; review is shown only when a file was read. Null after the last. */
export function nextStep(step: OnboardingStep, hasImport: boolean): OnboardingStep | null {
  switch (step) {
    case 'welcome':
      return 'clubs'
    case 'clubs':
      return 'carries'
    case 'carries':
      return 'import'
    case 'import':
      return hasImport ? 'review' : 'done'
    case 'review':
      return 'done'
    case 'done':
      return null
  }
}

/** The step before `step`; null on Welcome. Review and Done go back to Import. */
export function prevStep(step: OnboardingStep): OnboardingStep | null {
  switch (step) {
    case 'welcome':
      return null
    case 'clubs':
      return 'welcome'
    case 'carries':
      return 'clubs'
    case 'import':
      return 'carries'
    case 'review':
    case 'done':
      return 'import'
  }
}

/** How full the progress bar is on each step, 0 to 1. */
export function stepProgress(step: OnboardingStep): number {
  return ONBOARDING_STEPS.indexOf(step) / (ONBOARDING_STEPS.length - 1)
}

/** Which way the old step leaves: forward slides left, back slides right. */
export function slideDirection(from: OnboardingStep, to: OnboardingStep): 'left' | 'right' | 'none' {
  const d = ONBOARDING_STEPS.indexOf(to) - ONBOARDING_STEPS.indexOf(from)
  return d > 0 ? 'left' : d < 0 ? 'right' : 'none'
}

const isPartial = (club: string): boolean => (SW_PARTIALS as readonly string[]).includes(club)

/** The clubs the golfer ticked, in bag order, without the SW partials they never see. */
export function tickedRows(bag: Bag): BagEntry[] {
  return bag.clubs.filter((e) => !isPartial(e.club))
}

export function clubsMessage(bag: Bag): string | null {
  return tickedRows(bag).length === 0 ? 'Tick at least one club.' : null
}

/** A typed carry in yards as a number, or null when it is blank, not a number, or not above zero. */
function yardsFromText(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'))
  return text.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null
}

/** A carry in meters as whole yards for an input, or '' when there is none. */
export function yardsText(meters: number | null): string {
  return meters === null ? '' : String(Math.round(toYards(meters)))
}

/**
 * Apply yards typed into a club's input. The driver re-prefills every club still prefilled;
 * any other club becomes typed. Text that is not a carry above zero leaves the bag as it was.
 */
export function applyCarryText(bag: Bag, club: string, text: string, now: string = new Date().toISOString()): Bag {
  const yd = yardsFromText(text)
  if (yd === null || !bag.clubs.some((e) => e.club === club)) return bag
  const m = yd * M_PER_YD
  return club === 'driver' ? setDriver(bag, m, now) : setCarry(bag, club, m, now)
}

/**
 * Why Next is blocked on the carries step, or null. `texts` holds what is in the inputs the
 * golfer has touched; a touched input that is blank or not above zero blocks even when the bag
 * still has an older carry for that club.
 */
export function carriesMessage(bag: Bag, texts: Readonly<Record<string, string>>): string | null {
  const rows = tickedRows(bag)
  if (rows.length === 0) return 'Tick at least one club.'
  for (const e of rows) {
    const text = texts[e.club]
    const ok = text !== undefined ? yardsFromText(text) !== null : e.carry_m !== null && e.carry_m > 0
    if (!ok) return `Add a carry for ${clubDisplayName(e.club).toLowerCase()}.`
  }
  return null
}

/** The note beside a carry: "typed", "from driver", or "from 48 shots". */
export function carrySourceLabel(entry: BagEntry, bag: Bag): string {
  const n = bag.shots.filter((s) => s.club === entry.club).length
  if (n > 0) return `from ${n} ${n === 1 ? 'shot' : 'shots'}`
  if (entry.source === 'typed') return 'typed'
  return entry.carry_m === null ? 'needs a carry' : 'from driver'
}

export const UNREADABLE_MESSAGE = "We can't read this file yet. Send it to us and we'll add it."
export const EMPTY_FILE_MESSAGE = 'No shots in this file.'

type ReadFile = Extract<StmaxResult, { kind: 'read' }>

const PRIMARY = 'flex h-14 w-full items-center justify-center rounded-lg bg-ink text-body font-semibold text-surface'
const SECONDARY = 'flex h-12 w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-body font-medium text-ink'

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Slides its step in from the side in 250 ms with ease-out; instant under reduced motion. */
function Slide({ dir, children }: { dir: 'left' | 'right' | 'none'; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || dir === 'none' || reducedMotion()) return
    el.style.transition = 'none'
    el.style.transform = `translateX(${dir === 'left' ? 32 : -32}px)`
    el.style.opacity = '0'
    void el.offsetWidth // commit the start position before the transition begins
    el.style.transition = 'transform 250ms cubic-bezier(0.16, 1, 0.3, 1), opacity 250ms ease-out'
    el.style.transform = 'none'
    el.style.opacity = '1'
  }, [dir])
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      {children}
    </div>
  )
}

/** The step title; takes focus when its step appears so a screen reader starts there. */
function Title({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <h1 ref={ref} tabIndex={-1} className="text-big text-ink outline-none">
      {children}
    </h1>
  )
}

function Body({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-body text-ink-2">{children}</p>
}

function Message({ text }: { text: string | null }) {
  return (
    <p role="alert" className="min-h-6 text-body text-bad">
      {text ?? ''}
    </p>
  )
}

function ClubsStep({ bag, onChange }: { bag: Bag; onChange: (b: Bag) => void }) {
  return (
    <>
      <Title>Which clubs do you carry?</Title>
      <Body>Tick each club in your bag.</Body>
      <div className="mt-5 grid grid-cols-2 gap-2" role="group" aria-label="Clubs in your bag">
        {OFFERED_CLUBS.map((club) => {
          const on = bag.clubs.some((e) => e.club === club)
          return (
            <button
              key={club}
              type="button"
              aria-pressed={on}
              className={`flex h-14 items-center justify-center gap-2 rounded-lg text-body font-medium ${on ? 'bg-ink text-surface' : 'border border-line bg-surface-2 text-ink'}`}
              onClick={() => onChange(toggleClub(bag, club))}
            >
              {on && <span aria-hidden="true">✓</span>}
              {clubDisplayName(club)}
            </button>
          )
        })}
      </div>
    </>
  )
}

function CarriesStep({ bag, texts, onType }: { bag: Bag; texts: Record<string, string>; onType: (club: string, text: string) => void }) {
  return (
    <>
      <Title>How far does each club carry?</Title>
      <Body>Yards in the air, on a normal swing. Type your driver first and the rest fill in; change any you know.</Body>
      <ul className="mt-5 min-h-0 flex-1 overflow-y-auto border-t border-line">
        {tickedRows(bag).map((e) => {
          const id = `carry-${e.club}`
          return (
            <li key={e.club} className="flex min-h-[72px] items-center justify-between gap-3 border-b border-line py-2">
              <label htmlFor={id} className="flex min-w-0 flex-col">
                <span className="text-body text-ink">{clubDisplayName(e.club)}</span>
                <span id={`${id}-source`} className="text-caption text-ink-2">
                  {carrySourceLabel(e, bag)}
                </span>
              </label>
              <span className="flex items-center gap-2">
                <input
                  id={id}
                  type="text"
                  inputMode="decimal"
                  aria-describedby={`${id}-source`}
                  className="num h-14 w-24 rounded-lg border border-line bg-surface-2 px-3 text-right text-body text-ink"
                  value={texts[e.club] ?? yardsText(e.carry_m)}
                  onChange={(ev) => onType(e.club, ev.target.value)}
                />
                <span className="text-caption text-ink-2">yd</span>
              </span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function ImportStep({ error, onFile }: { error: string | null; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Title>Import your shots</Title>
      <Body>Optional. If you have an STMax export, pick the file and the caddie learns from your real shots. The file stays on your phone.</Body>
      <div className="mt-5">
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          tabIndex={-1}
          aria-label="STMax export file"
          onChange={(ev) => {
            const file = ev.target.files?.[0]
            if (file) onFile(file)
            ev.target.value = '' // so picking the same file again still fires
          }}
        />
        <button type="button" className={SECONDARY} onClick={() => input.current?.click()}>
          Choose a file
        </button>
      </div>
      <Message text={error} />
    </>
  )
}

/**
 * The review screen's place (slice 7 replaces this function with `ImportReview`: club matching,
 * skipped rows by reason, Add and Cancel). Until then it adds the shots whose club name matched
 * a club in the bag and drops the rest.
 */
function ReviewStep({ file, bag, onAdd, onCancel }: { file: ReadFile; bag: Bag; onAdd: (shots: ReadFile['groups'][number]['shots']) => void; onCancel: () => void }) {
  const usable = file.groups.filter((g) => g.club !== null && bag.clubs.some((e) => e.club === g.club))
  const shots = usable.flatMap((g) => g.shots)
  return (
    <>
      <Title>Your shots</Title>
      <Body>{`Read ${shots.length} ${shots.length === 1 ? 'shot' : 'shots'} from ${usable.length} ${usable.length === 1 ? 'club' : 'clubs'} in your bag.`}</Body>
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <button type="button" className={PRIMARY} onClick={() => onAdd(shots)}>
          Add to my bag
        </button>
        <button type="button" className={SECONDARY} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  )
}

export function Onboarding() {
  const onboarding = useStore((s) => s.onboarding)
  const setStep = useStore((s) => s.setOnboardingStep)
  const setDraft = useStore((s) => s.setOnboardingDraft)
  const finish = useStore((s) => s.finishOnboarding)
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<ReadFile | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const [dir, setDir] = useState<'left' | 'right' | 'none'>('none')

  if (!onboarding) return null
  const { draft } = onboarding
  // A reload loses the file that was being reviewed, so review resumes at Import.
  const step: OnboardingStep = onboarding.step === 'review' && !pending ? 'import' : onboarding.step

  const go = (to: OnboardingStep | null) => {
    if (!to) return
    setDir(slideDirection(step, to))
    setTried(false)
    setStep(to)
  }
  const prev = prevStep(step)

  const message = step === 'clubs' ? clubsMessage(draft) : step === 'carries' ? carriesMessage(draft, texts) : null
  const next = () => {
    if (message) return setTried(true)
    go(nextStep(step, false))
  }

  const type = (club: string, text: string) => {
    const bag = applyCarryText(draft, club, text)
    // Editing the driver re-prefills the other clubs, so drop what was typed into those.
    const refilled = new Set(bag.clubs.filter((e) => e.source === 'prefilled' && e.club !== club).map((e) => e.club))
    setTexts((t) => Object.fromEntries(Object.entries({ ...t, [club]: text }).filter(([c]) => !refilled.has(c))))
    if (bag !== draft) setDraft(bag)
  }

  const readFile = async (file: File) => {
    const result = readStmax(await file.text())
    if (result.kind === 'unreadable') return setImportError(UNREADABLE_MESSAGE)
    if (result.groups.every((g) => g.shots.length === 0)) return setImportError(EMPTY_FILE_MESSAGE)
    setImportError(null)
    setPending(result)
    go('review')
  }

  const doneRows = tickedRows(draft).length
  return (
    <main className="safe-top safe-bottom flex h-full flex-col bg-surface px-5 text-ink">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        <div className="flex h-14 items-center gap-3 pt-2">
          {prev ? (
            <button type="button" className="flex h-12 min-w-12 items-center justify-center rounded-lg px-2 text-body font-medium text-ink" onClick={() => go(prev)}>
              Back
            </button>
          ) : (
            <span className="h-12 w-0" aria-hidden="true" />
          )}
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(stepProgress(step) * 100)}
            className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full rounded-full bg-ink" style={{ width: `${stepProgress(step) * 100}%`, transition: 'width 250ms cubic-bezier(0.16, 1, 0.3, 1)' }} />
          </div>
        </div>
        <Slide key={step} dir={dir}>
          <div className="flex min-h-0 flex-1 flex-col pt-6">
            {step === 'welcome' && (
              <>
                <Title>Set up your bag</Title>
                <Body>Tell the caddie which clubs you carry and how far each one goes. It takes about a minute.</Body>
              </>
            )}
            {step === 'clubs' && <ClubsStep bag={draft} onChange={setDraft} />}
            {step === 'carries' && <CarriesStep bag={draft} texts={texts} onType={type} />}
            {step === 'import' && <ImportStep error={importError} onFile={(f) => void readFile(f)} />}
            {step === 'review' && pending && (
              <ReviewStep
                file={pending}
                bag={draft}
                onAdd={(shots) => {
                  setDraft(addShots(draft, shots).bag)
                  setPending(null)
                  go('done')
                }}
                onCancel={() => {
                  setPending(null)
                  go('import')
                }}
              />
            )}
            {step === 'done' && (
              <>
                <Title>You are set</Title>
                <Body>{`${doneRows} ${doneRows === 1 ? 'club' : 'clubs'} in your bag. The caddie now plans every shot with them.`}</Body>
              </>
            )}
          </div>
        </Slide>
        {step !== 'review' && (
          <div className="flex flex-col gap-1 pt-3 pb-4">
            {tried && <Message text={message} />}
            {step === 'done' ? (
              <button type="button" className={PRIMARY} onClick={finish}>
                Go to Home
              </button>
            ) : (
              <button type="button" className={PRIMARY} onClick={next}>
                {step === 'welcome' ? 'Get started' : step === 'import' ? 'Skip for now' : 'Next'}
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
