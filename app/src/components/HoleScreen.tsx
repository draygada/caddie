/**
 * The hole screen in one of its two modes (part 21). Simulate is the desk: put the ball
 * anywhere, play it out. Play is the course: GPS on, shots logged. There is no top bar: the
 * hole and the tees are chosen on the setup step and shown read-only in the bottom panel, so
 * neither can change in the middle of a hole. `panelParts` is the single place that says
 * which controls each mode carries.
 */
import { useEffect, useState } from 'react'

import { useGps } from '../hooks/useGps'
import type { Meta } from '../lib/types'
import { type HoleId, type Screen, simScore, useStore } from '../store'
import { BagScreen } from './BagScreen'
import { CaddieBox } from './CaddieBox'
import { CaddiePanel, distanceToPinM, toYards } from './CaddiePanel'
import { ClubPicker } from './ClubPicker'
import { GpsNotice, GpsStatusText } from './GpsBadge'
import { HoleMap } from './HoleMap'
import { HolePill } from './HolePill'
import { SETUP_HOLES, teeLabel } from './Home'
import { PlayDetails } from './PlayDetails'
import { GpsRow, PlaySheet } from './PlaySheet'
import { penaltyNotice, replayLabel, SimDetails } from './SimDetails'
import { ErrorMessage } from './ui/error-message'

export type HoleMode = Exclude<Screen, 'home'>

export interface PanelParts {
  /** Hit, finish and undo buttons, and the logged shots on the map. */
  logger: boolean
  /** "Use my course shots" and the export button. */
  learn: boolean
  playItOut: boolean
  /** The GPS watch, the accuracy circle and the status line. */
  gps: boolean
  /** Part 25: a map button shows or hides the shot spread, which starts hidden. */
  spreadToggle: boolean
  /** Part 26: the circle around the best places to aim. */
  landingZone: boolean
  /** Part 29: the lines of the shots hit in Simulate. */
  simTrail: boolean
}

export function panelParts(screen: HoleMode): PanelParts {
  return screen === 'play'
    ? { logger: true, learn: true, playItOut: false, gps: true, spreadToggle: true, landingZone: true, simTrail: false }
    : { logger: false, learn: false, playItOut: false, gps: false, spreadToggle: true, landingZone: true, simTrail: true }
}

/** What the panel says before there is a ball. */
export const EMPTY_BALL_TEXT: Record<HoleMode, string> = {
  simulate: 'Tap the map to place the ball',
  play: 'Finding you. Tap the map to place the ball yourself.',
}

/** "Hole 11 · Par 4 · 342 yd · Black tees": what the top bar used to carry, read-only. */
export function holeLine(meta: Meta, tee: string): string {
  const xy = meta.tees[tee] ?? meta.tee_xy
  const yd = Math.round(toYards(distanceToPinM(meta, { x: xy[0], y: xy[1] })))
  return `Hole ${meta.hole} · Par ${meta.par} · ${yd} yd · ${teeLabel(tee)} tees`
}

/** The hole after this one in the round, or null on the last (or on a hole outside the round). */
export function nextHole(hole: HoleId): HoleId | null {
  const i = SETUP_HOLES.indexOf(hole)
  return i >= 0 ? (SETUP_HOLES[i + 1] ?? null) : null
}

/** The hole before this one in the round, or null on the first. */
export function prevHole(hole: HoleId): HoleId | null {
  const i = SETUP_HOLES.indexOf(hole)
  return i > 0 ? SETUP_HOLES[i - 1] : null
}

const PLAIN_BUTTON = 'flex h-12 flex-1 items-center justify-center rounded-lg border border-line bg-surface-2 px-3 text-body text-ink'
/** The answers under the out of bounds notice (part 29): 44 px tall, side by side. */
const RELIEF_BUTTON = 'flex h-11 flex-1 items-center justify-center rounded-lg border border-line bg-surface px-3 text-body font-medium text-ink active:opacity-80'

export interface HoleScreenProps {
  screen: HoleMode
  error: string | null
}

export function HoleScreen({ screen, error }: HoleScreenProps) {
  const hole = useStore((s) => s.hole)
  const tee = useStore((s) => s.tee)
  const bundle = useStore((s) => s.bundle)
  const setHole = useStore((s) => s.setHole)
  const setScreen = useStore((s) => s.setScreen)
  const parts = panelParts(screen)
  // GPS is on for as long as the Play screen is; leaving it stops the watch.
  const [attempt, setAttempt] = useState(0)
  useGps(parts.gps, attempt)
  const next = nextHole(hole)
  const [bagOpen, setBagOpen] = useState(false)
  // Part 29: Simulate is the Play screen without the course.
  const [pickerOpen, setPickerOpen] = useState(false)
  const ball = useStore((s) => s.ball)
  const score = useStore((s) => simScore(s))
  const putts = useStore((s) => s.sim.putts)
  const simHit = useStore((s) => s.simHit)
  const lastShot = useStore((s) => s.sim.shots[s.sim.shots.length - 1])
  const relief = useStore((s) => s.sim.relief)
  const simRelief = useStore((s) => s.simRelief)
  const penalty = penaltyNotice(lastShot, relief)
  const simReset = useStore((s) => s.simReset)
  // There is no GPS to place the ball: it starts on the selected tee.
  useEffect(() => {
    if (screen === 'simulate' && bundle && String(bundle.meta.hole) === String(hole) && !ball) simReset()
  }, [screen, bundle, hole, ball, simReset])

  const notice = (
    <>
      {error && (
        <p className="text-body text-bad" role="alert">
          Hole {hole} is not ready yet.
        </p>
      )}
      {parts.gps && <GpsNotice onRetry={() => setAttempt((n) => n + 1)} />}
    </>
  )
  const footer = (
    <div className="flex gap-2">
      {next !== null && (
        <button type="button" className={PLAIN_BUTTON} onClick={() => setHole(next)}>
          Next hole
        </button>
      )}
      <button type="button" className={PLAIN_BUTTON} onClick={() => setScreen('home')}>
        End round
      </button>
    </div>
  )
  // Part 25: Play is the map with a hole pill above and one thin bar below.
  if (screen === 'play') {
    return (
      <div className="relative h-full bg-surface text-ink">
        <HoleMap bundle={bundle} tee={tee} parts={parts} />
        <div className="pointer-events-none absolute inset-x-2 top-0 z-20 flex justify-center"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 8px)' }}>
          <HolePill prev={prevHole(hole)} next={next} aside={<CaddieBox />} />
        </div>
        <PlaySheet
            onMark={() => setBagOpen(true)}
            notice={
              <>
                {error && (
                  <p className="text-caption text-bad" role="alert">
                    Hole {hole} is not ready yet.
                  </p>
                )}
                <GpsRow onRetry={() => setAttempt((n) => n + 1)} />
              </>
            }
          >
            {({ open }) => <PlayDetails open={open} onEnd={() => setScreen('home')} />}
        </PlaySheet>
        {bagOpen && <BagScreen onClose={() => setBagOpen(false)} />}
      </div>
    )
  }

  if (screen === 'simulate') {
    return (
      <div className="relative h-full bg-surface text-ink">
        <HoleMap bundle={bundle} tee={tee} parts={parts} />
        <div className="pointer-events-none absolute inset-x-2 top-0 z-20 flex justify-center"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 8px)' }}>
          <HolePill prev={prevHole(hole)} next={next} aside={<CaddieBox />} />
        </div>
        <PlaySheet
          onMark={() => undefined}
          sim={{
            score,
            putts,
            hasNext: next !== null,
            onClub: () => setPickerOpen(true),
            onAction: () => (putts === null ? simHit() : next !== null ? setHole(next) : simReset()),
          }}
          notice={
            <>
              {error && (
                <p className="text-caption text-bad" role="alert">
                  Hole {hole} is not ready yet.
                </p>
              )}
              {penalty && (
                <ErrorMessage title={penalty.title} message={penalty.message}>
                  {penalty.relief === 'choose' && lastShot && (
                    <>
                      <button type="button" className={RELIEF_BUTTON} onClick={() => simRelief('replay')} data-testid="relief-replay">
                        {replayLabel(lastShot)}
                      </button>
                      <button type="button" className={RELIEF_BUTTON} onClick={() => simRelief('drop')} data-testid="relief-drop">
                        Drop
                      </button>
                    </>
                  )}
                  {penalty.relief === 'drop' && (
                    <button type="button" className={RELIEF_BUTTON} onClick={() => simRelief('back')} data-testid="relief-back">
                      Back
                    </button>
                  )}
                </ErrorMessage>
              )}
            </>
          }
        >
          {({ open }) => <SimDetails open={open} onHome={() => setScreen('home')} onNext={next !== null ? () => setHole(next) : null} />}
        </PlaySheet>
        {pickerOpen && <ClubPicker onClose={() => setPickerOpen(false)} />}
      </div>
    )
  }

  const panel = (
    <CaddiePanel
      parts={parts}
      emptyText={EMPTY_BALL_TEXT[screen]}
      info={bundle ? holeLine(bundle.meta, tee) : `Hole ${hole}`}
      notice={notice}
      footer={footer}
    />
  )

  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <main className="relative min-h-0 flex-1 md:flex">
        <div className="relative h-full min-w-0 flex-1">
          <HoleMap bundle={bundle} tee={tee} parts={parts} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 md:hidden">{panel}</div>
        </div>
        <div className="hidden h-full md:block">{panel}</div>
      </main>
      {parts.gps && (
        <div className="num flex h-6 items-center gap-3 border-t border-line bg-surface px-4 text-caption text-ink-2" role="status">
          <GpsStatusText />
        </div>
      )}
    </div>
  )
}
