import { anglesOf, problemOf, type Climb } from './catalog.ts'
import { recordSend, removeRecordedSend, sendDays, today, isDate, type Marks } from './marks.ts'
import type { QuickPlan } from './sessionWindow.ts'
import type { Band } from './view.ts'
import { progress } from './sendStats.ts'

// Old sessions stored just true. They have no proof of ownership of a logbook send.
type Ascent = { owner: string; day: string; implicit: boolean }
type Entry = {
  attempts: number
  /** The last live attempts' editor timestamps, in order. A Scout attempt has no editor. */
  drafts?: (number | null)[]
  sent?: true | Ascent
  removedDay?: string
  skipped?: boolean
}
/** One numbered stop can have several climbs. Distances are on foot, in meters. */
export type CircuitStop = {
  anchor?: string
  name: string
  ids: string[]
  drive?: { back?: number; parking: string | null; approach?: number }
}
export type Group = {
  type: string
  bands: Band[]
  band?: number
  mine?: string[]
}
export type Session = {
  quick?: QuickPlan
  group?: Group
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
  | { type: 'attempt'; draft?: number | null }
  | { type: 'undoAttempt' | 'skip' | 'next' | 'clearLegacy' }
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

// Keep the whole walk for offline preparation and the logbook. Only the local
// queue is filtered. An empty stop still has a photo and a place in the walk.
export function myStops(day: Session) {
  const mine = day.group?.mine && new Set(day.group.mine)
  return day.stops?.map((stop, i) => {
    const ids = mine ? stop.ids.filter((id) => mine.has(id)) : stop.ids
    const anchor = stop.anchor ?? stop.ids[0]
    return { ...stop, number: i + 1, anchor, ids, target: ids[0] ?? anchor }
  })
}

export function joinGroup(day: Session, group: Group, meet?: number) {
  const next = { ...day, group }
  const stops = myStops(next)!
  const stop =
    (meet && stops[meet - 1]) || stops.find((s) => day.stops![s.number - 1].ids.includes(day.current))!
  next.current = !meet && stop.ids.includes(day.current) ? day.current : stop.target
  return next
}

export function reduceSession(session: Session, action: Action): Session {
  if (session.ended !== undefined) return session
  const { ids, current, entries } = session
  if (action.type === 'end') {
    // Only keep the climbs actually tried in the logbook.
    const tried = ids.filter((id) => entries[id]?.attempts)
    return {
      ...session,
      stops: undefined,
      group: undefined,
      quick: undefined,
      ended: Math.max(session.started, action.time),
      ids: tried,
      entries: Object.fromEntries(
        tried.map((id) => {
          const { drafts: _, ...entry } = entries[id]
          return [id, entry]
        }),
      ),
    }
  }
  const path = session.group?.mine
    ? myStops(session)!.flatMap((s) => (s.ids.length ? s.ids : [s.anchor]))
    : ids
  if (action.type === 'choose')
    return path.includes(action.id) ? { ...session, current: action.id } : session
  const entry = entries[current] ?? { attempts: 0 }
  const next = path[(path.indexOf(current) + 1) % path.length]
  if (action.type === 'next') return { ...session, current: next }
  if (session.group?.mine && !session.group.mine.includes(current)) return session
  if (entry.sent && !(action.type === 'clearLegacy' && entry.sent === true)) return session
  if (action.type === 'undoAttempt') {
    if (!entry.attempts) return session
    const updated = { ...entry, attempts: entry.attempts - 1 }
    if (entry.drafts) updated.drafts = entry.drafts.slice(0, -1)
    return { ...session, entries: { ...entries, [current]: updated } }
  }
  const updated =
    action.type === 'skip'
      ? { ...entry, skipped: true }
      : {
          attempts: entry.attempts + Number(action.type === 'attempt'),
          ...(action.type === 'attempt' &&
            action.draft !== undefined && { drafts: [...(entry.drafts ?? []), action.draft] }),
        }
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
  if (!id || (session.group?.mine && !session.group.mine.includes(id) && !session.entries[id]?.sent))
    return session
  const entry = session.entries[id] ?? { attempts: 0 }
  const { sent } = entry
  if (sent === true) return session
  const entries = { ...session.entries }
  const start = today(new Date(session.started))
  if (sent) {
    if (sendDays(after, sent.owner).includes(sent.day)) return session
    // A changed date or a move to another bookmarked angle is a replacement.
    // Never fall back to a different ascent that was already there.
    const owner = (anglesOf(id) ?? [id]).find((key) => {
      const day = after.dates[key]
      return (
        day &&
        after.sent.includes(key) &&
        !sendDays(before, key).includes(day) &&
        (key === sent.owner || day === sent.day)
      )
    })
    const day = owner && after.dates[owner]
    if (owner && day && day >= start) entries[id] = { ...entry, sent: { ...sent, owner, day } }
    else if (sent.implicit && !entry.skipped) delete entries[id]
    else
      entries[id] = {
        attempts: sent.implicit ? 0 : entry.attempts,
        skipped: entry.skipped,
        ...(entry.drafts && { drafts: entry.drafts }),
      }
  } else {
    const day = sendDays(after, video).find((day) => !sendDays(before, video).includes(day))
    if (!credit || !day || day < start) return session
    // The successful try is implicit only when no attempts were tapped.
    entries[id] = {
      ...entry,
      attempts: Math.max(1, entry.attempts),
      sent: { owner: video, day, implicit: !entry.attempts },
    }
  }
  return { ...session, entries }
}

/** Keep the original association on disk so Undo can restore the exact outing.
 * A missing mark removes only its implicit try. A bookmark may have moved the
 * ascent to another angle, but a repeat on a different day cannot replace it. */
export function finishedSession(session: Session, marks: Marks): Session {
  const entries = { ...session.entries }
  for (const id of session.ids) {
    const entry = entries[id]
    const sent = entry?.sent
    if (!sent || sent === true || sendDays(marks, sent.owner).includes(sent.day)) continue
    const owner = anglesOf(id)?.find((key) => sendDays(marks, key).includes(sent.day))
    entries[id] = owner ? { ...entry, sent: { ...sent, owner } } : withoutSend(entry)
  }
  return { ...session, entries }
}

function withoutSend(entry: Entry): Entry {
  const { sent } = entry
  if (!sent || sent === true) return { ...entry, sent: undefined }
  return {
    ...entry,
    sent: undefined,
    removedDay: sent.day,
    attempts: sent.implicit ? 0 : entry.attempts,
  }
}

function sendDay(session: Session, id: string) {
  const { sent, removedDay } = session.entries[id]
  return sent && sent !== true ? sent.day : (removedDay ?? today(new Date(session.started)))
}

/** Credits follow the problem across angles, including when a bookmark has moved. */
export function otherCredits(session: Session, id: string, outings: Session[]) {
  const date = sendDay(session, id)
  const angles = anglesOf(id) ?? [id]
  return outings.flatMap((outing) => {
    if (outing.started === session.started) return []
    const key = angles.find((key) => {
      const sent = outing.entries[key]?.sent
      return sent && sent !== true && sent.day === date
    })
    return key ? [{ outing, key }] : []
  })
}

function replaceEntry(session: Session, id: string, entry: Entry): Session {
  let pin = session.pin
  if (pin && (entry.sent || !entry.attempts)) {
    const ids = pin.ids.filter((key) => key !== id)
    pin = ids.length ? { ...pin, ids } : undefined
  }
  return { ...session, pin, entries: { ...session.entries, [id]: entry } }
}

export function adjustAttempts(session: Session, marks: Marks, id: string, delta: -1 | 1) {
  const entry = finishedSession(session, marks).entries[id]
  if (session.ended === undefined || !entry) return session
  const attempts = entry.attempts + delta
  if (!Number.isSafeInteger(attempts) || attempts < (entry.sent ? 1 : 0)) return session
  const sent = entry.sent && entry.sent !== true ? { ...entry.sent, implicit: false } : entry.sent
  return replaceEntry(session, id, { ...entry, attempts, sent })
}

/** Restore only membership removed by this edit, preserving a newer list and its name. */
export function undoSessionSend(current: Session, before: Session, id: string) {
  const restored = replaceEntry(current, id, before.entries[id])
  if (before.pin?.ids.includes(id)) {
    const ids = current.ids.filter((key) => key === id || restored.pin?.ids.includes(key))
    restored.pin = { name: restored.pin?.name ?? before.pin.name, ids }
  }
  return restored
}

/** Only move another outing's credit if the visitor explicitly chose those outings. */
export function correctSession(
  session: Session,
  marks: Marks,
  id: string,
  outings: Session[] = [],
  moveFrom: number[] = [],
) {
  const entry = finishedSession(session, marks).entries[id]
  if (session.ended === undefined || !entry) return
  const sent = entry.sent
  const original = session.entries[id].sent
  const day = sendDay(session, id)
  const credits = otherCredits(session, id, outings)
  if (
    !sent &&
    (credits.length !== moveFrom.length ||
      credits.some(({ outing }) => outing.ended === undefined || !moveFrom.includes(outing.started)))
  )
    return
  const preferred = original && original !== true ? original.owner : id
  const owner =
    sent && sent !== true
      ? sent.owner
      : ((anglesOf(id) ?? [id]).find((key) => sendDays(marks, key).includes(day)) ?? preferred)
  const updated: Entry = sent
    ? withoutSend(entry)
    : {
        ...entry,
        removedDay: undefined,
        attempts: Math.max(1, entry.attempts),
        sent: { owner, day, implicit: !entry.attempts },
      }
  return {
    owner,
    session: replaceEntry(session, id, updated),
    moved: sent
      ? []
      : credits.map(({ outing, key }) => ({
          outing,
          key,
          next: replaceEntry(outing, key, withoutSend(outing.entries[key])),
        })),
    // Legacy booleans identify no particular ascent. A shared ascent stays in the logbook.
    marks: !sent
      ? recordSend(marks, owner, day)
      : sent === true || credits.length
        ? marks
        : removeRecordedSend(marks, owner, day),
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

function restoreStops(value: Session['stops'], ids: string[]) {
  if (!Array.isArray(value) || value.length > 4) return
  const meters = (n?: number) => n === undefined || (Number.isFinite(n) && n >= 0)
  let index = 0
  for (const stop of value) {
    if (
      typeof stop?.name !== 'string' ||
      !Array.isArray(stop.ids) ||
      !stop.ids.length ||
      (stop.anchor !== undefined && !stop.ids.includes(stop.anchor)) ||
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

function restoreGroup(group: Session['group'], ids: string[]) {
  if (
    !group ||
    typeof group.type !== 'string' ||
    !Array.isArray(group.bands) ||
    group.bands.length < 2 ||
    group.bands.length > 4 ||
    !group.bands.every(
      (b) => Array.isArray(b) && b.length === 2 && b.every((g) => typeof g === 'string'),
    )
  )
    return
  const { band, mine } = group
  if (band === undefined) return { type: group.type, bands: group.bands }
  if (
    Number.isInteger(band) &&
    group.bands[band] &&
    Array.isArray(mine) &&
    mine.every((id) => ids.includes(id))
  )
    return group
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
        ...(s.ended === undefined &&
          video === id &&
          !Object.hasOwn(entries, id) &&
          Array.isArray(e.drafts) &&
          e.drafts.length <= e.attempts &&
          e.drafts.every((at) => at === null || Number.isSafeInteger(at)) && { drafts: e.drafts }),
        sent: prior?.sent ?? (valid && e.attempts ? send : undefined),
        removedDay: typeof e.removedDay === 'string' && isDate(e.removedDay) ? e.removedDay : undefined,
        skipped: prior?.skipped || e.skipped === true,
      }
    }
  }
  // Editing the last try down to zero must leave the outing available for further edits.
  if (s.ended !== undefined && !ids.some((id) => entries[id])) return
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
  const itinerary = restoreStops(s.stops, ids)
  const group = itinerary && restoreGroup(s.group, ids)
  const restored = {
    ...s,
    ids,
    stops: itinerary,
    group,
    entries,
    pin,
    current: first.get(problemOf(s.current)) ?? ids[0] ?? '',
  }
  return group ? joinGroup(restored, group) : restored
}
