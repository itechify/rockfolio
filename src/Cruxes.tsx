import { useContext, useEffect, useRef, useState } from 'react'
import { Check, Link2, Minus, Pencil, Play, Plus, Share2, Trash2 } from 'lucide-react'
import { duration, type Climb } from './catalog'
import { cruxCount, cruxHash, cueLimit, nudge, type Crux, type Range } from './crux'
import { VideoCruxes } from './marks'
import { pageLink, share, sharesNatively } from './share'
import './crux.css'

export type CruxProps = {
  cruxes: Crux[]
  writeCrux: (item: Crux, remove?: boolean) => void
}

export const time = (s: number) => duration(Math.floor(s)) + (s % 1 ? '.5' : '')
export const interval = ({ start, end }: Range) => time(start) + '–' + time(end)

export function CruxHint({ video }: { video: string }) {
  const count = useContext(VideoCruxes)?.[video]?.length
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

export function CruxList({
  c,
  cruxes,
  writeCrux,
  play,
  editing,
  edit,
  active,
}: CruxProps & {
  c: Climb
  play?: (item: Crux) => void
  editing: string
  edit: (id: string) => void
  active?: string
}) {
  return [...cruxes]
    .sort((a, b) => a.start - b.start)
    .map((item) => {
      const { id, start, cue } = item
      const open = editing === id
      return (
        <div className="crux" key={id}>
          <div className="crux-chip">
            <button
              disabled={!play}
              onClick={() => play?.(item)}
              aria-pressed={active === id}
              title={'Replay ' + interval(item) + ' at half speed'}
            >
              <Play size={14} fill="currentColor" />
              <span>
                {time(start)}
                {cue.trim() && ' · ' + cue}
              </span>
            </button>
            <button
              aria-expanded={open}
              aria-label={'Edit crux at ' + time(start)}
              onClick={() => edit(open ? '' : id)}
            >
              <Pencil size={15} />
            </button>
          </div>
          {open && <Editor {...{ item, c }} change={writeCrux} close={() => edit('')} />}
        </div>
      )
    })
}

function Editor({
  item,
  c,
  change,
  close,
}: {
  item: Crux
  c: Climb
  change: CruxProps['writeCrux']
  close: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState('')
  const link = pageLink(cruxHash(c.id, item))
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
        aria-label="Crux cue"
        placeholder="Add a cue"
        maxLength={cueLimit}
        value={item.cue}
        onChange={(e) => change({ ...item, cue: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) close()
        }}
      />
      {(['start', 'end'] as const).map((edge) => {
        function step(by: number) {
          const next = nudge(item, edge, by, c.seconds)
          const Icon = by < 0 ? Minus : Plus
          return (
            <button
              aria-label={edge + ' ' + (by < 0 ? 'earlier' : 'later') + ' by 0.5 seconds'}
              disabled={next[edge] === item[edge]}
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
