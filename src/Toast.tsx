import { useEffect, useState } from 'react'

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
  return (
    <div role="status">
      {toast && (
        <div
          key={toast.text}
          className="toast"
          onPointerEnter={(e) => hold(e.pointerType === 'mouse')}
          onPointerLeave={() => hold(false)}
        >
          {toast.text}
          {toast.undo && (
            <button
              autoFocus={toast.keyboard}
              onFocus={(e) => hold(e.currentTarget.matches(':focus-visible'))}
              onBlur={() => hold(false)}
              onClick={() => {
                toast.undo!()
                hold(false)
                setToast(null)
                toResults()
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
