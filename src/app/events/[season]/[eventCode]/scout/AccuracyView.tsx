'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { POLLEN_GRAMS, START_CELL_GRAMS } from '@/lib/season-config'
import {
  accuracyChecks, scoutAccuracy, FLAG_PIECES,
  type BioBuzzScoresResponse, type ScoutMap,
} from '@/lib/biobuzz'
import type { HybridMatch } from '@/lib/ftc-client'

const fetcher = (url: string) => fetch(url).then(r => r.json())

const pieces = (g: number | null) => (g === null ? '—' : (g / POLLEN_GRAMS).toFixed(1))

/** Compares match scouting with the official FTC results: alliance CELL weight
 *  vs official TIPs, and each LEAVE / PARK answer vs the official per-robot value. */
export function AccuracyView({
  season,
  eventCode,
  schedule,
  allMatchScout,
}: {
  season: string
  eventCode: string
  schedule: HybridMatch[]
  allMatchScout: ScoutMap | undefined
}) {
  const { data: scoreData } = useSWR<BioBuzzScoresResponse>(
    `/api/ftc/${season}/scores/${eventCode}/qual`, fetcher, { refreshInterval: 60_000 }
  )
  const [problemsOnly, setProblemsOnly] = useState(true)

  const checks = useMemo(
    () => accuracyChecks(schedule, scoreData?.matchScores ?? [], allMatchScout),
    [schedule, scoreData, allMatchScout]
  )
  const scouts = useMemo(() => scoutAccuracy(checks), [checks])

  if (!scoreData || !allMatchScout) return <p className="text-zinc-500 text-sm py-12 text-center">Loading…</p>
  if (!checks.length) return <p className="text-zinc-500 text-sm py-12 text-center">No official match results yet.</p>

  const robotsPlayed = checks.reduce((a, c) => a + c.robots.length, 0)
  const robotsScouted = checks.reduce((a, c) => a + c.robots.filter(r => r.scoutedBy).length, 0)
  const compared = checks.filter(c => c.diffPieces !== null)
  const flagged = checks.filter(c => c.flagged)
  const avgAbs = compared.length ? compared.reduce((a, c) => a + Math.abs(c.diffPieces!), 0) / compared.length : null
  const bias = compared.length ? compared.reduce((a, c) => a + c.diffPieces!, 0) / compared.length : null
  const shown = problemsOnly ? flagged : checks

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile label="Robots scouted" value={`${robotsScouted} / ${robotsPlayed}`} />
        <Tile label="Alliances compared" value={String(compared.length)} hint="Both robots scouted" />
        <Tile label="Avg gap" value={avgAbs === null ? '—' : `${avgAbs.toFixed(1)} pcs`} hint="Per alliance, POLLEN-equivalent" />
        <Tile label="Need a second look" value={String(flagged.length)} warn={flagged.length > 0} />
      </div>

      {bias !== null && compared.length >= 6 && Math.abs(bias) >= 3 && (
        <p className="text-xs text-amber-400/90 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2">
          Scouts are consistently {Math.abs(bias).toFixed(1)} pieces {bias < 0 ? 'under' : 'over'} the official results.
          {bias < 0 && START_CELL_GRAMS === 0 &&
            ' If this holds across scouts, the 3 staged NECTAR probably start in the upward CELL — set START_CELL_GRAMS to 120 in season-config.'}
        </p>
      )}

      {/* Per scout */}
      {scouts.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full min-w-[520px] text-xs">
            <thead>
              <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-500">
                <th className="text-left font-medium py-2 px-3">Scout</th>
                <th className="text-right font-medium py-2 px-3">Entries</th>
                <th className="text-right font-medium py-2 px-3" title="LEAVE, AUTO PARK and PARK answers that match the official result">Yes/No correct</th>
                <th className="text-right font-medium py-2 px-3" title="Average gap on alliances where both robots were scouted">Avg piece gap</th>
              </tr>
            </thead>
            <tbody>
              {scouts.map(s => {
                const ynPct = s.ynChecked ? s.ynCorrect / s.ynChecked : null
                return (
                  <tr key={s.scout} className="border-b border-zinc-800 last:border-0">
                    <td className="py-2 px-3 text-zinc-200">{s.scout}</td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-400">{s.entries}</td>
                    <td className={`py-2 px-3 text-right font-mono ${ynPct === null ? 'text-zinc-700' : ynPct >= 0.95 ? 'text-green-400' : ynPct >= 0.85 ? 'text-yellow-400' : 'text-red-400'}`}>
                      {ynPct === null ? '—' : `${s.ynCorrect}/${s.ynChecked} · ${Math.round(ynPct * 100)}%`}
                    </td>
                    <td className={`py-2 px-3 text-right font-mono ${s.avgAbsDiffPieces === null ? 'text-zinc-700' : s.avgAbsDiffPieces < 2 ? 'text-green-400' : s.avgAbsDiffPieces < FLAG_PIECES ? 'text-yellow-400' : 'text-red-400'}`}>
                      {s.avgAbsDiffPieces === null ? '—' : `${s.avgAbsDiffPieces.toFixed(1)} (${s.alliancesCompared})`}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Per alliance */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Match by match</h3>
          <label className="flex items-center gap-2 text-xs text-zinc-400 select-none">
            <input type="checkbox" checked={problemsOnly} onChange={e => setProblemsOnly(e.target.checked)} />
            Only show problems
          </label>
        </div>
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-500">
                <th className="text-left font-medium py-2 px-3">Match</th>
                <th className="text-left font-medium py-2 px-3">Robots (scout · pieces)</th>
                <th className="text-right font-medium py-2 px-3">Scouted</th>
                <th className="text-right font-medium py-2 px-3" title="Official TIPs × 8 + pieces left in the CELL">Official</th>
                <th className="text-right font-medium py-2 px-3">Gap</th>
                <th className="text-left font-medium py-2 px-3">Issues</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(c => {
                const red = c.color === 'Red'
                const issues = c.robots.flatMap(r => r.mismatches.map(m => `${r.teamNumber} ${m}`))
                if (c.diffPieces !== null && Math.abs(c.diffPieces) >= FLAG_PIECES) {
                  issues.unshift(`Pieces off by ${Math.abs(c.diffPieces).toFixed(0)} — re-watch`)
                }
                return (
                  <tr key={`${c.matchNumber}${c.color}`} className={`border-b border-zinc-800 last:border-0 ${c.flagged ? 'bg-amber-500/5' : ''}`}>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <Link href={`/events/${season}/${eventCode}/scout?match=${c.matchNumber}`} className="font-mono text-sky-400 hover:underline">Q{c.matchNumber}</Link>
                      <span className={`ml-1.5 ${red ? 'text-red-400' : 'text-blue-400'}`}>{c.color}</span>
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                        {c.robots.map(r => (
                          <span key={r.teamNumber} className="whitespace-nowrap">
                            <span className="font-mono text-zinc-200">{r.teamNumber}</span>
                            <span className="text-zinc-600"> · {r.scoutedBy ?? 'not scouted'}{r.scoutedGrams !== null ? ` · ${pieces(r.scoutedGrams)}` : ''}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-300">{pieces(c.scoutedGrams)}</td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-300" title={`${c.officialTips} TIPs + ${c.leftoverPieces} left in CELL`}>
                      {pieces(c.officialGrams)}
                      <span className="text-zinc-600 font-sans"> ({c.officialTips}T+{c.leftoverPieces})</span>
                    </td>
                    <td className={`py-2 px-3 text-right font-mono ${c.diffPieces === null ? 'text-zinc-700' : Math.abs(c.diffPieces) >= FLAG_PIECES ? 'text-amber-400 font-bold' : 'text-zinc-400'}`}>
                      {c.diffPieces === null ? '—' : `${c.diffPieces > 0 ? '+' : ''}${c.diffPieces.toFixed(1)}`}
                    </td>
                    <td className="py-2 px-3 text-amber-300/90">{issues.join(' · ')}</td>
                  </tr>
                )
              })}
              {shown.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-zinc-600">
                  {robotsScouted === 0 ? 'No match scouting for this event yet.' : 'Nothing to re-check. 🎯'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-zinc-600 mt-2">
          Pieces are POLLEN-equivalent (NECTAR counts as 1.6). A gap of {FLAG_PIECES}+ pieces (half a TIP) or any LEAVE / PARK
          mismatch gets flagged. Official LEAVE / PARK come from the FTC API&apos;s robot 1 / robot 2 fields.
        </p>
      </div>
    </div>
  )
}

function Tile({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2">
      <p className="text-[11px] text-zinc-500">{label}</p>
      <p className={`text-lg font-mono font-bold ${warn ? 'text-amber-400' : 'text-zinc-100'}`}>{value}</p>
      {hint && <p className="text-[10px] text-zinc-600">{hint}</p>}
    </div>
  )
}
