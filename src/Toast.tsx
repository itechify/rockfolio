import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

export type Message = {
  text: string
  undo?: () => void
  /** The row that had focus is gone, so move focus to Undo. */
  keyboard?: boolean
}
/** A short message along the bottom, with a way back where there is one. */
export function Toast({
  toast,
  setToast,
  toResults,
}: {
  toast: Message | null
  setToast: (toast: Message | null) => void
  toResults: () => void
}) {
  // Undo stays for as long as the keyboard or the mouse is on it.
  const [held, hold] = useState(false)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), held ? 2 ** 31 - 1 : toast.undo ? 20000 : 3500)
    return () => clearTimeout(timer)
  }, [toast, held])
  function dismiss() {
    hold(false)
    setToast(null)
    toResults()
  }
  return (
    <div role="status">
      {toast && (
        <div
          key={toast.text}
          className="toast"
          onFocus={(e) => hold(e.target.matches(':focus-visible'))}
          onBlur={() => hold(false)}
          onPointerEnter={(e) => hold(e.pointerType === 'mouse')}
          onPointerLeave={() => hold(false)}
        >
          <span>{toast.text}</span>
          {toast.undo && (
            <>
              <button
                autoFocus={toast.keyboard}
                onClick={() => {
                  toast.undo!()
                  dismiss()
                }}
              >
                Undo
              </button>
              <button aria-label="Dismiss notification" onClick={dismiss}>
                <X size={18} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
