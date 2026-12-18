// Goes on to the next climb in the list when a video ends.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { ListVideo } from 'lucide-react'
import type { Climb } from './catalog'
import { connect, unplayable } from './players'

/** Long enough to save the climb first. */
const pause = 4000

export function Autoplay({
  c,
  frame,
  on,
  looping,
  set,
  next,
}: {
  c: Climb
  frame: RefObject<HTMLIFrameElement | null>
  looping: boolean
  on: boolean
  set: (on: boolean) => void
  /** Nothing to go on to leaves the video at its end. */
  next?: () => void
}) {
  const [left, setLeft] = useState(0)
  const [failed, setFailed] = useState(false)
  const go = useRef(next)
  go.current = next
  useEffect(() => {
    setLeft(0)
    if (!on || looping) return
    let player: YT.Player | undefined
    let gone = false
    let over = 0
    let at = 0
    let stopped = false
    let looped = false
    const dialog = frame.current!.closest('dialog')!
    connect(frame.current!).then(
      (p) => (player = p),
      () => {
        if (gone) return
        setFailed(true)
        set(false)
      },
    )
    // The button under a finger should not change climbs, so anything pressed starts the pause again.
    const busy = () => (over = 0)
    dialog.addEventListener('pointerdown', busy)
    dialog.addEventListener('keydown', busy)
    const timer = setInterval(() => {
      // The frame can still hold the climb before.
      if (!player?.getVideoUrl().includes(c.videoId)) return
      const now = player.getCurrentTime()
      // YouTube starts some short videos over instead of ending them. After an end, the visitor did.
      if (!stopped && now < 2 && at > Math.max(2, player.getDuration() - 1)) looped = true
      at = now
      const state = player.getPlayerState()
      stopped = state === YT.PlayerState.ENDED
      // Inside a longer video, whoever pauses after the climb is still looking at something.
      const past = c.chapter && now >= c.start + c.length && state !== YT.PlayerState.PAUSED
      const refused = state !== YT.PlayerState.PLAYING && unplayable(frame.current!, c.videoId)
      const ended = looped || stopped || past || refused
      if (
        !ended ||
        !go.current ||
        dialog.querySelector('dialog[open]') ||
        document.activeElement?.matches('input, textarea')
      ) {
        busy()
        return setLeft(0)
      }
      // Nothing else can be pressed while the video fills the screen.
      over ||= performance.now() + (document.fullscreenElement ? 1000 : pause)
      const wait = over - performance.now()
      setLeft(Math.ceil(wait / 1000))
      if (wait > 0) return
      clearInterval(timer)
      go.current()
    }, 200)
    return () => {
      gone = true
      clearInterval(timer)
      dialog.removeEventListener('pointerdown', busy)
      dialog.removeEventListener('keydown', busy)
    }
  }, [on, c, looping])
  return (
    <>
      <button
        className="autoplay"
        aria-pressed={on}
        aria-label="Autoplay"
        title="Play the next climb in the list when a video ends"
        onClick={() => {
          setFailed(false)
          set(!on)
        }}
      >
        <ListVideo size={17} />
        {left > 0 ? 'Next in ' + left + ' s' : 'Autoplay'}
      </button>
      {failed && <p role="status">YouTube’s controls didn’t answer, so videos stop at the end.</p>}
    </>
  )
}
