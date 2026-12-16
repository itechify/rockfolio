import { useEffect, useState } from 'react'
import { useOnline } from './here'
import { trailsOf, type Trails } from './trails'

const known: Record<string, Trails> = {}
/** The trails of these areas as they load. Until then, and without them, a plan goes straight. */
export function useTrails(areas: string[]) {
  const [trails, setTrails] = useState(known)
  const online = useOnline()
  useEffect(() => {
    for (const area of areas.filter((name) => !known[name]))
      import('./ground')
        .then(({ groundOf }) => groundOf([area]))
        .then((ground) => {
          const found = trailsOf(ground)
          if (!found) return
          known[area] = found
          setTrails({ ...known })
        })
        .catch(() => {
          /* The way stays straight. */
        })
  }, [areas.join(), online])
  return trails
}
