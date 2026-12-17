import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, Droplets, Mountain, Users } from 'lucide-react'
import { DepartureButton } from './DepartureButton'
import { Photo } from './Photo'
import { areas, regions, sandstone, type Climb } from './catalog'
import { extendGrade, matchesGrade } from './view'
import { featuredPhotos, gradeBuckets } from './area'
import { years } from './season'
import { heightLabel } from './heights'
import { soaked } from './forecast'
import { DryAlternative } from './DryAlternative'
import { ShortlistToggle } from './ShortlistTray'
import './area.css'

type ChartProps = {
  anyGrade: Climb[]
  grade: string
  choose: (grade: string) => void
}

function GradeChart({ anyGrade, grade, choose }: ChartProps) {
  const buckets = useMemo(() => gradeBuckets(anyGrade), [anyGrade])
  const vGrades = buckets.filter((b) => b.grade.startsWith('V'))
  const ydsGrades = buckets.filter((b) => b.grade.startsWith('5.'))
  const ungraded = buckets.find((b) => b.grade === 'Ungraded')
  const [focused, setFocused] = useState('')
  const [showYds, setYds] = useState(grade.startsWith('5.'))
  // Follow a new selection made in the Grade menu as well as taps on the chart.
  useEffect(() => {
    if (grade && grade !== 'Ungraded') setYds(grade.startsWith('5.'))
  }, [grade])
  const mixed = !!(vGrades.length && ydsGrades.length)
  const yds = mixed ? showYds : !!ydsGrades.length
  const bars = yds ? ydsGrades : vGrades
  const selected = anyGrade.filter((c) => matchesGrade(c, grade))
  const tallest = Math.max(...bars.map((b) => b.count))
  const sources = [...new Set(bars.flatMap((b) => b.sources))]
  const credit = [...(bars.some((b) => b.own) ? ['the videos'] : []), ...sources]
  return (
    <section className="guide-chart" aria-label="Filter climbs by grade">
      <div className="guide-scales">
        {mixed ? (
          <>
            <button aria-pressed={!showYds} onClick={() => setYds(false)}>
              V grades
            </button>
            <button aria-pressed={showYds} onClick={() => setYds(true)}>
              YDS grades
            </button>
          </>
        ) : (
          <strong>{ydsGrades.length ? 'YDS grades' : vGrades.length ? 'V grades' : 'Grades'}</strong>
        )}
        {ungraded && (
          <button
            className="guide-unknown"
            aria-pressed={grade === 'Ungraded'}
            onClick={() => choose(extendGrade(grade, 'Ungraded'))}
          >
            {ungraded.count} ungraded
          </button>
        )}
      </div>
      {!!bars.length && (
        <div
          className={'grade-plot' + (yds ? ' route-plot' : '')}
          role="group"
          aria-label={yds ? 'YDS grades' : 'Choose one grade, or two for a range'}
        >
          {bars.map(({ grade: g, count, sources }) => {
            const description = [count + ' ' + (g === 'V-Easy' ? 'Easy' : g), ...sources].join(', ')
            return (
              <button
                key={g}
                aria-pressed={!!grade && matchesGrade({ filters: [g] }, grade)}
                aria-label={description}
                title={description}
                onFocus={() => setFocused(g + ' · ' + count + (count === 1 ? ' climb' : ' climbs'))}
                onBlur={() => setFocused('')}
                onClick={() => choose(extendGrade(grade, g))}
              >
                <small>{count}</small>{' '}
                <i style={{ height: `calc(var(--bar-height, 36px) * ${count / tallest})` }} />
                <span>{g === 'V-Easy' ? 'Easy' : g}</span>
              </button>
            )
          })}
        </div>
      )}
      {(focused || grade) && (
        <p>
          {focused ||
            `All grades shown · ${grade} · ${selected.length} ${selected.length === 1 ? 'climb' : 'climbs'}`}
        </p>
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
  outing,
  recovery,
  previewTrip,
  planGroup,
  children,
  fell,
  ...chart
}: ChartProps & {
  items: Climb[]
  outing: Climb[]
  recovery: ReactNode
  previewTrip: boolean
  planGroup: () => void
  children: ReactNode
  fell: number
}) {
  const [open, setOpen] = useState(initialOpen)
  const photos = useMemo(() => featuredPhotos(items), [items])
  if (!items.length) return children
  const [{ area, region }] = items

  const rock = areas[area]?.rock
  const elevation = years[area]?.elevation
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
      {/* The count above is the page heading. This one names the place it counts. */}
      <h2 className="guide-heading">
        <button
          className="guide-toggle"
          aria-expanded={open}
          aria-controls="guide-details"
          onClick={toggle}
        >
          <span className="guide-photos">
            {photos.map((c) => (
              <Photo key={c.id} src={c.small} style={{ objectPosition: c.crop }} />
            ))}
          </span>
          <span className="guide-info">
            <strong>{area}</strong>
            <span className="guide-region">{regions[region] || region}</span>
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
            {sandstone(area) && soaked(fell) && (
              <span className="damp">
                <Droplets size={14} /> Recent rain on sandstone
              </span>
            )}
          </span>
          <span className="guide-label">
            Guide <ChevronDown size={18} />
          </span>
        </button>
      </h2>
      {recovery}
      <div className="trip-launch guide-actions">
        <ShortlistToggle area={area} />
        <button className="tertiary" aria-label="Plan for a group" onClick={planGroup}>
          <Users size={18} /> Group
        </button>
      </div>
      <DepartureButton items={outing} entire={items} preview={previewTrip} />
      <div id="guide-details" hidden={!open}>
        {chart.anyGrade.length > 0 && <GradeChart {...chart} />}
        <details className="guide-plan">
          <summary>
            Trip planning &amp; more <ChevronDown size={16} />
          </summary>
          <DryAlternative area={area} />
          {children}
        </details>
      </div>
    </section>
  )
}
