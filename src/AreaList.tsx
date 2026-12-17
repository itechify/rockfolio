import { useCallback, useRef } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Climb, Point } from './catalog'
import { weekendTitle, type useForecast } from './forecast'
import type { Marks } from './marks'
import { bestBets, type AreaSummary } from './bestBets'
import { areaLink, follow } from './share'
import { DryAlternative } from './DryAlternative'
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
  if (!picks.length) return null
  return (
    <section className="best-bets" aria-labelledby="best-heading">
      <h2 id="best-heading">Best bets {weekendTitle(groups.find((g) => g.days?.length)?.days)}</h2>
      <details>
        <summary>
          Why these? <ChevronDown size={15} />
        </summary>
        <p>
          We rank areas that match your filters. They get 40 points for being in season and up to 40 for
          dry weather. We use the higher chance of rain or snow over the weekend. Without both days, we
          use this month’s typical share of wet days.
        </p>
        <p>
          Each climb adds 0.2 points (up to 10). Each to-do adds 2 more (up to 10). We skip sandstone
          after recent rain or when rain is forecast in the three days before Saturday.
        </p>
      </details>
      {since > 0 && (
        <small>
          Forecast from{' '}
          {new Date(since).toLocaleString([], {
            weekday: 'long',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </small>
      )}
      {picks.map(({ area, items, seasonal, wet, rain, todo }) => {
        const [{ id, small, crop }] = items
        const weather =
          rain === undefined
            ? wet < 20
              ? 'Usually dry'
              : wet + '% wet days'
            : rain < 20
              ? 'Dry forecast'
              : rain + '% rain or snow'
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
                  todo ? todo + ' to do' : items.length + (items.length === 1 ? ' climb' : ' climbs'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <ChevronRight size={16} />
          </a>
        )
      })}
      <span role="status" className="sr">
        {pending
          ? 'Checking weekend forecasts'
          : picks.every((p) => p.rain === undefined)
            ? 'Using typical monthly weather'
            : 'Weekend forecasts available'}
      </span>
    </section>
  )
}

export function AreaList({
  byArea,
  month,
  weather: { forecasts, fell, pending, since, timing },
  todoIn,
  marks,
  kept,
  here,
  hover,
  open,
}: Navigation & {
  byArea: [string, Climb[]][]
  month: number
  weather: ReturnType<typeof useForecast>
  todoIn: (items: Climb[]) => number
  marks: Marks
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
    todo: todoIn(items),
  }))
  return (
    <>
      <BestBets {...{ groups, month, pending, since, hover, open }} />
      {groups.map((group) => (
        <div className="area-choice" key={group.area}>
          <AreaCard
            {...group}
            timing={timing?.[group.area]}
            {...{ month, marks, here, hover }}
            kept={kept[group.area] === 1}
            open={openArea}
          />
          <DryAlternative area={group.area} />
          <ShortlistToggle area={group.area} />
        </div>
      ))}
    </>
  )
}
