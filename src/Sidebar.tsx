import { lazy, Suspense, type ReactNode, type ComponentProps } from 'react'
import { Map as MapIcon } from 'lucide-react'

const Circuit = lazy(() =>
  import('./CircuitPanel').catch(() => ({
    default: () => (
      <button className="session-pill" onClick={() => location.reload()}>
        Group circuit unavailable · Reload
      </button>
    ),
  })),
)

export function Sidebar({
  fullList,
  listOnly,
  reveal,
  planner,
  children,
}: {
  fullList: boolean
  listOnly: (value: boolean) => void
  reveal: () => void
  planner?: ComponentProps<typeof Circuit>
  children: ReactNode
}) {
  return (
    <aside>
      <button
        className="grip"
        aria-label="Toggle climb list"
        aria-expanded={fullList}
        onTouchStart={(e) => {
          e.currentTarget.dataset.start = String(e.touches[0].clientY)
        }}
        onTouchEnd={(e) => {
          const move = e.changedTouches[0].clientY - Number(e.currentTarget.dataset.start)
          if (Math.abs(move) > 25) listOnly(move < 0)
        }}
        onClick={() => listOnly(!fullList)}
      >
        <span />
      </button>
      {planner ? (
        <Suspense fallback={<p>Opening group circuit…</p>}>
          <Circuit key={planner.items[0].area} {...planner} />
        </Suspense>
      ) : (
        children
      )}
      {fullList && (
        <button className="show-map" onClick={reveal}>
          <MapIcon size={16} />
          Show map
        </button>
      )}
    </aside>
  )
}
