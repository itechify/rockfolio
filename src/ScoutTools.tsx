import { useRef, useState, type ReactNode } from 'react'
import { CirclePlay, EyeOff } from 'lucide-react'
import type { Climb } from './catalog'
import { revealScope, scoutClimb } from './scout'
import { closeThen } from './useBack'
import './scout.css'

/** Sits with sharing below the study tools, so that it never outranks the beta itself. While the
 * beta is hidden, nothing comes between the climb and Reveal beta, which then stands out. */
export function ScoutTools({
  c,
  hidden,
  solo,
  children,
}: {
  c: Climb
  hidden: boolean
  solo: () => void
  /** Actions that share its row. */
  children: ReactNode
}) {
  const [sheet, show] = useState<typeof import('./Reveal')>()
  const button = useRef<HTMLButtonElement>(null)
  function reveal() {
    // Even a shared crux or comparison should open just this climb from its start. The question has an
    // entry in the history, which would bring that address back.
    closeThen(
      () => show(undefined),
      () => {
        solo()
        scoutClimb(c, false)
      },
    )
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
      {hidden && (
        <div className="scout-status" role="status">
          <strong>
            <EyeOff size={17} /> Scout only
          </strong>
          <p>Video and move cues are hidden.</p>
          {c.chapter && <p>This cover may show another climb.</p>}
        </div>
      )}
      <div className="actions">
        {children}
        <button
          ref={button}
          className={'scout-toggle ' + (hidden ? 'secondary' : 'quiet')}
          aria-haspopup={hidden ? 'dialog' : undefined}
          title={hidden ? 'Reveal beta' : 'Hide video, previews and move cues for ' + revealScope(c)}
          onClick={choose}
        >
          {hidden ? (
            <>
              <CirclePlay size={17} /> Reveal beta
            </>
          ) : (
            <>
              <EyeOff size={17} /> Scout only
            </>
          )}
        </button>
      </div>
      {hidden && sheet && <sheet.Reveal c={c} reveal={reveal} close={() => show(undefined)} />}
    </>
  )
}
