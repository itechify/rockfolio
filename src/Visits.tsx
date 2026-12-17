import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight, History, Pin, Star, X } from 'lucide-react'
import { interval } from './Cruxes'
import type { VisitProps } from './NextMove'
import { storyDate, tries } from './story'
import { lastVisits, repeatCorrection } from './visits'
import './visits.css'

export default function Visits({ c, marks, finished, keep }: VisitProps) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const visits = lastVisits(c, marks, finished)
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
        {pair ? 'Compare last two visits' : 'Review last visit'}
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
                {corrections.map(({ event, fresh }, i) => (
                  <div key={i} className="visit-correction">
                    <p>
                      {fresh && <b>New: </b>}
                      {event.text}
                    </p>
                    <button
                      className="primary"
                      aria-label={'Use this today: ' + event.text}
                      onClick={() => {
                        keep((current) => repeatCorrection(current, c, event))
                        close()
                      }}
                    >
                      <Pin size={15} /> Use this today
                    </button>
                  </div>
                ))}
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
