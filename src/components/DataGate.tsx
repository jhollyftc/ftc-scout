'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { useScoutMode } from '@/lib/scout-mode'
import { LoginForm } from '@/components/LoginForm'

/** Wraps every data-side page: only admins and 'data' viewers get through. */
export function DataGate({ children }: { children: ReactNode }) {
  const { ready, isScout, canViewData, scoutName, logout } = useScoutMode()

  if (!ready) return <div className="min-h-screen" />
  if (canViewData) return <>{children}</>

  if (isScout) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="max-w-xs text-center">
          <p className="text-lg font-semibold mb-1">Data is for admins</p>
          <p className="text-sm text-zinc-500 mb-6">
            You&apos;re logged in as <span className="text-zinc-300">{scoutName}</span>, which is a scouting login.
          </p>
          <div className="flex flex-col gap-2">
            <Link href="/scout" className="h-11 flex items-center justify-center rounded-lg bg-sky-600 text-white font-semibold">
              Go to scouting
            </Link>
            <button onClick={logout} className="h-11 rounded-lg border border-zinc-700 text-zinc-300">
              Log in as someone else
            </button>
          </div>
        </div>
      </div>
    )
  }

  return <LoginForm title="Data login" subtitle="Admins and data viewers" />
}
