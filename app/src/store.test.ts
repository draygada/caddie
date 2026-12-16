import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Bag, BagEntry } from './lib/bag'
import { policyAt, valueNearest } from './lib/grid'
import { testBundle } from './lib/testBundle'
import { readToyBundle, toyPlayerDoc } from './lib/toyFiles'
import type { RolloutResult } from './lib/rollout'
import type { HoleBundle, Lie, Player, XY } from './lib/types'
import { currentAim, gridRecommendation, initialState, LOG_STORAGE_KEY, migrateStored, planningPlayer, type RolloutClientLike, setRolloutClient, useStore } from './store'

beforeEach(() => useStore.setState(initialState))

describe('store shape', () => {
  it('starts with the fixed shape from app/CLAUDE.md', () => {
    const s = useStore.getState()
    expect(s.hole).toBe('toy')
    expect(s.mode).toBe('drop')
    expect(s.tee).toBe('black')
    expect(s.player).toBeNull()
    expect(s.bundle).toBeNull()
    expect(s.ball).toBeNull()
    expect(s.lieOverride).toBeNull()
    expect(s.gps).toBeNull()
    expect(s.recommendation).toBeNull()
    for (const a of [
      'setHole',
      'setMode',
      'setTee',
      'setBall',
      'setLieOverride',
      'setGps',
      'setRecommendation',
    ] as const)
      expect(typeof s[a]).toBe('function')
  })
})

describe('setBall', () => {
  it('updates ball and nothing else', () => {
    const before = useStore.getState()
    before.setBall({ x: 12, y: 47 })
    const after = useStore.getState()
    expect(after.ball).toEqual({ x: 12, y: 47 })
    for (const k of Object.keys(before) as (keyof typeof before)[]) {
      if (k === 'ball') continue
      expect(after[k]).toBe(before[k])
    }
  })

  it('accepts null', () => {
    useStore.getState().setBall({ x: 1, y: 1 })
    useStore.getState().setBall(null)
    expect(useStore.getState().ball).toBeNull()
  })
})

describe('simple setters', () => {
  it('setHole, setMode, setLieOverride, setGps, setRecommendation write their field', () => {
    const s = useStore.getState()
    s.setHole(11)
    s.setMode('replay')
    s.setLieOverride(3)
    s.setGps({ x: 1, y: 2, accuracy_m: 5 })
    s.setRecommendation({ club: '7i', dir_deg: 4, expected_strokes: 3.2, source: 'grid' })
    const t = useStore.getState()
    expect([t.hole, t.mode, t.lieOverride]).toEqual([11, 'replay', 3])
    expect(t.gps).toEqual({ x: 1, y: 2, accuracy_m: 5 })
    expect(t.recommendation?.club).toBe('7i')
  })
})

describe('setTee', () => {
  const bundle = readToyBundle()
  const tees: Record<string, [number, number]> = { black: [27.5, 2.5], white: [27.5, 12.5] }
  const two = { ...bundle, meta: { ...bundle.meta, tees } }

  it('sets the ball to the tee when the ball is null', () => {
    useStore.setState({ bundle: two, ball: null })
    useStore.getState().setTee('white')
    expect(useStore.getState().tee).toBe('white')
    expect(useStore.getState().ball).toEqual({ x: 27.5, y: 12.5 })
  })

  it('moves the ball when it sits on another tee', () => {
    useStore.setState({ bundle: two, ball: { x: 27.5, y: 2.5 }, tee: 'black' })
    useStore.getState().setTee('white')
    expect(useStore.getState().ball).toEqual({ x: 27.5, y: 12.5 })
  })

  it('leaves a ball that is elsewhere alone', () => {
    useStore.setState({ bundle: two, ball: { x: 10, y: 30 }, tee: 'black' })
    useStore.getState().setTee('white')
    expect(useStore.getState().ball).toEqual({ x: 10, y: 30 })
  })

  it('only records the name when there is no bundle', () => {
    useStore.getState().setTee('white')
    expect(useStore.getState().tee).toBe('white')
    expect(useStore.getState().ball).toBeNull()
  })

  it('keeps player and bundle as plain fields', () => {
    useStore.setState({ player: toyPlayerDoc(), bundle })
    expect(useStore.getState().player?.handicap).toBe(15)
    expect(useStore.getState().bundle?.meta.hole).toBe('toy')
  })
})

describe('derived recommendation (subscriber)', () => {
  const bundle = readToyBundle()
  const tee = { x: bundle.meta.tee_xy[0], y: bundle.meta.tee_xy[1] }

  it('writes a grid recommendation when the ball moves', () => {
    useStore.setState({ bundle })
    useStore.getState().setBall(tee)
    const r = useStore.getState().recommendation
    expect(r).not.toBeNull()
    expect(r?.source).toBe('grid')
    expect(r?.club).toBe('test7i')
    expect(r?.dir_deg).toBe(policyAt(bundle, tee)?.dir_deg)
    expect(r?.expected_strokes).toBe(valueNearest(bundle, tee))
    expect(Number.isFinite(r?.expected_strokes)).toBe(true)
  })

  it('is null on the green, off grid, and without a bundle or ball', () => {
    useStore.setState({ bundle })
    useStore.getState().setBall({ x: bundle.meta.pin_xy[0], y: bundle.meta.pin_xy[1] })
    expect(useStore.getState().recommendation).toBeNull()
    useStore.getState().setBall({ x: 47.5, y: 20 }) // OB column
    expect(useStore.getState().recommendation).toBeNull()
    useStore.getState().setBall(tee)
    expect(useStore.getState().recommendation).not.toBeNull()
    useStore.getState().setBall(null)
    expect(useStore.getState().recommendation).toBeNull()
    useStore.getState().setBall(tee)
    useStore.setState({ bundle: null })
    expect(useStore.getState().recommendation).toBeNull()
  })

  it('recomputes when the bundle changes under a fixed ball', () => {
    useStore.setState({ bundle, ball: tee })
    const first = useStore.getState().recommendation
    expect(first).not.toBeNull()
    const shifted = { ...bundle, value: bundle.value.map((v) => v + 1) }
    useStore.setState({ bundle: shifted })
    const second = useStore.getState().recommendation
    expect(second?.expected_strokes).toBeCloseTo((first?.expected_strokes ?? 0) + 1, 5)
  })

  it('recomputes on a lie override but still reads the grid in M1', () => {
    useStore.setState({ bundle, ball: tee })
    const before = useStore.getState().recommendation
    useStore.getState().setLieOverride(3)
    const after = useStore.getState().recommendation
    expect(after).toEqual(before)
  })

  it('does not run when unrelated fields change', () => {
    useStore.setState({ bundle, ball: tee })
    const r = useStore.getState().recommendation
    useStore.getState().setMode('replay')
    useStore.getState().setGps({ x: 1, y: 1, accuracy_m: 3 })
    expect(useStore.getState().recommendation).toBe(r) // same object, not recomputed
  })

  it('leaves a worker recommendation alone', () => {
    useStore.setState({ bundle, ball: tee })
    useStore.getState().setRecommendation({ club: 'x', dir_deg: 0, expected_strokes: 9, source: 'worker' })
    expect(useStore.getState().recommendation?.source).toBe('worker')
  })
})

describe('worker wiring (part 12 slice 6)', () => {
  const bundle = readToyBundle()
  const tee = { x: bundle.meta.tee_xy[0], y: bundle.meta.tee_xy[1] }

  class FakeClient implements RolloutClientLike {
    bundles: HoleBundle[] = []
    calls: { from: XY; lie: Lie }[] = []
    setBundle(b: HoleBundle) {
      this.bundles.push(b)
    }
    recommend(_player: Player, from: XY, lie: Lie): Promise<RolloutResult | null> {
      this.calls.push({ from, lie })
      const result: RolloutResult = {
        club: 'test7i',
        dir_deg: 12,
        expected_strokes: 9.5,
        baseline_pin_strokes: 9.9,
        q: new Float32Array(0),
      }
      return Promise.resolve(result)
    }
    terminate() {
      this.calls = []
    }
  }

  const flush = () => new Promise((r) => setTimeout(r, 0))

  afterEach(() => setRolloutClient(null))

  it('defaults to useWorker false and the grid lookup', () => {
    const client = new FakeClient()
    setRolloutClient(client)
    useStore.setState({ bundle, player: toyPlayerDoc() })
    useStore.getState().setBall(tee)
    expect(useStore.getState().useWorker).toBe(false)
    expect(useStore.getState().recommendation?.source).toBe('grid')
    expect(client.calls).toHaveLength(0)
  })

  it('with useWorker true, ball and lie changes go to the worker and its answer becomes the recommendation', async () => {
    const client = new FakeClient()
    setRolloutClient(client)
    useStore.setState({ bundle, player: toyPlayerDoc() })
    useStore.getState().setUseWorker(true)
    useStore.getState().setBall(tee)
    await flush()
    expect(client.calls).toHaveLength(1)
    expect(client.calls[0].lie).toBe(2)
    const r = useStore.getState().recommendation
    expect(r?.source).toBe('worker')
    expect(r?.expected_strokes).toBe(9.5)
    expect(r?.baseline_pin_strokes).toBe(9.9)
    useStore.getState().setLieOverride(3)
    await flush()
    expect(client.calls).toHaveLength(2)
    expect(client.calls[1].lie).toBe(3)
    expect(new Set(client.bundles)).toEqual(new Set([bundle])) // same object each time; the client dedups
  })

  it('sends the grid lookup first so the panel is never empty while the worker runs', () => {
    const slow = new FakeClient()
    slow.recommend = () => new Promise(() => undefined) // never resolves
    setRolloutClient(slow)
    useStore.setState({ bundle, player: toyPlayerDoc(), useWorker: true })
    useStore.getState().setBall(tee)
    expect(useStore.getState().recommendation?.source).toBe('grid')
  })

  it('on the green or without a player it clears the recommendation and does not post', async () => {
    const client = new FakeClient()
    setRolloutClient(client)
    useStore.setState({ bundle, player: toyPlayerDoc(), useWorker: true })
    useStore.getState().setBall({ x: bundle.meta.pin_xy[0], y: bundle.meta.pin_xy[1] })
    await flush()
    expect(useStore.getState().recommendation).toBeNull()
    expect(client.calls).toHaveLength(0)
  })

  it('without a client, useWorker true falls back to the grid', () => {
    useStore.setState({ bundle, player: toyPlayerDoc(), useWorker: true })
    useStore.getState().setBall(tee)
    expect(useStore.getState().recommendation?.source).toBe('grid')
  })
})

describe('planning with the bag (part 36 slice 5)', () => {
  const base = toyPlayerDoc()
  const club = (mu_c: number) => ({ ...base.clubs.test7i, mu_c })
  /** The shipped golfer: the grid below was solved for these clubs. */
  const sample: Player = {
    ...base,
    clubs: { driver: club(45), '3w': club(40), '7i': club(20) },
    club_order: ['driver', '3w', '7i'],
  }
  /** The grid names the 3 wood in every cell; this golfer carries none. */
  const bundle = testBundle({ club: new Uint8Array(100).fill(1) }, { clubs: ['driver', '3w', '7i'] })
  const entry = (id: string, carry_m: number | null): BagEntry => ({ club: id, carry_m, source: 'typed' })
  const bagOf = (...clubs: BagEntry[]): Bag => ({ clubs, shots: [], updatedAt: '2026-12-10T00:00:00.000Z' })
  const bag = bagOf(entry('driver', 42), entry('8i', 18))
  const from = { x: 27.5, y: 2.5 }
  const s = useStore.getState
  const flush = () => new Promise((r) => setTimeout(r, 0))

  class FakeClient implements RolloutClientLike {
    players: Player[] = []
    resolvers: ((r: RolloutResult | null) => void)[] = []
    bundles = 0
    setBundle() {
      this.bundles += 1
    }
    recommend(player: Player): Promise<RolloutResult | null> {
      this.players.push(player)
      return new Promise((resolve) => this.resolvers.push(resolve))
    }
    terminate() {
      this.players = []
    }
  }
  const answer: RolloutResult = { club: '8i', dir_deg: 4, expected_strokes: 2.5, baseline_pin_strokes: 2.6, q: new Float32Array(0) }

  afterEach(() => {
    setRolloutClient(null)
    useStore.setState(initialState)
  })

  it('with no bag the player is the sample and the worker stays off', () => {
    const client = new FakeClient()
    setRolloutClient(client)
    s().setSamplePlayer(sample)
    useStore.setState({ bundle })
    s().setBall(from)
    expect(s().player).toBe(sample)
    expect(s().recommendation?.club).toBe('3w')
    expect(client.players).toHaveLength(0)
  })

  it('a bag makes the golfer the player, whichever of the two arrives first, and clearing it brings the sample back', () => {
    s().setSamplePlayer(sample)
    s().setBag(bag)
    expect(s().player?.club_order).toEqual(['driver', '8i'])
    expect(s().player?.clubs['8i'].mu_c).toBe(18)
    s().setBag(null)
    expect(s().player).toBe(sample)

    useStore.setState({ ...initialState, bag }) // as after a reload: the bag before player.json
    s().setSamplePlayer(sample)
    expect(s().player?.club_order).toEqual(['driver', '8i'])
    expect(s().samplePlayer).toBe(sample)
  })

  it('a bag with no carry yet still plans with the sample', () => {
    s().setSamplePlayer(sample)
    s().setBag(bagOf(entry('4i', null)))
    expect(s().player).toBe(sample)
  })

  it('asks the worker for the golfer as soon as the bag is set, and again on each move', async () => {
    const client = new FakeClient()
    setRolloutClient(client)
    s().setSamplePlayer(sample)
    useStore.setState({ bundle })
    s().setBall(from)
    s().setBag(bag)
    expect(client.players).toEqual([s().player])
    client.resolvers[0](answer)
    await flush()
    expect(s().recommendation).toMatchObject({ club: '8i', source: 'worker' })
    s().setBall({ x: 27.5, y: 12.5 })
    expect(client.players).toHaveLength(2)
  })

  it('ignores a worker answer that was for another player', async () => {
    const client = new FakeClient()
    setRolloutClient(client)
    s().setSamplePlayer(sample)
    useStore.setState({ bundle })
    s().setBall(from)
    s().setBag(bag)
    s().setBag(null)
    client.resolvers[0](answer)
    await flush()
    expect(s().recommendation).toMatchObject({ club: '3w', source: 'grid' })
  })

  it('the first grid answer is a club the golfer carries, and never the driver off the fairway', () => {
    s().setSamplePlayer(sample)
    s().setBag(bag)
    useStore.setState({ bundle })
    s().setBall(from) // a fairway cell: the driver (42) is nearer the 3 wood (40) but is hit only off a tee
    expect(s().recommendation?.club).toBe('8i')
    expect(currentAim(s())?.club).toBe('8i')
    expect(gridRecommendation(bundle, from, s().player, 1)?.club).toBe('driver')
  })

  it('a new bag drops the club and target the player had chosen', () => {
    s().setSamplePlayer(sample)
    useStore.setState({ bundle })
    s().setBall(from)
    s().setAimClub('7i')
    s().setBag(bag)
    expect(s().aimClub).toBeNull()
    expect(currentAim(s())?.club).toBe('8i')
  })

  it('course shots are still learned, on top of the golfer', () => {
    s().setSamplePlayer(sample)
    s().setBag(bag)
    useStore.setState({ bundle })
    s().setBall(from)
    s().hitShot('8i')
    s().setBall({ x: 27.5, y: 27.5 })
    s().finishShot('normal')
    s().setLearn(true)
    const learned = planningPlayer(s())
    expect(learned?.club_order).toEqual(['driver', '8i'])
    expect(learned?.clubs['8i'].stats?.n).toBe(1)
    expect(learned?.clubs['8i'].mu_c).toBeGreaterThan(18)
    expect(gridRecommendation(bundle, from, learned)?.club).toBe('8i')
  })

  it('saves the bag, not the players, and loads it back', async () => {
    const items = new Map<string, string>()
    const before = useStore.persist.getOptions().storage
    useStore.persist.setOptions({
      storage: {
        getItem: (k) => JSON.parse(items.get(k) ?? 'null'),
        setItem: (k, v) => void items.set(k, JSON.stringify(v)),
        removeItem: (k) => void items.delete(k),
      },
    })
    try {
      s().setSamplePlayer(sample)
      s().setBag(bag)
      const saved = items.get(LOG_STORAGE_KEY) ?? ''
      expect(JSON.parse(saved)).toMatchObject({ version: 3, state: { bag } })
      expect(saved).not.toMatch(/samplePlayer|club_order/)
      useStore.setState(initialState)
      items.set(LOG_STORAGE_KEY, saved)
      await useStore.persist.rehydrate()
      expect(s().bag).toEqual(bag)

      // A phone that last ran the app before the bag existed keeps its shots.
      useStore.setState(initialState)
      const logs = { '2026-11-17:10': [] }
      items.set(LOG_STORAGE_KEY, JSON.stringify({ version: 1, state: { logs, learn: true, scoreFix: {} } }))
      await useStore.persist.rehydrate()
      expect(s().bag).toBeNull()
      expect(s().logs).toEqual(logs)
      expect(s().learn).toBe(true)
    } finally {
      useStore.persist.setOptions({ storage: before })
    }
  })

  it('migrateStored gives an old state an empty bag', () => {
    expect(migrateStored({ logs: {}, learn: false, scoreFix: {} })).toEqual({ logs: {}, learn: false, scoreFix: {}, bag: null, onboarding: null })
  })

  it('migrateStored keeps the bag, logs and scoreFix of versions 1 and 2', () => {
    const bag: Bag = { clubs: [], shots: [], updatedAt: 'x' }
    expect(migrateStored({ logs: { k: [] }, learn: true, scoreFix: { k: 1 }, bag })).toEqual({
      logs: { k: [] },
      learn: true,
      scoreFix: { k: 1 },
      bag,
      onboarding: null,
    })
  })
})

describe('onboarding draft (part 36 slice 6)', () => {
  const NOW = '2026-12-10T00:00:00.000Z'
  const entry = (club: string, carry_m: number | null): BagEntry => ({ club, carry_m, source: 'typed' })
  const saved: Bag = { clubs: [entry('driver', 200), entry('7i', 130)], shots: [], updatedAt: NOW }

  it('starts with no draft', () => {
    expect(useStore.getState().onboarding).toBeNull()
  })

  it('opens at Welcome with an empty draft', () => {
    useStore.getState().openOnboarding()
    const o = useStore.getState().onboarding
    expect(o?.step).toBe('welcome')
    expect(o?.draft.clubs).toEqual([])
  })

  it('opening again resumes the same step with the same entries', () => {
    const st = useStore.getState()
    st.openOnboarding()
    st.setOnboardingDraft(saved)
    st.setOnboardingStep('carries')
    useStore.getState().openOnboarding()
    expect(useStore.getState().onboarding).toEqual({ step: 'carries', draft: saved })
  })

  it('Edit bag opens at the clubs step with the draft set to the current bag', () => {
    useStore.setState({ bag: saved })
    useStore.getState().openOnboarding('edit')
    expect(useStore.getState().onboarding).toEqual({ step: 'clubs', draft: saved })
  })

  it('a half filled draft never changes the bag or the player', () => {
    useStore.getState().openOnboarding()
    useStore.getState().setOnboardingDraft(saved)
    expect(useStore.getState().bag).toBeNull()
  })

  it('Done saves the draft as the bag, clears it and goes Home', () => {
    useStore.setState({ screen: 'simulate' })
    useStore.getState().openOnboarding()
    useStore.getState().setOnboardingDraft(saved)
    useStore.getState().finishOnboarding()
    const s = useStore.getState()
    expect(s.bag).toEqual(saved)
    expect(s.onboarding).toBeNull()
    expect(s.screen).toBe('home')
  })

  it('saves the draft and step, and loads them back', async () => {
    const items = new Map<string, string>()
    const before = useStore.persist.getOptions().storage
    useStore.persist.setOptions({
      storage: {
        getItem: (k) => JSON.parse(items.get(k) ?? 'null'),
        setItem: (k, v) => void items.set(k, JSON.stringify(v)),
        removeItem: (k) => void items.delete(k),
      },
    })
    try {
      useStore.getState().openOnboarding()
      useStore.getState().setOnboardingDraft(saved)
      useStore.getState().setOnboardingStep('carries')
      const text = items.get(LOG_STORAGE_KEY) ?? ''
      useStore.setState(initialState)
      items.set(LOG_STORAGE_KEY, text)
      await useStore.persist.rehydrate()
      expect(useStore.getState().onboarding).toEqual({ step: 'carries', draft: saved })
      expect(useStore.getState().bag).toBeNull()
    } finally {
      useStore.persist.setOptions({ storage: before })
    }
  })
})
