import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useRef,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { ArrowLeft, ListCheck, ListPlus, X } from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import type { useForecast } from './forecast'
import type { Marks } from './marks'
import { alternatives } from './alternatives'
import { blank, comparisonFilters, type View } from './view'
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
  const [areas, setAreas] = useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      const known = new Set(climbs.map((c) => c.area))
      if (Array.isArray(stored)) return [...new Set(stored.filter((a) => known.has(a)))]
    } catch {
      /* Private browsing can disable storage. */
    }
    return []
  })
  function keep(next: string[]) {
    setAreas(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Keep the selection in this tab. */
    }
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
  const saved = useRef<Message | null>(null)
  // Only the comparison opened by our tray edits the local selection directly.
  const incoming = !!view.shortlist && !history.state?.fromTray
  const areas = useMemo(() => view.shortlist ?? local.slice(0, 4), [view.shortlist, local])
  const planning = view.page === 'Areas' || view.scope?.kind === 'area' || !!view.shortlist
  const picks = useMemo(
    () => (planning ? alternatives(climbs, view, areas, weather) : new Map<string, never>()),
    [planning, view.grade, view.q, view.type, view.rating, areas, weather.forecasts, weather.fell],
  )
  function close() {
    if (history.state?.fromTray) history.back()
    else show({ ...view, shortlist: undefined, reply: undefined })
  }
  function toggle(area: string) {
    const next = areas.includes(area) ? areas.filter((a) => a !== area) : [...areas, area]
    if (next.length > 4) return
    if (!incoming) {
      // Once the visitor edits their new list, Undo mustn't wipe out that edit.
      setToast((current) => (current === saved.current ? null : current))
      keep(next)
    }
    if (view.shortlist) {
      if (next.length < 2) close()
      else show({ ...view, shortlist: next, reply: undefined })
    }
  }
  function save(next: string[]) {
    keep(next)
    close()
    saved.current = { text: 'Saved to my shortlist', undo: () => keep(local) }
    setToast(saved.current)
  }
  return {
    areas,
    picks,
    filters: comparisonFilters(view).filters,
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

export function ShortlistToggle({ area }: { area: string }) {
  const { areas, toggle } = useContext(Shortlist)
  const chosen = areas.includes(area)
  const Icon = chosen ? ListCheck : ListPlus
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
      <Icon size={20} />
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
              <ListPlus size={17} /> {areas.length} {areas.length === 1 ? 'area' : 'areas'}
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
      {view.shortlist && (
        <Suspense fallback={null}>
          <Comparison {...{ view, weather, marks, month, close, guide }} names={areas} remove={toggle} />
        </Suspense>
      )}
    </>
  )
}
