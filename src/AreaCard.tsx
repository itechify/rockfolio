import { memo, useEffect, useId, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Droplets,
} from 'lucide-react'
import { gradeBuckets } from './area'
import type { AreaSummary } from './bestBets'
import { areaInfo, regions, sandstone, type Climb, type Point } from './catalog'
import { soaked } from './forecast'
import { distance, distanceLabel } from './geo'
import { metric } from './here'
import { isSent, type Marks } from './marks'
import { Grade, GradeSources } from './ui'
import { inSeason, seasonName, years } from './season'
import { areaLink, follow } from './share'
import { Weekend } from './Weather'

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
          <BookOpen size={13} aria-hidden="true" />
          <span id={credit} className={'area-credit' + (held ? ' held' : '')}>
            <GradeSources items={items} />
          </span>
        </>
      )}
    </span>
  )
})

/** One area in the list, with what helps to choose between them. */
export function AreaCard({
  area,
  items,
  days,
  fell,
  todo,
  kept,
  month,
  marks,
  here,
  hover,
  open,
}: AreaSummary & {
  kept: boolean
  month: number
  marks: Marks
  here: Point | null
  hover: (id: string) => void
  open: () => void
}) {
  const [{ id, region, point, small, crop }] = items
  const { range, classics } = areaInfo(items)
  const year = years[area]
  const seasonal = inSeason(area, month)
  const sent = items.filter((c) => isSent(marks, c.id)).length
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
        <span className="area-stats">
          <AreaGrades {...{ items, marks, range }} />
          {classics > 0 && (
            <span className="classic">
              🌟 {classics} Classic{classics === 1 ? '' : 's'}
            </span>
          )}
        </span>
      </span>
      <ChevronRight size={18} />
      <span className="area-outlook">
        {year && (
          <span className={'season' + (seasonal ? ' now' : '')} title={seasonName(year)}>
            <CalendarDays size={14} /> {seasonal ? 'In season' : 'Off season'}
          </span>
        )}
        {days && <Weekend days={days} />}
        {damp && (
          <span className="damp">
            <Droplets size={14} /> Recent rain
          </span>
        )}
        {todo > 0 && (
          <span className="todo">
            <Bookmark size={14} fill="currentColor" /> {todo} to do
          </span>
        )}
        {sent > 0 && (
          <span className="sent-tag">
            <Check size={14} /> {sent} sent
          </span>
        )}
        {kept && (
          <span className="on-device">
            <ArrowDownToLine size={14} /> Offline
          </span>
        )}
      </span>
    </a>
  )
}
