// Keeps a whole area on this device for a trip, and takes it off again.
import { useEffect, useMemo } from 'react'
import { Check, Download, Trash2, X } from 'lucide-react'
import { canKeep, dropArea, isKeeping, keepArea, sizeOf, useKept } from './offline'
import { Dropdown } from './ui'

export function KeepArea({ area, say }: { area: string; say: (text: string) => void }) {
  const part = useKept()[area]
  const size = useMemo(() => sizeOf(area), [area])
  useEffect(() => {
    // Photographs of climbs added since the last visit.
    if (part === 1 && navigator.onLine) keepArea(area).catch(() => {})
  }, [area, part])
  if (!canKeep) return null
  if (part === 1)
    return (
      <Dropdown
        kind="kept"
        label={
          <>
            <Check size={16} />
            Kept offline
          </>
        }
      >
        <p>
          {area}’s climbs, photographs, terrain, roads and trails open without a signal. Other details of
          the map are kept where you’ve looked at it.
        </p>
        <button
          onClick={() => {
            dropArea(area)
            say(area + ' is no longer kept offline')
          }}
        >
          Remove from this device
          <Trash2 size={16} />
        </button>
      </Dropdown>
    )
  if (isKeeping(area))
    return (
      <button onClick={() => dropArea(area)} aria-label={'Stop keeping ' + area + ' offline'}>
        <X size={16} />
        Keeping {Math.floor((part ?? 0) * 100)}%
      </button>
    )
  return (
    <button
      title="Store this area’s photographs, terrain and trails for places without a signal"
      onClick={() => {
        if (!navigator.onLine) return say('You’re offline. Choose this again once you have a signal.')
        keepArea(area)
          .then(() => say(area + ' will open without a signal'))
          .catch((error) =>
            say(
              error instanceof DOMException && error.name === 'QuotaExceededError'
                ? 'This device has no room left for ' + area
                : 'The download stopped. Choose it again to go on from there.',
            ),
          )
      }}
    >
      <Download size={16} />
      {part === undefined ? 'Keep offline' : 'Finish keeping offline'}
      <small>{size} MB</small>
    </button>
  )
}
