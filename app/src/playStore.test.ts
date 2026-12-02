import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readToyBundle, toyPlayerDoc } from './lib/toyFiles'
import { activeLog, holeScore, initialState, learnedObservations, markStart, roundToday, useStore } from './store'

const T0 = new Date(2026, 10, 17, 9, 0, 0).getTime()
const log = () => activeLog(useStore.getState(), T0)
const score = () => holeScore(useStore.getState(), T0)

beforeEach(() => useStore.setState({ ...initialState, bundle: readToyBundle(), player: toyPlayerDoc() }))
afterEach(() => useStore.setState(initialState))

function tee() {
  const meta = readToyBundle().meta
  const xy = meta.tees[useStore.getState().tee] ?? meta.tee_xy
  return { x: xy[0], y: xy[1] }
}

describe('markBall (part 25)', () => {
  it('records the first shot from the tee to where the player stands, finished', () => {
    useStore.getState().setGps({ x: 22, y: 42, accuracy_m: 4 })
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    expect(log()).toHaveLength(1)
    const [shot] = log()
    expect(shot.start).toEqual(tee())
    expect(shot.startAcc).toBe(0)
    expect(shot.lie).toBe(1)
    expect(shot.end).toEqual({ x: 22, y: 42 })
    expect(shot.endAcc).toBe(4)
    expect(shot.club).toBe('test7i')
    expect(shot.aimDeg).toBe(shot.recAimDeg)
    expect(score()).toBe(1)
  })

  it('starts the next shot where the last one ended', () => {
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    expect(markStart(useStore.getState(), T0)?.at).toEqual({ x: 22, y: 42 })
    useStore.getState().setBall({ x: 27, y: 72 })
    useStore.getState().markBall('test7i', false, T0)
    expect(log()).toHaveLength(2)
    expect(log()[1].start).toEqual({ x: 22, y: 42 })
    expect(log()[1].end).toEqual({ x: 27, y: 72 })
    expect(score()).toBe(2)
  })

  it('counts a penalty shot as two strokes and marks it', () => {
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', true, T0)
    expect(log()[0].outcome).toBe('penalty')
    expect(score()).toBe(2)
  })

  it('does nothing without a position', () => {
    useStore.getState().markBall('test7i', false, T0)
    expect(log()).toHaveLength(0)
    expect(score()).toBe(0)
  })
})

describe('score (part 25)', () => {
  it('keeps a correction through the next mark, and never goes below zero', () => {
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    useStore.getState().setScore(3, T0) // two putts added by hand
    expect(score()).toBe(3)
    useStore.getState().setBall({ x: 27, y: 72 })
    useStore.getState().markBall('test7i', false, T0)
    expect(score()).toBe(4)
    useStore.getState().setScore(-2, T0)
    expect(score()).toBe(0)
  })

  it('undo removes one shot and leaves the one before it finished', () => {
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    useStore.getState().setBall({ x: 27, y: 72 })
    useStore.getState().markBall('test7i', false, T0)
    useStore.getState().dropLastShot(T0)
    expect(log()).toHaveLength(1)
    expect(log()[0].end).toEqual({ x: 22, y: 42 })
    expect(score()).toBe(1)
  })
})

describe('course learning (part 25)', () => {
  it('is turned on by entering Play, and left alone by Simulate', () => {
    expect(useStore.getState().learn).toBe(false)
    useStore.getState().setScreen('simulate')
    expect(useStore.getState().learn).toBe(false)
    useStore.getState().setScreen('play')
    expect(useStore.getState().learn).toBe(true)
  })
})

describe('starting over (part 25)', () => {
  it('knows whether a round from today exists', () => {
    expect(roundToday(useStore.getState(), T0)).toBe(false)
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    expect(roundToday(useStore.getState(), T0)).toBe(true)
    expect(roundToday(useStore.getState(), T0 + 24 * 3600 * 1000)).toBe(false)
  })

  it('counts a typed score alone as a round', () => {
    useStore.getState().setScore(4, T0)
    expect(roundToday(useStore.getState(), T0)).toBe(true)
  })

  it('zeroes today and keeps the old shots for learning', () => {
    useStore.getState().setBall({ x: 22, y: 42 })
    useStore.getState().markBall('test7i', false, T0)
    useStore.getState().setScore(5, T0)
    const learnedBefore = learnedObservations(useStore.getState()).length
    useStore.getState().startOver(T0 + 1000)
    expect(score()).toBe(0)
    expect(log()).toHaveLength(0)
    expect(roundToday(useStore.getState(), T0)).toBe(false)
    expect(Object.values(useStore.getState().logs).flat()).toHaveLength(1)
    expect(learnedObservations(useStore.getState()).length).toBe(learnedBefore)
    // the next mark starts from the tee again
    expect(markStart(useStore.getState(), T0)?.lie).toBe(1)
  })
})
