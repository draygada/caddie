/**
 * The single Zustand store (shape fixed in app/CLAUDE.md). Other parts add fields only
 * where their part file says. `player` and `bundle` are written with `useStore.setState`
 * by the loader caller; the recommendation is derived in a subscriber, never in render.
 */
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { type Aim, resolveAim, TARGET_RESET_M } from './lib/aim'
import { lieAt, policyAt, valueNearest } from './lib/grid'
import { learnedPlayer, type Observation } from './lib/learn'
import { type ActionOutcome, actionOutcome, createRolloutWorker, RolloutClient, type RolloutResult } from './lib/rollout'
import { clearAim, pinBearingDeg } from './lib/shot'
import { type LoggedShot, logKey, toObservation } from './lib/shotLog'
import type { HoleBundle, Lie, Mode, Player, XY } from './lib/types'

export type HoleId = 10 | 11 | 12 | 'toy'
/** Part 21: the home page, or one of the two hole screens. Never persisted. */
export type Screen = 'home' | 'simulate' | 'play'

export interface Recommendation {
  club: string
  dir_deg: number
  expected_strokes: number
  baseline_pin_strokes?: number
  source: 'grid' | 'worker'
}

export interface Gps extends XY {
  accuracy_m: number
}

export interface State {
  screen: Screen
  hole: HoleId
  mode: Mode
  tee: string
  player: Player | null
  bundle: HoleBundle | null
  ball: XY | null
  lieOverride: Lie | null
  gps: Gps | null
  recommendation: Recommendation | null
  /** Part 22: where the player is aiming; null is the caddie's aim. */
  target: XY | null
  /** Part 22: the club the player chose; null picks it from the target distance. */
  aimClub: string | null
  /** Part 12: route ball and lie changes through the rollout worker (part 14 turns it on). */
  useWorker: boolean
  /** Part 15: the shot log, one list per round, keyed by `logKey(date, hole)`. Persisted. */
  logs: Record<string, LoggedShot[]>
  /** Part 15: plan with the player learned from the log. Persisted. */
  learn: boolean
  /** Part 25: the player's correction to the counted score, per round key. Persisted. */
  scoreFix: Record<string, number>
  setScreen: (s: Screen) => void
  setHole: (h: HoleId) => void
  setMode: (m: Mode) => void
  setTee: (name: string) => void
  setBall: (p: XY | null) => void
  setLieOverride: (l: Lie | null) => void
  setGps: (g: Gps | null) => void
  setRecommendation: (r: Recommendation | null) => void
  setUseWorker: (on: boolean) => void
  setTarget: (p: XY | null) => void
  setAimClub: (club: string | null) => void
  /** Back to the caddie's aim and club. */
  resetAim: () => void
  /** Record a shot from the ball with `club` (default: the recommended club); ends the open shot here. */
  hitShot: (club?: string, now?: number) => void
  /** Close the open shot at the ball: "Ball is here" (normal), "On the green", or a penalty. */
  finishShot: (outcome: 'normal' | 'green' | 'penalty', now?: number) => void
  /** Drag correction: move shot `index`'s end (and the next shot's start) to `p`, accuracy 0. */
  moveShotEnd: (key: string, index: number, p: XY) => void
  setShotClub: (club: string, now?: number) => void
  undoShot: (now?: number) => void
  /** Part 25: the ball is where the player stands; record the finished shot that got it there. */
  markBall: (club: string, penalty?: boolean, now?: number) => void
  /** Part 25: remove the last recorded shot; the one before it stays finished. */
  dropLastShot: (now?: number) => void
  /** Part 25: set the score for the hole being played; stored as a correction to the count. */
  setScore: (n: number, now?: number) => void
  /** Part 25: zero today's scores; today's shots move to an archived key and are still learned from. */
  startOver: (now?: number) => void
  clearLog: (key: string) => void
  setLearn: (on: boolean) => void
}

export const initialState = {
  screen: 'home' as Screen,
  hole: 'toy' as HoleId,
  mode: 'drop' as Mode,
  tee: 'black',
  player: null,
  bundle: null,
  ball: null,
  lieOverride: null,
  gps: null,
  recommendation: null,
  target: null as XY | null,
  aimClub: null as string | null,
  useWorker: false,
  logs: {} as Record<string, LoggedShot[]>,
  learn: false,
  scoreFix: {} as Record<string, number>,
}

export const LOG_STORAGE_KEY = 'caddie.log'

/** `localStorage` when there is one (the browser), else a store that forgets (node, private mode). */
function logStorage(): StateStorage {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* access denied */
  }
  return { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
}

/** The log of the round being played: today's date and the selected hole. */
export function activeLog(s: Pick<State, 'logs' | 'hole'>, now = Date.now()): LoggedShot[] {
  return s.logs[logKey(now, s.hole)] ?? EMPTY_LOG
}
const EMPTY_LOG: LoggedShot[] = []

/** Where the player is standing and how well that is known: the fix when the ball sits on it. */
function standing(s: State): { at: XY; acc: number; lie: Lie } | null {
  const { bundle, ball, gps } = s
  if (!bundle || !ball) return null
  const onFix = gps !== null && gps.x === ball.x && gps.y === ball.y
  return { at: { x: ball.x, y: ball.y }, acc: onFix ? gps.accuracy_m : 0, lie: s.lieOverride ?? lieAt(bundle, ball) }
}

function closed(shot: LoggedShot, here: { at: XY; acc: number; lie: Lie }, outcome: LoggedShot['outcome']): LoggedShot {
  return { ...shot, end: here.at, endAcc: here.acc, endLie: outcome === 'green' ? 5 : here.lie, outcome }
}

/** Strokes the log accounts for: one per shot, two for a shot that took a penalty. */
function countedStrokes(log: LoggedShot[]): number {
  return log.reduce((n, shot) => n + (shot.outcome === 'penalty' ? 2 : 1), 0)
}

/** Part 25: the score for the hole being played: counted strokes plus the player's correction. */
export function holeScore(s: Pick<State, 'logs' | 'hole' | 'scoreFix'>, now = Date.now()): number {
  const key = logKey(now, s.hole)
  return Math.max(0, countedStrokes(s.logs[key] ?? EMPTY_LOG) + (s.scoreFix[key] ?? 0))
}

/** "2026-11-17:" for the day of `now`: the prefix of every round key played that day. */
function dayPrefix(now: number): string {
  return logKey(now, '')
}

/** Part 25: true when today has a recorded shot or a typed score, on any hole. */
export function roundToday(s: Pick<State, 'logs' | 'scoreFix'>, now = Date.now()): boolean {
  const day = dayPrefix(now)
  const live = (key: string) => key.startsWith(day) && !key.includes('@')
  return Object.keys(s.logs).some((key) => live(key) && s.logs[key].length > 0) || Object.keys(s.scoreFix).some((key) => live(key) && s.scoreFix[key] !== 0)
}

/** Part 25: where the shot being marked started: the end of the last one, or the selected tee. */
export function markStart(s: Pick<State, 'logs' | 'hole' | 'bundle' | 'tee'>, now = Date.now()): { at: XY; acc: number; lie: Lie } | null {
  const { bundle } = s
  if (!bundle) return null
  const log = s.logs[logKey(now, s.hole)] ?? EMPTY_LOG
  const last = log[log.length - 1]
  if (last?.end) return { at: last.end, acc: last.endAcc ?? 0, lie: last.endLie ?? lieAt(bundle, last.end) }
  // An open shot from the old Hit flow starts where it was hit.
  if (last) return { at: last.start, acc: last.startAcc, lie: last.lie }
  const xy = bundle.meta.tees[s.tee] ?? bundle.meta.tee_xy
  return { at: { x: xy[0], y: xy[1] }, acc: 0, lie: 1 }
}

function sameXY(a: XY, b: readonly [number, number]): boolean {
  return a.x === b[0] && a.y === b[1]
}

/** Where the ball was when the player last touched the aim (part 22 staleness rule). */
let aimedFrom: XY | null = null

export const useStore = create<State>()(
  persist(
    (set, get) => ({
  ...initialState,
  // Part 25: on the course the caddie always plans with the shots marked there.
  setScreen: (screen) => set(screen === 'play' ? { screen, learn: true } : { screen }),
  setHole: (hole) => set({ hole }),
  setMode: (mode) => set({ mode }),
  setTee: (tee) => {
    const { bundle, ball } = get()
    const xy = bundle?.meta.tees[tee]
    if (!xy) {
      set({ tee })
      return
    }
    const onAnotherTee =
      ball !== null && Object.values(bundle.meta.tees).some((t) => sameXY(ball, t))
    const moveBall = ball === null || onAnotherTee
    set({ tee, ball: moveBall ? { x: xy[0], y: xy[1] } : ball })
  },
  setBall: (ball) => set({ ball }),
  setLieOverride: (lieOverride) => set({ lieOverride }),
  setGps: (gps) => set({ gps }),
  setRecommendation: (recommendation) => set({ recommendation }),
  setUseWorker: (useWorker) => set({ useWorker }),
  setTarget: (target) => {
    aimedFrom = get().ball
    set({ target })
  },
  setAimClub: (aimClub) => {
    aimedFrom = get().ball
    set({ aimClub })
  },
  resetAim: () => set({ target: null, aimClub: null }),
  hitShot: (club, now = Date.now()) => {
    const s = get()
    const here = standing(s)
    const rec = s.recommendation
    if (!here || !s.bundle || !rec) return
    const key = logKey(now, s.hole)
    const log = s.logs[key] ?? []
    const last = log[log.length - 1]
    const before = last && last.end === null ? [...log.slice(0, -1), closed(last, here, 'normal')] : log
    // Part 22: the shot is logged with the player's club and aim; recAimDeg keeps the caddie's.
    const aim = currentAim(s)
    const bearing = pinBearingDeg(s.bundle, here.at)
    const recAimDeg = bearing + rec.dir_deg
    const aimDeg = aim ? bearing + aim.dir_deg : recAimDeg
    const shot: LoggedShot = {
      start: here.at,
      end: null,
      startAcc: here.acc,
      endAcc: null,
      lie: here.lie,
      club: club ?? aim?.club ?? rec.club,
      aimDeg,
      recAimDeg,
      t: now,
      outcome: 'normal',
    }
    set({ logs: { ...s.logs, [key]: [...before, shot] } })
  },
  finishShot: (outcome, now = Date.now()) => {
    const s = get()
    const here = standing(s)
    const key = logKey(now, s.hole)
    const log = s.logs[key]
    const last = log?.[log.length - 1]
    if (!here || !log || !last || last.end !== null) return
    set({ logs: { ...s.logs, [key]: [...log.slice(0, -1), closed(last, here, outcome)] } })
  },
  moveShotEnd: (key, index, p) => {
    const { logs, bundle } = get()
    const log = logs[key]
    const shot = log?.[index]
    if (!log || !shot || shot.end === null) return
    const next = log.map((x, k) => {
      if (k === index) return { ...x, end: p, endAcc: 0, endLie: bundle ? lieAt(bundle, p) : x.endLie }
      if (k === index + 1) return { ...x, start: p, startAcc: 0 }
      return x
    })
    set({ logs: { ...logs, [key]: next } })
  },
  setShotClub: (club, now = Date.now()) => {
    const { logs, hole } = get()
    const key = logKey(now, hole)
    const log = logs[key]
    if (!log || log.length === 0) return
    set({ logs: { ...logs, [key]: [...log.slice(0, -1), { ...log[log.length - 1], club }] } })
  },
  undoShot: (now = Date.now()) => {
    const { logs, hole } = get()
    const key = logKey(now, hole)
    const log = logs[key]
    if (!log || log.length === 0) return
    const kept = log.slice(0, -1)
    const prev = kept[kept.length - 1]
    // The shot before ended where the removed one started: it is open again.
    if (prev && prev.outcome === 'normal') {
      const reopened: LoggedShot = { ...prev, end: null, endAcc: null }
      delete reopened.endLie
      kept[kept.length - 1] = reopened
    }
    set({ logs: { ...logs, [key]: kept } })
  },
  markBall: (club, penalty = false, now = Date.now()) => {
    const s = get()
    const here = standing(s)
    const from = markStart(s, now)
    if (!here || !from || !s.bundle) return
    const key = logKey(now, s.hole)
    const log = s.logs[key] ?? []
    const last = log[log.length - 1]
    const kept = last && last.end === null ? log.slice(0, -1) : log
    // The player is not asked for an aim: take the grid's from where the shot started.
    const rec = gridRecommendation(s.bundle, from.at, planningPlayer(s), from.lie)
    const aimDeg = pinBearingDeg(s.bundle, from.at) + (rec?.dir_deg ?? 0)
    const outcome: LoggedShot['outcome'] = penalty ? 'penalty' : here.lie === 5 ? 'green' : 'normal'
    const shot: LoggedShot = {
      start: from.at,
      end: here.at,
      startAcc: from.acc,
      endAcc: here.acc,
      lie: from.lie,
      club,
      aimDeg,
      recAimDeg: aimDeg,
      t: now,
      outcome,
      endLie: here.lie,
    }
    set({ logs: { ...s.logs, [key]: [...kept, shot] } })
  },
  dropLastShot: (now = Date.now()) => {
    const { logs, hole } = get()
    const key = logKey(now, hole)
    const log = logs[key]
    if (!log || log.length === 0) return
    set({ logs: { ...logs, [key]: log.slice(0, -1) } })
  },
  setScore: (n, now = Date.now()) => {
    const { logs, hole, scoreFix } = get()
    const key = logKey(now, hole)
    set({ scoreFix: { ...scoreFix, [key]: Math.max(0, Math.round(n)) - countedStrokes(logs[key] ?? EMPTY_LOG) } })
  },
  startOver: (now = Date.now()) => {
    const { logs, scoreFix } = get()
    const day = dayPrefix(now)
    const live = (key: string) => key.startsWith(day) && !key.includes('@')
    const nextLogs: Record<string, LoggedShot[]> = {}
    for (const [key, log] of Object.entries(logs)) {
      if (!live(key)) nextLogs[key] = log
      else if (log.length > 0) nextLogs[`${key}@${now}`] = log
    }
    set({ logs: nextLogs, scoreFix: Object.fromEntries(Object.entries(scoreFix).filter(([key]) => !live(key))) })
  },
  clearLog: (key) => {
    set({ logs: Object.fromEntries(Object.entries(get().logs).filter(([k]) => k !== key)) })
  },
  setLearn: (learn) => set({ learn }),
    }),
    {
      name: LOG_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(logStorage),
      // Only the log and the toggle outlive the tab; player.json is never written (part 15).
      partialize: (s) => ({ logs: s.logs, learn: s.learn, scoreFix: s.scoreFix }),
    },
  ),
)

// --- derived recommendation (M1: a direct grid lookup) -------------------------------------

/** Grid recommendation at `ball`, or null on terminal and out-of-grid cells. */
export function gridRecommendation(
  bundle: HoleBundle | null,
  ball: XY | null,
  player: Player | null = null,
  lie: Lie | null = null,
): Recommendation | null {
  if (!bundle || !ball) return null
  const policy = policyAt(bundle, ball)
  if (!policy) return null
  // Part 17: the grid's aim is for the cell centre; step off it if a tree blocks it from here.
  const dir_deg = player ? clearAim(bundle, player, ball, lie ?? lieAt(bundle, ball), policy.club, policy.dir_deg) : policy.dir_deg
  return {
    club: policy.club,
    dir_deg,
    expected_strokes: valueNearest(bundle, ball),
    source: 'grid',
  }
}

// --- part 12: the rollout worker -------------------------------------------------------------

/** What the store needs from `RolloutClient`; tests substitute an in-process fake. */
export interface RolloutClientLike {
  setBundle(bundle: HoleBundle): void
  recommend(player: Player, from: XY, lie: Lie, mode: Mode, m?: number, seed?: number): Promise<RolloutResult | null>
  terminate(): void
}

let rolloutClient: RolloutClientLike | null = null

/** Install (or remove with null) the worker client the subscriber posts to. */
export function setRolloutClient(client: RolloutClientLike | null): void {
  rolloutClient = client
}

// --- part 22: the player's aim goes stale -----------------------------------------------------

/** A new hole, or a ball more than `TARGET_RESET_M` from where the aim was set, clears the aim. */
useStore.subscribe((state, prev) => {
  if (state.target === null && state.aimClub === null) return
  const moved =
    state.ball !== prev.ball &&
    state.ball !== null &&
    aimedFrom !== null &&
    Math.hypot(state.ball.x - aimedFrom.x, state.ball.y - aimedFrom.y) > TARGET_RESET_M
  if (state.bundle !== prev.bundle || state.ball === null || moved) state.resetAim()
})

type AimInputs = Pick<State, 'bundle' | 'player' | 'ball' | 'lieOverride' | 'recommendation' | 'target' | 'aimClub' | 'mode'>

let aimMemo: { key: unknown[]; aim: Aim | null } | null = null
let outcomeMemo: { aim: Aim; key: unknown[]; outcome: ActionOutcome } | null = null

function sameKey(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

/**
 * The aim in force: the caddie's until the player moves the target or picks a club. Null
 * when there is no shot to aim (no ball, on the green, in a hazard). Memoised on its inputs,
 * so it is safe as a Zustand selector.
 */
export function currentAim(s: AimInputs): Aim | null {
  const key = [s.bundle, s.player, s.ball, s.lieOverride, s.recommendation, s.target, s.aimClub]
  if (aimMemo && sameKey(aimMemo.key, key)) return aimMemo.aim
  let aim: Aim | null = null
  const { bundle, player, ball, recommendation } = s
  if (bundle && player && ball && recommendation && recommendation.club in player.clubs) {
    const lie = s.lieOverride ?? lieAt(bundle, ball)
    if ((lie >= 1 && lie <= 4) || lie === 8) aim = resolveAim(bundle, player, ball, lie, recommendation, s.target, s.aimClub)
  }
  aimMemo = { key, aim }
  return aim
}

export const OUTCOME_DRAWS = 200

/** What is likely for the aim in force: 200 shots from the player's distribution. */
export function currentOutcome(s: AimInputs): ActionOutcome | null {
  const aim = currentAim(s)
  const { bundle, player, ball } = s
  if (!aim || !bundle || !player || !ball) return null
  const key = [bundle, player, ball, s.lieOverride, s.mode]
  if (outcomeMemo && outcomeMemo.aim === aim && sameKey(outcomeMemo.key, key)) return outcomeMemo.outcome
  const lie = s.lieOverride ?? lieAt(bundle, ball)
  const outcome = actionOutcome(bundle, player, ball, lie, aim.club, aim.dir_deg, s.mode, OUTCOME_DRAWS, 1)
  outcomeMemo = { aim, key, outcome }
  return outcome
}

let recMemo: { key: unknown[]; outcome: ActionOutcome | null } | null = null

/**
 * Part 26: what is likely for the caddie's own club and aim, whatever the player has done with
 * the target. The landing zone is drawn from this, so it stays put while the ring explores.
 */
export function recommendedOutcome(s: AimInputs): ActionOutcome | null {
  // With the aim untouched this is the outcome in force: reuse its 200 shots.
  const key = [s.bundle, s.player, s.ball, s.lieOverride, s.recommendation, s.mode]
  if (s.target === null && s.aimClub === null) {
    recMemo = { key, outcome: currentOutcome(s) }
    return recMemo.outcome
  }
  if (recMemo && sameKey(recMemo.key, key)) return recMemo.outcome
  const own = { ...s, target: null, aimClub: null }
  const { bundle, player, ball, recommendation } = s
  let outcome: ActionOutcome | null = null
  if (bundle && player && ball && recommendation && recommendation.club in player.clubs) {
    const lie = s.lieOverride ?? lieAt(bundle, ball)
    if ((lie >= 1 && lie <= 4) || lie === 8) {
      const aim = resolveAim(bundle, player, ball, lie, recommendation, own.target, own.aimClub)
      outcome = actionOutcome(bundle, player, ball, lie, aim.club, aim.dir_deg, s.mode, OUTCOME_DRAWS, 1)
    }
  }
  recMemo = { key, outcome }
  return outcome
}

let recAimMemo: { key: unknown[]; aim: Aim | null } | null = null

/** Part 26: the caddie's own club and aim, whatever the player has done with the target. */
export function recommendedAim(s: AimInputs): Aim | null {
  if (s.target === null && s.aimClub === null) return currentAim(s)
  const key = [s.bundle, s.player, s.ball, s.lieOverride, s.recommendation]
  if (recAimMemo && sameKey(recAimMemo.key, key)) return recAimMemo.aim
  let aim: Aim | null = null
  const { bundle, player, ball, recommendation } = s
  if (bundle && player && ball && recommendation && recommendation.club in player.clubs) {
    const lie = s.lieOverride ?? lieAt(bundle, ball)
    if ((lie >= 1 && lie <= 4) || lie === 8) aim = resolveAim(bundle, player, ball, lie, recommendation, null, null)
  }
  recAimMemo = { key, aim }
  return aim
}

// --- part 15: learning from the log ------------------------------------------------------------

/** Every learnable shot in the log, all rounds, oldest round first. Needs a bundle and a player. */
export function learnedObservations(s: Pick<State, 'logs' | 'bundle' | 'player'>): Observation[] {
  const { bundle, player } = s
  if (!bundle || !player) return []
  const out: Observation[] = []
  for (const key of Object.keys(s.logs).sort())
    for (const shot of s.logs[key]) {
      const o = toObservation(bundle, player, shot)
      if (o) out.push(o)
    }
  return out
}

let memo: { logs: State['logs']; player: Player; bundle: HoleBundle; learned: Player } | null = null

/**
 * The player the rollout plans with: the stored player, or with "Use my course shots" on,
 * the player learned from the log. Recomputed from the log, never stored.
 */
export function planningPlayer(s: Pick<State, 'logs' | 'bundle' | 'player' | 'learn'>): Player | null {
  const { player, bundle } = s
  if (!s.learn || !player || !bundle) return player
  if (!memo || memo.logs !== s.logs || memo.player !== player || memo.bundle !== bundle)
    memo = { logs: s.logs, player, bundle, learned: learnedPlayer(player, learnedObservations(s)) }
  return memo.learned
}

export const WORKER_DRAWS = 100

/**
 * Whenever ball, lieOverride or bundle changes: write the grid recommendation at once, and
 * when `useWorker` is on and a client is installed, post to the worker and replace it with
 * the worker's answer (`source: 'worker'`). Stale answers resolve null and are ignored.
 * Runs outside React render.
 */
useStore.subscribe((state, prev) => {
  if (
    state.ball === prev.ball &&
    state.lieOverride === prev.lieOverride &&
    state.bundle === prev.bundle &&
    state.useWorker === prev.useWorker &&
    state.learn === prev.learn &&
    (!state.learn || state.logs === prev.logs)
  )
    return
  const grid = gridRecommendation(state.bundle, state.ball, state.player, state.lieOverride)
  state.setRecommendation(grid)
  const { bundle, ball, mode } = state
  // Part 15: the grid was solved for the stored player, so a learned player needs the worker.
  const player = planningPlayer(state)
  if (!(state.useWorker || state.learn) || !rolloutClient || !bundle || !ball || !player || !grid) return
  const lie = state.lieOverride ?? lieAt(bundle, ball)
  if (lie < 1 || lie > 4) return
  rolloutClient.setBundle(bundle)
  rolloutClient
    .recommend(player, ball, lie, mode, WORKER_DRAWS, 1)
    .then((result) => {
      if (!result) return // superseded by a newer request
      const now = useStore.getState()
      if (now.ball !== ball || now.bundle !== bundle || now.lieOverride !== state.lieOverride) return
      now.setRecommendation({
        club: result.club,
        dir_deg: result.dir_deg,
        expected_strokes: result.expected_strokes,
        baseline_pin_strokes: result.baseline_pin_strokes,
        source: 'worker',
      })
    })
    .catch((e: unknown) => console.warn('rollout worker:', e))
})

// In the browser, install the real Web Worker. Tests and node have no `Worker`.
if (typeof Worker !== 'undefined') setRolloutClient(new RolloutClient(createRolloutWorker))
