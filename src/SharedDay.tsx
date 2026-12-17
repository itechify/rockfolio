import { useMemo, useState } from 'react'
import { Timer } from 'lucide-react'
import { climbs, groupBy } from './catalog'
import { Prepare } from './Offline'
import { samePlan, sessionClimbs } from './session'
import type { useSession } from './useSession'
import './sharedDay.css'

/** The link is the itinerary. Neither bookmarks nor the visitor's position should reorder it. */
export function SharedDay({ ids, session }: { ids: string[]; session: ReturnType<typeof useSession> }) {
  const { items, legs } = useMemo(() => {
    // readView has already checked the IDs against this channel.
    const byId = new Map(climbs.map((c) => [c.id, c]))
    const items = ids.map((id) => byId.get(id)!)
    return { items, legs: groupBy(sessionClimbs(items), (c) => c.area) }
  }, [ids])
  const { active, start } = session
  const current = active ? legs.findIndex(([, list]) => samePlan(active, list)) : -1
  const [next, setNext] = useState(current + 1)
  const index = current >= 0 ? current : next
  function begin(i: number) {
    if (start(legs[i][1])) setNext(i + 1)
  }
  const leg = legs[index]
  const after = legs[index + 1]
  return (
    <section className="shared-day" aria-label="Shared day plan">
      <div>
        <strong>
          Day plan · {items.length} {items.length === 1 ? 'climb' : 'climbs'}
        </strong>
        <Prepare items={items} compact />
      </div>
      {active ? (
        current < 0 ? (
          <p>End your {active.area} session to start this day plan.</p>
        ) : (
          <p>Climbing in {active.area}</p>
        )
      ) : leg ? (
        <button className="primary" onClick={() => begin(index)}>
          <Timer size={18} />
          Start {leg[0]} · {leg[1].length}
        </button>
      ) : (
        <p>End of the day plan</p>
      )}
      {after && (
        <p>
          Next · {after[0]} · {after[1].length} {after[1].length === 1 ? 'climb' : 'climbs'}
        </p>
      )}
      {!active && legs.length > 1 && (
        <details>
          <summary>Choose another area</summary>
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
    </section>
  )
}
