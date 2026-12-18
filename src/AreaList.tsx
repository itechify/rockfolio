import { useCallback, useRef } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Climb, Point } from './catalog'
import { weekendTitle, type useForecast } from './forecast'
import { clock, english } from './here'
import { months } from './season'
import { bestBets, ruledOut, type AreaSummary } from './bestBets'
import { areaLink, follow } from './share'
import { AreaCard } from './AreaCard'
import { ShortlistToggle } from './ShortlistTray'
import './areas.css'

type Navigation = {
  hover: (id: string) => void
  open: (area: string) => void
}

function BestBets({
  groups,
  month,
  pending,
  since,
  open,
  hover,
}: Navigation & {
  groups: AreaSummary[]
  month: number
  pending: boolean
  since: number
}) {
  const picks = bestBets(groups, month)
  // Say that the weather rules everything out, rather than leave out the section without a word.
  const rainedOff = picks.length ? '' : ruledOut(groups)
  if (!picks.length && !rainedOff) return null
  const typical = !pending && !rainedOff && picks.every((p) => p.rain === undefined)
  return (
    <section className="best-bets" aria-labelledby="best-heading">
      <h2 id="best-heading">Best bets {weekendTitle(groups.find((g) => g.days?.length)?.days)}</h2>
      {rainedOff ? (
        <p>None here. {rainedOff}</p>
      ) : (
        <details>
          <summary>
            Why these? <ChevronDown size={15} />
          </summary>
          <p>
            These have the best mix of good season, dry weather, climbs to watch and climbs you saved,
            leaving out likely rain or snow and sandstone that may be wet.
          </p>
        </details>
      )}
      {since > 0 && (
        <small>
          Forecast from {new Date(since).toLocaleString(english, { weekday: 'long', ...clock })}
        </small>
      )}
      <small role="status" className={typical || pending ? undefined : 'sr'}>
        {pending
          ? 'Checking weekend forecasts'
          : typical
            ? 'Based on a typical ' + months[month]
            : 'Weekend forecasts available'}
      </small>
      {picks.map(({ area, items, seasonal, wet, rain, dry, saved }) => {
        const [{ id, small, crop }] = items
        // The forecast can choose others, and a link shouldn't change under a finger.
        if (pending)
          return (
            <div key={area} className="bet-coming" aria-hidden="true">
              <i />
              <span>
                <i />
                <i />
              </span>
            </div>
          )
        const weather =
          rain === undefined
            ? wet < 20
              ? 'Usually dry'
              : wet + '% wet days'
            : dry
              ? 'Dry forecast'
              : rain
                ? rain + '% rain or snow'
                : 'Rain or snow possible'
        return (
          <a
            key={area}
            href={areaLink(area)}
            onClick={follow(() => open(area))}
            onMouseEnter={() => hover('area-' + id)}
            onMouseLeave={() => hover('')}
          >
            <img src={small} style={{ objectPosition: crop }} alt="" />
            <span>
              <strong>{area}</strong>
              <span>
                {[
                  seasonal && 'In season',
                  weather,
                  saved ? saved + ' saved' : items.length + (items.length === 1 ? ' climb' : ' climbs'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <ChevronRight size={16} />
          </a>
        )
      })}
    </section>
  )
}

export function AreaList({
  byArea,
  month,
  weather: { forecasts, fell, pending, since, timing },
  savedIn,
  kept,
  here,
  hover,
  open,
}: Navigation & {
  byArea: [string, Climb[]][]
  month: number
  weather: ReturnType<typeof useForecast>
  savedIn: (items: Climb[]) => number
  kept: Record<string, number>
  here: Point | null
}) {
  // The page passes a new callback on every draw. Hand the cards one that stays the same.
  const navigate = useRef(open)
  navigate.current = open
  const openArea = useCallback((area: string) => navigate.current(area), [])
  const groups = byArea.map(([area, items]) => ({
    area,
    items,
    days: forecasts?.[area],
    fell: fell[area],
    last: timing?.[area]?.last,
    saved: savedIn(items),
  }))
  return (
    <>
      <BestBets {...{ groups, month, pending, since, hover, open }} />
      {groups.map((group) => (
        <div className="area-choice" key={group.area} data-area={group.area}>
          <AreaCard
            {...group}
            timing={timing?.[group.area]}
            {...{ month, here, hover }}
            kept={kept[group.area] === 1}
            open={openArea}
          />
          <ShortlistToggle area={group.area} />
        </div>
      ))}
    </>
  )
}
