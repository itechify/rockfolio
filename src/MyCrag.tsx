import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Footprints,
  Mountain,
  Notebook,
  X,
} from 'lucide-react'
import type { Climb } from './catalog'
import { cragIndex, relativeDay, type CragRow } from './crag'
import type { Marks } from './marks'
import { useScout } from './scout'
import type { Session } from './session'
import { dateLabel, Grade, GradeCredit } from './ui'
import './myCrag.css'

type Open = (c: Climb) => void

function Line({ c, row, play }: { c: Climb; row?: CragRow; play: Open }) {
  return (
    <button className="crag-line" onClick={() => play(c)}>
      <span className="crag-name">
        <strong>{c.name}</strong>
        {c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
        <GradeCredit from={c.gradeFrom} />
        {row?.day && row.status !== 'Sent' && (
          <small className="crag-last">
            {row.attempts} {row.attempts === 1 ? 'try' : 'tries'} · Last tried{' '}
            <time dateTime={row.day}>{relativeDay(row.day) ?? dateLabel(row.day)}</time>
          </small>
        )}
        {row?.hint && <span className="crag-hint">{row.hint}</span>}
      </span>
      {row && (
        <span className="crag-status">
          <span
            className={
              row.status === 'Sent' ? 'sent-tag' : row.status === 'Saved, untried' ? 'crag-saved' : ''
            }
          >
            {row.status === 'Sent' && <Check size={14} />}
            {row.status === 'Saved, untried' && <Bookmark size={12} fill="currentColor" />}
            {row.status}
          </span>
          {row.day && row.status === 'Sent' && (
            <small>
              <time dateTime={row.day}>{dateLabel(row.day)}</time>
            </small>
          )}
        </span>
      )}
      {!row && <ChevronRight size={16} />}
    </button>
  )
}

export function MyCrag({
  items,
  marks,
  finished,
  start,
  play,
  close,
}: {
  items: Climb[]
  marks: Marks
  finished: Session[]
  start?: (items: Climb[]) => void
  play: Open
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const { still } = useScout()
  const { groups, projects, todo, sent, untried, tried } = useMemo(
    () => cragIndex(items, marks, finished, still),
    [items, marks, finished, still],
  )
  const [all, setAll] = useState(false)
  const choose = projects.length > 0 && projects.length < todo.length
  const selection = choose && !all ? projects : todo
  return (
    <dialog
      ref={ref}
      className={'my-crag' + (groups.length > 2 ? ' crag-wide' : '')}
      aria-labelledby="crag-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="crag-head">
        <div>
          <span>
            <Notebook size={16} /> My crag
          </span>
          <h2 id="crag-title">{items[0].area}</h2>
        </div>
        <button className="tertiary" aria-label="Close My crag" onClick={close}>
          <X size={21} />
        </button>
        <p>
          {[
            sent && sent + ' sent',
            projects.length && projects.length + (projects.length === 1 ? ' project' : ' projects'),
            tried && tried + ' tried',
            untried && untried + ' saved, untried',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="crag-scroll">
        <div className="crag-groups">
          {groups.map(({ name, climbs, more }) => (
            <section key={name}>
              <h3>
                <Mountain size={16} />
                {name}
              </h3>
              {climbs.map((row) => (
                <Line key={row.c.id} c={row.c} row={row} play={play} />
              ))}
              {more.length > 0 && (
                <details>
                  <summary>
                    All climbs at this rock <ChevronDown size={15} />
                  </summary>
                  {more.map((c) => (
                    <Line key={c.id} c={c} play={play} />
                  ))}
                </details>
              )}
            </section>
          ))}
        </div>
      </div>
      {!!selection.length && start && (
        <div className="crag-foot">
          {choose && (
            <div role="group" aria-label="Climbs to start in walking order">
              <button aria-pressed={!all} onClick={() => setAll(false)}>
                Projects · {projects.length}
              </button>
              <button aria-pressed={all} onClick={() => setAll(true)}>
                All to do · {todo.length}
              </button>
            </div>
          )}
          <button
            className="primary"
            onClick={() => {
              close()
              start(selection)
            }}
          >
            <Footprints size={18} /> Start here · {selection.length}{' '}
            {selection.length === 1 ? 'climb' : 'climbs'}
          </button>
        </div>
      )}
    </dialog>
  )
}
