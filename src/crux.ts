export type Range = { start: number; end: number }
/** A private reference, never a copy of the other channel's cue or times.
 * Include both climb IDs because chapters share one set of video cues. */
export type Angle = { owner: string; channel: string; climb: string; move: string }
export type Crux = Range & { id: string; cue: string; angle?: Angle }
/** Absolute video times, shared by all chapters of the same upload. */
export type Cruxes = Record<string, Crux[]>
export const cueLimit = 80

export function capture(at: number, seconds: number): Range {
  const end = Math.min(seconds, Math.max(0.5, Math.round(at * 2) / 2))
  return { start: Math.max(0, end - 4), end }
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

/** Importing a backup twice keeps local edits and adds each new mark once. */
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
    result[video] = [...updated, ...list.filter((c) => !ids.has(c.id))]
  }
  return result
}
export const cruxCount = (n: number) => n + (n === 1 ? ' crux' : ' cruxes')

/** A chapter can have its own focus, even when the video has no timed cues.
 * A star records the cue as it was then. An empty move clears the star. */
export type CueEvent = {
  at: number
  day: string
  kind: 'star' | 'correction'
  move: string
  text: string
}
export type Practice = Record<string, CueEvent[]>

/** Private timeline, oldest first. Pass the climb ID (including any ~chapter).
 * Correction events without a move belong to the whole climb. */
export function cueHistory(marks: { practice?: Practice }, id: string): readonly CueEvent[] {
  return marks.practice?.[id] ?? []
}

type Chapter = { start: number; length: number }

export function overlaps(c: Chapter, move: Range) {
  return move.end > c.start && move.start < c.start + c.length
}

export function chapterCues(c: Chapter & { videoId: string }, cruxes?: Cruxes) {
  return cruxes?.[c.videoId]?.filter((move) => overlaps(c, move)) ?? []
}

export function nextMove(
  marks: { practice?: Practice; cruxes?: Cruxes },
  c: Chapter & { id: string; videoId: string },
  editing?: number,
) {
  const events = [...cueHistory(marks, c.id)].reverse()
  const star = events.find((event) => event.kind === 'star')
  const move = marks.cruxes?.[c.videoId]?.find((item) => item.id === star?.move && overlaps(c, item))
  const lastFor = (id: string) =>
    events.find((event) => event.kind === 'correction' && event.at !== editing && event.move === id)
  const correction = (move && lastFor(move.id)) ?? lastFor('')
  return { move, correction }
}

const eventKey = ({ at, day, kind, move, text }: CueEvent) => JSON.stringify([at, day, kind, move, text])

function combined(events: CueEvent[]) {
  const unique = new Map(events.map((event) => [eventKey(event), event]))
  return [...unique.values()].sort((a, b) => a.at - b.at)
}

export function readPractice(value: unknown, wanted: (id: string) => boolean): Practice {
  const result: Practice = {}
  if (!value || typeof value !== 'object') return result
  for (const [id, events] of Object.entries(value)) {
    if (!wanted(id) || id === '__proto__' || !Array.isArray(events)) continue
    const valid: CueEvent[] = []
    for (const event of events) {
      if (!event || typeof event !== 'object') continue
      const { at, day, kind, move, text } = event
      if (
        !Number.isSafeInteger(at) ||
        at < 0 ||
        !Number.isFinite(new Date(at).getTime()) ||
        typeof day !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        !new Date(day).toISOString().startsWith(day) ||
        (kind !== 'star' && kind !== 'correction') ||
        typeof move !== 'string' ||
        typeof text !== 'string'
      )
        continue
      const short = text.slice(0, cueLimit).trim()
      if (kind === 'star' || short) valid.push({ at, day, kind, move, text: short })
    }
    if (valid.length) result[id] = combined(valid)
  }
  return result
}

export function joinPractice(own: Practice = {}, brought: Practice = {}): Practice {
  const result = { ...own }
  for (const [id, events] of Object.entries(brought))
    result[id] = combined([...(own[id] ?? []), ...events])
  return result
}

/** Remove imported events, preserving a starred cue used for a later correction. */
export function undoPractice(now: Practice, before: Practice = {}, after: Practice = {}) {
  const result: Practice = {}
  for (const [id, events] of Object.entries(now)) {
    const previous = new Set(before[id]?.map(eventKey))
    const imported = new Set(after[id]?.map(eventKey).filter((key) => !previous.has(key)))
    const kept = events.filter((event) => !imported.has(eventKey(event)))
    const latest = events.filter((e) => e.kind === 'star').at(-1)
    if (
      latest?.move &&
      !kept.includes(latest) &&
      kept.some((e) => e.at >= latest.at && e.move === latest.move)
    )
      kept.push(latest)
    if (kept.length) result[id] = combined(kept)
  }
  return result
}
