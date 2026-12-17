import { memo, useEffect, useId, useRef, useState } from 'react'
import { __iconData as Bookmark } from 'lucide-react/icons/bookmark'
import { __iconData as BookOpen } from 'lucide-react/icons/book-open'
import { __iconData as CalendarDays } from 'lucide-react/icons/calendar-days'
import { __iconData as Check } from 'lucide-react/icons/check'
import { __iconData as ChevronRight } from 'lucide-react/icons/chevron-right'
import { __iconData as Droplets } from 'lucide-react/icons/droplets'
import { gradeBuckets } from './area'
import type { AreaSummary } from './bestBets'
import { areaInfo, regions, sandstone, type Climb, type Point } from './catalog'
import { rainWindow, rainAdvice, type RainTiming } from './forecast'
import { distance, distanceLabel } from './geo'
import { metric } from './here'
import { sentRows, type Marks } from './marks'
import { Grade, GradeSources } from './ui'
import { inSeason, seasonName, years } from './season'
import { areaLink, follow } from './share'
import { TripBadge } from './Offline'
import { Weekend } from './Weather'
import { icon } from './icons'

const gradeBook = icon(BookOpen, 13, { 'aria-hidden': 'true' })
const chevron = icon(ChevronRight, 18)
const calendar = icon(CalendarDays, 14)
const wet = icon(Droplets, 14)
const todoIcon = icon(Bookmark, 14, { fill: 'currentColor' })
const sentIcon = icon(Check, 14)

const AreaGrades = memo(function AreaGrades({
  items,
  marks,
  range,
}: {
  items: Climb[]
  marks: Marks
  range: string
}) {
  // Keep one scale per plot. Use YDS when there are no V grades.
  const bars = gradeBuckets(items, marks).filter((b) => b.grade.startsWith(range ? 'V' : '5.'))
  const credit = useId()
  const [held, setHeld] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!bars.length) return null
  const peak = Math.max(...bars.map((b) => b.count))
  const sourced = bars.some((b) => b.sources.length)
  return (
    <span
      className="area-grades"
      onPointerDown={(e) => {
        if (!sourced || e.pointerType === 'mouse') return
        clearTimeout(timer.current)
        setHeld(false)
        timer.current = window.setTimeout(() => {
          setHeld(true)
          timer.current = window.setTimeout(() => setHeld(false), 3500)
        }, 500)
      }}
      onPointerUp={() => {
        if (!held) clearTimeout(timer.current)
      }}
      onPointerCancel={() => {
        clearTimeout(timer.current)
        setHeld(false)
      }}
      onContextMenu={(e) => {
        if (sourced && 'pointerType' in e.nativeEvent && e.nativeEvent.pointerType === 'touch')
          e.preventDefault()
      }}
      onClick={(e) => {
        if (held) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
    >
      <Grade
        grade={range || (bars.length === 1 ? bars[0].grade : bars[0].grade + '–' + bars.at(-1)!.grade)}
      />
      <span
        className="area-bars"
        role="img"
        aria-describedby={sourced ? credit : undefined}
        aria-label={bars.map((b) => b.grade + ': ' + b.count).join(', ')}
      >
        {bars.map((b) => (
          <i key={b.grade} style={{ height: Math.max(3, Math.round((18 * b.count) / peak)) }} />
        ))}
      </span>
      {sourced && (
        <>
          {gradeBook}
          <span id={credit} className={'area-credit' + (held ? ' held' : '')}>
            <GradeSources items={items} />
          </span>
        </>
      )}
    </span>
  )
})

/** One area in the list, with what helps to choose between them. Memoized, as hovering one would otherwise draw every card again. */
export const AreaCard = memo(function AreaCard({
  area,
  items,
  days,
  fell,
  timing,
  todo,
  kept,
  month,
  marks,
  here,
  hover,
  open,
}: AreaSummary & {
  timing?: RainTiming
  kept: boolean
  month: number
  marks: Marks
  here: Point | null
  hover: (id: string) => void
  open: (area: string) => void
}) {
  const [{ id, region, point, small, crop }] = items
  const { range, classics } = areaInfo(items)
  const year = years[area]
  const seasonal = inSeason(area, month)
  const sent = sentRows(items, marks).length
  const damp = sandstone(area) && rainWindow(days, fell).wet
  return (
    <a
      className="area"
      href={areaLink(area)}
      onMouseEnter={() => hover('area-' + id)}
      onMouseLeave={() => hover('')}
      onClick={follow(() => open(area))}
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
        <span className="area-stats">
          <AreaGrades {...{ items, marks, range }} />
          {classics > 0 && (
            <span className="classic">
              🌟 {classics} Classic{classics === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </span>
      {chevron}
      <span className="area-outlook">
        {year && (
          <span className={'season' + (seasonal ? ' now' : '')} title={seasonName(year)}>
            {calendar} {seasonal ? 'In season' : 'Off season'}
          </span>
        )}
        {days && <Weekend days={days} />}
        {days && fell == null && <span>No recent rain data</span>}
        {damp && days && timing && (
          <span className="damp">
            {wet} {rainAdvice(days, fell, timing, true)}
          </span>
        )}
        {todo > 0 && (
          <span className="todo">
            {todoIcon} {todo} to do
          </span>
        )}
        {sent > 0 && (
          <span className="sent-tag">
            {sentIcon} {sent} sent
          </span>
        )}
        {kept && <TripBadge items={items} />}
      </span>
    </a>
  )
})
