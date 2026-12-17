import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Bookmark, Check, ChevronDown, Droplets, Mountain } from 'lucide-react'
import { areas, regions, sandstone, type Climb } from './catalog'
import { isSent, type Marks } from './marks'
import { extendGrade, matchesGrade } from './view'
import { featuredPhotos, gradeBuckets } from './area'
import { years } from './season'
import { heightLabel } from './heights'
import { soaked } from './forecast'
import './area.css'

type ChartProps = {
  anyGrade: Climb[]
  grade: string
  marks: Marks
  choose: (grade: string) => void
}

const plural = (count: number) => count + (count === 1 ? ' climb' : ' climbs')
function GradeChart({ anyGrade, grade, marks, choose }: ChartProps) {
  const buckets = useMemo(() => gradeBuckets(anyGrade, marks), [anyGrade, marks])
  const boulders = buckets.filter((b) => b.grade.startsWith('V'))
  const routes = buckets.filter((b) => b.grade.startsWith('5.'))
  const ungraded = buckets.find((b) => b.grade === 'Ungraded')
  const [showRoutes, setRoutes] = useState(grade.startsWith('5.'))
  // Follow a new selection made in the Grade menu as well as taps on the chart.
  useEffect(() => {
    if (grade && grade !== 'Ungraded') setRoutes(grade.startsWith('5.'))
  }, [grade])
  const mixed = !!(boulders.length && routes.length)
  const yds = mixed ? showRoutes : !!routes.length
  const bars = yds ? routes : boulders
  const tallest = Math.max(...bars.map((b) => b.count))
  const sources = [...new Set(bars.flatMap((b) => b.sources))]
  const credit = [...(bars.some((b) => b.own) ? ['the videos'] : []), ...sources]
  return (
    <section className="guide-chart" aria-label="Filter climbs by grade">
      <div className="guide-scales">
        {mixed ? (
          <>
            <button aria-pressed={!showRoutes} onClick={() => setRoutes(false)}>
              V grades
            </button>
            <button aria-pressed={showRoutes} onClick={() => setRoutes(true)}>
              Routes (YDS)
            </button>
          </>
        ) : (
          <strong>{routes.length ? 'Route grades' : boulders.length ? 'V grades' : 'Grades'}</strong>
        )}
        {ungraded && (
          <button
            className="guide-unknown"
            aria-pressed={grade === 'Ungraded'}
            onClick={() => choose(extendGrade(grade, 'Ungraded'))}
          >
            {ungraded.sent > 0 && <Check size={14} aria-label={ungraded.sent + ' sent'} />}
            {ungraded.count} ungraded
          </button>
        )}
      </div>
      {!!bars.length && (
        <div
          className={'grade-plot' + (yds ? ' route-plot' : '')}
          role="group"
          aria-label={yds ? 'Route grades' : 'Choose one grade, or two for a range'}
        >
          {bars.map(({ grade: g, count, sent, sources }) => {
            const description = [g, plural(count), sent && sent + ' sent', ...sources]
              .filter(Boolean)
              .join(', ')
            return (
              <button
                key={g}
                aria-pressed={!!grade && matchesGrade({ filters: [g] }, grade)}
                aria-label={description}
                title={description}
                onClick={() => choose(extendGrade(grade, g))}
                className={sent ? 'climbed' : ''}
              >
                <small>
                  {sent > 0 && <Check size={12} />}
                  {count}
                </small>
                <i style={{ height: Math.max(4, Math.round((36 * count) / tallest)) }} />
                <span>{g === 'V-Easy' ? 'Easy' : g}</span>
              </button>
            )
          })}
        </div>
      )}
      {!!sources.length && <p>Grades from {credit.join(', ').replace(/, ([^,]+)$/, ' and $1')}</p>}
    </section>
  )
}

const key = 'rockfolio:area-guide'
function initialOpen() {
  const desktop = matchMedia('(min-width: 781px)').matches
  try {
    const stored = sessionStorage.getItem(key)
    return stored === null ? desktop : stored === 'open'
  } catch {
    return desktop
  }
}

export function AreaGuide({
  items,
  todo,
  children,
  fell,
  ...chart
}: ChartProps & {
  items: Climb[]
  todo: number
  children: ReactNode
  fell: number
}) {
  const [open, setOpen] = useState(initialOpen)
  const photos = useMemo(() => featuredPhotos(items), [items])
  if (!items.length) return children
  const [{ area, region }] = items
  const rock = areas[area]?.rock
  const elevation = years[area]?.elevation
  const sent = items.filter((c) => isSent(chart.marks, c.id)).length
  function toggle() {
    setOpen(!open)
    try {
      sessionStorage.setItem(key, open ? 'closed' : 'open')
    } catch {
      // The control still works when storage is disabled.
    }
  }
  return (
    <section className="area-guide" aria-label={area + ' guide'}>
      <button
        className="guide-toggle"
        aria-expanded={open}
        aria-controls="guide-details"
        onClick={toggle}
      >
        <span className="guide-photos">
          {photos.map((c) => (
            <img key={c.id} src={c.small} style={{ objectPosition: c.crop }} alt="" />
          ))}
        </span>
        <span className="guide-info">
          <strong>{area}</strong>
          <span>{[regions[region] || region, plural(items.length)].filter(Boolean).join(' · ')}</span>
          {(rock || elevation > 0) && (
            <span className="guide-rock">
              {rock && <span>{rock}</span>}
              {elevation > 0 && (
                <span>
                  <Mountain size={13} />
                  {heightLabel(elevation)}
                </span>
              )}
            </span>
          )}
          {(sent > 0 || todo > 0) && (
            <span className="guide-marks">
              {sent > 0 && (
                <span>
                  <Check size={14} />
                  {sent} sent
                </span>
              )}
              {todo > 0 && (
                <span className="todo">
                  <Bookmark size={13} fill="currentColor" />
                  {todo} to do
                </span>
              )}
            </span>
          )}
          {!open && sandstone(area) && soaked(fell) && (
            <span className="damp">
              <Droplets size={14} /> Recent rain
            </span>
          )}
        </span>
        <ChevronDown size={18} />
      </button>
      <div id="guide-details" hidden={!open}>
        {chart.anyGrade.length > 0 && <GradeChart {...chart} />}
        {children}
      </div>
    </section>
  )
}
