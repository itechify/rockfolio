import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { areaInfo } from './catalog'
import type { Cluster } from './geo'
import { cardPosition } from './mapGeometry'
import { Grade, gradeText } from './ui'
import './mapcards.css'

type Props = {
  pin: Cluster & { left: number; top: number }
  paired: boolean
  width: number
  height: number
}

export function PinPreview(props: Props) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const desktop = matchMedia('(min-width: 781px) and (hover: hover) and (pointer: fine)')
    if (!desktop.matches) return
    const timer = setTimeout(() => setReady(true), 200)
    return () => clearTimeout(timer)
  }, [])
  return ready ? <Card {...props} /> : null
}

function Card({ pin, paired, width, height }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const card = ref.current!
    const position = () => {
      const pos = cardPosition(
        pin,
        { width, height },
        { width: card.offsetWidth, height: card.offsetHeight },
      )
      card.style.left = pos.left - pin.left + 'px'
      card.style.top = pos.top - pin.top + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(card)
    return () => observer.disconnect()
  }, [pin, width, height])

  const { items, label } = pin
  const single = items.length === 1
  const first = items[0]
  // Keep the pin's own frame, then pick the hardest climbs from different videos.
  const photos = [first]
  const graded = items
    .filter((c) => c.grade)
    .sort((a, b) => (b.difficulty ?? -Infinity) - (a.difficulty ?? -Infinity))
  for (const c of [...graded, ...items]) {
    if (!photos.some((p) => p.videoId === c.videoId)) photos.push(c)
    if (photos.length === 3) break
  }
  const { range, classics } = areaInfo(items)
  const routes = graded.filter((c) => c.type === 'Route')
  const routeRange = routes.length ? [...new Set([routes.at(-1)!.grade, routes[0].grade])].join('–') : ''
  const sources = [...new Set(graded.map((c) => c.gradeFrom).filter(Boolean))]
  return (
    <div
      ref={ref}
      id="pin-preview"
      role="tooltip"
      className={single && first.short ? 'peek portrait' : 'peek'}
      style={{ maxHeight: height - 24, width: Math.min(264, width - 24) }}
    >
      <div className="peek-photos">
        {photos.map((c) => (
          <div key={c.id}>
            <img src={c.small} alt="" style={{ objectPosition: c.crop }} />
            {!single && c.grade && <span className="grade">{c.grade}</span>}
          </div>
        ))}
      </div>
      <div className="peek-info">
        <strong>{single ? first.name : label}</strong>
        <p>
          {single ? (
            <>
              {first.grade && <Grade grade={first.grade} />}
              <span>{first.area}</span>
              <b>
                <Play size={13} fill="currentColor" />
                {paired ? 'Compare' : 'Play'}
              </b>
            </>
          ) : (
            <>
              <span>
                {items.length} {paired ? 'pairs' : 'climbs'}
              </span>
              {(range || routeRange) && (
                <span className="grade">
                  {[gradeText(range), routeRange].filter(Boolean).join(' · ')}
                </span>
              )}
            </>
          )}
        </p>
        {classics > 0 && (
          <small>🌟 {single ? 'Classic' : classics + (classics === 1 ? ' Classic' : ' Classics')}</small>
        )}
        {sources.length > 0 && (
          <small>
            {single
              ? 'Grade from '
              : graded.some((c) => !c.gradeFrom)
                ? 'Additional grades from '
                : 'Grades from '}
            {sources.join(', ')}
          </small>
        )}
      </div>
    </div>
  )
}
