import { ArrowDownToLine, Bookmark, CalendarDays, ChevronRight, Droplets } from 'lucide-react'
import { areaInfo, regions, sandstone, type Climb, type Point } from './catalog'
import { soaked, type Day } from './forecast'
import { distance, distanceLabel } from './geo'
import { metric } from './here'
import { Grade, GradeSources } from './ui'
import { inSeason, seasonName, years } from './season'
import { areaLink, follow } from './share'
import { Weekend } from './Weather'

/** One area in the list, with what helps to choose between them. */
export function AreaCard({
  area,
  items,
  days,
  waiting,
  fell,
  todo,
  kept,
  here,
  hover,
  open,
}: {
  area: string
  items: Climb[]
  days?: Day[]
  /** A forecast is on its way, so leave room for it. */
  waiting: boolean
  /** Rain and melted snow over the last three days. */
  fell: number
  /** How many the visitor has saved and not sent. */
  todo: number
  /** Whether all of it opens without a signal. */
  kept: boolean
  here: Point | null
  hover: (id: string) => void
  open: () => void
}) {
  const [{ id, region, point, small, crop }] = items
  const { range, classics } = areaInfo(items)
  const season = years[area] && seasonName(years[area])
  // Other rock can be climbed as soon as its surface is dry.
  const damp = sandstone(area) && soaked(fell)
  return (
    <a
      className="area"
      href={areaLink(area)}
      onMouseEnter={() => hover('area-' + id)}
      onMouseLeave={() => hover('')}
      onClick={follow(open)}
    >
      <img loading="lazy" src={small} style={{ objectPosition: crop }} alt="" />
      <span>
        <strong>{area}</strong>
        <small>
          {[
            regions[region] || region,
            items.length + (items.length === 1 ? ' climb' : ' climbs'),
            here && point && distanceLabel(distance(here, point), metric),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
        {(range || classics > 0 || todo > 0 || season || damp || kept) && (
          <span className="area-stats">
            {range && <Grade grade={range} />}
            {classics > 0 && (
              <span className="classic">
                🌟 {classics} Classic{classics === 1 ? '' : 's'}
              </span>
            )}
            {todo > 0 && (
              <span className="todo">
                <Bookmark size={14} fill="currentColor" /> {todo} to do
              </span>
            )}
            {season && (
              <span className={'season' + (inSeason(area, new Date().getMonth()) ? ' now' : '')}>
                <CalendarDays size={14} /> {season}
              </span>
            )}
            {damp && (
              <span className="damp">
                <Droplets size={14} /> Recent rain
              </span>
            )}
            {kept && (
              <span className="on-device">
                <ArrowDownToLine size={14} /> Offline
              </span>
            )}
          </span>
        )}
        {range && <GradeSources items={items} />}
        {days ? <Weekend days={days} /> : waiting && point && <span className="weekend" />}
      </span>
      <ChevronRight size={18} />
    </a>
  )
}
