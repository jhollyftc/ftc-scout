'use client'

import { useSyncExternalStore } from 'react'

// Remembers the event a scout last opened so the phone app can jump back to it.
const KEY = 'scout_last_event'

export interface LastEvent { season: string; code: string; name: string }

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb)
  return () => window.removeEventListener('storage', cb)
}

export function useLastEvent(): LastEvent | null {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => null)
  if (!raw) return null
  try { return JSON.parse(raw) as LastEvent } catch { return null }
}

export function rememberEvent(ev: LastEvent) {
  try { localStorage.setItem(KEY, JSON.stringify(ev)) } catch { /* storage disabled */ }
}
