import { type ReactNode, useMemo, useState } from 'react'
import { Bookmark, Check, CirclePlay, Plus, Timer } from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import { metric } from './here'
import { type Marks, toggleSaved, type useMarks } from './marks'
import type { Session } from './session'
import { Grade } from './ui'
import { projectWarmup, warmupDistance } from './warmup'
import './warmup.css'

// rockfolio:<handle>:warmups counts direct saves and lists started with a warm-up.
// No climb IDs, history, or network requests.
function accepted() {
  const key = 'rockfolio:' + channel.handle + ':warmups'
  try {
    localStorage.setItem(key, String((Number(localStorage.getItem(key)) || 0) + 1))
  } catch {
    // Suggestions also work with storage disabled.
  }
}

type Suggestion = NonNullable<ReturnType<typeof projectWarmup>>

function Warmup({
  pick,
  project,
  children,
}: {
  pick: Suggestion
  project?: Climb
  children: ReactNode
}) {
  const { climb, reason, meters } = pick
  return (
    <section className="warmup" aria-label="Warm up first">
      <p>{project ? 'Before ' + project.name : 'Warm up first'}</p>
      <div>
        <strong>{climb.name}</strong>
        <span>
          <Grade grade={climb.grade} from={climb.gradeFrom} />
          {climb.gradeFrom && <span aria-hidden="true">Grade from {climb.gradeFrom}</span>}
        </span>
      </div>
      <p>
        {reason && reason + ' · '}
        {meters === undefined ? 'Approximate area' : warmupDistance(meters, metric) + ' straight line'}
      </p>
      <div>{children}</div>
    </section>
  )
}

export function ViewerWarmup({
  c,
  marks,
  keep,
  watch,
}: {
  c: Climb
  marks: Marks
  keep: ReturnType<typeof useMarks>['keep']
  watch: (climb: Climb) => void
}) {
  const pick = useMemo(() => projectWarmup(c, climbs, marks), [c, marks.saved, marks.sent])
  if (!pick) return null
  const { climb } = pick
  const saved = marks.saved.includes(climb.id)
  function add() {
    keep((current) => {
      if (current.saved.includes(climb.id) || current.sent.includes(climb.id)) return current
      accepted()
      return toggleSaved(current, climb.id)
    })
  }
  return (
    <Warmup pick={pick}>
      <button className="secondary" onClick={() => watch(climb)} aria-label={'Play ' + climb.name}>
        <CirclePlay size={17} /> Play
      </button>
      <button className="tertiary" disabled={saved} onClick={add}>
        {saved ? <Check size={17} /> : <Bookmark size={17} />}
        {saved ? 'Warm-up saved' : 'Save warm-up'}
      </button>
    </Warmup>
  )
}

export function PinnedStart({
  ids,
  marks,
  start,
  children,
}: {
  ids: string[]
  marks: Marks
  start: (items: Climb[]) => Session | undefined
  children: ReactNode
}) {
  const [added, setAdded] = useState<Climb>()
  // The surrounding list also re-renders on map hover.
  const { items, pick } = useMemo(() => {
    const items = ids.map((id) => climbs.find((c) => c.id === id)!)
    return { items, pick: items.length ? projectWarmup(items[0], climbs, marks, ids) : undefined }
  }, [ids.join(), marks.saved, marks.sent])
  const first = pick?.climb === added ? added : undefined
  return (
    <>
      <div className="session-start session-pinned">
        {children}
        {items.length > 0 && (
          <button
            onClick={() => {
              const day = start(first ? [first, ...items] : items)
              if (day && first) accepted()
              setAdded(undefined)
            }}
          >
            <Timer size={16} />
            Start list
          </button>
        )}
      </div>
      {pick && (
        <Warmup pick={pick} project={items[0]}>
          <button
            className="secondary"
            aria-pressed={!!first}
            onClick={() => setAdded(first ? undefined : pick.climb)}
          >
            {first ? <Check size={17} /> : <Plus size={17} />}
            {first ? 'Added first' : 'Add warm-up'}
          </button>
        </Warmup>
      )}
    </>
  )
}
