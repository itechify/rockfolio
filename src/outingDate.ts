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

/** One day out at a time. Looking at another area, channel or group doesn't change the day. */
const key = 'rockfolio:outing'
/** Until a day is chosen: the coming Saturday, which the other advice is about, or today on a weekend. */
export function likelyDay(first: string) {
  const weekday = new Date(first + 'T12:00Z').getUTCDay()
  return weekday % 6 ? nextDate(first, 6 - weekday) : first
}
/** A chosen day that has passed, or is beyond the forecast, no longer counts. */
export const inReach = (date: string | null | undefined, first: string): date is string =>
  !!date &&
  /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  nextDate(date, 0) === date &&
  date >= first &&
  date <= nextDate(first, 7)

let unstored: string | undefined
function read() {
  try {
    return unstored ?? localStorage.getItem(key)
  } catch {
    return unstored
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
  const first = useSyncExternalStore(subscribe, () => areaDate(area, Date.now()))
  const selected = useSyncExternalStore(subscribe, read)
  const date = [selected, planned].find((day) => inReach(day, first)) ?? likelyDay(first)
  return { date, first, select: saveDate }
}
function saveDate(value: string) {
  try {
    localStorage.setItem(key, value)
    unstored = undefined
  } catch {
    unstored = value
  }
  window.dispatchEvent(new Event('outingdate'))
}
