import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import type { Map as GLMap } from 'maplibre-gl'
import { Photo } from './Photo'
import { otherBeta, type Climb } from './catalog'
import { arrange, clusters, nameParts, type Cluster } from './geo'
import { edgeArrow } from './mapGeometry'
import { PinPreview } from './PinPreview'

type Props = {
  map: GLMap
  revision: number
  small: boolean
  items: Climb[]
  stops?: string[]
  paired: boolean
  hovered: string
  setHover: (id: string) => void
  select: (group: Cluster, zoom: number) => void
}

export const MapPins = memo(function MapPins(props: Props) {
  const { map, items, stops, small, revision, hovered } = props
  const { clientWidth: width, clientHeight: height } = map.getContainer()
  // Group and resolve collisions only when the camera settles or the list changes.
  const { groups, pins, zoom } = useMemo(() => {
    const zoom = map.getZoom()
    const groups = stops
      ? items.flatMap((c, i) =>
          c.point ? [{ items: [c], point: c.point, label: stops[i], vague: !c.precise }] : [],
        )
      : clusters(items, zoom)
    const nearby = groups.filter(({ point }) => {
      const { x, y } = map.project(point)
      return x > -130 && x < width + 130 && y > -130 && y < height + 130
    })
    const canvas = document.createElement('canvas').getContext('2d')!
    canvas.font = '750 ' + (small ? 12 : 13) + 'px "DM Sans Variable", sans-serif'
    canvas.letterSpacing = '-0.01em'
    const measure = (label: string) => canvas.measureText(label).width
    const frame = map.getContainer()
    const origin = frame.getBoundingClientRect()
    const buttons = frame.parentElement!.querySelectorAll(
      '.map-layers, .map-tools, .region-btn, .expand, .search-view, .maplibregl-ctrl-attrib',
    )
    const controls = Array.from(buttons, (button) => {
      const rect = button.getBoundingClientRect()
      return {
        left: rect.left - origin.left - 4,
        right: rect.right - origin.left + 4,
        top: rect.top - origin.top - 4,
        bottom: rect.bottom - origin.top + 4,
      }
    })
    // The list's rounded top covers the last of a phone's map.
    const size = { width, height: small ? height - 20 : height }
    const pins = arrange(nearby, (p) => map.project(p), zoom, small, measure, controls, size, !!stops)
    return { groups, pins, zoom }
  }, [map, items, stops, small, revision, width, height])
  const target = hovered.replace(/^(?:pin|area)-/, '')
  const holds = (group: Cluster) => group.items.some((c) => c.id === target)
  const current = target ? groups.find(holds) : undefined
  const active = current && pins.find(holds)
  const point = current && map.project(current.point)
  const arrow =
    point &&
    !hovered.startsWith('pin-') &&
    edgeArrow(active ?? { left: point.x, top: point.y }, { width, height })
  return (
    <>
      {pins.map((pin) => (
        <Pin
          key={pin.items[0].id}
          {...props}
          group={pin}
          number={stops ? items.indexOf(pin.items[0]) + 1 : undefined}
          zoom={zoom}
          target={pin === active ? target : ''}
          width={width}
          height={height}
        />
      ))}
      {arrow && (
        <span
          className="edge-arrow"
          aria-hidden="true"
          style={{
            left: arrow.left,
            top: arrow.top,
            transform: 'translate(-50%, -50%) rotate(' + arrow.angle + 'rad)',
          }}
        >
          <ArrowRight size={18} />
        </span>
      )}
    </>
  )
})

type PinProps = Props & {
  group: ReturnType<typeof arrange>[number]
  zoom: number
  number?: number
  target: string
  width: number
  height: number
}

function Pin({
  map,
  group,
  zoom,
  target,
  number,
  paired,
  hovered,
  setHover,
  select,
  width,
  height,
}: PinProps) {
  const marker = useRef<HTMLDivElement>(null)
  const leader = useRef<HTMLSpanElement>(null)
  const { point, x, y, left, top } = group
  const dist = Math.hypot(y - top, x - left)
  // Keep the screen-space displacement fixed during a flight. Only move the visible DOM nodes.
  useLayoutEffect(() => {
    const turn = ' rotate(' + Math.atan2(y - top, x - left) + 'rad)'
    const position = () => {
      const at = map.project(point)
      const move = 'translate(' + (at.x + left - x) + 'px,' + (at.y + top - y) + 'px)'
      marker.current!.style.transform = move
      if (leader.current) leader.current.style.transform = move + turn
    }
    position()
    return map.on('move', position).unsubscribe
  }, [map, point, x, y, left, top])
  const active = target ? group.items.find((c) => c.id === target) : undefined
  const item = active ?? group.items[0]
  const name = number ? group.label : target === hovered && active?.name
  const [label, more] = name ? [name, 0] : nameParts(group.label)
  const second = paired ? otherBeta(item)?.climb : null
  const preview = !number && active && hovered.startsWith('pin-')
  const leave = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (!preview) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setHover('')
    }
    window.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('keydown', escape, true)
      clearTimeout(leave.current)
    }
  }, [preview, setHover])
  function activate() {
    setHover('')
    select(group, zoom)
  }
  const offscreen = left < 0 || top < 0 || left > width || top > height
  return (
    <>
      {dist > 30 && <span ref={leader} className="leader" style={{ width: dist }} />}
      <div
        ref={marker}
        className={'marker' + (active ? ' highlight' : '')}
        onPointerEnter={(e) => {
          clearTimeout(leave.current)
          if (e.pointerType !== 'touch' && !map.isMoving()) setHover('pin-' + item.id)
        }}
        onPointerLeave={() => {
          if (number) setHover('')
          else if (preview) leave.current = window.setTimeout(() => setHover(''), 250)
        }}
      >
        <button
          data-id={group.items[0].id}
          aria-describedby={preview ? 'pin-preview' : undefined}
          tabIndex={offscreen ? -1 : 0}
          className={'pin' + (second ? ' dual' : '') + (group.vague ? ' vague' : '')}
          onClick={activate}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) setHover('pin-' + item.id)
          }}
          onBlur={() => {
            if (preview || number) setHover('')
          }}
        >
          {second ? (
            <span className="pin-photos">
              <Photo src={item.small} style={{ objectPosition: item.crop }} />
              <Photo src={second.small} style={{ objectPosition: second.crop }} />
            </span>
          ) : (
            <Photo src={item.small} style={{ objectPosition: item.crop }} />
          )}
          <span className="pin-label">
            {more ? <span>{label}</span> : label}
            {more > 0 && ' +' + more}
          </span>{' '}
          <span className="count">
            {number ? (
              <>
                <span className="sr">Stop </span>
                {number}
              </>
            ) : (
              <>
                {group.items.length}
                <span className="sr">
                  {(paired ? ' pair' : ' climb') + (group.items.length === 1 ? '' : 's')}
                </span>
              </>
            )}
          </span>
        </button>

        {preview && (
          <PinPreview select={activate} pin={group} width={width} height={height} paired={paired} />
        )}
      </div>
    </>
  )
}
