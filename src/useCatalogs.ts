import { useEffect, useState } from 'react'
import { channels, loadAll, portfolios } from './catalog'

/** An incomplete search must not be mistaken for no matches. */
export function useCatalogs(needed = true) {
  const [state, setState] = useState(() =>
    channels.every((p) => portfolios[p.key]) ? 'ready' : 'loading',
  )
  useEffect(() => {
    if (!needed || state === 'ready') return
    let active = true
    setState('loading')
    loadAll().then(
      () => active && setState('ready'),
      () => active && setState('failed'),
    )
    return () => {
      active = false
    }
  }, [needed])
  if (!needed || state === 'ready') return ''
  return state === 'failed'
    ? 'Other channels unavailable. Reload to try again.'
    : 'Checking other channels…'
}
