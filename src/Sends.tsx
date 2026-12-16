import { CircleCheck } from 'lucide-react'
import { groupBy, type Climb } from './catalog'
import { sentOn, type Marks } from './marks'
import { extendGrade, gradeLabel, gradeRange, isBoulderGrade, matchesGrade } from './view'

/** What the visitor has sent, as a green bar for each grade. Choosing one lists its climbs. */
export function Sends({
  grades,
  items,
  marks,
  grade,
  choose,
}: {
  grades: string[]
  /** Sent climbs of every grade that pass the other filters. */
  items: Climb[]
  marks: Marks
  grade: string
  choose: (grade: string) => void
}) {
  const count = (g: string) => items.filter((c) => c.filters.includes(g)).length
  const scale = grades.filter(isBoulderGrade)
  const sent = scale.filter(count)
  if (sent.length < 2) return null
  const bars = scale.slice(scale.indexOf(sent[0]), scale.indexOf(sent.at(-1)!) + 1)
  const tallest = Math.max(...bars.map(count))
  // Without a date the year is empty, which sorts last.
  const years = groupBy(items, (c) => sentOn(marks, c.id).slice(0, 4)).sort(([a], [b]) =>
    b.localeCompare(a),
  )
  return (
    <section className="sends" aria-label="Sent by grade">
      <p>
        <CircleCheck size={16} />
        {years[0][0]
          ? years
              .map(([year, list]) => list.length + (year ? ' in ' + year : ' without a date'))
              .join(', ')
          : 'Sent by grade'}
      </p>
      <div className="bars">
        {bars.map((g) => (
          <button
            key={g}
            disabled={!count(g)}
            aria-pressed={!!gradeRange(grade) && matchesGrade({ filters: [g] } as Climb, grade)}
            aria-label={gradeLabel(g) + ', ' + count(g) + ' sent'}
            onClick={() => choose(extendGrade(grade, g))}
          >
            <small>{count(g) || ''}</small>
            <i style={{ height: Math.round((count(g) / tallest) * 44) }} />
            <span>{g === 'V-Easy' ? 'Easy' : g}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
