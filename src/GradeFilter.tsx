import { useMemo } from 'react'
import { BarChart3 } from 'lucide-react'
import { groupBy, type Climb } from './catalog'
import { extendGrade, gradeLabel, isBoulderGrade, matchesGrade } from './view'
import { european } from './grades'
import { bothGrades, number } from './here'
import { Dropdown, GradeSources, gradeText } from './ui'

const plural = (n: number) => number(n) + (n === 1 ? ' climb' : ' climbs')
/** `items` are the climbs that pass every other filter, so each bar shows what it would list. */
export function GradeFilter({
  grades,
  items,
  grade,
  choose,
}: {
  grades: string[]
  items: Climb[]
  grade: string
  choose: (grade: string) => void
}) {
  const counts = useMemo(
    () =>
      new Map(
        groupBy(
          items.flatMap((c) => c.filters),
          (g) => g,
        ).map(([g, list]) => [g, list.length]),
      ),
    [items],
  )
  // The field above redraws this on every keystroke, menu open or not.
  const matching = useMemo(() => items.filter((c) => matchesGrade(c, grade)).length, [items, grade])
  const count = (g: string) => counts.get(g) ?? 0
  const bars = grades.filter(isBoulderGrade)
  const others = grades.filter((g) => !isBoulderGrade(g) && (count(g) || g === grade))
  const tallest = Math.max(1, ...bars.map(count))
  const covered = (g: string) => !!grade && matchesGrade({ filters: [g] }, grade)
  // With only routes left, the V plot is empty and only single grades can be chosen.
  const plotted = bars.some((g) => count(g) || covered(g))
  return (
    <Dropdown
      stay
      active={!!grade}
      kind="grade-filter"
      name={grade && 'Grade: ' + gradeLabel(grade)}
      label={
        <>
          <BarChart3 />
          <span>{gradeLabel(grade) || 'Grade'}</span>
        </>
      }
    >
      <div className="grade-head">
        <strong>
          {gradeText(gradeLabel(grade)) || 'Any grade'}
        </strong>
        <span>{plural(matching)}</span>
        {grade && (
          <button
            onClick={(e) => {
              // The button goes away with the choice, and the menu closes once nothing in it has focus.
              e.currentTarget.closest('.dropdown')?.querySelector('button')?.focus()
              choose('')
            }}
          >
            Any grade
          </button>
        )}
      </div>
      <GradeSources items={items} />
      {plotted && (
        <div className="bars" role="group" aria-label="Boulder grades">
          {bars.map((g) => (
            <button
              key={g}
              disabled={!count(g) && !covered(g)}
              aria-pressed={covered(g)}
              aria-label={[g, bothGrades && european(g), plural(count(g))].filter(Boolean).join(', ')}
              title={plural(count(g))}
              onClick={() => choose(extendGrade(grade, g))}
            >
              <i style={{ height: Math.round((count(g) / tallest) * 70) }} />
              <span>{g === 'V-Easy' ? 'Easy' : g}</span>
              {bothGrades && <small>{european(g).split('/')[0]}</small>}
            </button>
          ))}
        </div>
      )}
      <p className="grade-hint">
        {plotted ? 'Choose one grade, or two for a range.' : 'Choose one grade.'}
      </p>
      {others.length > 0 && (
        <div className="chips" role="group" aria-label="Other grades">
          {others.map((g) => (
            <button key={g} aria-pressed={g === grade} onClick={() => choose(extendGrade(grade, g))}>
              {g}{' '}
              <small>
                {count(g)}
                <span className="sr">{count(g) === 1 ? ' climb' : ' climbs'}</span>
              </small>
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  )
}
