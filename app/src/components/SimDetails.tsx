/**
 * The sheet body in Simulate (part 29): the score histogram and the reasons, as in Play, then
 * the shots hit so far with an undo, and the two ways out. Nothing here is saved.
 */
import type { Lie } from '../lib/types'
import { simDone, simScore, type SimRelief, type SimShot, useStore } from '../store'
import { chipText } from './AimPanel'
import { toYards } from './CaddiePanel'
import { FromHere, PLAIN, WhyThisShot } from './PlayDetails'

const WHERE: Record<Lie, string> = {
  0: 'out of bounds',
  1: 'tee',
  2: 'fairway',
  3: 'rough',
  4: 'bunker',
  5: 'green',
  6: 'water',
  7: 'out of bounds',
  8: 'trees',
}

/** "1. Driver, 219 yd, rough", with ", penalty" when it cost a stroke. */
export function simShotLine(shot: SimShot, index: number): string {
  const yd = Math.round(toYards(Math.hypot(shot.to.x - shot.from.x, shot.to.y - shot.from.y)))
  // The short club name: a partial wedge's full name has a distance in it, which reads as a second yardage.
  return `${index + 1}. ${chipText(shot.club)}, ${yd} yd, ${WHERE[shot.endLie]}${shot.penalty ? ', penalty' : ''}`
}

export interface PenaltyNotice {
  title: string
  message: string
  /** Which buttons go under it: the two choices, the way back from a drop, or none. */
  relief: SimRelief
}

/** What the notice above the bar says after a penalty stroke, or null. Out of bounds only while its choice is open. */
export function penaltyNotice(shot: SimShot | undefined, relief: SimRelief): PenaltyNotice | null {
  if (!shot?.penalty) return null
  if (shot.endLie === 6) return { title: 'In the water', message: 'One penalty stroke added. Your next shot is from the drop.', relief: null }
  if (relief === 'choose') return { title: 'Out of bounds', message: 'One penalty stroke added. Re-tee or take a drop.', relief }
  if (relief === 'drop') return { title: 'Take a drop', message: 'Tap the course where you are dropping.', relief }
  return null
}

/** The button that plays the shot again from the same spot: a re-tee when that spot was a tee. */
export function replayLabel(shot: SimShot): string {
  return shot.lie === 1 ? 'Re-tee' : 'Replay shot'
}

/** "20 ft from the pin, 1.9 putts expected": what the green adds to the score. */
export function puttLine(distanceM: number, putts: number): string {
  return `${Math.round(distanceM / 0.3048)} ft from the pin, ${putts.toFixed(1)} putts expected`
}

export function SimDetails({ open, onHome, onNext }: { open: boolean; onHome: () => void; onNext: (() => void) | null }) {
  const pin = useStore((s) => s.bundle?.meta.pin_xy ?? null)
  const shots = useStore((s) => s.sim.shots)
  const putts = useStore((s) => s.sim.putts)
  const score = useStore((s) => simScore(s))
  const done = useStore((s) => simDone(s))
  const simUndo = useStore((s) => s.simUndo)
  const simReset = useStore((s) => s.simReset)
  const simOut = useStore((s) => s.simOut)
  const last = shots[shots.length - 1]
  return (
    <>
      {done ? (
        <section aria-labelledby="holed" className="flex items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="holed" className="text-body font-semibold text-ink">
              On the green
            </h2>
            {last && pin && putts !== null && (
              <p className="num text-caption text-ink-2" data-testid="putt-line">
                {puttLine(Math.hypot(pin[0] - last.to.x, pin[1] - last.to.y), putts)}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end">
            <span className="label">Score</span>
            <span className="num text-ink" style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>
              {score.toFixed(1)}
            </span>
          </div>
        </section>
      ) : (
        <>
          <FromHere open={open} taken={score} />
          <WhyThisShot />
        </>
      )}
      {shots.length > 0 && (
        <section aria-labelledby="sim-shots" className="flex flex-col gap-2 border-t border-line pt-4" data-testid="sim-shots">
          <h2 id="sim-shots" className="text-body font-semibold text-ink">
            Shots so far
          </h2>
          <ol className="num flex flex-col gap-1 text-caption text-ink-2">
            {shots.map((shot, k) => (
              <li key={k}>{simShotLine(shot, k)}</li>
            ))}
            {putts !== null && <li>{putts.toFixed(1)} putts expected</li>}
          </ol>
          <button type="button" className={`${PLAIN} text-caption font-medium`} onClick={simUndo}>
            Undo last shot
          </button>
          {last && !last.penalty && !done && (
            <button type="button" className={`${PLAIN} text-caption font-medium`} onClick={simOut} data-testid="sim-out">
              Last shot was out of bounds
            </button>
          )}
        </section>
      )}
      {done && onNext && (
        <button
          type="button"
          className="flex h-14 items-center justify-center rounded-2xl bg-ink px-4 text-body font-semibold text-surface active:opacity-80"
          onClick={onNext}
          data-testid="sim-next"
        >
          Next hole
        </button>
      )}
      <section aria-label="Round" className="flex gap-2 border-t border-line pt-4">
        <button type="button" className={`${PLAIN} h-14 flex-1 font-medium`} onClick={simReset} data-testid="sim-reset">
          Start over
        </button>
        <button type="button" className={`${PLAIN} h-14 flex-1 font-medium`} onClick={onHome}>
          Back to home
        </button>
      </section>
    </>
  )
}
