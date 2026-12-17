// Repeat and saved cruxes use the same player clock. Only one range can own it at a time.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown, ChevronRight, Columns2, Flag, Repeat, Turtle, X } from 'lucide-react'
import { linkedCrux } from './address'
import { duration, type Climb } from './catalog'
import { capture, type Crux, type Range } from './crux'
import { CruxList, TimedCue, interval, type AngleAction, type CruxProps } from './Cruxes'
import { ViewerMove, focusProps } from './NextMove'
import type { Marks, useMarks } from './marks'
import type { Session } from './session'
import { lastAttempts } from './sessionStops'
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
  marks,
  finished,
  keep,
  watch,
  angle,
  compare,
  setLooping,
}: CruxProps & {
  compare?: () => void
  angle: AngleAction
  watch: (climb: Climb) => void
  marks: Marks
  finished: Session[]
  keep: ReturnType<typeof useMarks>['keep']
  c: Climb
  frame: RefObject<HTMLIFrameElement | null>
  playable: boolean
  mark: RefObject<HTMLButtonElement | null>
  setLooping: (on: boolean) => void
}) {
  const [expanded, expand] = useState(
    () =>
      !!(
        cruxes.length ||
        marks.practice?.[c.id]?.length ||
        lastAttempts(finished, c.id) ||
        linkedCrux(c)
      ),
  )
  const { starred, star } = focusProps({ c, marks, keep })
  const exit = useRef<HTMLButtonElement>(null)
  const jumped = useRef(0)
  const [range, setRange] = useState<(Range & { crux?: string }) | null>(null)
  const [editing, edit] = useState('')
  const [keyboard, setKeyboard] = useState(false)
  const [draft, setDraft] = useState<'waiting' | 'manual'>()
  const cue = useRef<HTMLInputElement>(null)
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
      expand(true)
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
      const saved = cruxes.find((item) => item.id === history.state?.move)
      if (move) replay(move)
      else if (saved) replay(saved, saved.id)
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

  const shared = range?.crux === 'shared' ? range : !playable || failed ? linkedCrux(c) : undefined
  const manual = !playable || failed
  function save({ start, end }: Range, open: boolean) {
    const item = { start, end, id: crypto.randomUUID(), cue: cue.current?.value ?? '' }
    writeCrux(item)
    setDraft(undefined)
    if (open) edit(item.id)
    else mark.current?.focus()
    if (range?.crux === 'shared') setRange({ start, end, crux: item.id })
  }
  async function add(fromKeyboard: boolean) {
    expand(true)
    if (draft) {
      if (fromKeyboard) cue.current?.focus()
      return
    }
    setKeyboard(fromKeyboard)
    edit('')
    if (shared) return save(shared, true)
    if (manual) return setDraft('manual')
    // The first connection can take seconds. Accept typing while the clock loads.
    setDraft('waiting')
    let move: Range | undefined
    try {
      const player = await connect(frame.current!)
      if (gone.current) return
      const at = player.getCurrentTime()
      const length = Math.floor((player.getDuration?.() || c.seconds) * 2) / 2
      if (Number.isFinite(at) && at >= 0 && length > 0) move = capture(at, Math.min(length, c.seconds))
    } catch {
      if (gone.current) return
    }
    if (!move) {
      setFailed(true)
      move = linkedCrux(c)
    }
    if (!move) return setDraft('manual')
    // Commit the input swap before another keystroke can reach the old field.
    const captured = move
    flushSync(() => save(captured, true))
  }
  function change(item: Crux, remove = false) {
    writeCrux(item, remove)
    if (range?.crux !== item.id) return
    if (remove) stop()
    else if (item.start !== range.start || item.end !== range.end) replay(item, item.id)
  }
  const play = playable ? (item: Crux) => replay(item, item.id) : undefined
  function select(id: string) {
    setKeyboard(false)
    edit(id)
  }
  const looped = range
    ? duration(Math.floor(range.start)) + '–' + duration(Math.ceil(range.end))
    : undefined
  return (
    <>
      <div className="study-tools">
        {compare && (
          <button className="tertiary compare-link" onClick={compare}>
            <Columns2 size={17} /> Compare videos
          </button>
        )}
        <button
          className="tertiary study-toggle"
          aria-expanded={expanded}
          onClick={() => {
            if (expanded && range) stop()
            expand(!expanded)
          }}
        >
          <Flag size={16} /> Study moves
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>
      <div className="study-body" hidden={!expanded}>
        <ViewerMove
          {...{ c, marks, finished, keep, star, angle, editing, edit: select, play }}
          writeCrux={change}
        />
        <div className="study" role="group" aria-label="Study moves">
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
          <button
            className="mark-crux"
            data-cue-mode={!playable ? 'offline' : manual ? 'manual' : 'video'}
            ref={mark}
            aria-keyshortcuts="m"
            onClick={(e) => add(e.detail === 0)}
          >
            <Flag size={16} /> {shared ? 'Save this crux' : manual ? 'Add timed cue' : 'Mark crux'}
          </button>
          {failed && <p role="status">YouTube’s controls didn’t answer. Use those in the video.</p>}
          {draft && (
            <TimedCue
              {...{ c, cue, keyboard }}
              waiting={draft === 'waiting'}
              save={(move) => save(move, false)}
              cancel={() => {
                setDraft(undefined)
                mark.current?.focus()
              }}
            />
          )}
          <CruxList
            {...{ c, editing, star, watch, angle }}
            cruxes={cruxes.filter((item) => item.id !== starred)}
            keyboard={keyboard}
            edit={select}
            writeCrux={change}
            play={play}
            active={range?.crux}
          />
        </div>
      </div>
    </>
  )
}
