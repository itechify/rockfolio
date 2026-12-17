import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useScout } from './scout'
import {
  ArrowRight,
  Bookmark,
  History,
  Map as MapIcon,
  Pin,
  Check,
  ChevronDown,
  CircleCheck,
  EyeOff,
  Footprints,
  MapPin,
  Minus,
  Play,
  Plus,
  Share2,
  SkipForward,
  Timer,
  Undo2,
  X,
} from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import { nextMove } from './crux'
import { Correction, Reminder, type Prompt } from './NextMove'
import { interval } from './Cruxes'
import { type useHere, useOnline } from './here'
import { practiceTime, sendDays, sendId, siblingSend, today, type Marks, type useMarks } from './marks'
import { lastAttempts, movesFor, projects, saveProjects } from './sessionStops'
import { celebrate } from './motion'
import { FindButton } from './FindButton'
import { Photo } from './Photo'
import type { useSession } from './useSession'
import { MeetingStops } from './MeetingStops'
import { elapsed, myStops, sessionStats, type Action, type Session } from './session'
import { dateLabel, Grade, GradeCredit, OfflinePoster, Rating } from './ui'
import { returnTimes } from './sessionWindow'
import { DepartureButton } from './DepartureButton'
import './session.css'

const byId = new Map(climbs.map((c) => [c.id, c]))

function Clock({ started }: { started: number }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <span role="timer">
      <Timer size={20} />
      {elapsed(now - started)}
    </span>
  )
}

function useScreenAwake(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined
    let done = false
    async function acquire() {
      if (document.hidden) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (done || document.hidden) await next.release()
        else lock = next
      } catch {
        /* Power saving or permissions can prevent a lock. */
      }
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', acquire)
      lock?.release().catch(() => {})
    }
  }, [active])
}

const PocketTopo = lazy(async () => {
  try {
    return await import('./PocketTopo')
  } catch {
    return { default: () => <p role="alert">Map unavailable. Reload to try again.</p> }
  }
})

function Moves({
  c,
  marks,
  finished,
  play,
  online,
}: Pick<Props, 'marks' | 'finished' | 'play'> & { c: Climb; online: boolean }) {
  const last = lastAttempts(finished, c.id)
  const note = marks.notes[c.id]
  const focus = nextMove(marks, c)
  const moves = movesFor(c, marks).filter((item) => item.id !== focus.move?.id)
  if (!last && !note && !moves.length) return null
  return (
    <section className="session-moves" aria-label="Move card">
      {last && (
        <small>
          <History size={15} />
          Last session · {attemptLabel(last)}
        </small>
      )}
      {note && <p>{note}</p>}
      {moves.map((move) => {
        const content = (
          <>
            <b>{interval(move)}</b>
            <span>{move.cue || 'Crux'}</span>
          </>
        )
        return online ? (
          <button key={move.id} onClick={() => play(c, move.id)} title="Replay at half speed">
            {content}
            <Play size={14} fill="currentColor" />
            ½×
          </button>
        ) : (
          <div key={move.id}>{content}</div>
        )
      })}
    </section>
  )
}

type ProjectProps = Pick<Props, 'day' | 'marks' | 'keep' | 'pin'> & { items: Climb[] }
function Projects({ day, items: choices, keep, pin }: ProjectProps) {
  const [picked, select] = useState(() => day.pin?.ids ?? choices.map((c) => c.id))
  const [naming, nameList] = useState(false)
  const returnFocus = useRef(false)
  const edit = useRef<HTMLButtonElement>(null)
  function finishNaming() {
    returnFocus.current = true
    nameList(false)
  }
  useLayoutEffect(() => {
    if (returnFocus.current && !naming) {
      returnFocus.current = false
      edit.current?.focus()
    }
  }, [naming])
  const [name, rename] = useState(day.pin?.name ?? day.area + ' projects')
  const [saved, setSaved] = useState(false)
  const selected = choices.filter((c) => picked.includes(c.id))
  const complete = day.pin?.ids.filter((id) => !choices.some((c) => c.id === id)) ?? []
  if (!choices.length && !day.pin) return null
  return (
    <section className="session-projects" onFocus={(e) => e.target.scrollIntoView({ block: 'nearest' })}>
      <h3>{day.pin && !choices.length ? 'Completed projects' : 'Keep these projects'}</h3>
      {day.pin && (
        <div className="session-pin" role="status">
          <Pin size={17} />
          <span>{day.pin.name} · Pinned in Saved</span>
          <button onClick={() => pin(day)}>Unpin</button>
        </div>
      )}
      {complete.map((id) => (
        <div className="session-result" key={id}>
          <span>{byId.get(id)?.name}</span>
          <span>{attemptLabel(day.entries[id].attempts)}</span>
          <span className="sent-tag">
            <Check size={15} /> Sent later
          </span>
        </div>
      ))}
      {choices.map((c) => (
        <label key={c.id}>
          <input
            type="checkbox"
            checked={picked.includes(c.id)}
            onChange={(e) => {
              setSaved(false)
              select(e.target.checked ? [...picked, c.id] : picked.filter((id) => id !== c.id))
            }}
          />
          <strong>{c.name}</strong>
          <span>{attemptLabel(day.entries[c.id].attempts)}</span>
        </label>
      ))}
      {!!choices.length &&
        (naming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              pin(day, {
                name: name.trim(),
                ids: day.ids.filter((id) => complete.includes(id) || picked.includes(id)),
              })
              finishNaming()
            }}
          >
            <input
              autoFocus
              aria-label="Project list name"
              value={name}
              maxLength={60}
              onChange={(e) => rename(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
            <button type="button" onClick={finishNaming}>
              Cancel
            </button>
            <button disabled={!name.trim() || !selected.length}>Pin in Saved</button>
          </form>
        ) : (
          <div>
            <button
              data-saved={saved}
              disabled={!selected.length || saved}
              onClick={() => {
                keep((current) => saveProjects(current, selected))
                setSaved(true)
              }}
            >
              {saved ? <Check size={16} /> : <Bookmark size={16} />}
              {saved ? 'Saved for later' : selected.length === 1 ? 'Save as to-do' : 'Save as to-dos'}
            </button>
            <button ref={edit} disabled={!selected.length} onClick={() => nameList(true)}>
              <Pin size={16} />
              {day.pin ? 'Edit list' : 'Pin list'}
            </button>
          </div>
        ))}
    </section>
  )
}

function Summary({
  day,
  items,
  close,
  correct,
  credits,
  adjust,
  dayPlan,
  ...projectProps
}: ProjectProps & Pick<Props, 'close' | 'correct' | 'credits' | 'adjust' | 'dayPlan'>) {
  const [editing, edit] = useState(false)
  const [undo, setUndo] = useState<() => void>()
  const choices = projects(day, items, projectProps.marks)
  const stats = sessionStats(day, items)
  const { tried, sent, attempts, perSend, records } = stats
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function share() {
    setBusy(true)
    setFailed(false)
    try {
      const { shareSession } = await import('./seasonCard')
      await shareSession(day, stats)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const photos = [...new Map([...sent, ...tried].map((c) => [c.thumb, c])).values()].slice(0, 3)
  return (
    <div className="session-summary">
      <div className="session-bar">
        <span>Session summary</span>
        <button aria-label="Close summary" onClick={close}>
          <X size={22} />
        </button>
      </div>
      <div className="session-body">
        <div className="session-date">
          {new Date(day.started).toLocaleDateString(undefined, {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}{' '}
          · {channel.name}
        </div>
        <h2>{day.area}</h2>
        {!!photos.length && (
          <div className="session-frames">
            {photos.map((c) => (
              <OfflinePoster key={c.id} climb={c} alt="" />
            ))}
          </div>
        )}
        <dl>
          {[
            [elapsed(day.ended! - day.started), 'Duration'],
            [tried.length, 'Climbs tried'],
            [sent.length, 'Sends'],
            [attempts, 'Attempts'],
            [perSend ?? '—', 'Attempts per send'],
          ].map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {records.map(({ climb: c, label }) => (
          <div key={label} className="session-best">
            <span className="sent-tag">
              <CircleCheck size={16} />
              Hardest {records.length === 1 ? 'send' : label}
            </span>
            <strong>{c.name}</strong>
            <Grade grade={c.grade} from={c.gradeFrom} />
            <GradeCredit from={c.gradeFrom} />
          </div>
        ))}
        <div className="session-edit">
          <button className="secondary" aria-expanded={editing} onClick={() => edit(!editing)}>
            {editing ? 'Finish correcting' : 'Edit results'}
          </button>
          {undo && (
            <button
              className="tertiary"
              onClick={() => {
                undo()
                setUndo(undefined)
              }}
            >
              <Undo2 size={16} /> Undo send change
            </button>
          )}
        </div>
        {editing ? (
          <>
            <p className="session-date">Changes update your logbook and share image.</p>
            {items.map((c) => {
              const entry = day.entries[c.id]
              if (!entry) return null
              const owners = entry.sent ? [] : credits(day, c.id).map(({ outing }) => outing)
              const live = owners.some((outing) => outing.ended === undefined)
              const action = entry.sent ? 'Remove send' : owners.length ? 'Move send here' : 'Mark sent'
              function step(delta: -1 | 1) {
                setUndo(undefined)
                adjust(c.id, delta)
              }
              return (
                <div className="session-result edit-result" key={c.id}>
                  <strong>{c.name}</strong>
                  {!!owners.length && (
                    <small>
                      {live
                        ? 'Logged in your active session.'
                        : owners.length > 1
                          ? 'Credited to ' + owners.length + ' other sessions.'
                          : 'Credited to the session at ' +
                            new Date(owners[0].started).toLocaleTimeString(undefined, {
                              hour: 'numeric',
                              minute: '2-digit',
                            }) +
                            '.'}
                    </small>
                  )}
                  <div className="attempt-count">
                    <button
                      className="secondary"
                      aria-label={'Subtract attempt for ' + c.name}
                      disabled={busy || entry.attempts <= (entry.sent ? 1 : 0)}
                      onClick={() => step(-1)}
                    >
                      <Minus size={16} />
                    </button>
                    <span aria-live="polite">{attemptLabel(entry.attempts)}</span>
                    <button
                      className="secondary"
                      aria-label={'Add attempt for ' + c.name}
                      disabled={busy}
                      onClick={() => step(1)}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                  <button
                    className="secondary"
                    aria-label={action + ' for ' + c.name}
                    disabled={busy || live}
                    onClick={() => {
                      const revert = correct(
                        c.id,
                        owners.map((outing) => outing.started),
                      )
                      setUndo(() => revert)
                    }}
                  >
                    {entry.sent && <Check size={16} />} {action}
                  </button>
                </div>
              )
            })}
          </>
        ) : (
          <>
            <Projects {...projectProps} day={day} items={choices} />
            {tried
              .filter((c) => !choices.includes(c) && !day.pin?.ids.includes(c.id))
              .map((c) => (
                <div className="session-result" key={c.id}>
                  <span>{c.name}</span>
                  <span>{attemptLabel(day.entries[c.id].attempts)}</span>
                  {day.entries[c.id].sent && (
                    <span className="sent-tag">
                      <Check size={16} />
                      Sent
                    </span>
                  )}
                </div>
              ))}
          </>
        )}
      </div>
      <div className="session-actions">
        {failed && <p role="alert">Couldn’t make your image. Try again.</p>}
        <button onClick={share} disabled={busy}>
          <Share2 size={19} />
          {busy ? 'Making image…' : 'Share image'}
        </button>
        <button onClick={close}>{dayPlan ? 'Back to day plan' : 'Done'}</button>
      </div>
    </div>
  )
}

const attemptLabel = (n: number) => n + (n === 1 ? ' attempt' : ' attempts')
type Props = {
  dayPlan?: boolean
  day: Session
  close: () => void
  dispatch: (action: Action) => Session | undefined
  temporary: boolean
  play: (c: Climb, move?: string) => void
  marks: Marks
  keep: ReturnType<typeof useMarks>['keep']
  finished: Session[]
  pin: (day: Session, pin?: Session['pin']) => void
  position: ReturnType<typeof useHere>
  send: (c: Climb) => void
} & Pick<ReturnType<typeof useSession>, 'correct' | 'adjust' | 'credits'>

export default function SessionScreen({
  dayPlan,
  day,
  close,
  dispatch,
  temporary,
  play,
  send,
  correct,
  credits,
  adjust,
  marks,
  keep,
  finished,
  pin,
  position,
}: Props) {
  const online = useOnline()
  const [prompt, showPrompt] = useState<Prompt>()
  const attempt = useRef<HTMLButtonElement>(null)
  const [topo, showTopo] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusHeading = useRef(false)
  function advance(type: 'skip' | 'next', keyboard: boolean) {
    showPrompt(undefined)
    const next = dispatch({ type })
    focusHeading.current = keyboard && !!next && next.current !== day.current
  }
  const current = useRef<HTMLButtonElement>(null)
  const active = day.ended === undefined
  useScreenAwake(active)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    const el = dialog.current!
    if (!active) el.querySelector('button')?.focus()
    const row = current.current
    if (row && matchMedia('(min-width: 781px)').matches) row.scrollIntoView({ block: 'nearest' })
    if (focusHeading.current) {
      focusHeading.current = false
      heading.current?.focus()
      // Keep the next keyboard target in view too, even when notices sit above the climb.
      el.querySelector('.session-actions')?.scrollIntoView({ block: 'nearest' })
    } else el.scrollTop = 0
  }, [day.current, active])

  const all = day.ids.map((id) => byId.get(id)!)
  const items = day.group?.mine ? day.group.mine.map((id) => byId.get(id)!) : all
  const stops = myStops(day)
  const at = stops?.find((s) => s.ids.includes(day.current) || s.target === day.current)
  const meetOnly = at && !at.ids.length
  const rows = stops
    ? stops.flatMap((stop) =>
        (stop.ids.length ? stop.ids : [stop.anchor]).map((id) => ({ item: byId.get(id)!, stop })),
      )
    : items.map((item) => ({ item, stop: undefined }))
  const choose = (id: string) => dispatch({ type: 'choose', id })
  const c = byId.get(day.current)!
  const entry = day.entries[day.current]
  const sent = entry?.sent
  const owner = sendId(marks, c.id) ?? c.id
  const days = sendDays(marks, owner)
  const logged = !sent && !!days.length
  const already = logged && (days.includes(today()) || !!siblingSend(marks, owner, today()))
  const scout = useScout()
  const hidden = scout.only(c)
  const canStudy = !scout.still.has(c.videoId)
  const focus = nextMove(marks, c, prompt?.at)
  // A cue can change in the viewer while this session stays open underneath.
  useLayoutEffect(() => showPrompt(undefined), [day.current, focus.move?.id, canStudy])
  const count = items.filter((item) => day.entries[item.id]?.sent).length
  return (
    <dialog
      ref={dialog}
      className="session"
      aria-label={active ? 'Climbing session' : 'Session summary'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      {temporary && (
        <div className="notice">Storage is unavailable. Keep this tab open to keep your session.</div>
      )}
      {!active ? (
        <Summary {...{ dayPlan, day, items, close, marks, keep, pin, correct, adjust, credits }} />
      ) : (
        <>
          <div className="session-bar">
            <button onClick={close} aria-label={dayPlan ? 'Back to day plan' : 'Minimize session'}>
              {dayPlan ? 'Day plan' : <ChevronDown size={24} />}
            </button>
            <Clock started={day.started} />
            <button onClick={() => dispatch({ type: 'end', time: Date.now() })}>End session</button>
          </div>
          <div className="session-layout">
            <div className="session-body">
              {day.quick && <p className="session-date">{returnTimes(day.quick)}</p>}
              <DepartureButton
                key={day.started + ':' + day.current}
                live
                quick={day.quick}
                items={all}
                group={day.group}
                stops={day.stops}
                meet={at?.number}
              />
              {stops && at && <MeetingStops {...{ day, stops, at, byId, choose }} />}
              <div className="session-cover">
                <p role="status">Photo unavailable. Reconnect to load it.</p>
                {meetOnly ? (
                  <div className="session-photo">
                    <OfflinePoster climb={c} alt={'Meeting photo for stop ' + at.number} />
                  </div>
                ) : (
                  <button
                    className="session-photo"
                    aria-label={hidden ? 'Scout only' : online ? 'Play beta' : 'View climb details'}
                    onClick={() => play(c)}
                  >
                    <OfflinePoster key={String(online)} climb={c} alt="" />
                    <span>
                      {hidden ? (
                        <>
                          <EyeOff size={16} /> Scout only
                        </>
                      ) : online ? (
                        <>
                          <Play size={16} fill="currentColor" /> Play beta
                        </>
                      ) : (
                        'Climb details'
                      )}
                    </span>
                  </button>
                )}
                <FindButton key={c.id} c={c} from="session" />
                <button className="session-map" aria-haspopup="dialog" onClick={() => showTopo(true)}>
                  <MapIcon size={17} />
                  Pocket topo
                </button>
              </div>
              {topo && (
                <Suspense fallback={<p role="status">Opening topo…</p>}>
                  <PocketTopo
                    items={all}
                    current={c.id}
                    itinerary={stops}
                    position={position}
                    close={() => showTopo(false)}
                    choose={(id) => {
                      showTopo(false)
                      dispatch({ type: 'choose', id })
                    }}
                  />
                </Suspense>
              )}
              <div className="session-place">
                <MapPin size={16} />
                {[c.crag || c.sector, c.area].filter(Boolean).join(' · ')}
              </div>
              {meetOnly ? (
                <>
                  <h2 ref={heading} tabIndex={-1} aria-live="polite">
                    Meet only
                  </h2>
                  <div className="meet-only">
                    No climbs in your range here. Meet your group or walk on.
                    {rows.length > 1 && (
                      <button className="primary" onClick={(e) => advance('next', e.detail === 0)}>
                        Next stop <ArrowRight size={18} />
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <h2 ref={heading} tabIndex={-1} aria-live="polite">
                    {c.name}
                  </h2>
                  <div className="meta">
                    {c.grade ? (
                      <>
                        <Grade grade={c.grade} from={c.gradeFrom} />
                        <GradeCredit from={c.gradeFrom} />
                      </>
                    ) : (
                      c.type
                    )}
                    <Rating value={c.rating} />
                    <span className="live-attempts">
                      <span aria-live="polite">{attemptLabel(entry?.attempts ?? 0)}</span>
                      {!!entry?.attempts && !sent && (
                        <button
                          className="tertiary undo-attempt"
                          aria-label="Undo attempt"
                          onClick={() => {
                            dispatch({ type: 'undoAttempt' })
                            showPrompt(undefined)
                            attempt.current?.focus()
                          }}
                        >
                          <Undo2 size={16} /> Undo
                        </button>
                      )}
                    </span>
                  </div>
                  {canStudy && (
                    <>
                      <Moves key={c.id} {...{ c, marks, finished, play, online }} />
                      <Reminder
                        {...focus}
                        visits={{ c, marks, finished, keep }}
                        replay={online && focus.move ? () => play(c, focus.move?.id) : undefined}
                      />
                    </>
                  )}
                  {logged && (
                    <button className="tertiary session-logged" onClick={() => play(c)}>
                      <History size={16} />
                      {days[0] ? 'Logged ' + dateLabel(days[0]) : 'Logged without a date'} · Review
                    </button>
                  )}
                  <div className="session-actions">
                    <button
                      ref={attempt}
                      disabled={!!sent}
                      onClick={(e) => {
                        const draft = canStudy ? practiceTime(marks, c.id) : null
                        if (dispatch({ type: 'attempt', draft }) && draft !== null)
                          showPrompt({ at: draft, keyboard: e.detail === 0, move: focus.move?.id })
                      }}
                    >
                      <Plus size={22} />
                      Attempt
                    </button>
                    <button
                      disabled={already}
                      className={logged ? 'session-repeat' : undefined}
                      onClick={(e) => {
                        showPrompt(undefined)
                        send(c)
                        if (!sent) celebrate(e.currentTarget)
                      }}
                    >
                      {sent ? <Undo2 size={20} /> : !logged && <CircleCheck size={22} />}
                      {sent
                        ? 'Undo send'
                        : already
                          ? 'Logged today'
                          : logged
                            ? 'Sent again today'
                            : 'Sent'}
                    </button>
                    <button disabled={!!sent} onClick={(e) => advance('skip', e.detail === 0)}>
                      <SkipForward size={17} />
                      Skip
                    </button>
                    <button
                      disabled={rows.length === 1}
                      onClick={(e) => advance('next', e.detail === 0)}
                    >
                      Next
                      <ArrowRight size={19} />
                    </button>
                  </div>
                  {canStudy && prompt && (
                    <Correction
                      key={prompt.at}
                      {...{ c, keep, prompt }}
                      close={() => {
                        showPrompt(undefined)
                        attempt.current?.focus()
                      }}
                    />
                  )}
                </>
              )}
            </div>
            <section className="session-list" aria-label="Session climbs">
              <div>
                <Footprints size={18} />
                {at
                  ? day.group?.band === undefined
                    ? 'Group circuit'
                    : day.group.bands[day.group.band].join('–')
                  : 'Climb ' + (day.ids.indexOf(c.id) + 1) + ' of ' + items.length}
                <span>{count} sent</span>
              </div>
              <div>
                {rows.map(({ item, stop }, i) => {
                  const result = day.entries[item.id]
                  const here = c === item
                  return (
                    <button
                      ref={here ? current : null}
                      key={item.id}
                      aria-current={here ? 'step' : undefined}
                      onClick={() => dispatch({ type: 'choose', id: item.id })}
                    >
                      {!stop && <small>{i + 1}</small>}
                      <Photo
                        loading="lazy"
                        src={item.small}
                        alt=""
                        style={{ objectPosition: item.crop }}
                      />
                      <strong>
                        {stop && <small>Stop {stop.number}</small>}
                        {stop && !stop.ids.length ? stop.name : item.name}
                      </strong>
                      {stop && !stop.ids.length ? (
                        <span>Meet only</span>
                      ) : result?.sent ? (
                        <span className="sent-tag">
                          <Check size={15} />
                          Sent
                        </span>
                      ) : (
                        <span>
                          {result?.skipped
                            ? 'Skipped'
                            : result?.attempts
                              ? attemptLabel(result.attempts)
                              : here
                                ? 'Now'
                                : 'To do'}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </dialog>
  )
}
