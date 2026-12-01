'use client'

import { useState } from 'react'
import useSWR from 'swr'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { useScoutMode } from '@/lib/scout-mode'

const fetcher = (url: string) => fetch(url).then(r => r.json())

/** Full-page name + PIN login, sized for phones. */
export function LoginForm({
  title,
  subtitle,
  backHref = '/',
}: {
  title: string
  subtitle?: string
  backHref?: string
}) {
  const { login } = useScoutMode()
  const { data } = useSWR<{ names: string[] }>('/api/auth/scouts', fetcher)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name || !pin) return
    setBusy(true)
    const ok = await login(name, pin)
    setBusy(false)
    if (!ok) { setError(true); setPin('') }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-xs">
        <Link href={backHref} className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-300 mb-6">
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </Link>
        <div className="flex flex-col items-center text-center mb-6">
          <Image src="/logo.png" alt="Nova Pyra" width={64} height={64} className="drop-shadow-[0_0_8px_rgba(96,165,250,0.5)] mb-3" />
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-zinc-500 mt-1">{subtitle}</p>}
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <select
            value={name}
            onChange={e => { setName(e.target.value); setError(false) }}
            className="h-12 px-3 text-base rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 focus:outline-none focus:border-sky-500"
          >
            <option value="">Choose your name</option>
            {(data?.names ?? []).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            placeholder="PIN"
            value={pin}
            onChange={e => { setPin(e.target.value); setError(false) }}
            className={`h-12 px-3 text-base rounded-lg border bg-zinc-900 text-zinc-200 placeholder-zinc-600 focus:outline-none ${
              error ? 'border-red-500' : 'border-zinc-700 focus:border-sky-500'
            }`}
          />
          {error && <p className="text-sm text-red-400 -mt-1">Name or PIN didn&apos;t match.</p>}
          <button
            type="submit"
            disabled={!name || !pin || busy}
            className="h-12 rounded-lg bg-sky-600 text-white font-semibold disabled:opacity-40"
          >
            {busy ? 'Checking…' : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  )
}
