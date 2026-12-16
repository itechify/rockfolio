// What a channel has added since the visitor last looked, kept on this device.
import { useState } from 'react'
import { channel, climbs } from './catalog.ts'
import { today } from './marks.ts'

const key = 'rockfolio:' + channel.handle + ':seen'
/** The first has the newest upload. Parts of one video share a place. */
const latest = climbs.reduce((a, b) => (b.position < a.position ? b : a))
export type Seen = { id: string; day: string }
/** Climbs uploaded after the one the visitor had seen. A video that is gone says nothing. */
export function added(seen: Seen | null) {
  const last = climbs.find((c) => c.videoId === seen?.id)
  return last ? climbs.filter((c) => c.position < last.position) : []
}
function read(): Seen | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function write() {
  try {
    const seen: Seen = { id: latest.videoId, day: today() }
    localStorage.setItem(key, JSON.stringify(seen))
  } catch {
    /* Storage is full or off, so the next visit has no news either. */
  }
}
/** Stays until the visitor opens it, however many visits that takes. */
export function useNews() {
  const [news, setNews] = useState(() => {
    const seen = read()
    const fresh = added(seen)
    if (!fresh.length) write()
    return { count: fresh.length, since: seen?.day ?? '' }
  })
  return {
    ...news,
    seen() {
      write()
      setNews({ count: 0, since: '' })
    },
  }
}
