import { useRef, useState } from 'react'
import { CirclePlay, EyeOff } from 'lucide-react'
import type { Climb } from './catalog'
import { FindButton } from './FindButton'
import { revealScope, scoutClimb } from './scout'
import './scout.css'

export function ScoutTools({ c, hidden, solo }: { c: Climb; hidden: boolean; solo: () => void }) {
  const [sheet, show] = useState<typeof import('./Reveal')>()
  const button = useRef<HTMLButtonElement>(null)
  function reveal() {
    show(undefined)
    // Even a shared crux or comparison should open just this climb from its start.
    solo()
    scoutClimb(c, false)
  }
  async function choose() {
    if (!hidden) return scoutClimb(c, true)
    try {
      show(await import('./Reveal'))
    } catch {
      // The confirmation chunk may not have reached the offline cache yet.
      if (
        button.current &&
        window.confirm('Reveal beta for ' + revealScope(c) + '? This turns off Scout only.')
      )
        reveal()
    }
  }
  return (
    <>
      <div className="scout-tools">
        <FindButton c={c} from="climb" />
        <button
          ref={button}
          className="secondary"
          aria-haspopup={hidden ? 'dialog' : undefined}
          title={hidden ? 'Reveal beta' : 'Hide video, previews and move cues for ' + revealScope(c)}
          onClick={choose}
        >
          {hidden ? (
            <>
              <CirclePlay size={18} /> Reveal beta
            </>
          ) : (
            <>
              <EyeOff size={18} /> Scout only
            </>
          )}
        </button>
      </div>
      {hidden && (
        <div className="scout-status" role="status">
          <strong>
            <EyeOff size={17} /> Scout only
          </strong>
          <p>Video and move cues are hidden.</p>
          {c.chapter && <p>This cover may show another climb.</p>}
        </div>
      )}
      {hidden && sheet && <sheet.Reveal c={c} reveal={reveal} close={() => show(undefined)} />}
    </>
  )
}
