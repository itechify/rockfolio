import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CarFront, ChevronRight, LocateFixed, Map as MapIcon, X } from 'lucide-react'
import {
  Map as GLMap,
  LngLatBounds,
  ScaleControl,
  MercatorCoordinate,
  type GeoJSONSource,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Climb, Point } from './catalog'
import { arrange, distanceLabel, distance } from './geo'
import { groundOf, placeSign, placeScale } from './ground'
import { metric, type useHere } from './here'
import type { Session } from './session'
import { nextStops } from './sessionStops'
import { mapStyle } from './style'
import { trailFinder } from './trails'
import { useTrails } from './useTrails'
import { OfflinePoster } from './ui'
import './pocketTopo.css'

type Position = { here: Point | null; accuracy: number }
type Stops = ReturnType<typeof nextStops>

function MapSheet({
  stops,
  here,
  accuracy,
  choose,
}: Position & { stops: Stops; choose: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<GLMap>()
  const [error, fail] = useState(false)
  const [, redraw] = useState(0)
  const area = stops[0].c.area
  useEffect(() => {
    let m: GLMap
    try {
      m = new GLMap({
        container: ref.current!,
        interactive: false,
        style: mapStyle(false, false, { type: 'FeatureCollection', features: [] }, true),
        center: stops.find(({ c }) => c.point)!.c.point!,
        zoom: 15,
        attributionControl: { compact: true },
      })
    } catch {
      fail(true)
      return
    }
    m.addControl(new ScaleControl({ unit: metric ? 'metric' : 'imperial' }))
    m.on('styleimagemissing', ({ id }) => {
      const sign = placeSign(id)
      if (sign && !m.hasImage(id)) m.addImage(id, sign, { pixelRatio: placeScale })
    })
    let closed = false
    m.once('load', () => {
      const credit = m.getContainer().querySelector('details')
      if (credit) {
        credit.open = false
        credit.classList.remove('maplibregl-compact-show')
      }
    })
    m.once('style.load', async () => {
      const data = await groundOf([area])
      if (!closed) m.getSource<GeoJSONSource>('ground')?.setData(data)
    })
    setMap(m)
    return () => {
      closed = true
      m.remove()
    }
  }, [area])

  const mapped = stops.flatMap(({ c, number }) =>
    c.point ? [{ label: String(number), items: [c], point: c.point, vague: !c.precise }] : [],
  )
  // Don't shrink the whole topo around a stale fix miles from the crag.
  const near = here && mapped.some(({ point }) => distance(here, point) < 2000)
  useLayoutEffect(() => {
    if (!map) return
    const bounds = new LngLatBounds()
    for (const { c, trail } of stops) {
      if (c.point) bounds.extend(c.point)
      for (const p of trail ?? []) bounds.extend(p)
    }
    if (near) bounds.extend(here!)
    const fit = () => {
      map.resize()
      map.fitBounds(bounds, {
        padding: 70,
        maxZoom: mapped.every((m) => m.vague) ? 13 : 17,
        duration: 0,
      })
      redraw((n) => n + 1)
    }
    const resize = new ResizeObserver(fit)
    resize.observe(ref.current!)
    fit()
    return () => resize.disconnect()
  }, [map, stops, here])
  if (error) return <p role="status">Map unavailable on this device.</p>
  const position = map && here && near && map.project(here)
  // Let colocated photos fan out toward the inside of the sheet, away from the map controls.
  const width = ref.current?.clientWidth ?? 0
  const height = ref.current?.clientHeight ?? 0
  const edges = [
    { left: -1000, right: 6, top: 0, bottom: height },
    { left: width - 6, right: width + 1000, top: 0, bottom: height },
    { left: 0, right: width, top: -1000, bottom: 14 },
    { left: 0, right: width, top: height - 8, bottom: height + 1000 },
  ]
  if (position)
    edges.push({
      left: position.x - 12,
      right: position.x + 12,
      top: position.y - 12,
      bottom: position.y + 12,
    })
  const pins = map
    ? arrange(
        mapped,
        (p) => map.project(p),
        map.getZoom(),
        true,
        () => 0,
        edges,
      )
    : []
  const path =
    map &&
    stops
      .flatMap(
        ({ trail }) =>
          trail?.map((p, i) => {
            const { x, y } = map.project(p)
            return (i ? 'L' : 'M') + x + ' ' + y
          }) ?? [],
      )
      .join('')
  const radius =
    map && here
      ? accuracy *
        MercatorCoordinate.fromLngLat(here).meterInMercatorCoordinateUnits() *
        512 *
        2 ** map.getZoom()
      : 0
  return (
    <div className="topo-map">
      <div ref={ref} />
      <svg aria-hidden="true" className="way">
        {path && (
          <>
            <path className="edge" d={path} />
            <path d={path} />
          </>
        )}
        {pins.map(({ label, x, y, left, top, vague }) => (
          <g key={label}>
            {vague && <circle className="topo-estimate" cx={x} cy={y} r={52} />}
            {(left !== x || top !== y) && (
              <line x1={x} y1={y} x2={left} y2={top} stroke="currentColor" />
            )}
          </g>
        ))}
        {position && <circle className="topo-accuracy" cx={position.x} cy={position.y} r={radius} />}
      </svg>
      {position && (
        <span
          className="here"
          aria-label="Last known position"
          style={{ left: position.x, top: position.y }}
        />
      )}
      {pins.map(({ label, items: [c], left, top, vague }) => (
        <button
          aria-label={'Go to stop ' + label + ', ' + c.name}
          onClick={() => choose(c.id)}
          className="topo-pin"
          data-current={c === stops[0].c}
          data-vague={vague}
          key={label}
          style={{ left, top }}
        >
          <OfflinePoster climb={c} alt="" />
          <b>{label}</b>
        </button>
      ))}
    </div>
  )
}

export default function PocketTopo({
  items,
  current,
  itinerary,
  position,
  close,
  choose,
}: {
  position: ReturnType<typeof useHere>
  items: Climb[]
  current: string
  itinerary?: Session['stops']
  close: () => void
  choose: (id: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { here, accuracy, problem, locating, locate } = position
  const area = items[0].area
  const trails = useTrails([area])
  const stops = useMemo(
    () => nextStops(items, current, trailFinder(trails), itinerary),
    [items, current, trails, itinerary],
  )
  const known = stops.flatMap(({ c }) => (c.point ? [c.point] : []))
  const far = here && known.every((p) => distance(here, p) >= 2000)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="pocket-topo"
      aria-label="Pocket topo"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="session-bar">
        <span>
          <MapIcon size={20} />
          {area}
        </span>
        <button aria-label="Close pocket topo" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {known.length > 0 && (
        <>
          <MapSheet {...{ stops, here, accuracy, choose }} />
          <div className="topo-key">
            <span>
              {stops.some((s) => s.trail) ? (
                <>
                  <i />
                  Mapped trail
                </>
              ) : stops.some((s) => s.drive) ? (
                <>
                  <CarFront size={17} /> Drive between stops
                </>
              ) : stops.length === 1 ? (
                'Last stop'
              ) : stops.slice(1).every((s) => s.meters === 0) ? (
                'Same spot'
              ) : (
                'No mapped connection'
              )}
            </span>
            <button className={here ? 'located' : ''} disabled={locating} onClick={() => locate()}>
              <LocateFixed size={17} />
              {locating
                ? 'Locating…'
                : far
                  ? 'Off map · Refresh'
                  : here
                    ? 'Last fix · Refresh'
                    : 'Locate me'}
            </button>
          </div>
          {problem && <p role="status">{problem}</p>}
        </>
      )}
      {stops.map(({ c, number, stop, name, drive, meters }, i) => (
        <button
          className="topo-stop"
          aria-current={i === 0 ? 'step' : undefined}
          key={c.id}
          onClick={() => choose(c.id)}
        >
          <b>
            <span className="sr">Climb </span>
            {number}
          </b>
          <OfflinePoster climb={c} alt="" />
          <span>
            <strong>{c.name}</strong>
            {stop && (
              <small>
                Stop {stop} · {name}
              </small>
            )}
            {drive ? (
              <small className="topo-drive">
                {drive.back !== undefined && (
                  <>
                    Back to the car · {distanceLabel(drive.back, metric)}
                    <br />
                  </>
                )}
                <span>
                  Drive to {drive.parking === null ? 'the next stop' : drive.parking || 'mapped parking'}
                </span>
                <br />
                {drive.approach !== undefined
                  ? distanceLabel(drive.approach, metric) + ' from parking'
                  : 'No parking mapped nearby'}
              </small>
            ) : (
              (!stop || i > 0 || !c.precise || !c.point) && (
                <small>
                  {i === 0 ? 'Now' : i === 1 ? 'Next' : 'Then'} ·{' '}
                  {!c.point
                    ? 'Location unknown'
                    : !c.precise
                      ? 'Approximate area'
                      : meters === 0
                        ? 'Same spot'
                        : meters
                          ? distanceLabel(meters, metric)
                          : c.crag || c.sector || c.area}
                </small>
              )
            )}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </dialog>
  )
}
