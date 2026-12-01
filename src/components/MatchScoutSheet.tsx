'use client'

import { useEffect, useRef, useState } from 'react'
import { X, Play, RotateCcw, Radio, Video } from 'lucide-react'
import type {
  MatchField,
  MatchPhase,
  MatchScoutEntry,
  MatchValue,
  SeasonConfig,
} from '@/lib/season-config'

// FTC match timing: 30 s auto, ~8 s transition, 2:00 teleop.
const AUTO_END = 30
const TELEOP_START = 38
const MATCH_END = 158

const PHASE_LABEL: Record<MatchPhase, string> = { auto: 'Auto', teleop: 'Teleop', endgame: 'End' }

type Mode = 'live' | 'video'

interface Draft {
  values: Record<string, MatchValue>
  notes: string
  mode: Mode
}

function draftKey(season: string, eventCode: string, matchNumber: number, teamNumber: number) {
  return `scout-draft:${season}:${eventCode}:${matchNumber}:${teamNumber}`
}

function readDraft(key: string): Draft | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Draft) : null
  } catch {
    return null
  }
}

function emptyValue(field: MatchField): MatchValue {
  return field.type === 'counter' ? 0 : null
}

function fmtClock(sec: number) {
  const s = Math.max(0, Math.ceil(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function buzz() {
  try { navigator.vibrate?.(12) } catch { /* not supported */ }
}

export function MatchScoutSheet({
  config,
  season,
  eventCode,
  matchNumber,
  team,
  color,
  saved,
  matchPlayed,
  scoutName,
  onClose,
  onSaved,
}: {
  config: SeasonConfig
  season: string
  eventCode: string
  matchNumber: number
  team: { teamNumber: number; teamName: string }
  color: 'red' | 'blue'
  saved: MatchScoutEntry | null
  matchPlayed: boolean
  scoutName: string | null
  onClose: () => void
  onSaved: (entry: MatchScoutEntry) => void
}) {
  const key = draftKey(season, eventCode, matchNumber, team.teamNumber)
  const phases = (['auto', 'teleop', 'endgame'] as const).filter(p =>
    config.matchFields.some(f => f.phase === p)
  )
  const lastPhase = phases[phases.length - 1] ?? 'endgame'

  // Restore an unsaved draft first, then the saved entry, then blanks.
  const [initial] = useState<Draft>(() => {
    const draft = readDraft(key)
    if (draft) return draft
    const values: Record<string, MatchValue> = {}
    for (const f of config.matchFields) {
      const v = saved?.[f.key]
      values[f.key] = v === undefined ? emptyValue(f) : v
    }
    return {
      values,
      notes: saved?.notes === 'no notes taken' ? '' : saved?.notes ?? '',
      mode: saved?.source ?? (matchPlayed ? 'video' : 'live'),
    }
  })
  const [restoredDraft] = useState(() => readDraft(key) !== null)
  // Only keep a draft once the scout has actually changed something.
  const [dirty, setDirty] = useState(restoredDraft)

  const [values, setValues] = useState(initial.values)
  const [notes, setNotes] = useState(initial.notes)
  const [mode, setMode] = useState<Mode>(initial.mode)
  const [tab, setTab] = useState<MatchPhase>(phases[0] ?? 'auto')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Live match timer
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const lastPhaseSeen = useRef<MatchPhase | null>(null)

  useEffect(() => {
    if (startedAt === null) return
    const id = setInterval(() => {
      const t = (Date.now() - startedAt) / 1000
      setElapsed(t)
      const phase: MatchPhase = t < AUTO_END ? 'auto' : t < MATCH_END ? 'teleop' : 'endgame'
      if (phase !== lastPhaseSeen.current) {
        lastPhaseSeen.current = phase
        const target = phases.includes(phase) ? phase : phase === 'endgame' ? lastPhase : null
        if (target) setTab(target)
        if (phase !== 'auto') buzz()
      }
    }, 250)
    return () => clearInterval(id)
    // phases/lastPhase derive from config, which is stable for the sheet's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startedAt])

  // Persist a draft on every change so a refresh or dead battery doesn't lose counts.
  useEffect(() => {
    if (!dirty) return
    try {
      localStorage.setItem(key, JSON.stringify({ values, notes, mode } satisfies Draft))
    } catch { /* storage full or disabled */ }
  }, [dirty, key, values, notes, mode])

  // Lock page scroll behind the sheet; keep the screen awake while live scouting.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  useEffect(() => {
    if (mode !== 'live' || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    navigator.wakeLock.request('screen').then(l => {
      if (cancelled) l.release()
      else lock = l
    }).catch(() => { /* denied — fine */ })
    return () => {
      cancelled = true
      lock?.release()
    }
  }, [mode])

  function setValue(fieldKey: string, v: MatchValue) {
    setValues(prev => ({ ...prev, [fieldKey]: v }))
    setDirty(true)
    setError(null)
  }

  function startTimer() {
    lastPhaseSeen.current = null
    setElapsed(0)
    setStartedAt(Date.now())
    setTab(phases[0] ?? 'auto')
  }

  function resetTimer() {
    setStartedAt(null)
    setElapsed(0)
  }

  function discardDraft() {
    localStorage.removeItem(key)
    onClose()
  }

  async function handleSubmit() {
    setSaving(true)
    setError(null)
    const entry: MatchScoutEntry = {
      ...values,
      notes: notes.trim() || 'no notes taken',
      scoutedAt: new Date().toISOString(),
      scoutedBy: saved?.scoutedBy && saved.scoutedBy !== scoutName ? saved.scoutedBy : scoutName ?? 'unknown',
      source: mode,
    }
    try {
      const res = await fetch(`/api/match-scout/${season}/${eventCode}/${matchNumber}/${team.teamNumber}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      localStorage.removeItem(key)
      onSaved(entry)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed — check your connection and try again. Your counts are kept on this device.')
    } finally {
      setSaving(false)
    }
  }

  const unanswered = config.matchFields.filter(f => values[f.key] === null).length
  const accent = color === 'red'
    ? { text: 'text-red-400', border: 'border-red-500/40', bg: 'bg-red-500/10', solid: 'bg-red-600 text-white' }
    : { text: 'text-blue-400', border: 'border-blue-500/40', bg: 'bg-blue-500/10', solid: 'bg-blue-600 text-white' }

  // Timer readout
  let clock: { label: string; time: string; urgent: boolean } | null = null
  if (startedAt !== null) {
    if (elapsed < AUTO_END) clock = { label: 'AUTO', time: fmtClock(AUTO_END - elapsed), urgent: AUTO_END - elapsed <= 5 }
    else if (elapsed < TELEOP_START) clock = { label: 'PICK UP CONTROLLERS', time: fmtClock(TELEOP_START - elapsed), urgent: false }
    else if (elapsed < MATCH_END) clock = { label: 'TELEOP', time: fmtClock(MATCH_END - elapsed), urgent: MATCH_END - elapsed <= 15 }
    else clock = { label: 'MATCH OVER', time: '0:00', urgent: false }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-zinc-950 flex flex-col">
      {/* Header */}
      <div className={`flex items-center gap-3 px-4 py-3 border-b ${accent.border} ${accent.bg}`}>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-zinc-400 font-mono">Q{matchNumber} · {color === 'red' ? 'Red' : 'Blue'}</p>
          <p className={`text-xl font-bold leading-tight ${accent.text}`}>
            {team.teamNumber} <span className="text-sm font-normal text-zinc-400 truncate">{team.teamName}</span>
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-2 -mr-2 text-zinc-400 hover:text-zinc-100"
          aria-label="Close (draft is kept on this device)"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Mode + timer */}
      <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center gap-3">
        <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 shrink-0">
          {(['live', 'video'] as const).map(m => (
            <button
              key={m}
              onClick={() => { setMode(m); if (m === 'video') resetTimer() }}
              className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === m ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-500'
              }`}
            >
              {m === 'live' ? <Radio className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
              {m === 'live' ? 'Live' : 'Video replay'}
            </button>
          ))}
        </div>

        {mode === 'live' && (
          startedAt === null ? (
            <button
              onClick={startTimer}
              className="ml-auto flex items-center gap-1.5 h-9 px-3 rounded-lg bg-green-600/20 border border-green-500/40 text-green-300 text-sm font-semibold"
            >
              <Play className="w-4 h-4" /> Match start
            </button>
          ) : (
            <div className="ml-auto flex items-center gap-2">
              <div className="text-right">
                <p className="text-[9px] tracking-wider text-zinc-500">{clock?.label}</p>
                <p className={`text-lg font-mono font-bold leading-none ${clock?.urgent ? 'text-amber-400' : 'text-zinc-100'}`}>{clock?.time}</p>
              </div>
              <button onClick={resetTimer} className="p-2 text-zinc-500 hover:text-zinc-300" aria-label="Reset timer">
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          )
        )}
        {mode === 'video' && (
          <p className="ml-auto text-[11px] text-zinc-500 text-right leading-tight">Watching a replay —<br />no timer</p>
        )}
      </div>

      {/* Phase tabs */}
      <div className="grid border-b border-zinc-800" style={{ gridTemplateColumns: `repeat(${phases.length}, minmax(0, 1fr))` }}>
        {phases.map(p => (
          <button
            key={p}
            onClick={() => setTab(p)}
            className={`py-3 text-sm font-semibold tracking-wide border-b-2 transition-colors ${
              tab === p ? `${accent.text} border-current` : 'text-zinc-500 border-transparent'
            }`}
          >
            {PHASE_LABEL[p]}
          </button>
        ))}
      </div>

      {/* Fields */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {restoredDraft && (
          <p className="text-[11px] text-amber-400/80 -mb-1">
            Restored unsaved counts from this device. <button onClick={discardDraft} className="underline">Discard</button>
          </p>
        )}
        {config.matchFields.filter(f => f.phase === tab).map(field => (
          <FieldControl
            key={field.key}
            field={field}
            value={values[field.key] ?? emptyValue(field)}
            onChange={v => setValue(field.key, v)}
            accentSolid={field.tone === 'pollen' ? 'bg-amber-400 text-zinc-950' : accent.solid}
          />
        ))}
        {tab === lastPhase && (
          <div>
            <p className="text-sm font-semibold text-zinc-200 mb-1.5">Notes</p>
            <textarea
              value={notes}
              onChange={e => { setNotes(e.target.value); setDirty(true) }}
              placeholder="Broke down, played defense, fouls, anything worth knowing…"
              rows={3}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-sky-500 resize-none"
            />
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-zinc-800 px-4 py-3 flex items-center gap-3 bg-zinc-950">
        <div className="flex-1 min-w-0">
          {error ? (
            <p className="text-xs text-red-400">{error}</p>
          ) : unanswered > 0 ? (
            <p className="text-xs text-zinc-500">{unanswered} yes/no question{unanswered === 1 ? '' : 's'} not answered yet</p>
          ) : (
            <p className="text-xs text-zinc-600">Counts are saved on this device until you submit</p>
          )}
        </div>
        <button
          onClick={handleSubmit}
          disabled={saving}
          className="h-11 px-6 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving…' : saved ? 'Update' : 'Submit'}
        </button>
      </div>
    </div>
  )
}

function FieldControl({
  field,
  value,
  onChange,
  accentSolid,
}: {
  field: MatchField
  value: MatchValue
  onChange: (v: MatchValue) => void
  accentSolid: string
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
      <div className="mb-2.5">
        <p className="text-sm font-semibold text-zinc-200">{field.label}</p>
        {field.hint && <p className="text-[11px] text-zinc-500">{field.hint}</p>}
      </div>

      {field.type === 'counter' && (() => {
        const n = typeof value === 'number' ? value : 0
        return (
          <div className="flex items-stretch gap-2">
            <button
              onClick={() => { if (n > 0) { onChange(n - 1); buzz() } }}
              disabled={n <= 0}
              className="w-16 h-20 rounded-lg border border-zinc-700 bg-zinc-800 text-3xl font-bold text-zinc-300 active:bg-zinc-700 disabled:opacity-30 select-none touch-manipulation"
              aria-label={`Subtract one from ${field.label}`}
            >
              −
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={n}
              onChange={e => {
                const v = Math.max(0, Math.floor(Number(e.target.value) || 0))
                onChange(v)
              }}
              onFocus={e => e.target.select()}
              className="w-20 h-20 rounded-lg bg-zinc-950 border border-zinc-800 text-center text-4xl font-mono font-bold text-zinc-100 focus:outline-none focus:border-sky-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              aria-label={field.label}
            />
            <button
              onClick={() => { onChange(n + 1); buzz() }}
              className={`flex-1 h-20 rounded-lg ${accentSolid} text-4xl font-bold active:brightness-125 select-none touch-manipulation`}
              aria-label={`Add one to ${field.label}`}
            >
              +
            </button>
          </div>
        )
      })()}

      {field.type === 'toggle' && (
        <div className="grid grid-cols-2 gap-2">
          {([true, false] as const).map(opt => (
            <button
              key={String(opt)}
              onClick={() => { onChange(value === opt ? null : opt); buzz() }}
              className={`h-14 rounded-lg border text-base font-semibold transition-colors touch-manipulation ${
                value === opt
                  ? opt
                    ? 'bg-green-600/25 border-green-500/60 text-green-300'
                    : 'bg-zinc-700/60 border-zinc-500 text-zinc-100'
                  : 'border-zinc-700 text-zinc-500'
              }`}
            >
              {opt ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
      )}

      {field.type === 'rating' && (
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map(r => (
            <button
              key={r}
              onClick={() => onChange(value === r ? null : r)}
              className={`h-12 rounded-lg border text-base font-semibold transition-colors ${
                value === r ? 'bg-sky-500/20 border-sky-500/60 text-sky-300' : 'border-zinc-700 text-zinc-500'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      )}

      {field.type === 'select' && (
        <div className="grid grid-cols-2 gap-2">
          {field.options?.map(o => (
            <button
              key={o}
              onClick={() => onChange(value === o ? null : o)}
              className={`min-h-12 px-2 rounded-lg border text-sm font-medium transition-colors ${
                value === o ? 'bg-sky-500/20 border-sky-500/60 text-sky-300' : 'border-zinc-700 text-zinc-500'
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
