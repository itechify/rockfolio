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
} from 'lucide-react'
import { allBeta, channel, duration, locationName, type Beta, type Climb } from './catalog'
import { gradeText } from './ui'
import { controlled, forgetPlayers, loadPlayers } from './players'
import { pairLink, share, sharesNatively, youtube } from './share'

type Pair = [number, number]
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

export function Compare(props: Props) {
  const { c } = props
  const others = allBeta(c)
  const [other, choose] = useState(() => others.find((o) => o.channel.key === named()) ?? others[0])
  const [chosen, setChosen] = useState(false)
  return (
    <Comparison
      key={other.channel.key}
      {...props}
      {...{ others, other, chosen }}
      choose={(next) => {
        const [, , first] = location.hash.split('/')
        const marks = [first ?? c.start, next.climb.start, next.channel.key]
        history.replaceState(history.state, '', ['#compare/' + c.id, ...marks].join('/'))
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
}: Props & {
  /** Every channel with this climb, and the one to compare with. */
  others: Beta[]
  other: Beta
  /** The visitor picked the other channel here, so its button keeps focus. */
  chosen: boolean
  choose: (other: Beta) => void
}) {
  const pair = [{ channel, climb: c }, other]
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef<EventTarget | null>(null)
  const players = useRef<YT.Player[]>([])
  const alignTimer = useRef<number | undefined>(undefined)
  const [ready, setReady] = useState(0)
  const [playing, setPlaying] = useState([false, false])
  const [error, setError] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [marks, setMarks] = useState(() => starts(c, other.climb))
  const initial = useRef(marks).current
  const [shared, setShared] = useState(false)
  const [manual, setManual] = useState(false)
  const [marked, setMarked] = useState(false)
  const running = playing.some(Boolean)
  const enabled = ready === 2 && !error
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    if (chosen) el.querySelector<HTMLElement>('.partners [aria-pressed=true]')?.focus()
    else if (arrived)
      el.querySelector<HTMLElement>(
        '.pair-nav > :' + (arrived > 0 ? 'last' : 'first') + '-child',
      )?.focus()
    return () => el.close()
  }, [])
  useEffect(() => {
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
                  if (++connected === 2) {
                    clearTimeout(timer)
                    if (!broken) setError(false)
                    loaded()
                  }
                  setReady(connected)
                },
                onStateChange: ({ data }) => {
                  if (disposed) return
                  const active = data === YT.PlayerState.PLAYING || data === YT.PlayerState.BUFFERING
                  setPlaying((prev) => prev.map((p, index) => (index === i ? active : p)))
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
      clearInterval(alignTimer.current)
      clearTimeout(timer)
      players.current.forEach((p) => p.destroy())
    }
  }, [])
  function playBoth(replay = false) {
    const feeds = players.current
    const from = feeds.map((p, i) => {
      const state = p.getPlayerState()
      if (
        replay ||
        state === YT.PlayerState.UNSTARTED ||
        state === YT.PlayerState.CUED ||
        state === YT.PlayerState.ENDED
      ) {
        if (replay || marks[i] > 0 || state === YT.PlayerState.ENDED) p.seekTo(marks[i], true)
        return marks[i]
      }
      return p.getCurrentTime()
    })
    feeds.forEach((p) => {
      p.setPlaybackRate(speed)
      p.playVideo()
    })
    // Correct unequal startup buffering once. Leave subsequent manual scrubbing alone.
    clearInterval(alignTimer.current)
    const deadline = performance.now() + 7500
    alignTimer.current = window.setInterval(() => {
      if (performance.now() > deadline) return clearInterval(alignTimer.current)
      if (feeds.some((p) => p.getPlayerState() !== YT.PlayerState.PLAYING)) return
      const elapsed = feeds.map((p, i) => p.getCurrentTime() - from[i])
      const slower = Math.min(...elapsed)
      if (slower < 0.18) return
      clearInterval(alignTimer.current)
      const faster = elapsed[0] > elapsed[1] ? 0 : 1
      if (elapsed[faster] - slower > 0.3) feeds[faster].seekTo(from[faster] + slower, true)
    }, 120)
  }
  function pause() {
    clearInterval(alignTimer.current)
    players.current.forEach((p) => p.pauseVideo())
  }
  function mark(reset = false) {
    pause()
    const positions = players.current.map((p, i) => {
      const t = reset ? pair[i].climb.start : Math.floor((p.getCurrentTime() || 0) * 10) / 10
      return Math.min(t, pair[i].climb.seconds - 0.1)
    }) as Pair
    const usual = other === others[0]
    const address = [c.id, ...(reset && usual ? [] : positions), ...(usual ? [] : [other.channel.key])]
    history.replaceState(history.state, '', '#compare/' + address.join('/'))
    setMarks(positions)
    setShared(false)
    setManual(false)
    setMarked(!reset)
    if (reset) players.current.forEach((p, i) => p.seekTo(positions[i], true))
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
        if (total > 1 && e.key === 'ArrowRight') step(1)
        if (total > 1 && e.key === 'ArrowLeft') step(-1)
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement) && enabled) {
          e.preventDefault()
          if (running) pause()
          else playBoth()
        }
      }}
    >
      <div className="screening">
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
              shared ? 'Copied link' : (sharesNatively() ? 'Share' : 'Copy link') + ' to this comparison'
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
              </button>
            ))}
          </div>
        )}
        <div className={'angles ' + (pair.every((p) => !p.climb.short) ? 'horizontal' : '')}>
          {pair.map(({ channel: profile, climb }, i) => (
            <div className="angle" key={profile.key}>
              <div className="credit">
                <a href={youtube(climb)} target="_blank" rel="noreferrer">
                  <img src={profile.avatar} alt="" />
                  {profile.name}
                  <ArrowUpRight size={13} />
                </a>
                {climb.grade && (
                  <span title={climb.gradeFrom ? 'Grade from ' + climb.gradeFrom : undefined}>
                    {gradeText(climb.grade)}
                  </span>
                )}
                <small>
                  <Flag size={12} />
                  {duration(Math.floor(marks[i]))}
                  {marks[i] % 1 !== 0 && '.' + Math.round((marks[i] % 1) * 10)}
                </small>
              </div>
              <iframe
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
              />
            </div>
          ))}
        </div>
        <div className="transport">
          <button
            className="start-pair"
            disabled={!enabled}
            onClick={() => (running ? pause() : playBoth())}
          >
            {running ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            {running ? 'Pause both' : 'Play both'}
          </button>
          <button
            disabled={!enabled}
            onClick={() => playBoth(true)}
            title="Play both from the marked starts"
          >
            <RotateCcw size={17} />
            Replay
          </button>
          <button
            disabled={!enabled}
            onClick={() => mark()}
            title="Use the current position of each video as its start"
          >
            <Flag size={16} />
            Set starts
          </button>
          <label className="rate">
            <select
              aria-label="Playback speed"
              disabled={!enabled}
              value={speed}
              onChange={(e) => {
                const rate = Number(e.target.value)
                setSpeed(rate)
                players.current.forEach((p) => p.setPlaybackRate(rate))
              }}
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
          {error ? (
            'Shared controls unavailable. Try each video separately or open it on YouTube.'
          ) : !enabled ? (
            'Connecting both players…'
          ) : marked || marks.some((at, i) => at !== pair[i].climb.start) ? (
            <>
              Replay and shared links use these starts. <button onClick={() => mark(true)}>Reset</button>
            </>
          ) : (
            'Scrub each video to the same move, then choose Set starts.'
          )}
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
