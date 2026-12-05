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

  it('out of bounds costs two, is drawn to where the ball went out, and the next shot is from the same spot', () => {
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
    // Out of bounds is stroke and distance: the next shot is from where this one was hit.
    expect(state().ball).toEqual(TEE)
    expect(shot.from).toEqual(TEE)
  })

  it('a shot that finishes on the green ends the hole with the expected putts for the distance left, and nothing more is hit', () => {
    // From 25 m short, straight at the pin, until a shot stays on the green.
    let done = false
    for (let seed = 1; seed < 40 && !done; seed++) {
      useStore.setState({ ball: { x: 27.5, y: 20 }, sim: { shots: [], putts: null, relief: null } })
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
    useStore.setState({ sim: { shots: [{ from: TEE, to: { x: 27.5, y: 42.5 }, club: 'test7i', lie: 2, endLie: 5, penalty: false }], putts: 2, relief: null }, ball: { x: 27.5, y: 42.5 } })
    expect(simDone(state())).toBe(true)
    state().simUndo()
    expect(simDone(state())).toBe(false)
    expect(sim().putts).toBeNull()
  })

  it('reset goes back to the selected tee with no shots', () => {
    state().simHit(7)
    state().simReset()
    expect(sim()).toEqual({ shots: [], putts: null, relief: null })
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

describe('out of bounds choice (part 29 slice 6)', () => {
  /** Hit from the tee hard right until a shot goes out of bounds. */
  function hitOut() {
    for (let seed = 1; seed < 40; seed++) {
      state().simReset()
      state().setTarget({ x: 47.5, y: 20 })
      state().simHit(seed)
      if (sim().shots[0].penalty) return
    }
    throw new Error('no seed put the ball out of bounds')
  }
  /** Hit from the tee at the pin until a shot stays in play short of the green. */
  function hitClean() {
    for (let seed = 1; seed < 40; seed++) {
      state().simReset()
      state().simHit(seed)
      if (!sim().shots[0].penalty && !simDone(state())) return
    }
    throw new Error('no seed kept the ball in play')
  }
  const ROUGH_OR_FAIRWAY = { x: 12.5, y: 12.5 }

  it('out of bounds opens the choice with the ball back where it was hit from', () => {
    hitOut()
    expect(sim().relief).toBe('choose')
    expect(state().ball).toEqual(TEE)
  })

  it('replay closes the choice and leaves the ball', () => {
    hitOut()
    state().simRelief('replay')
    expect(sim().relief).toBeNull()
    expect(state().ball).toEqual(TEE)
    expect(simScore(state())).toBe(2)
  })

  it('drop then a tap on the course moves the ball there with no extra stroke', () => {
    hitOut()
    state().simRelief('drop')
    expect(sim().relief).toBe('drop')
    state().simDrop(ROUGH_OR_FAIRWAY)
    expect(state().ball).toEqual(ROUGH_OR_FAIRWAY)
    expect(sim().relief).toBeNull()
    expect(simScore(state())).toBe(2)
    expect(state().target).toBeNull()
  })

  it('a drop off the course, in the water or on the green is ignored', () => {
    hitOut()
    state().simRelief('drop')
    for (const p of [{ x: 47.5, y: 12.5 }, { x: 2.5, y: 37.5 }, { x: 27.5, y: 47.5 }, { x: -5, y: 5 }]) state().simDrop(p)
    expect(state().ball).toEqual(TEE)
    expect(sim().relief).toBe('drop')
  })

  it('back returns to the two buttons, and a drop is refused unless one is waiting', () => {
    hitOut()
    state().simDrop(ROUGH_OR_FAIRWAY)
    expect(state().ball).toEqual(TEE)
    state().simRelief('drop')
    state().simRelief('back')
    expect(sim().relief).toBe('choose')
  })

  it('hit does nothing while a drop is waiting, and replays from the same spot before a choice', () => {
    hitOut()
    state().simRelief('drop')
    state().simHit(3)
    expect(sim().shots).toHaveLength(1)
    state().simRelief('back')
    state().simHit(3)
    expect(sim().shots).toHaveLength(2)
    expect(sim().shots[1].from).toEqual(TEE)
  })

  it('undo closes the choice', () => {
    hitOut()
    state().simUndo()
    expect(sim().relief).toBeNull()
    expect(sim().shots).toHaveLength(0)
  })

  it('calling the last shot out of bounds adds a stroke, moves the ball back and opens the choice', () => {
    hitClean()
    expect(simScore(state())).toBe(1)
    state().simOut()
    const [shot] = sim().shots
    expect(shot.penalty).toBe(true)
    expect(shot.endLie).toBe(7)
    expect(simScore(state())).toBe(2)
    expect(state().ball).toEqual(TEE)
    expect(sim().relief).toBe('choose')
  })

  it('a shot cannot be called out with no shots, after a penalty, or on a finished hole', () => {
    state().simOut()
    expect(sim().shots).toHaveLength(0)
    hitOut()
    state().simRelief('replay')
    state().simOut()
    expect(simScore(state())).toBe(2)
    useStore.setState({ sim: { ...sim(), shots: [{ ...sim().shots[0], penalty: false, endLie: 5 }], putts: 2 } })
    state().simOut()
    expect(sim().shots[0].penalty).toBe(false)
  })
})
