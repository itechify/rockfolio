import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  Footprints,
  MapPin,
  Play,
  Plus,
  Share2,
  SkipForward,
  Timer,
  Undo2,
  X,
} from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import { celebrate } from './motion'
import { elapsed, sessionStats, type Action, type Session } from './session'
import { Grade, GradeCredit, Rating } from './ui'
import { Prepare } from './Offline'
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

function Summary({ day, items, close }: { day: Session; items: Climb[]; close: () => void }) {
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
              <img key={c.id} alt="" src={c.thumb} style={{ objectPosition: c.crop }} />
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
        {tried.map((c) => (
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
      </div>
      <div className="session-actions">
        {failed && <p role="alert">Couldn’t make the image. Try again.</p>}
        <button onClick={share} disabled={busy}>
          <Share2 size={19} />
          {busy ? 'Making image…' : 'Share image'}
        </button>
        <button onClick={close}>Done</button>
      </div>
    </div>
  )
}

const attemptLabel = (n: number) => n + (n === 1 ? ' attempt' : ' attempts')
type Props = {
  day: Session
  close: () => void
  dispatch: (action: Action) => Session | undefined
  temporary: boolean
  play: (c: Climb) => void
  logged: boolean
  send: (c: Climb) => void
}

export default function SessionScreen({ day, close, dispatch, temporary, play, send, logged }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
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
    el.scrollTop = 0
  }, [day.current, active])

  const items = day.ids.map((id) => byId.get(id)!)
  const c = byId.get(day.current)!
  const entry = day.entries[day.current]
  const sent = entry?.sent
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
        <div className="notice">Storage unavailable. Keep this tab open to retain your session.</div>
      )}
      {!active ? (
        <Summary day={day} items={items} close={close} />
      ) : (
        <>
          <div className="session-bar">
            <button onClick={close} aria-label="Minimize session">
              <ChevronDown size={24} />
            </button>
            <Clock started={day.started} />
            <button onClick={() => dispatch({ type: 'end', time: Date.now() })}>End session</button>
          </div>
          <div className="session-layout">
            <div className="session-body">
              <button className="session-photo" aria-label="Play beta" onClick={() => play(c)}>
                <img key={c.id} src={c.thumb} style={{ objectPosition: c.crop }} alt="" />
                <span>
                  <Play size={16} fill="currentColor" />
                  Play beta
                </span>
              </button>
              <div className="session-place">
                <MapPin size={16} />
                {[c.crag || c.sector, c.area].filter(Boolean).join(' · ')}
              </div>
              <h2 aria-live="polite">{c.name}</h2>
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
                <span aria-live="polite">{attemptLabel(entry?.attempts ?? 0)}</span>
              </div>
              <div className="session-actions">
                <button disabled={!!sent} onClick={() => dispatch({ type: 'attempt' })}>
                  <Plus size={22} />
                  Attempt
                </button>
                <button
                  disabled={!sent && logged}
                  onClick={(e) => {
                    send(c)
                    if (!sent) celebrate(e.currentTarget)
                  }}
                >
                  {sent ? <Undo2 size={20} /> : !logged && <CircleCheck size={22} />}
                  {sent ? 'Undo send' : logged ? 'Already logged' : 'Sent'}
                </button>
                <button disabled={!!sent} onClick={() => dispatch({ type: 'skip' })}>
                  <SkipForward size={17} />
                  Skip
                </button>
                <button disabled={items.length === 1} onClick={() => dispatch({ type: 'next' })}>
                  Next
                  <ArrowRight size={19} />
                </button>
              </div>
            </div>
            <section className="session-list" aria-label="Session climbs">
              <div>
                <Footprints size={18} />
                Climb {day.ids.indexOf(c.id) + 1} of {items.length}
                <span>{count} sent</span>
              </div>
              <div>
                {items.map((item, i) => {
                  const result = day.entries[item.id]
                  const here = c === item
                  return (
                    <button
                      ref={here ? current : null}
                      key={item.id}
                      aria-current={here ? 'step' : undefined}
                      onClick={() => dispatch({ type: 'choose', id: item.id })}
                    >
                      <small>{i + 1}</small>
                      <img
                        loading="lazy"
                        src={item.small}
                        alt=""
                        style={{ objectPosition: item.crop }}
                      />
                      <strong>{item.name}</strong>
                      {result?.sent ? (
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
              <Prepare items={items} />
            </section>
          </div>
        </>
      )}
    </dialog>
  )
}
