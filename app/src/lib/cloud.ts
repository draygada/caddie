/**
 * Part 35: background sync between the store and a signed-in player's server document.
 * Nothing here is awaited by a screen: the phone's storage stays the source of truth, and a
 * failed sync is tried again on the next change, the next start, or when the browser comes
 * back online. The client is an interface so the tests need no network.
 */
import { create } from 'zustand'

import { useStore } from '../store'
import { type CloudData, localData, mergeData } from './sync'

export interface CloudClient {
  user(): Promise<{ id: string; email: string } | null>
  /** Called on sign-in and sign-out. */
  onAuthChange(cb: () => void): void
  signIn(email: string, redirectTo: string): Promise<void>
  signOut(): Promise<void>
  pull(): Promise<CloudData | null>
  push(data: CloudData): Promise<void>
  /** Delete the player's row. */
  remove(): Promise<void>
}

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error'

export interface AccountState {
  /** A Supabase project is set up for this build. */
  configured: boolean
  email: string | null
  status: SyncStatus
  syncedAt: number | null
}

export const useAccount = create<AccountState>()(() => ({ configured: false, email: null, status: 'off', syncedAt: null }))

/** A push waits this long after the last change, so a burst of edits is one request. */
export const SYNC_DELAY_MS = 2000

let client: CloudClient | null = null
let unsubscribe: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | null = null
/** True while a pull is being written to the store, so that write does not schedule a push. */
let applying = false
let generation = 0

export function activeClient(): CloudClient | null {
  return client
}

async function push(gen: number): Promise<void> {
  if (!client || gen !== generation || useAccount.getState().email === null) return
  useAccount.setState({ status: 'syncing' })
  try {
    await client.push(localData(useStore.getState()))
    if (gen === generation) useAccount.setState({ status: 'idle', syncedAt: Date.now() })
  } catch {
    if (gen === generation) useAccount.setState({ status: 'error' })
  }
}

/** Pull, join with the phone's copy, write the result back to both sides. */
export async function syncNow(): Promise<void> {
  const c = client
  const gen = generation
  if (!c) return
  try {
    const who = await c.user()
    if (gen !== generation) return
    if (!who) {
      useAccount.setState({ email: null, status: 'off', syncedAt: null })
      return
    }
    useAccount.setState({ email: who.email, status: 'syncing' })
    const merged = mergeData(localData(useStore.getState()), await c.pull())
    if (gen !== generation) return
    applying = true
    try {
      useStore.getState().applyCloud(merged)
    } finally {
      applying = false
    }
    await push(gen)
  } catch {
    if (gen === generation) useAccount.setState({ status: 'error' })
  }
}

/** Begin syncing with this client. Safe to call again; the earlier one is stopped. */
export function startSync(c: CloudClient): void {
  stopSync()
  client = c
  const gen = generation
  useAccount.setState({ configured: true })
  c.onAuthChange(() => {
    if (gen === generation) void syncNow()
  })
  unsubscribe = useStore.subscribe((s, prev) => {
    if (applying || useAccount.getState().email === null) return
    if (s.logs === prev.logs && s.scoreFix === prev.scoreFix && s.profile === prev.profile && s.onboarded === prev.onboarded) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void push(gen), SYNC_DELAY_MS)
  })
  if (typeof window !== 'undefined') window.addEventListener('online', retry)
  void syncNow()
}

function retry(): void {
  if (useAccount.getState().status === 'error') void syncNow()
}

export function stopSync(): void {
  generation += 1
  unsubscribe?.()
  unsubscribe = null
  if (timer) clearTimeout(timer)
  timer = null
  if (typeof window !== 'undefined') window.removeEventListener('online', retry)
  client = null
  useAccount.setState({ configured: false, email: null, status: 'off', syncedAt: null })
}

/**
 * Load the Supabase client and begin syncing, if this build has a project configured.
 * Called after the first paint; with no configuration it does nothing and loads nothing.
 */
export async function startAccounts(url: string | undefined, anonKey: string | undefined): Promise<void> {
  if (!url || !anonKey) return
  const { supabaseClient } = await import('./cloudSupabase')
  startSync(supabaseClient(url, anonKey))
}
