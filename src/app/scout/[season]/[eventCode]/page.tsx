'use client'

import { use, useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { ChevronLeft, ChevronDown, ChevronRight, Check, Lock, Search } from 'lucide-react'
import { useScoutMode } from '@/lib/scout-mode'
import { getSeasonConfig, type MatchScoutEntry, type MatchScoutEntryWithMatch } from '@/lib/season-config'
import { rememberEvent } from '@/lib/last-event'
import { LoginForm } from '@/components/LoginForm'
import { MatchScoutSheet } from '@/components/MatchScoutSheet'
import { PitScoutSheet } from '@/components/PitScoutSheet'
import type { EventsResponse, HybridMatch, HybridScheduleResponse, MatchTeam, TeamsResponse } from '@/lib/ftc-client'
import type { PitScoutingData } from '@/app/api/pit/[season]/[eventCode]/[teamNumber]/route'

const fetcher = (url: string) => fetch(url).then(r => r.json())

type ScoutMap = Record<string, MatchScoutEntryWithMatch[]>

interface SheetTarget {
  matchNumber: number
  matchPlayed: boolean
  team: MatchTeam
  color: 'red' | 'blue'
}

function stationLabel(station: string) {
  return station.replace(/(Red|Blue)(\d)/, '$1 $2')
}

export default function ScoutEventPage({
  params,
}: {
  params: Promise<{ season: string; eventCode: string }>
}) {
  const { season, eventCode } = use(params)
  const { ready, isScout, isAdmin, scoutName } = useScoutMode()
  const config = getSeasonConfig(season)
  const [tab, setTab] = useState<'matches' | 'pit'>('matches')

  const { data: eventData } = useSWR<EventsResponse>(
    isScout ? `/api/ftc/${season}/events?eventCode=${eventCode}` : null,
    fetcher
  )
  const eventName = eventData?.events?.[0]?.name ?? eventCode

  useEffect(() => {
    if (eventData?.events?.[0]) rememberEvent({ season, code: eventCode, name: eventData.events[0].name })
  }, [eventData, season, eventCode])

  if (!ready) return <div className="min-h-screen" />
  if (!isScout) return <LoginForm title="Scout login" subtitle="Pick your name and enter your PIN" backHref="/scout" />

  return (
    <div className="min-h-screen max-w-md mx-auto flex flex-col">
      <header className="sticky top-0 z-20 bg-zinc-950/95 backdrop-blur border-b border-zinc-800">
        <div className="flex items-center gap-2 px-2 py-2.5">
          <Link href="/scout" className="p-2 text-zinc-400" aria-label="Change event">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{eventName}</p>
            <p className="text-[11px] text-zinc-500">
              <span className="text-green-400">{scoutName}</span>
              {isAdmin && <span className="text-amber-400"> · admin</span>}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 px-4">
          {(['matches', 'pit'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`py-2.5 text-sm font-semibold border-b-2 transition-colors ${
                tab === t ? 'text-green-300 border-green-400' : 'text-zinc-500 border-transparent'
              }`}
            >
              {t === 'matches' ? 'Matches' : 'Pit'}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 px-4 py-4">
        {tab === 'matches'
          ? <MatchesTab season={season} eventCode={eventCode} config={config} />
          : <PitTab season={season} eventCode={eventCode} config={config} />}
      </main>
    </div>
  )
}

// ── Matches ──────────────────────────────────────────────────────────────────

function MatchesTab({
  season, eventCode, config,
}: {
  season: string
  eventCode: string
  config: ReturnType<typeof getSeasonConfig>
}) {
  const { isAdmin, scoutName } = useScoutMode()
  const { data: schedData, isLoading } = useSWR<HybridScheduleResponse>(
    `/api/ftc/${season}/schedule/${eventCode}/qual/hybrid`,
    fetcher,
    { refreshInterval: 30_000 }
  )
  const { data: scoutMap, mutate: mutateScout } = useSWR<ScoutMap>(
    `/api/match-scout/${season}/${eventCode}`,
    fetcher,
    { refreshInterval: 60_000 }
  )
  const { data: assignments } = useSWR<Record<string, string>>(
    `/api/assignments/${season}/${eventCode}`,
    fetcher,
    { refreshInterval: 60_000 }
  )
  const [expanded, setExpanded] = useState<number | null>(null)
  const [sheet, setSheet] = useState<SheetTarget | null>(null)

  const schedule = useMemo(() => schedData?.schedule ?? [], [schedData])
  const nextMatch = schedule.find(m => m.scoreRedFinal === null)?.matchNumber ?? null
  const openMatch = expanded ?? nextMatch

  function entryFor(matchNumber: number, teamNumber: number): MatchScoutEntryWithMatch | null {
    return scoutMap?.[String(teamNumber)]?.find(e => e.matchNumber === matchNumber) ?? null
  }

  const myAssignments = useMemo(() => {
    if (!assignments || !scoutName) return []
    return Object.entries(assignments)
      .filter(([, name]) => name === scoutName)
      .map(([key]) => {
        const [m, station] = key.split(':')
        const match = schedule.find(x => x.matchNumber === Number(m))
        const team = match?.teams.find(t => t.station === station)
        return match && team ? { match, team } : null
      })
      .filter((a): a is { match: HybridMatch; team: MatchTeam } => a !== null)
      .sort((a, b) => a.match.matchNumber - b.match.matchNumber)
  }, [assignments, scoutName, schedule])

  const todo = myAssignments.filter(a => !entryFor(a.match.matchNumber, a.team.teamNumber))
  const upNext = todo[0] ?? null

  function open(match: HybridMatch, team: MatchTeam) {
    setSheet({
      matchNumber: match.matchNumber,
      matchPlayed: match.scoreRedFinal !== null,
      team,
      color: team.station.startsWith('Red') ? 'red' : 'blue',
    })
  }

  function handleSaved(target: SheetTarget, entry: MatchScoutEntry) {
    const key = String(target.team.teamNumber)
    mutateScout(prev => {
      const next = { ...(prev ?? {}) }
      const list = (next[key] ?? []).filter(e => e.matchNumber !== target.matchNumber)
      next[key] = [...list, { ...entry, matchNumber: target.matchNumber }]
      return next
    }, { revalidate: false })
  }

  if (isLoading) return <p className="text-sm text-zinc-500 py-10 text-center">Loading schedule…</p>
  if (!schedule.length) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-6 text-center">
        <p className="text-sm text-zinc-300 font-medium">Match schedule isn&apos;t published yet</p>
        <p className="text-xs text-zinc-500 mt-1">It usually appears the morning of the event. Pit scouting is open now.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Assignments */}
      {myAssignments.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-[11px] uppercase tracking-wider text-zinc-500">Your assignments</h2>
            <span className="text-[11px] text-zinc-500">{myAssignments.length - todo.length} of {myAssignments.length} done</span>
          </div>
          {upNext ? (
            <button
              onClick={() => open(upNext.match, upNext.team)}
              className={`w-full text-left rounded-2xl border px-4 py-4 mb-2 ${
                upNext.team.station.startsWith('Red')
                  ? 'border-red-500/50 bg-red-500/10 active:bg-red-500/20'
                  : 'border-blue-500/50 bg-blue-500/10 active:bg-blue-500/20'
              }`}
            >
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                Up next · Q{upNext.match.matchNumber} · {stationLabel(upNext.team.station)}
              </p>
              <p className="text-2xl font-bold text-zinc-100 leading-tight">{upNext.team.teamNumber}</p>
              <p className="text-sm text-zinc-400 truncate">{upNext.team.teamName}</p>
              <p className={`mt-3 text-sm font-semibold ${upNext.team.station.startsWith('Red') ? 'text-red-300' : 'text-blue-300'}`}>
                Tap to scout →
              </p>
            </button>
          ) : (
            <p className="text-sm text-green-400 mb-2">All your assignments are done. 🎉</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {myAssignments.map(a => {
              const done = !!entryFor(a.match.matchNumber, a.team.teamNumber)
              const red = a.team.station.startsWith('Red')
              return (
                <button
                  key={`${a.match.matchNumber}:${a.team.station}`}
                  onClick={() => open(a.match, a.team)}
                  className={`text-xs font-mono px-2 py-1 rounded-md border ${
                    done
                      ? 'border-zinc-800 text-zinc-600'
                      : red ? 'border-red-500/40 text-red-300' : 'border-blue-500/40 text-blue-300'
                  }`}
                >
                  Q{a.match.matchNumber} {a.team.teamNumber}{done ? ' ✓' : ''}
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* All matches */}
      <section>
        <h2 className="text-[11px] uppercase tracking-wider text-zinc-500 mb-2">All matches</h2>
        <div className="rounded-xl border border-zinc-800 overflow-hidden">
          {schedule.map(match => {
            const isOpen = openMatch === match.matchNumber
            const done = match.scoreRedFinal !== null
            const scouted = match.teams.filter(t => entryFor(match.matchNumber, t.teamNumber)).length
            return (
              <div key={match.matchNumber} className="border-b border-zinc-800 last:border-0">
                <button
                  onClick={() => setExpanded(isOpen ? -1 : match.matchNumber)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left ${isOpen ? 'bg-zinc-900' : 'active:bg-zinc-900'}`}
                >
                  <span className="font-mono font-semibold text-sm w-10 text-zinc-200">Q{match.matchNumber}</span>
                  <span className="flex-1 text-xs">
                    {match.matchNumber === nextMatch
                      ? <span className="text-green-400 font-semibold">Next up</span>
                      : done
                        ? <span className="text-zinc-500">
                            Final <span className="text-red-400">{match.scoreRedFinal}</span>–<span className="text-blue-400">{match.scoreBlueFinal}</span>
                          </span>
                        : <span className="text-zinc-600">Upcoming</span>}
                  </span>
                  <span className={`text-xs font-mono ${scouted === match.teams.length ? 'text-green-500' : 'text-zinc-500'}`}>
                    {scouted}/{match.teams.length}
                  </span>
                  {isOpen ? <ChevronDown className="w-4 h-4 text-zinc-500" /> : <ChevronRight className="w-4 h-4 text-zinc-600" />}
                </button>

                {isOpen && (
                  <div className="grid grid-cols-2 gap-2 px-3 pb-3 bg-zinc-900">
                    {(['Red', 'Blue'] as const).map(side => (
                      <div key={side} className="flex flex-col gap-2">
                        {match.teams.filter(t => t.station.startsWith(side)).map(team => {
                          const entry = entryFor(match.matchNumber, team.teamNumber)
                          const mine = !!entry && entry.scoutedBy === scoutName
                          const locked = !!entry && !mine && !isAdmin
                          const assignedTo = assignments?.[`${match.matchNumber}:${team.station}`]
                          const red = side === 'Red'
                          return (
                            <button
                              key={team.teamNumber}
                              disabled={locked}
                              onClick={() => open(match, team)}
                              className={`rounded-xl border px-3 py-3 text-left min-h-[84px] ${
                                red ? 'border-red-500/40 bg-red-500/10' : 'border-blue-500/40 bg-blue-500/10'
                              } ${locked ? 'opacity-50' : red ? 'active:bg-red-500/25' : 'active:bg-blue-500/25'}`}
                            >
                              <p className={`text-lg font-bold leading-tight ${red ? 'text-red-300' : 'text-blue-300'}`}>{team.teamNumber}</p>
                              <p className="text-[11px] text-zinc-400 truncate">{team.teamName}</p>
                              <p className="text-[11px] mt-1 flex items-center gap-1">
                                {entry ? (
                                  <span className="text-green-400 flex items-center gap-1">
                                    {locked ? <Lock className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                                    {mine ? 'You' : entry.scoutedBy}
                                  </span>
                                ) : assignedTo ? (
                                  <span className={assignedTo === scoutName ? 'text-sky-300' : 'text-zinc-500'}>
                                    {assignedTo === scoutName ? 'Assigned to you' : assignedTo}
                                  </span>
                                ) : (
                                  <span className="text-zinc-600">Not scouted</span>
                                )}
                              </p>
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {sheet && (
        <MatchScoutSheet
          config={config}
          season={season}
          eventCode={eventCode}
          matchNumber={sheet.matchNumber}
          team={sheet.team}
          color={sheet.color}
          saved={entryFor(sheet.matchNumber, sheet.team.teamNumber)}
          matchPlayed={sheet.matchPlayed}
          scoutName={scoutName}
          onClose={() => setSheet(null)}
          onSaved={entry => handleSaved(sheet, entry)}
        />
      )}
    </div>
  )
}

// ── Pit ──────────────────────────────────────────────────────────────────────

function PitTab({
  season, eventCode, config,
}: {
  season: string
  eventCode: string
  config: ReturnType<typeof getSeasonConfig>
}) {
  const { scoutName } = useScoutMode()
  const { data: teamsData } = useSWR<TeamsResponse>(`/api/ftc/${season}/teams?eventCode=${eventCode}`, fetcher)
  const { data: schedData } = useSWR<HybridScheduleResponse>(`/api/ftc/${season}/schedule/${eventCode}/qual/hybrid`, fetcher)
  const { data: pitMap, mutate: mutatePit } = useSWR<Record<string, PitScoutingData>>(
    `/api/pit/${season}/${eventCode}`,
    fetcher,
    { refreshInterval: 60_000 }
  )
  const [search, setSearch] = useState('')
  const [sheetTeam, setSheetTeam] = useState<{ teamNumber: number; teamName: string } | null>(null)

  const teams = useMemo(() => {
    const map = new Map<number, string>()
    for (const t of teamsData?.teams ?? []) map.set(t.teamNumber, t.nameShort)
    for (const m of schedData?.schedule ?? []) for (const t of m.teams) if (!map.has(t.teamNumber)) map.set(t.teamNumber, t.teamName)
    return [...map.entries()].map(([teamNumber, teamName]) => ({ teamNumber, teamName })).sort((a, b) => a.teamNumber - b.teamNumber)
  }, [teamsData, schedData])

  const q = search.trim().toLowerCase()
  const shown = q ? teams.filter(t => String(t.teamNumber).includes(q) || t.teamName.toLowerCase().includes(q)) : teams
  const doneCount = teams.filter(t => pitMap?.[String(t.teamNumber)]).length

  if (!teamsData && !schedData) return <p className="text-sm text-zinc-500 py-10 text-center">Loading teams…</p>
  if (!teams.length) {
    return <p className="text-sm text-zinc-500 py-10 text-center">The team list for this event isn&apos;t published yet.</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            inputMode="search"
            placeholder="Team number or name"
            className="w-full h-11 pl-9 pr-3 text-base rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-sky-500"
          />
        </div>
        <span className="text-xs text-zinc-500 shrink-0">{doneCount}/{teams.length} done</span>
      </div>

      <div className="rounded-xl border border-zinc-800 overflow-hidden">
        {shown.map(t => {
          const pit = pitMap?.[String(t.teamNumber)]
          return (
            <button
              key={t.teamNumber}
              onClick={() => setSheetTeam(t)}
              className="w-full flex items-center gap-3 px-4 py-3 border-b border-zinc-800 last:border-0 text-left active:bg-zinc-900"
            >
              <span className="font-mono font-bold text-base w-16 text-zinc-100">{t.teamNumber}</span>
              <span className="flex-1 min-w-0 text-sm text-zinc-400 truncate">{t.teamName}</span>
              {pit
                ? <span className="text-xs text-green-400 flex items-center gap-1 shrink-0"><Check className="w-3.5 h-3.5" />{String(pit._scoutedBy ?? '')}</span>
                : <span className="text-xs text-zinc-600 shrink-0">To do</span>}
            </button>
          )
        })}
      </div>

      {sheetTeam && (
        <PitScoutSheet
          config={config}
          season={season}
          eventCode={eventCode}
          team={sheetTeam}
          saved={pitMap?.[String(sheetTeam.teamNumber)] ?? null}
          scoutName={scoutName}
          onClose={() => setSheetTeam(null)}
          onSaved={data => mutatePit(prev => ({ ...(prev ?? {}), [String(sheetTeam.teamNumber)]: data }), { revalidate: false })}
        />
      )}
    </div>
  )
}
