/** Season the scouting app opens to (FTC API season start year). */
export const CURRENT_SEASON = '2026'
export const NOVA_PYRA_TEAM = '25619'

// ── Shared types ─────────────────────────────────────────────────────────────

export type PitFieldType = 'select' | 'text' | 'number' | 'rating'

export interface PitField {
  key: string
  label: string
  type: PitFieldType
  options?: string[]    // for 'select'
  placeholder?: string  // for 'text'
}

export type MatchPhase = 'auto' | 'teleop' | 'endgame'

export type MatchFieldType =
  | 'counter' // whole number with big +/- buttons
  | 'toggle'  // yes / no
  | 'rating'  // 1–5
  | 'select'  // one of options[]

export interface MatchField {
  key: string          // storage key — never rename once data has been collected
  label: string
  short: string        // compact label for summaries / chips
  phase: MatchPhase
  type: MatchFieldType
  options?: string[]   // for 'select'
  hint?: string        // one-line reminder shown under the control
  tone?: 'pollen'      // counter colour; default is the robot's alliance colour
}

export type MatchValue = number | boolean | string | null

/** One scout's record of one robot in one match. Field values sit at the top
 *  level, keyed by MatchField.key, so legacy entries (autoRating, teleopRating,
 *  endgame) keep working unchanged. */
export interface MatchScoutEntry {
  [fieldKey: string]: MatchValue | undefined
  notes: string
  scoutedAt: string
  scoutedBy?: string
  /** How the entry was collected. Missing on entries saved before 2026. */
  source?: 'live' | 'video'
}

export interface MatchScoutEntryWithMatch extends MatchScoutEntry {
  matchNumber: number
}

/** A per-team number (or label) summarised from all of that team's entries. */
export interface ScoutMetric {
  key: string
  label: string        // full label, e.g. "Avg CELL pieces (auto)"
  short: string        // column header / chip label
  compute: (entries: MatchScoutEntry[]) => number | string | null
  format: (value: number | string) => string
  /** Descending cut-offs for great / good / ok / poor colouring. Omit for no colour. */
  thresholds?: [number, number, number, number]
}

export interface SeasonConfig {
  name: string
  matchFields: MatchField[]
  metrics: ScoutMetric[]
  /** Metric used for default sorting, pick-list badge and nOPR calibration. */
  primaryMetric: string
  pitFields: PitField[]
  /** Season has the official-data partner model (Partners tab, scout accuracy check). */
  partnerModel?: boolean
}

// ── Metric helpers ───────────────────────────────────────────────────────────

function num(v: MatchValue | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'boolean') return v ? 1 : 0
  return null
}

function mean(vals: (number | null)[]): number | null {
  const nums = vals.filter((v): v is number => v !== null)
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null
}

/** Average of one numeric field across entries. */
function avgField(key: string, label: string, short: string, decimals = 1, thresholds?: ScoutMetric['thresholds']): ScoutMetric {
  return {
    key, label, short, thresholds,
    compute: es => mean(es.map(e => num(e[key]))),
    format: v => (typeof v === 'number' ? v.toFixed(decimals) : v),
  }
}

/** Average of the per-entry sum of several numeric fields. An entry counts
 *  only if at least one of the fields was filled in. */
function avgSum(keys: string[], label: string, short: string, thresholds?: ScoutMetric['thresholds']): ScoutMetric {
  return {
    key: keys.join('+'), label, short, thresholds,
    compute: es => mean(es.map(e => {
      const vals = keys.map(k => num(e[k]))
      return vals.every(v => v === null) ? null : vals.reduce<number>((a, b) => a + (b ?? 0), 0)
    })),
    format: v => (typeof v === 'number' ? v.toFixed(1) : v),
  }
}

/** Percentage of entries where a toggle field was true. */
function pctField(key: string, label: string, short: string): ScoutMetric {
  return {
    key: `${key}%`, label, short,
    thresholds: [90, 75, 50, 25],
    compute: es => {
      const vals = es.map(e => e[key]).filter((v): v is boolean => typeof v === 'boolean')
      return vals.length ? (vals.filter(Boolean).length / vals.length) * 100 : null
    },
    format: v => (typeof v === 'number' ? `${Math.round(v)}%` : v),
  }
}

/** Most common value of a select field, ignoring "None". */
function topChoice(key: string, label: string, short: string): ScoutMetric {
  return {
    key: `top:${key}`, label, short,
    compute: es => {
      const counts: Record<string, number> = {}
      for (const e of es) {
        const v = e[key]
        if (typeof v === 'string' && v && v !== 'None') counts[v] = (counts[v] ?? 0) + 1
      }
      return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    },
    format: v => String(v),
  }
}

// ── BioBuzz (2026) scoring math ──────────────────────────────────────────────
// A HIVE TIPs by weight: 8 POLLEN (8 × 25 g = 200 g). NECTAR is 40 g, so one
// NECTAR counts as 1.6 POLLEN toward a TIP. TIPs are alliance-level, so a
// robot's "TIP share" is the weight it launched divided by the TIP weight.

export const POLLEN_GRAMS = 25
export const NECTAR_GRAMS = 40
export const TIP_GRAMS = 8 * POLLEN_GRAMS
export const TIP_POINTS = 20
/** Weight already in the upward CELL at match start. 3 NECTAR are staged in a
 *  CELL (field data); if that's the upward one, set this to 3 × 40 = 120.
 *  The Scout accuracy check shows a steady gap if this is wrong. */
export const START_CELL_GRAMS = 0

/** Grams this robot launched into the CELL (auto + teleop), or null if not recorded. */
export function entryGrams(e: MatchScoutEntry): number | null {
  const counts = [e.autoPollen, e.teleopPollen, e.autoNectar, e.teleopNectar].map(num)
  if (counts.every(c => c === null)) return null
  const [ap, tp, an, tn] = counts.map(c => c ?? 0)
  return (ap + tp) * POLLEN_GRAMS + (an + tn) * NECTAR_GRAMS
}

function tipShare(e: MatchScoutEntry): number | null {
  const g = entryGrams(e)
  return g === null ? null : g / TIP_GRAMS
}

export function leaveParkPts(e: MatchScoutEntry): number | null {
  const parts = [num(e.leave), num(e.autoPark), num(e.teleopPark)]
  if (parts.every(p => p === null)) return null
  return (parts[0] ?? 0) * 3 + (parts[1] ?? 0) * 5 + (parts[2] ?? 0) * 5
}

// ── Legacy (pre-2026) match form: two 1–5 ratings + endgame dropdown ─────────

function legacyMatch(endgameOptions: string[]): Pick<SeasonConfig, 'matchFields' | 'metrics' | 'primaryMetric'> {
  const ratingThresholds: ScoutMetric['thresholds'] = [4.5, 3.5, 2.5, 1.5]
  return {
    matchFields: [
      { key: 'autoRating', label: 'Auto (1–5)', short: 'Auto', phase: 'auto', type: 'rating' },
      { key: 'teleopRating', label: 'Teleop (1–5)', short: 'Teleop', phase: 'teleop', type: 'rating' },
      { key: 'endgame', label: 'Endgame', short: 'Endgame', phase: 'endgame', type: 'select', options: endgameOptions },
    ],
    metrics: [
      avgField('autoRating', 'Avg Auto rating', 'Auto', 1, ratingThresholds),
      avgField('teleopRating', 'Avg Teleop rating', 'Teleop', 1, ratingThresholds),
      {
        key: 'avgRating', label: 'Avg rating', short: '★', thresholds: ratingThresholds,
        compute: es => mean([
          mean(es.map(e => num(e.autoRating))),
          mean(es.map(e => num(e.teleopRating))),
        ]),
        format: v => (typeof v === 'number' ? v.toFixed(2) : v),
      },
      topChoice('endgame', 'Most common endgame', 'Endgame'),
    ],
    primaryMetric: 'avgRating',
  }
}

// ── How to update each season ────────────────────────────────────────────────
//
// At the start of a new season, add a new entry keyed by the season's START
// year (e.g. "2026" = the 2026–27 season — this matches the FTC API).
//
//   matchFields: what a match scout records for one robot. Grouped into the
//     Auto / Teleop / End tabs of the scouting screen by `phase`.
//       'counter' — big +/- buttons (pieces scored, etc.)
//       'toggle'  — yes / no (LEAVE, PARK, …)
//       'rating'  — 1–5
//       'select'  — one of options[]
//
//   metrics: the per-team numbers shown on the Scout Board, Teams tab,
//     Compare, and Pick List. Build them with avgField / avgSum / pctField /
//     topChoice. primaryMetric picks the headline one.
//
//   pitFields: the questions shown in the pit scouting form.
//       'select' — dropdown; provide options[]
//       'text'   — free-form textarea; optional placeholder
//       'number' — numeric input
//       'rating' — 1–5 button row
//
// Field keys are storage keys — don't rename them after data has been
// collected.
// ─────────────────────────────────────────────────────────────────────────────

export const SEASON_CONFIGS: Record<string, SeasonConfig> = {
  '2026': {
    name: 'BioBuzz',
    // Scoring reference: nova-pyra-strategy data/scoring-data.json
    //   LEAVE 3 (auto) · PARK 5 auto + 5 teleop · HIVE TIP 20 (alliance-level)
    //   SWARM RP = LEAVE + PARK ≥ 16 · POLLINATOR RPs = 4 / 7 TIPS
    // Each alliance shares one HIVE, so a TIP can't be credited to one robot —
    // we count the POLLEN / NECTAR each robot launches into the CELL and
    // convert that to a TIP share by weight (see tipShare above).
    matchFields: [
      { key: 'leave', label: 'LEAVE', short: 'Leave', phase: 'auto', type: 'toggle', hint: 'Robot moved off the perimeter wall' },
      { key: 'autoPollen', label: 'POLLEN into CELL', short: 'A-Pollen', phase: 'auto', type: 'counter', tone: 'pollen', hint: 'Launched into the HIVE' },
      { key: 'autoNectar', label: 'NECTAR into CELL', short: 'A-Nectar', phase: 'auto', type: 'counter', hint: 'Launched into the HIVE' },
      { key: 'autoPark', label: 'AUTO PARK', short: 'A-Park', phase: 'auto', type: 'toggle', hint: 'At least partly in the LOADING ZONE when auto ends' },
      { key: 'teleopPollen', label: 'POLLEN into CELL', short: 'T-Pollen', phase: 'teleop', type: 'counter', tone: 'pollen', hint: 'Launched into the HIVE' },
      { key: 'teleopNectar', label: 'NECTAR into CELL', short: 'T-Nectar', phase: 'teleop', type: 'counter', hint: 'Launched into the HIVE' },
      { key: 'teleopPark', label: 'PARK', short: 'Park', phase: 'endgame', type: 'toggle', hint: 'At least partly in the LOADING ZONE when the match ends' },
    ],
    // Thresholds below are first guesses — retune after Week 1 data.
    metrics: [
      {
        key: 'estPts', label: 'Est. points per match (TIP share + LEAVE + PARK)', short: 'Est pts',
        thresholds: [50, 35, 20, 10],
        compute: es => mean(es.map(e => {
          const tips = tipShare(e)
          const lp = leaveParkPts(e)
          return tips === null && lp === null ? null : (tips ?? 0) * TIP_POINTS + (lp ?? 0)
        })),
        format: v => (typeof v === 'number' ? v.toFixed(1) : v),
      },
      {
        key: 'tips', label: `Est. HIVE TIPS per match (${TIP_GRAMS} g per TIP)`, short: 'Tips',
        thresholds: [2.5, 1.75, 1, 0.5],
        compute: es => mean(es.map(tipShare)),
        format: v => (typeof v === 'number' ? v.toFixed(2) : v),
      },
      avgSum(['autoPollen', 'autoNectar'], 'Avg pieces into CELL in auto', 'Auto pcs', [4, 3, 2, 1]),
      avgSum(['teleopPollen', 'teleopNectar'], 'Avg pieces into CELL in teleop', 'Tele pcs', [16, 11, 6, 3]),
      pctField('teleopPark', 'End PARK rate', 'Park'),
      {
        key: 'leavePark', label: 'Avg LEAVE + PARK pts (SWARM RP needs 16 per alliance)', short: 'L+P',
        thresholds: [11, 8, 5, 3],
        compute: es => mean(es.map(leaveParkPts)),
        format: v => (typeof v === 'number' ? v.toFixed(1) : v),
      },
    ],
    primaryMetric: 'estPts',
    partnerModel: true,
    pitFields: [
      {
        key: 'drivetrain',
        label: 'Drivetrain',
        type: 'select',
        options: ['Mecanum', 'Tank', 'Swerve', 'Other'],
      },
      {
        key: 'launcher',
        label: 'Launcher type',
        type: 'select',
        options: ['Flywheel', 'Catapult', 'Other', 'None'],
      },
      {
        key: 'shootsFrom',
        label: 'Shoots from',
        type: 'select',
        options: ['One fixed spot', 'A few spots', 'Anywhere (vision / odometry)'],
      },
      {
        key: 'flower',
        label: 'Can score NECTAR in a FLOWER',
        type: 'select',
        options: ['Yes', 'No', 'Planned'],
      },
      {
        key: 'autoPieces',
        label: 'Pieces into CELL in auto',
        type: 'number',
      },
      {
        key: 'autoTracksCell',
        label: 'Auto tracks which CELL is facing up',
        type: 'select',
        options: ['Yes', 'No'],
      },
      {
        key: 'autoStarts',
        label: 'Auto starting positions',
        type: 'select',
        options: ['One position', 'Multiple positions'],
      },
      {
        key: 'autoLeavePark',
        label: 'Auto LEAVE + PARK',
        type: 'select',
        options: ['Reliable', 'Sometimes', 'No'],
      },
      {
        key: 'teleopPieces',
        label: 'Teleop pieces into CELL per match (their estimate)',
        type: 'number',
      },
      {
        key: 'cycleTime',
        label: 'Cycle time in seconds (their estimate)',
        type: 'number',
      },
      {
        key: 'endPark',
        label: 'End-of-match PARK',
        type: 'select',
        options: ['Reliable', 'Sometimes', 'No'],
      },
      {
        key: 'notes',
        label: 'Notes',
        type: 'text',
        placeholder: 'Strengths, weaknesses, anything unusual…',
      },
    ],
  },

  '2025': {
    name: 'Decode',
    ...legacyMatch(['None', 'Partial Park', 'Full Park', 'Double Park']),
    pitFields: [
      {
        key: 'drivetrain',
        label: 'Drivetrain',
        type: 'select',
        options: ['Mecanum', 'Tank', 'Swerve', 'Other'],
      },
      {
        key: 'auto',
        label: 'Auto Capability',
        type: 'select',
        options: [
          'None',
          'Near Auto Only',
          'Far Auto Only',
          'Far & Near Autos',
        ],
      },
      {
        key: 'teleop',
        label: 'Teleop Primary',
        type: 'select',
        options: ['Ground intake', 'Human player intake', 'Both', 'Neither'],
      },
      {
        key: 'endgame',
        label: 'Endgame',
        type: 'select',
        options: ['No attempt', 'Partial Park', 'Full Park', 'Double Park'],
      },
      {
        key: 'consistency',
        label: 'Consistency',
        type: 'rating',
      },
      {
        key: 'notes',
        label: 'Notes',
        type: 'text',
        placeholder: 'Observations, strengths, weaknesses…',
      },
    ],
  },

  '2024': {
    name: 'Into The Deep',
    ...legacyMatch(['None', 'Park', 'Hang']),
    pitFields: [
      {
        key: 'drivetrain',
        label: 'Drivetrain',
        type: 'select',
        options: ['Mecanum', 'Tank', 'Swerve', 'Other'],
      },
      {
        key: 'notes',
        label: 'Notes',
        type: 'text',
        placeholder: 'Observations…',
      },
    ],
  },
}

const FALLBACK_CONFIG: SeasonConfig = {
  name: 'Unknown Season',
  ...legacyMatch(['None', 'Park', 'Hang']),
  pitFields: [
    {
      key: 'drivetrain',
      label: 'Drivetrain',
      type: 'select',
      options: ['Mecanum', 'Tank', 'Swerve', 'Other'],
    },
    { key: 'notes', label: 'Notes', type: 'text' },
  ],
}

export function getSeasonConfig(season: string): SeasonConfig {
  return SEASON_CONFIGS[season] ?? FALLBACK_CONFIG
}

// ── Summary helpers used by every page that shows match-scout data ───────────

export interface MetricResult {
  metric: ScoutMetric
  value: number | string | null
  display: string
}

export function summarize(config: SeasonConfig, entries: MatchScoutEntry[]): MetricResult[] {
  return config.metrics.map(metric => {
    const value = entries.length ? metric.compute(entries) : null
    return { metric, value, display: value === null ? '—' : metric.format(value) }
  })
}

export function primaryValue(config: SeasonConfig, entries: MatchScoutEntry[]): number | null {
  const metric = config.metrics.find(m => m.key === config.primaryMetric)
  if (!metric || !entries.length) return null
  const v = metric.compute(entries)
  return typeof v === 'number' ? v : null
}

export function primaryMetric(config: SeasonConfig): ScoutMetric | undefined {
  return config.metrics.find(m => m.key === config.primaryMetric)
}

/** Tailwind text colour for a metric value, based on its thresholds. */
export function metricTone(metric: ScoutMetric, value: number | string | null): string {
  if (typeof value !== 'number' || !metric.thresholds) return 'text-zinc-300'
  const [great, good, ok, poor] = metric.thresholds
  if (value >= great) return 'text-emerald-400'
  if (value >= good) return 'text-green-400'
  if (value >= ok) return 'text-yellow-400'
  if (value >= poor) return 'text-orange-400'
  return 'text-red-400'
}

/** Short display of one field's value in one entry, e.g. "7", "✓", "4/5". */
export function formatFieldValue(field: MatchField, value: MatchValue | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  switch (field.type) {
    case 'toggle': return value ? '✓' : '✗'
    case 'rating': return `${value}/5`
    default: return String(value)
  }
}

export function latestNote(entries: MatchScoutEntry[]): string | null {
  return [...entries]
    .filter(e => e.notes?.trim())
    .sort((a, b) => new Date(b.scoutedAt).getTime() - new Date(a.scoutedAt).getTime())[0]?.notes ?? null
}
