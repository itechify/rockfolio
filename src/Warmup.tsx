import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Bookmark, Check, CirclePlay, BookOpen, Plus, Timer } from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import { metric } from './here'
import { type Marks, toggleSaved, type useMarks } from './marks'
import type { Session } from './session'
import { Grade } from './ui'
import { projectWarmup, warmupDistance, withWarmup } from './warmup'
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

// Only a direct warm-up save offers this shortcut. Keep it in this tab, separate from bookmarks.
const pairKey = 'rockfolio:' + channel.handle + ':warmupPair'
export function useWarmupPair(saved: string[]) {
  const [pair, setPair] = useState(() => {
    try {
      const ids = sessionStorage.getItem(pairKey)?.split('.')
      if (ids?.length === 2) return ids
    } catch {
      // The shortcut still works until the page reloads.
    }
  })
  useEffect(() => {
    if (!pair) return
    const kept = pair.every((id) => saved.includes(id))
    if (!kept) setPair(undefined)
    try {
      if (kept) sessionStorage.setItem(pairKey, pair.join('.'))
      else sessionStorage.removeItem(pairKey)
    } catch {
      // Storage may be disabled.
    }
  }, [pair, saved])
  return { pair, pairWith: (first: Climb, project: Climb) => setPair([first.id, project.id]) }
}

export function SavedWarmup({
  pair,
  items,
  start,
}: {
  pair: string[]
  items: Climb[]
  start: (items: Climb[]) => void
}) {
  const [first, project] = pair.map((id) => items.find((c) => c.id === id))
  if (!first || !project || first === project || first.area !== project.area) return null
  return (
    <div className="session-start warmup-start">
      <span>
        {first.name} → {project.name}
      </span>
      <button className="secondary" onClick={() => start(withWarmup(first, [project]))}>
        <Timer size={16} /> Start with warm-up
      </button>
    </div>
  )
}

export function ViewerWarmup({
  c,
  marks,
  keep,
  watch,
  online,
  pairWarmup,
}: {
  online: boolean
  pairWarmup: (first: Climb, project: Climb) => void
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
      if (current.saved.includes(c.id)) pairWarmup(climb, c)
      return toggleSaved(current, climb.id)
    })
  }
  return (
    <Warmup pick={pick}>
      <button
        className="secondary"
        onClick={() => watch(climb)}
        aria-label={(online ? 'Play ' : 'Climb details for ') + climb.name}
      >
        {online ? (
          <>
            <CirclePlay size={17} /> Play
          </>
        ) : (
          <>
            <BookOpen size={17} /> Climb details
          </>
        )}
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
              const day = start(withWarmup(first, items))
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
