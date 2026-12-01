'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { X } from 'lucide-react'
import { RobotPhoto } from '@/components/RobotPhoto'
import type { PitField, SeasonConfig } from '@/lib/season-config'
import type { PitScoutingData } from '@/app/api/pit/[season]/[eventCode]/[teamNumber]/route'
import type { PhotosResponse } from '@/app/api/photos/[season]/[eventCode]/[teamNumber]/route'

const fetcher = (url: string) => fetch(url).then(r => r.json())

/** Full-screen, phone-sized pit scouting form with robot photo. */
export function PitScoutSheet({
  config,
  season,
  eventCode,
  team,
  saved,
  scoutName,
  onClose,
  onSaved,
}: {
  config: SeasonConfig
  season: string
  eventCode: string
  team: { teamNumber: number; teamName: string }
  saved: PitScoutingData | null
  scoutName: string | null
  onClose: () => void
  onSaved: (data: PitScoutingData) => void
}) {
  const teamNumber = String(team.teamNumber)
  const [form, setForm] = useState<PitScoutingData>(() =>
    Object.fromEntries(config.pitFields.map(f => [f.key, saved?.[f.key] ?? (f.type === 'rating' || f.type === 'number' ? null : '')]))
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: photoData, mutate: mutatePhoto } = useSWR<PhotosResponse>(
    `/api/photos/${season}/${eventCode}/${teamNumber}`,
    fetcher,
    { revalidateOnFocus: false }
  )

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  function setField(key: string, v: string | number | null) {
    setForm(f => ({ ...f, [key]: v }))
    setError(null)
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    const data: PitScoutingData = { ...form, _scoutedBy: scoutName ?? 'unknown' }
    try {
      const res = await fetch(`/api/pit/${season}/${eventCode}/${teamNumber}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      onSaved(data)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed — check your connection')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-zinc-950 flex flex-col">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800 bg-zinc-900">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-zinc-500">Pit scouting</p>
          <p className="text-xl font-bold leading-tight text-zinc-100">
            {team.teamNumber} <span className="text-sm font-normal text-zinc-400">{team.teamName}</span>
          </p>
        </div>
        <button onClick={onClose} className="p-2 -mr-2 text-zinc-400" aria-label="Close without saving">
          <X className="w-6 h-6" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-5">
        <div className="max-w-[220px] w-full mx-auto">
          <RobotPhoto
            url={photoData?.url ?? null}
            history={photoData?.history ?? []}
            currentEventCode={eventCode}
            season={season}
            eventCode={eventCode}
            teamNumber={teamNumber}
            isScout
            getEventName={code => code}
            onUploaded={() => {
              fetch(`/api/photos/${season}/${eventCode}/${teamNumber}`, { cache: 'reload' })
                .then(r => r.json())
                .then(d => mutatePhoto(d, { revalidate: false }))
            }}
          />
        </div>

        {config.pitFields.map(field => (
          <PhoneField key={field.key} field={field} value={form[field.key] ?? null} onChange={v => setField(field.key, v)} />
        ))}
      </div>

      <div className="border-t border-zinc-800 px-4 py-3 flex items-center gap-3">
        <p className="flex-1 text-xs text-red-400">{error}</p>
        <button
          onClick={handleSave}
          disabled={saving}
          className="h-11 px-6 rounded-lg bg-sky-600 text-white text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving…' : saved ? 'Update' : 'Save'}
        </button>
      </div>
    </div>
  )
}

function PhoneField({
  field,
  value,
  onChange,
}: {
  field: PitField
  value: string | number | null
  onChange: (v: string | number | null) => void
}) {
  return (
    <div>
      <p className="text-sm font-semibold text-zinc-200 mb-2">{field.label}</p>

      {field.type === 'select' && (
        <div className="grid grid-cols-2 gap-2">
          {field.options?.map(o => (
            <button
              key={o}
              onClick={() => onChange(value === o ? '' : o)}
              className={`min-h-11 px-2 py-2 rounded-lg border text-sm leading-tight transition-colors ${
                value === o ? 'bg-sky-500/20 border-sky-500/60 text-sky-200 font-medium' : 'border-zinc-700 text-zinc-400'
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      )}

      {field.type === 'number' && (
        <input
          type="number"
          inputMode="decimal"
          value={value === null || value === '' ? '' : String(value)}
          onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
          className="w-32 h-12 px-3 text-lg font-mono rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-100 focus:outline-none focus:border-sky-500"
        />
      )}

      {field.type === 'text' && (
        <textarea
          value={String(value ?? '')}
          onChange={e => onChange(e.target.value)}
          placeholder={field.placeholder}
          rows={4}
          className="w-full px-3 py-2 text-base rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-sky-500 resize-none"
        />
      )}

      {field.type === 'rating' && (
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map(n => (
            <button
              key={n}
              onClick={() => onChange(value === n ? null : n)}
              className={`h-12 rounded-lg border text-base font-semibold ${
                value === n ? 'bg-sky-500/20 border-sky-500/60 text-sky-300' : 'border-zinc-700 text-zinc-500'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
