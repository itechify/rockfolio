import { useEffect, useState } from 'react'
import { groundOf } from './ground'
import { useOnline } from './here'
import { trailsOf, type Trails } from './trails'

const known: Record<string, Trails> = {}
/** The trails of these areas as they load. Until then, and without them, a plan goes straight. */
export function useTrails(areas: string[]) {
  const [trails, setTrails] = useState(known)
  const online = useOnline()
  useEffect(() => {
    for (const area of areas.filter((name) => !known[name]))
      groundOf([area]).then((ground) => {
        const found = trailsOf(ground)
        if (!found) return
        known[area] = found
        setTrails({ ...known })
      })
  }, [areas.join(), online])
  return trails
}
