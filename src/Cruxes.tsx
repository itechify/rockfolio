import { useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  Check,
  ChevronRight,
  Link2,
  Minus,
  Pencil,
  Play,
  Plus,
  Share2,
  Star,
  Trash2,
} from 'lucide-react'
import { chaptersOf, climbs, duration, type Climb } from './catalog'
import {
  chapterCues,
  overlaps,
  cruxCount,
  cruxHash,
  cueLimit,
  nudge,
  timedRange,
  type Crux,
  type Range,
} from './crux'
import { VideoCruxes } from './marks'
import { pageLink, share, sharesNatively } from './share'
import './crux.css'

export type CruxProps = {
  cruxes: Crux[]
  writeCrux: (item: Crux, remove?: boolean) => void
}

export const time = (s: number) => duration(Math.floor(s)) + (s % 1 ? '.5' : '')
export const interval = ({ start, end }: Range) => time(start) + '–' + time(end)

export function CruxHint({ c }: { c: Climb }) {
  const count = chapterCues(c, useContext(VideoCruxes)).length
  return count ? <small className="crux-hint">{cruxCount(count)}</small> : null
}

export function CruxTimeline({ seconds, cruxes }: { seconds: number; cruxes: Crux[] }) {
  if (!cruxes.length) return null
  return (
    <div className="crux-timeline" aria-hidden="true">
      0:00
      <div>
        {cruxes.map(({ id, start, end }) => (
          <span
            key={id}
            style={{ left: (start / seconds) * 100 + '%', width: ((end - start) / seconds) * 100 + '%' }}
          />
        ))}
      </div>
      {time(seconds)}
    </div>
  )
}

export function TimedCue({
  c,
  cue,
  keyboard,
  waiting,
  save,
  cancel,
}: {
  c: Climb
  cue: RefObject<HTMLInputElement | null>
  keyboard: boolean
  waiting: boolean
  save: (move: Range) => void
  cancel: () => void
}) {
  const form = useRef<HTMLFormElement>(null)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const move = timedRange(start, end, c.seconds)
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'nearest' })
  }, [waiting])
  return (
    <form
      className="crux crux-editor"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault()
        if (move && !waiting) save(move)
      }}
    >
      <input
        ref={cue}
        autoFocus={keyboard}
        aria-label="Crux cue"
        placeholder="Add a cue"
        maxLength={cueLimit}
      />
      {waiting ? (
        <p role="status">Getting video time…</p>
      ) : (
        <>
          <div className="crux-times">
            <label>
              Start
              <input
                placeholder={time(c.start)}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              End
              <input
                placeholder={time(c.seconds)}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <p>Enter m:ss or seconds, up to {time(c.seconds)}. Half seconds are OK.</p>
          {start && end && !move && <p role="status">Use a start before the end, within the video.</p>}
          <div className="crux-tools">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button disabled={!move}>Save cue</button>
          </div>
        </>
      )}
    </form>
  )
}

export type AngleAction = (item: Crux) => ReactNode
export type CueTools = Pick<CruxProps, 'writeCrux'> & {
  angle: AngleAction
  star: (item: Crux) => void
  play?: (item: Crux) => void
  editing: string
  edit: (id: string) => void
}

export function CruxList({
  c,
  cruxes,
  writeCrux,
  watch,
  star,
  angle,
  play,
  editing,
  keyboard,
  edit,
  active,
}: CueTools & {
  cruxes: Crux[]
  c: Climb
  watch: (climb: Climb) => void
  keyboard: boolean
  active?: string
}) {
  const pencil = useRef<HTMLButtonElement>(null)
  const chapters = chaptersOf(c)
  return [...cruxes]
    .sort((a, b) => a.start - b.start)
    .map((item) => {
      const { id, start, cue } = item
      const here = overlaps(c, item)
      const owner = here
        ? undefined
        : (chapters.find((other) => other.timed && overlaps(other, item)) ??
          climbs.find((other) => other.videoId === c.videoId && overlaps(other, item)))
      const open = editing === id
      return (
        <div className="crux" key={id}>
          <div className="crux-chip">
            {owner ? (
              <button onClick={() => watch(owner)}>
                <span>
                  <b>{owner.name}</b>
                  {time(start)}
                  {cue.trim() && ' · ' + cue}
                </span>
                <ChevronRight size={17} />
              </button>
            ) : (
              <button
                disabled={!play}
                onClick={() => play?.(item)}
                aria-pressed={active === id}
                title={'Replay ' + interval(item) + ' at half speed'}
              >
                <Play size={14} fill="currentColor" />
                <span>
                  {!here && <b>Outside the listed climbs</b>}
                  {time(start)}
                  {cue.trim() && ' · ' + cue}
                </span>
              </button>
            )}
            {here && (
              <button
                aria-label={'Star crux at ' + time(start) + ' for next attempt'}
                title="Star for next attempt"
                onClick={() => star(item)}
              >
                <Star size={17} />
              </button>
            )}
            <button
              ref={open ? pencil : undefined}
              aria-expanded={open}
              aria-label={'Edit crux at ' + time(start) + (owner ? ' for ' + owner.name : '')}
              onClick={() => edit(open ? '' : id)}
            >
              <Pencil size={15} />
            </button>
          </div>
          {here && angle(item)}
          {open && (
            <Editor
              {...{ item, c, keyboard }}
              change={writeCrux}
              close={() => {
                pencil.current?.focus()
                edit('')
              }}
            />
          )}
        </div>
      )
    })
}

export function Editor({
  keyboard,
  item,
  c,
  change,
  close,
}: {
  keyboard: boolean
  item: Crux
  c: Climb
  change: CruxProps['writeCrux']
  close: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState('')
  const link = pageLink(cruxHash(c.id, item))
  const owner = item.angle && climbs.find((climb) => climb.id === item.angle?.owner)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  async function send() {
    if (!(await share(link, c.name + ' · ' + interval(item)))) prompt('Copy this crux link', link)
    else if (!sharesNatively()) setCopied(link)
  }
  return (
    <div className="crux-editor" ref={ref}>
      <input
        autoFocus={keyboard}
        aria-label="Crux cue"
        placeholder="Add a cue"
        maxLength={cueLimit}
        value={item.cue}
        onChange={(e) => change({ ...item, cue: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            // Focus returns to a button. Don't let this same Enter activate it.
            e.preventDefault()
            close()
          }
        }}
      />
      {(['start', 'end'] as const).map((edge) => {
        function step(by: number) {
          const next = nudge(item, edge, by, c.seconds)
          const Icon = by < 0 ? Minus : Plus
          return (
            <button
              aria-label={edge + ' ' + (by < 0 ? 'earlier' : 'later') + ' by 0.5 seconds'}
              disabled={next[edge] === item[edge] || (owner && !overlaps(owner, next))}
              onClick={() => change({ ...item, ...next })}
            >
              <Icon size={16} />
            </button>
          )
        }
        return (
          <div key={edge} className="crux-step">
            {edge === 'start' ? 'Start' : 'End'}
            {step(-0.5)}
            <output>{time(item[edge])}</output>
            {step(0.5)}
          </div>
        )
      })}
      <div className="crux-tools">
        <button onClick={send} aria-label="Share crux">
          {copied === link ? (
            <Check size={16} />
          ) : sharesNatively() ? (
            <Share2 size={16} />
          ) : (
            <Link2 size={16} />
          )}
          {copied === link ? 'Copied' : sharesNatively() ? 'Share' : 'Copy link'}
        </button>
        <button
          aria-label="Delete crux"
          onClick={() => {
            change(item, true)
            close()
          }}
        >
          <Trash2 size={16} />
        </button>
        <button onClick={close}>Done</button>
      </div>
    </div>
  )
}
