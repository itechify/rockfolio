import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Sun,
  Sunset,
} from 'lucide-react'
import type { Point } from './catalog'
import { metric } from './here'
import { clock, daylight } from './sun'
import { amount, dayName, sky, soaked, weekend, type Day, type Sky } from './forecast'

const icons: Record<Sky, typeof Sun> = {
  Clear: Sun,
  'Partly cloudy': CloudSun,
  Cloudy: Cloud,
  Fog: CloudFog,
  Rain: CloudRain,
  Snow: CloudSnow,
  Thunderstorms: CloudLightning,
}
const windy = metric ? 40 : 25
const describe = (days: Day[], day: Day) =>
  [
    dayName(days, day),
    sky(day.code),
    'high ' + day.high + '°',
    'low ' + day.low + '°',
    day.rain + '% chance of precipitation',
    'wind ' + day.wind + (metric ? ' km/h' : ' mph'),
  ].join(', ')
function SkyIcon({ code, size }: { code: number; size: number }) {
  const Icon = icons[sky(code)]
  return <Icon size={size} role="img" aria-label={sky(code)} />
}
/** Two days on one line, for comparing areas. */
export function Weekend({ days }: { days: Day[] }) {
  return (
    <span className="weekend">
      {weekend(days).map((day) => (
        <span key={day.date} title={describe(days, day)}>
          <SkyIcon code={day.code} size={16} />
          {dayName(days, day)} {day.high}°
          {day.rain >= 20 ? <b>{day.rain}%</b> : day.wind >= windy ? <b>Windy</b> : null}
        </span>
      ))}
    </span>
  )
}
export function Week({
  days,
  at,
  offset,
  fell,
  sandstone,
  since,
}: {
  days: Day[]
  at: Point
  /** Of its clocks from UTC, in seconds. */
  offset: number
  /** Over the last three days. */
  fell: number
  sandstone: boolean
  since: number
}) {
  const light = daylight(at, days[0].date)
  return (
    <section className="week" aria-label="Forecast">
      <ol>
        {days.slice(0, 7).map((day) => (
          <li key={day.date} title={describe(days, day)}>
            <span>{dayName(days, day)}</span>
            <SkyIcon code={day.code} size={19} />
            <strong>{day.high}°</strong>
            <small>{day.low}°</small>
            <em className={day.rain >= 20 ? 'wet' : ''}>
              {day.rain}%<span className="sr"> chance of rain or snow</span>
            </em>
          </li>
        ))}
      </ol>
      {light && (
        <p className="light" title="Cliffs and trees can hide the sun earlier">
          <Sunset size={16} />
          <span>
            Sunrise {clock(light.rise, offset)}, <b>sunset {clock(light.set, offset)}</b>
          </span>
        </p>
      )}
      {soaked(fell) && (
        <p className="fell">
          <Droplets size={16} />
          <span>
            {amount(fell)} of rain or snow in the last 3 days.
            {sandstone && (
              <>
                {' '}
                <b>Wet sandstone breaks.</b> Wait at least 72 hours, longer in cold or shade.{' '}
                <a
                  href="https://accessfund.org/latest-news/open-gate-blog/how-to-assess-sandstone-after-rain-or-snow"
                  target="_blank"
                  rel="noreferrer"
                >
                  How to check it
                </a>
              </>
            )}
          </span>
        </p>
      )}
      <Credit since={since} />
    </section>
  )
}
/** `since` is the time of a forecast from before the signal was lost. */
export const Credit = ({ since }: { since: number }) => (
  <p className="credit-weather">
    {since > 0 && (
      <strong>
        Last updated{' '}
        {new Date(since).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}
        .{' '}
      </strong>
    )}
    Area forecast with chance of rain or snow from{' '}
    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
      Open-Meteo
    </a>
  </p>
)
