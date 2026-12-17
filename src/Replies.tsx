import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Reply as ReplyIcon, Share2, X } from 'lucide-react'
import { channel, climbs, ratingName, type Climb } from './catalog'
import { scales } from './circuit'
import { type Marks } from './marks'
import { decodeReply, encodeReply, overlap, type Choice, type Reply } from './replies'
import { sessionClimbs } from './session'
import { climbLink, pageLink, share, sharesNatively } from './share'
import { fold, gradeLabel, writeView, type Band, type View } from './view'
import './replies.css'

const grades = scales(climbs)
const bandText = (band: Band) => [...new Set(band)].join('–')
const label = (c: Climb) =>
  [c.name, c.grade, c.gradeFrom && 'from ' + c.gradeFrom].filter(Boolean).join(' · ')

export function useReplies(columns: Choice[], plan: View, raw?: string) {
  // Each link contains one pick. Combine independently opened links only on this device.
  const key =
    'rockfolio:' +
    channel.handle +
    ':replies:' +
    writeView({ ...plan, shortlist: plan.shortlist?.slice().sort() }, '')
  const [stored, setStored] = useState<string[]>([])
  const incoming = raw && decodeReply(raw, columns, grades)
  const latest = incoming && encodeReply(incoming)
  useEffect(() => {
    function read() {
      try {
        const data = JSON.parse(localStorage.getItem(key) ?? '[]')
        return Array.isArray(data) ? data.filter((v) => typeof v === 'string') : []
      } catch {
        return []
      }
    }
    function refresh(event: StorageEvent) {
      if (event.key === key || event.key === null) setStored(read())
    }
    const values = read()
    if (latest) {
      const next = [...new Set([latest, ...values])].slice(0, 12)
      setStored(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* This tab still shows the reply. */
      }
    } else setStored(values)
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [key, latest])
  const replies = stored.flatMap((value) => decodeReply(value, columns, grades) ?? [])
  return { replies, invalid: !!raw && !incoming }
}

export function Picks({ replies, marks }: { replies: Reply[]; marks: Marks }) {
  return (
    <div className="partner-picks">
      {replies.map((reply, i) => {
        const { shared, warmups } = overlap(reply, climbs, marks)
        return (
          <div key={i}>
            <strong>
              <ReplyIcon size={16} />
              {reply.name || 'Partner'} picked {reply.area}
              {reply.band && ' · ' + bandText(reply.band)}
            </strong>
            {reply.problems.map((c) => (
              <a key={c.id} href={climbLink(c)} target="_blank" rel="noreferrer">
                {label(c)}
                {shared.includes(c) && <b>Both want this</b>}
              </a>
            ))}
            {!!reply.problems.length && !shared.length && <small>No matches in your to-dos</small>}
            {reply.band && (
              <small>
                Warm-ups ·{' '}
                {warmups.length
                  ? warmups.map((c) => (
                      <a key={c.id} href={climbLink(c)} target="_blank" rel="noreferrer">
                        {label(c)}
                      </a>
                    ))
                  : 'No other climbs in this band'}
              </small>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function ReplyForm({
  columns,
  plan,
  close,
}: {
  columns: Choice[]
  plan: View
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [area, pick] = useState(columns[0].area)
  const [name, rename] = useState('')
  const [problems, choose] = useState<Climb[]>([])
  const [band, setBand] = useState<Band | null>(null)
  const [copied, setCopied] = useState('')
  const items = sessionClimbs(columns.find((c) => c.area === area)!.items)
  const scale = grades.find((g) => g.includes(band?.[0] ?? ''))
  const reply = encodeReply({ area, name, problems, band })
  const query = fold(writeView({ ...plan, reply }, ''))
  const url = pageLink(query.replace('?', '&'))
  const filters = [plan.grade, plan.q, plan.type, plan.rating !== -1 && ratingName(plan.rating)].filter(
    Boolean,
  )
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  async function send() {
    if (!(await share(url, 'My weekend pick on Rockfolio'))) prompt('Copy this link', url)
    else if (!sharesNatively()) setCopied(url)
  }
  return (
    <dialog
      className="reply-form"
      ref={dialog}
      aria-labelledby="reply-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="reply-heading">
        <h2 id="reply-title">Reply with my pick</h2>
        <button onClick={close} aria-label="Close reply">
          <X size={21} />
        </button>
      </div>
      <div className="reply-areas">
        {columns.map((c) => {
          const photo = c.items[0] ?? climbs.find((p) => p.area === c.area)!
          return (
            <button
              key={c.area}
              aria-pressed={area === c.area}
              onClick={() => {
                if (area !== c.area) {
                  pick(c.area)
                  choose([])
                }
              }}
            >
              <img src={photo.small} alt="" style={{ objectPosition: photo.crop }} />
              {area === c.area && <Check size={20} />}
              {c.area}
            </button>
          )
        })}
      </div>
      <h3>
        Climbs to try <span>Choose up to two</span>
      </h3>
      <div className="reply-items">
        {!items.length && <p>No climbs match these filters.</p>}
        {items.map((c) => (
          <label key={c.id}>
            <input
              type="checkbox"
              checked={problems.includes(c)}
              disabled={problems.length === 2 && !problems.includes(c)}
              onChange={(e) =>
                choose(e.target.checked ? [...problems, c] : problems.filter((p) => p !== c))
              }
            />
            <img src={c.small} alt="" loading="lazy" style={{ objectPosition: c.crop }} />
            <span>
              {c.name}
              {c.gradeFrom && <small>Grade from {c.gradeFrom}</small>}
            </span>
            {c.grade && <b>{c.grade}</b>}
          </label>
        ))}
      </div>
      <div className="reply-fields">
        <label>
          Name <small>(optional)</small>
          <input maxLength={32} value={name} onChange={(e) => rename(e.target.value)} />
        </label>
        <div>
          Grade band <small>(optional)</small>
          <div>
            <select
              aria-label="Lowest grade"
              value={band?.[0] ?? ''}
              onChange={(e) => setBand(e.target.value ? [e.target.value, e.target.value] : null)}
            >
              <option value="">None</option>
              {grades.flat().map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>{' '}
            –{' '}
            <select
              aria-label="Highest grade"
              disabled={!band}
              value={band?.[1] ?? ''}
              onChange={(e) => setBand([band![0], e.target.value])}
            >
              {scale?.slice(scale.indexOf(band![0])).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <section aria-label="Reply preview">
        <h3>In your link</h3>
        <p>
          {[name.trim(), area, band && bandText(band), ...problems.map((c) => c.name)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <small>
          {[
            channel.handle,
            plan.shortlist!.join(', '),
            ...filters.map((f) => gradeLabel(String(f))),
          ].join(' · ')}
        </small>
        <small>Notes, saves, sends and other replies stay private.</small>
      </section>
      <button className="reply-send" onClick={send}>
        {copied === url ? (
          <>
            <Check size={17} />
            Link copied
          </>
        ) : (
          <>
            <Share2 size={17} />
            {sharesNatively() ? 'Share reply' : 'Copy reply link'}
          </>
        )}
      </button>
    </dialog>
  )
}
