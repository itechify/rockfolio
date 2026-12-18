import { useMemo } from 'react'
import {
  allBeta,
  areas,
  type Beta,
  type Channel,
  type Climb,
  catalogInfo,
  channel,
  channels,
  gradeFilters,
  nicknames,
  portfolios,
  regions,
  searchText,
  joinNames,
} from './catalog'
import {
  blank,
  filterClimbs,
  isFiltered,
  scopeItems,
  searchTest,
  suggest,
  writeView,
  type Scope,
  type View,
} from './view'
import { savedFrom } from './marks'
import { useCatalogs } from './useCatalogs'
import type { Elsewhere } from './Empty'

/**
 * What is known of another channel's climb before its catalog loads. Its search text is part of the
 * real one, so a search that finds this finds the climb there too. Its rating is missing.
 */
function outline({ climb }: Beta, type: string) {
  const { id, name, area, grade } = climb
  const { region, center, rock } = areas[area] ?? { region: '', center: null }
  const search = searchText(
    [name, grade, area, nicknames[area], region, regions[region], rock].join(' '),
  )
  const joined = joinNames([name, area])
  const filters = gradeFilters(grade)
  return { id, area, grade, type, region, search, joined, point: center, filters } as Climb
}
/** One list for as long as no other channel arrives, as its words are collected once. */
let everyone: { ready: Channel[]; climbs: Climb[] } | undefined
function climbsOf(ready: Channel[]) {
  if (everyone?.ready !== ready)
    everyone = { ready, climbs: ready.flatMap(({ key }) => portfolios[key]) }
  return everyone.climbs
}

/**
 * The same search on the other channels: a link to it on each, and how many climbs each has where
 * this one has none, or in the open area, along with the loading state of their catalogs.
 * @param typed The search that the list has caught up with.
 * @param filterKey Names the filters of the list, which the counts follow.
 * @param now The open video, which other channels may have filmed as well.
 */
export function useElsewhere(
  view: View,
  typed: string,
  filterKey: string,
  results: Climb[],
  waiting: boolean,
  now?: Climb,
) {
  const { page, q, grade, rating, type, scope } = view
  const isAreas = page === 'Areas'
  const paired = page === 'Compare'
  const filter = { ...view, q: typed }
  /** The same search on another channel, in the same area if that channel has been there. */
  /** A pin of a few climbs leads to its area, where the other channel's stand elsewhere. */
  const place: Scope | null = scope?.kind === 'spot' ? { kind: 'area', label: scope.area } : scope
  const abroad = (profile: Channel): View => {
    const theirs = catalogInfo[profile.key]
    return {
      ...blank,
      ...{ q: typed, grade, type },
      // Some channels don't rate climbs.
      rating: rating !== null && theirs.ratings.includes(rating) ? rating : -1,
      page: page === 'Areas' ? 'Areas' : 'Explore',
      scope:
        (place?.kind === 'area' && Object.hasOwn(theirs.areas, place.label)) ||
        (place?.kind === 'region' &&
          (place.label === 'World' || theirs.mapRegions.includes(place.label)))
          ? place
          : null,
    }
  }
  // A place that this channel hasn't been to stays in the address, which says so on opening.
  const same: Partial<View> = !place || place.kind === 'climb' ? {} : { scope: place }
  // Use the current input even if the deferred list is still catching up. Saved searches
  // may contain private notes and must never appear on another channel's links.
  const across = (profile: Channel, query?: string, extra: Partial<View> = {}) => {
    const there = '?channel=' + profile.key
    // From your saves here to your saves there, where there are any.
    if (query === undefined && page === 'Saved' && !view.list && savedFrom(profile))
      return there + '&page=saved'
    query ??= page === 'Explore' || isAreas ? q : ''
    return there + writeView({ ...abroad(profile), ...same, ...extra, q: query }, '').replace('?', '&')
  }
  const checkOthers =
    page !== 'Saved' && !paired && (!results.length || (!isAreas && scope?.kind === 'area'))
  const totalsOnly =
    scope?.kind === 'area' && results.length > 0 && !isFiltered({ ...filter, scope: null })
  const status = useCatalogs(checkOthers && !waiting && !totalsOnly)
  const elsewhere = useMemo<Elsewhere>(
    () =>
      !checkOthers || waiting
        ? []
        : channels.flatMap((profile) => {
            const to = abroad(profile)
            if (profile === channel || (results.length > 0 && !to.scope)) return []
            if (to.rating !== rating || (!totalsOnly && !status?.ready.includes(profile))) return []
            const there = portfolios[profile.key]
            if (scope?.kind === 'map' || (scope?.kind === 'place' && scopeItems(scope, there).length))
              to.scope = scope
            let count = totalsOnly
              ? catalogInfo[profile.key].areas[scope.label]
              : filterClimbs(portfolios[profile.key], to).length
            if (!count && (to.scope?.kind === 'region' || to.scope?.kind === 'place')) {
              to.scope = null
              count = filterClimbs(portfolios[profile.key], to).length
            }
            // Without the place, these are from everywhere.
            const outside = scope && scope.kind !== 'climb' && !to.scope ? scope.label : undefined
            const within = scope?.kind === 'spot' && to.scope ? scope.area : undefined
            return count ? [{ profile, count, outside, within, href: across(profile, typed, to) }] : []
          }),
    [results, filterKey, status, waiting],
  )
  // Nothing here or elsewhere, but another channel may have it in another spelling.
  const spelling = useMemo(
    () =>
      !results.length && checkOthers && !waiting && typed.trim() && status && !status.loading
        ? elsewhere.length
          ? ''
          : suggest(typed, climbsOf(status.ready))
        : '',
    [elsewhere, status],
  )
  // A search on Saved may hold private notes, and Compare lists other climbs. Neither goes along.
  const follows = page === 'Explore' || isAreas
  const partners = now && follows && typed ? allBeta(now) : []
  const test = searchTest(typed)
  // Most searches name the climb or its area. Any other, such as a sector, takes the whole catalog.
  useCatalogs(partners.some((other) => !test(outline(other, now!.type))))
  /**
   * Another channel's video of the open climb. Closing it there lists what this search and place hold
   * on that channel, as long as the climb is among them, and the climb's area otherwise.
   */
  function filmedBy(other: Beta) {
    const { channel: profile, climb } = other
    const there = portfolios[profile.key]
    const listed = (to: View) =>
      isFiltered(to) &&
      filterClimbs(there ?? [outline(other, now!.type)], to).some((c) => c.id === climb.id)
    const same: View = { ...abroad(profile), page: 'Explore' }
    // The channels can grade and rate the same climb differently.
    const looser: View = { ...blank, q: typed, scope: same.scope }
    const to = follows && [same, looser].find(listed)
    const place: View = { ...blank, scope: { kind: 'area', label: climb.area } }
    return across(profile, to ? typed : '', to || place) + '#climb/' + climb.id
  }
  return { across, elsewhere, status, spelling, filmedBy }
}
