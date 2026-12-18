// Sunrise and sunset, worked out on the device so that they are there without a signal.
import { areas, type Point } from './catalog.ts'
import { clock as hours, english } from './here.ts'

const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180)
const cos = (degrees: number) => Math.cos((degrees * Math.PI) / 180)
const day = 864e5
/** Noon UTC on January 1, 2000, which astronomers count from. */
const epoch = Date.UTC(2000, 0, 1, 12)

/**
 * When the sun crosses a flat horizon, within a few minutes. `date` is the day at the place itself.
 * Follows https://en.wikipedia.org/wiki/Sunrise_equation. Empty where it stays up or down all day.
 */
export function daylight([east, north]: Point, date: string, altitude = -0.833) {
  const days = Math.round((Date.parse(date + 'T12:00Z') - epoch) / day) - east / 360
  const anomaly = (357.5291 + 0.98560028 * days) % 360
  const center = 1.9148 * sin(anomaly) + 0.02 * sin(2 * anomaly) + 0.0003 * sin(3 * anomaly)
  const longitude = anomaly + center + 180 + 102.9372
  const noon = days + 0.0053 * sin(anomaly) - 0.0069 * sin(2 * longitude)
  const height = sin(longitude) * sin(23.4397)
  // The air bends its light, and the top edge of the sun counts.
  const turn = (sin(altitude) - sin(north) * height) / (cos(north) * Math.sqrt(1 - height ** 2))
  if (Math.abs(turn) > 1) return null
  const half = (Math.acos(turn) * 180) / Math.PI / 360
  return { rise: epoch + (noon - half) * day, set: epoch + (noon + half) * day }
}
/** The clocks of each region in the catalog. */
export const zones: Record<string, string> = {
  CA: 'America/Los_Angeles',
  NV: 'America/Los_Angeles',
  OR: 'America/Los_Angeles',
  WA: 'America/Los_Angeles',
  BC: 'America/Vancouver',
  UT: 'America/Denver',
  WY: 'America/Denver',
  CO: 'America/Denver',
  AZ: 'America/Phoenix',
  HI: 'Pacific/Honolulu',
  NY: 'America/New_York',
  RI: 'America/New_York',
  'British Virgin Islands': 'America/Tortola',
  TN: 'America/New_York',
  GA: 'America/New_York',
  SC: 'America/New_York',
  AL: 'America/Chicago',
  France: 'Europe/Paris',
  Switzerland: 'Europe/Zurich',
  Italy: 'Europe/Rome',
  Spain: 'Europe/Madrid',
  Portugal: 'Europe/Lisbon',
  'South Africa': 'Africa/Johannesburg',
}
/** Today at an area, by its own clocks. */
export function sunTimes(name: string, now = Date.now()) {
  const { center, region } = areas[name] ?? {}
  const timeZone = zones[region]
  if (!center || !timeZone) return null
  // Swedes write their dates in this order.
  const light = daylight(center, new Date(now).toLocaleDateString('sv', { timeZone }))
  const clock = (time: number) => new Date(time).toLocaleTimeString(english, { ...hours, timeZone })
  return light && { rise: clock(light.rise), set: clock(light.set) }
}
