import { areas, difficulty, otherBeta, type Climb, type Point } from './catalog.ts'
import { awayLabel, nearestOrder } from './geo.ts'
import { noMarks, type Marks } from './marks.ts'
import {
  filterClimbs,
  gradeOrder,
  gradeRange,
  matchesGrade,
  suggest,
  type Scope,
  type View,
} from './view.ts'

/** Only compare grades on the same scale. Unknown and colour grades have no neighbours. */
export function neighbours(items: Climb[], grade: string) {
  const range = gradeRange(grade)
  const route = grade.startsWith('5.') ? difficulty(grade) : null
  if (!range && route === null) return []
  const [low, high] = range ?? [route!, route!]
  const steps = gradeOrder(items)
    .flatMap((grade) => {
      const value = range ? gradeRange(grade)?.[0] : grade.startsWith('5.') ? difficulty(grade) : null
      return value == null ? [] : [{ grade, value }]
    })
    .sort((a, b) => a.value - b.value)
  return [
    steps.filter((step) => step.value < low).at(-1),
    steps.find((step) => step.value > high),
  ].flatMap((step) =>
    step ? [{ grade: step.grade, items: items.filter((c) => matchesGrade(c, step.grade)) }] : [],
  )
}

function origin(scope: Scope): Point | null {
  if (scope.kind === 'area') return areas[scope.label]?.center ?? null
  if ('box' in scope) {
    const [west, south, east, north] = scope.box
    return [(west + east) / 2, (south + north) / 2]
  }
  return null
}

const changes = [
  { label: 'Any rating', patch: { rating: -1 } },
  { label: 'Any type', patch: { type: '' } },
  { label: 'Any grade', patch: { grade: '', bucket: false } },
  { label: 'Remove search', patch: { q: '' } },
] as const

/** Called only for an empty list. Every proposal keeps saved lists, notes and comparison eligibility. */
export function rescue(list: Climb[], view: View, marks: Marks = noMarks, metric = false) {
  const matching = (patch: Partial<View>) => {
    const items = filterClimbs(list, { ...view, ...patch }, marks)
    return view.page === 'Compare' ? items.filter(otherBeta) : items
  }
  const { grade, scope, q, type, rating } = view
  const anyGrade = grade ? matching({ grade: '' }) : []
  const grades = neighbours(anyGrade, grade)
  const searched = q.trim() ? matching({ q: '' }) : []
  const correction = searched.length ? suggest(q, searched) : ''
  const outside = scope ? matching({ scope: null }) : []
  const from = scope && origin(scope)
  const nearby = from
    ? nearestOrder(
        outside.filter((c) => c.point),
        from,
      )
        .slice(0, 2)
        .map((c) => ({ c, distance: awayLabel(from, c, metric) }))
    : []

  const combined = [grade, type, rating !== -1, q.trim(), scope].filter(Boolean).length > 1
  const relax = changes
    .flatMap(({ label, patch }) => {
      if (('rating' in patch && rating === -1) || ('type' in patch && !type)) return []
      if ('q' in patch && !combined) return []
      const count =
        'grade' in patch ? anyGrade.length : 'q' in patch ? searched.length : matching(patch).length
      return count ? [{ label, patch, count }] : []
    })
    .sort((a, b) => b.count - a.count)[0]
  return { correction, grades, relax, nearby, wider: outside.length }
}

export type Rescue = ReturnType<typeof rescue>

/** A spelling fix keeps every filter. Prefer staying put for grades and keeping a named climb for searches. */
export function ranked(help: Rescue, view: View, channels: number) {
  const available = {
    spelling: !!help.correction,
    grades: !!help.grades.length,
    outside: !!help.wider,
    relax: !!help.relax,
    channels: channels > 0,
  }
  const order: (keyof typeof available)[] = ['spelling', 'grades']
  if (view.q.trim() || view.scope?.kind === 'map') order.push('outside', 'relax', 'channels')
  else if (help.grades.length && !view.type && view.rating === -1)
    order.push('outside', 'channels', 'relax')
  else order.push('relax', 'outside', 'channels')
  return order.filter((kind) => available[kind]).slice(0, 3)
}
