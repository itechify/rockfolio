// Repeat and saved cruxes use the same player clock. Only one range can own it at a time.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown, ChevronRight, Columns2, Flag, Play, Repeat, Turtle, X } from 'lucide-react'
import { linkedCrux } from './address'
import { duration, type Climb } from './catalog'
import { capture, type Crux, type Range } from './crux'
import { CruxList, TimedCue, interval, type AngleAction, type CruxProps } from './Cruxes'
import { connect } from './players'

const span = 5
/** YouTube reports its time a few times a second, so a jump takes a moment to show. */
const settle = 700
/** Further off than this, the visitor has moved on to another part of the video. */
const strayed = 1.5
/** Open until the visitor folds it, and then folded for the videos after this one. */
let folded = false

export function Study({
  c,
  frame,
  playable,
  mark,
  cruxes,
  writeCrux,
  watch,
  angle,
  compare,
  resumed,
  setLooping,
}: CruxProps & {
  /** Told whether the video plays at half speed. */
  compare?: (slow: boolean) => void
  /** Back from a comparison, the video goes on as it was left. */
  resumed?: { slow: boolean }
  angle: AngleAction
  watch: (climb: Climb, crux?: Range) => void
  c: Climb
  frame: RefObject<HTMLIFrameElement | null>
  playable: boolean
  mark: RefObject<HTMLButtonElement | null>
  setLooping: (on: boolean) => void
}) {
  const [expanded, expand] = useState(() => !folded || !!(cruxes.length || linkedCrux(c)))
  const exit = useRef<HTMLButtonElement>(null)
  const jumped = useRef(0)
  const [range, setRange] = useState<(Range & { crux?: string }) | null>(null)
  const [editing, edit] = useState('')
  /** The crux deleted last, to bring back with Undo. */
  const [deleted, setDeleted] = useState<Crux>()
  const [keyboard, setKeyboard] = useState(false)
  const [draft, setDraft] = useState<'waiting' | 'manual'>()
  const cue = useRef<HTMLInputElement>(null)
  const [slow, setSlow] = useState(!!resumed?.slow)
  /** The speed to go back to after a crux, which loops at half speed. */
  const before = useRef<boolean | null>(null)
  /** Waiting for the player to say where it is. */
  const [asked, ask] = useState(false)
  const tools = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  /** A button was pressed, and the player is slow to answer. */
  const [late, setLate] = useState(false)
  const connecting = useRef(0)
  // The answer can come after the visitor has moved on to the next video.
  const gone = useRef(false)
  /** The cue being timed. Leaving it, or starting another, calls off the answer still to come. */
  const timing = useRef(0)
  useEffect(() => {
    gone.current = false
    if (resumed?.slow) control((p) => p.setPlaybackRate(0.5))
    return () => {
      gone.current = true
      setLooping(false)
    }
  }, [])

  async function control(act: (player: YT.Player) => void) {
    setFailed(false)
    const turn = ++connecting.current
    const timer = setTimeout(() => setLate(true), 1000)
    try {
      const to = await connect(frame.current!)
      if (!gone.current) act(to)
    } catch {
      setFailed(true)
      setSlow(false)
    }
    clearTimeout(timer)
    if (connecting.current === turn) setLate(false)
  }
  function jump(to: YT.Player, seconds: number) {
    jumped.current = performance.now()
    to.seekTo(seconds, true)
    to.playVideo()
  }
  /** Before it plays, the player says it is at 0 even where it will start further on. */
  function timeOf(player: YT.Player) {
    const at = player.getCurrentTime()
    const state = player.getPlayerState()
    const waiting = state === YT.PlayerState.UNSTARTED || state === YT.PlayerState.CUED
    return waiting ? Math.max(at, c.start) : at
  }
  function replay(move: Range, id = 'shared') {
    control((p) => {
      p.setPlaybackRate(0.5)
      before.current ??= slow
      expand(true)
      setSlow(true)
      setRange({ ...move, crux: id })
      setLooping(true)
      jump(p, move.start)
    })
  }
  function stop() {
    if (range?.crux) {
      const back = !!before.current
      before.current = null
      control((p) => p.setPlaybackRate(back ? 0.5 : 1))
      setSlow(back)
    }
    setRange(null)
    setLooping(false)
  }
  /** The button that leaves the loop goes with it, so focus returns to the crux. */
  function leaveLoop() {
    const id = CSS.escape(range?.crux ?? '')
    flushSync(stop)
    const find = (selector: string) => tools.current!.querySelector<HTMLElement>(selector)
    ;(find(`[data-crux="${id}"]`) ?? find('button'))?.focus()
  }
  const kept = (move: Range) => cruxes.find((own) => own.start === move.start && own.end === move.end)
  const carryOn = useRef(!!resumed)
  useEffect(() => {
    if (!playable) return
    function open(e?: HashChangeEvent) {
      // Back from a comparison, the tools may be here before this is announced.
      if (e?.oldURL.includes('#compare')) return
      const move = linkedCrux(c)
      if (move) replay(move, kept(move)?.id)
    }
    if (!carryOn.current) open()
    carryOn.current = false
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [playable, c])
  async function repeat() {
    if (range) return stop()
    ask(true)
    await control((p) => {
      const now = timeOf(p)
      // Whoever went back to an earlier part of a longer video wants to see that part again.
      const start = Math.max(now < c.start - 0.5 ? 0 : c.start, now - span)
      setRange({ start, end: start + span })
      setLooping(true)
      jump(p, start)
    })
    ask(false)
  }
  function halve() {
    setSlow(!slow)
    control((p) => p.setPlaybackRate(slow ? 1 : 0.5))
  }
  useLayoutEffect(() => {
    if (range?.crux) exit.current?.scrollIntoView({ block: 'nearest' })
  }, [range?.crux])
  useEffect(() => {
    if (!range) return
    const { start, end } = range
    let last = 0
    const timer = setInterval(async () => {
      const p = await connect(frame.current!)
      if (performance.now() - jumped.current < settle) return
      const now = p.getCurrentTime()
      const state = p.getPlayerState()
      // YouTube can start a Short over without saying that it ended.
      const over = now < 1 && last > Math.max(1, p.getDuration() - 1) && last <= end + strayed
      last = now
      if (state === YT.PlayerState.ENDED || over) jump(p, start)
      else if (now < start - strayed || now > end + strayed)
        exit.current === document.activeElement ? leaveLoop() : stop()
      else if (now >= end && state === YT.PlayerState.PLAYING) jump(p, start)
    }, 100)
    return () => clearInterval(timer)
  }, [range])

  const shared = range?.crux === 'shared' ? range : !playable || failed ? linkedCrux(c) : undefined
  const manual = !playable || failed
  /** The crux in the address stays at hand once its loop has ended. */
  const linkedMove = playable && range?.crux !== 'shared' ? linkedCrux(c) : undefined
  const sent = linkedMove && !kept(linkedMove) ? linkedMove : undefined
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
    setDeleted(undefined)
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
    const turn = ++timing.current
    const left = () => gone.current || timing.current !== turn
    let move: Range | undefined
    try {
      const player = await connect(frame.current!)
      if (left()) return
      const at = timeOf(player)
      const length = Math.floor((player.getDuration?.() || c.seconds) * 2) / 2
      if (Number.isFinite(at) && at >= 0 && length > 0)
        move = capture(at, Math.min(length, c.seconds), c.start)
    } catch {
      if (left()) return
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
    setDeleted(remove ? item : undefined)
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
        <button
          className="tertiary study-toggle"
          aria-expanded={expanded}
          onClick={() => {
            if (expanded && range) stop()
            folded = expanded
            expand(!expanded)
          }}
        >
          Study moves
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        {compare && (
          <button className="secondary compare-link" onClick={() => compare(before.current ?? slow)}>
            <Columns2 size={17} /> Compare videos
          </button>
        )}
      </div>
      <div className="study-body" hidden={!expanded}>
        <div ref={tools} className="study" role="group" aria-label="Study moves">
          {range?.crux ? (
            <button ref={exit} className="crux-stop" onClick={leaveLoop} aria-label="Exit loop">
              <Repeat size={16} /> Looping {interval(range)} · ½× <X size={17} />
            </button>
          ) : (
            playable && (
              <>
                <button
                  aria-pressed={!!range || asked}
                  aria-label={looped && 'Repeat ' + looped}
                  title={looped && 'Stop repeating'}
                  onClick={repeat}
                >
                  <Repeat size={16} />
                  {looped || 'Repeat last 5 s'}
                </button>
                <button aria-pressed={slow} onClick={halve}>
                  <Turtle size={16} />
                  Half speed
                </button>
              </>
            )
          )}
          {late && <p role="status">Connecting to the player…</p>}
          {failed && <p role="status">YouTube’s controls didn’t answer. Use those in the video.</p>}
          {draft && (
            <TimedCue
              {...{ c, cue, keyboard }}
              waiting={draft === 'waiting'}
              save={(move) => save(move, false)}
              cancel={() => {
                timing.current++
                setDraft(undefined)
                mark.current?.focus()
              }}
            />
          )}
          {sent && (
            <div className="crux">
              <div className="crux-chip">
                <button
                  data-crux="shared"
                  onClick={() => replay(sent)}
                  title={'Replay ' + interval(sent) + ' at half speed'}
                >
                  <Play size={14} fill="currentColor" />
                  <span>Shared crux · {interval(sent)}</span>
                </button>
              </div>
            </div>
          )}
          <CruxList
            {...{ c, editing, watch, angle, cruxes }}
            keyboard={keyboard}
            edit={select}
            writeCrux={change}
            play={play}
            active={range?.crux}
          />
          {deleted && !cruxes.some(({ id }) => id === deleted.id) && (
            <p className="crux-deleted" role="status">
              Crux deleted
              {/* Takes the focus that went with the crux. */}
              <button
                autoFocus
                onClick={() => {
                  // Deleting it also took it off the other video it was paired with.
                  const { angle: _, ...single } = deleted
                  flushSync(() => change(single))
                  const chip = `[data-crux="${CSS.escape(single.id)}"]`
                  tools.current!.querySelector<HTMLElement>(chip)?.focus()
                }}
              >
                Undo
              </button>
            </p>
          )}
          {/* Last, so that it shares a row with the other occasional actions. */}
          <button
            className="mark-crux quiet"
            data-cue-mode={!playable ? 'offline' : manual ? 'manual' : 'video'}
            ref={mark}
            aria-keyshortcuts="m"
            onClick={(e) => add(e.detail === 0)}
          >
            <Flag size={16} /> {shared ? 'Save this crux' : manual ? 'Add timed cue' : 'Mark crux'}
          </button>
        </div>
      </div>
    </>
  )
}
