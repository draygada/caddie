import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initialState, useStore } from '../store'
import { type CloudClient, startSync, stopSync, SYNC_DELAY_MS, useAccount } from './cloud'
import type { LoggedShot } from './shotLog'
import { type CloudData, EMPTY_CLOUD, localData, mergeData } from './sync'

function shot(t: number, club = '7i'): LoggedShot {
  return { start: { x: 0, y: 0 }, end: { x: 0, y: 100 }, startAcc: 0, endAcc: 0, lie: 2, club, aimDeg: 0, t, outcome: 'normal' }
}

function data(over: Partial<CloudData> = {}): CloudData {
  return { ...EMPTY_CLOUD, ...over }
}

describe('mergeData (part 35)', () => {
  it('keeps rounds from both sides', () => {
    const m = mergeData(data({ logs: { a: [shot(1)] } }), data({ logs: { b: [shot(2)] } }))
    expect(Object.keys(m.logs).sort()).toEqual(['a', 'b'])
  })

  it('within a round, joins shots by time, keeps the local copy of a shared shot, and sorts by time', () => {
    const m = mergeData(data({ logs: { a: [shot(3), shot(1, 'local')] } }), data({ logs: { a: [shot(1, 'remote'), shot(2)] } }))
    expect(m.logs.a.map((s) => s.t)).toEqual([1, 2, 3])
    expect(m.logs.a[0].club).toBe('local')
  })

  it('takes the local score correction when there is one', () => {
    const m = mergeData(data({ scoreFix: { a: 1 } }), data({ scoreFix: { a: 5, b: 2 } }))
    expect(m.scoreFix).toEqual({ a: 1, b: 2 })
  })

  it('takes the profile that was set last, local on a tie', () => {
    const mine = { handicap: 10, spread: 'tight' as const, carries_m: {} }
    const theirs = { handicap: 20, spread: 'wide' as const, carries_m: {} }
    expect(mergeData(data({ profile: mine, profile_at: 5 }), data({ profile: theirs, profile_at: 9 })).profile).toEqual(theirs)
    expect(mergeData(data({ profile: mine, profile_at: 9 }), data({ profile: theirs, profile_at: 5 })).profile).toEqual(mine)
    expect(mergeData(data({ profile: mine, profile_at: 5 }), data({ profile: theirs, profile_at: 5 })).profile).toEqual(mine)
    expect(mergeData(data({ profile: null, profile_at: 0 }), data({ profile: theirs, profile_at: 9 })).profile_at).toBe(9)
  })

  it('is onboarded if either side is', () => {
    expect(mergeData(data({ onboarded: false }), data({ onboarded: true })).onboarded).toBe(true)
    expect(mergeData(data(), data()).onboarded).toBe(false)
  })

  it('with nothing on the server it is the local data', () => {
    const local = data({ logs: { a: [shot(1)] }, onboarded: true })
    expect(mergeData(local, null)).toEqual(local)
  })
})

describe('the store and the cloud document (part 35)', () => {
  beforeEach(() => useStore.setState(initialState))

  it('localData is what the phone saves', () => {
    useStore.setState({ logs: { a: [shot(1)] }, scoreFix: { a: 2 }, onboarded: true })
    expect(localData(useStore.getState())).toEqual({ v: 1, profile: null, profile_at: 0, onboarded: true, logs: { a: [shot(1)] }, scoreFix: { a: 2 } })
  })

  it('setProfile stamps the time, and applyCloud puts a pulled profile in force', () => {
    useStore.getState().setProfile({ handicap: null, spread: 'average', carries_m: {} })
    expect(useStore.getState().profileAt).toBeGreaterThan(0)
    useStore.getState().applyCloud(data({ profile: { handicap: 30, spread: 'wide', carries_m: {} }, profile_at: 7, onboarded: true, logs: { z: [shot(4)] } }))
    const s = useStore.getState()
    expect(s.profile?.handicap).toBe(30)
    expect(s.profileAt).toBe(7)
    expect(s.logs.z).toHaveLength(1)
    expect(s.onboarded).toBe(true)
  })
})

class FakeClient implements CloudClient {
  who: { id: string; email: string } | null = { id: 'u1', email: 'a@b.co' }
  remote: CloudData | null = null
  pushes: CloudData[] = []
  failPush = false
  private cb: (() => void) | null = null
  user() {
    return Promise.resolve(this.who)
  }
  onAuthChange(cb: () => void) {
    this.cb = cb
  }
  fire() {
    this.cb?.()
  }
  signIn() {
    return Promise.resolve()
  }
  signOut() {
    this.who = null
    this.fire()
    return Promise.resolve()
  }
  pull() {
    return Promise.resolve(this.remote)
  }
  push(d: CloudData) {
    if (this.failPush) return Promise.reject(new Error('offline'))
    this.pushes.push(d)
    this.remote = d
    return Promise.resolve()
  }
  remove() {
    this.remote = null
    return Promise.resolve()
  }
}

describe('sync (part 35)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useStore.setState(initialState)
  })
  afterEach(() => {
    stopSync()
    vi.useRealTimers()
  })
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it('on start, a signed-in player pulls, merges and pushes the result', async () => {
    const c = new FakeClient()
    c.remote = data({ logs: { r: [shot(1)] }, onboarded: true })
    useStore.setState({ logs: { l: [shot(2)] } })
    startSync(c)
    await settle()
    expect(Object.keys(useStore.getState().logs).sort()).toEqual(['l', 'r'])
    expect(c.pushes).toHaveLength(1)
    expect(Object.keys(c.pushes[0].logs).sort()).toEqual(['l', 'r'])
    expect(useAccount.getState()).toMatchObject({ email: 'a@b.co', status: 'idle' })
    expect(useAccount.getState().syncedAt).not.toBeNull()
  })

  it('a guest syncs nothing', async () => {
    const c = new FakeClient()
    c.who = null
    startSync(c)
    await settle()
    useStore.setState({ scoreFix: { a: 1 } })
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS + 10)
    expect(c.pushes).toHaveLength(0)
    expect(useAccount.getState()).toMatchObject({ email: null, status: 'off' })
  })

  it('a change pushes once, after the delay, and applying a pull does not push again', async () => {
    const c = new FakeClient()
    startSync(c)
    await settle()
    expect(c.pushes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS + 10)
    expect(c.pushes).toHaveLength(1) // the pull's own write caused no push
    useStore.setState({ scoreFix: { a: 1 } })
    useStore.setState({ scoreFix: { a: 2 } })
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS - 10)
    expect(c.pushes).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(20)
    expect(c.pushes).toHaveLength(2)
    expect(c.pushes[1].scoreFix).toEqual({ a: 2 })
  })

  it('a failed push shows an error and the next change tries again', async () => {
    const c = new FakeClient()
    startSync(c)
    await settle()
    c.failPush = true
    useStore.setState({ scoreFix: { a: 1 } })
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS + 10)
    expect(useAccount.getState().status).toBe('error')
    c.failPush = false
    useStore.setState({ scoreFix: { a: 2 } })
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS + 10)
    expect(useAccount.getState().status).toBe('idle')
    expect(c.remote?.scoreFix).toEqual({ a: 2 })
  })

  it('signing out stops pushing and keeps the phone data', async () => {
    const c = new FakeClient()
    useStore.setState({ logs: { l: [shot(2)] } })
    startSync(c)
    await settle()
    await c.signOut()
    await settle()
    const n = c.pushes.length
    useStore.setState({ scoreFix: { a: 1 } })
    await vi.advanceTimersByTimeAsync(SYNC_DELAY_MS + 10)
    expect(c.pushes).toHaveLength(n)
    expect(useStore.getState().logs.l).toHaveLength(1)
    expect(useAccount.getState().email).toBeNull()
  })
})
