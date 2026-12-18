import { useMemo, type RefObject } from 'react'
import { CarFront, ChevronDown } from 'lucide-react'
import { climbs, groupBy, oneVideoEach } from './catalog'
import { dayRoute } from './dayRoute'
import { distanceLabel } from './geo'
import { metric } from './here'
import { LongDrive } from './LongDrive'
import { Settled } from './ui'
import './sharedDay.css'

const countLabel = (n: number) => n + (n === 1 ? ' climb' : ' climbs')

export function PlanHeading({
  ref,
  total,
  count,
  open,
  toggle,
  typed,
}: {
  ref: RefObject<HTMLHeadingElement | null>
  total: number
  count: number
  open: boolean
  toggle: () => void
  /** The search within the plan. */
  typed: string
}) {
  const heading =
    'Day plan · ' + (count < total ? 'Showing ' + count + ' of ' + total : countLabel(total))
  return (
    <div className="summary plan-heading">
      <h1 ref={ref} tabIndex={-1}>
        {heading}
      </h1>
      <Settled text={heading} typed={typed} heard={ref} />
      <button aria-expanded={open} onClick={toggle}>
        Find in plan <ChevronDown size={16} />
      </button>
    </div>
  )
}

/** The link is the itinerary. Neither bookmarks nor the visitor's position should reorder it. */
export function SharedDay({ ids }: { ids: string[] }) {
  const { legs, driveMeters, longDrive, partial } = useMemo(() => {
    // readView has already checked the IDs against this channel.
    const byId = new Map(climbs.map((c) => [c.id, c]))
    const items = ids.map((id) => byId.get(id)!)
    const { driveMeters, longDrive, partial } = dayRoute(items, true)
    return { legs: groupBy(oneVideoEach(items), (c) => c.area), driveMeters, longDrive, partial }
  }, [ids])
  // Within one area, each drive shows between the climbs it connects.
  if (legs.length === 1 && !longDrive) return null
  return (
    <section className="shared-day" aria-label="Shared day plan">
      <div>
        <span>
          {legs.length > 1 && legs.length + ' legs · '}
          {driveMeters > 0 ? (
            <>
              <CarFront size={16} /> {distanceLabel(driveMeters, metric)} in a straight line
            </>
          ) : partial ? (
            'Drive unknown'
          ) : (
            'No drive between stops'
          )}
        </span>
      </div>
      {longDrive && <LongDrive />}
      {legs.length > 1 && (
        <ol>
          {legs.map(([area, list]) => (
            <li key={area}>
              {area} · {countLabel(list.length)}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
