// A visitor's saved and sent climbs, kept on this device for each channel.
import { useEffect, useState } from 'react'
import { channel, climbs } from './catalog.ts'

export type Marks = { saved: string[]; sent: string[] }
export const noMarks: Marks = { saved: [], sent: [] }

/** Removing a climb leaves its sent record alone, so saving it again brings both back. */
export const toggleSaved = ({ saved, sent }: Marks, id: string): Marks => ({
  saved: saved.includes(id) ? saved.filter((other) => other !== id) : [...saved, id],
  sent,
})
export const isSent = ({ saved, sent }: Marks, id: string) => sent.includes(id) && saved.includes(id)
/** A sent climb belongs to the saved list as well. */
export function toggleSent(marks: Marks, id: string): Marks {
  const others = marks.sent.filter((other) => other !== id)
  if (isSent(marks, id)) return { saved: marks.saved, sent: others }
  return {
    saved: marks.saved.includes(id) ? marks.saved : [...marks.saved, id],
    sent: [...others, id],
  }
}

const keys = { saved: 'rockfolio:' + channel.handle, sent: 'rockfolio:' + channel.handle + ':sent' }
const known = new Set(climbs.map((c) => c.id))
function read(key: string): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(stored)) return stored.filter((id) => known.has(id))
  } catch {
    /* Local storage may be disabled. */
  }
  return []
}
const readAll = (): Marks => ({ saved: read(keys.saved), sent: read(keys.sent) })

export function useMarks() {
  const [marks, setMarks] = useState(readAll)
  const [temporary, setTemporary] = useState(false)
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === keys.saved || e.key === keys.sent) setMarks(readAll())
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  /** A newer version open in another tab may have saved climbs this one does not know. */
  function write(key: string, ids: string[]) {
    let stored: unknown = []
    try {
      stored = JSON.parse(localStorage.getItem(key) ?? '[]')
    } catch {
      /* Replace it. */
    }
    const others = Array.isArray(stored)
      ? stored.filter((id) => typeof id === 'string' && !known.has(id))
      : []
    localStorage.setItem(key, JSON.stringify([...ids, ...others]))
  }
  function keep(next: Marks) {
    setMarks(next)
    try {
      write(keys.saved, next.saved)
      write(keys.sent, next.sent)
      // Ask the browser not to clear saves when it runs short of space.
      if (next.saved.length) navigator.storage?.persist?.().catch(() => {})
    } catch {
      setTemporary(true)
    }
  }
  return { marks, keep, temporary }
}
