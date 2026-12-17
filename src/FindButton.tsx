import { useState } from 'react'
import { Scan } from 'lucide-react'
import type { Climb } from './catalog'

export function FindButton({ c, from }: { c: Climb; from: 'session' | 'climb' }) {
  const [sheet, setSheet] = useState<typeof import('./FindIt')>()
  const [failed, setFailed] = useState(false)
  async function open() {
    try {
      setSheet(await import('./FindIt'))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  return (
    <>
      <button className="secondary find-button" aria-haspopup="dialog" onClick={open}>
        <Scan size={18} />
        {failed ? 'Retry Find it' : 'Find it'}
      </button>
      {sheet && <sheet.FindIt c={c} from={from} close={() => setSheet(undefined)} />}
    </>
  )
}
