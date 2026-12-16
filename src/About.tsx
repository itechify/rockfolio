import { ArrowUpRight, CalendarDays, Landmark } from 'lucide-react'
import { celsius, metric } from './here'
import { land, months, pleasant, seasonName, years } from './season'

const degrees = (f: number) => (celsius ? Math.round(((f - 32) * 5) / 9) : f) + '°'
const height = (meters: number) =>
  (metric ? meters : Math.round((meters * 3.28084) / 50) * 50).toLocaleString('en-US') +
  (metric ? ' m' : ' ft')

/** What to know about an area before a trip: its season, and whose land it is. */
export function About({ area }: { area: string }) {
  const year = years[area]
  const season = year && seasonName(year)
  const { manager, page, need } = land[area] ?? {}
  if (!year && !manager) return null
  return (
    <section className="about" aria-label={'About ' + area}>
      {year && (
        <details>
          <summary>
            <CalendarDays size={16} />
            <span>
              {season ? (season === 'All year' ? 'Good all year' : 'Best ' + season) : 'Typical year'}
            </span>
            <small>{height(year.elevation)}</small>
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
