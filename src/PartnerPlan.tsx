import { useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CarFront,
  Check,
  ChevronRight,
  CircleParking,
  Footprints,
  Plus,
  Share2,
  Undo2,
  X,
} from 'lucide-react'
import { climbs, type Climb } from './catalog'
import { compromise, type Compromise } from './compromise'
import { distanceLabel } from './geo'
import { metric } from './here'
import type { Marks } from './marks'
import { weekendLabel, type Reply } from './replies'
import { climbLink, pageLink, share, sharesNatively } from './share'
import { Grade, GradeCredit } from './ui'
import { blank, fold, walking, writeView } from './view'
import './partnerPlan.css'

const nameOf = (reply: Reply) => reply.name || 'Partner'
const count = (n: number) => n + (n === 1 ? ' climb' : ' climbs')
const label = (c: Climb) =>
  [c.name, c.grade, c.gradeFrom && 'from ' + c.gradeFrom].filter(Boolean).join(' · ')

function Picks({
  pick,
  weekend,
  toggle,
  dismiss,
}: {
  pick: Compromise['partners'][number]
  weekend: string
  toggle: () => void
  dismiss: () => void
}) {
  const { reply, selected, missing, shared, warmups } = pick
  const { stamp, problems, band } = reply
  const archived = stamp?.weekend !== weekend
  return (
    <section className={archived ? 'archived' : undefined} aria-label={'Picks from ' + nameOf(reply)}>
      <div className="pick-heading">
        <div>
          <strong>
            {nameOf(reply)} picked {reply.area}
          </strong>
          <div className="pick-date">
            {stamp
              ? (stamp.weekend < weekend ? 'Past · ' : '') + weekendLabel(stamp.weekend)
              : 'Weekend unknown'}
            {band && <span>{[...new Set(band)].join('–')}</span>}
          </div>
        </div>
        <button className="tertiary" aria-label={'Dismiss pick from ' + nameOf(reply)} onClick={dismiss}>
          <X size={17} />
        </button>
      </div>
      {problems.map((c) => (
        <a className="pick-climb" key={c.id} href={climbLink(c)} target="_blank" rel="noreferrer">
          <img alt="" src={c.small} style={{ objectPosition: c.crop }} />
          <span>
            {c.name} {c.grade && <Grade grade={c.grade} from={c.gradeFrom} />}
            {c.gradeFrom && <GradeCredit from={c.gradeFrom} />}
          </span>
          {shared.includes(c) ? (
            <b>Both want this</b>
          ) : (
            !archived &&
            !missing.includes(c) && (
              <b>
                <Check size={14} />
                In plan
              </b>
            )
          )}
        </a>
      ))}
      {!problems.length && <p>Area only · No climbs requested</p>}
      {!archived && (selected || !!missing.length) && (
        <button className="secondary include-picks" onClick={toggle}>
          {selected ? (
            <>
              <Undo2 size={16} />
              Included · Undo
            </>
          ) : (
            <>
              <Plus size={17} />
              {missing.length === 1 ? 'Include this climb' : 'Include these ' + count(missing.length)}
            </>
          )}
        </button>
      )}
      {!!warmups.length && (
        <details>
          <summary>More in this band</summary>
          <small>
            {warmups.map((c) => (
              <a key={c.id} href={climbLink(c)} target="_blank" rel="noreferrer">
                {label(c)}
              </a>
            ))}
          </small>
        </details>
      )}
    </section>
  )
}

function Changes({ day }: { day: Compromise }) {
  const { drives, meters, partial } = day
  return (
    <span className="plan-changes">
      <span>
        <Footprints size={17} />
        {partial && !meters
          ? 'Walk unknown'
          : !meters
            ? 'No extra walk'
            : distanceLabel(Math.abs(meters), metric).replace('Within ', '< ') +
              (meters > 0 ? ' more' : ' less')}
      </span>
      <span>
        <CarFront size={17} />
        {!drives
          ? partial
            ? 'Drives unclear'
            : 'No extra drive'
          : Math.abs(drives) +
            (drives > 0 ? ' extra' : ' fewer') +
            (Math.abs(drives) === 1 ? ' drive' : ' drives')}
      </span>
    </span>
  )
}

function DayPlan({ day }: { day: Compromise }) {
  const [copied, setCopied] = useState('')
  const list = day.climbs.map((c) => c.id)
  const url = pageLink(
    fold(writeView({ ...blank, page: 'Saved', list, sort: walking }, '')).replace('?', '&'),
  )
  async function send() {
    if (!(await share(url, 'Our climbing day on Rockfolio'))) prompt('Copy this link', url)
    else if (!sharesNatively()) setCopied(url)
  }
  return (
    <>
      <h2>Day plan · {count(list.length)}</h2>
      {list.length ? (
        <>
          <Changes day={day} />
          <p>
            Straight-line walk with returns to parking.{' '}
            {day.shared
              ? 'Compared with ' + day.shared + ' shared ' + (day.shared === 1 ? 'climb.' : 'climbs.')
              : 'Starting from an empty plan.'}
          </p>
          {day.partial && (
            <p>Partial estimate. Unmapped approaches and imprecise locations are left out.</p>
          )}
          <div className="plan-route">
            {day.stops.map(({ parking, climbs, requests }, i) => (
              <div key={climbs[0].id}>
                <h3>
                  {i ? <CarFront size={18} /> : <CircleParking size={18} />}
                  <span>
                    {i ? 'Drive to ' : 'Start in '}
                    {climbs[0].area}
                    {!!requests.length && <b>Extra stop for {requests.map(nameOf).join(', ')}</b>}
                  </span>
                </h3>
                <p>{parking || 'Parking unknown'}</p>
                {climbs.map((c) => (
                  <div key={c.id}>{label(c)}</div>
                ))}
              </div>
            ))}
            {day.unknown.map((c) => (
              <p key={c.id}>
                {label(c)} · {c.point ? 'Area only' : 'Location unknown'}
              </p>
            ))}
          </div>
        </>
      ) : (
        <p>No shared to-dos. Include a partner’s picks to start your day.</p>
      )}
      <h3>Warm-ups</h3>
      <p>Below each partner’s band, or the easiest climb in their band if none are lower.</p>
      {day.partners.map(({ reply, key, warmup }) => (
        <div className="plan-warmup" key={key}>
          <b>
            {nameOf(reply)} {reply.band && <span>· {[...new Set(reply.band)].join('–')}</span>}
          </b>
          <div>
            {warmup ? (
              <>
                <Check size={15} />
                <span>
                  {label(warmup.climb)} · {warmup.below ? 'Below band' : 'In band'}
                </span>
              </>
            ) : reply.band ? (
              'No warm-up in plan'
            ) : (
              'No band given'
            )}
          </div>
        </div>
      ))}
      {list.length > 0 && (
        <>
          <button className="primary" onClick={send}>
            {copied === url ? (
              <>
                <Check size={17} />
                Link copied
              </>
            ) : (
              <>
                <Share2 size={17} />
                {sharesNatively() ? 'Share day plan' : 'Copy day plan link'}
              </>
            )}
          </button>
          <p>Only climbs are shared. Names stay private.</p>
        </>
      )}
    </>
  )
}

export function PartnerPlan({
  replies,
  marks,
  weekend,
  dismiss,
  hidden,
}: {
  replies: Reply[]
  marks: Marks
  weekend: string
  dismiss: (reply: Reply) => void
  hidden: boolean
}) {
  const [included, include] = useState<string[]>([])
  const [review, setReview] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const day = useMemo(
    () =>
      compromise(
        replies.filter((r) => r.stamp?.weekend === weekend),
        included,
        climbs,
        marks,
      ),
    [replies, weekend, included, marks],
  )
  const archived = replies.filter((r) => r.stamp?.weekend !== weekend)
  const picks = archived.length
    ? [...compromise(archived, [], climbs, marks).partners, ...day.partners]
    : day.partners
  const active = day.partners.length > 0
  return (
    <div className="partner-plan" hidden={hidden} data-review={(active && review) || undefined}>
      <div className="partner-picks">
        {picks.map((pick) => (
          <Picks
            key={pick.key}
            {...{ pick, weekend }}
            toggle={() =>
              include(pick.selected ? included.filter((k) => k !== pick.key) : [...included, pick.key])
            }
            dismiss={() => dismiss(pick.reply)}
          />
        ))}
      </div>
      {active && (
        <>
          <button
            ref={next}
            className="review-plan secondary"
            onClick={() => {
              setReview(true)
              requestAnimationFrame(() => back.current?.focus())
            }}
          >
            <span>
              Review plan · {count(day.climbs.length)}
              <Changes day={day} />
            </span>
            <ChevronRight size={20} />
          </button>
          <section className="plan-review" aria-label="Day plan">
            <button
              className="tertiary"
              ref={back}
              onClick={() => {
                setReview(false)
                requestAnimationFrame(() => next.current?.focus())
              }}
            >
              <ArrowLeft size={16} />
              Edit picks
            </button>
            <DayPlan day={day} />
          </section>
          <span role="status" className="sr">
            {count(day.climbs.length)} in day plan
          </span>
        </>
      )}
    </div>
  )
}
