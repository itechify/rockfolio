export const channels = [
  {
    key: 'betabyj',
    name: 'Beta by J',
    handle: '@BetaByJ',
    url: 'https://www.youtube.com/@BetaByJ',
    avatar: './avatar.jpg',
  },
  {
    key: 'jaredsartini',
    name: 'Jared Sartini',
    handle: '@jaredsartini',
    url: 'https://www.youtube.com/@jaredsartini',
    avatar: './jared.jpg',
  },
  {
    key: 'boulderinggems',
    name: 'BoulderingGems',
    handle: '@BoulderingGems',
    url: 'https://www.youtube.com/@BoulderingGems',
    avatar: './gems.jpg',
  },
  {
    key: 'adistefano91',
    name: 'Alex Di Stefano',
    handle: '@Adistefano91',
    url: 'https://www.youtube.com/@Adistefano91',
    avatar: './alex.jpg',
  },
  {
    key: 'rockclimbingaddict11',
    name: 'Bailey Schmidt',
    handle: '@rockclimbingaddict11',
    url: 'https://www.youtube.com/@rockclimbingaddict11',
    avatar: './bailey.jpg',
  },
]
export type Channel = (typeof channels)[number]
/** What Facebook, mail and ads add to a link says nothing about the place it leads to. */
export const untracked = (search: string) => {
  const tracks = /^(fbclid|gclid|gbraid|wbraid|msclkid|igshid?|mc_[ce]id|utm_\w+)(=|$)/i
  const rest = search.slice(1).split('&')
  const kept = rest.filter((part) => !tracks.test(part))
  if (kept.length === rest.length) return search
  return kept.length ? '?' + kept.join('&') : ''
}
export const isUnnamed = (search: string) =>
  [...new URLSearchParams(search).keys()].every((key) => ['page', 'show', 'sort'].includes(key))
/**
 * The channel an address is about. The app's own address and the saved climbs on this device name
 * none, so they open the last one used. Any other address without a name is about the first.
 */
export function channelFor(search: string, hash: string, last: string | null) {
  const key =
    new URLSearchParams(search).get('channel')?.toLowerCase() ??
    (!hash && isUnnamed(search) ? last : null)
  return channels.find((c) => c.key === key) ?? channels[0]
}
const lastKey = 'rockfolio:channel'
function lastChannel() {
  // Back to an address without a name opens what was there.
  if (history.state?.channel) return history.state.channel
  try {
    return localStorage.getItem(lastKey)
  } catch {
    return null
  }
}
// Before anything else reads the address.
if (globalThis.document) {
  const search = untracked(location.search)
  if (search !== location.search)
    history.replaceState(history.state, '', location.pathname + search + location.hash)
}
export const channel = globalThis.document
  ? channelFor(location.search, location.hash, lastChannel())
  : channels[0]
export function rememberChannel() {
  try {
    localStorage.setItem(lastKey, channel.key)
  } catch {
    /* The app's own address goes on opening the first channel. */
  }
}
