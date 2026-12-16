// A visitor's saved and sent climbs and their notes, kept on this device for each channel.
import { useEffect, useRef, useState } from 'react'
import { channel, climbs } from './catalog.ts'

export type Notes = Record<string, string>
export type Marks = { saved: string[]; sent: string[]; notes: Notes }
export const noMarks: Marks = { saved: [], sent: [], notes: {} }

/** Removing a climb leaves its sent record and note alone, so saving it again brings them back. */
export const toggleSaved = (marks: Marks, id: string): Marks => ({
  ...marks,
  saved: marks.saved.includes(id) ? marks.saved.filter((other) => other !== id) : [...marks.saved, id],
})
export const isSent = ({ saved, sent }: Marks, id: string) => sent.includes(id) && saved.includes(id)
/** A sent climb belongs to the saved list as well. */
export function toggleSent(marks: Marks, id: string): Marks {
  const others = marks.sent.filter((other) => other !== id)
  if (isSent(marks, id)) return { ...marks, sent: others }
  return {
    ...marks,
    saved: marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
    sent: [...others, id],
  }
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
/** Notes from another device. Where both have one, keep both rather than choose. */
export function joinNotes(own: Notes, brought: Notes): Notes {
  const notes = { ...own }
  for (const [id, text] of Object.entries(brought)) {
    const mine = own[id] ?? ''
    if (!mine.includes(text)) notes[id] = text.includes(mine) ? text : mine + '\n' + text
  }
  return notes
}

const key = 'rockfolio:' + channel.handle
const keys = { saved: key, sent: key + ':sent', notes: key + ':notes' }
const known = new Set(climbs.map((c) => c.id))
function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    /* Local storage may be disabled. */
  }
}
/** Every note in storage, including those on climbs that only a newer version knows. */
function storedNotes(): Notes {
  const notes = Object(stored(keys.notes)) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(notes).filter((note): note is [string, string] => typeof note[1] === 'string'),
  )
}
const pick = (notes: Notes, wanted: (id: string) => boolean): Notes =>
  Object.fromEntries(Object.entries(notes).filter(([id]) => wanted(id)))
function read(key: string): string[] {
  const ids = stored(key)
  return Array.isArray(ids) ? ids.filter((id) => known.has(id)) : []
}
const readAll = (): Marks => ({
  saved: read(keys.saved),
  sent: read(keys.sent),
  notes: pick(storedNotes(), (id) => known.has(id)),
})

let asked = false
export function useMarks() {
  const [marks, setMarks] = useState(readAll)
  const [temporary, setTemporary] = useState(false)
  /** Holds the marks once this device refuses to store them. */
  const unstored = useRef<Marks | null>(null)
  useEffect(() => {
    const refresh = () => {
      if (!unstored.current) setMarks(readAll())
    }
    const changed = (e: StorageEvent) => {
      if (Object.values(keys).includes(e.key ?? '')) refresh()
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
  /** A newer version open in another tab may have saved climbs this one does not know. */
  function write(key: string, ids: string[]) {
    const before = stored(key)
    const others = Array.isArray(before)
      ? before.filter((id) => typeof id === 'string' && !known.has(id))
      : []
    localStorage.setItem(key, JSON.stringify([...ids, ...others]))
  }
  /** Changes what is stored now, so that nothing another tab wrote is lost. */
  function keep(change: (marks: Marks) => Marks) {
    const next = change(unstored.current ?? readAll())
    setMarks(next)
    try {
      write(keys.saved, next.saved)
      write(keys.sent, next.sent)
      const others = pick(storedNotes(), (id) => !known.has(id))
      localStorage.setItem(keys.notes, JSON.stringify({ ...next.notes, ...others }))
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
