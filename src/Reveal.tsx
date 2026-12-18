import { useLayoutEffect, useRef } from 'react'
import { EyeOff } from 'lucide-react'
import type { Climb } from './catalog'
import { revealScope } from './scout'
import { useBack } from './useBack'
import './reveal.css'

export function Reveal({ c, reveal, close }: { c: Climb; reveal: () => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useBack(close)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="reveal"
      aria-labelledby="reveal-title"
      aria-describedby="reveal-warning"
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close()
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div>
        <strong>
          <EyeOff size={17} /> Scout only
        </strong>
        <h2 id="reveal-title">Reveal beta for {revealScope(c)}?</h2>
        <p id="reveal-warning">This shows the moves and turns off Scout only.</p>
        <footer>
          <button className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary" onClick={reveal}>
            Show beta
          </button>
        </footer>
      </div>
    </dialog>
  )
}
