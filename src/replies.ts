import { channel, problemOf, slug, type Climb } from './catalog.ts'
import { matchesBand, scales } from './circuit.ts'
import { isSent, type Marks } from './marks.ts'
import { sessionClimbs } from './session.ts'
import { sorts, type Band } from './view.ts'

export type Choice = { area: string; items: Climb[] }
export type Reply = { area: string; problems: Climb[]; name: string; band: Band | null }

// Explicit allowlist. Neither bookmarks nor previously received replies travel with a pick.
export function encodeReply({ area, problems, name, band }: Reply) {
  return JSON.stringify([channel.key, slug(area), problems.map((c) => c.id), name.trim(), band])
}

export function decodeReply(raw: string, choices: Choice[], grades: string[][]): Reply | undefined {
  if (raw.length > 512) return
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value) || value.length !== 5) return
    const [key, area, ids, name, band] = value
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
    return { area: choice.area, problems, name: name.trim(), band: band as Band | null }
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
