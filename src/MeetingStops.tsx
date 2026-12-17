import { useLayoutEffect, useRef, useState } from 'react'
import { Check, Expand, Share2, X } from 'lucide-react'
import { Photo } from './Photo'
import type { Climb } from './catalog'
import type { myStops, Session } from './session'
import { sharesNatively } from './share'
import { dateLabel, useOutingDate } from './outingDate'
import { groupLink, shareGroup } from './groupLink'
import './meetingStops.css'

type Stops = NonNullable<ReturnType<typeof myStops>>

export function MeetingStops({
  day,
  stops,
  at,
  byId,
  choose,
}: {
  day: Session
  stops: Stops
  at: Stops[number]
  byId: Map<string, Climb>
  choose: (id: string) => void
}) {
  const [copied, setCopied] = useState<number>()
  const photo = useRef<HTMLDialogElement>(null)
  const anchor = byId.get(at.anchor)!
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => setReady(false), [anchor])
  const group = day.group
  const { date } = useOutingDate(
    day.area,
    day.ids.map((id) => byId.get(id)!),
    group,
  )
  const message = 'Meet at stop ' + at.number + ' · ' + at.name
  async function send() {
    if (!group) return
    const url = groupLink(day.area, group, at.number)
    if (!(await shareGroup(url, message, date, message))) prompt(message, message + '\n' + url)
    else if (!sharesNatively()) setCopied(at.number)
  }
  return (
    <section className="meeting" aria-label="Group stops">
      <div className="meeting-route">
        {stops.map((stop) => {
          const c = byId.get(stop.anchor)!
          return (
            <button
              key={stop.number}
              aria-current={at === stop ? 'step' : undefined}
              aria-label={
                'Go to stop ' + stop.number + ' · ' + stop.name + (stop.ids.length ? '' : ' · Meet only')
              }
              onClick={() => choose(stop.target)}
            >
              <Photo src={c.small} style={{ objectPosition: c.crop }} alt="" />
              <b>{stop.number}</b>
            </button>
          )
        })}
      </div>
      <div className="meeting-caption">
        <button
          className="meeting-enlarge"
          disabled={!ready}
          aria-haspopup="dialog"
          onClick={() => photo.current?.showModal()}
        >
          <strong aria-live="polite">
            Stop {at.number} · {at.name}
          </strong>
          {ready && <Expand size={16} />}
          <span className="sr">Enlarge meeting photo</span>
        </button>
        {group && (
          <button
            className="secondary"
            onClick={send}
            title={message}
            onBlur={() => setCopied(undefined)}
            aria-live="polite"
          >
            {copied === at.number ? (
              <>
                <Check size={17} />
                Copied
              </>
            ) : (
              <>
                <Share2 size={17} />
                <span>
                  Meet here<small style={{ display: 'block' }}>{dateLabel(date)}</small>
                </span>
              </>
            )}
          </button>
        )}
      </div>
      <dialog
        className="meeting-photo"
        ref={photo}
        aria-label={message}
        onCancel={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === photo.current) photo.current.close()
        }}
      >
        <div className="session-bar">
          <strong>{message}</strong>
          <button aria-label="Close meeting photo" onClick={() => photo.current?.close()}>
            <X size={20} />
          </button>
        </div>
        <Photo key={anchor.id} src={anchor.small} alt={anchor.name} onLoad={() => setReady(true)} />
      </dialog>
    </section>
  )
}
