'use client'

import { use, useMemo, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { ArrowUpDown } from 'lucide-react'
import { getSeasonConfig, NOVA_PYRA_TEAM, TIP_GRAMS } from '@/lib/season-config'
import {
  analyzeTeams, expectedLeavePark, projectPair,
  POLLINATOR1_TIPS, POLLINATOR2_TIPS, SWARM_POINTS,
  type BioBuzzScoresResponse, type ScoutMap, type TeamAnalysis, type PairProjection,
} from '@/lib/biobuzz'
import type { HybridScheduleResponse } from '@/lib/ftc-client'
import type { PickEntry, PickColumn } from '@/app/api/picklist/[season]/[eventCode]/[listId]/route'
import type { AlliancePick } from '@/app/api/alliance/[season]/[eventCode]/route'

const fetcher = (url: string) => fetch(url).then(r => r.json())

type SortKey =
  | 'team' | 'est' | 'tipOpr' | 'autoTip' | 'lp' | 'foul'
  | 'withTips' | 'p4' | 'p7' | 'swarm' | 'expRp' | 'proj'

interface Row {
  t: TeamAnalysis
  lp: number | null
  pair: PairProjection | null
  tier: PickColumn | null
  status: AlliancePick['status']
}

const TIER_STYLE: Record<PickColumn, { label: string; cls: string }> = {
  tier1: { label: 'T1', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  tier2: { label: 'T2', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' },
  dnp: { label: 'DNP', cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
  uncategorized: { label: '—', cls: 'border-zinc-800 text-zinc-600' },
}

const SOURCE_STYLE: Record<TeamAnalysis['estSource'], { label: string; title: string; cls: string }> = {
  scouted: { label: 'S', title: 'Mostly from our match scouting', cls: 'text-green-400' },
  blend: { label: 'B', title: 'Blend of a few scouted matches and official OPR', cls: 'text-amber-400' },
  official: { label: 'O', title: 'Official OPR only — not scouted yet', cls: 'text-zinc-500' },
  none: { label: '', title: '', cls: '' },
}

function pct(p: number | null | undefined) {
  if (p === null || p === undefined) return '—'
  return `${Math.round(p * 100)}%`
}

function pctTone(p: number | null | undefined) {
  if (p === null || p === undefined) return 'text-zinc-700'
  if (p >= 0.75) return 'text-emerald-400'
  if (p >= 0.5) return 'text-green-400'
  if (p >= 0.25) return 'text-yellow-400'
  return 'text-zinc-500'
}

const fx = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '—' : v.toFixed(d))
/** OPR-style estimates can dip just below zero; show those as 0 for students. */
const fx0 = (v: number | null | undefined, d = 1) => fx(v === null || v === undefined ? v : Math.max(0, v), d)

export default function PartnersPage({
  params,
}: {
  params: Promise<{ season: string; eventCode: string }>
}) {
  const { season, eventCode } = use(params)
  const config = getSeasonConfig(season)

  const { data: schedData } = useSWR<HybridScheduleResponse>(
    `/api/ftc/${season}/schedule/${eventCode}/qual/hybrid`, fetcher, { refreshInterval: 60_000 }
  )
  const { data: scoreData } = useSWR<BioBuzzScoresResponse>(
    config.partnerModel ? `/api/ftc/${season}/scores/${eventCode}/qual` : null, fetcher, { refreshInterval: 60_000 }
  )
  const { data: scoutMap } = useSWR<ScoutMap>(`/api/match-scout/${season}/${eventCode}`, fetcher, { refreshInterval: 60_000 })
  const { data: pickList } = useSWR<PickEntry[] | null>(`/api/picklist/${season}/${eventCode}/_admin`, fetcher)
  const { data: alliance } = useSWR<AlliancePick[] | null>(`/api/alliance/${season}/${eventCode}`, fetcher, { refreshInterval: 30_000 })

  const schedule = useMemo(() => schedData?.schedule ?? [], [schedData])
  const scores = useMemo(() => scoreData?.matchScores ?? [], [scoreData])
  const teams = useMemo(() => analyzeTeams(schedule, scores, scoutMap), [schedule, scores, scoutMap])
  const teamList = useMemo(() => Object.values(teams).sort((a, b) => a.teamNumber - b.teamNumber), [teams])

  const [ourPick, setOurPick] = useState<string | null>(null)
  const ourTeam = ourPick ?? (teams[Number(NOVA_PYRA_TEAM)] ? NOVA_PYRA_TEAM : '')
  const us = ourTeam ? teams[Number(ourTeam)] : undefined

  const [sortKey, setSortKey] = useState<SortKey>('expRp')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [hideTaken, setHideTaken] = useState(false)

  const rows = useMemo((): Row[] => {
    const tierOf = new Map((pickList ?? []).map(p => [p.teamNumber, p.column]))
    const statusOf = new Map((alliance ?? []).map(p => [p.teamNumber, p.status]))
    return teamList
      .filter(t => String(t.teamNumber) !== ourTeam)
      .map(t => ({
        t,
        lp: expectedLeavePark(t),
        pair: us ? projectPair(us, t) : null,
        tier: tierOf.get(t.teamNumber) ?? null,
        status: statusOf.get(t.teamNumber) ?? 'available',
      }))
  }, [teamList, ourTeam, us, pickList, alliance])

  const sorted = useMemo(() => {
    const val = (r: Row): number => {
      switch (sortKey) {
        case 'team': return r.t.teamNumber
        case 'est': return r.t.estGrams ?? -1
        case 'tipOpr': return r.t.tipOpr ?? -99
        case 'autoTip': return r.t.autoTipOpr ?? -99
        case 'lp': return r.lp ?? -1
        case 'foul': return r.t.foulOpr ?? 99
        case 'withTips': return r.pair?.expTips ?? -1
        case 'p4': return r.pair?.pPollinator1 ?? -1
        case 'p7': return r.pair?.pPollinator2 ?? -1
        case 'swarm': return r.pair?.pSwarm ?? -1
        case 'proj': return r.pair?.projPoints ?? -1
        case 'expRp': default: return r.pair ? r.pair.expRp + r.pair.projPoints / 1000 : -1
      }
    }
    return rows
      .filter(r => !hideTaken || r.status === 'available')
      .sort((a, b) => (sortDir === 'asc' ? val(a) - val(b) : val(b) - val(a)))
  }, [rows, sortKey, sortDir, hideTaken])

  function toggleSort(k: SortKey) {
    if (k === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(k); setSortDir(k === 'foul' || k === 'team' ? 'asc' : 'desc') }
  }

  if (!config.partnerModel) {
    return <p className="text-sm text-zinc-500 py-12 text-center">Partner analysis is only set up for the BioBuzz season.</p>
  }
  if (!schedData || !scoreData) return <p className="text-sm text-zinc-500 py-12 text-center">Loading…</p>
  if (!teamList.length) return <p className="text-sm text-zinc-500 py-12 text-center">No match schedule yet.</p>

  const scoredMatches = scores.length

  const ourLp = us ? expectedLeavePark(us) : null

  return (
    <div className="flex flex-col gap-5">
      {/* Controls + our robot */}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs text-zinc-500 mb-1">Our robot</label>
          <select
            value={ourTeam}
            onChange={e => setOurPick(e.target.value)}
            className="h-9 px-3 text-sm rounded-md border border-zinc-700 bg-zinc-900 text-zinc-200 focus:outline-none focus:border-sky-500"
          >
            <option value="">— choose —</option>
            {teamList.map(t => (
              <option key={t.teamNumber} value={t.teamNumber}>{t.teamNumber} · {t.teamName}</option>
            ))}
          </select>
        </div>

        {us && (
          <div className="flex flex-wrap gap-2">
            <Stat label="Our est TIPs" value={us.estGrams !== null ? (us.estGrams / TIP_GRAMS).toFixed(2) : '—'} />
            <Stat label="TIP OPR" value={fx0(us.tipOpr, 2)} />
            <Stat label="LEAVE + PARK" value={fx(ourLp)} />
            <Stat label="Fouls given / match" value={fx0(us.foulOpr)} />
          </div>
        )}

        <label className="ml-auto flex items-center gap-2 text-xs text-zinc-400 select-none">
          <input type="checkbox" checked={hideTaken} onChange={e => setHideTaken(e.target.checked)} />
          Hide taken / declined
        </label>
      </div>

      {!us && (
        <p className="text-sm text-amber-400/80">
          Team {NOVA_PYRA_TEAM} isn&apos;t in this event&apos;s schedule — choose a robot above to see &quot;with us&quot; projections.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-800">
        <table className="w-full min-w-[980px]">
          <thead>
            <tr className="bg-zinc-900 border-b border-zinc-800">
              <th className="py-2 px-2.5 text-[11px] font-medium text-zinc-500 text-left w-10">Pick</th>
              <SortTh current={sortKey} onSort={toggleSort} label="Team" k="team" className="text-left" />
              <SortTh current={sortKey} onSort={toggleSort} label="Est TIPs" k="est" title="TIPs per match this robot's launched weight is worth, including pieces left in the CELL at the end (S = scouted, B = blend, O = official only)" />
              <SortTh current={sortKey} onSort={toggleSort} label="TIP OPR" k="tipOpr" title="Official only: this robot's share of completed alliance TIPs" />
              <SortTh current={sortKey} onSort={toggleSort} label="Auto TIP" k="autoTip" title="Official: share of alliance TIPs scored in auto" />
              <SortTh current={sortKey} onSort={toggleSort} label="L+P" k="lp" title="Official LEAVE + AUTO PARK + PARK points per match" />
              <SortTh current={sortKey} onSort={toggleSort} label="Fouls" k="foul" title="Official: foul points this robot gives the opponent per match (lower is better)" />
              <th className="w-px bg-zinc-800" />
              <SortTh current={sortKey} onSort={toggleSort} label="TIPs" k="withTips" title="Projected alliance TIPs with our robot" className="bg-sky-500/5" />
              <SortTh current={sortKey} onSort={toggleSort} label={`≥${POLLINATOR1_TIPS} TIPs`} k="p4" title="Chance of POLLINATOR 1 RP together" className="bg-sky-500/5" />
              <SortTh current={sortKey} onSort={toggleSort} label={`≥${POLLINATOR2_TIPS} TIPs`} k="p7" title="Chance of POLLINATOR 2 RP together" className="bg-sky-500/5" />
              <SortTh current={sortKey} onSort={toggleSort} label="SWARM" k="swarm" title={`Chance our LEAVE + PARK total reaches ${SWARM_POINTS}`} className="bg-sky-500/5" />
              <SortTh current={sortKey} onSort={toggleSort} label="Exp RP" k="expRp" title="Expected bonus RP per match together (not counting the win)" className="bg-sky-500/5" />
              <SortTh current={sortKey} onSort={toggleSort} label="Proj pts" k="proj" title="Projected alliance points from TIPs + LEAVE + PARK" className="bg-sky-500/5" />
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ t, lp, pair, tier, status }) => {
              const src = SOURCE_STYLE[t.estSource]
              const inactive = status !== 'available'
              return (
                <tr key={t.teamNumber} className={`border-b border-zinc-800 hover:bg-zinc-900/60 ${inactive ? 'opacity-40' : ''}`}>
                  <td className="py-2 px-2.5">
                    {inactive ? (
                      <span className="text-[10px] text-zinc-500">{status === 'taken' ? 'Taken' : 'Declined'}</span>
                    ) : tier ? (
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${TIER_STYLE[tier].cls}`}>{TIER_STYLE[tier].label}</span>
                    ) : null}
                  </td>
                  <td className="py-2 px-2.5">
                    <Link href={`/events/${season}/${eventCode}/teams/${t.teamNumber}`} className="text-sm font-bold text-sky-400 hover:underline">
                      {t.teamNumber}
                    </Link>
                    <span className="block text-[10px] text-zinc-600 truncate max-w-[150px]">{t.teamName}</span>
                  </td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-200 whitespace-nowrap">
                    {t.estGrams !== null ? (t.estGrams / TIP_GRAMS).toFixed(2) : '—'}
                    {src.label && <span title={src.title} className={`ml-1 text-[10px] font-sans font-bold ${src.cls}`}>{src.label}</span>}
                    {t.scoutedMatches > 0 && <span className="block text-[10px] text-zinc-600 font-sans">{t.scoutedMatches} scouted</span>}
                  </td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-400">{fx0(t.tipOpr, 2)}</td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-400">{fx0(t.autoTipOpr, 2)}</td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-400">{fx(lp)}</td>
                  <td className={`py-2 px-2.5 text-right text-sm font-mono ${t.foulOpr !== null && t.foulOpr >= 5 ? 'text-red-400' : 'text-zinc-500'}`}>{fx0(t.foulOpr)}</td>
                  <td className="bg-zinc-800" />
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-200 bg-sky-500/5">{fx(pair?.expTips, 1)}</td>
                  <td className={`py-2 px-2.5 text-right text-sm font-mono bg-sky-500/5 ${pctTone(pair?.pPollinator1)}`}>{pct(pair?.pPollinator1)}</td>
                  <td className={`py-2 px-2.5 text-right text-sm font-mono bg-sky-500/5 ${pctTone(pair?.pPollinator2)}`}>{pct(pair?.pPollinator2)}</td>
                  <td className={`py-2 px-2.5 text-right text-sm font-mono bg-sky-500/5 ${pctTone(pair?.pSwarm)}`}>{pct(pair?.pSwarm)}</td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono font-bold text-sky-300 bg-sky-500/5">{fx(pair?.expRp, 2)}</td>
                  <td className="py-2 px-2.5 text-right text-sm font-mono text-zinc-200 bg-sky-500/5">{pair ? Math.round(pair.projPoints) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="text-xs text-zinc-500 leading-relaxed max-w-3xl space-y-1.5">
        <p>
          <span className="text-zinc-400 font-medium">How this works.</span>{' '}
          Each robot&apos;s launched weight per match comes from our scouting (POLLEN 25 g, NECTAR 40 g) and from the
          official TIP counts ({scoredMatches} matches scored so far). Scouting takes over as more matches are scouted.
          With us, the two weights add up and every {TIP_GRAMS} g is a TIP; the percentages use how much each robot
          varies match to match.
        </p>
        <p>
          LEAVE, PARK and foul numbers are official. The blue columns are bonus RP and points only; they don&apos;t include
          the win, defense, or FLOWER / GARDEN points. Early in an event, treat close numbers as ties.
        </p>
      </div>
    </div>
  )
}

function SortTh({ label, k, title, className = '', current, onSort }: {
  label: string
  k: SortKey
  title?: string
  className?: string
  current: SortKey
  onSort: (k: SortKey) => void
}) {
  const active = current === k
  return (
    <th
      onClick={() => onSort(k)}
      title={title}
      className={`py-2 px-2.5 text-[11px] font-medium text-zinc-500 cursor-pointer hover:text-zinc-300 select-none whitespace-nowrap text-right ${className}`}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        <ArrowUpDown className={`w-3 h-3 ${active ? 'text-sky-400' : 'text-zinc-700'}`} />
      </span>
    </th>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5">
      <p className="text-[10px] text-zinc-500">{label}</p>
      <p className="text-base font-mono font-bold text-zinc-100">{value}</p>
    </div>
  )
}
