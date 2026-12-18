import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useScout } from './scout'
import type { Map as GLMap } from 'maplibre-gl'
import { ArrowUpRight, ChevronLeft, ChevronRight, EyeOff, Pause, Play, X } from 'lucide-react'
import { areaInfo, climbs, regions, type Climb } from './catalog'
import { areaLink, climbLink, follow } from './share'
import { reducedMotion } from './motion'
import { relief } from './style'
import { featuredPhotos } from './area'
import { tourStops } from './tour'
import { Grade, GradeCredit, GradeSources, SpokenGrade } from './ui'
import './tour.css'
import { closeThen, useBack } from './useBack'

export type TourActions = { play: (c: Climb) => void; openArea: (area: string) => void }
const stops = tourStops(climbs).map((stop) => ({
  ...stop,
  picks: featuredPhotos(stop.items),
  ...areaInfo(stop.items),
}))
const dwell = 7500

/** Keep the tour's terrain, flight path and camera changes local to this visit. */
function prepare(map: GLMap) {
  map.stop()
  const terrain = map.getTerrain()
  const camera = {
    center: map.getCenter(),
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
    padding: map.getPadding(),
    elevation: map.getCenterElevation(),
  }
  map.resize()
  const fallback = map.on('error', (e) => {
    if ('sourceId' in e && e.sourceId === relief.source && map.getTerrain()) map.setTerrain(null)
  })
  if (!terrain) map.setTerrain(relief)
  map.addSource('flight', {
    type: 'geojson',
    data: { type: 'LineString', coordinates: stops.map((s) => s.center) },
  })
  map.addLayer({
    id: 'flight',
    source: 'flight',
    type: 'line',
    paint: { 'line-color': '#ed5122', 'line-width': 3, 'line-dasharray': [3, 2], 'line-opacity': 0.8 },
  })
  return () => {
    fallback.unsubscribe()
    map.stop()
    map.removeLayer('flight')
    map.removeSource('flight')
    if (map.getTerrain() !== terrain) map.setTerrain(terrain)
    map.jumpTo(camera)
  }
}

function StopPin({ map, index, active }: { map: GLMap; index: number; active: boolean }) {
  const pin = useRef<HTMLDivElement>(null)
  const { center, area, picks } = stops[index]
  useLayoutEffect(() => {
    const position = () => {
      const { x, y } = map.project(center)
      pin.current!.style.transform = 'translate(' + x + 'px,' + y + 'px)'
    }
    position()
    return map.on('render', position).unsubscribe
  }, [map, center])
  return (
    <div className="tour-pin" ref={pin} aria-hidden="true">
      {active ? (
        <div>
          <img src={picks[0].small} alt="" style={{ objectPosition: picks[0].crop }} />
          <strong>{area}</strong>
        </div>
      ) : (
        <b>{index + 1}</b>
      )}
    </div>
  )
}

export function Tour({
  map,
  exit,
  play,
  openArea,
  showTrails,
}: TourActions & { map: GLMap; exit: () => void; showTrails: (area: string) => void }) {
  useBack(exit)
  const scout = useScout()
  const card = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const links = useRef<HTMLDivElement>(null)
  const pick = useRef(-1)
  const touch = useRef<Touch | undefined>(undefined)
  const visited = useRef<number>(undefined)
  const finished = useRef(false)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const stop = stops[index]
  const { area, items, range, routes, classics, picks } = stop
  const { region } = items[0]
  const details = [range, routes, classics ? classics + (classics === 1 ? ' Classic' : ' Classics') : '']
    .filter(Boolean)
    .join(' · ')
  function step(by: number) {
    pick.current = Array.from(links.current!.children).findIndex((el) => el === document.activeElement)
    setIndex((i) => (i + by + stops.length) % stops.length)
  }
  useLayoutEffect(() => {
    if (pick.current < 0) return
    const next = links.current!.querySelectorAll('a')[pick.current]
    ;(next ?? heading.current!).focus()
    pick.current = -1
  }, [index])
  function toggle() {
    if (finished.current) setIndex(0)
    setPlaying((p) => !p)
  }
  useEffect(() => {
    showTrails(area)
    return () => showTrails('')
  }, [area, showTrails])
  useLayoutEffect(() => {
    const restore = prepare(map)
    const trigger = map
      .getContainer()
      .parentElement!.querySelector<HTMLButtonElement>('.map-menu .toggle')
    card.current!.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))
        return
      if (e.key === ' ' && e.target instanceof Element && e.target.closest('button')) return
      if (e.key === 'Escape') exit()
      else if (e.key === ' ') {
        if (links.current?.contains(document.activeElement)) card.current?.focus({ preventScroll: true })
        toggle()
      } else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    const pause = () => setPlaying(false)
    const canvas = map.getCanvas()
    canvas.addEventListener('pointerdown', pause)
    canvas.addEventListener('wheel', pause)
    const moving = map.on('movestart', (e) => {
      if (e.originalEvent) pause()
    })
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      canvas.removeEventListener('pointerdown', pause)
      canvas.removeEventListener('wheel', pause)
      moving.unsubscribe()
      restore()
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) trigger?.focus({ preventScroll: true })
      })
    }
  }, [map])

  useLayoutEffect(() => {
    // Pause keeps the exact frame, including a visitor's pan or zoom. Manual steps still move.
    if (!playing && visited.current === index) return
    finished.current = false
    const resuming = visited.current === index
    visited.current = index
    const reduced = reducedMotion()
    const bearing = resuming ? map.getBearing() : index % 2 ? 18 : -22
    const bottom = Math.min(card.current!.offsetHeight + 30, map.getContainer().clientHeight * 0.65)
    const camera = {
      center: stop.center,
      zoom: 13.2,
      pitch: 58,
      bearing,
      padding: { top: 0, right: 0, bottom, left: 0 },
    }
    let timer: number
    function arrived() {
      if (!playing) return
      if (!reduced) map.easeTo({ bearing: bearing + 16, duration: dwell, easing: (t) => t })
      timer = window.setTimeout(() => {
        if (index === stops.length - 1) {
          finished.current = true
          setPlaying(false)
        } else step(1)
      }, dwell)
    }
    if (reduced || !playing) {
      map.jumpTo(camera)
      arrived()
    } else {
      map.once('moveend', arrived)
      map.flyTo({ ...camera, duration: resuming ? 850 : 3200, curve: 1.55 })
    }
    return () => {
      clearTimeout(timer)
      map.off('moveend', arrived)
      if (map.isEasing()) map.stop()
    }
  }, [map, index, playing])

  return (
    <>
      {stops.map((s, i) => (
        <StopPin key={s.area} map={map} index={i} active={index === i} />
      ))}
      <div
        className="tour"
        ref={card}
        role="region"
        aria-label="Area tour"
        tabIndex={-1}
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? e.nativeEvent.touches[0] : undefined
        }}
        onTouchEnd={(e) => {
          if (!touch.current) return
          const dx = e.changedTouches[0].clientX - touch.current.clientX
          const dy = e.changedTouches[0].clientY - touch.current.clientY
          if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1)
          touch.current = undefined
        }}
      >
        <h1 className="sr">Area tour</h1>
        <div className="tour-progress" aria-hidden="true">
          {stops.map((s, i) => (
            <span key={s.area} className={i <= index ? 'passed' : ''} />
          ))}
        </div>
        <div className="tour-body">
          <div className="tour-heading">
            <div aria-live="polite" aria-atomic="true">
              <h2 ref={heading} tabIndex={-1}>
                {area}
              </h2>
              <p>
                {[regions[region] || region, items.length + (items.length === 1 ? ' climb' : ' climbs')]
                  .filter(Boolean)
                  .join(' · ')}
                {details && <span>{details}</span>}
              </p>
            </div>
            <a
              href={areaLink(area)}
              onClick={follow(() => {
                closeThen(exit, () => openArea(area))
              })}
            >
              Open area <ArrowUpRight size={16} />
            </a>
          </div>
          {(range || routes) && <GradeSources items={items} />}
          <div className="tour-picks" ref={links} onFocus={() => setPlaying(false)}>
            {picks.map((c) => (
              <a
                key={c.id}
                href={climbLink(c)}
                onClick={follow(() => {
                  closeThen(exit, () => play(c))
                })}
              >
                <div>
                  <img src={c.small} alt="" style={{ objectPosition: c.crop }} />
                  {scout.only(c) ? (
                    <EyeOff size={22} aria-label="Beta hidden" />
                  ) : (
                    <Play size={22} fill="currentColor" />
                  )}
                  {c.grade && (
                    <span aria-hidden="true">
                      <Grade grade={c.grade} from={c.gradeFrom} />
                    </span>
                  )}
                </div>
                <strong>{c.name}</strong>
                <SpokenGrade climb={c} />
                <GradeCredit from={c.gradeFrom} />
              </a>
            ))}
          </div>
        </div>
        <div className="tour-controls">
          <span>
            {index + 1} / {stops.length}
          </span>
          <button aria-label="Previous stop" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <button
            className="tour-play"
            aria-label={playing ? 'Pause tour' : 'Play tour'}
            onClick={toggle}
          >
            {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
          </button>
          <button aria-label="Next stop" onClick={() => step(1)}>
            <ChevronRight />
          </button>
          <button className="tour-exit" aria-label="Exit tour" onClick={exit}>
            Exit <X size={17} />
          </button>
        </div>
      </div>
    </>
  )
}
