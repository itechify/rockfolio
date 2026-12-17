import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Feature } from './whatsNew'

const tips = {
  tour: ['.tour-play', 'Pause here to explore a stop.'],
  shortlist: ['.area-choice .shortlist-toggle:enabled', 'Pick 2–4 crags to compare.'],
  crux: ['.mark-crux', 'Mark a move, then tap its time to loop it.'],
  offline: ['.trip:has(.trip-place) .trip-bottom button', 'Check what’s missing before you download.'],
  session: ['.session-pill, .area-guide .session-start button', 'Log attempts in your session.'],
  search: ['.rescue p button', 'Try the suggested spelling.'],
  shortcuts: ['.shortcut-groups dd', 'Press J for the next climb and ? for this list.'],
}

export function Coach({ feature, dismiss }: { feature: Feature; dismiss: () => void }) {
  const [selector, tip] = tips[feature]
  const [target, setTarget] = useState<HTMLElement>()
  const bubble = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // A map or dialog can still be loading. Stop waiting if the visitor moves on.
    const observer = new MutationObserver(find)
    function find() {
      const el = document.querySelector<HTMLElement>(selector)
      if (el) {
        observer.disconnect()
        setTarget(el)
      }
    }
    observer.observe(document.body, { childList: true, subtree: true })
    find()
    const events = ['pointerdown', 'keydown', 'wheel']
    for (const event of events) window.addEventListener(event, dismiss, true)
    return () => {
      observer.disconnect()
      for (const event of events) window.removeEventListener(event, dismiss, true)
    }
  }, [selector])

  useLayoutEffect(() => {
    if (!target) return
    const el = bubble.current!
    target.classList.add('coached')
    target.setAttribute('aria-describedby', el.id)
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'center' })
    el.showPopover?.()
    const position = () => {
      const { left, width, top, bottom } = target.getBoundingClientRect()
      const center = left + width / 2
      const x = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, center - el.offsetWidth / 2))
      const roomBelow = innerHeight - bottom >= el.offsetHeight + 24
      const above =
        top > el.offsetHeight + 24 && !(roomBelow && ['tour', 'offline', 'crux'].includes(feature))
      el.style.left = x + 'px'
      el.style.top = (above ? top - el.offsetHeight - 14 : bottom + 14) + 'px'
      el.style.setProperty('--point', center - x + 'px')
      el.classList.toggle('below', !above)
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(el)
    observer.observe(target)
    observer.observe(target.closest('dialog') ?? document.body)
    window.addEventListener('scroll', position, true)
    window.addEventListener('animationend', position)
    return () => {
      target.classList.remove('coached')
      target.removeAttribute('aria-describedby')
      observer.disconnect()
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('animationend', position)
    }
  }, [target])
  return (
    target &&
    createPortal(
      <div id="feature-tip" className="coach" ref={bubble} popover="manual" role="status">
        {tip}
      </div>,
      target.closest('dialog') ?? document.body,
    )
  )
}
