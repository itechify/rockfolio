import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Map as GLMap,
  AttributionControl,
  LngLatBounds,
  type GeoJSONSource,
  type VectorTileSource,
} from 'maplibre-gl'
import {
  Maximize,
  Minimize,
  Plus,
  Minus,
  Focus,
  LocateFixed,
  Layers,
  Mountain,
  Globe2,
  ChevronDown,
  Check,
  RotateCcw,
  RotateCw,
  Search,
  Route,
} from 'lucide-react'
import 'maplibre-gl/dist/maplibre-gl.css'
import { groundOf, placeScale, placeSign, type Ground } from './ground'
import { installOffline, trackMapRequest } from './offline'
import { useOnline } from './here'
import { MapPins } from './MapPins'
import { PlaceCard, type Place } from './PlaceCard'
import { fadeHills, mapStyle, relief } from './style'
import { catalogInfo, channel, type Climb, type Point } from './catalog'
import { distance, waysOf, type Box, type Cluster, type Walk } from './geo'
import type { TourActions } from './Tour'
import { Dropdown, useOutside } from './ui'
import './map-menu.css'

type Props = {
  onMapReady: (ready: boolean) => void
  startTour?: boolean
  tourActions?: TourActions
  selectedRegion?: string
  /** Without it, the page has no regions to choose from. */
  chooseRegion?: (place: string) => void
  fullList: boolean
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
  stops?: string[]
  wide: boolean
  expand: () => void
  say: (text: string) => void
}
const places = [
  'Southwest',
  'NorCal & Sierra',
  'Colorado',
  'Wyoming',
  'Southeast',
  'Northeast',
  'Hawaii',
  'Pacific Northwest',
  'Caribbean',
  'Europe',
  'South Africa',
  'World',
].filter((p) => p === 'World' || catalogInfo[channel.key].mapRegions.includes(p))
// The map can switch between flex and absolute positioning without changing its
// pixel size. Resizing a WebGL canvas discards its drawing buffer even at the same size.
function resize(map: GLMap) {
  const { clientWidth, clientHeight } = map.getContainer()
  if (
    clientWidth &&
    clientHeight &&
    (map.transform.width !== clientWidth || map.transform.height !== clientHeight)
  )
    map.resize()
}
/** Shows all of these places, unless that is further out than `least`. */
function fit(map: GLMap, items: { point: Point | null; precise?: boolean }[], from?: Point, least = 0) {
  const bounds = new LngLatBounds()
  if (from) bounds.extend(from)
  for (const item of items) if (item.point) bounds.extend(item.point)
  if (bounds.isEmpty()) return
  const { clientHeight: h, clientWidth: w } = map.getContainer()
  if (!w || !h) return
  // The flex layout already excludes the index. Only the sheet's rounded lip overlaps the map.
  const overlap = Math.max(
    0,
    -parseFloat(getComputedStyle(map.getContainer().parentElement!).marginBottom),
  )
  // On a short phone map, keep the walk from parking close enough to see the route.
  const inset = Math.min(110, w * 0.21, h * (from ? 0.16 : 0.24))
  // Labels hang below their pins, so keep the lowest ones clear of the buttons on small maps.
  const below = Math.min(inset + 30 + overlap, h * 0.4)
  const camera = map.cameraForBounds(bounds, {
    padding: { top: inset, right: inset, bottom: below, left: inset },
    maxZoom: items.some((i) => i.precise) ? 16 : 12,
  })
  if (camera?.zoom === undefined) return
  camera.zoom = Math.max(camera.zoom, least)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) map.jumpTo(camera)
  else {
    const levels = Math.abs(camera.zoom - map.getZoom())
    map.flyTo({ ...camera, duration: Math.min(850, 480 + levels * 45) })
  }
}
function southwest(map: GLMap, instant = false) {
  const { clientHeight: h, clientWidth: w } = map.getContainer()
  const mobile = w < 650
  const wider = channel.key !== 'betabyj'
  const zoom = Math.log2(
    mobile ? Math.min(h / 14.6, w / (wider ? 15.2 : 12.5)) : Math.min(h / 11.6, w / 10.8),
  )
  map.easeTo({
    zoom: Math.max(4, zoom),
    center: mobile ? (wider ? [-115.8, 35.95] : [-116.08, 35.1]) : [-116.9, 35.03],
    duration: instant ? 0 : 600,
  })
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
  onMapReady,
  startTour,
  tourActions,
  fullList,
  home,
  selectedRegion,
  chooseRegion,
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
  stops,
  wide,
  expand,
  say,
}: Props) {
  // The selection action needs the latest view, but an input keystroke alone
  // should not invalidate every memoized pin before the deferred list changes.
  const selection = useRef(select)
  useLayoutEffect(() => {
    selection.current = select
  }, [select])
  const activate = useCallback((group: Cluster, zoom: number) => {
    // Joined pins stand for places with nothing in common but their spot, so the list stays as it is.
    if (!group.parts) return selection.current(group, zoom)
    fit(map.current!, group.parts, undefined, map.current!.getZoom() + 1)
    setMoved(true)
  }, [])
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 780px)').matches)
  useEffect(() => {
    const media = matchMedia('(max-width: 780px)')
    const changed = () => setPhone(media.matches)
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, [])
  const hidden = phone && fullList
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<GLMap | null>(null)
  const initial = useRef(true)
  const searched = useRef('')
  const [revision, tick] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [tour, setTour] = useState<typeof import('./Tour')>()
  const [tourArea, setTourArea] = useState('')
  const touring = tour && tourActions
  const [tilted, setTilted] = useState(false)
  const [satellite, setSatellite] = useState(false)
  const [ground, setGround] = useState<Ground>({ type: 'FeatureCollection', features: [] })
  // The satellite view has no names of its own, and neither does a map that can't load.
  const online = useOnline()
  const named = satellite || !online
  const [moved, setMoved] = useState(false)
  const region = selectedRegion ?? 'Regions'
  const [menu, setMenu] = useState(false)
  const regionMenu = useRef<HTMLDivElement>(null)
  const leftRegions = useOutside(regionMenu, menu, () => setMenu(false))
  /** The sign whose name is shown. */
  const [place, setPlace] = useState<Place | null>(null)
  const regionButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  // These overlays move with the camera. MapPins tracks its own projection outside React.
  const [, redrawExtras] = useState(0)
  const inTour = useEffectEvent(() => !!touring)
  const moveExtras = useEffectEvent(() => {
    if (walk || here || place) redrawExtras((k) => k + 1)
  })
  const dismissPin = useEffectEvent(() => {
    if (hovered.startsWith('pin-')) setHover('')
  })
  useEffect(() => {
    let m: GLMap
    try {
      m = new GLMap({
        container: container.current!,
        transformRequest: trackMapRequest,
        style: mapStyle(false, false, ground, named),
        center: [-116.9, 35],
        zoom: 6,
        // Far enough out for a phone to show climbs on two continents.
        minZoom: 0,
        maxZoom: 18,
        attributionControl: false,
        trackResize: false,
        renderWorldCopies: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
    } catch {
      setError(true)
      installOffline()
      return
    }
    map.current = m
    m.touchZoomRotate.disableRotation()
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right')
    southwest(m, true)
    initial.current = true
    m.on('styleimagemissing', ({ id }) => {
      const sign = placeSign(id)
      if (sign && !m.hasImage(id)) m.addImage(id, sign, { pixelRatio: placeScale })
    })
    fadeHills(m)
    const draw = () => tick((k) => k + 1)
    // Pins hold still during a move, and its end arranges them anyway. A drag also closes the credits.
    const settled = () => {
      if (!m.isMoving()) draw()
    }
    m.on('move', moveExtras)
    m.on('moveend', draw)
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
    m.on('movestart', (e) => {
      m.getContainer().setAttribute('data-moving', '')
      dismissPin()
      if (!('rise' in e)) setMenu(false)
    })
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
      if (inTour()) return
      const sign = signAt(point, 12)
      if (sign?.geometry.type !== 'Point') return setPlace(null)
      const { kind, name } = sign.properties
      setPlace({ at: sign.geometry.coordinates as Point, kind, name })
    })
    m.on('mousemove', ({ point }) => {
      m.getCanvas().style.cursor = signAt(point, 3) ? 'pointer' : ''
    })
    m.on('moveend', (event) => {
      m.getContainer().removeAttribute('data-moving')
      if (event.originalEvent && !inTour()) setMoved(true)
    })
    m.once('style.load', () => setLoaded(true))
    m.once('load', () => {
      installOffline()
      if (m.getContainer().clientWidth < 650) {
        const credit = m.getContainer().querySelector('details')
        if (credit) {
          credit.open = false
          credit.classList.remove('maplibregl-compact-show')
        }
      }
    })
    // Once it knows its tiles, a single one that fails is no reason to give up on the map. The library
    // calls a source loaded even after it failed.
    const found = () => !!m.getSource<VectorTileSource>('earth')?.tiles
    const lose = () => {
      if (found()) return
      setError(true)
      installOffline()
    }
    m.on('error', (e) => 'sourceId' in e && e.sourceId === 'earth' && lose())
    // Some connections never answer. The map goes on once this one does.
    const late = setTimeout(lose, 20000)
    m.on('sourcedata', ({ sourceId }) => sourceId === 'earth' && found() && setError(false))
    const observer = new ResizeObserver(() => resize(m))
    observer.observe(container.current!)
    // A label font loading or 3D adding orbit controls changes the free space.
    const controls = new ResizeObserver(settled)
    const frame = container.current!.parentElement!
    for (const button of frame.querySelectorAll('.map-layers, .region-btn, .map-tools'))
      controls.observe(button)
    // Opening the credits moves the layers button on a phone. The map opens them itself as it loads.
    // After a tap they only take their full width with the second attribute.
    const credits = new MutationObserver(settled)
    const credit = m.getContainer().querySelector('details')
    if (credit) credits.observe(credit, { attributeFilter: ['class', 'open'] })
    document.fonts.ready.then(() => {
      if (map.current === m) settled()
    })
    draw()
    return () => {
      clearTimeout(late)
      observer.disconnect()
      controls.disconnect()
      credits.disconnect()
      m.remove()
      map.current = null
    }
  }, [reload])
  /** Where the car is, for a list in walking order. */
  const parked = walk?.start?.parking ? walk.start.at : undefined
  useEffect(() => {
    if (!map.current) return
    // Leave the camera at its last visible position while a phone search covers it.
    // On reveal only the final search needs a flight.
    if (hidden) {
      map.current.stop()
      return
    }
    setMoved(false)
    setPlace(null)
    // The list can take its place back in the same moment, which leaves less of the map.
    resize(map.current)
    const first = initial.current
    initial.current = false
    if (box) {
      if (box.join() !== searched.current)
        map.current.fitBounds([box[0], box[1], box[2], box[3]], { duration: 0 })
      return
    }
    if (focus) {
      fit(map.current, focus, focus.length === walk?.list.length ? parked : undefined)
    } else if (!first) southwest(map.current)
  }, [hidden, focus, reload, home, box?.join()])
  useEffect(() => {
    let current = true
    groundOf(tourArea ? [tourArea] : grounds).then((next) => current && setGround(next))
    return () => {
      current = false
    }
  }, [grounds.join(), online, tourArea])
  useEffect(() => {
    const source = loaded && map.current?.getSource<GeoJSONSource>('ground')
    if (source) source.setData(ground)
    if (map.current?.getLayer('ground-names'))
      map.current.setLayoutProperty('ground-names', 'visibility', named ? 'visible' : 'none')
  }, [ground, named, loaded])
  useEffect(() => setTour(undefined), [home, focus, !!tourActions, reload])
  const ready = loaded && !error
  useEffect(() => onMapReady(ready), [ready, onMapReady])
  function beginTour() {
    import('./Tour').then(setTour, () => say('Tour unavailable. Reload to try again.'))
  }
  useEffect(() => {
    if (startTour && tourActions && ready) beginTour()
  }, [startTour, !!tourActions, ready])
  const m = map.current
  const zoom = m?.getZoom() ?? 6
  const small = (container.current?.clientWidth ?? 800) < 650
  const ways = useMemo(() => walk && waysOf(walk), [walk])
  const way = ways && m && (stops || zoom > 9) ? path(ways.walks, m) : ''
  const driven = ways && m && (stops || zoom > 9) ? path(ways.drives, m) : ''
  function jump(place: string) {
    setMenu(false)
    regionButton.current?.focus()
    if (m) chooseRegion?.(place)
  }
  return (
    <section
      className={'map ' + (small ? 'compact' : '') + (satellite && tilted ? ' credited' : '')}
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
      {tour && touring && m && (
        <tour.Tour map={m} {...touring} showTrails={setTourArea} exit={() => setTour(undefined)} />
      )}
      <div className="markers" hidden={!!touring}>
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
        {!hidden && !touring && m && (
          <MapPins
            map={m}
            revision={revision}
            {...{ small, items, stops, paired, hovered, setHover }}
            select={activate}
          />
        )}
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
      {chooseRegion && (
        <div className="region" ref={regionMenu} onBlur={leftRegions}>
          <button
            ref={regionButton}
            className="floating region-btn"
            aria-label={region === 'Regions' ? undefined : 'Region: ' + region}
            aria-expanded={menu}
            onClick={(e) => {
              e.currentTarget.focus()
              setMenu(!menu)
            }}
          >
            <Globe2 size={17} />
            {region}
            <ChevronDown size={15} />
          </button>
          {menu && (
            <div className="popover">
              {places.map((place) => (
                <button key={place} aria-pressed={region === place} onClick={() => jump(place)}>
                  {place}
                  {region === place && <Check size={15} />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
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
              const zoom = near ? Math.max(14, m?.getZoom() ?? 0) : 8.5
              m?.easeTo({ center: point, zoom, duration: 650 })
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
        <Dropdown
          kind="map-menu"
          name="Map options"
          label={
            <>
              <Layers size={17} />
              {tilted ? '3D' : 'Map'}
            </>
          }
        >
          <button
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
            <Mountain size={17} /> 3D terrain {tilted && <Check size={16} />}
          </button>
          {tourActions && (
            <button disabled={!ready} className="tour-button" title="Take the tour" onClick={beginTour}>
              <Route size={17} /> <span>Tour</span>
            </button>
          )}
        </Dropdown>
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
