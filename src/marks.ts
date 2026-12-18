// A visitor's saved climbs, their notes and timed cues, kept on this device for each channel.
import { joinCruxes, overlaps, readCruxes, cruxCount, type Crux, type Cruxes } from './crux.ts'
import { createContext, useEffect, useRef, useState } from 'react'
import {
  channel,
  channels,
  chaptersOf,
  climbs,
  groupBy,
  idsOf,
  type Climb,
  type Channel,
} from './catalog.ts'

export type Notes = Record<string, string>
export type Marks = {
  saved: string[]
  notes: Notes
  cruxes?: Cruxes
}
export const VideoCruxes = createContext<Cruxes | undefined>(undefined)
export const noMarks: Marks = { saved: [], notes: {} }

export function toggleSaved(marks: Marks, id: string): Marks {
  const saved = marks.saved.includes(id)
    ? marks.saved.filter((other) => other !== id)
    : [...marks.saved, id]
  return { ...marks, saved }
}
/** Saves these climbs again, each where it was in the order before. */
export function restoreSaved(marks: Marks, ids: string[], before: string[]): Marks {
  const saved = marks.saved.slice()
  const missing = new Set(ids.filter((id) => !saved.includes(id)))
  // From the last one back, so that each finds the climb that came after it. Another tab can have
  // changed the rest since, which stays as it is.
  for (const id of [...missing].sort((a, b) => before.indexOf(b) - before.indexOf(a))) {
    const at = before.indexOf(id)
    const next = before.slice(at + 1).find((other) => saved.includes(other))
    const last = before
      .slice(0, Math.max(0, at))
      .reverse()
      .find((other) => saved.includes(other))
    if (at >= 0 && next) saved.splice(saved.indexOf(next), 0, id)
    else if (at >= 0) saved.splice(last ? saved.indexOf(last) + 1 : 0, 0, id)
    else saved.push(id)
  }
  return { ...marks, saved }
}
/** The date on the visitor's own calendar. */
export function today(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}
/** A climb worth a note belongs to the saved list too, which is where notes are read. */
export function writeNote(marks: Marks, id: string, text: string): Marks {
  const { [id]: _, ...others } = marks.notes
  if (!text.trim()) return { ...marks, notes: others }
  const saved = marks.saved.includes(id) ? marks : toggleSaved(marks, id)
  return { ...saved, notes: { ...others, [id]: text } }
}
/** The climb that a cue is about, as a longer video can have played on into the next one. */
export function cueHome(c: Climb, item: Crux) {
  if (overlaps(c, item)) return c
  // The entry for the whole video holds every cue.
  const there = chaptersOf(c).filter((other) => overlaps(other, item))
  return there.sort((a, b) => a.length - b.length)[0] ?? c
}
export function writeCrux(marks: Marks, c: Climb, item: Crux, remove = false): Marks {
  const { id } = cueHome(c, item)
  const cruxes = { ...marks.cruxes }
  const list = (cruxes[c.videoId] ?? []).filter((other) => other.id !== item.id)
  if (!remove) list.push(item)
  if (list.length) cruxes[c.videoId] = list
  else delete cruxes[c.videoId]
  return {
    ...marks,
    saved: remove || marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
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
/** What was added between two sets of marks: "3 saved, 2 notes". */
export function gains(before: Marks, after: Marks) {
  const saved = after.saved.filter((id) => !before.saved.includes(id)).length
  const notes = Object.keys(after.notes).filter((id) => after.notes[id] !== before.notes[id]).length
  const total = (m: Marks) => Object.values(m.cruxes ?? {}).reduce((n, list) => n + list.length, 0)
  const added = total(after) - total(before)
  const links = Object.entries(after.cruxes ?? {}).reduce((count, [video, items]) => {
    const existing = new Set(before.cruxes?.[video]?.filter((c) => !c.angle).map((c) => c.id))
    return count + items.filter((c) => c.angle && existing.has(c.id)).length
  }, 0)
  return [
    added && cruxCount(added),
    links && links + (links === 1 ? ' paired cue' : ' paired cues'),
    saved && saved + ' saved',
    notes && notes + (notes === 1 ? ' note' : ' notes'),
  ]
    .filter(Boolean)
    .join(', ')
}
/** Everything that joining added, taken off again. What changed since then stays. */
export function takeBack(marks: Marks, before: Marks, after: Marks): Marks {
  const notes = { ...marks.notes }
  for (const id of Object.keys({ ...before.notes, ...after.notes })) {
    if (after.notes[id] === before.notes[id] || notes[id] !== after.notes[id]) continue
    if (before.notes[id] === undefined) delete notes[id]
    else notes[id] = before.notes[id]
  }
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
        return previous.has(id)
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
  const saved = marks.saved.filter(
    (id) =>
      before.saved.includes(id) ||
      !after.saved.includes(id) ||
      (notes[id] && notes[id] !== before.notes[id]),
  )
  // A crux is reachable from any chapter. Keep just one bookmark if it needs one.
  for (const id of saved) edited.delete(id.split('~')[0])
  for (const id of marks.saved) if (edited.delete(id.split('~')[0])) saved.push(id)
  return { saved, notes, ...(marks.cruxes && { cruxes }) }
}
/** Marks from another device or app, added to the ones here. Nothing is taken away. */
export function joinMarks(own: Marks, brought: Marks): Marks {
  return {
    saved: [...new Set([...own.saved, ...brought.saved])],
    notes: joinNotes(own.notes, brought.notes),
    ...((own.cruxes || brought.cruxes) && { cruxes: joinCruxes(own.cruxes, brought.cruxes) }),
  }
}
/**
 * Marks that this page couldn't store, with what other tabs stored meanwhile.
 * @param base What was stored when that failed.
 */
export function catchUp(mine: Marks, base: Marks, now: Marks): Marks {
  const added = now.saved.filter((id) => !base.saved.includes(id) && !mine.saved.includes(id))
  const removed = new Set(base.saved.filter((id) => !now.saved.includes(id)))
  const changed = pick(now.notes, (id) => now.notes[id] !== base.notes[id])
  const untouched = pick(changed, (id) => mine.notes[id] === base.notes[id])
  const cruxes = Object.fromEntries(
    Object.entries(now.cruxes ?? {}).map(([video, list]) => {
      const known = new Set(base.cruxes?.[video]?.map(({ id }) => id))
      return [video, list.filter(({ id }) => !known.has(id))]
    }),
  )
  return {
    saved: [...mine.saved.filter((id) => !removed.has(id)), ...added],
    notes: joinNotes({ ...mine.notes, ...untouched }, changed),
    cruxes: joinCruxes(mine.cruxes, cruxes),
  }
}

/** A filtered import includes only the displayed bookmarks, their notes and cues. */
export function importPreview(marks: Marks, saved = marks.saved) {
  const selected = new Set(saved)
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
  const brought: Marks = { saved, notes, ...(cruxes && { cruxes }) }
  const count = Object.keys(notes).length
  const marked = videos.reduce((n, { intervals }) => n + intervals.length, 0)
  const details = [count && count + (count === 1 ? ' note' : ' notes'), marked && cruxCount(marked)]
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
/** Every note in storage, including those on climbs that only a newer version knows. */
function storedTexts(key: string): Record<string, string> {
  const texts = Object(stored(key)) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(texts).filter((text): text is [string, string] => typeof text[1] === 'string'),
  )
}
const pick = <T>(texts: Record<string, T>, wanted: (id: string) => boolean) =>
  Object.fromEntries(Object.entries(texts).filter(([id]) => wanted(id)))
/** Sessions, sends, attempt notes, votes and a day out for each area, all from older versions. */
const retired =
  /^rockfolio:(@[^:]+:(sent|dates|repeats|practice|sessions|warmups|warmupPair|weekend-votes)|quick-session(:.*)?|outing:.*)$/
/** Removes what older versions stored for features that are gone. Saves, notes and cues stay. */
export function forgetRetired(storage: () => Pick<Storage, 'length' | 'key' | 'removeItem'>) {
  try {
    const store = storage()
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i))
    for (const key of keys) if (key && retired.test(key)) store.removeItem(key)
  } catch {
    /* Storage may be disabled, which even reading the property can report. */
  }
}
/** What this device stores for one channel. */
function shelf(of: Channel) {
  const key = 'rockfolio:' + of.handle
  const keys = { saved: key, notes: key + ':notes', cruxes: key + ':cruxes' }
  const known = { has: (id: string) => !!idsOf(of)?.has(id) }
  /** Before its climbs are known, what is stored would pass for a newer version's and be overwritten. */
  function ready() {
    if (!idsOf(of)) throw new Error('Climbs from ' + of.name + ' are not loaded')
  }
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
  function writeCues(marks: Marks) {
    const newer = readCruxes(stored(keys.cruxes), (id) => (known.has(id) ? 0 : Infinity))
    localStorage.setItem(keys.cruxes, JSON.stringify({ ...newer, ...marks.cruxes }))
  }
  return {
    keys: Object.values(keys),
    /** Pairing across channels changes only the cues and, for a new cue, its bookmark. */
    writeAngle(before: Marks, next: Marks) {
      if (before === next) return
      ready()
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
    read: (): Marks => ({
      saved: read(keys.saved),
      notes: pick(storedTexts(keys.notes), (id) => known.has(id)),
      cruxes: readCruxes(stored(keys.cruxes), (id) => lengths.get(id) ?? (known.has(id) ? Infinity : 0)),
    }),
    write(marks: Marks) {
      ready()
      writeIds(keys.saved, marks.saved)
      writeTexts(keys.notes, marks.notes)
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
  const [, recount] = useState(0)
  /** Holds the marks once this device refuses to store them. */
  const unstored = useRef<{ marks: Marks; base: Marks } | null>(null)
  useEffect(() => {
    const refresh = () => {
      if (!unstored.current) setMarks(own.read())
    }
    const changed = (e: StorageEvent) => {
      if (own.keys.includes(e.key ?? '')) refresh()
      // Saved counts the climbs kept from the other channels.
      else if (channels.some((other) => shelfOf(other).keys[0] === e.key)) recount((n) => n + 1)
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
    const last = unstored.current
    const stored = own.read()
    const next = change(last ? catchUp(last.marks, last.base, stored) : stored)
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
      unstored.current = { marks: next, base: own.read() }
    }
    setTemporary(!!unstored.current)
  }
  return { marks, keep, temporary }
}
