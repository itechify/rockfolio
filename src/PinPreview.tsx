import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useScout } from './scout'
import { CruxHint } from './Cruxes'
import { Flipbook } from './Flipbook'
import { EyeOff, Play } from 'lucide-react'
import { areaInfo } from './catalog'
import type { Cluster } from './geo'
import { cardPosition } from './mapGeometry'
import { Grade, GradeSources, gradeText } from './ui'
import './mapcards.css'

type Props = {
  pin: Cluster & { left: number; top: number }
  select: () => void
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

function Card({ pin, paired, width, height, select }: Props) {
  const ref = useRef<HTMLButtonElement>(null)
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
  const scout = useScout()
  const hidden = scout.only(first)
  // Keep the pin's own frame, then pick the hardest climbs from different videos.
  const photos = [first]
  const graded = items
    .filter((c) => c.grade)
    .sort((a, b) => (b.difficulty ?? -Infinity) - (a.difficulty ?? -Infinity))
  for (const c of [...graded, ...items]) {
    if (!photos.some((p) => p.videoId === c.videoId)) photos.push(c)
    if (photos.length === 3) break
  }
  const { range, routes: routeRange, classics } = areaInfo(items)
  return (
    <button
      ref={ref}
      id="pin-preview"
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={select}
      className={single && first.short ? 'peek portrait' : 'peek'}
      style={{ maxHeight: height - 24, width: Math.min(264, width - 24) }}
    >
      <div className="peek-photos">
        {photos.map((c) => (
          <div key={c.id}>
            <Flipbook still={scout.still.has(c.videoId)} videoId={c.videoId}>
              <img src={c.small} alt="" style={{ objectPosition: c.crop }} />
            </Flipbook>
            {!single && c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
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
                {hidden ? (
                  <>
                    <EyeOff size={14} /> Scout only
                  </>
                ) : (
                  <>
                    <Play size={13} fill="currentColor" />
                    {paired ? 'Compare' : 'Play'}
                  </>
                )}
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
        {single && !scout.still.has(first.videoId) && <CruxHint c={first} />}
        {classics > 0 && (
          <small>🌟 {single ? 'Classic' : classics + (classics === 1 ? ' Classic' : ' Classics')}</small>
        )}
        {single ? (
          first.gradeFrom && <small>Grade from {first.gradeFrom}</small>
        ) : (
          <GradeSources items={graded} />
        )}
      </div>
    </button>
  )
}
