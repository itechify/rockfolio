import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownToLine,
  BookOpen,
  Check,
  CircleCheck,
  CloudSun,
  Footprints,
  Images,
  Map,
  X,
} from 'lucide-react'
import { featuredPhotos } from './area'
import { channel, climbs, type Climb } from './catalog'
import { downloadTrip, inspect, type Check as Inventory } from './downloadTrip'
import { useOnline } from './here'
import { canKeep, useTrips } from './offline'
import { sizeLabel, Storage } from './Offline'
import { estimate } from './trip'
import './trip.css'

function Checklist({ check, busy }: { check: Inventory; busy: boolean }) {
  const { plan, have, catalog, weather } = check
  const rows = [
    { icon: Images, title: 'Climb photos', detail: 'List and session views', files: plan.photos },
    {
      icon: Map,
      title: 'Walking map',
      detail: 'Roads and terrain',
      files: [...plan.map, ...plan.approach],
    },
    { icon: Footprints, title: 'Approach', detail: 'Trails and mapped parking', files: plan.approach },
    {
      icon: CloudSun,
      title: 'Weekend forecast',
      detail: (plan.weather.every((name) => weather.has(name)) && check.weekend) || 'Weather snapshot',
      files: plan.weather,
      stored: weather,
    },
    {
      icon: BookOpen,
      title: 'Climb catalog',
      detail: channel.name,
      files: ['catalog'],
      stored: new Set(catalog ? ['catalog'] : []),
    },
  ]
  return (
    <ul>
      {rows.map(({ icon: Icon, title, detail, files, stored = have }) => {
        const total = files.length
        const count = files.filter((file) => stored.has(file)).length
        const ready = count === total
        return (
          <li key={title}>
            <Icon size={21} />
            <div>
              <strong>{title}</strong>
              <small>{total ? detail : 'No location data'}</small>
            </div>
            <span className={ready ? 'available' : ''}>
              {!total ? (
                'Unavailable'
              ) : ready ? (
                <>
                  <CircleCheck size={16} />
                  Ready
                </>
              ) : busy ? (
                'Downloading'
              ) : (
                'Missing · ' + (total - count)
              )}
            </span>
            {!!total && <progress aria-label={title} max={total} value={count} />}
          </li>
        )
      })}
    </ul>
  )
}

export function useTrip(items: Climb[], forecastTime?: number) {
  const [check, setCheck] = useState<Inventory>()
  const [message, say] = useState('')
  const [control, setControl] = useState<AbortController>()
  const busy = !!control
  const trips = useTrips()
  const online = useOnline()
  const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
  useEffect(() => () => control?.abort(), [control])
  useEffect(() => {
    if (control) return
    let current = true
    function read() {
      inspect(items)
        .then((value) => {
          if (current) setCheck(value)
        })
        .catch(() => {
          if (current) {
            setCheck(undefined)
            say('Can’t check storage on this device.')
          }
        })
    }
    read()
    navigator.serviceWorker?.addEventListener('controllerchange', read)
    return () => {
      current = false
      navigator.serviceWorker?.removeEventListener('controllerchange', read)
    }
  }, [items, control, trips, online, forecastTime])
  async function start() {
    const next = new AbortController()
    setControl(next)
    say('')
    try {
      navigator.storage?.persist?.().catch(() => {})
      await downloadTrip(items, next.signal, setCheck)
    } catch (e) {
      if (!next.signal.aborted)
        say(
          e instanceof DOMException && e.name === 'QuotaExceededError'
            ? 'Not enough space. Remove an offline trip or free up storage and try again.'
            : 'Download interrupted. Check your connection and resume here.',
        )
    } finally {
      if (next.signal.aborted) say('Paused. Resume here to finish what’s missing.')
      setControl(undefined)
    }
  }
  function reset() {
    setCheck(undefined)
    say('')
  }
  return { check, message, control, busy, online, saver, start, reset }
}

export function TripDialog({
  items: selected,
  allAreas,
  close,
}: {
  items: Climb[]
  allAreas?: Climb[]
  close: () => void
}) {
  const [includeAll, setIncludeAll] = useState(false)
  const items = includeAll && allAreas ? allAreas : selected
  const ref = useRef<HTMLDialogElement>(null)
  const { check, message, control, busy, online, saver, start, reset } = useTrip(items)
  const photos = useMemo(() => featuredPhotos(items), [items])
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  const exit = () => {
    control?.abort()
    close()
  }
  const ready = check && check.status !== 'missing'
  // Say when a download starts and ends, without reading every file out.
  const [began, setBegan] = useState(false)
  useEffect(() => {
    if (busy) setBegan(true)
  }, [busy])
  const cached = check?.status === 'cached'
  const separate = ready && (cached || !check.independent)
  const names = check?.plan.names ?? []
  const fullArea =
    names.length === 1 && items.length === climbs.filter((c) => c.area === names[0]).length
  const size = check && estimate(check.plan.files, check.have)
  const warning = !canKeep
    ? 'Offline downloads aren’t available in this browser or preview.'
    : !check?.catalog
      ? 'Waiting for the offline catalog. Reload if it doesn’t finish.'
      : !online
        ? 'Reconnect to download missing items.'
        : saver
          ? 'Data Saver is on. Use Wi-Fi to avoid mobile data charges.'
          : ''
  return createPortal(
    <dialog
      className="trip"
      ref={ref}
      aria-labelledby="trip-title"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        exit()
      }}
    >
      <div className="trip-top">
        <h2 id="trip-title">
          {cached ? 'Browsing cache only' : ready ? 'Ready offline' : 'Ready for the trip?'}
        </h2>
        <button aria-label="Close offline checklist" onClick={exit}>
          <X size={21} />
        </button>
      </div>
      {allAreas && (
        <label className="trip-all">
          <input
            type="checkbox"
            checked={includeAll}
            disabled={busy}
            onChange={(e) => {
              reset()
              setIncludeAll(e.target.checked)
            }}
          />
          Include all areas · {allAreas.length} climbs to do
        </label>
      )}
      {check && (
        <>
          <p className="trip-place">
            {names.length === 1 ? names[0] : names.length + ' areas'} ·{' '}
            {fullArea
              ? 'All ' + items.length + (items.length === 1 ? ' climb' : ' climbs')
              : names.length === 1
                ? (items.length === 1 ? '1 climb' : items.length) + ' on this walk'
                : items.length + ' climbs'}
          </p>
          <div className="trip-photos">
            {photos.map((c) => (
              <img key={c.id} alt="" src={c.small} style={{ objectPosition: c.crop }} />
            ))}
          </div>
          <Checklist check={check} busy={busy} />
          <p>
            The walking map includes extra detail where you’ve browsed. YouTube videos need a signal.
          </p>
          <Storage busy={busy} />
        </>
      )}
      <div className="trip-bottom">
        <p className="sr" role="status">
          {busy ? 'Downloading for offline' : began && ready ? 'Ready offline' : ''}
        </p>
        {ready && !busy && separate && (
          <p className="trip-source" role="status">
            {cached
              ? 'Cached from browsing. Your browser may clear these files.'
              : check.owner
                ? 'Covered by your ' + check.owner.names.join(', ') + ' trip.'
                : 'Covered by your offline trips.'}
          </p>
        )}
        {message && (!ready || separate) && <p role="alert">{message}</p>}
        {!ready && !busy && warning && <p role="status">{warning}</p>}
        {separate && !busy && (
          <button className="keep-separate" onClick={start}>
            <ArrowDownToLine size={18} />
            {cached ? 'Keep for offline' : 'Keep as a separate trip'}
          </button>
        )}
        {ready && !busy ? (
          <button onClick={exit}>
            <Check size={18} />
            Done
          </button>
        ) : control ? (
          <button onClick={() => control.abort()}>
            Cancel download · {check?.plan.files.filter((key) => check.pinned.has(key)).length} /{' '}
            {check?.plan.files.length}
          </button>
        ) : (
          <button onClick={start} disabled={!online || !check?.catalog}>
            <ArrowDownToLine size={18} />
            {check?.started ? 'Resume download' : 'Download for offline'}
            {size ? ' · about ' + sizeLabel(size) : ''}
          </button>
        )}
        {!ready && canKeep && typeof navigator.storage?.persist === 'function' && (
          <p>We’ll ask your browser to keep this trip even when space runs low.</p>
        )}
      </div>
    </dialog>,
    document.body,
  )
}
