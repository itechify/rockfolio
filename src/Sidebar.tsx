import { lazy, Suspense, type ReactNode, type ComponentProps } from 'react'
import { Map as MapIcon } from 'lucide-react'

const Circuit = lazy(() =>
  import('./CircuitPanel').catch(() => ({
    default: () => (
      <>
        <h1 className="sr">Group circuit</h1>
        <button className="primary session-pill" onClick={() => location.reload()}>
          Group circuit unavailable · Reload
        </button>
      </>
    ),
  })),
)

export function Sidebar({
  fullList,
  listOnly,
  reveal,
  planner,
  resume,
  shortlist,
  children,
}: {
  fullList: boolean
  listOnly: (value: boolean) => void
  reveal: () => void
  planner?: ComponentProps<typeof Circuit>
  resume: ReactNode
  shortlist: ReactNode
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
        <Suspense
          fallback={
            <h1 style={{ font: 'inherit' }} aria-live="polite">
              Opening group circuit…
            </h1>
          }
        >
          <Circuit key={planner.items[0].area + planner.type} {...planner} />
        </Suspense>
      ) : (
        children
      )}
      <div className="dock">
        {resume}
        {!planner && shortlist}
        {fullList && (
          <button className="secondary show-map" onClick={reveal}>
            <MapIcon size={18} />
            Show map
          </button>
        )}
      </div>
    </aside>
  )
}
