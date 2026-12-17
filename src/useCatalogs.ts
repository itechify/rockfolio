import { useEffect, useSyncExternalStore } from 'react'
import { catalogState, loadAll, subscribeCatalogs } from './catalog'

/** Both search surfaces see each channel as soon as it arrives, including after a retry. */
export function useCatalogs(needed = true) {
  const state = useSyncExternalStore(subscribeCatalogs, catalogState)
  useEffect(() => {
    if (needed && catalogState().loading) void loadAll()
  }, [needed])
  return needed ? state : null
}
