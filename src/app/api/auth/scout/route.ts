import type { NextRequest } from 'next/server'

// SCOUT_USERS format: name:pin[:role], comma-separated.
//   role 'admin' — full access (data side, delete entries, assign scouts, pick list admin)
//   role 'data'  — can open the data side, but can't delete or reassign
//   no role      — scouting only
export type ScoutRole = 'admin' | 'data' | 'scout'

interface ScoutUser {
  name: string
  pin: string
  role: ScoutRole
}

function parseScoutUsers(): ScoutUser[] {
  const raw = process.env.SCOUT_USERS ?? ''
  return raw
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(entry => {
      const parts = entry.split(':')
      const role: ScoutRole = parts[2] === 'admin' ? 'admin' : parts[2] === 'data' ? 'data' : 'scout'
      return { name: parts[0], pin: parts[1] ?? '', role }
    })
}

export async function POST(req: NextRequest) {
  const { name, pin } = await req.json()
  const user = parseScoutUsers().find(u => u.name === name && u.pin === pin)
  if (!user) return Response.json({ error: 'Invalid credentials' }, { status: 401 })
  return Response.json({ ok: true, name: user.name, isAdmin: user.role === 'admin', role: user.role })
}
