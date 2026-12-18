import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Check, Flag, LockKeyhole, RotateCcw, Unlink, WifiOff, X } from 'lucide-react'
import { channel, channels, loadAll, portfolios, type Beta, type Climb } from './catalog'
import { useCatalogs } from './useCatalogs'
import { counterpart, pairMoves, unpairMoves, type AngleSide } from './angles'
import { capture, cueLimit, timedRange, type Crux } from './crux'
import { interval, time } from './Cruxes'
import { useOnline } from './here'
import { shelfOf, type useMarks } from './marks'
import { controlled, forgetPlayers, loadPlayers } from './players'
import { gradeText, OfflinePoster } from './ui'
import { useBack } from './useBack'
import './anotherAngle.css'

type Props = {
  c: Climb
  move: Crux
  partners: Beta[]
  keep: ReturnType<typeof useMarks>['keep']
  close: () => void
}

export default function AnotherAngle({ c, move, partners, keep, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useBack(close)
  const [repairing, repair] = useState(false)
  const [choice, choose] = useState('')
  const [error, setError] = useState('')
  const status = useCatalogs()
  const link = move.angle
  const selected = partners.find((p) => p.channel.key === choice) ?? partners[0]
  const profile = link ? channels.find((p) => p.key === link.channel)! : selected.channel
  const id = link?.climb ?? selected.climb.id
  const climb = portfolios[profile.key]?.find((other) => other.id === id)
  const shelf = shelfOf(profile)
  const original = { climb: c, channel, move }
  const match = link && climb && counterpart(original, profile, climb, shelf.read())

  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.focus()
    return () => el.close()
  }, [])
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (!e.key || shelf.keys.includes(e.key)) close()
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [shelf])

  function change(target: Climb, next?: Crux) {
    keep((own) => {
      const current = own.cruxes?.[c.videoId]?.find((item) => item.id === move.id)
      if (!current || JSON.stringify(current.angle) !== JSON.stringify(link)) {
        close()
        return own
      }
      const a = { ...original, move: current }
      const other = shelf.read()
      if (repairing && counterpart(a, profile, target, other)) {
        repair(false)
        return own
      }
      const result = next
        ? pairMoves(
            repairing ? { ...a, move: { ...current, angle: undefined } } : a,
            { channel: profile, climb: target, move: next },
            own,
            other,
          )
        : unpairMoves(a, profile, target, own, other)
      if (!result) {
        setError('Choose a moment within this climb.')
        return own
      }
      try {
        shelf.writeAngle(other, result.other)
      } catch {
        setError('Couldn’t update both cues. Check storage on this device.')
        return own
      }
      close()
      return result.own
    })
  }

  return (
    <dialog
      ref={ref}
      className="comparison move-pair"
      aria-label="Another angle"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
    >
      <div className="screening">
        <div className="comparison-title">
          <h1>Another angle</h1>
          <span>
            <LockKeyhole size={14} /> Private
          </span>
          <button className="dismiss" aria-label="Close angles" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {!link && partners.length > 1 && (
          <div className="partners" role="group" aria-label="Pair with">
            {partners.map((p) => (
              <button
                key={p.channel.key}
                aria-pressed={selected === p}
                onClick={() => choose(p.channel.key)}
              >
                <img src={p.channel.avatar} alt="" />
                {p.channel.name}
                {selected === p && <Check size={15} />}
              </button>
            ))}
          </div>
        )}
        {!climb ? (
          <p className="hint" role="status">
            {status?.missing.includes(profile) ? (
              <>
                Couldn’t load {profile.name}. <button onClick={() => void loadAll()}>Try again</button>
              </>
            ) : status?.loading ? (
              'Loading ' + profile.name + '…'
            ) : (
              'This climb is no longer available.'
            )}
          </p>
        ) : (
          <>
            {link && !match && !repairing ? (
              <p className="hint" role="status">
                The other cue isn’t on this device. Transfer your saves from {profile.name} to reconnect
                it.
              </p>
            ) : (
              <Screening
                key={id}
                {...{ original, climb, profile, match }}
                save={(item) => change(climb, item)}
              />
            )}
            {link && (
              <div className="pair-nav">
                <button onClick={() => change(climb)}>
                  <Unlink size={16} /> Unpair
                </button>
                {match && <span>Both cues stay saved.</span>}
                {!match && !repairing && <button onClick={() => repair(true)}>Pair again</button>}
              </div>
            )}
          </>
        )}
        {error && (
          <p className="hint" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}

/** Each recording has its own clock and end. Phones play one move after the other. */
function usePlayback(ref: RefObject<HTMLDivElement | null>, first: Crux, second?: Crux) {
  const online = useOnline()
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const players = useRef<YT.Player[]>([])
  const clock = useRef<number>(undefined)
  /** Each new try gets frames of its own, since the last ones may still be held by a player. */
  const [attempt, setAttempt] = useState(0)
  function replay() {
    clearInterval(clock.current)
    const sequential = matchMedia('(max-width: 650px)').matches
    // Seeks are asynchronous. YouTube can still report the end of the last replay.
    const active = new Map<number, number>()
    function play(i: number, item: Crux) {
      const p = players.current[i]
      active.set(i, performance.now() + 700)
      p.seekTo(item.start, true)
      p.setPlaybackRate(0.5)
      p.playVideo()
    }
    play(0, first)
    if (second && !sequential) play(1, second)
    else players.current[1].pauseVideo()
    clock.current = window.setInterval(() => {
      for (const [i, settled] of [...active]) {
        if (performance.now() < settled) continue
        const p = players.current[i]
        const item = i === 0 ? first : second!
        if (p.getPlayerState() !== YT.PlayerState.ENDED && p.getCurrentTime() < item.end) continue
        p.pauseVideo()
        active.delete(i)
        if (sequential && i === 0 && second) play(1, second)
      }
      if (!active.size) clearInterval(clock.current)
    }, 100)
  }
  useEffect(() => {
    if (!online) setFailed(false)
    if (!online) return
    let gone = false
    let broken = false
    const fail = () => {
      if (!gone) setFailed(true)
    }
    const timer = window.setTimeout(() => {
      forgetPlayers()
      fail()
    }, 10000)
    let count = 0
    loadPlayers()
      .then(() => {
        if (gone) return
        players.current = Array.from(
          ref.current!.querySelectorAll('iframe'),
          (el) =>
            new YT.Player(el, {
              events: {
                onError: () => {
                  broken = true
                  fail()
                },
                onReady: ({ target }) => {
                  if (gone) return
                  target.mute()
                  if (++count === 2) {
                    clearTimeout(timer)
                    if (!broken) setFailed(false)
                    setReady(true)
                  }
                },
              },
            }),
        )
      })
      .catch(fail)
    return () => {
      gone = true
      clearTimeout(timer)
      clearInterval(clock.current)
      setReady(false)
      players.current.forEach((p) => p.destroy())
      players.current = []
    }
  }, [online, attempt])
  useEffect(() => {
    if (!ready) return
    if (second) replay()
    else {
      const p = players.current[0]
      p.seekTo(first.start, true)
      p.pauseVideo()
    }
  }, [ready])
  function retry() {
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  // With an error, only each video's own controls are sure to work.
  return { online, failed, ready: ready && !failed, replay, players, attempt, retry }
}

function Screening({
  original,
  climb,
  profile,
  match,
  save,
}: {
  original: AngleSide
  climb: Climb
  profile: Beta['channel']
  match?: Crux
  save: (item: Crux) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { online, failed, ready, replay, players, attempt, retry } = usePlayback(
    ref,
    original.move,
    match,
  )
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [cue, setCue] = useState('')
  const limit = climb.start + climb.length
  const range = timedRange(from, to, limit)
  const valid = range && range.start >= climb.start
  function mark() {
    const p = players.current[1]
    const at = p.getCurrentTime()
    // Nothing of it has been shown yet, so there is no move to take.
    if (at <= climb.start) return p.playVideo()
    p.pauseVideo()
    if (!Number.isFinite(at) || at > limit) return
    const move = capture(at, limit)
    setFrom(time(Math.max(climb.start, move.start)))
    setTo(time(move.end))
  }
  const pair = [original, { climb, channel: profile, move: match }]
  return (
    <>
      <div
        className={'angles ' + (pair.every((p) => !p.climb.short) ? 'horizontal' : '')}
        ref={ref}
        tabIndex={-1}
      >
        {pair.map(({ channel: author, climb: c, move }) => (
          <section
            className={!match && move && !ready ? 'angle reference' : 'angle'}
            key={author.key}
            aria-label={author.name}
          >
            <div className="angle-credit">
              <img src={author.avatar} alt="" />
              <div>
                <h2>{c.name}</h2>
                {author.name}
              </div>
              {c.grade && (
                <span>
                  {gradeText(c.grade)}
                  {c.gradeFrom && <small>from {c.gradeFrom}</small>}
                </span>
              )}
            </div>
            <div className="angle-film">
              {!ready && !failed && (
                <div className="pair-poster">
                  <OfflinePoster climb={c} alt={c.name} />
                </div>
              )}
              {online && (
                <iframe
                  key={attempt}
                  className={ready || failed ? 'loaded' : ''}
                  title={author.name + ' · ' + c.name}
                  src={
                    'https://www.youtube-nocookie.com/embed/' +
                    c.videoId +
                    '?playsinline=1&rel=0' +
                    controlled() +
                    '&start=' +
                    Math.floor(c.start)
                  }
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              )}
            </div>
            {!move && ready && (
              <div className="angle-cue">
                <button className="tertiary" onClick={mark}>
                  <Flag size={16} /> Use last 4 s
                </button>
                <span>Pause at the end of the move.</span>
              </div>
            )}
            {move && (
              <div className="angle-cue">
                <b>
                  <Flag size={15} />
                  {interval(move)}
                </b>
                {move.cue.trim() && <strong>{move.cue}</strong>}
                {!match && ready && (
                  <button className="tertiary" onClick={replay}>
                    <RotateCcw size={16} /> Replay cue · ½×
                  </button>
                )}
              </div>
            )}
          </section>
        ))}
      </div>
      {online && failed ? (
        <>
          <p className="angle-status" role="status">
            These two can’t be controlled together right now. Play each one here.
          </p>
          <button
            className="secondary replay-angles"
            onClick={() => {
              retry()
              // The button goes away with the message.
              ref.current!.focus()
            }}
          >
            <RotateCcw size={16} /> Try again
          </button>
        </>
      ) : !online ? (
        <p className="angle-status" role="status">
          <WifiOff size={16} /> Video unavailable offline
        </p>
      ) : !ready ? (
        <p className="angle-status" role="status">
          Connecting both players…
        </p>
      ) : (
        match && (
          <button className="secondary replay-angles" onClick={replay}>
            <RotateCcw size={16} />
            Replay both · ½×
          </button>
        )
      )}
      {!match && (
        <form
          className="angle-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) save({ ...range, id: crypto.randomUUID(), cue: cue.trim() })
          }}
        >
          <div className="angle-fields">
            <label>
              Start
              <input
                value={from}
                placeholder={time(climb.start)}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              End
              <input value={to} placeholder={time(limit)} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label>
              New cue
              <input
                value={cue}
                maxLength={cueLimit}
                placeholder="What changes from this angle?"
                autoComplete="off"
                onChange={(e) => setCue(e.target.value)}
              />
            </label>
          </div>
          <div className="angle-submit">
            <span role="status">
              {from && to && !valid ? 'Choose a start before the end' : 'Enter m:ss or seconds'} ·{' '}
              {time(climb.start)}–{time(limit)}
            </span>
            <button className="secondary" disabled={!valid}>
              <Check size={17} />
              This is the same move
            </button>
          </div>
        </form>
      )}
    </>
  )
}
