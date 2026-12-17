import { problemOf, type Climb } from './catalog.ts'
import { progress } from './sendStats.ts'

type Entry = { attempts: number; sent?: boolean; skipped?: boolean }
export type Session = {
  started: number
  ended?: number
  area: string
  ids: string[]
  current: string
  entries: Record<string, Entry>
}
export type Action =
  | { type: 'attempt' | 'sent' | 'skip' | 'next' }
  | { type: 'choose'; id: string }
  | { type: 'end'; time: number }

/** Keep the first video in walking order for each problem. */
function stops(ids: string[]) {
  const first = new Map<string, string>()
  for (const id of ids) {
    const problem = problemOf(id)
    if (!first.has(problem)) first.set(problem, id)
  }
  return first
}

export function sessionClimbs(items: Climb[]) {
  const first = stops(items.map((c) => c.id))
  return items.filter((c) => first.get(problemOf(c.id)) === c.id)
}

export function startSession(items: Climb[], started: number): Session {
  const ids = sessionClimbs(items).map((c) => c.id)
  return { started, area: items[0].area, ids, current: ids[0], entries: {} }
}

export function reduceSession(session: Session, action: Action): Session {
  if (session.ended !== undefined) return session
  const { ids, current, entries } = session
  if (action.type === 'choose')
    return ids.includes(action.id) ? { ...session, current: action.id } : session
  if (action.type === 'end') {
    // Only keep the climbs actually tried in the logbook.
    const tried = ids.filter((id) => entries[id]?.attempts)
    return {
      ...session,
      ended: Math.max(session.started, action.time),
      ids: tried,
      entries: Object.fromEntries(tried.map((id) => [id, entries[id]])),
    }
  }
  const entry = entries[current] ?? { attempts: 0 }
  const next = ids[(ids.indexOf(current) + 1) % ids.length]
  if (action.type === 'next') return { ...session, current: next }
  if (entry.sent) return session
  // Attempt counts tries, including the successful one. A direct send is a first try.
  const updated =
    action.type === 'attempt'
      ? { attempts: entry.attempts + 1 }
      : action.type === 'sent'
        ? { attempts: Math.max(1, entry.attempts), sent: true }
        : { ...entry, skipped: true }
  return {
    ...session,
    current: action.type === 'skip' ? next : current,
    entries: { ...entries, [current]: updated },
  }
}

export function sessionStats(session: Session, items: Climb[]) {
  const tried = items.filter((c) => session.entries[c.id]?.attempts)
  const sent = tried.filter((c) => session.entries[c.id].sent)
  const attempts = tried.reduce((n, c) => n + session.entries[c.id].attempts, 0)
  return {
    tried,
    sent,
    attempts,
    perSend: sent.length ? Math.round((attempts * 10) / sent.length) / 10 : null,
    records: progress(sent).records,
  }
}

export function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

/** Ignore missing catalog entries and malformed saves without blocking the atlas. */
export function restoreSession(value: unknown, known: Set<string>): Session | undefined {
  const s = value as Session
  if (
    !s ||
    !Number.isSafeInteger(s.started) ||
    !Number.isFinite(new Date(s.started).getTime()) ||
    typeof s.area !== 'string' ||
    !Array.isArray(s.ids) ||
    !s.entries
  )
    return
  const videos = [...new Set(s.ids.filter((id) => known.has(id)))]
  const first = stops(videos)
  const ids = [...first.values()]
  if (s.ended === undefined ? !ids.length : !Number.isSafeInteger(s.ended) || s.ended < s.started) return
  const entries: Record<string, Entry> = {}
  for (const video of videos) {
    const e = s.entries[video]
    const id = first.get(problemOf(video))!
    const prior = entries[id]
    if (e && Number.isSafeInteger(e.attempts) && e.attempts >= 0)
      entries[id] = {
        attempts: (prior?.attempts ?? 0) + e.attempts,
        sent: prior?.sent || e.sent === true,
        skipped: prior?.skipped || e.skipped === true,
      }
  }
  return { ...s, ids, entries, current: first.get(problemOf(s.current)) ?? ids[0] ?? '' }
}
