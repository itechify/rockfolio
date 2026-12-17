import { Check, CircleCheck } from 'lucide-react'
import { progress, sendCharts } from './sendStats'
import { groupBy, type Climb } from './catalog'
import { sendDays, sendId, type Marks } from './marks'
import { gradeLabel } from './view'

/** What the visitor has sent, as a green bar for each grade. Choosing one lists its climbs. */
export function Sends({
  grades,
  items,
  marks,
  grade,
  bucket,
  choose,
}: {
  grades: string[]
  /** Sent climbs of every grade that pass the other filters. */
  items: Climb[]
  marks: Marks
  grade: string
  bucket?: boolean
  choose: (grade: string, bucket: boolean) => void
}) {
  if (!items.length) return null
  const ascents = items.flatMap((c) =>
    sendDays(marks, sendId(marks, c.id) ?? '').map((day) => ({ c, day })),
  )
  const { charts, split, sources } = sendCharts(
    ascents.map((a) => a.c),
    grades,
  )
  const { ungraded } = progress(items)
  // Without a date the year is empty, which sorts last.
  const years = groupBy(ascents, ({ day }) => day.slice(0, 4)).sort(([a], [b]) => b.localeCompare(a))
  return (
    <section className="sends" aria-label="Sent by grade">
      {grade && <h2>All grades · {ascents.length} sent before grade filtering</h2>}
      <p>
        <CircleCheck size={16} />
        {years[0][0]
          ? years
              .map(([year, list]) => list.length + (year ? ' in ' + year : ' without a date'))
              .join(', ')
          : 'Sent by grade'}
      </p>
      {split && <div className="grade-sources">Split grades count once at the first grade.</div>}
      {charts.map(({ title, total, rows }) => (
        <section key={title}>
          <h2>
            {title} · {total} sent
          </h2>
          <div className="bars">
            {rows.map(({ grade: g, count, fraction }) => {
              const selected = grade === g && (bucket || !split)
              return (
                <button
                  key={g}
                  disabled={!count}
                  aria-pressed={selected}
                  aria-label={gradeLabel(g) + ', ' + count + ' sent'}
                  onClick={() => choose(selected ? '' : g, !selected && split)}
                >
                  <span>{g === 'V-Easy' ? 'Easy' : g}</span>{' '}
                  <i style={{ width: fraction * 100 + '%' }} />
                  <small>
                    {selected && <Check size={13} />}
                    {count || ''}
                  </small>
                </button>
              )
            })}
          </div>
        </section>
      ))}
      {ungraded > 0 && (
        <button
          className="ungraded"
          aria-pressed={grade === 'Ungraded'}
          onClick={() => choose(grade === 'Ungraded' ? '' : 'Ungraded', false)}
        >
          {grade === 'Ungraded' && <Check size={13} />}Ungraded · {ungraded} sent
        </button>
      )}
      {!!sources.length && <div className="grade-sources">Grades from {sources.join(', ')}</div>}
    </section>
  )
}
