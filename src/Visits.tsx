import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, History, Pin, Star, X } from 'lucide-react'
import { nextMove } from './crux'
import { interval, time } from './Cruxes'
import type { VisitProps } from './NextMove'
import { storyDate, tries } from './story'
import { lastVisits, repeatCorrection } from './visits'
import './visits.css'

export default function Visits({ c, marks, finished, keep }: VisitProps) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const visits = lastVisits(c, marks, finished)
  const target = nextMove(marks, c).move
  const pair = visits.length === 2
  function close() {
    dialog.current?.close()
    setOpen(false)
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [open])
  return (
    <>
      <button className="visit-link tertiary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <History size={16} />
        {pair ? 'Last two visits' : 'Last visit'}
        <ChevronRight size={16} />
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="visits"
          aria-labelledby={id}
          onKeyDown={(e) => e.stopPropagation()}
          onCancel={(e) => {
            e.preventDefault()
            e.stopPropagation()
            close()
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) close()
          }}
        >
          <div className="visit-title">
            <div>
              <span>{c.name}</span>
              <h2 id={id}>{pair ? 'Last two visits' : 'Last visit'}</h2>
            </div>
            <button className="secondary" aria-label="Close visits" onClick={close}>
              <X size={18} />
            </button>
          </div>
          {visits.some((visit) => visit.corrections.length > 0) && (
            <p className="visit-question">What will you try again today?</p>
          )}
          <div className="visit-days">
            {visits.map(({ day, attempts, move, newMove, corrections, notes }) => (
              <section key={day} aria-label={storyDate(day)}>
                <h3>
                  <time dateTime={day}>{storyDate(day)}</time>
                  <span>
                    {attempts <= 8 && <i aria-hidden="true" style={{ width: attempts * 6 }} />}
                    {tries(attempts)}
                  </span>
                </h3>
                {move && (
                  <div className="visit-move">
                    <b>
                      <Star size={15} fill="currentColor" />
                      {newMove ? 'New move' : 'The move'} · {interval(move)}
                    </b>
                    {move.cue}
                  </div>
                )}
                {corrections.map(({ event, fresh }, i) => {
                  const changed = event.move !== (target?.id ?? '')
                  const apply = !changed
                    ? 'Use this today'
                    : target
                      ? 'Apply to ' + time(target.start)
                      : 'Apply to whole climb'
                  function use(original: boolean) {
                    keep((current) =>
                      repeatCorrection(
                        current,
                        c,
                        event,
                        Date.now(),
                        original ? event.move : (target?.id ?? ''),
                      ),
                    )
                    close()
                  }
                  return (
                    <div key={i} className="visit-correction">
                      <p>
                        {fresh && <b>New: </b>}
                        {event.text}
                      </p>
                      <button
                        className="primary"
                        aria-label={apply + ': ' + event.text}
                        onClick={() => use(false)}
                      >
                        <Pin size={15} /> {apply}
                      </button>
                      {changed && (
                        <button className="tertiary" onClick={() => use(true)}>
                          {event.move ? 'Use original move' : 'Use for whole climb'}
                        </button>
                      )}
                    </div>
                  )
                })}
                {notes.map((text, i) => (
                  <p className="visit-note" key={i}>
                    {text}
                  </p>
                ))}
              </section>
            ))}
          </div>
        </dialog>
      )}
    </>
  )
}
