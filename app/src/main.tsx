import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startAccounts } from './lib/cloud'

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Part 35: accounts start after the first screen is up and never hold it back.
const env = import.meta.env as Record<string, string | undefined>
const later = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn) : setTimeout(fn, 1))
later(() => void startAccounts(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY).catch((e: unknown) => console.warn('accounts:', e)))
