import { useEffect, useState } from 'react'
import { ChevronRight, ClipboardCheck } from 'lucide-react'
import type { Climb } from './catalog'
import { TripBadge } from './Offline'
import type { Group, CircuitStop } from './session'
import type { QuickPlan } from './sessionWindow'
import './departureButton.css'

export type Outing = {
  items: Climb[]
  entire?: Climb[]
  group?: Group
  stops?: CircuitStop[]
  meet?: number
  date?: string
  quick?: QuickPlan
}

export function DepartureButton({
  preview,
  live,
  ...outing
}: Outing & { preview?: boolean; live?: boolean }) {
  const [sheet, setSheet] = useState<{ ui: typeof import('./DepartureDialog'); plan: Outing }>()
  const [failed, fail] = useState(false)
  async function load() {
    try {
      const ui = await import('./DepartureDialog')
      setSheet({ ui, plan: outing })
      fail(false)
    } catch {
      fail(true)
    }
  }
  useEffect(() => {
    if (preview) void load()
  }, [preview])
  if (!outing.items.length) return null
  return (
    <>
      <button className="departure-button" aria-haspopup="dialog" onClick={load}>
        <ClipboardCheck size={18} />
        <span>
          {failed ? 'Retry departure check' : live ? 'Trip checks' : 'Before you leave'}
          <small>
            <TripBadge key={sheet ? 'open' : 'closed'} items={outing.items} compact={live} />
          </small>
        </span>
        <ChevronRight size={16} />
      </button>
      {sheet && <sheet.ui.Departure {...sheet.plan} close={() => setSheet(undefined)} />}
    </>
  )
}
