import { useSyncExternalStore } from 'react'
import { areas, channel, problemOf, type Climb } from './catalog.ts'
import type { Group } from './session.ts'
import { zones } from './sun.ts'

export const dateLabel = (date: string) =>
  new Date(date + 'T12:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  })

export function areaDate(area: string, now: number) {
  return new Date(now).toLocaleDateString('sv', { timeZone: zones[areas[area]?.region] })
}
export function nextDate(first: string, days = 1) {
  return new Date(Date.parse(first) + days * 86400000).toISOString().slice(0, 10)
}

// Walking order, current stop and a partner's grade choice don't change the outing.
export function outingKey(area: string, items: Climb[], group?: Group) {
  const id = group ? [group.type, group.bands] : [...new Set(items.map((c) => problemOf(c.id)))].sort()
  return 'rockfolio:outing:' + channel.key + ':' + area + ':' + JSON.stringify(id)
}

const fallback = new Map<string, string>()
function read(key: string) {
  try {
    return fallback.get(key) ?? localStorage.getItem(key)
  } catch {
    return fallback.get(key)
  }
}
function subscribe(update: () => void) {
  const timer = setInterval(update, 60000)
  const events = ['storage', 'outingdate', 'focus']
  for (const name of events) window.addEventListener(name, update)
  return () => {
    clearInterval(timer)
    for (const name of events) window.removeEventListener(name, update)
  }
}
export function useOutingDate(area: string, items: Climb[], group?: Group, planned?: string) {
  const key = outingKey(area, items, group)
  const first = useSyncExternalStore(subscribe, () => areaDate(area, Date.now()))
  const selected = useSyncExternalStore(subscribe, () => read(key)) ?? planned
  const date =
    selected &&
    selected >= first &&
    selected <= nextDate(first, 7) &&
    /^\d{4}-\d\d-\d\d$/.test(selected) &&
    Number.isFinite(Date.parse(selected)) &&
    nextDate(selected, 0) === selected
      ? selected
      : first
  return { date, first, selected, select: (value: string) => saveDate(key, value) }
}
export function saveDate(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.set(key, value)
  }
  window.dispatchEvent(new Event('outingdate'))
}
