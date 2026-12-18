// A week of weather for every area in one request. Open-Meteo corrects for elevation, which
// matters where a sector sits thousands of feet above the nearest town.
import { useEffect, useMemo, useState } from 'react'
import { areas, channel, climbs } from './catalog.ts'
import { celsius, english, metric } from './here.ts'
import { today } from './marks.ts'

export type Day = {
  date: string
  code: number
  high: number
  low: number
  /** Chance of rain or snow in percent. */
  rain: number | null
  /** How much of it, as water. In millimeters beside °C, in inches beside °F. */
  fell: number | null
  wind: number
}
/** Days start from today in the area's own time zone. */
type Forecasts = Record<string, Day[]>
/** As received. A few days that have passed come first. */
type Places = Record<string, { offset: number; days: Day[] }>
type Reply = { utc_offset_seconds: number; daily: Record<string, (number | string | null)[]> }
const past = 3

export function readForecast(names: string[], replies: Reply[]): Places {
  const result: Places = {}
  names.forEach((name, i) => {
    if (!replies[i]?.daily) return
    const { daily, utc_offset_seconds: offset } = replies[i]
    const amount = (key: string, day: number) => Number(daily[key]?.[day] ?? 0)
    const at = (key: string, day: number) => Math.round(amount(key, day))
    const days = daily.time
      .map((date, day) => ({
        date: String(date),
        code: at('weather_code', day),
        high: at('temperature_2m_max', day),
        low: at('temperature_2m_min', day),
        rain:
          daily.precipitation_probability_max?.[day] == null
            ? null
            : at('precipitation_probability_max', day),
        fell: daily.precipitation_sum?.[day] == null ? null : amount('precipitation_sum', day),
        wind: at('wind_speed_10m_max', day),
        known: daily.temperature_2m_max?.[day] != null,
      }))
      .filter((day) => day.known)
      .map(({ known: _, ...day }) => day)
    result[name] = { offset, days }
  })
  return result
}
/** Split each area's days at its own midnight, and add up what fell in the three before today. */
export function fromToday(places: Places, now: number, updated = now) {
  const timing: Record<string, RainTiming> = {}
  const forecasts: Forecasts = {}
  const fell: Record<string, number> = {}
  const partial = new Set<string>()
  for (const [name, { offset, days }] of Object.entries(places)) {
    const local = now + offset * 1000
    const today = new Date(local).toISOString().slice(0, 10)
    const start = new Date(local - past * 86400000).toISOString().slice(0, 10)
    // A prediction kept overnight is still a prediction, never a rain observation.
    const issued = new Date(updated + offset * 1000).toISOString().slice(0, 10)
    const before = days.filter(
      (day) => day.date >= start && day.date < issued && day.date < today && Number.isFinite(day.fell),
    )
    forecasts[name] = days.filter((day) => day.date >= today)
    const arrival = weekend(forecasts[name])[0]
    timing[name] = {
      last: before.filter((day) => day.fell! > 0).at(-1)?.date,
      check: checkAgain(arrival, local, now - updated),
    }
    const total = before.reduce((sum, day) => sum + day.fell!, 0)
    if (before.length < past) {
      // A gap can't establish dry conditions, but it mustn't hide known rain on sandstone.
      if (!soaked(total)) continue
      partial.add(name)
    }
    fell[name] = total
  }
  return { forecasts, fell, partial, timing }
}
/** A millimeter is enough to wet the rock. */
export const soaked = (fell = 0) => fell >= (celsius ? 1 : 0.04)
export const amount = (fell: number) =>
  celsius ? Math.round(fell) + ' mm' : Math.max(0.1, fell).toFixed(1) + ' in'
const weekday = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay()
const short = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayName = (days: Day[], day: Day) => (days[0] === day ? 'Today' : short[weekday(day.date)])
const nextDay = (date: string) =>
  new Date(Date.parse(date + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
/**
 * The coming Saturday and the Sunday after it, counting today. On a Sunday that is next weekend,
 * so two days a week apart never stand in for one weekend. Sunday is left out if it isn't known.
 */
export function weekend<T extends Pick<Day, 'date'>>(days: T[]): T[] {
  const at = days.findIndex((d) => weekday(d.date) === 6)
  if (at < 0) return []
  const sunday = days[at + 1]
  return sunday?.date === nextDay(days[at].date) ? [days[at], sunday] : [days[at]]
}
const monthDayFormat = new Intl.DateTimeFormat(english, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
/** Which weekend the forecast describes, with its dates, such as "next weekend, Dec 26–27". */
export function weekendTitle(days?: Day[], now = new Date()) {
  const known = days && weekendDates(days)
  const saturday = nextSaturday(now)
  const dates = known || weekendDates([{ date: saturday }, { date: nextDay(saturday) }])
  const sunday = known ? weekday(days[0].date) === 0 : now.getDay() === 0
  return (sunday ? 'next weekend, ' : 'this weekend, ') + dates
}
/** If the forecast is unavailable, use the coming Saturday on the visitor's calendar. */
export function nextSaturday(now = new Date()) {
  const day = new Date(now)
  day.setDate(day.getDate() + 6 - day.getDay())
  return today(day)
}
export function weekendDates(days: Pick<Day, 'date'>[]) {
  const [saturday, sunday] = weekend(days)
  if (!saturday) return ''
  const [first, last = first] = [saturday, sunday]
    .filter(Boolean)
    .map(({ date }) => new Date(date + 'T12:00:00Z'))
  return monthDayFormat.formatRange(first, last).replace(/\s*–\s*/, '–')
}
/** Compare both days. A missing probability isn't a promise of dry rock. */
export function weekendChance(days?: Day[]) {
  const [first, second] = days ? weekend(days) : []
  if (first?.rain == null || second?.rain == null) return undefined
  return Math.max(first.rain, second.rain)
}
export type RainTiming = { last?: string; check: string }
export type Weather = {
  forecasts: Forecasts | null
  fell: Record<string, number>
  timing?: Record<string, RainTiming>
}

const fullDay = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const dayOf = (date: string) => fullDay[weekday(date)]
const dateOf = (date: string) => Date.parse(date + 'T00:00:00Z')
const dayMs = 86400000
/** Suggest a check at the crag's local time, allowing for the one-hour forecast cache. */
function checkAgain(arrival: Day | undefined, local: number, age: number) {
  if (age > 6 * hour) return 'Check again when online'
  if (!arrival) return 'Check again before leaving'
  const morning = dateOf(arrival.date) + 6 * hour
  const refresh = local + Math.max(0, hour - age)
  if (refresh <= morning - 12 * hour) return 'Check again Friday evening'
  if (refresh <= morning) return 'Check again Saturday morning'
  return 'Check again before climbing'
}

export const precipitation = (day: Day) => (day.rain ?? 0) >= 20 || day.code >= 51 || (day.fell ?? 0) > 0

/**
 * Daily data can't resolve the hour rain stops. Include all three calendar days before arrival.
 * @param last When it last rained. Without it, the rain of the last three days counts for any arrival.
 */
export function rainWindow(days: Day[] = [], fell?: number, arrival = weekend(days)[0], last?: string) {
  const dried = arrival && last && dateOf(arrival.date) - dateOf(last) > past * dayMs
  const recent = soaked(fell) && !dried
  const start = arrival && dateOf(arrival.date) - past * dayMs
  const before = arrival ? days.filter((d) => d.date < arrival.date && dateOf(d.date) >= start) : []
  const forecast = before.filter(precipitation).at(-1)
  const incomplete =
    !!arrival &&
    (before.length <
      (dateOf(arrival.date) - Math.max(start, dateOf(days[0]?.date ?? arrival.date))) / dayMs ||
      before.some((d) => d.rain == null || d.fell == null))
  return { recent, forecast, incomplete, wet: recent || !!forecast, before }
}

export function rainAdvice(days: Day[], fell: number, timing: RainTiming, sandstone: boolean) {
  const { forecast, incomplete, before } = rainWindow(days, fell)
  const observed = timing.last
    ? 'Last rain or snow ' + fullDay[weekday(timing.last)]
    : fell == null
      ? 'Recent rain unknown'
      : 'No rain recorded in 3 days'
  const span = before.length > 1 ? short[weekday(before[0].date)] + '–Fri' : 'Friday'
  const outlook = forecast
    ? (sky(forecast.code) === 'Snow' ? 'Snow' : 'Rain') +
      (forecast.code >= 51 || (forecast.fell ?? 0) > 0 ? ' forecast ' : ' possible ') +
      fullDay[weekday(forecast.date)] +
      (sandstone ? ' · sandstone may still be wet Saturday' : '')
    : incomplete
      ? 'Forecast incomplete'
      : before.length
        ? 'Low rain chance ' + span
        : ''
  return [observed, outlook, timing.check].filter(Boolean).join(' · ')
}

/** Areas without a complete weekend forecast sort last. */
export const weekendRain = (days?: Day[]) => weekendChance(days) ?? 101

export type Sky = 'Clear' | 'Partly cloudy' | 'Cloudy' | 'Fog' | 'Rain' | 'Snow' | 'Thunderstorms'
/** WMO weather codes. */
export function sky(code: number): Sky {
  if (code <= 1) return 'Clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Cloudy'
  if (code <= 48) return 'Fog'
  if (code >= 95) return 'Thunderstorms'
  return (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'Snow' : 'Rain'
}

const names = [...new Set(climbs.map((c) => c.area))].filter((name) => areas[name]?.center)
const hour = 3600000
type Units = { celsius: boolean; metric: boolean }
type Reading = { time: number; places: Places; units: Units }
const key = 'rockfolio:forecast:v3:' + channel.key
const units: Units = { celsius, metric }
const same = (a: Units, b: Units) => a.celsius === b.celsius && a.metric === b.metric

/** A forecast in other units than it came in. Without a signal it can't be asked for again. */
export function inUnits(places: Places, from: Units, to: Units): Places {
  if (same(from, to)) return places
  const degrees = (t: number) =>
    from.celsius === to.celsius ? t : Math.round(to.celsius ? ((t - 32) * 5) / 9 : (t * 9) / 5 + 32)
  const water = from.celsius === to.celsius ? 1 : to.celsius ? 25.4 : 1 / 25.4
  const speed = from.metric === to.metric ? 1 : to.metric ? 1.609344 : 1 / 1.609344
  return Object.fromEntries(
    Object.entries(places).map(([name, { offset, days }]) => [
      name,
      {
        offset,
        days: days.map((day) => ({
          ...day,
          high: degrees(day.high),
          low: degrees(day.low),
          fell: day.fell == null ? null : day.fell * water,
          wind: Math.round(day.wind * speed),
        })),
      },
    ]),
  )
}
let request: Promise<Reading> | undefined
let asked = 0
const listeners = new Set<(reading: Reading) => void>()
/** The last forecast on this device. Four days later it says too little. */
function last(): Reading | null {
  try {
    const reading = JSON.parse(localStorage.getItem(key) ?? '{}') as Reading
    if (!reading.places || Date.now() - reading.time >= 96 * hour) return null
    return { ...reading, places: inUnits(reading.places, reading.units, units) }
  } catch {
    return null
  }
}
function load(force = false, signal?: AbortSignal): Promise<Reading> {
  const stored = last()
  if (!force && stored && same(stored.units, units) && Date.now() - stored.time < hour)
    return Promise.resolve(stored)
  const along = (axis: 0 | 1) => names.map((name) => areas[name].center![axis].toFixed(3)).join(',')
  const query = new URLSearchParams({
    latitude: along(1),
    longitude: along(0),
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
    temperature_unit: celsius ? 'celsius' : 'fahrenheit',
    wind_speed_unit: metric ? 'kmh' : 'mph',
    precipitation_unit: celsius ? 'mm' : 'inch',
    timezone: 'auto',
    past_days: String(past),
    forecast_days: '8',
  })
  // AbortSignal.any would do this, but needs iOS 17.4.
  const control = new AbortController()
  const stop = () => control.abort(signal?.reason)
  const timer = setTimeout(() => control.abort(new DOMException('Too slow', 'TimeoutError')), 10000)
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop)
  return fetch('https://api.open-meteo.com/v1/forecast?' + query, {
    signal: control.signal,
  })
    .then((response) => {
      if (!response.ok) throw new Error('Forecast unavailable')
      return response.json()
    })
    .then((json) => {
      const reading = {
        time: Date.now(),
        places: readForecast(names, Array.isArray(json) ? json : [json]),
        units,
      }
      try {
        localStorage.setItem(key, JSON.stringify(reading))
      } catch {
        /* Keep it for this page only. */
      }
      // An explicit refresh or trip download also updates the guide behind it.
      if (force) {
        asked = reading.time
        request = Promise.resolve(reading)
        for (const update of listeners) update(reading)
      }
      return reading
    })
    .finally(() => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    })
}
/** Nothing is requested until `needed`. Without a signal it falls back on the last forecast. */
export function useForecast(needed: boolean) {
  const [reading, setReading] = useState<Reading | null>(null)
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!needed) return
    let current = true
    const refresh = () => {
      if (document.hidden) return
      // Midnight can have passed, with the forecast still good.
      setNow(Date.now())
      if (!navigator.onLine) {
        setReading((current) => last() ?? current)
        setFailed(true)
        return
      }
      // The app can stay open for days.
      if (Date.now() - asked >= hour) request = undefined
      setFailed(false)
      if (!request) asked = Date.now()
      request ??= load()
      request
        .then((value) => {
          if (current) setReading(value)
        })
        .catch(() => {
          request = undefined
          if (!current) return
          setFailed(true)
          setReading(last())
        })
    }
    const receive = (value: Reading) => {
      setNow(Date.now())
      setReading(value)
      setFailed(false)
    }
    listeners.add(receive)
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      current = false
      listeners.delete(receive)
      // The next place to need it loads again, which is not a failure yet.
      setFailed(false)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [needed])
  const split = useMemo(() => reading && fromToday(reading.places, now, reading.time), [reading, now])
  return {
    reading,
    forecasts: split?.forecasts ?? null,
    /** Rain and melted snow at each area over the last three days. */
    fell: split?.fell ?? {},
    partial: split?.partial,
    timing: split?.timing,
    pending: needed && !reading && !failed,
    /** When this forecast was made, if that was a while ago. */
    since: failed && reading && Date.now() - reading.time > 6 * hour ? reading.time : 0,
  }
}

// A reading held only in memory won't survive a reload at the crag.
export function storedWeekends() {
  const reading = last()
  const weather = new Set<string>()
  let dates = ''
  if (reading) {
    const { forecasts } = fromToday(reading.places, Date.now(), reading.time)
    for (const [area, days] of Object.entries(forecasts)) {
      if (!weekend(days).length) continue
      weather.add(area)
      dates ||= weekendDates(days)
    }
  }
  return { weather, dates }
}

export const refreshForecast = () => load(true)

export const keepWeekend = (signal: AbortSignal) => load(true, signal)
