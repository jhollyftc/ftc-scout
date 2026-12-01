'use client'

import type { PitField } from '@/lib/season-config'

export function PitFormField({
  field, value, onChange, selectClass, textareaClass, numberClass,
}: {
  field: PitField
  value: string | number | null
  onChange: (v: string | number | null) => void
  selectClass: string
  textareaClass: string
  numberClass: string
}) {
  return (
    <div>
      <label className="block text-[10px] text-zinc-500 mb-1">{field.label}</label>

      {field.type === 'select' && (
        <select value={String(value ?? '')} onChange={e => onChange(e.target.value)} className={selectClass}>
          <option value="">— select —</option>
          {field.options?.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      )}

      {field.type === 'text' && (
        <textarea
          value={String(value ?? '')}
          onChange={e => onChange(e.target.value)}
          placeholder={field.placeholder}
          rows={3}
          className={textareaClass}
        />
      )}

      {field.type === 'number' && (
        <input
          type="number"
          value={value === null || value === '' ? '' : String(value)}
          onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
          className={numberClass}
        />
      )}

      {field.type === 'rating' && (
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map(n => (
            <button
              key={n}
              onClick={() => onChange(value === n ? null : n)}
              className={`w-8 h-8 rounded-md text-xs font-semibold border transition-colors ${
                value === n
                  ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                  : 'border-zinc-700 text-zinc-500 hover:border-zinc-500 hover:text-zinc-300'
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
