// BioBuzz (2026–27) analytics: official per-alliance score details from the
// FTC API combined with match scouting, used by the Partners page and the
// Scout accuracy check.

import { solveLeastSquares } from './opr'
import type { HybridMatch } from './ftc-client'
import {
  entryGrams, leaveParkPts, POLLEN_GRAMS, START_CELL_GRAMS, TIP_GRAMS, TIP_POINTS,
  type MatchScoutEntryWithMatch,
} from './season-config'

// RP thresholds for "All Other Events" (Table 10-3). Championship values TBA.
export const POLLINATOR1_TIPS = 4
export const POLLINATOR2_TIPS = 7
export const SWARM_POINTS = 16

// ── FTC API shapes (GET {season}/scores/{event}/qual) ────────────────────────

export interface BioBuzzAlliance {
  alliance: 'Red' | 'Blue'
  autoHiveTips: number
  teleopHiveTips: number
  /** Pieces still in the upward CELL at match end */
  teleopHivePollenNectar: number
  autoRobot1Leave: boolean
  autoRobot2Leave: boolean
  autoRobot1Park: boolean
  autoRobot2Park: boolean
  teleopRobot1Park: boolean
  teleopRobot2Park: boolean
  /** Foul points this alliance gave to the opponent */
  foulPointsCommitted: number
  majorFouls: number
  minorFouls: number
  preFoulTotal: number
  totalPoints: number
  swarmRP: boolean
  pollinator1RP: boolean
  pollinator2RP: boolean
}

export interface BioBuzzMatchScore {
  matchLevel: string
  matchNumber: number
  alliances: BioBuzzAlliance[]
}

export interface BioBuzzScoresResponse {
  matchScores: BioBuzzMatchScore[]
}

export type ScoutMap = Record<string, MatchScoutEntryWithMatch[]>

type Color = 'Red' | 'Blue'

function allianceOf(score: BioBuzzMatchScore | undefined, color: Color) {
  return score?.alliances.find(a => a.alliance === color)
}

/** Official alliance weight launched, in grams: TIPs plus what's left in the CELL. */
export function officialGrams(a: BioBuzzAlliance): number {
  const tips = a.autoHiveTips + a.teleopHiveTips
  return Math.max(0, tips * TIP_GRAMS + a.teleopHivePollenNectar * POLLEN_GRAMS - START_CELL_GRAMS)
}

// ── Official per-robot LEAVE / PARK ──────────────────────────────────────────
// The API reports Robot1 / Robot2 per alliance; these map to stations Red1/Red2.

export interface OfficialRobot {
  matchNumber: number
  teamNumber: number
  color: Color
  leave: boolean
  autoPark: boolean
  teleopPark: boolean
}

export function officialRobots(schedule: HybridMatch[], scores: BioBuzzMatchScore[]): OfficialRobot[] {
  const byMatch = new Map(scores.map(s => [s.matchNumber, s]))
  const out: OfficialRobot[] = []
  for (const m of schedule) {
    const s = byMatch.get(m.matchNumber)
    if (!s) continue
    for (const t of m.teams) {
      const color: Color = t.station.startsWith('Red') ? 'Red' : 'Blue'
      const a = allianceOf(s, color)
      if (!a) continue
      const slot = t.station.endsWith('1') ? 1 : 2
      out.push({
        matchNumber: m.matchNumber,
        teamNumber: t.teamNumber,
        color,
        leave: slot === 1 ? a.autoRobot1Leave : a.autoRobot2Leave,
        autoPark: slot === 1 ? a.autoRobot1Park : a.autoRobot2Park,
        teleopPark: slot === 1 ? a.teleopRobot1Park : a.teleopRobot2Park,
      })
    }
  }
  return out
}

// ── Component OPR on official values ─────────────────────────────────────────

function componentOpr(
  schedule: HybridMatch[],
  scores: BioBuzzMatchScore[],
  value: (a: BioBuzzAlliance) => number,
): Record<number, number> {
  const byMatch = new Map(scores.map(s => [s.matchNumber, s]))
  const played = schedule.filter(m => byMatch.has(m.matchNumber))
  if (played.length < 2) return {}
  const teams = [...new Set(played.flatMap(m => m.teams.map(t => t.teamNumber)))].sort((a, b) => a - b)
  const idx = new Map(teams.map((t, i) => [t, i]))
  const M: number[][] = []
  const b: number[] = []
  for (const m of played) {
    for (const color of ['Red', 'Blue'] as const) {
      const a = allianceOf(byMatch.get(m.matchNumber), color)
      if (!a) continue
      const row = new Array(teams.length).fill(0)
      for (const t of m.teams) if (t.station.startsWith(color)) row[idx.get(t.teamNumber)!] = 1
      M.push(row)
      b.push(value(a))
    }
  }
  const x = solveLeastSquares(M, b)
  return Object.fromEntries(teams.map((t, i) => [t, x[i]]))
}

// ── Per-team analysis ────────────────────────────────────────────────────────

export interface TeamAnalysis {
  teamNumber: number
  teamName: string
  // Scouting
  scoutedMatches: number
  scoutedGrams: number | null
  gramsSamples: number[]
  // Official (FTC API)
  officialMatches: number
  tipOpr: number | null
  autoTipOpr: number | null
  gramsOpr: number | null
  foulOpr: number | null
  leaveRate: number | null
  autoParkRate: number | null
  teleopParkRate: number | null
  // Blended estimate of grams launched per match
  estGrams: number | null
  estSd: number | null
  estSource: 'scouted' | 'blend' | 'official' | 'none'
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

function sampleSd(xs: number[]): number | null {
  if (xs.length < 3) return null
  const m = mean(xs)
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1))
}

export function analyzeTeams(
  schedule: HybridMatch[],
  scores: BioBuzzMatchScore[],
  scoutMap: ScoutMap | undefined,
): Record<number, TeamAnalysis> {
  const tipOpr = componentOpr(schedule, scores, a => a.autoHiveTips + a.teleopHiveTips)
  const autoTipOpr = componentOpr(schedule, scores, a => a.autoHiveTips)
  const gramsOpr = componentOpr(schedule, scores, officialGrams)
  const foulOpr = componentOpr(schedule, scores, a => a.foulPointsCommitted)
  const robots = officialRobots(schedule, scores)

  const names = new Map<number, string>()
  for (const m of schedule) for (const t of m.teams) names.set(t.teamNumber, t.teamName)

  const out: Record<number, TeamAnalysis> = {}
  for (const [teamNumber, teamName] of names) {
    const entries = scoutMap?.[String(teamNumber)] ?? []
    const gramsSamples = entries.map(entryGrams).filter((g): g is number => g !== null)
    const n = gramsSamples.length
    const scoutedGrams = n ? mean(gramsSamples) : null

    const mine = robots.filter(r => r.teamNumber === teamNumber)
    const rate = (f: (r: OfficialRobot) => boolean) => (mine.length ? mine.filter(f).length / mine.length : null)

    const oprG = gramsOpr[teamNumber] !== undefined ? Math.max(0, gramsOpr[teamNumber]) : null
    // Lean on scouting as it accumulates; official OPR fills the gaps early on.
    let estGrams: number | null = null
    let estSource: TeamAnalysis['estSource'] = 'none'
    if (scoutedGrams !== null && oprG !== null) {
      const w = n / (n + 2)
      estGrams = w * scoutedGrams + (1 - w) * oprG
      estSource = n >= 4 ? 'scouted' : 'blend'
    } else if (scoutedGrams !== null) {
      estGrams = scoutedGrams
      estSource = 'scouted'
    } else if (oprG !== null) {
      estGrams = oprG
      estSource = 'official'
    }
    const sd = sampleSd(gramsSamples)
    const estSd = estGrams === null ? null : Math.max(sd ?? 0.4 * estGrams, 50)

    out[teamNumber] = {
      teamNumber,
      teamName,
      scoutedMatches: n,
      scoutedGrams,
      gramsSamples,
      officialMatches: mine.length,
      tipOpr: tipOpr[teamNumber] ?? null,
      autoTipOpr: autoTipOpr[teamNumber] ?? null,
      gramsOpr: oprG,
      foulOpr: foulOpr[teamNumber] ?? null,
      leaveRate: rate(r => r.leave),
      autoParkRate: rate(r => r.autoPark),
      teleopParkRate: rate(r => r.teleopPark),
      estGrams,
      estSd,
      estSource,
    }
  }
  return out
}

/** Expected LEAVE + PARK points per match from official rates. */
export function expectedLeavePark(t: TeamAnalysis): number | null {
  if (t.leaveRate === null) return null
  return 3 * t.leaveRate + 5 * (t.autoParkRate ?? 0) + 5 * (t.teleopParkRate ?? 0)
}

// ── Partner projection ───────────────────────────────────────────────────────

function erf(x: number): number {
  // Abramowitz & Stegun 7.1.26
  const s = Math.sign(x)
  const a = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * a)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)
  return s * y
}
const normalAtLeast = (threshold: number, mu: number, sd: number) =>
  0.5 * (1 - erf((threshold - mu) / (sd * Math.SQRT2)))

/** P(sum of both robots' LEAVE + PARK points ≥ SWARM_POINTS), treating each as independent. */
function swarmProbability(a: TeamAnalysis, b: TeamAnalysis): number | null {
  if (a.leaveRate === null || b.leaveRate === null) return null
  const parts = [
    [3, a.leaveRate], [5, a.autoParkRate ?? 0], [5, a.teleopParkRate ?? 0],
    [3, b.leaveRate], [5, b.autoParkRate ?? 0], [5, b.teleopParkRate ?? 0],
  ] as const
  let p = 0
  for (let mask = 0; mask < 1 << parts.length; mask++) {
    let pts = 0
    let prob = 1
    parts.forEach(([v, r], i) => {
      if (mask & (1 << i)) { pts += v; prob *= r } else prob *= 1 - r
    })
    if (pts >= SWARM_POINTS) p += prob
  }
  return p
}

export interface PairProjection {
  expTips: number
  pPollinator1: number
  pPollinator2: number
  pSwarm: number | null
  expRp: number
  projPoints: number
}

/** Project an alliance of two robots. Weight launched per match is modelled as
 *  normal; TIPs happen every TIP_GRAMS. Win RP is not included. */
export function projectPair(us: TeamAnalysis, partner: TeamAnalysis): PairProjection | null {
  if (us.estGrams === null || partner.estGrams === null) return null
  const mu = us.estGrams + partner.estGrams + START_CELL_GRAMS
  const sd = Math.sqrt((us.estSd ?? 50) ** 2 + (partner.estSd ?? 50) ** 2)
  const atLeast = (k: number) => normalAtLeast(k * TIP_GRAMS, mu, sd)

  let expTips = 0
  for (let k = 1; k <= 40; k++) expTips += atLeast(k)
  const pPollinator1 = atLeast(POLLINATOR1_TIPS)
  const pPollinator2 = atLeast(POLLINATOR2_TIPS)
  const pSwarm = swarmProbability(us, partner)
  const lp = (expectedLeavePark(us) ?? 0) + (expectedLeavePark(partner) ?? 0)
  return {
    expTips,
    pPollinator1,
    pPollinator2,
    pSwarm,
    expRp: pPollinator1 + pPollinator2 + (pSwarm ?? 0),
    projPoints: expTips * TIP_POINTS + lp,
  }
}

// ── Scout accuracy check ─────────────────────────────────────────────────────

export interface RobotCheck {
  teamNumber: number
  scoutedBy?: string
  scoutedGrams: number | null
  /** Yes/no answers that could be compared with the official result */
  ynChecked: number
  mismatches: string[] // e.g. "LEAVE: scout Yes, official No"
}

export interface AllianceCheck {
  matchNumber: number
  color: Color
  robots: RobotCheck[]
  officialTips: number
  leftoverPieces: number
  officialGrams: number
  /** Sum of both robots, only when both were scouted */
  scoutedGrams: number | null
  /** (scouted − official) in POLLEN-equivalent pieces */
  diffPieces: number | null
  flagged: boolean
}

export const FLAG_PIECES = 4

function yn(v: boolean) { return v ? 'Yes' : 'No' }

export function accuracyChecks(
  schedule: HybridMatch[],
  scores: BioBuzzMatchScore[],
  scoutMap: ScoutMap | undefined,
): AllianceCheck[] {
  const byMatch = new Map(scores.map(s => [s.matchNumber, s]))
  const robots = officialRobots(schedule, scores)
  const out: AllianceCheck[] = []

  for (const m of schedule) {
    const s = byMatch.get(m.matchNumber)
    if (!s) continue
    for (const color of ['Red', 'Blue'] as const) {
      const a = allianceOf(s, color)
      if (!a) continue
      const robotChecks: RobotCheck[] = m.teams
        .filter(t => t.station.startsWith(color))
        .map(t => {
          const entry = scoutMap?.[String(t.teamNumber)]?.find(e => e.matchNumber === m.matchNumber)
          const official = robots.find(r => r.matchNumber === m.matchNumber && r.teamNumber === t.teamNumber)
          const mismatches: string[] = []
          let ynChecked = 0
          if (entry && official) {
            const pairs: [string, unknown, boolean][] = [
              ['LEAVE', entry.leave, official.leave],
              ['AUTO PARK', entry.autoPark, official.autoPark],
              ['PARK', entry.teleopPark, official.teleopPark],
            ]
            for (const [label, scouted, off] of pairs) {
              if (typeof scouted !== 'boolean') continue
              ynChecked++
              if (scouted !== off) {
                mismatches.push(`${label}: scout ${yn(scouted)}, official ${yn(off)}`)
              }
            }
          }
          return {
            teamNumber: t.teamNumber,
            scoutedBy: entry?.scoutedBy,
            scoutedGrams: entry ? entryGrams(entry) : null,
            ynChecked,
            mismatches,
          }
        })

      const offG = officialGrams(a)
      const both = robotChecks.length > 0 && robotChecks.every(r => r.scoutedGrams !== null)
      const scoutedG = both ? robotChecks.reduce((acc, r) => acc + (r.scoutedGrams ?? 0), 0) : null
      const diffPieces = scoutedG === null ? null : (scoutedG - offG) / POLLEN_GRAMS
      out.push({
        matchNumber: m.matchNumber,
        color,
        robots: robotChecks,
        officialTips: a.autoHiveTips + a.teleopHiveTips,
        leftoverPieces: a.teleopHivePollenNectar,
        officialGrams: offG,
        scoutedGrams: scoutedG,
        diffPieces,
        flagged: (diffPieces !== null && Math.abs(diffPieces) >= FLAG_PIECES) || robotChecks.some(r => r.mismatches.length > 0),
      })
    }
  }
  return out
}

export interface ScoutAccuracy {
  scout: string
  entries: number
  ynChecked: number
  ynCorrect: number
  alliancesCompared: number
  avgAbsDiffPieces: number | null
}

export function scoutAccuracy(checks: AllianceCheck[]): ScoutAccuracy[] {
  const by = new Map<string, { entries: number; ynChecked: number; ynCorrect: number; diffs: number[] }>()
  const get = (name: string) => {
    if (!by.has(name)) by.set(name, { entries: 0, ynChecked: 0, ynCorrect: 0, diffs: [] })
    return by.get(name)!
  }
  for (const c of checks) {
    for (const r of c.robots) {
      if (!r.scoutedBy) continue
      const s = get(r.scoutedBy)
      s.entries++
      s.ynChecked += r.ynChecked
      s.ynCorrect += r.ynChecked - r.mismatches.length
      if (c.diffPieces !== null) s.diffs.push(Math.abs(c.diffPieces))
    }
  }
  return [...by.entries()]
    .map(([scout, s]) => ({
      scout,
      entries: s.entries,
      ynChecked: s.ynChecked,
      ynCorrect: s.ynCorrect,
      alliancesCompared: s.diffs.length,
      avgAbsDiffPieces: s.diffs.length ? mean(s.diffs) : null,
    }))
    .sort((a, b) => a.scout.localeCompare(b.scout))
}

/** Points-per-match helper used for the "L+P" column when only scouting exists. */
export function scoutedLeavePark(entries: MatchScoutEntryWithMatch[]): number | null {
  const vals = entries.map(leaveParkPts).filter((v): v is number => v !== null)
  return vals.length ? mean(vals) : null
}
