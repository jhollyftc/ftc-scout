'use client'

import { useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import Image from 'next/image'
import { ChevronRight, Search, LogOut } from 'lucide-react'
import { useScoutMode } from '@/lib/scout-mode'
import { LoginForm } from '@/components/LoginForm'
import { CURRENT_SEASON, NOVA_PYRA_TEAM } from '@/lib/season-config'
import { useLastEvent } from '@/lib/last-event'
import type { EventsResponse, FTCEvent } from '@/lib/ftc-client'

const fetcher = (url: string) => fetch(url).then(r => r.json())

function fmtDate(start: string, end: string) {
  const s = new Date(start)
  const e = new Date(end)
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
  return s.toDateString() === e.toDateString()
    ? s.toLocaleDateString('en-US', opts)
    : `${s.toLocaleDateString('en-US', opts)} – ${e.toLocaleDateString('en-US', opts)}`
}

function EventRow({ event, highlight }: { event: FTCEvent; highlight?: boolean }) {
  const past = new Date(event.dateEnd) < new Date(new Date().toDateString())
  return (
    <Link
      href={`/scout/${CURRENT_SEASON}/${event.code}`}
      className={`flex items-center gap-3 px-4 py-3.5 border-b border-zinc-800 last:border-0 active:bg-zinc-800 ${past ? 'opacity-50' : ''}`}
    >
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium truncate ${highlight ? 'text-green-300' : 'text-zinc-200'}`}>{event.name}</p>
        <p className="text-xs text-zinc-500">
          {fmtDate(event.dateStart, event.dateEnd)}
          {event.city ? ` · ${event.city}, ${event.stateprov}` : ''}
          <span className="font-mono text-zinc-600"> · {event.code}</span>
        </p>
        {!event.published && <span className="inline-block mt-1 text-[10px] uppercase tracking-wide text-amber-400/80">Unpublished</span>}
      </div>
      <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
    </Link>
  )
}

export default function ScoutHomePage() {
  const { ready, isScout, scoutName, logout } = useScoutMode()
  const lastEvent = useLastEvent()
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)

  const { data: novaData } = useSWR<EventsResponse>(
    isScout ? `/api/ftc/${CURRENT_SEASON}/events?teamNumber=${NOVA_PYRA_TEAM}` : null,
    fetcher
  )
  const { data: allData, isLoading: allLoading } = useSWR<EventsResponse>(
    isScout && searchOpen ? `/api/ftc/${CURRENT_SEASON}/events` : null,
    fetcher
  )

  if (!ready) return <div className="min-h-screen" />
  if (!isScout) return <LoginForm title="Scout login" subtitle="Pick your name and enter your PIN" />

  const today = new Date(new Date().toDateString())
  const novaEvents = (novaData?.events ?? [])
    .sort((a, b) => a.dateStart.localeCompare(b.dateStart))
  const nextNova = novaEvents.find(e => new Date(e.dateEnd) >= today)

  const q = search.trim().toLowerCase()
  const results = q.length < 2 ? [] : (allData?.events ?? [])
    .filter(e =>
      e.code.toLowerCase().includes(q) ||
      e.name.toLowerCase().includes(q) ||
      e.city?.toLowerCase().includes(q)
    )
    .sort((a, b) => b.dateStart.localeCompare(a.dateStart))
    .slice(0, 25)

  return (
    <div className="min-h-screen max-w-md mx-auto">
      <header className="flex items-center gap-3 px-4 py-4 border-b border-zinc-800">
        <Link href="/"><Image src="/logo.png" alt="Nova Pyra" width={36} height={36} /></Link>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-zinc-500">Scouting as</p>
          <p className="text-base font-semibold text-green-300 truncate">{scoutName}</p>
        </div>
        <button onClick={logout} className="flex items-center gap-1 text-xs text-zinc-500 px-2 py-2">
          <LogOut className="w-4 h-4" /> Log out
        </button>
      </header>

      <main className="px-4 py-5 flex flex-col gap-6">
        {lastEvent && (
          <Link
            href={`/scout/${lastEvent.season}/${lastEvent.code}`}
            className="flex items-center gap-3 rounded-2xl border border-green-500/40 bg-green-500/10 px-4 py-4 active:bg-green-500/20"
          >
            <div className="flex-1 min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-green-500">Continue</p>
              <p className="text-base font-semibold text-zinc-100 truncate">{lastEvent.name}</p>
            </div>
            <ChevronRight className="w-5 h-5 text-green-400" />
          </Link>
        )}

        <section>
          <h2 className="text-[11px] uppercase tracking-wider text-zinc-500 mb-2">Nova Pyra events</h2>
          <div className="rounded-xl border border-zinc-800 overflow-hidden">
            {!novaData && <p className="px-4 py-4 text-sm text-zinc-600">Loading…</p>}
            {novaData && novaEvents.length === 0 && (
              <p className="px-4 py-4 text-sm text-zinc-500">
                No events found for Team {NOVA_PYRA_TEAM} yet. Search for another event below.
              </p>
            )}
            {novaEvents.map(e => <EventRow key={e.code} event={e} highlight={e.code === nextNova?.code} />)}
          </div>
        </section>

        <section>
          <h2 className="text-[11px] uppercase tracking-wider text-zinc-500 mb-2">Another event</h2>
          <div className="relative mb-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              onFocus={() => setSearchOpen(true)}
              placeholder="Event name, city, or code"
              className="w-full h-12 pl-9 pr-3 text-base rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-sky-500"
            />
          </div>
          {searchOpen && allLoading && <p className="text-sm text-zinc-600 px-1">Loading events…</p>}
          {results.length > 0 && (
            <div className="rounded-xl border border-zinc-800 overflow-hidden">
              {results.map(e => <EventRow key={e.code} event={e} />)}
            </div>
          )}
          {q.length >= 2 && allData && results.length === 0 && (
            <p className="text-sm text-zinc-600 px-1">No events match.</p>
          )}
        </section>
      </main>
    </div>
  )
}
