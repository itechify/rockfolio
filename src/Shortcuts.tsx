import { useLayoutEffect, useRef } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns2,
  List,
  Map,
  Play,
  Route,
  Search,
  X,
} from 'lucide-react'
import { useBack } from './useBack'
import './shortcuts.css'

const arrows = {
  '↑': [ArrowUp, 'Up'],
  '↓': [ArrowDown, 'Down'],
  '←': [ArrowLeft, 'Left'],
  '→': [ArrowRight, 'Right'],
} as const

function keycap(key: string) {
  if (key === 'or' || key === '+') return key
  if (key in arrows) {
    const [Icon, name] = arrows[key as keyof typeof arrows]
    return (
      <kbd key={key} className="arrow-key">
        <Icon size={15} />
        <span className="sr">{name} arrow</span>
      </kbd>
    )
  }
  return <kbd key={key}>{key}</kbd>
}

const groups = [
  {
    name: 'Climb list',
    Icon: List,
    items: [
      ['Next climb', 'J', 'or', '↓'],
      ['Previous climb', 'K', 'or', '↑'],
      ['Open climb', 'Enter', 'or', 'O'],
      ['Save or remove', 'S'],
      ['Compare when available', 'X'],
    ],
  },
  {
    name: 'Search',
    Icon: Search,
    items: [
      ['Focus search', '/'],
      ['Go to results', 'Enter'],
      ['Clear search', 'Esc'],
      ['Search all channels', '⌘ K', 'or', 'Ctrl K'],
      ['Choose a match', '↑', '↓', 'Enter'],
    ],
  },
  {
    name: 'Video',
    Icon: Play,
    items: [
      ['Next climb', 'J', 'or', '→'],
      ['Previous climb', 'K', 'or', '←'],
      ['Play or pause', 'Space'],
      ['Save or remove', 'S'],
      ['Mark crux', 'M'],
      ['Move along filmstrip', '←', '→'],
      ['Open selection', 'Enter'],
    ],
  },
  {
    name: 'Compare',
    Icon: Columns2,
    items: [
      ['Play or pause both', 'Space'],
      ['Seek 2 s', '←', '→'],
      ['Step 0.1 s', ',', '.'],
      ['Toggle half speed', 'S'],
      ['Change pair', 'Shift', '+', '←', '→'],
    ],
  },
  {
    name: 'Tour',
    Icon: Route,
    items: [
      ['Play or pause tour', 'Space'],
      ['Previous or next stop', '←', '→'],
      ['Exit tour', 'Esc'],
    ],
  },
  {
    name: 'Map',
    Icon: Map,
    items: [
      ['Pan', '←', '↑', '↓', '→'],
      ['Zoom in or out', '=', '−'],
      ['Zoom two levels', 'Shift', '+', '=', '−'],
      ['Rotate', 'Shift', '+', '←', '→'],
      ['Tilt', 'Shift', '+', '↑', '↓'],
      ['Close preview or exit full map', 'Esc'],
    ],
  },
]

export function Shortcuts({ close }: { close: () => void }) {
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
      className="shortcuts"
      aria-labelledby="shortcuts-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === '?' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.stopPropagation()
          close()
        }
      }}
    >
      <div>
        <div className="shortcut-title">
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button aria-label="Close keyboard shortcuts" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="shortcut-groups">
          {groups.map(({ name, Icon, items }) => (
            <section key={name}>
              <h3>
                <Icon size={18} />
                {name}
              </h3>
              <dl>
                {items.map(([label, ...keys]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{keys.map(keycap)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="shortcut-footer">
          <span>
            <kbd>?</kbd> Shortcuts
          </span>
          <span>
            <kbd>Esc</kbd> Close dialog or menu
          </span>
        </div>
      </div>
    </dialog>
  )
}
