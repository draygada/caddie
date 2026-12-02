/**
 * Part 35: the Supabase side of `CloudClient`. This file is only ever reached through a
 * dynamic import (see `startAccounts`), so the library stays out of the first load.
 */
import { createClient } from '@supabase/supabase-js'

import type { CloudClient } from './cloud'
import type { CloudData } from './sync'

const TABLE = 'caddie_data'

export function supabaseClient(url: string, anonKey: string): CloudClient {
  const sb = createClient(url, anonKey)
  const uid = async (): Promise<string> => {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('not signed in')
    return id
  }
  return {
    // The stored session is read locally; no request is made to know who is signed in.
    async user() {
      const { data } = await sb.auth.getSession()
      const u = data.session?.user
      return u ? { id: u.id, email: u.email ?? '' } : null
    },
    onAuthChange(cb) {
      sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') cb()
      })
    },
    async signIn(email, redirectTo) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })
      if (error) throw error
    },
    async signOut() {
      const { error } = await sb.auth.signOut()
      if (error) throw error
    },
    async pull() {
      const { data, error } = await sb.from(TABLE).select('data').eq('user_id', await uid()).maybeSingle()
      if (error) throw error
      return (data?.data as CloudData | undefined) ?? null
    },
    async push(doc) {
      const { error } = await sb.from(TABLE).upsert({ user_id: await uid(), data: doc, updated_at: new Date().toISOString() })
      if (error) throw error
    },
    async remove() {
      const { error } = await sb.from(TABLE).delete().eq('user_id', await uid())
      if (error) throw error
    },
  }
}
