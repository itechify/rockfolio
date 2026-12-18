import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { repeatMove, shiftPair, type Pair } from './sync'

export function useTransport(starts: Pair, lengths: Pair, enabled: boolean) {
  const players = useRef<YT.Player[]>([])
  const alignTimer = useRef<number | undefined>(undefined)
  const [playing, setPlaying] = useState([false, false])
  const running = playing.some(Boolean)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState<ReturnType<typeof repeatMove> | null>(null)
  // The iframe reports seeks asynchronously. Keep rapid steps cumulative.
  const pending = useRef<{ at: Pair; until: number } | null>(null)
  /** The video that ended first, and how far ahead of it the other one was. */
  const first = useRef<{ side: number; lead: number } | null>(null)

  const ended = (p: YT.Player) => p.getPlayerState() === YT.PlayerState.ENDED
  /** Sending a video that ended past its end would play it again. */
  const stays = (p: YT.Player, to: number) => ended(p) && to >= p.getCurrentTime()
  const over = () => {
    const early = first.current
    return early && ended(players.current[early.side]) ? early : null
  }
  /** The time of the video that ended first goes on with the other one, so that they stay in step. */
  function positions(): Pair {
    if (pending.current && performance.now() < pending.current.until) return pending.current.at
    const at = players.current.map((p, i) => {
      const state = p.getPlayerState()
      return state === YT.PlayerState.UNSTARTED || state === YT.PlayerState.CUED
        ? starts[i]
        : p.getCurrentTime()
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
    players.current.forEach((p, i) => {
      if ((side === undefined || side === i) && !stays(p, at[i])) p.seekTo(at[i], true)
    })
  }
  function pause() {
    clearInterval(alignTimer.current)
    players.current.forEach((p) => p.pauseVideo())
  }
  function rate(value: number) {
    setSpeed(value)
    players.current.forEach((p) => p.setPlaybackRate(value))
  }
  function play(target?: Pair) {
    const feeds = players.current
    const from = target ?? positions()
    const rest = feeds.map((p, i) => (target ? stays(p, target[i]) : ended(p)))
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
    clearInterval(alignTimer.current)
    if (ended(players.current[1 - i])) return
    first.current = null
    const at = positions()
    first.current = { side: i, lead: at[1 - i] - at[i] }
  })
  function toggle() {
    if (running) pause()
    else play(players.current.every(ended) ? (loop?.from ?? starts) : undefined)
  }
  function move(by: number) {
    setLoop(null)
    seek(shiftPair(positions(), by, starts, limits()))
    // Fine steps are for inspecting a paused frame.
    if (!running || Math.abs(by) < 1) pause()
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
    const at = positions()
    if (at.some((t, i) => t < loop.from[i] - 1.5 || t > loop.to[i] + 1.5)) setLoop(null)
    else if (players.current.every(ended) || (running && at.some((t, i) => t >= loop.to[i]))) {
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
    speed,
    repeat,
    repeating: !!loop,
  }
}
