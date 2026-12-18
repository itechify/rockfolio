import { ArrowUpRight, CalendarDays, CloudOff, Landmark, Sunset } from 'lucide-react'
import { areas } from './catalog'
import { heightLabel } from './heights'
import { celsius } from './here'
import { bestTime, land, months, seasonMonths, seasonName, years } from './season'
import { sunTimes } from './sun'

const degrees = (f: number) => (celsius ? Math.round(((f - 32) * 5) / 9) : f) + '°'

/** Stands where the forecast would, once the weather service has failed. */
export function NoForecast({ area, month }: { area: string; month: number }) {
  if (!areas[area]?.center) return null
  const year = years[area]
  return (
    <section className="week no-forecast" aria-label="Forecast">
      <CloudOff size={16} />
      <p>
        <strong>Forecast unavailable</strong>
        {year && (
          <small>
            Typical {months[month]}: highs near {degrees(year.high[month])}, {year.wet[month]}% wet days
          </small>
        )}
      </p>
    </section>
  )
}

/** What to know about an area before a trip: its season, and whose land it is. */
export function About({ area, guide }: { area: string; guide?: boolean }) {
  const year = years[area]
  const good = year && seasonMonths(year)
  const current = new Date().getMonth()
  const season = year && bestTime(seasonName(year))
  const { manager, page } = land[area] ?? {}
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
            {!guide && (
              <small>
                {[areas[area].rock, year.elevation > 0 && heightLabel(year.elevation)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
            {guide && (
              <span className="season-strip">
                {months.map((month, i) => (
                  <span
                    key={month}
                    className={good[i] ? 'mild' : ''}
                    aria-current={current === i ? 'date' : undefined}
                    title={month}
                  >
                    <span aria-hidden="true">{month[0]}</span>
                    <span className="sr">
                      {month}
                      {good[i] ? ', in season' : ''}.{' '}
                    </span>
                  </span>
                ))}
              </span>
            )}
          </summary>
          <ol>
            {months.map((month, i) => (
              <li
                key={month}
                className={good[i] ? 'good' : ''}
                aria-current={current === i ? 'date' : undefined}
              >
                <abbr title={month} aria-hidden="true">
                  {month[0]}
                </abbr>
                <span className="sr">{month}:</span>
                <strong>{degrees(year.high[i])}</strong>
                <small>
                  {year.wet[i]}%<span className="sr"> wet days{good[i] && ', in season'}</span>
                </small>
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
          </span>
        </p>
      )}
    </section>
  )
}
