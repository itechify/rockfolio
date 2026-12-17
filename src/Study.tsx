// Repeat and saved cruxes use the same player clock. Only one range can own it at a time.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Flag, Repeat, Turtle, X } from 'lucide-react'
import { linkedCrux } from './address'
import { duration, type Climb } from './catalog'
import { capture, type Crux, type Range } from './crux'
import { CruxList, interval, type CruxProps } from './Cruxes'
import { connect } from './players'

const span = 5
/** YouTube reports its time a few times a second, so a jump takes a moment to show. */
const settle = 700
/** Further off than this, the visitor has moved on to another part of the video. */
const strayed = 1.5

export function Study({
  c,
  frame,
  playable,
  mark,
  cruxes,
  writeCrux,
  setLooping,
}: CruxProps & {
  c: Climb
  frame: RefObject<HTMLIFrameElement | null>
  playable: boolean
  mark: RefObject<HTMLButtonElement | null>
  setLooping: (on: boolean) => void
}) {
  const exit = useRef<HTMLButtonElement>(null)
  const jumped = useRef(0)
  const [range, setRange] = useState<(Range & { crux?: string }) | null>(null)
  const [editing, edit] = useState('')
  const [slow, setSlow] = useState(false)
  const [failed, setFailed] = useState(false)
  // The answer can come after the visitor has moved on to the next video.
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      setLooping(false)
    }
  }, [])

  async function control(act: (player: YT.Player) => void) {
    setFailed(false)
    try {
      const to = await connect(frame.current!)
      if (!gone.current) act(to)
    } catch {
      setFailed(true)
    }
  }
  function jump(to: YT.Player, seconds: number) {
    jumped.current = performance.now()
    to.seekTo(seconds, true)
    to.playVideo()
  }
  function replay(move: Range, id = 'shared') {
    control((p) => {
      p.setPlaybackRate(0.5)
      setSlow(true)
      setRange({ ...move, crux: id })
      setLooping(true)
      jump(p, move.start)
    })
  }
  function stop() {
    if (range?.crux) {
      control((p) => p.setPlaybackRate(1))
      setSlow(false)
    }
    setRange(null)
    setLooping(false)
  }
  useEffect(() => {
    if (!playable) return
    function open() {
      const move = linkedCrux(c)
      if (move) replay(move)
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [playable, c])
  const repeat = () =>
    range
      ? stop()
      : control((p) => {
          const start = Math.max(c.start, p.getCurrentTime() - span)
          setRange({ start, end: start + span })
          setLooping(true)
          jump(p, start)
        })
  useLayoutEffect(() => {
    if (range?.crux) exit.current?.scrollIntoView({ block: 'nearest' })
  }, [range?.crux])
  useEffect(() => {
    if (!range) return
    const { start, end } = range
    const timer = setInterval(async () => {
      const p = await connect(frame.current!)
      if (performance.now() - jumped.current < settle) return
      const now = p.getCurrentTime()
      const state = p.getPlayerState()
      if (state === YT.PlayerState.ENDED) jump(p, start)
      else if (now < start - strayed || now > end + strayed) stop()
      else if (now >= end && state === YT.PlayerState.PLAYING) jump(p, start)
    }, 100)
    return () => clearInterval(timer)
  }, [range])

  function add() {
    const save = (move: Range) => {
      const item = { ...move, id: crypto.randomUUID(), cue: '' }
      writeCrux(item)
      edit(item.id)
      if (range?.crux === 'shared') setRange({ ...move, crux: item.id })
    }
    if (!playable) save(linkedCrux(c) ?? capture(c.start + 4, c.seconds))
    else if (range?.crux === 'shared') save({ start: range.start, end: range.end })
    else
      control((p) => {
        const at = p.getCurrentTime()
        const length = Math.floor((p.getDuration?.() || c.seconds) * 2) / 2
        save(capture(at, Math.min(length, c.seconds)))
      })
  }
  function change(item: Crux, remove = false) {
    writeCrux(item, remove)
    if (range?.crux !== item.id) return
    if (remove) stop()
    else if (item.start !== range.start || item.end !== range.end) replay(item, item.id)
  }
  const looped = range
    ? duration(Math.floor(range.start)) + '–' + duration(Math.ceil(range.end))
    : undefined
  return (
    <div className="study" role="group" aria-label="Study a move">
      {range?.crux ? (
        <button ref={exit} className="crux-stop" onClick={stop} aria-label="Exit loop">
          <Repeat size={16} /> Looping {interval(range)} · ½× <X size={17} />
        </button>
      ) : (
        playable && (
          <>
            <button
              aria-pressed={!!range}
              aria-label={looped && 'Repeat ' + looped}
              title={looped && 'Stop repeating'}
              onClick={repeat}
            >
              <Repeat size={16} />
              {looped || 'Repeat last 5 s'}
            </button>
            <button
              aria-pressed={slow}
              onClick={() =>
                control((p) => {
                  p.setPlaybackRate(slow ? 1 : 0.5)
                  setSlow(!slow)
                })
              }
            >
              <Turtle size={16} />
              Half speed
            </button>
          </>
        )
      )}
      <button className="mark-crux" ref={mark} aria-keyshortcuts="m" onClick={add}>
        <Flag size={16} /> {range?.crux === 'shared' ? 'Save this crux' : 'Mark crux'}
      </button>
      {failed && <p role="status">YouTube’s controls didn’t answer. Use those in the video.</p>}
      <CruxList
        {...{ c, cruxes, editing, edit }}
        writeCrux={change}
        play={playable ? (item) => replay(item, item.id) : undefined}
        active={range?.crux}
      />
    </div>
  )
}
