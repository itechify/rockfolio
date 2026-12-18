import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { repeatMove, shiftPair, type Pair } from './sync'

/** The speed goes along from a video to its comparison, and from one comparison to the next. */
export const pace = { last: 1 }
export function useTransport(
  starts: Pair,
  lengths: Pair,
  enabled: boolean,
  speed: number,
  setSpeed: (speed: number) => void,
) {
  const players = useRef<YT.Player[]>([])
  const alignTimer = useRef<number | undefined>(undefined)
  const [playing, setPlaying] = useState([false, false])
  const running = playing.some(Boolean)
  const [loop, setLoop] = useState<ReturnType<typeof repeatMove> | null>(null)
  // The iframe reports seeks asynchronously. Keep rapid steps cumulative.
  const pending = useRef<{ at: Pair; until: number } | null>(null)
  /** The video that ended first, and how far ahead of it the other one was. */
  const first = useRef<{ side: number; lead: number } | null>(null)
  /** Where both were a moment ago, and when the controls last sent one to its beginning. */
  const seen = useRef<Pair | null>(null)
  const restarted = useRef(-Infinity)
  /** Where each ends. The lengths are in whole seconds, so the players correct them. */
  const ends = useRef<Pair>([...lengths])

  /** Held at its end, where the player can say that it paused at its beginning. */
  const held = useRef([false, false])
  /** Which had already stopped at their end, so that only the visitor can have started them over. */
  const rested = useRef([false, false])

  const ended = (i: number) => {
    const state = players.current[i].getPlayerState()
    return state === YT.PlayerState.ENDED || (held.current[i] && state === YT.PlayerState.PAUSED)
  }
  const ending = (i: number, time: number) => time > lengths[i] - 1.2
  /** Sending a video that ended past its end would play it again. */
  const stays = (i: number, to: number) => ended(i) && to >= ends.current[i]
  const over = () => {
    const early = first.current
    return early && ended(early.side) ? early : null
  }
  /** The time of the video that ended first goes on with the other one, so that they stay in step. */
  function positions(): Pair {
    if (pending.current && performance.now() < pending.current.until) return pending.current.at
    const at = players.current.map((p, i) => {
      const state = p.getPlayerState()
      if (state === YT.PlayerState.UNSTARTED || state === YT.PlayerState.CUED) return starts[i]
      return ended(i) ? ends.current[i] : p.getCurrentTime()
    }) as Pair
    const early = over()
    if (early) at[early.side] = Math.max(at[early.side], at[1 - early.side] - early.lead)
    return at
  }
  /** The end of the video that ended first no longer holds back the other one. */
  const limits = () => lengths.map((length, i) => (over()?.side === i ? Infinity : length)) as Pair
  function seek(at: Pair, side?: number) {
    clearInterval(alignTimer.current)
    pending.current = { at, until: performance.now() + 700 }
    if (Math.min(...at) < 1) restarted.current = performance.now()
    players.current.forEach((p, i) => {
      if ((side !== undefined && side !== i) || stays(i, at[i])) return
      held.current[i] = false
      p.seekTo(at[i], true)
    })
  }
  function pause() {
    clearInterval(alignTimer.current)
    players.current.forEach((p) => p.pauseVideo())
  }
  function rate(value: number) {
    setSpeed(value)
    pace.last = value
    players.current.forEach((p) => p.setPlaybackRate(value))
  }
  function play(target?: Pair) {
    const feeds = players.current
    const from = target ?? positions()
    const rest = feeds.map((_, i) => (target ? stays(i, target[i]) : ended(i)))
    if (target) seek(target)
    else
      feeds.forEach((p, i) => {
        const state = p.getPlayerState()
        if (from[i] && (state === YT.PlayerState.UNSTARTED || state === YT.PlayerState.CUED))
          p.seekTo(from[i], true)
      })
    pending.current = null
    feeds.forEach((p, i) => {
      p.setPlaybackRate(speed)
      if (!rest[i]) p.playVideo()
    })
    // Correct unequal startup buffering once. Leave subsequent manual scrubbing alone.
    clearInterval(alignTimer.current)
    if (rest.some(Boolean)) return
    const deadline = performance.now() + 7500
    alignTimer.current = window.setInterval(() => {
      if (performance.now() > deadline) return clearInterval(alignTimer.current)
      if (feeds.some((p) => p.getPlayerState() !== YT.PlayerState.PLAYING)) return
      const elapsed = feeds.map((p, i) => p.getCurrentTime() - from[i])
      const slower = Math.min(...elapsed)
      if (slower < 0.18) return
      clearInterval(alignTimer.current)
      const faster = elapsed[0] > elapsed[1] ? 0 : 1
      if (elapsed[faster] - slower > 0.3) feeds[faster].seekTo(from[faster] + slower, true)
    }, 120)
  }
  const stateChanged = useEffectEvent((i: number, state: number) => {
    const active = state === YT.PlayerState.PLAYING || state === YT.PlayerState.BUFFERING
    setPlaying((prev) => prev.map((p, index) => (index === i ? active : p)))
    if (!enabled || state !== YT.PlayerState.ENDED) return
    const time = players.current[i].getCurrentTime()
    // A Short held at its end says it is at its beginning.
    if (!ending(i, time)) return
    ends.current[i] = time
    if (!ended(1 - i)) first.current = null
    finish(i, positions())
  })
  function finish(i: number, at: Pair) {
    clearInterval(alignTimer.current)
    if (!ended(1 - i)) first.current = { side: i, lead: at[1 - i] - at[i] }
  }
  /** YouTube can start a Short over without saying that it ended. Hold it at its end instead. */
  const look = useEffectEvent(() => {
    const before = seen.current
    const at = players.current.map((p) => p.getCurrentTime()) as Pair
    seen.current = at
    const stopped = rested.current
    rested.current = [ended(0), ended(1)]
    players.current.forEach((p, i) => {
      if (stopped[i] && p.getPlayerState() === YT.PlayerState.PLAYING) held.current[i] = false
    })
    // Anywhere else, its own controls have moved it.
    at.forEach((t, i) => t >= 1 && !ending(i, t) && (held.current[i] = false))
    if (!before || performance.now() - restarted.current < 1500) return
    const i = at.findIndex((t, i) => t < 1 && ending(i, before[i]) && !stopped[i])
    if (i < 0) return
    ends.current[i] = before[i]
    finish(i, before)
    held.current[i] = true
    // Until the player has paused.
    pending.current = { at: before, until: performance.now() + 300 }
    players.current[i].pauseVideo()
    players.current[i].seekTo(before[i], true)
  })
  useEffect(() => {
    if (!enabled || !running) return
    seen.current = null
    const timer = setInterval(look, 100)
    return () => clearInterval(timer)
  }, [enabled, running])
  function toggle() {
    if (running) pause()
    else play([0, 1].every(ended) ? (loop?.from ?? starts) : undefined)
  }
  function move(by: number) {
    setLoop(null)
    const to = shiftPair(positions(), by, [0, 0], limits())
    const back = players.current.filter((_, i) => ended(i) && !stays(i, to[i]))
    seek(to)
    // Fine steps are for inspecting a paused frame.
    if (!running || Math.abs(by) < 1) pause()
    else back.forEach((p) => p.playVideo())
  }
  function replay() {
    setLoop(null)
    play(starts)
  }
  function repeat() {
    if (loop) return setLoop(null)
    const range = repeatMove(positions(), starts, limits())
    setLoop(range)
    play(range.from)
  }
  const checkLoop = useEffectEvent(() => {
    if (!loop) return
    look()
    const at = positions()
    if (at.some((t, i) => t < loop.from[i] - 1.5 || t > loop.to[i] + 1.5)) setLoop(null)
    else if ([0, 1].every(ended) || (running && at.some((t, i) => t >= loop.to[i]))) {
      play(loop.from)
      return true
    }
  })
  useEffect(() => {
    if (!enabled || !loop) return
    let settle = performance.now() + 700
    const timer = setInterval(() => {
      if (performance.now() >= settle && checkLoop()) settle = performance.now() + 700
    }, 100)
    return () => clearInterval(timer)
  }, [enabled, loop])
  useEffect(() => () => clearInterval(alignTimer.current), [enabled])
  function align(at: Pair, side?: number) {
    setLoop(null)
    // Leave the other video where the climber scrubbed it, ready to mark next.
    const target: Pair = [...at]
    if (side !== undefined) target[1 - side] = positions()[1 - side]
    seek(target, side)
    pause()
  }
  return {
    players,
    stateChanged,
    positions,
    align,
    running,
    toggle,
    replay,
    move,
    rate,
    repeat,
    repeating: !!loop,
  }
}
