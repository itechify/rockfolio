import { useEffect, useState } from 'react'
import { ArrowDownToLine, HardDrive, Trash2 } from 'lucide-react'
import { climbs, type Climb } from './catalog'
import { useTrips, type Trip } from './offline'
import './offline.css'

export const sizeLabel = (bytes: number) =>
  bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : Math.ceil(bytes / 1e6) + ' MB'
const date = (time: number) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function TripBadge({ area }: { area: string }) {
  const trip = useTrips().find((t) => t.ready && t.names.includes(area))
  if (!trip) return null
  const inArea = climbs.filter((c) => c.area === area)
  const count = inArea.filter((c) => trip.ids.includes(c.id)).length
  return (
    <span className="on-device">
      <ArrowDownToLine size={14} />
      {trip.legacy
        ? 'Offline'
        : trip.expired
          ? 'Offline · Refresh forecast'
          : 'Ready offline · ' +
            (count === inArea.length ? area : count + (count === 1 ? ' climb' : ' climbs')) +
            ' · ' +
            date(trip.time)}
    </span>
  )
}

export function Prepare({
  items,
  allAreas,
  preview,
  trip,
  compact,
}: {
  items: Climb[]
  allAreas?: Climb[]
  preview?: boolean
  trip?: Trip
  compact?: boolean
}) {
  const [open, setOpen] = useState<{
    ui: typeof import('./TripDialog')
    items: Climb[]
    allAreas?: Climb[]
  }>()
  const [failed, fail] = useState(false)
  async function check() {
    try {
      setOpen({ ui: await import('./TripDialog'), items, allAreas })
    } catch {
      fail(true)
    }
  }
  useEffect(() => {
    if (preview) void check()
  }, [preview])
  if (!items.length) return null
  const label = failed ? 'Retry offline check' : 'Get ready offline'
  const action = trip?.ready && !trip.expired ? 'Review' : 'Resume'
  return (
    <>
      <button
        className={trip ? 'review-trip' : compact ? 'tertiary prepare' : 'secondary prepare'}
        title={compact ? label : undefined}
        onClick={check}
        aria-label={
          trip ? action + ' ' + trip.names.join(', ') + ' offline trip' : compact ? label : undefined
        }
      >
        <ArrowDownToLine size={18} />
        {compact ? (failed ? 'Retry' : 'Offline') : failed || !trip ? label : action}
      </button>
      {open && (
        <open.ui.TripDialog
          items={open.items}
          allAreas={open.allAreas}
          close={() => setOpen(undefined)}
        />
      )}
    </>
  )
}

export function Storage({ busy }: { busy?: boolean }) {
  const trips = useTrips()
  const [error, setError] = useState(false)
  const [removing, setRemoving] = useState(false)
  if (!trips.length) return null
  async function remove(t: Trip) {
    setError(false)
    setRemoving(true)
    try {
      const { removeTrip } = await import('./downloadTrip')
      await removeTrip(t)
    } catch {
      setError(true)
    } finally {
      setRemoving(false)
    }
  }
  return (
    <details className="trip-storage">
      <summary>
        <HardDrive size={16} /> Offline trips · {trips.length}
      </summary>
      {trips.map((t) => {
        const title = t.names.join(', ')
        // Inside a checklist, keep removal available without nesting another dialog.
        const items = busy === undefined && !t.legacy ? climbs.filter((c) => t.ids.includes(c.id)) : []
        return (
          <div key={t.key}>
            <span>
              {title}
              <small>
                {t.legacy
                  ? 'Earlier download'
                  : (t.expired ? 'Refresh forecast' : t.ready ? date(t.time) : 'Paused') +
                    ' · About ' +
                    sizeLabel(t.bytes)}
                {' · '}
                {t.ids.length} {t.ids.length === 1 ? 'climb' : 'climbs'}
              </small>
            </span>
            {items.length === t.ids.length && <Prepare items={items} trip={t} />}
            <button
              disabled={busy || removing}
              aria-label={'Remove ' + title + ' from this device'}
              onClick={() => remove(t)}
            >
              <Trash2 size={16} /> Remove
            </button>
          </div>
        )
      })}
      {error && <p role="alert">Couldn’t remove this trip. Try again.</p>}
    </details>
  )
}
