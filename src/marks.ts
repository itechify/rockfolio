// A visitor's saved and sent climbs and their notes, kept on this device for each channel.
import { cruxCount, joinCruxes, readCruxes, type Crux, type Cruxes } from './crux.ts'
import { createContext, useEffect, useRef, useState } from 'react'
import { channel, climbs, catalogInfo, type Climb, type Channel } from './catalog.ts'

export type Notes = Record<string, string>
/** The day each climb was sent, such as 2026-12-16. Climbs marked before dates were kept have none. */
export type Dates = Record<string, string>
export type Marks = { saved: string[]; sent: string[]; notes: Notes; dates: Dates; cruxes?: Cruxes }
export const VideoCruxes = createContext<Cruxes | undefined>(undefined)
export const noMarks: Marks = { saved: [], sent: [], notes: {}, dates: {} }

/** Removing a climb leaves its sent record and note alone, so saving it again brings them back. */
export const toggleSaved = (marks: Marks, id: string): Marks => ({
  ...marks,
  saved: marks.saved.includes(id) ? marks.saved.filter((other) => other !== id) : [...marks.saved, id],
})
export const isSent = ({ saved, sent }: Marks, id: string) => sent.includes(id) && saved.includes(id)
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
export const sentOn = (marks: Marks, id: string) => (isSent(marks, id) && marks.dates[id]) || ''
/** A sent climb belongs to the saved list as well. */
export function toggleSent(marks: Marks, id: string, day = today()): Marks {
  // Re-marking a hidden send restores the original entry, including an unknown date.
  if (marks.sent.includes(id) && !marks.saved.includes(id)) return toggleSaved(marks, id)
  const others = marks.sent.filter((other) => other !== id)
  const { [id]: _, ...dates } = marks.dates
  if (isSent(marks, id)) return { ...marks, sent: others, dates }
  return {
    ...marks,
    saved: marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
    sent: [...others, id],
    dates: { ...dates, [id]: day },
  }
}
export function writeDate(marks: Marks, id: string, day: string): Marks {
  const { [id]: _, ...dates } = marks.dates
  return { ...marks, dates: day ? { ...dates, [id]: day } : dates }
}
/** A climb worth a note belongs to the saved list too, which is where notes are read. */
export function writeNote(marks: Marks, id: string, text: string): Marks {
  const { [id]: _, ...others } = marks.notes
  if (!text.trim()) return { ...marks, notes: others }
  return {
    ...marks,
    saved: marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
    notes: { ...others, [id]: text },
  }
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
  const sent = count((id) => isSent(after, id) && !isSent(before, id))
  const dates = count((id) => isSent(before, id) && sentOn(after, id) !== sentOn(before, id))
  const notes = Object.keys(after.notes).filter((id) => after.notes[id] !== before.notes[id]).length
  const total = (m: Marks) => Object.values(m.cruxes ?? {}).reduce((n, list) => n + list.length, 0)
  const added = total(after) - total(before)
  return [
    added && cruxCount(added),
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
  const left = (key: 'saved' | 'sent') =>
    marks[key].filter((id) => before[key].includes(id) || !after[key].includes(id))
  function texts(key: 'notes' | 'dates') {
    const now = { ...marks[key] }
    for (const id of Object.keys(after[key])) {
      if (after[key][id] === before[key][id] || now[id] !== after[key][id]) continue
      if (before[key][id] === undefined) delete now[id]
      else now[id] = before[key][id]
    }
    return now
  }
  return {
    ...marks,
    saved: left('saved'),
    sent: left('sent'),
    notes: texts('notes'),
    dates: texts('dates'),
  }
}
/** Marks from another device or app, added to the ones here. Nothing is taken away. */
export const joinMarks = (own: Marks, brought: Marks): Marks => ({
  saved: [...new Set([...own.saved, ...brought.saved])],
  sent: [...new Set([...own.sent, ...brought.sent])],
  notes: joinNotes(own.notes, brought.notes),
  dates: joinDates(own, brought.dates),
  ...((own.cruxes || brought.cruxes) && { cruxes: joinCruxes(own.cruxes, brought.cruxes) }),
})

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
const pick = (texts: Record<string, string>, wanted: (id: string) => boolean) =>
  Object.fromEntries(Object.entries(texts).filter(([id]) => wanted(id)))
/** What this device stores for one channel. */
function shelf(of: Channel) {
  const key = 'rockfolio:' + of.handle
  const keys = {
    saved: key,
    sent: key + ':sent',
    notes: key + ':notes',
    dates: key + ':dates',
    cruxes: key + ':cruxes',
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
  return {
    keys: Object.values(keys),
    read: (): Marks => ({
      saved: read(keys.saved),
      cruxes: readCruxes(stored(keys.cruxes), (id) => lengths.get(id) ?? (known.has(id) ? Infinity : 0)),
      sent: read(keys.sent),
      notes: pick(storedTexts(keys.notes), (id) => known.has(id)),
      dates: pick(storedTexts(keys.dates), (id) => known.has(id)),
    }),
    write(marks: Marks) {
      writeIds(keys.saved, marks.saved)
      writeIds(keys.sent, marks.sent)
      writeTexts(keys.notes, marks.notes)
      writeTexts(keys.dates, marks.dates)
      const newer = readCruxes(stored(keys.cruxes), (id) => (known.has(id) ? 0 : Infinity))
      localStorage.setItem(keys.cruxes, JSON.stringify({ ...newer, ...marks.cruxes }))
    },
  }
}
const own = shelf(channel)
const others = new Map<Channel, ReturnType<typeof shelf>>()
/** Another channel's marks, which this page shows no more of than their number. */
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
