import { useSyncExternalStore } from 'react'
import {
  allBeta,
  anglesOf,
  channel,
  channels,
  idsOf,
  loadAll,
  portfolios,
  subscribeCatalogs,
  type Climb,
} from './catalog.ts'

type Choice = Pick<Climb, 'id'>
type Preferences = { defaultOnly: boolean; choices: Record<string, boolean> }
const key = 'rockfolio:scout'
const recordings = (c: Choice) => anglesOf(c.id) ?? [c.id]

/** Every video of this climb, by channel. The other channels' are known once their climbs are. */
const everywhere = (c: Climb) => [
  ...recordings(c).map((id) => channel.key + '/' + id),
  ...allBeta(c).flatMap((other) => recordings(other.climb).map((id) => other.channel.key + '/' + id)),
]

export function revealScope(c: Climb) {
  const count = everywhere(c).length
  return (
    (count === 1 ? '' : count === 2 ? 'both recordings of ' : 'all ' + count + ' recordings of ') +
    c.name
  )
}

export function readScout(raw: string | null): Preferences {
  try {
    const data = JSON.parse(raw ?? '{}')
    return {
      defaultOnly: data.defaultOnly === true,
      choices: Object.fromEntries(
        Object.entries(data.choices ?? {}).filter(([, value]) => typeof value === 'boolean'),
      ) as Record<string, boolean>,
    }
  } catch {
    return { defaultOnly: false, choices: {} }
  }
}

export function scoutSettings(prefs: Preferences) {
  // Older choices may differ between recordings. Keep the more protective choice.
  const only = (c: Choice, profile = channel) =>
    recordings(c).some((id) => prefs.choices[profile.key + '/' + id] ?? prefs.defaultOnly)
  // Chapters share a single set of hover frames and timed cues. Neither can
  // safely preview the upload while any of its chapters are hidden.
  const still = new Set<string>()
  if (prefs.defaultOnly || Object.keys(prefs.choices).length) {
    for (const profile of channels)
      for (const id of idsOf(profile) ?? []) if (only({ id }, profile)) still.add(id.split('~')[0])
  }
  return {
    ...prefs,
    only,
    still,
    partners: (c: Climb) =>
      still.has(c.videoId) ? [] : allBeta(c).filter(({ climb }) => !still.has(climb.videoId)),
  }
}

function load() {
  try {
    return readScout(localStorage.getItem(key))
  } catch {
    return readScout(null)
  }
}
let current = scoutSettings(load())
const listeners = new Set<() => void>()
function update(prefs: Preferences) {
  current = scoutSettings(prefs)
  listeners.forEach((notify) => notify())
}
// A first visit can turn Scout on before the other channels' climbs are known.
subscribeCatalogs(() => {
  if (current.defaultOnly || Object.keys(current.choices).length) update(current)
})
function save(prefs: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(prefs))
  } catch {
    // The choice still applies in this tab.
  }
  update(prefs)
}
/** Returns the way back. */
export function scoutDefault(defaultOnly: boolean) {
  const before = current
  // Turning protection back on starts fresh. Keep individually protected climbs when turning it off.
  const choices = Object.fromEntries(Object.entries(current.choices).filter(([, value]) => value))
  save({ defaultOnly, choices })
  return () => save({ defaultOnly: before.defaultOnly, choices: before.choices })
}
export function scoutClimb(c: Climb, on: boolean) {
  function choose() {
    const choices = { ...current.choices }
    for (const key of new Set(everywhere(c)))
      if (on || current.defaultOnly) choices[key] = on
      else delete choices[key]
    save({ defaultOnly: current.defaultOnly, choices })
  }
  choose()
  // The same beta on a channel that is still loading follows, unless this was undone by then.
  if (channels.some(({ key }) => !portfolios[key]))
    void loadAll().then(() => current.only(c) === on && choose())
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
globalThis.addEventListener?.('storage', (event) => {
  if (event.key === key || event.key === null) update(load())
})
export const useScout = () => useSyncExternalStore(subscribe, () => current)
