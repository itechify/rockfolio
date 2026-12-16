// A week of weather for every area in one request. Open-Meteo corrects for elevation, which
// matters where a sector sits thousands of feet above the nearest town.
import { useEffect, useState } from 'react'
import { areas, channel, climbs } from './catalog.ts'
import { celsius, metric } from './here.ts'

export type Day = { date: string; code: number; high: number; low: number; rain: number; wind: number }
/** Days start from today in the area's own time zone. */
export type Forecasts = Record<string, Day[]>
type Reply = { daily: Record<string, (number | string | null)[]> }

export function readForecast(names: string[], replies: Reply[]): Forecasts {
  const result: Forecasts = {}
  names.forEach((name, i) => {
    const daily = replies[i]?.daily
    if (!daily) return
    const at = (key: string, day: number) => Math.round(Number(daily[key]?.[day] ?? 0))
    result[name] = daily.time
      .map((date, day) => ({
        date: String(date),
        code: at('weather_code', day),
        high: at('temperature_2m_max', day),
        low: at('temperature_2m_min', day),
        rain: at('precipitation_probability_max', day),
        wind: at('wind_speed_10m_max', day),
        known: daily.temperature_2m_max?.[day] != null,
      }))
      .filter((day) => day.known)
      .map(({ known: _, ...day }) => day)
  })
  return result
}
const weekday = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay()
const short = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayName = (days: Day[], day: Day) => (days[0] === day ? 'Today' : short[weekday(day.date)])
/** The next two days off, counting today. */
export const weekend = (days: Day[]) => days.filter((d) => [0, 6].includes(weekday(d.date))).slice(0, 2)
/** The wetter of the two weekend days. Areas without a forecast sort last. */
export const weekendRain = (days?: Day[]) =>
  days?.length ? Math.max(0, ...weekend(days).map((d) => d.rain)) : 101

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
type Reading = { time: number; data: Forecasts }
const key = 'rockfolio:forecast:' + channel.key + (celsius ? ':c' : ':f') + (metric ? ':km' : ':mi')
let request: Promise<Reading> | undefined
let asked = 0
/** The last forecast on this device, from today on. Four days later it says too little. */
function last(): Reading | null {
  try {
    const { time, data } = JSON.parse(localStorage.getItem(key) ?? '{}') as Reading
    if (!(Date.now() - time < 96 * hour)) return null
    return { time, data: fromToday(data, new Date()) }
  } catch {
    return null
  }
}
/** Days that have passed would otherwise be called today. */
export function fromToday(data: Forecasts, now: Date): Forecasts {
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
  return Object.fromEntries(
    Object.entries(data).map(([area, days]) => [area, days.filter((day) => day.date >= today)]),
  )
}
function load(): Promise<Reading> {
  const stored = last()
  if (stored && Date.now() - stored.time < hour) return Promise.resolve(stored)
  const along = (axis: 0 | 1) => names.map((name) => areas[name].center![axis].toFixed(3)).join(',')
  const query = new URLSearchParams({
    latitude: along(1),
    longitude: along(0),
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    temperature_unit: celsius ? 'celsius' : 'fahrenheit',
    wind_speed_unit: metric ? 'kmh' : 'mph',
    timezone: 'auto',
    forecast_days: '8',
  })
  return fetch('https://api.open-meteo.com/v1/forecast?' + query, { signal: AbortSignal.timeout(10000) })
    .then((response) => {
      if (!response.ok) throw new Error('Forecast unavailable')
      return response.json()
    })
    .then((json) => {
      const reading = {
        time: Date.now(),
        data: readForecast(names, Array.isArray(json) ? json : [json]),
      }
      try {
        localStorage.setItem(key, JSON.stringify(reading))
      } catch {
        /* Keep it for this page only. */
      }
      return reading
    })
}
/** Nothing is requested until `needed`. Without a signal it falls back on the last forecast. */
export function useForecast(needed: boolean) {
  const [reading, setReading] = useState<Reading | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!needed) return
    let current = true
    const refresh = () => {
      if (document.hidden) return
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
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [needed])
  return {
    forecasts: reading?.data ?? null,
    pending: needed && !reading && !failed,
    /** When this forecast was made, if that was a while ago. */
    since: failed && reading && Date.now() - reading.time > 6 * hour ? reading.time : 0,
  }
}
