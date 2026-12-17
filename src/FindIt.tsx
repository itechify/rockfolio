import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, MapPin, Navigation2, Scan, ZoomIn } from 'lucide-react'
import { locationName, photoAlt, positionLabel, type Climb, type Point } from './catalog'
import { distanceLabel } from './geo'
import { metric } from './here'
import { Photo } from './Photo'
import { approach, detailWindow, frameFocus } from './recognition'
import './findIt.css'

const percent = (value: number) => value * 100 + '%'

function Frame({ c }: { c: Climb }) {
  const [photo, loaded] = useState<{ src: string; aspect: number }>()
  const [focus, move] = useState<Point>(() => frameFocus(c))
  const start = approach(c)
  const aspect = photo?.aspect ?? (c.short ? 9 / 16 : 16 / 9)
  const { left, top, width, height } = detailWindow(aspect, focus)
  return (
    <div className="find-photos" data-tall={aspect < 1}>
      <button
        className="find-frame"
        style={{ aspectRatio: aspect }}
        aria-label={'Inspect ' + photoAlt(c) + '. Use arrow keys to move the close-up.'}
        disabled={!photo}
        onClick={(event) => {
          if (!event.detail) return move(frameFocus(c))
          const box = event.currentTarget.getBoundingClientRect()
          move([(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height])
        }}
        onKeyDown={(event) => {
          const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
          const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
          if (!dx && !dy) return
          event.preventDefault()
          move([left + width * (0.5 + dx / 4), top + height * (0.5 + dy / 4)])
        }}
      >
        <Photo
          src={c.thumb}
          fallback={c.small}
          alt={photoAlt(c)}
          onLoad={({ currentTarget: img }) =>
            loaded({ src: img.src, aspect: img.naturalWidth / img.naturalHeight })
          }
        />
        {photo && (
          <span
            style={{
              left: percent(left),
              top: percent(top),
              width: percent(width),
              height: percent(height),
            }}
          />
        )}
      </button>
      <p role="status">Photo unavailable. Reconnect to load it.</p>
      {photo && (
        <div className="find-detail">
          <div>
            <img
              alt=""
              src={photo.src}
              style={{
                width: percent(1 / width),
                left: percent(-left / width),
                top: percent(-top / height),
              }}
            />
          </div>
          <div>
            <strong>
              <ZoomIn size={17} /> Detail
            </strong>
            <p>
              {c.chapter
                ? 'This video cover may show another climb.'
                : 'Tap the video frame to inspect the start.'}
            </p>
          </div>
        </div>
      )}
      {start && (
        <div className="find-approach">
          <strong>
            {start.direction && (
              <Navigation2
                size={20}
                fill="currentColor"
                style={{ transform: 'rotate(' + start.degrees + 'deg)' }}
              />
            )}
            {distanceLabel(start.meters, metric)} {start.direction}
          </strong>
          <p>Straight line from {start.origin}</p>
        </div>
      )}
    </div>
  )
}

export function FindIt({ c, from, close }: { c: Climb; from: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="find-it"
      ref={ref}
      aria-label={'Find it · ' + c.name}
      onCancel={(event) => {
        event.stopPropagation()
        event.preventDefault()
        close()
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === ref.current) close()
      }}
    >
      <div className="find-content">
        <div className="find-bar">
          <span>
            <Scan size={18} />
            Find it
          </span>
          <button className="secondary" onClick={close}>
            <ArrowLeft size={17} /> Back to {from}
          </button>
        </div>
        <h2>{c.name}</h2>
        <p>{[...new Set([c.crag, c.sector, locationName(c)])].filter(Boolean).join(' · ')}</p>
        <div className="find-place">
          <MapPin size={16} />
          {positionLabel(c)}
        </div>
        <Frame c={c} />
      </div>
    </dialog>
  )
}
