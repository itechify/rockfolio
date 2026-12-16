import { useEffect, useRef } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import type { Point } from './catalog'
import { placeName } from './ground'
import { directions } from './share'

export type Place = { at: Point; kind: string; name?: string }
/** What a sign on the map stands for, and the way there. */
export function PlaceCard({
  place: { at, kind, name },
  x,
  y,
  width,
  close,
}: {
  place: Place
  x: number
  y: number
  /** Of the map. */
  width: number
  close: () => void
}) {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => link.current?.focus({ preventScroll: true }), [])
  const says = name?.toLowerCase().includes(placeName(kind).toLowerCase())
  // Keep the whole card in view beside an edge.
  const left = Math.max(112, Math.min(width - 112, x))
  return (
    <div
      className={'place-card' + (y < 130 ? ' below' : '')}
      role="group"
      aria-label={name || placeName(kind)}
      style={{ transform: 'translate(' + left + 'px,' + y + 'px)' }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        close()
      }}
    >
      <div>
        <strong>{name || placeName(kind)}</strong>
        {name && !says && <small>{placeName(kind)}</small>}
        <a ref={link} href={directions(at)} target="_blank" rel="noreferrer">
          Directions
          <ArrowUpRight size={15} />
        </a>
        <button aria-label="Close" onClick={close}>
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
