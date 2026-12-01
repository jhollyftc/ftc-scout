'use client'

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

// Kept in localStorage so scouts stay logged in on their phones all day,
// even after closing the tab. Log out from the scout app or data header.
const STORAGE_KEY = 'scout_user'

export type ScoutRole = 'admin' | 'data' | 'scout'

interface ScoutUser {
  name: string
  isAdmin: boolean
  role: ScoutRole
}

interface ScoutModeCtx {
  /** False until the stored login has been read — avoids flashing a login form. */
  ready: boolean
  isScout: boolean
  isAdmin: boolean
  /** Admins and 'data' viewers can open the data side. */
  canViewData: boolean
  role: ScoutRole | null
  scoutName: string | null
  login: (name: string, pin: string) => Promise<boolean>
  logout: () => void
}

const Ctx = createContext<ScoutModeCtx>({
  ready: false,
  isScout: false,
  isAdmin: false,
  canViewData: false,
  role: null,
  scoutName: null,
  login: async () => false,
  logout: () => {},
})

function readStored(): ScoutUser | null {
  // One-time migration from the old per-tab sessionStorage login
  const legacy = sessionStorage.getItem(STORAGE_KEY)
  if (legacy && !localStorage.getItem(STORAGE_KEY)) localStorage.setItem(STORAGE_KEY, legacy)
  sessionStorage.removeItem(STORAGE_KEY)
  sessionStorage.removeItem('scout_mode')

  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null
  try {
    const u = JSON.parse(raw) as Partial<ScoutUser>
    if (!u.name) return null
    return { name: u.name, isAdmin: !!u.isAdmin, role: u.role ?? (u.isAdmin ? 'admin' : 'scout') }
  } catch {
    localStorage.removeItem(STORAGE_KEY)
    return null
  }
}

export function ScoutModeProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ScoutUser | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // Reading browser storage has to wait until after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUser(readStored())
    setReady(true)
  }, [])

  async function login(name: string, pin: string): Promise<boolean> {
    const res = await fetch('/api/auth/scout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, pin }),
    })
    if (!res.ok) return false
    const { name: returnedName, isAdmin, role } = await res.json()
    const scout: ScoutUser = { name: returnedName, isAdmin, role: role ?? (isAdmin ? 'admin' : 'scout') }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scout))
    setUser(scout)
    return true
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY)
    setUser(null)
  }

  return (
    <Ctx.Provider
      value={{
        ready,
        isScout: user !== null,
        isAdmin: user?.isAdmin ?? false,
        canViewData: user?.role === 'admin' || user?.role === 'data',
        role: user?.role ?? null,
        scoutName: user?.name ?? null,
        login,
        logout,
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export function useScoutMode() {
  return useContext(Ctx)
}
