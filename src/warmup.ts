import { problemOf, type Climb } from './catalog.ts'
import { distance } from './geo.ts'
import { number } from './here.ts'
import type { Marks } from './marks.ts'

// Count steps on the printed scale, including grades absent from this catalog.
// Use the closest ends of split grades so the warm-up is unambiguously easier.
function steps({ grade, filters }: Climb) {
  const route = grade.match(/^5\.(\d+)([a-d])?(?:\/([a-d]))?([+-])?$/)
  if (route) {
    const [, n, a, b, sign] = route
    const base = +n < 10 ? +n : 10 + (+n - 10) * 4
    if (+n < 10) return { scale: 'YDS', low: base, high: base }
    // An unsplit 5.10 could be anywhere from 5.10a to 5.10d.
    const low = a ? 'abcd'.indexOf(a) : sign === '+' ? 2 : 0
    const high = a ? 'abcd'.indexOf(b || a) : sign === '-' ? 1 : 3
    return { scale: 'YDS', low: base + low, high: base + high }
  }
  const font = grade.match(/^([4-9])([abc])?(\+|\/\+)?$/i)
  if (font) {
    const [, n, letter = 'a', plus] = font
    const base = +n * 6 + 'abc'.indexOf(letter.toLowerCase()) * 2
    return { scale: 'Font', low: base + Number(plus === '+'), high: base + Number(!!plus) }
  }
  if (!filters.length || !filters.every((g) => /^V(\d+|-Easy)$/.test(g))) return
  const values = filters.map((g) => (g === 'V-Easy' ? -1 : Number(g.slice(1))))
  return { scale: 'V', low: Math.min(...values), high: Math.max(...values) }
}

export function warmupDistance(meters: number, metric: boolean) {
  const units = metric ? meters : meters * 3.28084
  const step = metric ? 10 : 50
  return (
    (units < step ? 'Under ' + step : number(Math.round(units / step) * step)) + (metric ? ' m' : ' ft')
  )
}

/** An explicitly chosen warm-up stays ahead of the project list, even on a shorter walk back. */
export function withWarmup(first: Climb | undefined, items: Climb[]) {
  return first ? [first, ...items] : items
}

/** Pass just the project's channel. Other channels may have different grades or no ratings. */
export function projectWarmup(project: Climb, catalog: Climb[], marks: Marks, planned: string[] = []) {
  const target = steps(project)
  if (!target || !project.point) return
  const hidden = marks.sent.filter((id) => !marks.saved.includes(id))
  const exclude = new Set([project.id, ...planned, ...hidden].map(problemOf))
  const options = []
  for (const climb of catalog) {
    if (
      climb.area !== project.area ||
      climb.type !== project.type ||
      !climb.point ||
      exclude.has(problemOf(climb.id))
    )
      continue
    const level = steps(climb)
    if (!level || level.scale !== target.scale) continue
    const gap = target.low - level.high
    if (gap < 1) continue
    const rock =
      climb.crag &&
      climb.crag === project.crag &&
      climb.crag !== climb.sector &&
      climb.crag !== project.sector &&
      !/ area$/i.test(climb.crag)
    const sector = climb.sector && climb.sector === project.sector
    const reason = rock
      ? climb.type === 'Route'
        ? 'Same crag'
        : 'Same boulder'
      : sector
        ? 'Same sector'
        : ''
    // Match the viewer's nearby radius. Never measure to the middle of an area.
    const meters = project.precise && climb.precise ? distance(project.point, climb.point) : undefined
    if (meters === undefined ? !reason : meters >= 800) continue
    options.push({
      climb,
      meters,
      reason,
      gap,
      ideal: gap >= 2 && gap <= 4,
      proximity: rock ? 0 : sector ? 1 : 2,
    })
  }
  return options
    .sort(
      (a, b) =>
        Number(b.climb.precise) - Number(a.climb.precise) ||
        Number(b.ideal) - Number(a.ideal) ||
        (!a.ideal ? b.gap - a.gap : 0) ||
        a.proximity - b.proximity ||
        (a.meters ?? 0) - (b.meters ?? 0) ||
        (b.climb.rating ?? -1) - (a.climb.rating ?? -1),
    )
    .at(0)
}
