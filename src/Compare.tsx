import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Check,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Flag,
  X,
  MapPin,
  ChevronDown,
  Minus,
  Plus,
  StepBack,
  StepForward,
  Repeat,
  Turtle,
} from 'lucide-react'
import { allBeta, channel, duration, locationName, type Beta, type Climb } from './catalog'
import { gradeText, OfflinePoster } from './ui'
import { choosePartner, lineUp, linedUp } from './address'
import { useOnline } from './here'
import { controlled, forgetPlayers, loadPlayers } from './players'
import { compareLink, follow, pairLink, share, sharesNatively, youtube } from './share'
import { startAt, type Pair } from './sync'
import { pace, useTransport } from './useTransport'

export function MostFilmed({ results, play }: { results: Climb[]; play: (c: Climb) => void }) {
  const strip = useRef<HTMLDivElement>(null)
  // Different takes of the same climb point to the same set of partners.
  const seen = new Set<string>()
  const picks = results
    .filter((c) => {
      const others = allBeta(c)
      if (others.length < 2) return false
      const key = others.map((o) => o.climb.id).join('/')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => allBeta(b).length - allBeta(a).length)
  if (!picks.length) return null
  function scroll(by: number) {
    const el = strip.current!
    el.scrollBy({ left: by * (el.firstElementChild!.clientWidth + 12) })
  }
  return (
    <section className="most-filmed" aria-label="Most filmed">
      <div>
        <h2>Most filmed</h2>
        <button aria-label="Previous featured climb" onClick={() => scroll(-1)}>
          <ChevronLeft size={18} />
        </button>
        <button aria-label="Next featured climb" onClick={() => scroll(1)}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div ref={strip} className="film-picks">
        {picks.map((c) => {
          const others = allBeta(c)
          return (
            <a key={c.id} href={compareLink(c)} onClick={follow(() => play(c))}>
              <span className="pick-photos">
                {[c, others[0].climb].map((climb) => (
                  <img
                    key={climb.id}
                    loading="lazy"
                    src={climb.small}
                    style={{ objectPosition: climb.crop }}
                    alt=""
                  />
                ))}
              </span>
              <span className="filmed-by">
                {[channel, ...others.map((o) => o.channel)].map((p) => (
                  <img key={p.key} src={p.avatar} alt="" />
                ))}
                {others.length + 1} channels
              </span>
              <strong>{c.name}</strong>
            </a>
          )
        })}
      </div>
    </section>
  )
}

/** The address names the other channel after the starts, unless it's the first one that has the climb. */
const named = () =>
  location.hash
    .split('/')
    .slice(2)
    .find((part) => /[a-z]/i.test(part))
function starts(first: Climb, second: Beta['climb']): Pair {
  const [, , a, b] = location.hash.split('/')
  const valid = (s: string, c: Beta['climb']) =>
    /^\d+(?:\.\d)?$/.test(s) && Number(s) < c.seconds ? Number(s) : c.start
  return [valid(a, first), valid(b, second)]
}
const differ = (marks: Pair, first: Climb, second: Beta['climb']) =>
  marks[0] !== first.start || marks[1] !== second.start
type Props = {
  c: Climb
  close: () => void
  solo: () => void
  step: (move: number) => void
  /** The step that led here, so that its button keeps focus. */
  arrived: number
  total: number
  /** Both players have loaded, or won't. */
  ready: () => void
}

export function Compare(props: Props & { others: Beta[] }) {
  const { c, others } = props
  const [other, choose] = useState(() => others.find((o) => o.channel.key === named()) ?? others[0])
  const [chosen, setChosen] = useState(false)
  /** The start controls are only in the way once the videos line up. A link that brings starts shows them. */
  const [lining, setLining] = useState(() => differ(starts(c, other.climb), c, other.climb))
  /** One opened from the list starts at normal speed. */
  const [speed, setSpeed] = useState(() => (props.arrived || history.state?.below ? pace.last : 1))
  // The address brought these, from a link or a reload. A step to the next pair leaves it behind.
  useEffect(() => {
    if (lining) lineUp(c, other, starts(c, other.climb))
    if (named()) choosePartner(c, other)
  }, [])
  return (
    <Comparison
      key={other.channel.key}
      {...props}
      {...{ other, chosen, lining, setLining, speed, setSpeed }}
      choose={(next) => {
        const [, , first] = location.hash.split('/')
        const known = linedUp(c, next)
        const marks = known ?? [first ?? c.start, next.climb.start]
        // The first video starts at a move, and the new one still has to be put there.
        if (!known && Number(marks[0]) !== c.start) setLining(true)
        const address = ['#compare', c.id, ...marks, next.channel.key].join('/')
        history.replaceState(history.state, '', address)
        choosePartner(c, next)
        choose(next)
        setChosen(true)
      }}
    />
  )
}
function Comparison({
  c,
  close,
  solo,
  step,
  arrived,
  total,
  ready: loaded,
  others,
  other,
  chosen,
  choose,
  lining,
  setLining,
  speed,
  setSpeed,
}: Props & {
  /** Every channel with this climb, and the one to compare with. */
  others: Beta[]
  other: Beta
  /** The visitor picked the other channel here, so its button keeps focus. */
  chosen: boolean
  choose: (other: Beta) => void
  /** The controls for each start are out. */
  lining: boolean
  setLining: (on: boolean) => void
  speed: number
  setSpeed: (speed: number) => void
}) {
  const pair = [{ channel, climb: c }, other]
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef<EventTarget | null>(null)
  const [ready, setReady] = useState(0)
  const [error, setError] = useState(false)
  const [marks, setMarks] = useState(() => starts(c, other.climb))
  const initial = useRef(marks).current
  const [shared, setShared] = useState(false)
  const [manual, setManual] = useState(false)
  /** Each new try gets frames of its own, since the last ones may still be held by a player. */
  const [attempt, setAttempt] = useState(0)
  const [marked, setMarked] = useState(false)
  const lengths: Pair = [c.seconds, other.climb.seconds]
  const enabled = ready === 2 && !error
  const online = useOnline()
  // Keep connected players through a drop. Discard a partial connection and
  // start both frames together when the signal returns.
  const playable = online || enabled
  /** Only the videos' own controls work, so the shared ones would be a wall of gray. */
  const apart = !playable || error
  const {
    players,
    stateChanged,
    positions,
    align,
    running,
    toggle,
    replay,
    move,
    rate,
    repeat,
    repeating,
  } = useTransport(marks, lengths, enabled, speed, setSpeed)
  const lined = marked || differ(marks, c, other.climb)
  const slow = () => rate(speed === 0.5 ? 1 : 0.5)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.focus()
    if (chosen) el.querySelector<HTMLElement>('.partners [aria-pressed=true]')?.focus()
    else if (arrived)
      el.querySelector<HTMLElement>(
        '.pair-nav > :' + (arrived > 0 ? 'last' : 'first') + '-child',
      )?.focus()
    return () => el.close()
  }, [])
  useEffect(() => {
    if (!playable) {
      setReady(0)
      setError(false)
      loaded()
      return
    }
    const el = ref.current!
    let disposed = false
    const fail = () => {
      if (disposed) return
      setError(true)
      loaded()
    }
    let broken = false
    const timer = window.setTimeout(() => {
      forgetPlayers()
      fail()
    }, 12000)
    let connected = 0
    loadPlayers()
      .then(() => {
        if (disposed) return
        players.current = Array.from(
          el.querySelectorAll('iframe'),
          (iframe, i) =>
            new YT.Player(iframe, {
              events: {
                onReady: ({ target }) => {
                  if (disposed) return
                  target.mute()
                  // Play sets it as well, but each video also has a play button of its own.
                  if (speed !== 1) target.setPlaybackRate(speed)
                  if (++connected === 2) {
                    clearTimeout(timer)
                    if (!broken) setError(false)
                    loaded()
                  }
                  setReady(connected)
                },
                onStateChange: ({ data }) => {
                  if (disposed) return
                  stateChanged(i, data)
                },
                onError: () => {
                  broken = true
                  fail()
                },
              },
            }),
        )
      })
      .catch(fail)
    return () => {
      disposed = true
      clearTimeout(timer)
      players.current.forEach((p) => p.destroy())
      players.current = []
      if (!navigator.onLine) forgetPlayers()
    }
  }, [playable, attempt])
  function retry() {
    setReady(0)
    setError(false)
    setAttempt((n) => n + 1)
    // The button goes away with the message.
    ref.current!.focus()
  }
  function mark(next: Pair, { side, reset = false }: { side?: number; reset?: boolean } = {}) {
    align(next, side)
    const usual = other === others[0]
    const address = [c.id, ...(reset && usual ? [] : next), ...(usual ? [] : [other.channel.key])]
    history.replaceState(history.state, '', '#compare/' + address.join('/'))
    lineUp(c, other, reset ? undefined : next)
    setMarks(next)
    setShared(false)
    setManual(false)
    setMarked(!reset)
  }
  function adjust(i: number, tenths?: number) {
    const next: Pair = [...marks]
    const at = tenths === undefined ? positions()[i] : (Math.round(marks[i] * 10) + tenths) / 10
    next[i] = startAt(at, lengths[i])
    mark(next, { side: i })
  }
  async function copy() {
    if (await share(pairLink(), c.name + ' · Compare beta')) setShared(!sharesNatively())
    else setManual(true)
  }
  return (
    <dialog
      aria-label={c.name + ' beta comparison'}
      className="comparison"
      ref={ref}
      // Safari gives a pressed button no focus, so the window takes it and the keys go on working.
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        pressed.current = e.target
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressed.current === ref.current) close()
      }}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
        if (e.altKey || e.ctrlKey || e.metaKey) return
        const arrow = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        if (e.shiftKey) {
          if (arrow && total > 1) {
            e.preventDefault()
            step(arrow)
          }
          return
        }
        if (!enabled) return
        if (arrow) move(2 * arrow)
        else if (e.key === ',' || e.key === '.') move(e.key === ',' ? -0.1 : 0.1)
        else if (e.key === ' ') {
          // A focused button or link takes Space for itself.
          if (e.target instanceof Element && e.target.closest('button, a, [role="button"]')) return
          if (!e.repeat) toggle()
        } else if (e.key.toLowerCase() === 's') {
          if (!e.repeat) slow()
        } else return
        e.preventDefault()
      }}
    >
      <div
        className={
          'screening' +
          (apart ? ' apart' : enabled ? '' : ' waiting') +
          (lining ? ' lining' : '') +
          (lined || apart ? '' : ' hinting')
        }
      >
        {/* On phones and in short windows this fills what the controls below it leave. */}
        <div className="viewing">
          <div className="comparison-title">
            <div>
              <h1>{c.name}</h1>
              <p>
                <MapPin size={14} />
                {locationName(c)}
              </p>
            </div>
            <button
              className="copy-pair"
              aria-label={
                shared
                  ? 'Copied link'
                  : (sharesNatively() ? 'Share' : 'Copy link') + ' to this comparison'
              }
              onClick={copy}
            >
              {shared ? <Check size={18} /> : <Link2 size={18} />}
              <span>{shared ? 'Copied' : sharesNatively() ? 'Share' : 'Copy link'}</span>
            </button>
            <button className="dismiss" onClick={close} aria-label="Close comparison">
              <X size={21} />
            </button>
          </div>
          {manual && (
            <input
              readOnly
              aria-label="Comparison link"
              value={pairLink()}
              onFocus={(e) => e.target.select()}
            />
          )}
          {others.length > 1 && (
            <div className="partners" role="group" aria-label="Compare with">
              {others.map((o) => (
                <button
                  key={o.channel.key}
                  aria-pressed={o === other}
                  onClick={() => o !== other && choose(o)}
                >
                  <img src={o.channel.avatar} alt="" />
                  {o.channel.name}
                  {o === other && <Check size={14} />}
                </button>
              ))}
            </div>
          )}
          <div
            className={'angles ' + ['horizontal', 'mixed', ''][pair.filter((p) => p.climb.short).length]}
          >
            {pair.map(({ channel: profile, climb }, i) => (
              <div className={climb.short ? 'angle tall' : 'angle'} key={profile.key}>
                <div className="credit">
                  <a href={youtube(climb)} target="_blank" rel="noreferrer">
                    <img src={profile.avatar} alt="" />
                    {profile.name}
                    <ArrowUpRight size={13} />
                  </a>
                  {climb.grade && (
                    <span>
                      {gradeText(climb.grade)}
                      {climb.gradeFrom && ' from ' + climb.gradeFrom}
                    </span>
                  )}
                </div>
                {!playable ? (
                  <div className="pair-poster">
                    <OfflinePoster climb={climb} alt="" />
                    <strong>{climb.name}</strong>
                  </div>
                ) : (
                  <iframe
                    key={attempt}
                    title={profile.name + ' · ' + climb.name}
                    src={
                      'https://www.youtube-nocookie.com/embed/' +
                      climb.videoId +
                      '?playsinline=1&rel=0' +
                      controlled() +
                      '&start=' +
                      Math.floor(initial[i])
                    }
                    referrerPolicy="strict-origin-when-cross-origin"
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    style={{
                      backgroundImage: 'url("' + climb.small + '")',
                      backgroundPosition: climb.crop,
                    }}
                  />
                )}
                {lining && (
                  <div className="alignment" role="group" aria-label={profile.name + ' start'}>
                    <Flag size={14} /> Start
                    <button
                      disabled={!enabled || marks[i] <= 0}
                      aria-label="Start 0.1 seconds earlier"
                      title="Start 0.1 seconds earlier"
                      onClick={() => adjust(i, -1)}
                    >
                      <Minus size={16} />
                    </button>
                    <small>
                      {duration(Math.floor(marks[i]))}
                      {marks[i] % 1 !== 0 && '.' + Math.round((marks[i] % 1) * 10)}
                    </small>
                    <button
                      disabled={!enabled || marks[i] >= lengths[i] - 0.1}
                      aria-label="Start 0.1 seconds later"
                      title="Start 0.1 seconds later"
                      onClick={() => adjust(i, 1)}
                    >
                      <Plus size={16} />
                    </button>
                    <button disabled={!enabled} onClick={() => adjust(i)}>
                      Set start here
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="transport" hidden={apart} role="group" aria-label="Control both videos">
          <button disabled={!enabled} onClick={() => move(-2)} aria-label="Back 2 s">
            −2 s
          </button>
          <button
            disabled={!enabled}
            onClick={() => move(-0.1)}
            aria-label="Back 0.1 seconds"
            title="Pause and step back 0.1 seconds"
          >
            <StepBack size={18} />
          </button>
          <button className="start-pair" disabled={!enabled} onClick={toggle}>
            {running ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            {running ? 'Pause both' : 'Play both'}
          </button>
          <button
            disabled={!enabled}
            onClick={() => move(0.1)}
            aria-label="Forward 0.1 seconds"
            title="Pause and step forward 0.1 seconds"
          >
            <StepForward size={18} />
          </button>
          <button disabled={!enabled} onClick={() => move(2)} aria-label="Forward 2 s">
            +2 s
          </button>
          <button disabled={!enabled} onClick={replay} title="Play both from the marked starts">
            <RotateCcw size={17} /> Replay
          </button>
          <button
            disabled={!enabled}
            aria-pressed={speed === 0.5}
            onClick={slow}
            aria-label="Half speed"
          >
            <Turtle size={18} /> <span>Half speed</span>
          </button>
          <button disabled={!enabled} aria-pressed={repeating} onClick={repeat}>
            <Repeat size={17} /> Repeat last 5 s
          </button>
          <button
            disabled={!enabled}
            onClick={() => {
              // Starts that are set already are there to look at and change, not to lose.
              if (!lining && !lined) mark(positions().map((at, i) => startAt(at, lengths[i])) as Pair)
              setLining(!lining)
            }}
            title={
              lining
                ? 'Put the start controls away and keep the starts'
                : lined
                  ? 'Bring back the start controls'
                  : 'Use the current position of each video as its start'
            }
          >
            {lining ? <Check size={16} /> : <Flag size={16} />}
            {lining ? 'Hide starts' : lined ? 'Edit starts' : 'Set starts'}
          </button>
          <label className="rate">
            <select
              aria-label="Playback speed"
              disabled={!enabled}
              value={speed}
              onChange={(e) => rate(Number(e.target.value))}
            >
              {[0.25, 0.5, 0.75, 1].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        <p className="hint" role="status">
          {!playable ? (
            'You’re offline. Both videos will load when you reconnect.'
          ) : error ? (
            'These two can’t be controlled together right now. Play each one here, or open it on YouTube above.'
          ) : !enabled ? (
            'Connecting both players…'
          ) : lined ? (
            <>
              Replay and shared links use {lining ? 'these' : 'your'} starts.{' '}
              <button onClick={() => mark([c.start, other.climb.start], { reset: true })}>Reset</button>
            </>
          ) : (
            'Scrub each video to the same move, then choose Set starts.'
          )}
        </p>
        {playable && error && (
          <button className="retry" onClick={retry}>
            <RotateCcw size={16} /> Try again
          </button>
        )}
        <p className="pair-keys" hidden={apart}>
          <kbd>Space</kbd> Play / pause <kbd>← →</kbd> Seek 2 s <kbd>, .</kbd> Step 0.1 s <kbd>S</kbd>{' '}
          Half speed <kbd>Shift + ← →</kbd> Change pair
        </p>
        <div className="pair-nav">
          <button disabled={total < 2} onClick={() => step(-1)}>
            <ChevronLeft size={17} />
            Previous
          </button>
          <button onClick={solo}>Climb details</button>
          <button disabled={total < 2} onClick={() => step(1)}>
            Next pair
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </dialog>
  )
}
