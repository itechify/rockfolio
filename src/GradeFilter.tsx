import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { BarChart3, X } from 'lucide-react'
import { groupBy, type Climb } from './catalog'
import { extendGrade, gradeLabel, isBoulderGrade, matchesGrade, wholeGrade } from './view'
import { european } from './grades'
import { bothGrades, number } from './here'
import { Dropdown, GradeSources, gradeText } from './ui'

/** On a phone the menu is as tall as its grades, so near the bottom of the screen it moves up over its button. */
function Head({ children }: { children: ReactNode }) {
  const head = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = head.current!.closest<HTMLElement>('.popover')!
    const fit = () => {
      menu.style.marginTop = ''
      if (!matchMedia('(max-width: 780px)').matches) return
      const below = menu.getBoundingClientRect().bottom + 8 - innerHeight
      if (below > 0) menu.style.marginTop = -below + 'px'
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  })
  return (
    <div className="grade-head" ref={head}>
      {children}
    </div>
  )
}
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
          items.flatMap((c) => [...new Set(c.filters.map(wholeGrade))]),
          (g) => g,
        ).map(([g, list]) => [g, list.length]),
      ),
    [items],
  )
  // The field above redraws this on every keystroke, menu open or not.
  const matching = useMemo(() => items.filter((c) => matchesGrade(c, grade)).length, [items, grade])
  const count = (g: string) => counts.get(g) ?? 0
  const bars = grades.filter(isBoulderGrade)
  const picked = wholeGrade(grade)
  const others = [...new Set(grades.map(wholeGrade))].filter(
    (g) => !isBoulderGrade(g) && (count(g) || g === picked),
  )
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
      <Head>
        <strong>{gradeText(gradeLabel(grade)) || 'Any grade'}</strong>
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
        {/* The menu can cover the button that closes it. */}
        <button
          className="grade-close"
          aria-label="Close grades"
          onClick={(e) => {
            const toggle = e.currentTarget.closest('.dropdown')!.querySelector('button')!
            toggle.focus()
            toggle.click()
          }}
        >
          <X size={18} />
        </button>
      </Head>
      <GradeSources items={items} />
      {plotted && (
        <div className="bars" role="group" aria-label="Boulder grades">
          {bars.map((g) => (
            <button
              key={g}
              className={count(g) ? undefined : 'none'}
              aria-pressed={covered(g)}
              aria-label={[g, bothGrades && european(g), plural(count(g))].filter(Boolean).join(', ')}
              title={plural(count(g))}
              onClick={() => choose(extendGrade(grade, g))}
            >
              <i style={{ height: `calc(${(count(g) / tallest).toFixed(3)} * var(--bar))` }} />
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
            <button key={g} aria-pressed={g === picked} onClick={() => choose(extendGrade(grade, g))}>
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
