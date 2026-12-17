import type { ReactElement } from 'react'
import { Droplets, MountainSnow } from 'lucide-react'
import { __iconData as Cloud } from 'lucide-react/icons/cloud'
import { __iconData as CloudFog } from 'lucide-react/icons/cloud-fog'
import { __iconData as CloudLightning } from 'lucide-react/icons/cloud-lightning'
import { __iconData as CloudRain } from 'lucide-react/icons/cloud-rain'
import { __iconData as CloudSnow } from 'lucide-react/icons/cloud-snow'
import { __iconData as CloudSun } from 'lucide-react/icons/cloud-sun'
import { __iconData as Sun } from 'lucide-react/icons/sun'
import { icon } from './icons'
import { spread } from './heights'
import { metric } from './here'
import {
  amount,
  dayName,
  sky,
  rainAdvice,
  rainWindow,
  type RainTiming,
  weekend,
  type Day,
  type Sky,
} from './forecast'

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
    day.rain == null ? 'Chance of precipitation unknown' : day.rain + '% chance of precipitation',
    'wind ' + day.wind + (metric ? ' km/h' : ' mph'),
  ].join(', ')
/** Each area card shows two, so draw each kind once. */
const skies = new Map<string, ReactElement>()
export function SkyIcon({ code, size }: { code: number; size: number }) {
  const name = sky(code)
  let svg = skies.get(name + size)
  if (!svg) skies.set(name + size, (svg = icon(icons[name], size, { role: 'img', 'aria-label': name })))
  return svg
}
/** Two days on one line, for comparing areas. */
export function Weekend({ days }: { days: Day[] }) {
  return (
    <span className="weekend">
      {weekend(days).map((day) => (
        <span key={day.date} title={describe(days, day)}>
          <SkyIcon code={day.code} size={16} />
          {dayName(days, day)} {day.high}°
          {day.rain != null && day.rain >= 20 ? (
            <b>{day.rain}%</b>
          ) : day.wind >= windy ? (
            <b>Windy</b>
          ) : null}
        </span>
      ))}
    </span>
  )
}
export function Week({
  area,
  days,
  fell,
  partial,
  timing,
  sandstone,
  since,
}: {
  area: string
  days: Day[]
  /** Over the last three days. */
  fell: number
  partial?: boolean
  timing?: RainTiming
  sandstone: boolean
  since: number
}) {
  const elsewhere = spread(area)
  const { recent, forecast } = rainWindow(days, fell)
  return (
    <section className="week" aria-label="Forecast">
      <ol>
        {days.slice(0, 7).map((day) => (
          <li key={day.date} title={describe(days, day)}>
            <span>{dayName(days, day)}</span>
            <SkyIcon code={day.code} size={19} />
            <strong>{day.high}°</strong>
            <small>{day.low}°</small>
            <em className={day.rain != null && day.rain >= 20 ? 'wet' : ''}>
              {day.rain == null ? '—' : day.rain + '%'}
              <span className="sr"> chance of rain or snow</span>
            </em>
          </li>
        ))}
      </ol>
      {elsewhere && (
        <p className="height">
          <MountainSnow size={16} />
          <span>{elsewhere}</span>
        </p>
      )}
      {fell == null && <p className="fell">No recent rain data</p>}
      {(recent || (sandstone && forecast)) && (
        <p className="fell">
          <Droplets size={16} />
          <span>
            {recent &&
              (partial
                ? 'Rain or snow in the last 3 days. Some readings missing.'
                : amount(fell) + ' of rain or snow in the last 3 days.')}
            {sandstone && (
              <>
                {' '}
                <b>Wet sandstone breaks.</b> Wait at least 72 hours after rain, longer in cold or shade.{' '}
                <a
                  href="https://accessfund.org/latest-news/open-gate-blog/how-to-assess-sandstone-after-rain-or-snow"
                  target="_blank"
                  rel="noreferrer"
                >
                  How to check it
                </a>
                {timing && (
                  <>
                    <br />
                    {rainAdvice(days, fell, timing, true)}
                  </>
                )}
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
