import { flushSync } from 'react-dom'
import type { View } from './view'

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// A second navigation can arrive before the browser has captured the first frame.
// Apply the first one at once, so nothing the visitor did is lost, and skip its animation.
let cancel: (() => void) | undefined
function transition(
  name: string,
  from: HTMLElement | null,
  update: () => void,
  to: () => HTMLElement | null,
) {
  cancel?.()
  if (!from || !document.startViewTransition || reduced()) return update()

  let active = true
  let target: HTMLElement | null = null
  from.style.viewTransitionName = name
  const change = document.startViewTransition(() => {
    if (!active) return
    cancel = undefined
    from.style.viewTransitionName = ''
    flushSync(update)
    target = to()
    if (!target) return change.skipTransition()
    target.style.viewTransitionName = name
  })
  // Release the name once the browser has taken both pictures, even if interrupted.
  const clear = () => {
    if (target) target.style.viewTransitionName = ''
  }
  change.ready.then(clear, clear)
  cancel = () => {
    active = false
    cancel = undefined
    from.style.viewTransitionName = ''
    change.skipTransition()
    flushSync(update)
  }
}

export function turnPage(view: View, next: View, update: () => void) {
  const same = view.page === next.page && view.scope?.label === next.scope?.label
  const results = () => document.querySelector<HTMLElement>('.results')
  // Capturing the list while the phone sheet collapses waits on the newly visible WebGL canvas.
  const collapsing = document.querySelector('.full-list') && matchMedia('(max-width: 780px)').matches
  transition(
    'index',
    same || collapsing || document.querySelector('dialog') ? null : results(),
    update,
    results,
  )
}

export function morph(photo: HTMLElement | null | undefined, opening: boolean, update: () => void) {
  if (!photo?.isConnected || !photo.getClientRects().length) return update()
  const player = () => document.querySelector<HTMLElement>('.watch .player')
  transition('climb', opening ? photo : player(), update, () => {
    if (!opening) return photo
    const frame = player()
    frame?.closest('dialog')?.classList.add('from-photo')
    return frame
  })
}

/** Grow the bars only when the visitor chooses Sent, never when restoring or importing marks. */
export function animateChart() {
  if (reduced()) return
  requestAnimationFrame(() => {
    const chart = document.querySelector('.sends')
    if (!chart) return
    chart.classList.add('chart-in')
    chart.addEventListener('animationend', () => chart.classList.remove('chart-in'), { once: true })
  })
}

/** Only the person pressing the button gets the animation, even with the same climb behind a dialog. */
export function celebrate(button: HTMLButtonElement) {
  if (reduced()) return
  const icon = button.querySelector('svg')!
  // A To do row can disappear on this click. Leave the burst where the check was.
  const burst = document.createElement('span')
  burst.className = 'send-burst'
  burst.setAttribute('aria-hidden', 'true')
  function center() {
    const { left, top, width, height } = icon.getBoundingClientRect()
    burst.style.left = left + width / 2 + 'px'
    burst.style.top = top + height / 2 + 'px'
  }
  center()
  const layer = button.closest('dialog') ?? document.body
  layer.append(burst)
  icon.classList.add('checking')
  // The label changes from "Mark sent" to "Sent", moving the check over a few pixels.
  requestAnimationFrame(() => {
    if (icon.isConnected) center()
  })
  function clear() {
    burst.remove()
    icon.classList.remove('checking')
  }
  burst.addEventListener('animationend', clear)
  burst.addEventListener('animationcancel', clear)
}
