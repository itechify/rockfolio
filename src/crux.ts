export type Range = { start: number; end: number }
/** A private reference, never a copy of the other channel's cue or times.
 * Include both climb IDs because chapters share one set of video cues. */
type Angle = { owner: string; channel: string; climb: string; move: string }
export type Crux = Range & { id: string; cue: string; angle?: Angle }
/** Absolute video times, shared by all chapters of the same upload. */
export type Cruxes = Record<string, Crux[]>
export const cueLimit = 80

/** @param from Where the climb starts in a longer video, so that the crux leaves out the one before. */
export function capture(at: number, seconds: number, from = 0): Range {
  // Paused right at its start, the crux is the first move and not the end of the climb before.
  if (Math.abs(at - from) < 0.5) at = from + 0.5
  const end = Math.min(seconds, Math.max(0.5, Math.round(at * 2) / 2))
  return { start: Math.max(end - from >= 0.5 ? from : 0, end - 4), end }
}

export function nudge({ start, end }: Range, edge: keyof Range, by: number, seconds: number): Range {
  return edge === 'start'
    ? { start: Math.max(0, Math.min(end - 0.5, start + by)), end }
    : { start, end: Math.min(seconds, Math.max(start + 0.5, end + by)) }
}

function valid({ start, end }: Range, seconds: number) {
  return (
    typeof start === 'number' &&
    typeof end === 'number' &&
    Number.isSafeInteger(start * 2) &&
    Number.isSafeInteger(end * 2) &&
    start >= 0 &&
    end > start &&
    end <= seconds
  )
}

// Allow plain seconds too, so a numeric phone keyboard can enter any video time.
export function timedRange(from: string, to: string, seconds: number): Range | undefined {
  function parse(text: string) {
    const match = /^(?:(\d+):([0-5]\d)|([0-9]+))(\.5)?$/.exec(text.trim())
    if (!match) return NaN
    return Number(match[1] ?? 0) * 60 + Number(match[2] ?? match[3]) + (match[4] ? 0.5 : 0)
  }
  const range = { start: parse(from), end: parse(to) }
  if (valid(range, seconds)) return range
}

export function cruxHash(id: string, { start, end }: Range) {
  return '#climb/' + id + '/crux/' + start + '/' + end
}
export function parseCrux(hash: string, id: string, seconds: number): Range | undefined {
  const match = /^#climb\/([\w~-]+)\/crux\/(\d+(?:\.5)?)\/(\d+(?:\.5)?)$/.exec(hash)
  if (!match || match[1] !== id) return
  const range = { start: Number(match[2]), end: Number(match[3]) }
  if (valid(range, seconds)) return range
}

/** Missing on older shelves. Ignore damaged entries without losing the rest. */
export function readCruxes(value: unknown, duration: (video: string) => number): Cruxes {
  const result: Cruxes = {}
  if (!value || typeof value !== 'object') return result
  for (const [video, items] of Object.entries(value)) {
    if (!Array.isArray(items)) continue
    const seconds = duration(video)
    const seen = new Set<string>()
    const list: Crux[] = []
    for (const item of items) {
      if (
        !item ||
        !valid(item, seconds) ||
        typeof item.cue !== 'string' ||
        typeof item.id !== 'string' ||
        !item.id ||
        seen.has(item.id)
      )
        continue
      seen.add(item.id)
      const move: Crux = {
        id: item.id,
        start: item.start,
        end: item.end,
        cue: item.cue.slice(0, cueLimit),
      }
      if (item.angle) {
        const { owner, channel, climb, move: target } = item.angle
        if (
          [owner, channel, climb, target].every((s) => typeof s === 'string' && s.length > 0) &&
          owner.split('~')[0] === video &&
          climb.split('~')[0] !== video
        )
          move.angle = { owner, channel, climb, move: target }
      }
      list.push(move)
    }
    if (list.length && video !== '__proto__') result[video] = list
  }
  return result
}

export function transferred(text: string, videos: Map<string, number>) {
  try {
    return readCruxes(JSON.parse(text), (video) => videos.get(video) ?? 0)
  } catch {
    return {}
  }
}

/** Importing a backup twice adds each new mark once. One edited on either device stays in both versions. */
export function joinCruxes(own: Cruxes = {}, brought: Cruxes = {}) {
  const result = { ...own }
  for (const [video, list] of Object.entries(brought)) {
    const here = own[video] ?? []
    const ids = new Set(here.map((c) => c.id))
    // The original cue may have reached this device before the pairing.
    const links = new Map(list.map((c) => [c.id, c.angle]))
    const updated = here.map((item) => {
      const angle = links.get(item.id)
      return !item.angle && angle ? { ...item, angle } : item
    })
    const same = (a: Crux, b: Crux) => a.start === b.start && a.end === b.end && a.cue === b.cue
    const news = list.flatMap((item) => {
      if (!ids.has(item.id)) return [item]
      // A pairing joins the cue that is here, as it is written here.
      if (item.angle || here.some((mine) => same(mine, item))) return []
      let n = 2
      while (ids.has(item.id + '.' + n)) n++
      const { start, end, cue } = item
      return [{ id: item.id + '.' + n, start, end, cue }]
    })
    result[video] = [...updated, ...news]
  }
  return result
}
export const cruxCount = (n: number) => n + (n === 1 ? ' crux' : ' cruxes')

type Chapter = { start: number; length: number }

export function overlaps(c: Chapter, move: Range) {
  return move.end > c.start && move.start < c.start + c.length
}

export function chapterCues(c: Chapter & { videoId: string }, cruxes?: Cruxes) {
  return cruxes?.[c.videoId]?.filter((move) => overlaps(c, move)) ?? []
}
