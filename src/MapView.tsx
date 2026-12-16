import { useEffect, useMemo, useRef, useState } from 'react'
import { Map as GLMap, AttributionControl, LngLatBounds, type GeoJSONSource } from 'maplibre-gl'
import {
  Maximize,
  Minimize,
  Plus,
  Minus,
  Focus,
  LocateFixed,
  Layers,
  Globe2,
  ChevronDown,
  Check,
  RotateCcw,
  RotateCw,
  Search,
} from 'lucide-react'
import 'maplibre-gl/dist/maplibre-gl.css'
import { groundOf, placeScale, placeSign, type Ground } from './ground'
import { useOnline } from './here'
import { PlaceCard, type Place } from './PlaceCard'
import { mapStyle, relief } from './style'
import { channel, climbs, areaInfo, otherBeta, type Climb, type Point } from './catalog'
import { clusters, arrange, distance, mapRegion, type Box, type Cluster, type Walk } from './geo'

type Props = {
  home: number
  paired: boolean
  searchView: (box: Box) => void
  /** Show exactly this part of the map. */
  box: Box | null
  here: Point | null
  findMe: (then: (point: Point) => void) => void
  locating: boolean
  items: Climb[]
  hovered: string
  setHover: (id: string) => void
  select: (group: Cluster, zoom: number) => void
  focus: Climb[] | null
  /** Areas to show trails and parking around. */
  grounds: string[]
  /** A list in walking order, to draw the way from climb to climb. */
  walk: Walk | null
  wide: boolean
  expand: () => void
  say: (text: string) => void
}
const places = [
  'Southwest',
  'NorCal & Sierra',
  'Colorado',
  'Southeast',
  'Hawaii',
  'Pacific Northwest',
  'Europe',
  'World',
].filter((p) => p === 'World' || climbs.some((c) => c.point && mapRegion(c) === p))
function inRegion(c: Climb, place: string) {
  return c.point && (place === 'World' || mapRegion(c) === place)
}
function fit(map: GLMap, items: Climb[], from?: Point) {
  const bounds = new LngLatBounds()
  if (from) bounds.extend(from)
  for (const item of items) if (item.point) bounds.extend(item.point)
  if (bounds.isEmpty()) return
  const { clientHeight: h, clientWidth: w } = map.getContainer()
  const inset = Math.min(110, w * 0.21, h * 0.24)
  // Labels hang below their pins, so keep the lowest ones clear of the buttons on small maps.
  const below = w < 650 ? Math.min(inset + 34, h * 0.34) : inset
  map.fitBounds(bounds, {
    padding: { top: inset, right: inset, bottom: below, left: inset },
    maxZoom: items.some((i) => i.precise) ? 16 : 12,
    duration: 650,
  })
}
function southwest(map: GLMap, instant = false) {
  const { clientHeight: h, clientWidth: w } = map.getContainer()
  const mobile = w < 650
  const wider = channel.key === 'jaredsartini'
  const zoom = Math.log2(
    mobile ? Math.min(h / 14.6, w / (wider ? 15.2 : 12.5)) : Math.min(h / 11.6, w / 10.8),
  )
  map.easeTo({
    zoom: Math.max(4, zoom),
    center: mobile ? (wider ? [-115.8, 35.95] : [-116.08, 35.1]) : [-116.9, 35.03],
    duration: instant ? 0 : 600,
  })
}
/** The ways on foot and by car through a walk's climbs. A drive starts a new way on foot. */
function waysOf({ list, start, legs }: Walk) {
  const walks: Point[][] = [start?.parking ? [start.at] : []]
  const drives: Point[][] = []
  for (const c of list) {
    if (!c.precise || !c.point) break
    const { drive, meters } = legs.get(c.id) ?? {}
    if (drive) {
      if (drive.from) drives.push([drive.from, drive.to])
      walks.push(meters === undefined ? [] : [drive.to])
    }
    walks.at(-1)!.push(c.point)
  }
  return { walks, drives }
}
/** Lines in pixels. Parts far out of view are skipped, as 3D bends them. */
function path(lines: Point[][], map: GLMap) {
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  const steps = lines.map((line) => {
    let drawing = false
    return line.map((stop) => {
      const { x, y } = map.project(stop)
      const near = x > -w && x < 2 * w && y > -h && y < 2 * h
      const step = near ? (drawing ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1) : ''
      drawing = near
      return step
    })
  })
  return steps.flat().join('')
}
export function MapView({
  home,
  paired,
  searchView,
  box,
  here,
  findMe,
  locating,
  items,
  hovered,
  setHover,
  select,
  focus,
  grounds,
  walk,
  wide,
  expand,
  say,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<GLMap | null>(null)
  const searched = useRef('')
  const [, tick] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [tilted, setTilted] = useState(false)
  const [satellite, setSatellite] = useState(false)
  const [ground, setGround] = useState<Ground>({ type: 'FeatureCollection', features: [] })
  // The satellite view has no names of its own, and neither does a map that can't load.
  const online = useOnline()
  const named = satellite || !online
  const [region, setRegion] = useState('Southwest')
  const [moved, setMoved] = useState(false)
  const [menu, setMenu] = useState(false)
  /** The sign whose name is shown. */
  const [place, setPlace] = useState<Place | null>(null)
  const regionButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let m: GLMap
    try {
      m = new GLMap({
        container: container.current!,
        style: mapStyle(false, false, ground, named),
        center: [-116.9, 35],
        zoom: 6,
        // Far enough out for a phone to show climbs on two continents.
        minZoom: 0,
        maxZoom: 18,
        attributionControl: false,
        renderWorldCopies: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
    } catch {
      setError(true)
      return
    }
    map.current = m
    m.touchZoomRotate.disableRotation()
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    southwest(m, true)
    m.on('styleimagemissing', ({ id }) => {
      const sign = placeSign(id)
      if (sign && !m.hasImage(id)) m.addImage(id, sign, { pixelRatio: placeScale })
    })
    const draw = () => tick((k) => k + 1)
    m.on('move', draw)
    m.on('idle', draw)
    // In 3D the camera has to rise with the ground. The library misses ground that loads after a move.
    const rise = () => {
      const ground = m.isMoving() ? null : m.queryTerrainElevation(m.getCenter())
      if (ground !== null && Math.abs(ground - m.getCenterElevation()) > 1)
        m.setCenterElevation(ground, { rise: true })
    }
    m.on('moveend', rise)
    m.on('sourcedata', ({ sourceId }) => sourceId === relief.source && rise())
    m.on('resize', draw)
    m.on('movestart', (e) => 'rise' in e || setMenu(false))
    // Signs are small, so a finger only has to land close to one.
    const signAt = ({ x, y }: { x: number; y: number }, reach: number) => {
      if (!m.getLayer('ground-places')) return
      const box: [[number, number], [number, number]] = [
        [x - reach, y - reach],
        [x + reach, y + reach],
      ]
      return m.queryRenderedFeatures(box, { layers: ['ground-places'] })[0]
    }
    m.on('click', ({ point }) => {
      const sign = signAt(point, 12)
      if (sign?.geometry.type !== 'Point') return setPlace(null)
      const { kind, name } = sign.properties
      setPlace({ at: sign.geometry.coordinates as Point, kind, name })
    })
    m.on('mousemove', ({ point }) => {
      m.getCanvas().style.cursor = signAt(point, 3) ? 'pointer' : ''
    })
    m.on('dragstart', () => setRegion('Regions'))
    m.on('moveend', (event) => {
      if (event.originalEvent) setMoved(true)
    })
    m.once('style.load', () => setLoaded(true))
    m.once('load', () => {
      if (m.getContainer().clientWidth < 650) {
        const credit = m.getContainer().querySelector('details')
        if (credit) {
          credit.open = false
          credit.classList.remove('maplibregl-compact-show')
        }
      }
    })
    m.on('error', (e) => {
      if (
        'sourceId' in e &&
        e.sourceId === 'earth' &&
        !m.isSourceLoaded('earth') &&
        !m.getSource('earth')?.loaded()
      )
        setError(true)
    })
    const observer = new ResizeObserver(() => {
      const frame = m.getContainer()
      if (!frame.clientHeight || !frame.clientWidth) return
      m.resize()
    })
    observer.observe(container.current!)
    draw()
    return () => {
      observer.disconnect()
      m.remove()
      map.current = null
    }
  }, [reload])
  /** Where the car is, for a list in walking order. */
  const parked = walk?.start?.parking ? walk.start.at : undefined
  useEffect(() => {
    if (!map.current) return
    setMoved(false)
    setPlace(null)
    // The list can take its place back in the same moment, which leaves less of the map.
    map.current.resize()
    if (box) {
      if (box.join() !== searched.current)
        map.current.fitBounds([box[0], box[1], box[2], box[3]], { duration: 0 })
      setRegion('Regions')
      return
    }
    if (focus) {
      fit(map.current, focus, focus.length === walk?.list.length ? parked : undefined)
      setRegion('Regions')
    } else {
      southwest(map.current)
      setRegion('Southwest')
    }
  }, [focus, reload, home, box?.join()])
  useEffect(() => {
    let current = true
    groundOf(grounds).then((next) => current && setGround(next))
    return () => {
      current = false
    }
  }, [grounds.join(), online])
  useEffect(() => {
    const source = loaded && map.current?.getSource<GeoJSONSource>('ground')
    if (source) source.setData(ground)
    if (map.current?.getLayer('ground-names'))
      map.current.setLayoutProperty('ground-names', 'visibility', named ? 'visible' : 'none')
  }, [ground, named, loaded])
  const m = map.current
  const zoom = m?.getZoom() ?? 6
  const small = (container.current?.clientWidth ?? 800) < 650
  // Hovering a climb names it on its pin. Hovering a pin or an area keeps the place name.
  const target = hovered.replace(/^(?:pin|area)-/, '')
  const pins = m
    ? arrange(
        clusters(items, zoom).filter((pin) => {
          const { x, y } = m.project(pin.point)
          return (
            x > -130 &&
            x < m.getContainer().clientWidth + 130 &&
            y > -130 &&
            y < m.getContainer().clientHeight + 130
          )
        }),
        (p) => m.project(p),
        zoom,
        small,
      )
    : []
  const ways = useMemo(() => walk && waysOf(walk), [walk])
  const way = ways && m && zoom > 9 ? path(ways.walks, m) : ''
  const driven = ways && m && zoom > 9 ? path(ways.drives, m) : ''
  function jump(place: string) {
    setMenu(false)
    regionButton.current?.focus()
    if (!m) return
    if (place === 'Southwest') southwest(m)
    else
      fit(
        m,
        items.filter((c) => inRegion(c, place)),
      )
    setRegion(place)
    setMoved(true)
  }
  return (
    <section
      className={'map ' + (small ? 'compact' : '')}
      aria-label="Climbing map"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          if (menu) {
            setMenu(false)
            regionButton.current?.focus()
          } else if (wide) expand()
        }
      }}
    >
      <div className="canvas" ref={container} />
      {error && (
        <div className="map-error">
          Map unavailable{' '}
          <button
            onClick={() => {
              setError(false)
              setSatellite(false)
              setTilted(false)
              setLoaded(false)
              setReload((x) => x + 1)
            }}
          >
            Retry
          </button>
        </div>
      )}
      <div className="markers">
        {here && m && (
          <span
            className="here"
            role="img"
            aria-label="Your location"
            style={{ transform: 'translate(' + m.project(here).x + 'px,' + m.project(here).y + 'px)' }}
          />
        )}
        {way && (
          <svg className="way" aria-hidden="true">
            <path className="edge" d={driven} />
            <path className="driven" d={driven} />
            <path className="edge" d={way} />
            <path d={way} />
          </svg>
        )}
        {/* Drawn first, so that no line crosses another pin's photograph or name. */}
        {pins.map(({ x, y, left, top, items: [first] }) => {
          const dist = Math.hypot(y - top, x - left)
          const turn = Math.atan2(y - top, x - left)
          return (
            dist > 30 && (
              <span
                key={first.id}
                className="leader"
                style={{
                  width: dist,
                  transform: 'translate(' + left + 'px,' + top + 'px) rotate(' + turn + 'rad)',
                }}
              />
            )
          )
        })}
        {pins.map(({ left, top, ...group }) => {
          const active = group.items.find((c) => c.id === target)
          const item = active ?? group.items[0]
          const second = paired ? otherBeta(item)?.climb : null
          return (
            <div
              key={group.items[0].id}
              style={{ transform: 'translate(' + left + 'px,' + top + 'px)', zIndex: active ? 3 : 1 }}
              className={'marker ' + (active ? 'highlight' : '')}
            >
              <button
                className={'pin' + (second ? ' dual' : '') + (group.vague ? ' vague' : '')}
                onClick={() => {
                  setMenu(false)
                  setHover('')
                  select(group, zoom)
                }}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setHover('pin-' + item.id)
                }}
                onBlur={() => setHover('')}
                onMouseEnter={() => setHover('pin-' + item.id)}
                onMouseLeave={() => setHover('')}
              >
                {second ? (
                  <span className="pin-photos">
                    <img src={item.small} alt="" style={{ objectPosition: item.crop }} />
                    <img src={second.small} alt="" style={{ objectPosition: second.crop }} />
                  </span>
                ) : (
                  <img src={item.small} alt="" style={{ objectPosition: item.crop }} />
                )}
                <span className="pin-label">
                  {target === hovered ? (active?.name ?? group.label) : group.label}
                </span>{' '}
                <span className="count">
                  {group.items.length}
                  <span className="sr">{group.items.length === 1 ? ' climb' : ' climbs'}</span>
                </span>
              </button>
              {active && hovered.startsWith('pin-') && !small && m && (
                <Preview
                  group={group}
                  above={top > 265}
                  offset={Math.max(142 - left, Math.min(0, m.getContainer().clientWidth - 142 - left))}
                  paired={paired}
                />
              )}
            </div>
          )
        })}
        {place && m && (
          <PlaceCard
            key={place.at.join()}
            place={place}
            {...m.project(place.at)}
            width={m.getContainer().clientWidth}
            close={() => {
              setPlace(null)
              m.getCanvas().focus({ preventScroll: true })
            }}
          />
        )}
      </div>
      <div
        className="region"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false)
        }}
      >
        <button
          ref={regionButton}
          className="floating region-btn"
          aria-label={region === 'Regions' ? undefined : 'Region: ' + region}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Globe2 size={17} />
          {region}
          <ChevronDown size={15} />
        </button>
        {menu && (
          <div className="popover">
            {places.map((place) => (
              <button
                key={place}
                aria-pressed={region === place}
                disabled={!items.some((c) => inRegion(c, place))}
                onClick={() => jump(place)}
              >
                {place}
                {region === place && <Check size={15} />}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        className="floating expand"
        aria-label={wide ? 'Show climb list' : 'Expand map'}
        title={wide ? 'Show climb list' : 'Expand map'}
        onClick={expand}
      >
        {wide ? <Minimize /> : <Maximize />}
      </button>
      {moved && m && (
        <button
          className="floating search-view"
          onClick={() => {
            const bounds = m.getBounds()
            const view: Box = [
              Math.max(-180, bounds.getWest()),
              bounds.getSouth(),
              Math.min(180, bounds.getEast()),
              bounds.getNorth(),
            ]
            searched.current = view.join()
            searchView(view)
            setMoved(false)
          }}
        >
          <Search size={16} />
          Search this area
        </button>
      )}
      <div className="map-tools">
        <button
          className={'floating ' + (here ? 'located' : '')}
          title="Show my location"
          aria-label="Show my location"
          disabled={locating || !m}
          onClick={() =>
            findMe((point) => {
              // Among the boulders, show which are close. Elsewhere, show the areas around.
              const near = items.some((c) => c.precise && c.point && distance(point, c.point) < 3000)
              m?.easeTo({ center: point, zoom: Math.max(near ? 14 : 8.5, m.getZoom()), duration: 650 })
              setRegion('Regions')
              setMoved(true)
            })
          }
        >
          <LocateFixed />
        </button>
        <button
          className="floating"
          title="Fit all results"
          aria-label="Fit all results"
          onClick={() => {
            if (m) fit(m, items, parked)
            setMoved(false)
            setRegion('Regions')
          }}
        >
          <Focus />
        </button>
        <div className="floating zoom">
          <button
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => {
              m?.zoomIn()
              setMoved(true)
            }}
          >
            <Plus />
          </button>
          <button
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => {
              m?.zoomOut()
              setMoved(true)
            }}
          >
            <Minus />
          </button>
        </div>
      </div>
      <div className="map-layers">
        <button
          className="floating layers"
          title="Change map layer"
          aria-label={satellite ? 'Terrain' : 'Satellite'}
          onClick={() => {
            if (!satellite && !online) return say('Satellite images need a connection.')
            m?.setStyle(mapStyle(!satellite, tilted, ground, !satellite || !online))
            setSatellite(!satellite)
          }}
        >
          {satellite ? <RotateCcw size={17} /> : <Layers size={17} />}
          <span>{satellite ? 'Terrain' : 'Satellite'}</span>
        </button>
        <button
          disabled={!loaded}
          className="floating terrain-toggle"
          aria-label="3D terrain"
          aria-pressed={tilted}
          title={tilted ? 'Return to flat map' : 'Tilt into 3D terrain'}
          onClick={() => {
            if (!m) return
            m.setTerrain(tilted ? null : relief)
            m.easeTo({ pitch: tilted ? 0 : 56, bearing: 0, duration: 650 })
            setTilted(!tilted)
          }}
        >
          3D
        </button>
        {tilted && (
          <div className="floating orbit">
            <button aria-label="Rotate left" onClick={() => m?.rotateTo(m.getBearing() - 35)}>
              <RotateCcw size={16} />
            </button>
            <button aria-label="Rotate right" onClick={() => m?.rotateTo(m.getBearing() + 35)}>
              <RotateCw size={16} />
            </button>
          </div>
        )}
      </div>
      {items.length > 0 && !items.some((c) => c.point) && m && (
        <div className="no-pins">No mapped locations for these climbs</div>
      )}
      {satellite && !online && <div className="no-pins">Satellite images need a connection</div>}
    </section>
  )
}

function Preview({
  group,
  above,
  offset,
  paired,
}: {
  group: Cluster
  above: boolean
  offset: number
  paired: boolean
}) {
  const { items, label } = group
  const photos: Climb[] = []
  for (const item of items) {
    if (!photos.some((p) => p.videoId === item.videoId)) photos.push(item)
    if (photos.length === 3) break
  }
  const { range, classics } = areaInfo(items)
  const single = items.length === 1
  const count = items.length + (paired ? ' pairs' : ' climbs')
  const summary = single ? [items[0].grade, items[0].area] : [count, range]
  return (
    <div
      className={'peek ' + (above ? 'above' : 'below')}
      style={{ marginLeft: offset }}
      aria-hidden="true"
    >
      <div>
        {photos.map((c) => (
          <img key={c.id} src={c.small} alt="" style={{ objectPosition: c.crop }} />
        ))}
      </div>
      <strong>{single ? items[0].name : label}</strong>
      <p>
        {summary.filter(Boolean).join(' · ')}
        {classics > 0 && (
          <span>🌟 {single ? 'Classic' : classics + (classics === 1 ? ' Classic' : ' Classics')}</span>
        )}
      </p>
    </div>
  )
}
