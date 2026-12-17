/** Lock once, after enough travel to distinguish a drag from a tap. */
export function direction(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return 'pending'
  return Math.abs(dy) > Math.abs(dx) * 1.3 ? 'vertical' : 'horizontal'
}

/** Flicks can be short. Closing the first climb always takes a deliberate pull. */
export function release(dy: number, ms: number, height: number, first: boolean, single: boolean) {
  const distance = Math.abs(dy)
  if (dy > 0 && first) return distance >= Math.min(160, height * 0.2) ? 'close' : 0
  if (single) return 0
  const flick = distance >= 40 && distance / Math.max(ms, 1) >= 0.55
  if (flick || distance >= Math.min(100, height * 0.14)) return dy < 0 ? 1 : -1
  return 0
}
