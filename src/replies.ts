import { channel, problemOf, slug, type Climb } from './catalog.ts'
import { matchesBand, scales } from './circuit.ts'
import { isSent, today, type Marks } from './marks.ts'
import { sessionClimbs } from './session.ts'
import { sorts, type Band } from './view.ts'

export type Choice = { area: string; items: Climb[] }
type Revision = { weekend: string; id: string; revision: number }
export type Reply = {
  area: string
  problems: Climb[]
  name: string
  band: Band | null
  stamp?: Revision
}

/** Keep the other endpoint unless the edit crosses it or switches grading systems. */
export function editBand(band: Band | null, end: 0 | 1, grade: string, grades: string[][]): Band | null {
  const scale = grades.find((s) => s.includes(grade))
  if (!scale) return null
  const low = end === 0 ? grade : (band?.[0] ?? grade)
  const high = end === 1 ? grade : (band?.[1] ?? grade)
  const from = scale.indexOf(low)
  return from >= 0 && from <= scale.indexOf(high) ? [low, high] : [grade, grade]
}

/** If the forecast is unavailable, use the coming Saturday on the visitor's calendar. */
export function nextSaturday(now = new Date()) {
  const day = new Date(now)
  day.setDate(day.getDate() + 6 - day.getDay())
  return today(day)
}

export function weekendLabel(weekend: string) {
  const saturday = new Date(weekend + 'T12:00Z')
  const sunday = new Date(+saturday + 86400000)
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(saturday, sunday)
}

// Explicit allowlist. Neither bookmarks nor previously received replies travel with a pick.
export function encodeReply({ area, problems, name, band, stamp }: Reply) {
  const fields = [channel.key, slug(area), problems.map((c) => c.id), name.trim(), band]
  return JSON.stringify(stamp ? [...fields, stamp.weekend, stamp.id, stamp.revision] : fields)
}

export type Draft = { included: string[]; area: string }

/** Encoded picks include the sender ID and revision. A revised pick needs a new opt-in. */
export function restoreDraft(raw: string | null, replies: Reply[]): Draft {
  const empty = { included: [], area: '' }
  if (!raw) return empty
  try {
    const draft = JSON.parse(raw)
    if (!Array.isArray(draft?.included)) return empty
    const included = replies.map(encodeReply).filter((key) => draft.included.includes(key))
    const area =
      included.length === draft.included.length && replies.some((r) => r.area === draft.area)
        ? draft.area
        : ''
    return { included, area }
  } catch {
    return empty
  }
}

/** Opening an earlier link again must not roll back a revised pick. */
export function receiveReply(existing: Reply[], incoming: Reply) {
  const stamp = incoming.stamp
  const same = (r: Reply) =>
    stamp
      ? r.stamp?.id === stamp.id && r.stamp.weekend === stamp.weekend
      : encodeReply(r) === encodeReply(incoming)
  const previous = existing.find(same)
  if (previous?.stamp && stamp && previous.stamp.revision >= stamp.revision) return existing
  return [incoming, ...existing.filter((r) => !same(r))].slice(0, 12)
}

export function decodeReply(raw: string, choices: Choice[], grades: string[][]): Reply | undefined {
  if (raw.length > 512) return
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value) || ![5, 8].includes(value.length)) return
    const [key, area, ids, name, band, weekend, id, revision] = value
    let stamp: Revision | undefined
    if (value.length === 8) {
      if (
        typeof weekend !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(weekend) ||
        new Date(weekend + 'T12:00Z').getUTCDay() !== 6 ||
        !new Date(weekend + 'T12:00Z').toISOString().startsWith(weekend) ||
        typeof id !== 'string' ||
        !/^[a-zA-Z0-9-]{8,64}$/.test(id) ||
        !Number.isSafeInteger(revision) ||
        revision < 1
      )
        return
      stamp = { weekend, id, revision }
    }
    const choice = choices.find((c) => slug(c.area) === area)
    if (
      key !== channel.key ||
      !choice ||
      typeof name !== 'string' ||
      name.length > 32 ||
      !Array.isArray(ids) ||
      ids.length > 2
    )
      return
    const problems: Climb[] = []
    for (const id of ids) {
      const c = choice.items.find((c) => c.id === id)
      if (!c || problems.some((p) => problemOf(p.id) === problemOf(c.id))) return
      problems.push(c)
    }
    if (
      band !== null &&
      (!Array.isArray(band) ||
        band.length !== 2 ||
        !grades.some(
          (scale) => scale.includes(band[0]) && scale.indexOf(band[0]) <= scale.indexOf(band[1]),
        ))
    )
      return
    return {
      area: choice.area,
      problems,
      name: name.trim(),
      band: band as Band | null,
      ...(stamp && { stamp }),
    }
  } catch {
    return
  }
}

export function overlap({ area, problems, band }: Reply, catalog: Climb[], marks: Marks) {
  const todo = new Set(marks.saved.filter((id) => !isSent(marks, id)).map(problemOf))
  const shared = problems.filter((c) => todo.has(problemOf(c.id)))
  const scale = band && scales(catalog).find((s) => s.includes(band[0]))
  const warmups =
    band && scale
      ? sessionClimbs(
          catalog
            .filter(
              (c) =>
                c.area === area &&
                !problems.some((p) => problemOf(p.id) === problemOf(c.id)) &&
                matchesBand(c, band, scale),
            )
            .sort(sorts.Easiest),
        ).slice(0, 2)
      : []
  return { shared, warmups }
}
