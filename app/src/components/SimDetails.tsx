/**
 * The sheet body in Simulate (part 29): the score histogram and the reasons, as in Play, then
 * the shots hit so far with an undo, and the two ways out. Nothing here is saved.
 */
import type { Lie } from '../lib/types'
import { simDone, simScore, type SimShot, useStore } from '../store'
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

export function SimDetails({ open, onHome }: { open: boolean; onHome: () => void }) {
  const shots = useStore((s) => s.sim.shots)
  const putts = useStore((s) => s.sim.putts)
  const score = useStore((s) => simScore(s))
  const done = useStore((s) => simDone(s))
  const simUndo = useStore((s) => s.simUndo)
  const simReset = useStore((s) => s.simReset)
  return (
    <>
      {done ? (
        <section aria-labelledby="holed" className="flex items-end justify-between gap-4">
          <h2 id="holed" className="text-body font-semibold text-ink">
            Holed out
          </h2>
          <div className="flex flex-col items-end">
            <span className="label">Score</span>
            <span className="num text-ink" style={{ fontSize: 'var(--text-big)', fontWeight: 600, lineHeight: 1.1 }}>
              {score}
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
            {putts !== null && <li>{putts === 1 ? '1 putt' : `${putts} putts`}</li>}
          </ol>
          <button type="button" className={`${PLAIN} text-caption font-medium`} onClick={simUndo}>
            Undo last shot
          </button>
        </section>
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
