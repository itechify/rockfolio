import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, CircleCheck, Share2, X } from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import { sendDays, sendId, sentOn, today, type Marks } from './marks'
import { logbook, type calendar } from './sendStats'
import { dateLabel } from './ui'
import { elapsed, type Session } from './session'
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
      <div
        aria-hidden="true"
        className="calendar-grid"
        style={{ gridTemplateColumns: 'repeat(' + columns + ', 1fr)' }}
      >
        {days.map((d, i) => {
          const pos = i + offset
          const style = { gridColumn: Math.floor(pos / 7) + 1, gridRow: (pos % 7) + 1 }
          return (
            <span
              key={d.day}
              style={style}
              title={label(d)}
              data-level={d.count ? Math.min(3, d.count) : undefined}
            />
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
  sessions,
  review,
  day,
  viewing,
  tools,
  select,
  say,
  openStory,
}: {
  sessions: Session[]
  review: (session: Session) => void
  marks: Marks
  day: string
  viewing?: string
  tools: ReactNode
  select: (day: string) => void
  openStory: (c: Climb) => void
  say: (text: string) => void
}) {
  const now = today()
  const book = useMemo(() => logbook(climbs, marks, now), [marks, now])
  const { sent, records, calendar } = book
  const period = calendar.total ? 'Last 12 months' : 'All time'
  const control = useRef<HTMLButtonElement>(null)
  const previous = useRef(day)
  useLayoutEffect(() => {
    if (previous.current !== day) {
      control.current?.focus()
      previous.current = day
    }
  }, [day])
  // A date correction can remove the dialog's return target. Wait for the dialog
  // to close before announcing the new day and focusing the remaining control.
  const opened = useRef('')
  useLayoutEffect(() => {
    if (viewing) {
      if (day && sendDays(marks, sendId(marks, viewing) ?? '').includes(day)) opened.current = viewing
      else if (opened.current !== viewing) opened.current = ''
      return
    }
    if (!opened.current) return
    const owner = sendId(marks, opened.current)
    const moved = sentOn(marks, opened.current)
    opened.current = ''
    if (!day || moved === day || sendDays(marks, owner ?? '').includes(day)) return
    control.current?.focus()
    say(moved ? 'Moved to ' + dateLabel(moved) : 'Removed from ' + dateLabel(day))
  }, [day, viewing, marks])
  const [open, setOpen] = useState(!!day)
  const [busy, setBusy] = useState(false)

  async function share() {
    setBusy(true)
    try {
      const { shareSeason } = await import('./seasonCard')
      await shareSeason(book.ascents, calendar.days[0].day, now)
    } catch {
      say('Couldn’t make your season image. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const history = sessions.length > 0 && (
    <details className="session-history">
      <summary>Sessions · {sessions.length}</summary>
      {sessions.map((day) => (
        <button key={day.started} onClick={() => review(day)}>
          <strong>{day.area}</strong>
          <span>
            {dateLabel(today(new Date(day.started)))} · {elapsed(day.ended! - day.started)} ·{' '}
            {sends(day.ids.filter((id) => day.entries[id]?.sent).length)}
          </span>
        </button>
      ))}
    </details>
  )
  return (
    <section className="logbook" aria-label="My logbook">
      <div className="logbook-header">
        {day ? (
          <button
            ref={control}
            className="send-day"
            aria-label={'Clear send day, ' + dateLabel(day)}
            onClick={() => select('')}
          >
            Sent {dateLabel(day)} <X size={16} />
          </button>
        ) : (
          <button
            className="book-toggle"
            ref={control}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <span>
              My logbook <ChevronDown size={16} />
            </span>
            <small>
              {sends(sent.length)}
              {sessions.length > 0 &&
                ' · ' + sessions.length + (sessions.length === 1 ? ' session' : ' sessions')}
            </small>
          </button>
        )}
        {tools}
      </div>
      {!day && open && (
        <div className="book-content">
          {sent.length ? (
            <>
              <div className="book-season">
                <strong>All saves · {channel.name}</strong>
                <button className="secondary" disabled={busy} onClick={share}>
                  <span>
                    <Share2 size={15} /> {busy ? 'Making image…' : 'Season image'}
                  </span>
                  <small>
                    {period} · {sends(calendar.total || sent.length)}
                  </small>
                </button>
              </div>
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
              <p className="disciplines">
                {book.boulders} {book.boulders === 1 ? 'boulder' : 'boulders'} · {book.routes}{' '}
                {book.routes === 1 ? 'route' : 'routes'} · {book.ungraded} ungraded
              </p>
              {records.map(({ label, climb }) => (
                <div className="record" key={label}>
                  <p>
                    <CircleCheck size={16} />
                    Hardest {label} <b>{climb.grade}</b> <strong>{climb.name}</strong>
                    <button
                      className="tertiary"
                      aria-label={'Send story for ' + climb.name}
                      onClick={() => openStory(climb)}
                    >
                      Story <ChevronRight size={16} />
                    </button>
                  </p>
                  {climb.gradeFrom && <small>Grade from {climb.gradeFrom}</small>}
                </div>
              ))}
              <Calendar year={calendar} select={select} />
            </>
          ) : (
            marks.saved.length > 0 && (
              <p className="logbook-start">
                <CircleCheck size={21} />
                Mark your first send with the check beside a climb to start your calendar and share your
                season.
              </p>
            )
          )}
          {history}
        </div>
      )}
    </section>
  )
}
