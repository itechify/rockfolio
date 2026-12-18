import { useSyncExternalStore } from 'react'
import { areas } from './catalog.ts'
import { english } from './here.ts'
import { zones } from './sun.ts'

export const dateLabel = (date: string) =>
  new Date(date + 'T12:00Z').toLocaleDateString(english, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  })

function areaDate(area: string, now: number) {
  return new Date(now).toLocaleDateString('sv', { timeZone: zones[areas[area]?.region] })
}
export function nextDate(first: string, days: number) {
  return new Date(Date.parse(first) + days * 86400000).toISOString().slice(0, 10)
}

/** A day out is to an area. Filters, saves, the channel and a group's grades don't change the day. */
const outingKey = (area: string) => 'rockfolio:outing:' + area
/** A chosen day that has passed, or is beyond the forecast, no longer counts. */
export const inReach = (date: string | null | undefined, first: string): date is string =>
  !!date &&
  /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  nextDate(date, 0) === date &&
  date >= first &&
  date <= nextDate(first, 7)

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
export function useOutingDate(area: string, planned?: string) {
  const key = outingKey(area)
  const first = useSyncExternalStore(subscribe, () => areaDate(area, Date.now()))
  const selected = useSyncExternalStore(subscribe, () => read(key))
  const date = [selected, planned].find((day) => inReach(day, first)) ?? first
  return { date, first, select: (value: string) => saveDate(key, value) }
}
function saveDate(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.set(key, value)
  }
  window.dispatchEvent(new Event('outingdate'))
}
