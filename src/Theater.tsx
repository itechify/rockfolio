import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, MapPin, Play } from 'lucide-react'
import type { Climb } from './catalog'
import { distanceLabel, type nearby } from './geo'
import { metric } from './here'
import { upNext } from './queue'
import { climbLink, follow } from './share'
import { Grade } from './ui'
import './theater.css'

function Photo({ climb, current }: { climb: Climb; current?: boolean }) {
  return (
    <span className="still">
      <img src={climb.small} alt="" style={{ objectPosition: climb.crop }} />
      {climb.grade && <Grade grade={climb.grade} from={climb.gradeFrom} />}
      {current && <Play size={24} fill="currentColor" aria-hidden="true" />}
    </span>
  )
}

function Filmstrip({
  queue,
  position,
  total,
  step,
}: {
  queue: Climb[]
  position: number
  total: number
  step: (by: number) => void
}) {
  const strip = useRef<HTMLOListElement>(null)
  const [back, setBack] = useState(false)
  const [forward, setForward] = useState(false)
  function measure() {
    const el = strip.current!
    setBack(el.scrollLeft > 1)
    setForward(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }
  useLayoutEffect(() => {
    const el = strip.current!
    if (el.contains(document.activeElement)) el.querySelector('a')?.focus({ preventScroll: true })
    el.scrollTo({ left: 0, behavior: 'instant' })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [queue[0], queue.length])
  function scroll(by: number) {
    const el = strip.current!
    el.scrollBy({ left: by * el.clientWidth })
  }
  return (
    <section className="filmstrip" aria-label="Up next">
      <div className="strip-heading">
        <h2>Up next</h2>
        <span>
          {position} of {total}
        </span>
        {(back || forward) && (
          <>
            <button aria-label="Scroll back" disabled={!back} onClick={() => scroll(-1)}>
              <ChevronLeft size={18} />
            </button>
            <button aria-label="Scroll forward" disabled={!forward} onClick={() => scroll(1)}>
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
      <ol ref={strip} onScroll={measure}>
        {queue.map((climb, i) => (
          <li key={climb.id}>
            <a
              href={climbLink(climb)}
              aria-current={i === 0 ? 'true' : undefined}
              title={climb.name}
              onClick={follow(() => i && step(i))}
            >
              <Photo climb={climb} current={i === 0} />
              <b>{climb.name}</b>
              <span>{climb.area}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Theater({
  c,
  results,
  next,
  position,
  total,
  neighbors,
  watch,
  step,
}: {
  c: Climb
  results: Climb[]
  next?: Climb
  position: number
  total: number
  neighbors: ReturnType<typeof nearby>
  watch: (climb: Climb) => void
  step: (by: number) => void
}) {
  const reel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    reel.current!.scrollTop = 0
  }, [c])
  return (
    <div className="reel" ref={reel}>
      {total > 1 && <Filmstrip queue={upNext(c, results, next)} {...{ position, total, step }} />}
      {neighbors.length > 0 && (
        <section className="neighbors" aria-label="Nearby climbs">
          <h2>Nearby climbs</h2>
          {neighbors.map(({ climb, meters }) => (
            <a
              key={climb.id}
              href={climbLink(climb)}
              title={climb.name}
              onClick={follow(() => watch(climb))}
            >
              <Photo climb={climb} />
              <span>
                <b>{climb.name}</b>
                <small>
                  <MapPin size={14} /> {distanceLabel(meters, metric)}
                  {neighbors.length === 1 &&
                    (climb.crag || climb.sector) &&
                    ' · ' + (climb.crag || climb.sector)}
                </small>
              </span>
            </a>
          ))}
        </section>
      )}
    </div>
  )
}
