import { useEffect, useState } from 'react'

import { HoleScreen } from './components/HoleScreen'
import { Home } from './components/Home'
import { Loading } from './components/Loading'
import { Onboarding } from './components/Onboarding'
import { loadBundle, loadPlayer } from './lib/loader'
import { makePlayer } from './lib/profile'
import { prewarmTiles } from './lib/tiles'
import { useStore } from './store'

const THEME_KEY = 'caddie.theme'

function readTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export default function App() {
  const screen = useStore((s) => s.screen)
  const hole = useStore((s) => s.hole)
  const mode = useStore((s) => s.mode)
  const player = useStore((s) => s.player)
  const [error, setError] = useState<string | null>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme)
  // Part 34: the first-run flow, once. It stays up through its last step after the profile is saved.
  const [intro, setIntro] = useState(() => !useStore.getState().onboarded)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* private mode: the toggle still works for this page */
    }
  }, [theme])

  useEffect(() => {
    loadPlayer()
      .then((base) => {
        // Part 34: the player in force is the shipped one, or the one made from a saved profile.
        const { profile } = useStore.getState()
        useStore.setState({ basePlayer: base, player: profile ? makePlayer(base, profile) : base })
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  useEffect(() => {
    let cancelled = false
    setError(null)
    // Drop the old hole at once, so nothing is shown or started on a hole that is not this one.
    if (String(useStore.getState().bundle?.meta.hole) !== String(hole)) useStore.setState({ bundle: null, ball: null, lieOverride: null })
    loadBundle(hole, mode)
      .then((b) => {
        if (cancelled) return
        useStore.setState({ bundle: b, ball: null, lieOverride: null })
        // Part 14: cache the hole's satellite tiles while there is still a signal.
        if (b.meta.hole !== 'toy') void prewarmTiles(b.meta)
        const { tee: current, setTee: pick } = useStore.getState()
        pick(current in b.meta.tees ? current : 'black' in b.meta.tees ? 'black' : Object.keys(b.meta.tees)[0])
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [hole, mode])

  // Part 21: the home page first, every time. The bundle above keeps loading behind it.
  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  // Part 25: the mark alone until the player has loaded, so the first screen never jumps.
  if (player === null && !error) return <Loading />
  if (intro && !error) return <Onboarding onDone={() => setIntro(false)} />
  if (screen === 'home') return <Home theme={theme} onToggleTheme={toggleTheme} error={error} />
  return <HoleScreen screen={screen} error={error} />
}
