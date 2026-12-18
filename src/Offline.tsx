import { useEffect, useState } from 'react'
import { ArrowDownToLine, HardDrive, Trash2 } from 'lucide-react'
import { climbs, type Climb } from './catalog'
import { useOnline } from './here'
import { progressOf, selectionOf, useDownload, useRunning, useTrips, type Trip } from './offline'
import './offline.css'

export const sizeLabel = (bytes: number) =>
  bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : Math.ceil(bytes / 1e6) + ' MB'
const date = (time: number) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Never reuse an inventory for a different selection, even during a slow cache read. */
export function TripBadge({ items }: { items: Climb[] }) {
  const trips = useTrips()
  const online = useOnline()
  const key = selectionOf(items.map((c) => c.id))
  const download = useDownload(key)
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
        const ids = new Set(trips.flatMap((t) => (t.ready ? t.ids : [])))
        const saved = items.filter((c) => ids.has(c.id)).length
        label =
          check.status === 'pinned'
            ? 'Ready offline'
            : check.started
              ? 'Download not finished'
              : !saved
                ? 'Not saved offline'
                : saved < items.length
                  ? saved + ' of ' + count + ' saved offline'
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
  const known = result?.key === key && result.trips === trips && result.online === online
  const label = known ? result.label : 'Checking offline…'
  const status =
    (download && progressOf(download)) ||
    (download && label !== 'Ready offline' ? 'Download stopped' : stored ? label : 'Not saved offline')
  return (
    <span className={stored || download ? 'on-device' : undefined}>
      {status}
      {!status.includes(count) && ' · ' + count}
    </span>
  )
}

export function Prepare({
  items,
  label: custom,
  disabled,
  trip,
  compact,
  quiet,
}: {
  items: Climb[]
  label?: string
  disabled?: boolean
  trip?: Trip
  compact?: boolean
  /** Leaves the progress to the checklist around it. */
  quiet?: boolean
}) {
  const [open, setOpen] = useState<{ ui: typeof import('./TripDialog'); items: Climb[] }>()
  const [failed, fail] = useState(false)
  const download = useDownload(selectionOf(items.map((c) => c.id)))
  async function check() {
    try {
      setOpen({ ui: await import('./TripDialog'), items })
    } catch {
      fail(true)
    }
  }
  if (!items.length) return null
  const progress = download && progressOf(download)
  const stopped = download && !progress && !trip
  const state = quiet ? '' : progress || (stopped ? 'Download stopped' : '')
  const label = failed
    ? 'Retry offline check'
    : custom
      ? custom + (state && ' · ' + state)
      : state
        ? state + (stopped ? ' · Resume' : '')
        : 'Get ready offline'
  const action = progress || (trip?.ready && !trip.expired) ? 'Review' : 'Resume'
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
        {!quiet && <ArrowDownToLine size={18} />}
        {compact
          ? failed
            ? 'Retry'
            : progress
              ? progress.split(' ')[1]
              : stopped
                ? 'Resume'
                : 'Offline'
          : failed || !trip
            ? label
            : action}
      </button>
      {open && <open.ui.TripDialog items={open.items} close={() => setOpen(undefined)} />}
    </>
  )
}

/** A trip on this device. A running download shows how far it is, and can be opened to pause it. */
function TripState({ trip: t }: { trip: Trip }) {
  const download = useDownload(selectionOf(t.ids))
  const progress = download && progressOf(download)
  return t.legacy
    ? 'Earlier download'
    : progress ||
        (t.expired ? 'Refresh forecast' : t.ready ? date(t.time) : 'Paused') +
          ' · About ' +
          sizeLabel(t.bytes)
}

/** @param inside In a checklist, which can remove trips but doesn't open another one. */
export function Storage({ inside }: { inside?: boolean }) {
  const trips = useTrips()
  const busy = useRunning() > 0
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
        const items = !inside && !t.legacy ? climbs.filter((c) => t.ids.includes(c.id)) : []
        return (
          <div key={t.key}>
            <span>
              {title}
              <small>
                <TripState trip={t} />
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
