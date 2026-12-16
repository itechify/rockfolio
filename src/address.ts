// How the app and the address bar keep in step.
import { channel, channels, climbs, portfolios, rememberChannel } from './catalog'
import { fold, folded, readView, writeView, type View } from './view'

export function linked() {
  const [mode, id] = location.hash.split('/')
  if (mode !== '#climb' && mode !== '#compare') return
  return climbs.find((c) => c.id === id)
}
/** Opens this channel again next time, and names it in an address that left it out. */
export function nameChannel() {
  rememberChannel()
  const named = channel === channels[0] || new URLSearchParams(location.search).has('channel')
  const query = named
    ? location.search
    : location.search.replace(/^\??/, '?channel=' + channel.key + '&')
  remember('replace', location.pathname + query.replace(/&$/, '') + location.hash, history.state)
}
let leaving = ''
/** A link can name a climb without its channel. Open the channel that filmed it. */
export function rightChannel() {
  const [, id] = location.hash.split('/')
  if (!id || climbs.some((c) => c.id === id)) return true
  const owner = channels.find((profile) => portfolios[profile.key].some((c) => c.id === id))
  if (!owner) return true
  // One new address is announced twice, and asking again would start the page over.
  if (leaving !== id) location.replace('?channel=' + owner.key + location.hash)
  leaving = id
  return false
}
export const pairLink = () => location.hash === '#compare' || location.hash.startsWith('#compare/')
/**
 * A long list and private notes follow the #, where the address of an open video goes as well.
 * The browser's history holds them in the meantime.
 */
export const hidden = (): string =>
  folded.test(location.hash) ? location.hash : (history.state?.hidden ?? '')
export const currentView = () =>
  readView(location.search + hidden().replace('#', '&'), location.hash, climbs)
export const address = (view: View) =>
  location.pathname +
  fold(writeView(view, location.search)) +
  (view.page === 'Compare' ? '#compare' : '')
export const identity = (view: View) => view.page + writeView(view, '')

/** Safari limits how often the address can change. What it points to still opens. */
export function remember(mode: 'push' | 'replace', url: string, extra: object | null = null) {
  const state = { ...extra, channel: channel.key }
  try {
    if (mode === 'push') history.pushState(state, '', url)
    else history.replaceState(state, '', url)
  } catch {
    /* The address catches up with the next change. */
  }
}
