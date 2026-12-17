import { useMemo } from 'react'
import { type Channel, type Climb, catalogInfo, channel, channels, portfolios } from './catalog'
import { blank, filterClimbs, isFiltered, writeView, type View } from './view'
import { useCatalogs } from './useCatalogs'
import type { Elsewhere } from './Empty'

/**
 * The same search on the other channels: a link to it on each, and how many climbs each has where
 * this one has none, or in the open area, along with the loading state of their catalogs.
 * @param typed The search that the list has caught up with.
 * @param filterKey Names the filters of the list, which the counts follow.
 */
export function useElsewhere(
  view: View,
  typed: string,
  filterKey: string,
  results: Climb[],
  waiting: boolean,
) {
  const { page, q, grade, rating, type, scope } = view
  const isAreas = page === 'Areas'
  const paired = page === 'Compare'
  const filter = { ...view, q: typed }
  /** The same search on another channel, in the same area if that channel has been there. */
  const abroad = (profile: Channel): View => {
    const theirs = catalogInfo[profile.key]
    return {
      ...blank,
      ...{ q: typed, grade, type },
      // Some channels don't rate climbs.
      rating: rating !== null && theirs.ratings.includes(rating) ? rating : -1,
      page: page === 'Areas' ? 'Areas' : 'Explore',
      scope:
        (scope?.kind === 'area' && Object.hasOwn(theirs.areas, scope.label)) ||
        (scope?.kind === 'region' &&
          (scope.label === 'World' || theirs.mapRegions.includes(scope.label)))
          ? scope
          : null,
    }
  }
  // Use the current input even if the deferred list is still catching up. Saved searches
  // may contain private notes and must never appear on another channel's links.
  const across = (
    profile: Channel,
    query = page === 'Explore' || isAreas ? q : '',
    extra: Partial<View> = {},
  ) =>
    '?channel=' +
    profile.key +
    writeView({ ...abroad(profile), ...extra, q: query }, '').replace('?', '&')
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
            if (scope?.kind === 'map') to.scope = scope
            if (profile === channel || (results.length > 0 && !to.scope)) return []
            if (to.rating !== rating || (!totalsOnly && !status?.ready.includes(profile))) return []
            let count = totalsOnly
              ? catalogInfo[profile.key].areas[scope.label]
              : filterClimbs(portfolios[profile.key], to).length
            if (!count && to.scope?.kind === 'region') {
              to.scope = null
              count = filterClimbs(portfolios[profile.key], to).length
            }
            const outside = scope?.kind === 'region' && !to.scope ? scope.label : undefined
            return count ? [{ profile, count, outside, href: across(profile, typed, to) }] : []
          }),
    [results, filterKey, status, waiting],
  )
  return { across, elsewhere, status }
}
