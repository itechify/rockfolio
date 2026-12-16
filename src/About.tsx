import { ArrowUpRight, CalendarDays, Landmark, Sunset } from 'lucide-react'
import { areas } from './catalog'
import { celsius, metric } from './here'
import { bestTime, land, months, pleasant, seasonName, years } from './season'
import { sunTimes } from './sun'

const degrees = (f: number) => (celsius ? Math.round(((f - 32) * 5) / 9) : f) + '°'
const height = (meters: number) =>
  (metric ? meters : Math.round((meters * 3.28084) / 50) * 50).toLocaleString('en-US') +
  (metric ? '\u00a0m' : '\u00a0ft')

/** What to know about an area before a trip: its season, and whose land it is. */
export function About({ area }: { area: string }) {
  const year = years[area]
  const season = year && bestTime(seasonName(year))
  const { manager, page, need } = land[area] ?? {}
  if (!year && !manager) return null
  const light = sunTimes(area)
  return (
    <section className="about" aria-label={'About ' + area}>
      {light && (
        <p className="light" title="Cliffs and trees can hide the sun earlier">
          <Sunset size={16} />
          <span>
            Sunrise {light.rise}, <b>sunset {light.set}</b>
          </span>
        </p>
      )}
      {year && (
        <details>
          <summary>
            <CalendarDays size={16} />
            <span>{season || 'Typical year'}</span>
            <small>
              {[areas[area].rock, year.elevation > 0 && height(year.elevation)]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </summary>
          <ol>
            {months.map((month, i) => (
              <li
                key={month}
                className={pleasant(year, i) ? 'good' : ''}
                aria-current={new Date().getMonth() === i ? 'date' : undefined}
              >
                <abbr title={month}>{month[0]}</abbr>
                <strong>{degrees(year.high[i])}</strong>
                <small>{year.wet[i]}%</small>
              </li>
            ))}
          </ol>
          <p>
            Average high and share of wet days, 2015 to 2024, from{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
          </p>
        </details>
      )}
      {manager && (
        <p className="manager">
          <Landmark size={16} />
          <span>
            {page ? (
              <a href={page} target="_blank" rel="noreferrer">
                {manager}
                <ArrowUpRight size={14} />
              </a>
            ) : (
              manager
            )}
            {need && <small>{need}</small>}
          </span>
        </p>
      )}
    </section>
  )
}
