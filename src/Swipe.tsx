import { number } from './here'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowUp, ArrowDown, ArrowUpDown, X } from 'lucide-react'
import type { Climb } from './catalog'
import { direction, release } from './gesture'
import { reducedMotion } from './motion'
import './swipe.css'

const phoneLayout =
  '(max-width: 650px), (max-width: 950px) and (max-height: 500px) and (pointer: coarse)'

/** The video the hint was first shown on. Opening any other one shows that the visitor gets around. */
let hintedOn = ''
/** Holds for this visit even where storage is off. */
let retired = false

type Drag = {
  id: number
  x: number
  y: number
  start: number
  vertical: boolean
}

export function useSwipe(
  c: Climb,
  position: number,
  total: number,
  step: (by: number) => void,
  close: () => void,
) {
  const drag = useRef<Drag | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const motion = useRef<Animation | null>(null)
  const [swiping, setSwiping] = useState(() => matchMedia(phoneLayout).matches)
  const [hint, setHint] = useState(false)
  useLayoutEffect(() => {
    const phone = matchMedia(phoneLayout)
    function offer() {
      setSwiping(phone.matches)
      if (!phone.matches || total < 2 || retired) return
      try {
        if (localStorage.getItem('rockfolio:swipe')) return
      } catch {
        // Storage can be disabled.
      }
      setHint(true)
    }
    offer()
    phone.addEventListener('change', offer)
    return () => phone.removeEventListener('change', offer)
  }, [total])

  // A button, Back or Autoplay can change the video in the middle of a drag.
  useLayoutEffect(() => {
    const el = card.current!
    return () => {
      drag.current = null
      el.removeAttribute('data-settling')
      motion.current?.cancel()
      motion.current = null
      el.style.transform = ''
    }
  }, [c])

  function retireHint() {
    setHint(false)
    retired = true
    try {
      localStorage.setItem('rockfolio:swipe', '1')
    } catch {
      // The hint still stays away until the app is loaded again.
    }
  }
  useLayoutEffect(() => {
    if (!hint) return
    if (hintedOn && hintedOn !== c.id) retireHint()
    else hintedOn = c.id
  }, [c, hint])

  function finish(e?: PointerEvent) {
    const d = drag.current
    drag.current = null
    if (!d?.vertical) return
    const el = card.current!
    const action = e
      ? release(e.clientY - d.y, e.timeStamp - d.start, el.clientHeight, position === 1, total === 1)
      : 0
    const done = () => {
      if (!action) return
      // Closing is a swipe too, and leaves no other video to retire it.
      if (hint) retireHint()
      if (action === 'close') close()
      else step(action)
    }
    if (reducedMotion()) {
      el.style.transform = ''
      return done()
    }
    const to = action === 'close' ? 100 : -100 * action
    if (action) el.setAttribute('data-settling', '')
    const animation = el.animate(
      [{ transform: el.style.transform }, { transform: 'translateY(' + to + '%)' }],
      {
        duration: action ? 280 : 320,
        easing: action ? 'cubic-bezier(.22,1.14,.36,1)' : 'cubic-bezier(.25,1.45,.4,1)',
        fill: 'forwards',
      },
    )
    motion.current = animation
    animation.onfinish = () => {
      if (motion.current !== animation) return
      if (action) done()
      else {
        el.style.transform = ''
        animation.cancel()
        motion.current = null
      }
    }
  }

  return {
    swiping,
    hint,
    dismiss: () => {
      retireHint()
      card.current?.querySelector<HTMLButtonElement>('.close')?.focus({ preventScroll: true })
    },
    handlers: {
      ref: card,
      onPointerDown(e: PointerEvent<HTMLDivElement>) {
        if (e.pointerType !== 'touch' || motion.current) return
        if (!e.isPrimary) return finish()
        // The player owns its taps, and the details keep native scrolling. Leave both edges for Back.
        if (
          !matchMedia(phoneLayout).matches ||
          e.clientX < 24 ||
          e.clientX > innerWidth - 24 ||
          !(e.target as Element).closest('.swipe-bar, .player, .next')
        )
          return
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          start: e.timeStamp,
          vertical: false,
        }
      },
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const dy = e.clientY - d.y
        if (!d.vertical) {
          const axis = direction(e.clientX - d.x, dy)
          if (axis === 'pending') return
          if (axis === 'horizontal') return finish()
          d.vertical = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }
        if (!reducedMotion())
          e.currentTarget.style.transform = 'translateY(' + (total === 1 && dy < 0 ? dy / 5 : dy) + 'px)'
      },
      onPointerUp(e: PointerEvent<HTMLDivElement>) {
        if (e.pointerId === drag.current?.id) finish(e)
      },
      onPointerCancel() {
        finish()
      },
    },
  }
}

export function SwipeBar({
  position,
  total,
  hint,
  dismiss,
}: {
  position: number
  total: number
  hint: boolean
  dismiss: () => void
}) {
  return (
    <div className="swipe-bar">
      <span>
        {number(position)} of {number(total)}
      </span>
      {hint && total > 1 ? (
        <button onClick={dismiss} aria-label="Dismiss swipe hint “Swipe here”">
          <ArrowUpDown size={15} /> Swipe here <X size={14} />
        </button>
      ) : (
        <span className="swipe-cue">
          {total > 1 && (
            <span className="up">
              <ArrowUp size={14} /> Next
            </span>
          )}
          <ArrowDown size={14} /> {position === 1 ? 'Close' : 'Previous'}
        </span>
      )}
    </div>
  )
}

export function SwipePhoto({ c, previous = false }: { c: Climb; previous?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={'swipe-photo' + (previous ? ' before' : '') + (c.short ? '' : ' wide-photo')}
    >
      <img src={c.small} alt="" style={{ objectPosition: c.crop }} />
      <b>{c.name}</b>
    </div>
  )
}
