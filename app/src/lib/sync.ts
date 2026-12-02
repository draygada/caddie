/**
 * Part 35: the one document a signed-in player keeps on the server, and how two copies of it
 * are joined. Pure, no network. The rules are in docs/parts/35-accounts.md.
 */
import type { Profile } from './profile'
import type { LoggedShot } from './shotLog'

export interface CloudData {
  v: 1
  profile: Profile | null
  /** When the profile was last set on any device, in ms; 0 for never. */
  profile_at: number
  onboarded: boolean
  logs: Record<string, LoggedShot[]>
  scoreFix: Record<string, number>
}

export const EMPTY_CLOUD: CloudData = { v: 1, profile: null, profile_at: 0, onboarded: false, logs: {}, scoreFix: {} }

interface Saved {
  profile: Profile | null
  profileAt: number
  onboarded: boolean
  logs: Record<string, LoggedShot[]>
  scoreFix: Record<string, number>
}

/** What the phone saves, as the server document. */
export function localData(s: Saved): CloudData {
  return { v: 1, profile: s.profile, profile_at: s.profileAt, onboarded: s.onboarded, logs: s.logs, scoreFix: s.scoreFix }
}

/** Join the phone's copy with the server's. Local wins where both hold the same thing. */
export function mergeData(local: CloudData, remote: CloudData | null): CloudData {
  if (!remote) return local
  const logs: Record<string, LoggedShot[]> = {}
  for (const key of new Set([...Object.keys(remote.logs ?? {}), ...Object.keys(local.logs)])) {
    const byTime = new Map<number, LoggedShot>()
    for (const s of remote.logs?.[key] ?? []) byTime.set(s.t, s)
    for (const s of local.logs[key] ?? []) byTime.set(s.t, s)
    logs[key] = [...byTime.values()].sort((a, b) => a.t - b.t)
  }
  const remoteNewer = (remote.profile_at ?? 0) > local.profile_at
  return {
    v: 1,
    profile: remoteNewer ? remote.profile : local.profile,
    profile_at: remoteNewer ? remote.profile_at : local.profile_at,
    onboarded: local.onboarded || Boolean(remote.onboarded),
    logs,
    scoreFix: { ...(remote.scoreFix ?? {}), ...local.scoreFix },
  }
}
