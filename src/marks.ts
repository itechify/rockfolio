// A visitor's saved and sent climbs and their notes, kept on this device for each channel.
import {
  type Practice,
  type CueEvent,
  joinPractice,
  cueLimit,
  readPractice,
  undoPractice,
  cruxCount,
  joinCruxes,
  readCruxes,
  type Crux,
  type Cruxes,
} from './crux.ts'
import { createContext, useEffect, useRef, useState } from 'react'
import {
  channel,
  climbs,
  catalogInfo,
  groupBy,
  anglesOf,
  problemOf,
  type Climb,
  type Channel,
} from './catalog.ts'

export type Notes = Record<string, string>
/** The day each climb was sent, such as 2026-12-16. Climbs marked before dates were kept have none. */
export type Dates = Record<string, string>
export type Marks = {
  saved: string[]
  sent: string[]
  notes: Notes
  dates: Dates
  /** Additional send days on the same video. The primary date stays editable. */
  repeats?: Record<string, string[]>
  cruxes?: Cruxes
  practice?: Practice
}
export const VideoCruxes = createContext<Cruxes | undefined>(undefined)
export const noMarks: Marks = { saved: [], sent: [], notes: {}, dates: {} }

/** Includes sends hidden by removing the bookmark. An empty date is an undated ascent. */
export function sendDays(marks: Marks, owner: string) {
  return marks.sent.includes(owner) ? [marks.dates[owner] ?? '', ...(marks.repeats?.[owner] ?? [])] : []
}

function withDays(marks: Marks, owner: string, days: string[]): Marks {
  const dates = { ...marks.dates }
  const repeats = { ...marks.repeats }
  if (days[0]) dates[owner] = days[0]
  else delete dates[owner]
  if (days.length > 1) repeats[owner] = days.slice(1)
  else delete repeats[owner]
  const sent = days.length
    ? marks.sent.includes(owner)
      ? marks.sent
      : [...marks.sent, owner]
    : marks.sent.filter((id) => id !== owner)
  const result: Marks = { ...marks, dates, sent, repeats }
  if (!Object.keys(repeats).length) delete result.repeats
  return result
}

/** Roll back just this video, leaving newer edits in other tabs intact. */
export function undoCorrection(current: Marks, before: Marks, after: Marks, owner: string) {
  if (before === after) return current
  if (JSON.stringify(sendDays(current, owner)) !== JSON.stringify(sendDays(after, owner))) return current
  const next = withDays(current, owner, sendDays(before, owner))
  if (!before.saved.includes(owner) && after.saved.includes(owner) && !current.notes[owner])
    next.saved = current.saved.filter((id) => id !== owner)
  return next
}

/** Keep one ascent per problem and day, without discarding other days on either angle. */
export function dedupeSends(marks: Marks): Marks {
  const seen = new Set<string>()
  const sent = [...new Set(marks.sent)]
  let next = sent.length === marks.sent.length ? marks : { ...marks, sent }
  for (const id of sent) {
    if (!marks.saved.includes(id) || (!anglesOf(id) && !marks.repeats?.[id])) continue
    const days = sendDays(marks, id)
    const unique = days.filter((day) => {
      const key = problemOf(id) + ':' + day
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (unique.length !== days.length) next = withDays(next, id, unique)
  }
  return next
}

/** Prefer this angle's own ascent when there are repeats. */
export function sendId({ saved, sent }: Marks, id: string) {
  const active = (key: string) => sent.includes(key) && saved.includes(key)
  return active(id) ? id : anglesOf(id)?.find(active)
}
export const isSent = (marks: Marks, id: string) => !!sendId(marks, id)

/** Count each ascent once, even if a filter only matches the other angle's note. */
export function sentRows(items: Climb[], marks: Marks) {
  const rows = new Map<string, Climb>()
  for (const c of items) {
    const id = sendId(marks, c.id)
    if (id && (id === c.id || !rows.has(id))) rows.set(id, c)
  }
  return [...rows.values()]
}

/** Removing a climb leaves its sent record and note alone. If another angle is
 * still bookmarked, keep the send visible there without overwriting a repeat. */
export function toggleSaved(marks: Marks, id: string): Marks {
  if (!marks.saved.includes(id)) return dedupeSends({ ...marks, saved: [...marks.saved, id] })
  const saved = marks.saved.filter((other) => other !== id)
  const sibling = anglesOf(id)?.find((other) => saved.includes(other) && !marks.sent.includes(other))
  if (!sibling || !marks.sent.includes(id)) return { ...marks, saved }
  const { [id]: day, ...dates } = marks.dates
  if (day) dates[sibling] = day
  const next = { ...marks, saved, sent: marks.sent.map((key) => (key === id ? sibling : key)), dates }
  if (marks.repeats?.[id]) {
    const { [id]: days, ...rest } = marks.repeats
    next.repeats = { ...rest, [sibling]: days }
  }
  return next
}
/** The date on the visitor's own calendar. */
export function today(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}
/** A real day that has come. Someone halfway through typing a year has not got there yet. */
export function isDate(text: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(text) || text < '1950' || text > today()) return false
  // Browsers disagree about February 30: an error, or March 2.
  const time = Date.parse(text + 'T12:00Z')
  return time > -Infinity && new Date(time).toISOString().startsWith(text)
}
export const sentOn = (marks: Marks, id: string) => marks.dates[sendId(marks, id) ?? ''] || ''
/** Never fall through to another angle when the displayed ascent has changed or gone. */
export function removeSend(marks: Marks, owner: string, day: string): Marks {
  if (sendId(marks, owner) !== owner) return marks
  return removeRecordedSend(marks, owner, day)
}
/** Session corrections also apply to an ascent hidden by removing its bookmark. */
export function removeRecordedSend(marks: Marks, owner: string, day: string): Marks {
  const days = sendDays(marks, owner)
  if (!days.includes(day)) return marks
  return withDays(
    marks,
    owner,
    days.filter((d) => d !== day),
  )
}

/** Record another day without replacing an older send, even on a hidden bookmark. */
export function recordSend(marks: Marks, owner: string, day: string) {
  const days = sendDays(marks, owner)
  if (days.includes(day) || siblingSend(marks, owner, day)) return marks
  const saved = marks.saved.includes(owner) ? marks.saved : [...marks.saved, owner]
  return dedupeSends(withDays({ ...marks, saved }, owner, [day, ...days].sort().reverse()))
}
/** A sent climb belongs to the saved list as well. */
export function toggleSent(marks: Marks, id: string, day = today()): Marks {
  id = sendId(marks, id) ?? id
  // Re-marking a hidden send restores the original entry, including an unknown date.
  if (marks.sent.includes(id) && !marks.saved.includes(id)) return toggleSaved(marks, id)
  if (marks.sent.includes(id)) return removeSend(marks, id, marks.dates[id] ?? '')
  return {
    ...marks,
    saved: marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
    sent: [...marks.sent, id],
    dates: { ...marks.dates, [id]: day },
  }
}
/** Match the same visible ascents as dedupeSends, including an undated repeat. */
export function siblingSend(marks: Marks, owner: string, day: string) {
  if (marks.repeats?.[owner]?.includes(day)) return owner
  return anglesOf(owner)?.find(
    (id) => id !== owner && sendId(marks, id) === id && sendDays(marks, id).includes(day),
  )
}
export function writeDate(marks: Marks, id: string, day: string): Marks {
  id = sendId(marks, id) ?? id
  if (siblingSend(marks, id, day)) return marks
  const { [id]: _, ...dates } = marks.dates
  return { ...marks, dates: day ? { ...dates, [id]: day } : dates }
}
/** Restore the exact ascent removed, even if a repeat still shows as sent. */
export function undoSent(marks: Marks, before: Marks, id: string, day?: string) {
  const owner = sendId(before, id)
  if (!owner) return marks.sent.includes(id) ? toggleSent(marks, id) : marks
  if (before.repeats?.[owner]) return recordSend(marks, owner, day ?? before.dates[owner] ?? '')
  if (marks.sent.includes(owner)) return marks
  const date = before.dates[owner]
  return joinMarks(marks, {
    saved: [owner],
    sent: [owner],
    notes: {},
    dates: date ? { [owner]: date } : {},
  })
}
/** A climb worth a note belongs to the saved list too, which is where notes are read. */
export function writeNote(marks: Marks, id: string, text: string): Marks {
  const { [id]: _, ...others } = marks.notes
  if (!text.trim()) return { ...marks, notes: others }
  const saved = marks.saved.includes(id) ? marks : toggleSaved(marks, id)
  return { ...saved, notes: { ...others, [id]: text } }
}
export function writeCrux(marks: Marks, c: Climb, item: Crux, remove = false): Marks {
  const cruxes = { ...marks.cruxes }
  const list = (cruxes[c.videoId] ?? []).filter((other) => other.id !== item.id)
  if (!remove) list.push(item)
  if (list.length) cruxes[c.videoId] = list
  else delete cruxes[c.videoId]
  return {
    ...marks,
    saved: remove || marks.saved.includes(c.id) ? marks.saved : [...marks.saved, c.id],
    cruxes,
  }
}
/** The event time also identifies the editor, even when the device clock stands still. */
export function practiceTime(marks: Marks, id: string, now = Date.now()) {
  return Math.max(now, (marks.practice?.[id]?.at(-1)?.at ?? -1) + 1)
}

export function undoDraft(marks: Marks, id: string, at: number): Marks {
  const practice = { ...marks.practice }
  const events = practice[id]
  if (!events) return marks
  const kept = events.filter((event) => event.kind !== 'correction' || event.at !== at)
  if (kept.length === events.length) return marks
  if (kept.length) practice[id] = kept
  else delete practice[id]
  return { ...marks, practice }
}

/** Keystrokes in one correction replace the same event. A new attempt starts another. */
export function writePractice(marks: Marks, id: string, event: CueEvent): Marks {
  const practice = { ...marks.practice }
  const events = (practice[id] ?? []).filter((e) => e.at !== event.at || e.kind !== event.kind)
  const text = event.text.slice(0, cueLimit).trim()
  if (event.kind === 'star' || text) events.push({ ...event, text })
  if (events.length) practice[id] = events.sort((a, b) => a.at - b.at)
  else delete practice[id]
  return {
    ...marks,
    saved: marks.saved.includes(id) || !events.length ? marks.saved : [...marks.saved, id],
    practice,
  }
}

function practiceCount(marks: Marks) {
  return Object.values(marks.practice ?? {}).reduce((n, events) => n + events.length, 0)
}
const changes = (n: number) => n + (n === 1 ? ' cue update' : ' cue updates')

/** Notes from another device. Where both have one, keep both rather than choose. */
export function joinNotes(own: Notes, brought: Notes): Notes {
  const notes = { ...own }
  for (const [id, text] of Object.entries(brought)) {
    const mine = own[id] ?? ''
    if (!mine.includes(text)) notes[id] = text.includes(mine) ? text : mine + '\n' + text
  }
  return notes
}
/** Dates from another device. One already here for a climb that is marked sent stays. */
export function joinDates(own: Marks, brought: Dates): Dates {
  const kept = Object.entries(own.dates).filter(([id]) => !brought[id] || own.sent.includes(id))
  return { ...brought, ...Object.fromEntries(kept) }
}
/** What was added between two sets of marks: "3 saved, 1 marked sent, 2 notes". */
export function gains(before: Marks, after: Marks) {
  const count = (changed: (id: string) => boolean) => after.saved.filter(changed).length
  const saved = count((id) => !before.saved.includes(id))
  const sent = count(
    (id) => after.sent.includes(id) && !(before.saved.includes(id) && before.sent.includes(id)),
  )
  const dates = count(
    (id) =>
      before.saved.includes(id) &&
      before.sent.includes(id) &&
      (after.dates[id] !== before.dates[id] || sendDays(after, id).length > sendDays(before, id).length),
  )
  const notes = Object.keys(after.notes).filter((id) => after.notes[id] !== before.notes[id]).length
  const total = (m: Marks) => Object.values(m.cruxes ?? {}).reduce((n, list) => n + list.length, 0)
  const added = total(after) - total(before)
  const updates = practiceCount(after) - practiceCount(before)
  const links = Object.entries(after.cruxes ?? {}).reduce((count, [video, items]) => {
    const existing = new Set(before.cruxes?.[video]?.filter((c) => !c.angle).map((c) => c.id))
    return count + items.filter((c) => c.angle && existing.has(c.id)).length
  }, 0)
  return [
    added && cruxCount(added),
    links && links + (links === 1 ? ' paired cue' : ' paired cues'),
    updates && changes(updates),
    saved && saved + ' saved',
    sent && sent + ' marked sent',
    dates && dates + (dates === 1 ? ' date' : ' dates'),
    notes && notes + (notes === 1 ? ' note' : ' notes'),
  ]
    .filter(Boolean)
    .join(', ')
}
/** Everything that joining added, taken off again. What changed since then stays. */
export function takeBack(marks: Marks, before: Marks, after: Marks): Marks {
  function texts(key: 'notes' | 'dates') {
    const now = { ...marks[key] }
    for (const id of Object.keys({ ...before[key], ...after[key] })) {
      if (after[key][id] === before[key][id] || now[id] !== after[key][id]) continue
      if (before[key][id] === undefined) delete now[id]
      else now[id] = before[key][id]
    }
    return now
  }
  // Importing a previously hidden bookmark can coalesce a same-day pair.
  // Restore the original records too, so Undo cannot hide the surviving send.
  const sent = marks.sent.filter(
    (id) => before.sent.includes(id) || !after.sent.includes(id) || marks.dates[id] !== after.dates[id],
  )
  for (const id of before.sent) if (!after.sent.includes(id) && !sent.includes(id)) sent.push(id)

  const practice = marks.practice && undoPractice(marks.practice, before.practice, after.practice)
  const retained = new Set(
    Object.entries(practice ?? {}).flatMap(([id, events]) =>
      events.map((e) => id.split('~')[0] + ':' + e.move),
    ),
  )
  // Editing an interval or cue keeps its ID. Only remove untouched imports.
  const cruxes = { ...marks.cruxes }
  const edited = new Set<string>()
  for (const [video, list] of Object.entries(cruxes)) {
    const imported = new Map(after.cruxes?.[video]?.map((c) => [c.id, c]))
    const previous = new Map(before.cruxes?.[video]?.map((c) => [c.id, c]))
    const kept = list
      .filter(({ id, start, end, cue, angle }) => {
        const original = imported.get(id)
        if (
          !original ||
          original.start !== start ||
          original.end !== end ||
          original.cue !== cue ||
          JSON.stringify(angle) !== JSON.stringify(original.angle)
        ) {
          edited.add(video)
          return true
        }
        return previous.has(id) || retained.has(video + ':' + id)
      })
      .map((item) => {
        const old = previous.get(item.id)
        if (
          old &&
          !old.angle &&
          item.angle &&
          JSON.stringify(item.angle) === JSON.stringify(imported.get(item.id)?.angle)
        ) {
          const { angle: _, ...unpaired } = item
          return unpaired
        }
        return item
      })
    if (kept.length) cruxes[video] = kept
    else delete cruxes[video]
  }

  const repeats = { ...marks.repeats }
  for (const id of Object.keys({ ...before.repeats, ...after.repeats })) {
    if (JSON.stringify(repeats[id]) !== JSON.stringify(after.repeats?.[id])) continue
    if (before.repeats?.[id]) repeats[id] = before.repeats[id]
    else delete repeats[id]
  }
  const notes = texts('notes')
  const dates = texts('dates')
  const saved = marks.saved.filter(
    (id) =>
      before.saved.includes(id) ||
      !after.saved.includes(id) ||
      practice?.[id]?.length ||
      (notes[id] && notes[id] !== before.notes[id]) ||
      (sent.includes(id) && (!before.sent.includes(id) || dates[id] !== before.dates[id])),
  )
  // A crux is reachable from any chapter. Keep just one bookmark if it needs one.
  for (const id of saved) edited.delete(id.split('~')[0])
  for (const id of marks.saved) if (edited.delete(id.split('~')[0])) saved.push(id)
  return {
    saved,
    sent,
    notes,
    dates,
    ...(marks.cruxes && { cruxes }),
    ...(Object.keys(repeats).length && { repeats }),
    ...(practice && { practice }),
  }
}
/** Marks from another device or app, added to the ones here. Nothing is taken away. */
export function joinMarks(own: Marks, brought: Marks): Marks {
  const repeats = { ...own.repeats }
  for (const [id, days] of Object.entries(brought.repeats ?? {})) {
    // Preserve the local primary date when the same climb is already here.
    repeats[id] = own.sent.includes(id)
      ? [...new Set([...(own.repeats?.[id] ?? []), ...sendDays(brought, id)])].filter(
          (day) => day !== (own.dates[id] ?? ''),
        )
      : days
  }
  return dedupeSends({
    saved: [...new Set([...own.saved, ...brought.saved])],
    sent: [...new Set([...own.sent, ...brought.sent])],
    notes: joinNotes(own.notes, brought.notes),
    dates: joinDates(own, brought.dates),
    ...(Object.keys(repeats).length && { repeats }),
    ...((own.practice || brought.practice) && {
      practice: joinPractice(own.practice, brought.practice),
    }),
    ...((own.cruxes || brought.cruxes) && { cruxes: joinCruxes(own.cruxes, brought.cruxes) }),
  })
}

/** A filtered import includes only the displayed bookmarks and notes. If the
 * recorded angle is filtered out, bring its send on the matching video. */
export function importPreview(marks: Marks, saved = marks.saved) {
  const selected = new Set(saved)
  const owners = new Map<string, string>()
  for (const id of saved) {
    const owner = sendId(marks, id)
    if (owner && !owners.has(owner)) owners.set(owner, selected.has(owner) ? owner : id)
  }
  const dates: Dates = {}
  const repeats: NonNullable<Marks['repeats']> = {}
  for (const [owner, id] of owners) {
    if (marks.dates[owner]) dates[id] = marks.dates[owner]
    if (marks.repeats?.[owner]) repeats[id] = marks.repeats[owner]
  }
  const notes = pick(marks.notes, (id) => selected.has(id))
  // Cruxes belong to a video. Bring those of the displayed climbs.
  const videos = groupBy(
    marks.cruxes ? climbs.filter((c) => selected.has(c.id) && marks.cruxes?.[c.videoId]?.length) : [],
    (c) => c.videoId,
  ).map(([video, items]) => ({
    video,
    names: items.map((c) => c.name),
    intervals: marks.cruxes![video],
  }))
  const cruxes =
    marks.cruxes && Object.fromEntries(videos.map(({ video, intervals }) => [video, intervals]))
  const brought = dedupeSends({
    saved,
    sent: [...owners.values()],
    dates,
    notes,
    ...(cruxes && { cruxes }),
    ...(Object.keys(repeats).length && { repeats }),
    ...(marks.practice && { practice: pick(marks.practice, (id) => selected.has(id)) }),
  })
  const sends = brought.sent.reduce((sum, id) => sum + sendDays(brought, id).length, 0)
  const count = Object.keys(notes).length
  const marked = videos.reduce((n, { intervals }) => n + intervals.length, 0)
  const details = [
    sends && sends + (sends === 1 ? ' send' : ' sends'),
    count && count + (count === 1 ? ' note' : ' notes'),
    marked && cruxCount(marked),
    practiceCount(brought) && changes(practiceCount(brought)),
  ]
    .filter(Boolean)
    .join(' · ')
  return { brought, details, videos }
}

function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    /* Local storage may be disabled. */
  }
}
/** Every note or date in storage, including those on climbs that only a newer version knows. */
function storedTexts(key: string): Record<string, string> {
  const texts = Object(stored(key)) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(texts).filter((text): text is [string, string] => typeof text[1] === 'string'),
  )
}
const pick = <T>(texts: Record<string, T>, wanted: (id: string) => boolean) =>
  Object.fromEntries(Object.entries(texts).filter(([id]) => wanted(id)))
/** What this device stores for one channel. */
function shelf(of: Channel) {
  const key = 'rockfolio:' + of.handle
  const keys = {
    saved: key,
    sent: key + ':sent',
    notes: key + ':notes',
    dates: key + ':dates',
    repeats: key + ':repeats',
    cruxes: key + ':cruxes',
    practice: key + ':practice',
  }
  const known = new Set(catalogInfo[of.key].ids)
  const lengths = new Map(of === channel ? climbs.map((c) => [c.videoId, c.seconds]) : [])
  function read(key: string): string[] {
    const ids = stored(key)
    return Array.isArray(ids) ? ids.filter((id) => known.has(id)) : []
  }
  /** A newer version open in another tab may have saved climbs this one does not know. */
  function writeIds(key: string, ids: string[]) {
    const before = stored(key)
    const others = Array.isArray(before)
      ? before.filter((id) => typeof id === 'string' && !known.has(id))
      : []
    localStorage.setItem(key, JSON.stringify([...ids, ...others]))
  }
  function writeTexts(key: string, texts: Record<string, string>) {
    const others = pick(storedTexts(key), (id) => !known.has(id))
    localStorage.setItem(key, JSON.stringify({ ...texts, ...others }))
  }
  function readRepeats() {
    const repeats: Record<string, string[]> = {}
    for (const [id, days] of Object.entries(Object(stored(keys.repeats)))) {
      if (Array.isArray(days))
        repeats[id] = days.filter((day) => day === '' || (typeof day === 'string' && isDate(day)))
    }
    return repeats
  }
  function writeCues(marks: Marks) {
    const newer = readCruxes(stored(keys.cruxes), (id) => (known.has(id) ? 0 : Infinity))
    localStorage.setItem(keys.cruxes, JSON.stringify({ ...newer, ...marks.cruxes }))
  }
  return {
    keys: Object.values(keys),
    /** Pairing across channels changes only the cues and, for a new cue, its bookmark. */
    writeAngle(before: Marks, next: Marks) {
      if (before === next) return
      writeCues(next)
      if (next.saved !== before.saved) {
        try {
          writeIds(keys.saved, next.saved)
        } catch (error) {
          writeCues(before)
          throw error
        }
      }
    },
    read: (): Marks =>
      dedupeSends({
        saved: read(keys.saved),
        practice: readPractice(stored(keys.practice), (id) => known.has(id)),
        cruxes: readCruxes(
          stored(keys.cruxes),
          (id) => lengths.get(id) ?? (known.has(id) ? Infinity : 0),
        ),
        sent: read(keys.sent),
        repeats: pick(readRepeats(), (id) => known.has(id)),
        notes: pick(storedTexts(keys.notes), (id) => known.has(id)),
        dates: pick(storedTexts(keys.dates), (id) => known.has(id)),
      }),
    write(marks: Marks) {
      writeIds(keys.saved, marks.saved)
      writeIds(keys.sent, marks.sent)
      writeTexts(keys.notes, marks.notes)
      writeTexts(keys.dates, marks.dates)
      const repeats = pick(readRepeats(), (id) => !known.has(id))
      localStorage.setItem(keys.repeats, JSON.stringify({ ...repeats, ...marks.repeats }))
      const unknown = readPractice(stored(keys.practice), (id) => !known.has(id))
      localStorage.setItem(keys.practice, JSON.stringify({ ...unknown, ...marks.practice }))
      writeCues(marks)
    },
  }
}
const own = shelf(channel)
const others = new Map<Channel, ReturnType<typeof shelf>>()
/** Private records stay on their channel, including for paired moves. */
export function shelfOf(other: Channel) {
  if (!others.has(other)) others.set(other, shelf(other))
  return others.get(other)!
}
/** How many climbs this device has saved from another channel. */
export const savedFrom = (other: Channel) => shelfOf(other).read().saved.length

let asked = false
export function useMarks() {
  const [marks, setMarks] = useState(own.read)
  const [temporary, setTemporary] = useState(false)
  /** Holds the marks once this device refuses to store them. */
  const unstored = useRef<Marks | null>(null)
  useEffect(() => {
    const refresh = () => {
      if (!unstored.current) setMarks(own.read())
    }
    const changed = (e: StorageEvent) => {
      if (own.keys.includes(e.key ?? '')) refresh()
    }
    // A page returned to with Back has missed what other tabs stored since.
    const returned = (e: PageTransitionEvent) => e.persisted && refresh()
    window.addEventListener('storage', changed)
    window.addEventListener('pageshow', returned)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('pageshow', returned)
    }
  }, [])
  /** Changes what is stored now, so that nothing another tab wrote is lost. */
  function keep(change: (marks: Marks) => Marks) {
    const next = change(unstored.current ?? own.read())
    setMarks(next)
    try {
      own.write(next)
      unstored.current = null
      // Ask the browser not to clear saves when it runs short of space. Some ask the visitor in turn.
      if (next.saved.length && !asked) {
        asked = true
        navigator.storage?.persist?.().catch(() => {})
      }
    } catch {
      unstored.current = next
    }
    setTemporary(!!unstored.current)
  }
  return { marks, keep, temporary }
}
