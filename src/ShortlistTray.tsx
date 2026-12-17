import { createContext, lazy, Suspense, useContext, useState } from 'react'
import { Check, ListPlus, X } from 'lucide-react'
import { channel, climbs, type Climb } from './catalog'
import type { useForecast } from './forecast'
import type { Marks } from './marks'
import type { View } from './view'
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

export function useShortlist(view: View, show: (v: View, mode?: 'push' | 'replace') => void) {
  const [local, keep] = useLocalAreas('shortlist')
  // Visiting a friend's link leaves an existing shortlist alone until an edit.
  const areas = view.shortlist ?? local.slice(0, 4)
  function close() {
    if (history.state?.fromTray) history.back()
    else show({ ...view, shortlist: undefined })
  }
  function toggle(area: string) {
    const next = areas.includes(area) ? areas.filter((a) => a !== area) : [...areas, area]
    if (next.length > 4) return
    keep(next)
    if (view.shortlist) {
      if (next.length < 2) close()
      else show({ ...view, shortlist: next })
    }
  }
  return { areas, toggle, close, open: () => show({ ...view, shortlist: areas }, 'push') }
}

export const Shortlist = createContext<ReturnType<typeof useShortlist>>(null!)

export function ShortlistToggle({ area }: { area: string }) {
  const { areas, toggle } = useContext(Shortlist)
  const chosen = areas.includes(area)
  const full = areas.length === 4 && !chosen
  const title = full
    ? 'Remove an area to shortlist another'
    : (chosen ? 'Remove from shortlist' : 'Shortlist') + ' · ' + area
  return (
    <button
      className="shortlist-toggle"
      aria-label={'Shortlist ' + area}
      title={title}
      disabled={full}
      aria-pressed={chosen}
      onClick={() => toggle(area)}
    >
      {chosen ? <Check size={19} /> : <ListPlus size={20} />}
      <span>{chosen ? 'Shortlisted' : 'Shortlist'}</span>
    </button>
  )
}

export function ShortlistTray({
  view,
  weather,
  byArea,
  marks,
  month,
}: {
  view: View
  weather: ReturnType<typeof useForecast>
  byArea: [string, Climb[]][]
  marks: Marks
  month: number
}) {
  const { areas, toggle, open, close } = useContext(Shortlist)
  if (!areas.length) return null
  return (
    <>
      <section className="shortlist-tray" aria-label="Weekend shortlist">
        {areas.map((area) => {
          const c =
            byArea.find(([name]) => name === area)?.[1][0] ?? climbs.find((c) => c.area === area)!
          return (
            <button key={area} onClick={() => toggle(area)} title={'Remove ' + area + ' from shortlist'}>
              <img src={c.small} style={{ objectPosition: c.crop }} alt="" />
              <X size={15} />
            </button>
          )
        })}
        {areas.length === 1 ? (
          <span>Add another area</span>
        ) : (
          <button className="shortlist-open" onClick={open}>
            Compare {areas.length} areas
          </button>
        )}
      </section>
      {view.shortlist && (
        <Suspense fallback={null}>
          <Comparison {...{ view, weather, marks, month, close }} names={areas} remove={toggle} />
        </Suspense>
      )}
    </>
  )
}
