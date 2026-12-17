import { useLayoutEffect, useMemo, useRef } from 'react'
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
import { cragIndex, type CragRow } from './crag'
import type { Marks } from './marks'
import { Photo } from './Photo'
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
        {row?.hint && <span className="crag-hint">{row.hint}</span>}
      </span>
      {row && (
        <span className="crag-status">
          <span
            className={row.status === 'Sent' ? 'sent-tag' : row.status === 'Saved' ? 'crag-saved' : ''}
          >
            {row.status === 'Sent' && <Check size={14} />}
            {row.status === 'Saved' && <Bookmark size={12} fill="currentColor" />}
            {row.status === 'Tried' && row.attempts === 1 ? 'Tried once' : row.status}
          </span>
          {row.day && (
            <small>
              {row.status === 'Project' && row.attempts === 1 && '1 try · '}
              {row.status !== 'Sent' && row.attempts > 1 && row.attempts + ' tries · '}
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
  const { groups, projects, oldest, sent, saved, tried } = useMemo(
    () => cragIndex(items, marks, finished, still),
    [items, marks, finished, still],
  )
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
          {sent} sent · {projects.length} {projects.length === 1 ? 'project' : 'projects'} · {saved}{' '}
          saved{tried > 0 && ' · ' + tried + ' tried'}
        </p>
      </div>
      <div className="crag-scroll">
        {oldest && (
          <button className="crag-oldest secondary" onClick={() => play(oldest.c)}>
            <Photo src={oldest.c.small} style={{ objectPosition: oldest.c.crop }} />
            <span>
              <small>
                Untouched since{' '}
                {new Date(oldest.day + 'T12:00').toLocaleDateString([], {
                  month: 'short',
                  year: 'numeric',
                })}
              </small>
              <strong>{oldest.c.name}</strong>
            </span>
            <ChevronRight size={18} />
          </button>
        )}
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
      {!!projects.length && start && (
        <div className="crag-foot">
          <span>
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} · Walking order
          </span>
          <button
            className="primary"
            onClick={() => {
              close()
              start(projects)
            }}
          >
            <Footprints size={18} /> Start with projects here
          </button>
        </div>
      )}
    </dialog>
  )
}
