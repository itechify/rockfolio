import { useMemo, useState, type RefObject } from 'react'
import { CarFront, ChevronDown, Timer } from 'lucide-react'
import { climbs, groupBy, type Climb } from './catalog'
import { dayRoute } from './dayRoute'
import { distanceLabel } from './geo'
import { metric } from './here'
import { LongDrive } from './LongDrive'
import { Prepare } from './Offline'
import { samePlan, sessionClimbs } from './session'
import type { useSession } from './useSession'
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
export function SharedDay({
  ids,
  results,
  session,
}: {
  ids: string[]
  results: Climb[]
  session: ReturnType<typeof useSession>
}) {
  const { items, legs, driveMeters, longDrive, partial } = useMemo(() => {
    // readView has already checked the IDs against this channel.
    const byId = new Map(climbs.map((c) => [c.id, c]))
    const items = ids.map((id) => byId.get(id)!)
    const { driveMeters, longDrive, partial } = dayRoute(items)
    return { items, legs: groupBy(sessionClimbs(items), (c) => c.area), driveMeters, longDrive, partial }
  }, [ids])
  const narrowed = results.length < items.length
  const matches = useMemo(() => {
    if (!narrowed) return []
    const visible = new Set(results)
    return groupBy(sessionClimbs(items.filter((c) => visible.has(c))), (c) => c.area)
  }, [items, narrowed, results])
  const { active, start } = session
  const current = active ? legs.findIndex(([, list]) => samePlan(active, list)) : -1
  const [next, setNext] = useState(current + 1)
  const index = current >= 0 ? current : next
  function begin(i: number) {
    if (start(legs[i][1])) setNext(i + 1)
  }
  const leg = legs[index]
  const after = legs[index + 1]
  const nextLabel = after && 'Next · ' + after[0] + ' · ' + countLabel(after[1].length)
  return (
    <section className="shared-day" aria-label="Shared day plan">
      <div>
        <span>
          {legs.length} {legs.length === 1 ? 'leg' : 'legs'}
          {driveMeters > 0 ? (
            <>
              {' '}
              · <CarFront size={16} /> {distanceLabel(driveMeters, metric)} in a straight line
            </>
          ) : partial ? (
            ' · Drive unknown'
          ) : (
            ' · No drive between stops'
          )}
        </span>
        <Prepare items={items} compact />
      </div>
      {longDrive && <LongDrive />}
      {active ? (
        current < 0 && !matches.some(([, list]) => samePlan(active, list)) ? (
          <p>End your {active.area} session to start this day plan.</p>
        ) : (
          <p>Climbing in {active.area}</p>
        )
      ) : leg ? (
        <button className="primary" onClick={() => begin(index)}>
          <Timer size={18} />
          {narrowed ? 'Start full plan · ' : 'Start '}
          {leg[0]} · {leg[1].length}
        </button>
      ) : (
        <p>End of the day plan</p>
      )}
      {active && nextLabel && <p>{nextLabel}</p>}
      {!active && legs.length > 1 && (
        <details>
          <summary>
            {nextLabel || 'Choose another area'} <ChevronDown size={16} />
          </summary>
          {legs.map(
            ([area, list], i) =>
              i !== index && (
                <button className="secondary" key={area} onClick={() => begin(i)}>
                  Start {area} · {list.length}
                </button>
              ),
          )}
        </details>
      )}
      {!active && !leg && legs.length === 1 && (
        <button className="secondary" onClick={() => begin(0)}>
          Start again
        </button>
      )}
      {!active &&
        matches.map(([area, list]) => (
          <button className="secondary" key={area} onClick={() => start(list)}>
            Start filtered walk · {area} · {list.length}
          </button>
        ))}
    </section>
  )
}
