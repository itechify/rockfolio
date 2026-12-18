// How the app and the address bar keep in step.
import {
  channel,
  channels,
  climbs,
  isUnnamed,
  idsOf,
  loadAllIds,
  rememberChannel,
  type Beta,
  type Climb,
} from './catalog.ts'
import { parseCrux } from './crux.ts'
import type { Pair } from './sync.ts'
import { cutShort, fold, folded, readView, writeView, type View } from './view.ts'

export function linked() {
  const [mode, id] = location.hash.split('/')
  if (mode !== '#climb' && mode !== '#compare') return
  return climbs.find((c) => c.id === id)
}
/** A range lives in the app fragment, so cached and published pages use the same link. */
export const linkedCrux = (c: Climb) => parseCrux(location.hash, c.id, c.seconds)
/** Says which channel an address is about, where it would open the one used last. */
function named(search: string) {
  const plain = search.length < 2 || !isUnnamed(search)
  if (/[?&]channel=/.test(search) || (channel === channels[0] && plain)) return search
  return search.replace(/^\??/, '?channel=' + channel.key + '&').replace(/&$/, '')
}
/** The cached shell still has the comparison path. Give it the same address as the
 * published page, including the starts and partner that only the browser can see. */
export function comparisonHash(path: string, hash: string) {
  const id = path.replace(/%7E/gi, '~').match(/\/compare\/([\w~-]+)\/?$/)?.[1]
  if (!id) return
  return '#compare/' + id + hash.replace('#', '/')
}
/** Opens this channel again next time. */
export function nameChannel() {
  const base = document.querySelector('base')
  const comparison = base && comparisonHash(location.pathname, location.hash)
  if (base && comparison) {
    // rightChannel needs a distinct URL to navigate to if another catalog owns this climb.
    remember('replace', base.href + '?channel=' + channel.key + comparison)
    base.remove()
  } else {
    const params = new URLSearchParams(location.search)
    // Migrate older Saved links before the next reload, retaining any open video.
    if (params.has('q') && (params.get('page')?.toLowerCase() === 'saved' || params.has('list'))) {
      const savedQuery = params.get('q')
      params.delete('q')
      remember('replace', location.pathname + named('?' + params) + location.hash, {
        ...history.state,
        savedQuery,
      })
    } else remember('replace', location.pathname + named(location.search) + location.hash, history.state)
  }
  rememberChannel()
}
/** What to say about an address whose climb or area isn't here, which would otherwise just list them all. */
export async function deadLink() {
  const [mode, id] = location.hash.split('/')
  if (/^#(climb|compare)$/.test(mode) && id) {
    await loadAllIds()
    const gone = channels.every((profile) => idsOf(profile)?.has(id) === false)
    return gone ? 'That climb isn’t here any more.' : ''
  }
  const query = allParts()
  if (/[?&]list=/.test(query) ? !currentView().list : cutShort(query))
    return 'That link has no climbs from ' + channel.name + '. It may have been cut off.'
  const asked = new URLSearchParams(location.search)
  const lost = ['area', 'place', 'region'].some((key) => asked.get(key)) && !currentView().scope
  return lost ? channel.name + ' has no climbs in that area.' : ''
}
let leaving = ''
/** A link can name a climb without its channel. Open the channel that filmed it. */
export function rightChannel() {
  const [, id] = location.hash.split('/')
  if (!id || climbs.some((c) => c.id === id)) return true
  const owner = channels.find((profile) => idsOf(profile)?.has(id))
  if (!owner) {
    // The other channels' climbs follow the first view, which a link can be ahead of.
    const known = () => channels.every(idsOf)
    if (!known()) void loadAllIds().then(() => known() && rightChannel())
    return true
  }
  // One new address is announced twice, and asking again would start the page over.
  if (leaving !== id) location.replace('?channel=' + owner.key + location.hash)
  leaving = id
  return false
}
export const pairLink = () => location.hash === '#compare' || location.hash.startsWith('#compare/')
/** The starts lined up for each pair, until the tab closes. A new look at a pair gets them back. */
const lined = new Map<string, Pair>()
const pairOf = (c: Climb, other: Beta) => c.id + '/' + other.climb.id
export const linedUp = (c: Climb, other: Beta) => lined.get(pairOf(c, other))
/** The channel last chosen to compare a climb with, until the tab closes. */
const partners = new Map<string, string>()
export const partnerOf = (c: Climb, others: Beta[]): Beta | undefined =>
  others.find((other) => other.channel.key === partners.get(c.id)) ?? others[0]
export const choosePartner = (c: Climb, other: Beta) => partners.set(c.id, other.channel.key)
export function lineUp(c: Climb, other: Beta, starts?: Pair) {
  if (starts) lined.set(pairOf(c, other), starts)
  else lined.delete(pairOf(c, other))
}
/**
 * A long list and private notes follow the #, where the address of an open video goes as well.
 * The browser's history holds them in the meantime.
 */
export const hidden = (): string =>
  folded.test(location.hash) ? location.hash : (history.state?.hidden ?? '')
const allParts = () => location.search + hidden().replace('#', '&')
export const currentView = () => readView(allParts(), location.hash, climbs, history.state?.savedQuery)
/** Whether the link that opened this page lost part of its list, notes or cruxes on the way. */
export const incomplete = () => cutShort(allParts())
export const address = (view: View) =>
  location.pathname +
  named(fold(writeView(view, location.search))) +
  (view.page === 'Compare' ? '#compare' : '')
export const savedQuery = (view: View) => (view.page === 'Saved' ? view.q : '')
export const identity = (view: View) => view.page + writeView(view, '') + '#' + savedQuery(view)
/** The same for two views of one list. Comparing areas on top of it changes nothing below. */
export const listOf = (view: View) => identity({ ...view, shortlist: undefined })

let notePlace = () => {}
/** Sets what writes down the place in the list, which only the list itself knows. */
export const onLeave = (note: () => void) => {
  notePlace = note
}
/** Keeps the place in the list with this entry before another one follows. Returns it for a view of the same list. */
export function leave(): unknown {
  notePlace()
  return history.state?.place
}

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
