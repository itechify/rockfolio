import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, Check, Footprints, Pencil, Share2, Users } from 'lucide-react'
import { type Climb } from './catalog'
import { isBoulderGrade, type Band } from './view'
import { grades } from './Filters'
import { forDiscipline, nearestBand, scales, matchesBand, type circuit } from './circuit'
import { metric } from './here'
import { distanceLabel, legLabel } from './geo'
import { Drive, Home } from './WalkNote'
import { takeBack, toggleSaved, type useMarks } from './marks'
import { DepartureButton } from './DepartureButton'
import { dateLabel, useOutingDate } from './outingDate'
import { groupLink, shareGroup } from './groupLink'
import { sharesNatively } from './share'
import type { Message } from './Toast'
import { closeThen, useBack } from './useBack'
import './circuit.css'

type Props = Pick<ReturnType<typeof useMarks>, 'marks' | 'keep'> & {
  type: string
  items: Climb[]
  meet?: number
  bands: Band[]
  plan: ReturnType<typeof circuit> | null
  say: (text: string) => void
  setToast: (message: Message) => void
  play: (c: Climb) => void
  hover: string
  setHover: (id: string) => void
  build: (bands?: Band[]) => void
}

const scaleOf = ([low]: Band) =>
  grades.filter(low.startsWith('V') ? isBoulderGrade : (g) => g.startsWith('5.'))
const label = ([a, b]: Band) => (a === b ? a : a + '–' + b)
const name = (i: number) => 'Climber ' + (i + 1)
function defaults(local: string[], i: number): Band {
  const index = Math.floor(local.length * (i % 2 ? 0.6 : 0.3))
  return [local[Math.max(0, index - 1)], local[Math.min(local.length - 1, index + 1)]]
}

/** The group last chosen in each area, so that a circuit downloaded for a trip can be built again there. */
const groupsKey = 'rockfolio:groups'
const groups = new Map<string, Band[]>()
function storedGroups(): Record<string, unknown> {
  try {
    return Object(JSON.parse(localStorage.getItem(groupsKey) ?? '{}'))
  } catch {
    return {}
  }
}
function groupIn(own: string): Band[] {
  const bands = groups.get(own) ?? storedGroups()[own]
  const known = (band: unknown) =>
    Array.isArray(band) && band.length === 2 && band.every((g) => grades.includes(g))
  return Array.isArray(bands) && bands.length <= 4 && bands.every(known) ? bands : []
}
function keepGroup(own: string, bands: Band[]) {
  groups.set(own, bands)
  try {
    localStorage.setItem(groupsKey, JSON.stringify({ ...storedGroups(), [own]: bands }))
  } catch {
    /* Remember it until the tab closes. */
  }
}

function Setup({ items, bands, build }: Pick<Props, 'items' | 'bands' | 'build'>) {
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
        <span />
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
              <span>{name(i)}</span>
              {band.map((value, end) => (
                <select
                  key={end}
                  aria-label={name(i) + (end ? ' maximum' : ' minimum')}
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
  play,
  say,
  setToast,
  hover,
  setHover,
  build,
}: Props) {
  const area = areaItems[0].area
  const { date } = useOutingDate(area)
  const items = forDiscipline(areaItems, type)
  const [choice, choose] = useState<number>()
  const band = choice !== undefined && choice < bands.length ? choice : -1
  const personal =
    band >= 0 && plan ? plan.climbs.filter((c) => matchesBand(c, bands[band], grades)) : undefined
  const meeting = meet && plan?.stops[meet - 1]
  const [copied, setCopied] = useState<number>()
  const [editing, edit] = useState(false)
  useBack(() => edit(false), editing)
  const setup = editing || !plan
  const own = area + '/' + type
  const top = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    top.current?.focus({ preventScroll: true })
    top.current?.closest('.circuit-scroll')?.scrollTo(0, 0)
  }, [setup])
  const pending = (personal ?? plan?.climbs ?? []).filter((c) => !marks.saved.includes(c.id))
  function save() {
    const keyboard = document.activeElement?.matches(':focus-visible')
    keep((before) => {
      const after = pending.reduce((m, c) => (m.saved.includes(c.id) ? m : toggleSaved(m, c.id)), before)
      setToast({
        text: 'Saved ' + pending.length + (pending.length === 1 ? ' climb' : ' climbs'),
        keyboard,
        undo: () => keep((now) => takeBack(now, before, after)),
      })
      return after
    })
  }
  async function send() {
    const url = groupLink(area, { type, bands }, meeting ? meet : undefined)
    const title = area + ' group circuit'
    if (!(await shareGroup(url, title, date, dateLabel(date) + ' · ' + title)))
      prompt('Copy this link', url)
    else if (!sharesNatively()) say('Group circuit link copied')
  }
  /** A link that opens this circuit at one stop, for a partner arriving later. */
  async function meetAt(number: number, name: string) {
    const url = groupLink(area, { type, bands }, number)
    const message = 'Meet at stop ' + number + ' · ' + name
    if (!(await shareGroup(url, message, date, dateLabel(date) + ' · ' + message))) prompt(message, url)
    else if (!sharesNatively()) setCopied(number)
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
            items={items}
            bands={bands.length ? bands : groupIn(own)}
            build={(next) => {
              if (next) keepGroup(own, next)
              // Editing has an entry of its own in the history. The new group belongs to the one below.
              closeThen(
                () => {
                  choose(undefined)
                  edit(false)
                },
                () => build(next),
              )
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
                          <button
                            className="meet-here"
                            aria-label={
                              (copied === index + 1 ? 'Link copied' : 'Meet here') +
                              ' · Stop ' +
                              (index + 1)
                            }
                            onClick={() => meetAt(index + 1, title)}
                            onBlur={() => setCopied(undefined)}
                            aria-live="polite"
                          >
                            {copied === index + 1 ? <Check size={16} /> : <Share2 size={16} />}
                            {copied === index + 1 ? 'Link copied' : 'Meet here'}
                          </button>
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
          <button onClick={send}>
            <Share2 size={16} />
            Share plan
          </button>
          {personal?.length !== 0 && (
            <button disabled={!pending.length} onClick={save}>
              {pending.length ? (
                <>
                  <Bookmark size={16} />
                  {personal ? 'Save mine' : 'Save all'}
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
