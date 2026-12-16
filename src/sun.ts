// Sunrise and sunset, worked out on the device so that they are there without a signal.
import type { Point } from './catalog.ts'

const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180)
const cos = (degrees: number) => Math.cos((degrees * Math.PI) / 180)
const day = 864e5
/** Noon UTC on January 1, 2000, which astronomers count from. */
const epoch = Date.UTC(2000, 0, 1, 12)

/**
 * When the sun crosses a flat horizon, within a few minutes. `date` is the day at the place itself.
 * Follows https://en.wikipedia.org/wiki/Sunrise_equation. Empty where it stays up or down all day.
 */
export function daylight([east, north]: Point, date: string) {
  const days = Math.round((Date.parse(date + 'T12:00Z') - epoch) / day) - east / 360
  const anomaly = (357.5291 + 0.98560028 * days) % 360
  const center = 1.9148 * sin(anomaly) + 0.02 * sin(2 * anomaly) + 0.0003 * sin(3 * anomaly)
  const longitude = anomaly + center + 180 + 102.9372
  const noon = days + 0.0053 * sin(anomaly) - 0.0069 * sin(2 * longitude)
  const height = sin(longitude) * sin(23.4397)
  // The air bends its light, and the top edge of the sun counts.
  const turn = (sin(-0.833) - sin(north) * height) / (cos(north) * Math.sqrt(1 - height ** 2))
  if (Math.abs(turn) > 1) return null
  const half = (Math.acos(turn) * 180) / Math.PI / 360
  return { rise: epoch + (noon - half) * day, set: epoch + (noon + half) * day }
}
/** The clock at a place that is `offset` seconds ahead of UTC. */
export const clock = (time: number, offset: number) =>
  new Date(time + offset * 1000).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })
