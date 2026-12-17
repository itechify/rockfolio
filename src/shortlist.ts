import { gradeBuckets } from './area.ts'
import { bestBets } from './bestBets.ts'
import { sandstone, type Climb } from './catalog.ts'
import { soaked, weekend, weekendChance, weekendTitle, type Forecasts } from './forecast.ts'
import { parkingNear } from './geo.ts'
import { isSent, type Marks } from './marks.ts'
import { inSeason, land, seasonName, years } from './season.ts'
import { comparisonFilters, filterClimbs, sorts, type View } from './view.ts'

function firstApproach(items: Climb[]) {
  for (const climb of items) {
    const lot = parkingNear(climb)
    if (lot) return { climb, lot }
  }
}

export function compareAreas(
  names: string[],
  catalog: Climb[],
  view: View,
  marks: Marks,
  { forecasts, fell }: { forecasts: Forecasts | null; fell: Record<string, number> },
  month: number,
) {
  const { filters, omitted } = comparisonFilters(view)
  const saved = new Set(marks.saved.filter((id) => !isSent(marks, id)))
  const columns = names.map((area) => {
    const all = catalog.filter((c) => c.area === area).sort(sorts.Featured)
    const items = filterClimbs(all, filters)
    const days = forecasts?.[area]
    const year = years[area]
    const classics = items.filter((c) => c.rating === 4)
    // A real starting point for a specific climb, never a walk to an area centroid.
    const approach = firstApproach(items)
    return {
      area,
      items,
      days,
      fell: fell[area],
      photo: items[0] ?? all[0],
      pair: weekend(days ?? []),
      chance: weekendChance(days),
      warning: sandstone(area) && soaked(fell[area]),
      seasonal: year && inSeason(area, month),
      season: year && seasonName(year),
      usual: year?.wet[month],
      approach,
      access: land[area],
      buckets: gradeBuckets(items, marks),
      todo: items.filter((c) => saved.has(c.id)).length,
      classics,
    }
  })
  const pick = bestBets(
    columns.filter((c) => c.items.length),
    month,
  )[0]
  type Column = (typeof columns)[number]
  // Missing information and a row of identical values don't single out a winner.
  function leaders(value: (c: Column) => number | undefined) {
    const scores = columns.map(value)
    const known = scores.filter((n) => n !== undefined)
    const high = Math.max(...known)
    return new Set(
      columns.filter((_, i) => scores[i] === high && high > Math.min(...known)).map((c) => c.area),
    )
  }
  const best = {
    forecast: leaders((c) => (c.chance === undefined ? undefined : -c.chance)),
    recent: leaders((c) => (c.fell == null ? undefined : -c.fell)),
    season: leaders((c) => (c.seasonal == null ? undefined : Number(c.seasonal))),
    approach: leaders((c) => (c.approach?.lot ? -c.approach.lot.meters : undefined)),
    climbs: leaders((c) => c.items.length),
    todo: leaders((c) => c.todo),
    classics: leaders((c) => c.classics.length),
  }
  const most = [...columns].sort((a, b) => b.todo - a.todo)[0]
  const reason =
    pick &&
    (pick.rain === undefined
      ? pick.wet + '% wet days this month on average'
      : pick.rain === 0
        ? 'dry forecast'
        : pick.rain + '% peak chance of rain or snow')
  const verdict = pick
    ? pick.area +
      ' is the best bet · ' +
      (most.todo
        ? (most.area === pick.area ? '' : most.area + ' has ') + most.todo + ' of your to-dos'
        : reason)
    : columns.every((c) => !c.items.length)
      ? 'No climbs match your filters in these areas.'
      : columns.some((c) => c.warning)
        ? 'No clear pick. Give wet sandstone time to dry.'
        : 'No seasonal data to rank these areas.'
  const title = weekendTitle(
    columns.find((c) => c.pair.length === 2)?.days ?? columns.find((c) => c.pair.length)?.days,
  )
  return { filters, omitted, columns, best, verdict, title, winner: pick?.area }
}
