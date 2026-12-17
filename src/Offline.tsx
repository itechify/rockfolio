import { useEffect, useState } from 'react'
import { ArrowDownToLine, HardDrive, Trash2 } from 'lucide-react'
import { climbs, type Climb } from './catalog'
import { useOnline } from './here'
import { useTrips, type Trip } from './offline'
import './offline.css'

export const sizeLabel = (bytes: number) =>
  bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : Math.ceil(bytes / 1e6) + ' MB'
const date = (time: number) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Never reuse an inventory for a different selection, even during a slow cache read. */
export function TripBadge({ items, compact }: { items: Climb[]; compact?: boolean }) {
  const trips = useTrips()
  const online = useOnline()
  const key = items
    .map((c) => c.id)
    .sort()
    .join(',')
  const [result, setResult] = useState<{ key: string; trips: Trip[]; online: boolean; label: string }>()
  const area = items[0].area
  const stored = trips.some((t) => t.names.includes(area))
  const count = items.length + (items.length === 1 ? ' climb' : ' climbs')
  useEffect(() => {
    if (!stored) return
    let current = true
    async function verify() {
      let label = 'Check offline files'
      try {
        const { inspect } = await import('./downloadTrip')
        const check = await inspect(items)
        const other = trips.some((t) => t.ready && t.names.includes(area) && t.key !== check.key)
        label =
          check.status === 'pinned'
            ? 'Ready offline'
            : !check.started && other
              ? 'Other trip saved'
              : 'Offline incomplete'
      } catch {
        // A missing chunk or inaccessible cache cannot establish readiness.
      }
      if (current) setResult({ key, trips, online, label })
    }
    void verify()
    return () => {
      current = false
    }
  }, [key, trips, online, stored])
  const status = !stored
    ? 'Not saved offline'
    : result?.key === key && result.trips === trips && result.online === online
      ? result.label
      : 'Checking offline…'
  return (
    <span className={stored ? 'on-device' : undefined}>
      {status} ·{' '}
      {compact && status === 'Offline incomplete'
        ? 'Repair'
        : compact && status === 'Not saved offline'
          ? 'Download'
          : status === 'Other trip saved'
            ? 'Check ' + count
            : count}
    </span>
  )
}

export function Prepare({
  items,
  allAreas,
  label: custom,
  disabled,
  trip,
  compact,
}: {
  items: Climb[]
  allAreas?: Climb[]
  label?: string
  disabled?: boolean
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
  if (!items.length) return null
  const label = failed ? 'Retry offline check' : (custom ?? 'Get ready offline')
  const action = trip?.ready && !trip.expired ? 'Review' : 'Resume'
  return (
    <>
      <button
        className={
          trip ? 'review-trip' : custom ? 'prepare' : compact ? 'tertiary prepare' : 'secondary prepare'
        }
        title={compact ? label : undefined}
        disabled={disabled}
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
