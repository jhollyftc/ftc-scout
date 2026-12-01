'use client'

import { use, useEffect, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { ExternalLink, ChevronDown, ChevronUp } from 'lucide-react'
import { useScoutMode } from '@/lib/scout-mode'
import { calculateOPR } from '@/lib/opr'
import { getSeasonConfig } from '@/lib/season-config'
import { RobotPhoto } from '@/components/RobotPhoto'
import { PitFormField } from '@/components/PitFormField'
import type { TeamsResponse, HybridScheduleResponse, EventsResponse } from '@/lib/ftc-client'
import type { PitScoutingData } from '@/app/api/pit/[season]/[eventCode]/[teamNumber]/route'
import type { PhotosResponse } from '@/app/api/photos/[season]/[eventCode]/[teamNumber]/route'

const fetcher = (url: string) => fetch(url).then(r => r.json())

export default function TeamProfilePage({
  params,
}: {
  params: Promise<{ season: string; eventCode: string; teamNumber: string }>
}) {
  const { season, eventCode, teamNumber } = use(params)
  const teamNum = Number(teamNumber)
  const { isScout } = useScoutMode()

  const { data: teamData } = useSWR<TeamsResponse>(
    `/api/ftc/${season}/teams?teamNumber=${teamNumber}`,
    fetcher
  )

  const { data: schedData } = useSWR<HybridScheduleResponse>(
    `/api/ftc/${season}/schedule/${eventCode}/qual/hybrid`,
    fetcher,
    { refreshInterval: 30_000 }
  )

  const { data: photoData, mutate: mutatePhoto } = useSWR<PhotosResponse>(
    `/api/photos/${season}/${eventCode}/${teamNumber}`,
    fetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false }
  )

  const { data: eventsData } = useSWR<EventsResponse>(
    `/api/ftc/${season}/events?teamNumber=${teamNumber}`,
    fetcher
  )

  const { data: pitData, mutate: mutatePit } = useSWR<PitScoutingData | null>(
    isScout ? `/api/pit/${season}/${eventCode}/${teamNumber}` : null,
    fetcher,
    { fallbackData: null, revalidateOnFocus: false, revalidateOnReconnect: false }
  )

  const team = teamData?.teams[0]
  const schedule = schedData?.schedule ?? []
  const opr = calculateOPR(schedule)
  const teamOpr = opr[teamNum]

  const myMatches = schedule
    .filter(m => m.teams.some(t => t.teamNumber === teamNum))
    .sort((a, b) => a.matchNumber - b.matchNumber)

  const wlt = myMatches.reduce(
    (acc, m) => {
      const onRed = m.teams.find(t => t.teamNumber === teamNum)?.station.startsWith('Red')
      const done = m.scoreRedFinal !== null
      if (!done) return acc
      const won = onRed ? m.redWins : m.blueWins
      const lost = onRed ? m.blueWins : m.redWins
      return {
        w: acc.w + (won ? 1 : 0),
        l: acc.l + (lost ? 1 : 0),
        t: acc.t + (!won && !lost ? 1 : 0),
      }
    },
    { w: 0, l: 0, t: 0 }
  )

  return (
    <div className="max-w-4xl">
      {/* Team header */}
      <div className="mb-6">
        <div className="flex items-baseline gap-3">
          <h2 className="text-2xl font-bold text-zinc-100">{teamNumber}</h2>
          {team && <span className="text-zinc-400 text-lg">{team.nameShort}</span>}
        </div>
        {team && (
          <p className="text-zinc-500 text-sm mt-1">
            {[team.schoolName, team.city, team.stateProv, team.country !== 'US' ? team.country : null]
              .filter(Boolean)
              .join(' · ')}
            {team.rookieYear ? ` · Rookie ${team.rookieYear}` : ''}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
        {/* Left column: photo */}
        <div className="flex flex-col gap-3">
          <RobotPhoto
            url={photoData?.url ?? null}
            history={photoData?.history ?? []}
            currentEventCode={eventCode}
            season={season}
            eventCode={eventCode}
            teamNumber={teamNumber}
            onUploaded={() => {
              fetch(`/api/photos/${season}/${eventCode}/${teamNumber}`, { cache: 'reload' })
                .then(r => r.json())
                .then(data => mutatePhoto(data, { revalidate: false }))
            }}
            isScout={isScout}
            getEventName={(code) => eventsData?.events.find(e => e.code === code)?.name ?? code}
          />
          <a
            href={`https://ftcscout.org/teams/${teamNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors py-1"
          >
            <ExternalLink className="w-3 h-3" />
            View on FTC Scout
          </a>
        </div>

        {/* Right column: stats + match history */}
        <div className="flex flex-col gap-5">
          {/* OPR stats */}
          {teamOpr && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Stat label="nOPR" value={teamOpr.nopr.toFixed(1)} accent />
              <Stat label="OPR" value={teamOpr.total.toFixed(1)} />
              <Stat label="Auto OPR" value={teamOpr.auto.toFixed(1)} />
              <Stat label="Teleop OPR" value={teamOpr.teleop.toFixed(1)} />
            </div>
          )}

          {/* W-L-T */}
          {myMatches.some(m => m.scoreRedFinal !== null) && (
            <div className="flex gap-4">
              <Stat label="Wins" value={String(wlt.w)} accent />
              <Stat label="Losses" value={String(wlt.l)} />
              <Stat label="Ties" value={String(wlt.t)} />
            </div>
          )}

          {/* Pit scouting */}
          {isScout && (
            <PitScoutingForm
              season={season}
              eventCode={eventCode}
              teamNumber={teamNumber}
              saved={pitData ?? null}
              onSave={(data) => mutatePit(data, { revalidate: false })}
            />
          )}

          {/* Match history */}
          <div>
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">
              Match History
            </h3>
            {myMatches.length === 0 ? (
              <p className="text-zinc-600 text-sm">No matches scheduled yet.</p>
            ) : (
              <div className="rounded-lg border border-zinc-800 overflow-hidden overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-zinc-900">
                      <th className="text-left py-2 px-3 text-xs text-zinc-500 font-medium w-14">Match</th>
                      <th className="text-left py-2 px-3 text-xs text-zinc-500 font-medium w-12">Side</th>
                      <th className="text-left py-2 px-3 text-xs text-zinc-500 font-medium">Partners</th>
                      <th className="text-left py-2 px-3 text-xs text-zinc-500 font-medium">Opponents</th>
                      <th className="text-right py-2 px-3 text-xs text-zinc-500 font-medium whitespace-nowrap">Score</th>
                      <th className="text-right py-2 px-3 text-xs text-zinc-500 font-medium w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {myMatches.map(m => {
                      const myTeam = m.teams.find(t => t.teamNumber === teamNum)!
                      const onRed = myTeam.station.startsWith('Red')
                      const partners = m.teams.filter(
                        t => t.teamNumber !== teamNum && t.station.startsWith(onRed ? 'Red' : 'Blue')
                      )
                      const opponents = m.teams.filter(
                        t => t.station.startsWith(onRed ? 'Blue' : 'Red')
                      )
                      const done = m.scoreRedFinal !== null
                      const myScore = done ? (onRed ? m.scoreRedFinal : m.scoreBlueFinal) : null
                      const oppScore = done ? (onRed ? m.scoreBlueFinal : m.scoreRedFinal) : null
                      const won = done && (onRed ? m.redWins : m.blueWins)
                      const lost = done && (onRed ? m.blueWins : m.redWins)
                      const allyColor = onRed ? 'text-red-400' : 'text-blue-400'
                      const oppColor = onRed ? 'text-blue-400' : 'text-red-400'

                      return (
                        <tr key={m.matchNumber} className="border-b border-zinc-800 hover:bg-zinc-900/60 transition-colors">
                          <td className="py-2.5 px-3 text-xs font-mono text-zinc-500">
                            {isScout ? (
                              <Link
                                href={`/events/${season}/${eventCode}/scout?match=${m.matchNumber}`}
                                className="hover:text-sky-400 transition-colors"
                              >
                                Q{m.matchNumber}
                              </Link>
                            ) : (
                              <>Q{m.matchNumber}</>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`text-xs font-medium ${allyColor}`}>
                              {onRed ? 'Red' : 'Blue'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="grid grid-cols-2 gap-x-4">
                              {partners.map(t => (
                                <Link
                                  key={t.teamNumber}
                                  href={`/events/${season}/${eventCode}/teams/${t.teamNumber}`}
                                  className={`group min-w-0 ${allyColor}`}
                                >
                                  <span className="text-xs font-medium group-hover:underline block">{t.teamNumber}</span>
                                  <span className="text-[10px] text-zinc-600 block truncate">{t.teamName}</span>
                                </Link>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="grid grid-cols-2 gap-x-4">
                              {opponents.map(t => (
                                <Link
                                  key={t.teamNumber}
                                  href={`/events/${season}/${eventCode}/teams/${t.teamNumber}`}
                                  className={`group min-w-0 ${oppColor}`}
                                >
                                  <span className="text-xs font-medium group-hover:underline block">{t.teamNumber}</span>
                                  <span className="text-[10px] text-zinc-600 block truncate">{t.teamName}</span>
                                </Link>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {done ? (
                              <span className="text-xs font-mono">
                                <span className={won ? `font-bold ${allyColor}` : 'text-zinc-400'}>{myScore}</span>
                                <span className="text-zinc-700 mx-1">–</span>
                                <span className={lost ? `font-bold ${oppColor}` : 'text-zinc-400'}>{oppScore}</span>
                              </span>
                            ) : (
                              <span className="text-xs text-zinc-700">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {done ? (
                              <span className={`text-xs font-semibold ${
                                won ? 'text-green-400' : lost ? 'text-red-400' : 'text-zinc-500'
                              }`}>
                                {won ? 'W' : lost ? 'L' : 'T'}
                              </span>
                            ) : (
                              <span className="text-xs text-zinc-700">—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Season events */}
          {eventsData?.events && eventsData.events.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                Events This Season
              </h3>
              <div className="flex flex-col gap-1.5">
                {eventsData.events
                  .filter(e => e.published)
                  .sort((a, b) => new Date(a.dateStart).getTime() - new Date(b.dateStart).getTime())
                  .map(e => {
                    const isCurrent = e.code === eventCode
                    return (
                      <Link
                        key={e.code}
                        href={`/events/${season}/${e.code}/teams/${teamNumber}`}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          isCurrent
                            ? 'border-sky-500/30 bg-sky-500/5 text-zinc-300'
                            : 'border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span className="truncate">{e.name}</span>
                        <span className="text-zinc-600 font-mono shrink-0">
                          {new Date(e.dateStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </span>
                      </Link>
                    )
                  })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Pit Scouting Form ────────────────────────────────────────────────────────

function PitScoutingForm({
  season, eventCode, teamNumber, saved, onSave,
}: {
  season: string
  eventCode: string
  teamNumber: string
  saved: PitScoutingData | null
  onSave: (data: PitScoutingData) => void
}) {
  const config = getSeasonConfig(season)
  const { pitFields } = config
  const { scoutName } = useScoutMode()

  function emptyForm(): PitScoutingData {
    return Object.fromEntries(pitFields.map(f => [f.key, f.type === 'rating' ? null : '']))
  }

  const [expanded, setExpanded] = useState(false)
  const [form, setForm] = useState<PitScoutingData>(saved ?? emptyForm())
  const [saving, setSaving] = useState(false)
  const [savedOk, setSavedOk] = useState(false)

  useEffect(() => { if (saved) setForm(saved) }, [saved])

  function setField(key: string, value: string | number | null) {
    setForm(f => ({ ...f, [key]: value }))
    setSavedOk(false)
  }

  async function handleSave() {
    setSaving(true)
    try {
      await fetch(`/api/pit/${season}/${eventCode}/${teamNumber}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, _scoutedBy: scoutName ?? 'unknown' }),
      })
      onSave(form)
      setSavedOk(true)
      setExpanded(false)
    } finally {
      setSaving(false)
    }
  }

  const hasSavedData =
    saved &&
    Object.entries(saved)
      .filter(([k]) => !k.startsWith('_'))
      .some(([, v]) => v !== null && v !== '')

  const selectClass = 'w-full h-8 px-2 text-xs rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 focus:outline-none focus:border-sky-500 appearance-none'
  const textareaClass = 'w-full px-2.5 py-2 text-xs rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-sky-500 resize-none'
  const numberClass = 'w-full h-8 px-2.5 text-xs rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 focus:outline-none focus:border-sky-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Pit Scouting</h3>
        <button
          onClick={() => setExpanded(v => !v)}
          className="text-zinc-600 hover:text-zinc-300 transition-colors"
          aria-label={expanded ? 'Collapse' : 'Expand'}
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Collapsed summary */}
      {!expanded && (
        <button
          onClick={() => setExpanded(true)}
          className="w-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 text-left hover:border-zinc-600 transition-colors"
        >
          {hasSavedData ? (
            <div className="flex flex-wrap gap-1.5 items-center">
              {pitFields.map(field => {
                const value = form[field.key]
                if (value === null || value === '') return null
                const display = field.key === 'notes'
                  ? String(value).slice(0, 50) + (String(value).length > 50 ? '…' : '')
                  : field.type === 'rating'
                  ? `${field.label}: ${value}/5`
                  : String(value)
                return (
                  <span
                    key={field.key}
                    className={`text-[10px] rounded px-1.5 py-0.5 ${
                      field.key === 'notes'
                        ? 'text-zinc-500'
                        : field.type === 'rating'
                        ? 'bg-sky-500/10 text-sky-300'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {display}
                  </span>
                )
              })}
              {saved._scoutedBy && (
                <span className="text-[10px] text-zinc-600 w-full mt-0.5">Scouted by {saved._scoutedBy}</span>
              )}
            </div>
          ) : (
            <span className="text-xs text-zinc-600 italic">Not yet scouted — click to fill in</span>
          )}
        </button>
      )}

      {/* Expanded form */}
      {expanded && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 flex flex-col gap-3">
          {pitFields.map(field => (
            <PitFormField
              key={field.key}
              field={field}
              value={form[field.key] ?? (field.type === 'rating' ? null : '')}
              onChange={v => setField(field.key, v)}
              selectClass={selectClass}
              textareaClass={textareaClass}
              numberClass={numberClass}
            />
          ))}

          <div className="flex items-center gap-3">
            <button
              onClick={handleSave}
              disabled={saving}
              className="h-8 px-4 text-xs rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={() => { setExpanded(false); setSavedOk(false) }}
              className="h-8 px-3 text-xs rounded-md border border-zinc-700 text-zinc-500 hover:text-zinc-300 hover:border-zinc-500 transition-colors"
            >
              Cancel
            </button>
            {savedOk && <span className="text-xs text-green-400">Saved ✓</span>}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Shared sub-components ────────────────────────────────────────────────────

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2">
      <p className="text-xs text-zinc-500 mb-0.5">{label}</p>
      <p className={`text-lg font-bold font-mono ${accent ? 'text-sky-300' : 'text-zinc-200'}`}>{value}</p>
    </div>
  )
}
