import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react'
import type { Climb } from './catalog'
import { distanceLabel, type nearby } from './geo'
import { metric, number } from './here'
import { upNext } from './queue'
import { climbLink, follow } from './share'
import { Grade, GradeCredit, SpokenGrade } from './ui'
import './theater.css'

/** The grade sits on the photo, but is read after the name. */
function Photo({ climb }: { climb: Climb }) {
  return (
    <span className="still">
      <img src={climb.small} alt="" style={{ objectPosition: climb.crop }} />
      {climb.grade && (
        <span aria-hidden="true">
          <Grade grade={climb.grade} from={climb.gradeFrom} />
        </span>
      )}
    </span>
  )
}

function Filmstrip({
  queue,
  neighbors,
  position,
  total,
  step,
}: {
  queue: Climb[]
  neighbors: ReturnType<typeof nearby>
  position: number
  total: number
  step: (by: number) => void
}) {
  const distances = new Map(neighbors.map(({ climb, meters }) => [climb, distanceLabel(meters, metric)]))
  const strip = useRef<HTMLOListElement>(null)
  const [focused, setFocused] = useState(0)
  const [back, setBack] = useState(false)
  const [forward, setForward] = useState(false)
  function measure() {
    const el = strip.current!
    setBack(el.scrollLeft > 1)
    setForward(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
  }
  useLayoutEffect(() => {
    const el = strip.current!
    setFocused(0)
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
          {number(position)} of {number(total)}
        </span>
        {(back || forward) && (
          <>
            <button tabIndex={-1} aria-label="Scroll back" disabled={!back} onClick={() => scroll(-1)}>
              <ChevronLeft size={18} />
            </button>
            <button
              tabIndex={-1}
              aria-label="Scroll forward"
              disabled={!forward}
              onClick={() => scroll(1)}
            >
              <ChevronRight size={18} />
            </button>
          </>
        )}
      </div>
      <ol
        ref={strip}
        onScroll={measure}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          const index = focused + (e.key === 'ArrowRight' ? 1 : -1)
          strip.current!.querySelectorAll('a')[index]?.focus()
        }}
      >
        {queue.map((climb, i) => (
          // Keep the focused slot mounted when its climb starts playing.
          <li key={i}>
            <a
              href={climbLink(climb)}
              tabIndex={i === focused ? 0 : -1}
              onFocus={() => setFocused(i)}
              title={climb.name}
              onClick={follow(() => step(i + 1))}
            >
              <Photo climb={climb} />
              <b>{climb.name}</b>
              <SpokenGrade climb={climb} />
              <GradeCredit from={climb.gradeFrom} />
              <span>{distances.get(climb) ?? climb.area}</span>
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
  const queue = total > 1 ? upNext(c, results, next) : []
  const queued = new Set(queue.map((item) => item.videoId))
  const alternatives = neighbors.filter(({ climb }) => !queued.has(climb.videoId)).slice(0, 3)
  const reel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    reel.current!.scrollTop = 0
  }, [c])
  return (
    <div className="reel" ref={reel}>
      {total > 1 && <Filmstrip queue={queue} {...{ position, total, step, neighbors }} />}
      {alternatives.length > 0 && (
        <section className="neighbors" aria-label="Nearby climbs">
          <h2>Nearby climbs</h2>
          {alternatives.map(({ climb, meters }) => (
            <a
              key={climb.id}
              href={climbLink(climb)}
              title={climb.name}
              onClick={follow(() => watch(climb))}
            >
              <Photo climb={climb} />
              <span>
                <b>{climb.name}</b>
                <SpokenGrade climb={climb} />
                <GradeCredit from={climb.gradeFrom} />
                <small>
                  <MapPin size={14} /> {distanceLabel(meters, metric)}
                  {alternatives.length === 1 &&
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
