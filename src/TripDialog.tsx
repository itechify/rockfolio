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
import { inspect, startTrip, type Check as Inventory } from './downloadTrip'
import { useForecast } from './forecast'
import { useOnline } from './here'
import { canKeep, selectionOf, setDownload, useDownload, useTrips } from './offline'
import { sizeLabel, Storage } from './Offline'
import { estimate } from './trip'
import { useBack } from './useBack'
import './trip.css'

function Checklist({ check, busy }: { check: Inventory; busy: boolean }) {
  const { plan, have, catalog, weather } = check
  const rows = [
    { icon: Images, title: 'Climb photos', detail: 'List and climb views', files: plan.photos },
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
      absent: 'Not up to date',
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
      {rows.map(({ icon: Icon, title, detail, files, stored = have, absent }) => {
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
                (absent ?? 'Missing · ' + (total - count))
              )}
            </span>
            {!!total && <progress aria-label={title} max={total} value={count} />}
          </li>
        )
      })}
    </ul>
  )
}

export const queued = 'Starts when the other download finishes. Keep Rockfolio open until then.'
export const goesOn =
  'Close this and keep browsing if you like. Leaving Rockfolio or switching channels pauses it.'

export function useTrip(items: Climb[], forecastTime?: number) {
  const [check, setCheck] = useState<Inventory>()
  const [problem, say] = useState('')
  const key = selectionOf(items.map((c) => c.id))
  const download = useDownload(key)
  const control = download?.control
  const busy = !!control
  const trips = useTrips()
  const online = useOnline()
  const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
  useEffect(() => {
    if (download?.check) setCheck(download.check)
  }, [download?.check])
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
  return {
    check,
    message: download?.message || problem,
    control,
    waiting: !!download?.waiting,
    busy,
    online,
    saver,
    start: () => void startTrip(items),
    /** Closes the checklist. A running download goes on, and what it said once it stopped is read. */
    leave() {
      if (!busy) setDownload(key)
    },
  }
}

export function TripDialog({ items, close }: { items: Climb[]; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // The same reading as everywhere else, so one the download couldn't get is asked for again here.
  const { reading } = useForecast(true)
  const { check, message, control, waiting, busy, online, saver, start, leave } = useTrip(
    items,
    reading?.time,
  )
  const photos = useMemo(() => featuredPhotos(items), [items])
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  const exit = () => {
    leave()
    close()
  }
  useBack(exit)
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
    : check && !check.catalog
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
          <Storage inside />
        </>
      )}
      <div className="trip-bottom">
        <p className="sr" role="status">
          {waiting ? queued : busy ? 'Downloading for offline' : began && ready ? 'Ready offline' : ''}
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
            {waiting ? (
              'Cancel download'
            ) : (
              <>
                Pause download · {check?.plan.files.filter((key) => check.pinned.has(key)).length} /{' '}
                {check?.plan.files.length}
              </>
            )}
          </button>
        ) : (
          <button onClick={start} disabled={!online || !check?.catalog}>
            <ArrowDownToLine size={18} />
            {check?.started ? 'Resume download' : 'Download for offline'}
            {size ? ' · about ' + sizeLabel(size) : ''}
          </button>
        )}
        {busy && <p>{waiting ? queued : goesOn}</p>}
        {!ready && !busy && canKeep && typeof navigator.storage?.persist === 'function' && (
          <p>We’ll ask your browser to keep this trip even when space runs low.</p>
        )}
      </div>
    </dialog>,
    document.body,
  )
}
