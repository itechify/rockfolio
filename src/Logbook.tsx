import { useMemo, useState } from 'react'
import { ChevronDown, CircleCheck, Share2, X } from 'lucide-react'
import { climbs } from './catalog'
import { today, type Marks } from './marks'
import { logbook, type calendar } from './sendStats'
import { dateLabel } from './ui'
import './logbook.css'

const sends = (n: number) => n + (n === 1 ? ' send' : ' sends')
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
const month = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' })

function Calendar({
  year,
  select,
}: {
  year: ReturnType<typeof calendar>
  select: (day: string) => void
}) {
  const { days, offset, active, total } = year
  const columns = Math.ceil((offset + days.length) / 7)
  const label = ({ day, count }: (typeof days)[number]) =>
    fullDate.format(new Date(day)) + ', ' + sends(count)
  const dated = days.filter((d) => d.count)
  const summary = active
    ? sends(total) + ' on ' + active + (active === 1 ? ' day' : ' days')
    : 'No dated sends'
  return (
    <section className="send-calendar" aria-label="Send calendar">
      <div>
        <span>Last 12 months · {summary}</span>
        {active > 0 && (
          <label>
            Pick day <ChevronDown size={14} />
            <select aria-label="Pick a send day" value="" onChange={(e) => select(e.target.value)}>
              <option value="" disabled>
                Pick a day
              </option>
              {dated.reverse().map((d) => (
                <option key={d.day} value={d.day}>
                  {label(d)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="calendar-grid" style={{ gridTemplateColumns: 'repeat(' + columns + ', 1fr)' }}>
        {days.map((d, i) => {
          const pos = i + offset
          const style = { gridColumn: Math.floor(pos / 7) + 1, gridRow: (pos % 7) + 1 }
          const description = label(d)
          return d.count ? (
            <button
              key={d.day}
              style={style}
              title={description}
              aria-label={description}
              data-level={Math.min(3, d.count)}
              onClick={() => select(d.day)}
            />
          ) : (
            <span key={d.day} style={style} title={description} aria-hidden="true" />
          )
        })}
      </div>
      <div aria-hidden="true" className="calendar-months">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i}>
            {month.format(new Date(days[Math.round((i * (days.length - 1)) / 5)].day))}
          </span>
        ))}
      </div>
    </section>
  )
}

export function Logbook({
  marks,
  day,
  compact,
  select,
  say,
}: {
  marks: Marks
  day: string
  compact: boolean
  select: (day: string) => void
  say: (text: string) => void
}) {
  const now = today()
  const book = useMemo(() => logbook(climbs, marks, now), [marks, now])
  const { sent, hardest, calendar } = book
  const [collapsed, setCollapsed] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const open = !(collapsed ?? compact)

  async function share() {
    setBusy(true)
    try {
      const { shareSeason } = await import('./seasonCard')
      await shareSeason(sent, marks.dates, calendar.days[0].day, now)
    } catch {
      say('Couldn’t make your season card. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (day)
    return (
      <button
        className="send-day"
        aria-label={'Clear send day, ' + dateLabel(day)}
        onClick={() => select('')}
      >
        Sent {dateLabel(day)} <X size={16} />
      </button>
    )
  if (!sent.length)
    return (
      <p className="logbook-start">
        <CircleCheck size={21} />
        Mark your first send with the check beside a climb to start your calendar and share your season.
      </p>
    )
  return (
    <section className="logbook" aria-label="My logbook">
      <div className="logbook-header">
        <button aria-expanded={open} onClick={() => setCollapsed(open)}>
          My logbook <ChevronDown size={16} />
        </button>
        <button disabled={busy} onClick={share}>
          <Share2 size={15} />
          {busy ? 'Making card…' : 'Share my season'}
        </button>
      </div>
      {open && (
        <>
          <dl>
            {[
              [sent.length, 'Sends'],
              [book.thisYear, 'This year'],
              [book.todo, 'To do'],
              [book.areas, 'Areas'],
            ].map(([value, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {hardest && (
            <p>
              <CircleCheck size={16} />
              Hardest <b>{hardest.grade}</b> <strong>{hardest.name}</strong>
            </p>
          )}
          {hardest?.gradeFrom && <small>Grade from {hardest.gradeFrom}</small>}
          <Calendar year={calendar} select={select} />
        </>
      )}
    </section>
  )
}
