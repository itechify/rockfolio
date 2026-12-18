import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Copy,
  Info,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react'
import type { Outing } from './DepartureButton'
import {
  accessCheck,
  checklist,
  downloadCheck,
  groupCheck,
  parkingCheck,
  weatherCheck,
  type Item,
} from './departure'
import { channel } from './catalog'
import { groupLink, linkStatus, shareGroup } from './groupLink'
import { nextSaturday, refreshForecast, useForecast, weekend } from './forecast'
import { dateLabel, nextDate, useOutingDate } from './outingDate'
import { canKeep } from './offline'
import { Prepare, sizeLabel } from './Offline'
import { land } from './season'
import { sharesNatively } from './share'
import { trailFinder } from './trails'
import { useBack } from './useBack'
import { useTrails } from './useTrails'
import { goesOn, queued, useTrip } from './TripDialog'
import './departure.css'

function Row({ item, children }: { item: Item; children?: ReactNode }) {
  const Icon = item.note
    ? Info
    : item.issue === null
      ? CircleMinus
      : item.issue
        ? CircleAlert
        : CircleCheck
  return (
    <li>
      <Icon size={19} aria-hidden="true" />
      <div>
        <div className="departure-label">
          <h3>{item.title}</h3>
          <span>{item.note ?? (item.issue === null ? 'Not applicable' : item.issue || 'Ready')}</span>
        </div>
        <p>{item.detail}</p>
        {children}
      </div>
    </li>
  )
}

const temporary = new Map<string, boolean>()
function acknowledged(key: string) {
  try {
    return temporary.get(key) ?? localStorage.getItem(key) === '1'
  } catch {
    return temporary.get(key) ?? false
  }
}

export function Departure({
  items: list,
  entire,
  group,
  stops,
  meet = 1,
  date: planned,
  close,
}: Outing & {
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const area = list[0].area
  const { reading, forecasts, fell, timing, partial, pending } = useForecast(true)
  const { check, online, start, control, waiting, message, saver, leave } = useTrip(list, reading?.time)
  const trails = useTrails([area])
  const stop = stops?.[meet - 1]
  const parking = useMemo(() => {
    const anchors = stops?.map((s) => list.find((c) => c.id === (s.anchor ?? s.ids[0]))!)
    return parkingCheck(anchors ?? list, trailFinder(trails), meet > 1 ? anchors?.[meet - 1] : undefined)
  }, [list, stops, meet, trails])
  const { first, date, select } = useOutingDate(
    area,
    // A guide opened from the comparison is about the same weekend.
    planned ??
      (history.state?.fromComparison
        ? (weekend(forecasts?.[area] ?? [])[0]?.date ?? nextSaturday())
        : undefined),
  )
  const [now, tick] = useState(Date.now)
  const [, redraw] = useState(0)
  const checkAccess = (confirmed: boolean) => accessCheck(area, confirmed, date, parking.places)
  const key = 'rockfolio:access:' + area + ':' + date + ':' + checkAccess(false).action
  const confirmed = acknowledged(key)
  const access = checkAccess(confirmed)
  const offline = downloadCheck(check, waiting ? 'Waiting' : control ? 'Downloading' : '')
  const weather = weatherCheck(
    area,
    date,
    forecasts?.[area],
    fell[area],
    reading ? Math.max(0, now - reading.time) : undefined,
    partial?.has(area),
    online,
    timing?.[area]?.last,
  )
  const url = group && stop ? groupLink(area, group, meet) : ''
  const meeting = 'Meet at stop ' + meet + ' · ' + stop?.name
  const partners = url ? groupCheck(meeting, linkStatus(url, date), history.state?.fromGuide) : undefined
  const place = area + ' · ' + list.length + (list.length === 1 ? ' climb' : ' climbs')
  const { summary, text } = checklist(place + ' · ' + dateLabel(date) + ' · ' + channel.name, [
    access,
    offline,
    parking,
    weather,
    ...(partners ? [partners] : []),
  ])
  const [refreshing, refresh] = useState(false)
  const [failed, fail] = useState(false)
  const [copied, copy] = useState('')
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 60000)
    const update = () => redraw((n) => n + 1)
    window.addEventListener('storage', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('storage', update)
    }
  }, [])
  function confirm() {
    try {
      if (confirmed) localStorage.removeItem(key)
      else localStorage.setItem(key, '1')
      temporary.delete(key)
    } catch {
      temporary.set(key, !confirmed)
    }
    redraw((n) => n + 1)
  }
  async function update() {
    refresh(true)
    fail(false)
    try {
      await refreshForecast()
      tick(Date.now())
    } catch {
      fail(true)
    } finally {
      refresh(false)
    }
  }
  async function send() {
    if (!(await shareGroup(url, meeting, date, dateLabel(date) + ' · ' + meeting)))
      prompt('Copy this link', url)
    redraw((n) => n + 1)
  }
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text)
      copy(text)
    } catch {
      prompt('Copy checklist', text)
    }
  }
  function exit() {
    leave()
    copy('')
    close()
  }
  useBack(exit)
  return createPortal(
    <dialog
      className="departure"
      ref={ref}
      aria-labelledby="departure-title"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        exit()
      }}
    >
      <div className="departure-heading">
        <h2 id="departure-title">Before you leave</h2>
        <button aria-label="Close checklist" onClick={exit}>
          <X size={21} />
        </button>
      </div>
      <div className="departure-place">
        <b>{place}</b>
        <select aria-label="Plan date" value={date} onChange={(e) => select(e.target.value)}>
          {Array.from({ length: 8 }, (_, i) => nextDate(first, i)).map((d) => (
            <option key={d} value={d}>
              {dateLabel(d)}
            </option>
          ))}
        </select>
      </div>
      <p role="status" className="departure-summary">
        {summary}
      </p>
      {!online && (
        <p className="departure-signal">Offline · Downloads, links and updates need a signal.</p>
      )}
      <ul>
        <Row item={access}>
          <div className="departure-actions">
            {access.issue !== null && (
              <button className="secondary" aria-pressed={confirmed} onClick={confirm}>
                {confirmed && <Check size={16} />} {access.action}
              </button>
            )}
            {access.link && (
              <a href={access.link} target="_blank" rel="noreferrer">
                Access details <ArrowUpRight size={15} />
              </a>
            )}
          </div>
          {temporary.has(key) && <p>Saved in this tab only.</p>}
          {land[area]?.restricted && <p>Confirm current restrictions with {land[area].manager}.</p>}
        </Row>
        <Row item={offline}>
          {offline.issue && (
            <>
              {control ? (
                <button className="secondary" onClick={() => control.abort()}>
                  {waiting ? (
                    'Cancel download'
                  ) : (
                    <>
                      Pause download · {check?.plan.files.filter((f) => check.pinned.has(f)).length} /{' '}
                      {check?.plan.files.length}
                    </>
                  )}
                </button>
              ) : (
                <button className="secondary" disabled={!online || !check?.catalog} onClick={start}>
                  <ArrowDownToLine size={16} /> {offline.action ?? 'Download for offline'}
                  {offline.bytes ? ' · ~' + sizeLabel(offline.bytes) : ''}
                </button>
              )}
              {control && <p>{waiting ? queued : goesOn}</p>}
              {message && <p role="alert">{message}</p>}
              {!canKeep ? (
                <p>Offline downloads aren’t available in this browser or preview.</p>
              ) : online && check && !check.catalog ? (
                <p>Waiting for the offline catalog. Reload if it doesn’t finish.</p>
              ) : (
                saver && <p>Data Saver is on. Use Wi-Fi to avoid mobile data charges.</p>
              )}
            </>
          )}
          <div className="departure-actions">
            <Prepare items={list} label="What’s included" quiet />
            {entire && entire.length > list.length && (
              <Prepare
                items={entire}
                label={'Entire ' + area + ' · ' + entire.length}
                disabled={!!control}
              />
            )}
          </div>
        </Row>
        <Row item={parking}>
          {parking.link && (
            <a href={parking.link} target="_blank" rel="noreferrer">
              Open in maps <ArrowUpRight size={15} />
            </a>
          )}
        </Row>
        <Row item={weather}>
          <div className="departure-actions">
            <button onClick={update} disabled={!online || pending || refreshing || !!control}>
              <RefreshCw size={15} />
              {pending || refreshing ? 'Checking…' : 'Refresh forecast'}
            </button>
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo <ArrowUpRight size={15} />
            </a>
          </div>
          {failed && <p role="alert">Couldn’t refresh. Check your connection.</p>}
        </Row>
        {partners && (
          <Row item={partners}>
            <button className="secondary" onClick={send}>
              <Share2 size={16} />
              {sharesNatively() ? 'Share plan link' : 'Copy plan link'} · {dateLabel(date)}
            </button>
          </Row>
        )}
      </ul>
      <div className="departure-footer">
        <button className="secondary" onClick={copyText} aria-live="polite">
          {copied === text ? (
            <>
              <Check size={17} />
              Checklist copied
            </>
          ) : (
            <>
              <Copy size={17} />
              Copy checklist
            </>
          )}
        </button>
        <button className="primary" onClick={exit}>
          Done
        </button>
      </div>
    </dialog>,
    document.body,
  )
}
