type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'>

/** Enter belongs to the focused link or button, including the row's separate bookmark. */
export function shortcut(e: Key, inList: boolean, onRow: boolean) {
  if (e.altKey) return
  if (e.ctrlKey || e.metaKey)
    return !e.repeat && !e.shiftKey && e.key.toLowerCase() === 'k' ? 'jump' : undefined
  if (e.key === '?' && !e.repeat) return 'help'
  if (e.shiftKey) return
  if (e.key === 'j' || (inList && e.key === 'ArrowDown')) return 'next'
  if (e.key === 'k' || (inList && e.key === 'ArrowUp')) return 'previous'
  if (e.repeat) return
  if (e.key === '/') return 'search'
  if (!onRow) return
  if (e.key === 'o') return 'open'
  if (e.key === 's') return 'save'
  if (e.key === 'x') return 'compare'
}

/** Enter the list at the first climb and stop at either end. */
export function rowIndex(current: number, count: number, direction: 'next' | 'previous') {
  return Math.min(count - 1, Math.max(0, current + (direction === 'next' ? 1 : -1)))
}
