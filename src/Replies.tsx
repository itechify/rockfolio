import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Share2, X } from 'lucide-react'
import { channel, climbs, oneVideoEach, ratingName, type Climb } from './catalog'
import { scales } from './circuit'
import {
  decodeReply,
  editBand,
  encodeReply,
  receiveReply,
  weekendLabel,
  type Choice,
  type Draft,
  restoreDraft,
  type Reply,
} from './replies'
import { pageLink, share, sharesNatively } from './share'
import { useBack } from './useBack'
import { fold, gradeLabel, writeView, type Band, type View } from './view'
import './replies.css'

const grades = scales(climbs)
const bandText = (band: Band) => [...new Set(band)].join('–')
const prefix = 'rockfolio:' + channel.handle
const draftPrefix = prefix + ':day-plan:'
function comparisonKey(plan: View, weekend: string) {
  return weekend + ':' + writeView({ ...plan, shortlist: plan.shortlist?.slice().sort() }, '')
}
export function useReplies(columns: Choice[], plan: View, weekend: string, raw?: string) {
  // Other weekends stay archived in their own keys. An old link still shows its dated pick.
  const scope = comparisonKey(plan, weekend)
  const key = prefix + ':replies:' + scope
  const draftKey = draftPrefix + scope
  const [draft, setDraft] = useState<Draft>({ included: [], area: '' })
  function editDraft(next: Draft) {
    setDraft(next)
    try {
      if (next.included.length || next.area) localStorage.setItem(draftKey, JSON.stringify(next))
      else localStorage.removeItem(draftKey)
    } catch {
      /* This tab still holds the draft. */
    }
  }
  function show(values: Reply[]) {
    setStored(values)
    try {
      const raw = localStorage.getItem(draftKey)
      const next = restoreDraft(raw, values)
      if (raw && raw !== JSON.stringify(next)) editDraft(next)
      else setDraft(next)
    } catch {
      /* Keep in-memory edits when storage is disabled. */
    }
  }
  const [stored, setStored] = useState<Reply[]>([])
  const incoming = raw ? decodeReply(raw, columns, grades) : undefined
  const archived = incoming && incoming.stamp?.weekend !== weekend ? incoming : undefined
  function read(): Reply[] {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(data))
        return data
          .flatMap((v) => (typeof v === 'string' ? (decodeReply(v, columns, grades) ?? []) : []))
          .filter((r) => r.stamp?.weekend === weekend)
    } catch {
      return stored
    }
    return []
  }
  function save(next: Reply[]) {
    show(next)
    try {
      localStorage.setItem(key, JSON.stringify(next.map(encodeReply)))
    } catch {
      /* This tab still shows the reply. */
    }
  }
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key !== key && event.key !== draftKey && event.key !== null) return
      show(read())
    }
    try {
      for (const name of Object.keys(localStorage)) {
        if (name.startsWith(draftPrefix) && name < draftPrefix + weekend) localStorage.removeItem(name)
      }
    } catch {
      /* Storage is optional. */
    }
    const values = read()
    if (incoming && !archived) save(receiveReply(values, incoming))
    else show(values)
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [key, raw])
  function dismiss(reply: Reply) {
    if (reply !== archived) save(read().filter((r) => encodeReply(r) !== encodeReply(reply)))
  }
  const replies = archived ? [archived, ...stored] : stored
  return { replies, invalid: !!raw && !incoming, dismiss, draft, editDraft }
}

export function ReplyForm({
  columns,
  plan,
  weekend,
  close,
  onCopy,
}: {
  columns: Choice[]
  plan: View
  weekend: string
  close: () => void
  onCopy: (url: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [area, pick] = useState(columns[0].area)
  const [name, rename] = useState('')
  const [picks, setPicks] = useState<Record<string, Climb[]>>({})
  const problems = picks[area] ?? []
  const [band, setBand] = useState<Band | null>(null)
  const [copied, setCopied] = useState('')
  const sent = useRef(new Map<string, { id: string; revision: number }>())
  const items = oneVideoEach(columns.find((c) => c.area === area)!.items)
  const draft = encodeReply({ area, name, problems, band })
  const filters = [plan.grade, plan.q, plan.type, plan.rating !== -1 && ratingName(plan.rating)].filter(
    Boolean,
  )
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useBack(close)
  async function send() {
    // A random ID per sender, plan and weekend lets two devices reply under the same name.
    const key = prefix + ':replies:' + comparisonKey(plan, weekend) + ':sender:' + name.trim()
    let previous = sent.current.get(key)
    try {
      previous ??= JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      /* Revisions still work while this form stays open. */
    }
    const stamp = {
      weekend,
      id: previous?.id ?? crypto.randomUUID(),
      revision: (previous?.revision ?? 0) + 1,
    }
    sent.current.set(key, stamp)
    try {
      localStorage.setItem(key, JSON.stringify(stamp))
    } catch {
      /* Storage is optional. */
    }
    const reply = encodeReply({ area, name, problems, band, stamp })
    const url = pageLink(fold(writeView({ ...plan, reply }, '')).replace('?', '&'))
    if (!(await share(url, 'My weekend pick on Rockfolio'))) prompt('Copy this link', url)
    else if (!sharesNatively()) {
      onCopy(url)
      setCopied(draft)
    }
  }
  return (
    <dialog
      className="reply-form"
      ref={dialog}
      aria-labelledby="reply-title"
      onCancel={(e) => {
        e.stopPropagation()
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
            <button key={c.area} aria-pressed={area === c.area} onClick={() => pick(c.area)}>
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
                setPicks({
                  ...picks,
                  [area]: e.target.checked ? [...problems, c] : problems.filter((p) => p !== c),
                })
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
              onChange={(e) => setBand(editBand(band, 0, e.target.value, grades))}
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
              onChange={(e) => setBand(editBand(band, 1, e.target.value, grades))}
            >
              {!band && <option value="">None</option>}
              {grades.flat().map((g) => (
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
            weekendLabel(weekend),
            channel.handle,
            plan.shortlist!.join(', '),
            ...filters.map((f) => gradeLabel(String(f))),
          ].join(' · ')}
        </small>
        <small>Notes, saves and other replies stay private.</small>
      </section>
      <button className="reply-send" onClick={send}>
        {copied === draft ? (
          <>
            <Check size={17} />
            Reply link copied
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
