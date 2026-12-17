import { problemOf, type Climb } from './catalog.ts'
import { today, type Marks } from './marks.ts'
import { progress } from './sendStats.ts'

// Old sessions stored just true. They have no proof of ownership of a logbook send.
type Ascent = { owner: string; day: string; implicit: boolean }
type Entry = { attempts: number; sent?: true | Ascent; skipped?: boolean }
/** One numbered stop can have several climbs. Distances are on foot, in meters. */
export type CircuitStop = {
  name: string
  ids: string[]
  drive?: { back?: number; parking: string | null; approach?: number }
}
export type Session = {
  stops?: CircuitStop[]
  started: number
  ended?: number
  area: string
  ids: string[]
  current: string
  entries: Record<string, Entry>
  pin?: { name: string; ids: string[] }
}
export type Action =
  | { type: 'attempt' | 'skip' | 'next' | 'clearLegacy' }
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

export function samePlan(day: Session, items: Climb[]) {
  return day.ids.length === items.length && day.ids.every((id, i) => items[i].id === id)
}

export function startSession(items: Climb[], started: number, stops?: CircuitStop[]): Session {
  const ids = sessionClimbs(items).map((c) => c.id)
  return { started, stops, area: items[0].area, ids, current: ids[0], entries: {} }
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
      stops: undefined,
      ended: Math.max(session.started, action.time),
      ids: tried,
      entries: Object.fromEntries(tried.map((id) => [id, entries[id]])),
    }
  }
  const entry = entries[current] ?? { attempts: 0 }
  const next = ids[(ids.indexOf(current) + 1) % ids.length]
  if (action.type === 'next') return { ...session, current: next }
  if (entry.sent && !(action.type === 'clearLegacy' && entry.sent === true)) return session
  const updated =
    action.type === 'skip'
      ? { ...entry, skipped: true }
      : { attempts: entry.attempts + Number(action.type === 'attempt') }
  return {
    ...session,
    current: action.type === 'skip' ? next : current,
    entries: { ...entries, [current]: updated },
  }
}

/**
 * Only an explicit new mark can add a send. Follow that exact ascent through
 * corrections, even when it belongs to another angle or a later stop on the walk.
 */
export function syncSend(session: Session, video: string, before: Marks, after: Marks, credit: boolean) {
  if (session.ended !== undefined || before === after) return session
  const id = session.ids.find((stop) => problemOf(stop) === problemOf(video))
  if (!id) return session
  const entry = session.entries[id] ?? { attempts: 0 }
  const { sent } = entry
  if (sent === true) return session
  const entries = { ...session.entries }
  const start = today(new Date(session.started))
  if (sent) {
    // Unbookmarking a video can move its send to another saved angle.
    const owner = after.sent.includes(sent.owner)
      ? sent.owner
      : after.sent.find(
          (key) =>
            problemOf(key) === problemOf(id) &&
            !before.sent.includes(key) &&
            after.dates[key] === sent.day,
        )
    const day = owner && after.dates[owner]
    if (owner === sent.owner && day === sent.day) return session
    if (owner && day && day >= start) entries[id] = { ...entry, sent: { ...sent, owner, day } }
    else if (sent.implicit && !entry.skipped) delete entries[id]
    else entries[id] = { attempts: sent.implicit ? 0 : entry.attempts, skipped: entry.skipped }
  } else {
    const day = after.dates[video]
    if (!credit || before.sent.includes(video) || !after.sent.includes(video) || !day || day < start)
      return session
    // The successful try is implicit only when no attempts were tapped.
    entries[id] = {
      ...entry,
      attempts: Math.max(1, entry.attempts),
      sent: { owner: video, day, implicit: !entry.attempts },
    }
  }
  return { ...session, entries }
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

function restoreStops(value: Session['stops'], ids: string[]) {
  if (!Array.isArray(value) || value.length > 4) return
  const meters = (n?: number) => n === undefined || (Number.isFinite(n) && n >= 0)
  let index = 0
  for (const stop of value) {
    if (
      typeof stop?.name !== 'string' ||
      !Array.isArray(stop.ids) ||
      !stop.ids.length ||
      stop.ids.some((id: string) => id !== ids[index++])
    )
      return
    const drive = stop.drive
    if (
      drive !== undefined &&
      (!drive ||
        (drive.parking !== null && typeof drive.parking !== 'string') ||
        !meters(drive.back) ||
        !meters(drive.approach))
    )
      return
  }
  return index === ids.length ? value : undefined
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
    if (e && Number.isSafeInteger(e.attempts) && e.attempts >= 0) {
      const send = e.sent
      const valid =
        send === true ||
        (send &&
          known.has(send.owner) &&
          problemOf(send.owner) === problemOf(id) &&
          typeof send.day === 'string' &&
          typeof send.implicit === 'boolean')
      entries[id] = {
        attempts: (prior?.attempts ?? 0) + e.attempts,
        sent: prior?.sent ?? (valid && e.attempts ? send : undefined),
        skipped: prior?.skipped || e.skipped === true,
      }
    }
  }
  if (s.ended !== undefined && !ids.some((id) => entries[id]?.attempts)) return
  const name = typeof s.pin?.name === 'string' ? s.pin.name.trim().slice(0, 60) : ''
  const pinned = ids.filter(
    (id) =>
      Array.isArray(s.pin?.ids) &&
      s.pin.ids.includes(id) &&
      entries[id]?.attempts &&
      !entries[id].sent &&
      !entries[id].skipped,
  )
  const pin = name && pinned.length ? { name, ids: pinned } : undefined
  return {
    ...s,
    ids,
    stops: restoreStops(s.stops, ids),
    entries,
    pin,
    current: first.get(problemOf(s.current)) ?? ids[0] ?? '',
  }
}
