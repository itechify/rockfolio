import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { __iconData as ListCheck } from 'lucide-react/icons/list-check'
import { __iconData as ListPlus } from 'lucide-react/icons/list-plus'
import { channel, climbs, type Climb } from './catalog'
import type { useForecast } from './forecast'
import type { Marks } from './marks'
import { sameAreas, selectArea } from './areaSelection'
import { alternatives } from './alternatives'
import { blank, comparisonFilters, type View } from './view'
import { icon } from './icons'
import type { Message } from './Toast'
import './shortlistTray.css'

const Comparison = lazy(() =>
  import('./WeekendShortlist').catch(() => ({
    default: ({ close }: { close: () => void }) => (
      <button onClick={close}>Comparison unavailable · Close</button>
    ),
  })),
)

export function useLocalAreas(kind: string) {
  const key = 'rockfolio:' + channel.handle + ':' + kind
  const memory = useRef<string[] | null>(null)
  const known = useMemo(() => new Set(climbs.map((c) => c.area)), [])
  function read(): string[] {
    if (memory.current) return memory.current
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (Array.isArray(stored)) return [...new Set(stored.filter((a) => known.has(a)))]
    } catch {
      /* Private browsing can disable storage. */
    }
    return []
  }
  const [areas, setAreas] = useState(read)
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === key || event.key === null) setAreas(read())
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [key])
  function keep(change: (current: string[]) => string[]) {
    const current = read()
    const next = change(current)
    setAreas(next)
    if (next !== current) {
      try {
        localStorage.setItem(key, JSON.stringify(next))
        memory.current = null
      } catch {
        memory.current = next
      }
    }
    return next
  }
  return [areas, keep] as const
}

export function useShortlist(
  view: View,
  show: (v: View, mode?: 'push' | 'replace') => void,
  setToast: Dispatch<SetStateAction<Message | null>>,
  weather: ReturnType<typeof useForecast>,
) {
  const [local, keep] = useLocalAreas('shortlist')
  const saved = useRef<{ message: Message; areas: string[] } | null>(null)
  useEffect(() => {
    const last = saved.current
    if (last && !sameAreas(last.areas, local)) {
      setToast((current) => (current === last.message ? null : current))
      saved.current = null
    }
  }, [local])
  // Only the comparison opened by our tray edits the local selection directly.
  const incoming = !!view.shortlist && !history.state?.fromTray
  const areas = useMemo(
    () => (incoming ? view.shortlist! : local.slice(0, 4)),
    [incoming, view.shortlist, local],
  )
  const planning = view.page === 'Areas' || view.scope?.kind === 'area' || !!view.shortlist
  const picks = useMemo(
    () => (planning ? alternatives(climbs, view, areas, weather) : new Map<string, never>()),
    [planning, view.grade, view.q, view.type, view.rating, areas, weather.forecasts, weather.fell],
  )
  function close() {
    if (history.state?.fromTray) history.back()
    else show({ ...view, shortlist: undefined, reply: undefined })
  }
  useEffect(() => {
    if (!incoming && view.shortlist && !sameAreas(areas, view.shortlist)) {
      if (areas.length < 2) close()
      else show({ ...view, shortlist: areas, reply: undefined })
    }
  }, [local, view.shortlist])
  function toggle(area: string) {
    function edit(current: string[]) {
      const next = selectArea(current, area, !areas.includes(area))
      return next.length > 4 ? current : next
    }
    const next = incoming ? edit(areas) : keep(edit)
    if (incoming) {
      if (next.length < 2) close()
      else show({ ...view, shortlist: next, reply: undefined })
    }
  }
  function save(next: string[]) {
    if (!next.length || next.length > 4) return
    // If another tab beat the storage event, show the updated preview first.
    const result = keep((current) => (sameAreas(current, local) ? next : current))
    if (result !== next) return
    close()
    const message = {
      text: 'Saved to my shortlist',
      undo: () => keep((current) => (sameAreas(current, next) ? local : current)),
    }
    saved.current = { message, areas: next }
    setToast(message)
  }
  return {
    areas,
    picks,
    filters: comparisonFilters(view).filters,
    clearReply: () => show({ ...view, reply: undefined }),
    visit: (next: View) => show(next, 'push'),
    local,
    incoming,
    save,
    toggle,
    close,
    guideAreas: () =>
      show({ ...blank, page: 'Areas', grade: view.grade, rating: view.rating, type: view.type }, 'push'),
    open: () => show({ ...view, shortlist: areas }, 'push'),
  }
}

export const Shortlist = createContext<ReturnType<typeof useShortlist>>(null!)

// Every area card has a toggle.
const listed = icon(ListCheck, 20)
const unlisted = icon(ListPlus, 20)
const trayIcon = icon(ListPlus, 17)
export function ShortlistToggle({ area }: { area: string }) {
  const { areas, toggle } = useContext(Shortlist)
  const chosen = areas.includes(area)
  const full = areas.length === 4 && !chosen
  const title = full
    ? 'Remove an area to shortlist another'
    : (chosen ? 'Remove from shortlist' : 'Shortlist') + ' · ' + area
  return (
    <button
      className="tertiary shortlist-toggle"
      aria-label={'Shortlist ' + area}
      title={title}
      disabled={full}
      aria-pressed={chosen}
      onClick={() => toggle(area)}
    >
      {chosen ? listed : unlisted}
      <span>Shortlist</span>
    </button>
  )
}

export function ShortlistTray({
  view,
  weather,
  byArea,
  marks,
  month,
  guide,
}: {
  view: View
  weather: ReturnType<typeof useForecast>
  byArea: [string, Climb[]][]
  marks: Marks
  month: number
  guide: (next: View) => void
}) {
  const { areas, toggle, open, close, guideAreas } = useContext(Shortlist)
  const back = view.scope?.kind === 'area' && history.state?.fromComparison
  if (!areas.length && !back) return null
  const compact = view.page === 'Explore' && view.scope?.kind === 'area'
  return (
    <>
      <section className="shortlist-tray" aria-label="Weekend shortlist">
        {compact ? (
          back ? (
            <button
              className="secondary shortlist-count"
              aria-label="Back to comparison"
              onClick={() => history.back()}
            >
              <ArrowLeft size={16} />{' '}
              <span>
                Back<span className="comparison-label"> to comparison</span>
              </span>
            </button>
          ) : (
            <button
              className="secondary shortlist-count"
              aria-label={
                (areas.length === 1 ? 'Open shortlist' : 'Compare areas') +
                ' · ' +
                areas.length +
                (areas.length === 1 ? ' area' : ' areas')
              }
              onClick={areas.length === 1 ? guideAreas : open}
            >
              {trayIcon} {areas.length} {areas.length === 1 ? 'area' : 'areas'}
            </button>
          )
        ) : (
          <>
            {areas.map((area) => {
              const c =
                byArea.find(([name]) => name === area)?.[1][0] ?? climbs.find((c) => c.area === area)!
              return (
                <button
                  className="shortlist-remove"
                  key={area}
                  onClick={() => toggle(area)}
                  title={'Remove ' + area + ' from shortlist'}
                >
                  <img src={c.small} style={{ objectPosition: c.crop }} alt="" />
                  <X size={15} />
                </button>
              )
            })}
            {areas.length === 1 ? (
              <span>Add another area</span>
            ) : (
              <button className="primary shortlist-open" onClick={open}>
                Compare areas
              </button>
            )}
          </>
        )}
      </section>
      {view.shortlist && areas.length >= 2 && (
        <Suspense fallback={null}>
          <Comparison {...{ view, weather, marks, month, close, guide }} names={areas} remove={toggle} />
        </Suspense>
      )}
    </>
  )
}
