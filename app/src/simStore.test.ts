import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { expectedPutts } from './lib/shot'
import { readToyBundle, toyPlayerDoc } from './lib/toyFiles'
import { initialState, simDone, simScore, useStore } from './store'

// The toy hole: 10 x 10 cells of 5 m, the pin at (27.5, 47.5), greens in rows 8 and 9,
// water across row 7 on the left, out of bounds down column 9. The toy club carries 25 m.
const TEE = { x: 27.5, y: 2.5 }

beforeEach(() =>
  useStore.setState({ ...initialState, screen: 'simulate', bundle: readToyBundle(), player: toyPlayerDoc(), ball: TEE }),
)
afterEach(() => useStore.setState(initialState))

const sim = () => useStore.getState().sim
const state = () => useStore.getState()

describe('simHit (part 29)', () => {
  it('plays one shot with the club and aim in force, moves the ball there and adds a stroke', () => {
    state().simHit(7)
    const [shot] = sim().shots
    expect(sim().shots).toHaveLength(1)
    expect(shot.from).toEqual(TEE)
    expect(shot.club).toBe('test7i')
    expect(shot.lie).toBe(2)
    expect(state().ball).not.toEqual(TEE)
    if (!shot.penalty) expect(state().ball).toEqual(shot.to)
    expect(simScore(state())).toBe(shot.penalty ? 2 : 1)
  })

  it('the same seed gives the same shot, another seed another', () => {
    state().simHit(7)
    const first = sim().shots[0].to
    state().simReset()
    state().simHit(7)
    expect(sim().shots[0].to).toEqual(first)
    state().simReset()
    state().simHit(8)
    expect(sim().shots[0].to).not.toEqual(first)
  })

  it('hands the target and the club back to the caddie after the shot', () => {
    state().setTarget({ x: 20, y: 20 })
    state().setAimClub('test7i')
    state().simHit(7)
    expect(state().target).toBeNull()
    expect(state().aimClub).toBeNull()
  })

  it('a penalty costs two, is drawn to where the ball went in, and the next shot is from the drop', () => {
    // Aim hard right, into the out of bounds column, until a shot goes in.
    let shot = null
    for (let seed = 1; seed < 40 && !shot; seed++) {
      state().simReset()
      state().setTarget({ x: 47.5, y: 20 })
      state().simHit(seed)
      if (sim().shots[0].penalty) shot = sim().shots[0]
    }
    if (!shot) throw new Error('no seed put the ball out of bounds')
    expect(shot.endLie).toBe(7)
    expect(simScore(state())).toBe(2)
    expect(state().ball).not.toEqual(shot.to)
    const b = readToyBundle()
    const at = state().ball
    if (!at) throw new Error('no ball')
    expect(b.lie[Math.floor(at.y / 5) * 10 + Math.floor(at.x / 5)]).not.toBe(7)
  })

  it('a shot that finishes on the green ends the hole with the expected putts for the distance left, and nothing more is hit', () => {
    // From 25 m short, straight at the pin, until a shot stays on the green.
    let done = false
    for (let seed = 1; seed < 40 && !done; seed++) {
      useStore.setState({ ball: { x: 27.5, y: 20 }, sim: { shots: [], putts: null } })
      state().simHit(seed)
      done = simDone(state())
    }
    expect(done).toBe(true)
    const putts = sim().putts
    const end = sim().shots[0].to
    const player = state().player
    if (!player) throw new Error('no player')
    expect(putts).toBeCloseTo(expectedPutts(player, Math.hypot(27.5 - end.x, 47.5 - end.y)), 9)
    expect(simScore(state())).toBeCloseTo(1 + (putts ?? 0), 9)
    const before = sim()
    state().simHit(99)
    expect(sim()).toBe(before)
  })

  it('does nothing without a ball', () => {
    useStore.setState({ ball: null })
    state().simHit(7)
    expect(sim().shots).toEqual([])
  })

  it('never writes to the shot log, which the caddie learns from', () => {
    const before = state().logs
    state().simHit(7)
    state().simHit(8)
    expect(state().logs).toBe(before)
  })
})

describe('simUndo, simReset and leaving the hole (part 29)', () => {
  it('undo puts the ball back where the last shot was hit from and takes its stroke off', () => {
    state().simHit(7)
    const afterOne = state().ball
    state().simHit(8)
    state().simUndo()
    expect(sim().shots).toHaveLength(1)
    expect(state().ball).toEqual(afterOne)
    state().simUndo()
    expect(sim().shots).toEqual([])
    expect(state().ball).toEqual(TEE)
    expect(simScore(state())).toBe(0)
    state().simUndo() // nothing left: a no-op
    expect(state().ball).toEqual(TEE)
  })

  it('undo reopens a finished hole', () => {
    useStore.setState({ sim: { shots: [{ from: TEE, to: { x: 27.5, y: 42.5 }, club: 'test7i', lie: 2, endLie: 5, penalty: false }], putts: 2 }, ball: { x: 27.5, y: 42.5 } })
    expect(simDone(state())).toBe(true)
    state().simUndo()
    expect(simDone(state())).toBe(false)
    expect(sim().putts).toBeNull()
  })

  it('reset goes back to the selected tee with no shots', () => {
    state().simHit(7)
    state().simReset()
    expect(sim()).toEqual({ shots: [], putts: null })
    const tee = readToyBundle().meta.tees[state().tee] ?? readToyBundle().meta.tee_xy
    expect(state().ball).toEqual({ x: tee[0], y: tee[1] })
  })

  it('changing hole or leaving the screen clears the shots', () => {
    state().simHit(7)
    state().setHole(11)
    expect(sim().shots).toEqual([])
    state().simHit(7)
    state().setScreen('home')
    expect(sim().shots).toEqual([])
  })
})
