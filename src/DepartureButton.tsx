import { useEffect, useState } from 'react'
import { ChevronRight, ClipboardCheck } from 'lucide-react'
import { channel, type Climb } from './catalog'
import type { Group, CircuitStop } from './session'
import './departureButton.css'

export type Outing = {
  items: Climb[]
  group?: Group
  stops?: CircuitStop[]
  meet?: number
  date?: string
}

const promptKey = 'rockfolio:departure:' + channel.key
let seen: number | undefined
function firstLook(started?: number) {
  if (!started || !navigator.onLine || seen === started) return false
  try {
    return localStorage.getItem(promptKey) !== String(started)
  } catch {
    return true
  }
}

/** Show the count inline once at the start. Only a tap opens the dialog. */
export function DepartureButton({
  started,
  hint,
  ...outing
}: Outing & { started?: number; hint?: string }) {
  const [summary, summarize] = useState('Checking this outing…')
  const [preview, setPreview] = useState(() => firstLook(started))
  const [sheet, setSheet] = useState<{ ui: typeof import('./DepartureDialog'); plan: Outing }>()
  const [failed, fail] = useState(false)
  const [open, show] = useState(false)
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
    if (!preview) return
    seen = started
    try {
      localStorage.setItem(promptKey, String(started))
    } catch {
      /* This tab only. */
    }
    void load()
  }, [preview])
  if (!outing.items.length) return null
  const detail = preview ? summary : hint
  return (
    <>
      <button
        className="departure-button"
        aria-haspopup="dialog"
        onClick={() => {
          if (!sheet) void load()
          show(true)
        }}
      >
        <ClipboardCheck size={18} />
        <span>
          {failed ? 'Retry departure check' : 'Before you leave'}
          {detail && <small>{detail}</small>}
        </span>
        <ChevronRight size={16} />
      </button>
      {sheet && (
        <sheet.ui.Departure
          {...sheet.plan}
          open={open}
          summarize={summarize}
          close={() => {
            show(false)
            setPreview(false)
            setSheet(undefined)
          }}
        />
      )}
    </>
  )
}
