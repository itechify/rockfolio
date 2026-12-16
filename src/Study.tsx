// Repeats the last few seconds of a video, at half speed if wanted, to study one move.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Repeat, Turtle } from 'lucide-react'
import { duration } from './catalog'
import { forgetPlayers, loadPlayers } from './players'

const span = 5
/** YouTube reports its time a few times a second, so a jump takes a moment to show. */
const settle = 700
/** Further off than this, the visitor has moved on to another part of the video. */
const strayed = 1.5

export function Study({
  frame,
  start,
}: {
  frame: RefObject<HTMLIFrameElement | null>
  /** Where the climb begins in a longer video. */
  start: number
}) {
  const player = useRef<Promise<YT.Player> | null>(null)
  const jumped = useRef(0)
  const [range, setRange] = useState<[number, number] | null>(null)
  const [slow, setSlow] = useState(false)
  const [failed, setFailed] = useState(false)
  // The answer can come after the visitor has moved on, when the frame holds the next video.
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [])

  function connect() {
    player.current ??= new Promise<YT.Player>((resolve, reject) => {
      const timer = setTimeout(() => {
        forgetPlayers()
        reject(new Error('No answer from the player'))
      }, 10000)
      loadPlayers()
        .then(() => {
          if (gone.current) return clearTimeout(timer)
          new YT.Player(frame.current!, {
            events: {
              onReady: ({ target }) => {
                clearTimeout(timer)
                resolve(target)
              },
            },
          })
        })
        .catch(reject)
    })
    return player.current
  }
  async function control(act: (player: YT.Player) => void) {
    setFailed(false)
    try {
      const to = await connect()
      if (!gone.current) act(to)
    } catch {
      player.current = null
      setFailed(true)
    }
  }
  function jump(to: YT.Player, seconds: number) {
    jumped.current = performance.now()
    to.seekTo(seconds, true)
  }
  const repeat = () =>
    range
      ? setRange(null)
      : control((p) => {
          const from = Math.max(start, p.getCurrentTime() - span)
          setRange([from, from + span])
          jump(p, from)
          p.playVideo()
        })
  useEffect(() => {
    if (!range) return
    const [from, to] = range
    const timer = setInterval(async () => {
      const p = await player.current
      if (!p || performance.now() - jumped.current < settle) return
      const now = p.getCurrentTime()
      if (now < from - strayed || now > to + strayed) setRange(null)
      else if (now >= to || p.getPlayerState() === YT.PlayerState.ENDED) jump(p, from)
    }, 100)
    return () => clearInterval(timer)
  }, [range])

  const looped = range ? duration(Math.floor(range[0])) + '–' + duration(Math.ceil(range[1])) : undefined
  return (
    <div className="study" role="group" aria-label="Study a move">
      <button
        aria-pressed={!!range}
        aria-label={looped && 'Repeat ' + looped}
        title={looped && 'Stop repeating'}
        onClick={repeat}
      >
        <Repeat size={16} />
        {looped || 'Repeat last 5 s'}
      </button>
      <button
        aria-pressed={slow}
        onClick={() =>
          control((p) => {
            p.setPlaybackRate(slow ? 1 : 0.5)
            setSlow(!slow)
          })
        }
      >
        <Turtle size={16} />
        Half speed
      </button>
      {failed && <p role="status">YouTube’s controls didn’t answer. Use those in the video.</p>}
    </div>
  )
}
