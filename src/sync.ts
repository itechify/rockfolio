export type Pair = [number, number]

/** Marks in comparison addresses have one decimal place and must precede the end. */
export function startAt(time: number, duration: number) {
  return Math.max(0, Math.min(Math.floor(time * 10 + 1e-8), Math.floor(duration * 10) - 1)) / 10
}

/** Limit the movement once for both players, preserving the gap even at either end. */
export function shiftPair(at: Pair, by: number, earliest: Pair, lengths: Pair): Pair {
  const available = at.map((t, i) =>
    by < 0 ? Math.max(0, t - earliest[i]) : Math.max(0, lengths[i] - 0.1 - t),
  )
  const delta = Math.sign(by) * Math.min(Math.abs(by), ...available)
  return [at[0] + delta, at[1] + delta]
}

/** Near the beginning, fill out the five seconds ahead, as in the single video player. */
export function repeatMove(at: Pair, starts: Pair, lengths: Pair) {
  const from = shiftPair(at, -5, starts, lengths)
  const span = Math.min(5, ...lengths.map((length, i) => length - from[i]))
  return { from, to: [from[0] + span, from[1] + span] as Pair }
}
