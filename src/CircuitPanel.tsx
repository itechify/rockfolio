import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Footprints,
  Pencil,
  Share2,
  Timer,
  Users,
} from 'lucide-react'
import { type Climb } from './catalog'
import { isBoulderGrade, type Band } from './view'
import { grades } from './Filters'
import { forDiscipline, nearestBand, scales, matchesBand, type circuit } from './circuit'
import { metric } from './here'
import { distanceLabel, legLabel } from './geo'
import { Drive, Home } from './WalkNote'
import { isSent, toggleSaved, type useMarks } from './marks'
import { samePlan } from './session'
import type { useSession } from './useSession'
import { DepartureButton } from './DepartureButton'
import { dateLabel, useOutingDate } from './outingDate'
import { groupLink, shareGroup } from './groupLink'
import { sharesNatively } from './share'
import './circuit.css'

type Props = Pick<ReturnType<typeof useMarks>, 'marks' | 'keep'> & {
  type: string
  items: Climb[]
  meet?: number
  bands: Band[]
  plan: ReturnType<typeof circuit> | null
  session: ReturnType<typeof useSession>
  say: (text: string) => void
  play: (c: Climb) => void
  hover: string
  setHover: (id: string) => void
  build: (bands?: Band[]) => void
}

const scaleOf = ([low]: Band) =>
  grades.filter(low.startsWith('V') ? isBoulderGrade : (g) => g.startsWith('5.'))
const label = ([a, b]: Band) => (a === b ? a : a + '–' + b)
const fallback = (i: number) => 'Climber ' + (i + 1)
function defaults(local: string[], i: number): Band {
  const index = Math.floor(local.length * (i % 2 ? 0.6 : 0.3))
  return [local[Math.max(0, index - 1)], local[Math.min(local.length - 1, index + 1)]]
}

function Setup({
  items,
  bands,
  names,
  rename,
  build,
}: Pick<Props, 'items' | 'bands' | 'build'> & { names: string[]; rename: (values: string[]) => void }) {
  const local = scales(items)
  const [count, setCount] = useState(bands.length || 2)
  const [draft, setDraft] = useState(() =>
    Array.from({ length: 4 }, (_, i) => bands[i] ?? defaults(local[0] ?? [], i)),
  )
  if (!local.length)
    return <p>There aren’t any V or YDS grades here yet. Try another area for a group circuit.</p>
  const group = draft.slice(0, count)
  function change(i: number, band: Band) {
    setDraft(draft.map((old, j) => (i === j ? band : old)))
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        build(group)
      }}
    >
      <p>Choose grades for each climber. We’ll find up to four stops you can share.</p>
      <div className="party-size" role="group" aria-label="Number of climbers">
        <Users size={18} /> Climbers
        {[2, 3, 4].map((n) => (
          <button key={n} type="button" aria-pressed={n === count} onClick={() => setCount(n)}>
            {n}
          </button>
        ))}
      </div>
      <div className="party-labels">
        <span>Name (optional)</span>
        <span>Min</span>
        <span>Max</span>
      </div>
      {group.map((band, i) => {
        const route = band[0].startsWith('5.')
        const scale = scaleOf(band)
        const options = items.filter((c) => matchesBand(c, band, scale))
        const suggestion = nearestBand(items, band, scale)
        return (
          <div key={i} className="party-member">
            <div className="party-fields">
              <input
                aria-label={fallback(i) + ' name'}
                placeholder={fallback(i)}
                maxLength={28}
                value={names[i] ?? ''}
                onChange={(e) => rename(names.map((old, j) => (j === i ? e.target.value : old)))}
              />
              {band.map((value, end) => (
                <select
                  key={end}
                  aria-label={fallback(i) + (end ? ' maximum' : ' minimum')}
                  value={value}
                  onChange={(e) => {
                    const next = e.target.value
                    const a = end ? band[0] : next
                    const b = end ? next : band[1]
                    change(i, scale.indexOf(a) > scale.indexOf(b) ? [next, next] : [a, b])
                  }}
                >
                  {scale.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              ))}
            </div>
            <div className="party-help">
              {local.length > 1 && (
                <button type="button" onClick={() => change(i, defaults(local[route ? 0 : 1], i))}>
                  Use {route ? 'V grades' : 'YDS'}
                </button>
              )}
              {options.length ? (
                <span>
                  {options.length} {options.length === 1 ? 'climb' : 'climbs'} in range
                </span>
              ) : (
                <span>
                  No climbs here at {label(band)}.{' '}
                  {suggestion && (
                    <button type="button" onClick={() => change(i, suggestion)}>
                      Try {label(suggestion)}
                    </button>
                  )}
                </span>
              )}
            </div>
          </div>
        )
      })}
      <button
        className="primary circuit-primary"
        disabled={!group.some((b) => items.some((c) => matchesBand(c, b, grades)))}
      >
        Build circuit <ArrowRight size={18} />
      </button>
      <small>Shared links include the area and grades. Names stay here.</small>
    </form>
  )
}

export default function CircuitPanel({
  items: areaItems,
  meet,
  type,
  bands,
  plan,
  marks,
  keep,
  session,
  play,
  say,
  hover,
  setHover,
  build,
}: Props) {
  const area = areaItems[0].area
  const { date } = useOutingDate(area, areaItems, { type, bands })
  const items = forDiscipline(areaItems, type)
  const confirm = useRef<HTMLDialogElement>(null)
  const active = session.active
  const sameArea = active?.area === area
  const matches =
    active?.stops &&
    plan &&
    samePlan(active, plan.climbs) &&
    (!active.group || (type === active.group.type && String(bands) === String(active.group.bands)))
  const [choice, choose] = useState<number>()
  const band =
    choice !== undefined && choice < bands.length
      ? choice
      : ((matches ? active.group?.band : undefined) ?? -1)
  const personal =
    band >= 0 && plan ? plan.climbs.filter((c) => matchesBand(c, bands[band], grades)) : undefined
  const meeting = meet && plan?.stops[meet - 1]
  function start(finish?: number) {
    if (!plan) return
    const group = {
      type,
      bands,
      ...(personal && { band, mine: personal.map((c) => c.id) }),
    }
    session.start(plan.climbs, {
      stops: plan.itinerary,
      finish,
      group,
      meet: meeting ? meet : undefined,
    })
  }
  // A meeting link resumes this walk once. Back and reload keep the visitor's
  // subsequent position, and another outing always needs confirmation.
  const opened = useRef(false)
  useEffect(() => {
    if (!meeting || opened.current) return
    opened.current = true
    if (matches && !session.shown && !location.hash) start()
  }, [meeting])
  useLayoutEffect(() => {
    confirm.current?.close()
  }, [active?.started, plan?.climbs.map((c) => c.id).join('.')])
  const [names, rename] = useState(['', '', '', ''])
  const [editing, edit] = useState(false)
  const name = (i: number) => names[i].trim() || fallback(i)
  const setup = editing || !plan
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    top.current?.focus({ preventScroll: true })
    top.current?.closest('.circuit-scroll')?.scrollTo(0, 0)
  }, [setup])
  const pending = (personal ?? plan?.climbs ?? []).filter(
    (c) => !marks.saved.includes(c.id) && !isSent(marks, c.id),
  )
  function save() {
    keep((current) =>
      pending.reduce(
        (m, c) => (m.saved.includes(c.id) || isSent(m, c.id) ? m : toggleSaved(m, c.id)),
        current,
      ),
    )
    say('Saved ' + pending.length + (pending.length === 1 ? ' climb' : ' climbs'))
  }
  async function send() {
    const url = groupLink(area, { type, bands }, meeting ? meet : undefined)
    if (!(await shareGroup(url, area + ' group circuit', date))) prompt('Copy this link', url)
    else if (!sharesNatively()) say('Group circuit link copied')
  }
  const walk = plan?.walk
  const moves = plan?.moves
  const routes = plan?.climbs.some((c) => c.type === 'Route')
  const mixed = routes && plan?.climbs.some((c) => c.type !== 'Route')
  return (
    <section className="circuit" aria-label="Group circuit">
      <div className="circuit-scroll">
        <div className="circuit-nav">
          <button onClick={() => (editing ? edit(false) : build())}>
            <ArrowLeft size={17} />
            {editing ? 'Back to plan' : area}
          </button>
          {!setup && (
            <button onClick={() => edit(true)}>
              <Pencil size={15} />
              Edit group
            </button>
          )}
        </div>
        <h1 ref={top} tabIndex={-1}>
          Group circuit
          {type &&
            ' · ' + (type === 'Route' ? 'Routes' : type === 'Boulder' ? 'Boulders' : type) + ' only'}
        </h1>
        {setup ? (
          <Setup
            {...{ items, bands, names, rename }}
            build={(next) => {
              choose(undefined)
              build(next)
              edit(false)
            }}
          />
        ) : (
          plan &&
          walk && (
            <>
              {plan.stops.length > 0 && (
                <div className="circuit-stats">
                  <span>
                    {plan.stops.length} {plan.stops.length === 1 ? 'stop' : 'stops'}
                  </span>
                  <span>
                    {moves} {routes ? '' : 'pad '}
                    {moves === 1 ? 'move' : 'moves'}
                  </span>
                  <span>
                    <Footprints size={15} />
                    {walk.onFoot ? distanceLabel(walk.onFoot, metric) : 'Walk unknown'}
                  </span>
                </div>
              )}
              {plan.stops.length > 0 && (
                <label className="my-grades">
                  My grades
                  <select value={band} onChange={(e) => choose(Number(e.target.value))}>
                    <option value={-1}>All climbs</option>
                    {bands.map((b, i) => (
                      <option key={i} value={i}>
                        {label(b)} · {name(i)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!!plan.climbs.length && (
                <DepartureButton
                  items={plan.climbs}
                  group={{ type, bands }}
                  stops={plan.itinerary}
                  meet={meeting ? meet : 1}
                />
              )}
              {meeting && (
                <div className="meet-invite">
                  <img
                    src={meeting.anchor.small}
                    style={{ objectPosition: meeting.anchor.crop }}
                    alt=""
                  />
                  <div>
                    <strong>Meet at stop {meet}</strong>
                    {meeting.name}
                  </div>
                </div>
              )}
              {bands.map((b, i) => {
                if (plan.stops.some((s) => s.options[i].length)) return null
                const suggestion = nearestBand(items, b, scaleOf(b))
                return (
                  <p key={i}>
                    {name(i)}, there aren’t any climbs at {label(b)} here.{' '}
                    {suggestion && (
                      <button onClick={() => build(bands.map((old, j) => (j === i ? suggestion : old)))}>
                        Try {label(suggestion)}
                      </button>
                    )}
                  </p>
                )
              })}
              {walk.start?.parking && (
                <p className="circuit-origin">
                  From {walk.start.name || 'mapped parking'}
                  {walk.home && ' and back'}
                  {walk.drives > 0 && ' · ' + walk.drives + (walk.drives === 1 ? ' drive' : ' drives')}
                </p>
              )}
              <ol>
                {plan.stops.map(({ anchor, options, coverage, name: title }, index) => {
                  const leg = walk.legs.get(anchor.id)
                  const from = anchor.precise
                    ? legLabel(walk, anchor, metric)
                    : anchor.point
                      ? 'Approximate location'
                      : 'Location unknown'
                  return (
                    <li
                      key={anchor.id}
                      id={'stop-' + anchor.id}
                      tabIndex={-1}
                      className={hover === 'pin-' + anchor.id ? 'at-stop' : ''}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== 'touch') setHover(anchor.id)
                      }}
                      onPointerLeave={() => setHover('')}
                    >
                      {leg?.drive && <Drive leg={leg} />}
                      <span className="stop-number">{index + 1}</span>
                      <div className="stop-heading">
                        <img
                          src={anchor.small}
                          style={{ objectPosition: anchor.crop }}
                          alt={'Meeting photo for stop ' + (index + 1)}
                        />
                        <div>
                          <h2>{title}</h2>
                          <div className="stop-detail">
                            {from && <span>{from.replace('the last', 'last stop')}</span>}
                            {band < 0 && coverage === bands.length && (
                              <strong>
                                <Users size={14} />
                                Everyone climbs
                              </strong>
                            )}
                          </div>
                        </div>
                      </div>
                      {options.map(
                        (list, i) =>
                          (band < 0 || band === i) && (
                            <div key={i} className="stop-choices">
                              <h3>
                                {name(i)} <span>{label(bands[i])}</span>
                              </h3>
                              {!list.length && (
                                <small>
                                  {band < 0
                                    ? 'No climbs in range at this stop'
                                    : 'Meet only · No climbs in your range'}
                                </small>
                              )}
                              {list.map((c) => (
                                <button
                                  key={c.id}
                                  className="stop-option"
                                  data-climb={c.id}
                                  onClick={() => play(c)}
                                >
                                  <img src={c.small} style={{ objectPosition: c.crop }} alt="" />
                                  <span>
                                    {c.name}
                                    {mixed && <small>{c.type}</small>}
                                    {c.gradeFrom && <small>Grade from {c.gradeFrom}</small>}
                                  </span>
                                  <b>{c.grade}</b>
                                </button>
                              ))}
                            </div>
                          ),
                      )}
                    </li>
                  )
                })}
              </ol>
              {walk.home && <Home meters={walk.home.meters} />}
              {walk.onFoot > 0 && (
                <p>
                  Estimated walk {walk.onTrail ? 'along trails and straight lines' : 'in straight lines'}{' '}
                  between mapped stops.
                </p>
              )}
            </>
          )
        )}
      </div>
      {!setup && plan && plan.climbs.length > 0 && (
        <div className="circuit-actions">
          {(!matches || meeting || band !== (active?.group?.band ?? -1)) && (
            <button
              className="primary circuit-primary"
              onClick={() => (active && !matches ? confirm.current?.showModal() : start())}
            >
              <Timer size={17} />
              {meeting
                ? 'Meet at stop ' + meet
                : matches
                  ? 'Use my grades'
                  : !active
                    ? 'Start session'
                    : sameArea
                      ? 'Switch circuit'
                      : 'Switch to ' + area}
            </button>
          )}
          {active && !matches && (
            <dialog ref={confirm} className="switch-session" aria-labelledby="switch-title">
              <h2 id="switch-title">
                Finish {active.area} and start {sameArea ? 'the new circuit' : area}?
              </h2>
              <p>Climbs you tried will stay in your logbook.</p>
              <form method="dialog">
                <button className="secondary">Go back</button>
                <button type="button" className="primary" onClick={() => start(active.started)}>
                  Finish &amp; start
                </button>
              </form>
            </dialog>
          )}
          <button onClick={send}>
            <Share2 size={16} />
            <span>
              Share plan<small style={{ display: 'block' }}>{dateLabel(date)}</small>
            </span>
          </button>
          {personal?.length !== 0 && (
            <button disabled={!pending.length} onClick={save}>
              {pending.length ? (
                <>
                  <Bookmark size={16} />
                  {personal ? 'Save mine' : 'Save all to do'}
                </>
              ) : (
                <>
                  <Check size={16} />
                  Saved
                </>
              )}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
