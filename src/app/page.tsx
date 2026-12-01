'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Smartphone, Monitor, ChevronRight } from 'lucide-react'
import { useScoutMode } from '@/lib/scout-mode'

export default function GatePage() {
  const { ready, isScout, scoutName, logout } = useScoutMode()

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-10">
          <Image
            src="/logo.png" alt="Nova Pyra" width={88} height={88} priority
            className="drop-shadow-[0_0_10px_rgba(96,165,250,0.55)] mb-4"
          />
          <h1 className="text-2xl font-bold tracking-tight">Nova Pyra Scout</h1>
          <p className="text-sm text-zinc-500 mt-1">FTC Team 25619</p>
        </div>

        <div className="flex flex-col gap-3">
          <Link
            href="/scout"
            className="flex items-center gap-4 rounded-2xl border border-green-500/30 bg-green-500/10 hover:bg-green-500/15 px-5 py-5 transition-colors"
          >
            <Smartphone className="w-8 h-8 text-green-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-green-300">Scout</p>
              <p className="text-xs text-zinc-400">Match and pit scouting on your phone</p>
            </div>
            <ChevronRight className="w-5 h-5 text-green-500/60" />
          </Link>

          <Link
            href="/data"
            className="flex items-center gap-4 rounded-2xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/15 px-5 py-5 transition-colors"
          >
            <Monitor className="w-8 h-8 text-sky-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-sky-300">Data</p>
              <p className="text-xs text-zinc-400">Teams, rankings, OPR, compare, pick list. Best on a computer.</p>
            </div>
            <ChevronRight className="w-5 h-5 text-sky-500/60" />
          </Link>
        </div>

        <div className="h-10 mt-6 text-center text-xs text-zinc-600">
          {ready && isScout && (
            <>
              Logged in as <span className="text-zinc-400">{scoutName}</span> ·{' '}
              <button onClick={logout} className="underline hover:text-zinc-400">Log out</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
