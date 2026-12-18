import { gradeBuckets } from './area.ts'
import { bestBets, damp, ruledOut, washedOut } from './bestBets.ts'
import type { Climb } from './catalog.ts'
import { weekend, weekendChance, weekendDates, weekendTitle, type Weather } from './forecast.ts'
import type { Marks } from './marks.ts'
import { inSeason, land, months, seasonName, years } from './season.ts'
import { comparisonFilters, filterClimbs, sorts, type View } from './view.ts'

export function compareAreas(
  names: string[],
  catalog: Climb[],
  view: View,
  marks: Marks,
  { forecasts, fell, timing }: Weather,
  month: number,
) {
  const { filters, omitted } = comparisonFilters(view)
  const mine = new Set(marks.saved)
  const all = names.map((area) => {
    const here = catalog.filter((c) => c.area === area).sort(sorts.Featured)
    const items = filterClimbs(here, filters)
    const last = timing?.[area]?.last
    const days = forecasts?.[area]
    const year = years[area]
    const classics = items.filter((c) => c.rating === 4)
    return {
      area,
      items,
      days,
      fell: fell[area],
      last,
      photo: items[0] ?? here[0],
      pair: weekend(days ?? []),
      chance: weekendChance(days),
      washedOut: washedOut(days),
      warning: damp({ area, days, fell: fell[area], last }),
      seasonal: year && inSeason(area, month),
      season: year && seasonName(year),
      usual: year?.wet[month],
      access: land[area],
      buckets: gradeBuckets(items),
      saved: items.filter((c) => mine.has(c.id)).length,
      classics,
    }
  })
  // Where it is Sunday already, the coming weekend is the one after.
  const [main] = all
    .filter((c) => c.pair.length)
    .sort((a, b) => b.pair.length - a.pair.length || a.pair[0].date.localeCompare(b.pair[0].date))
  const columns = all.map((c) => ({
    ...c,
    /** Another weekend than the rest, which can't be ranked with them. */
    dates: c.days && c.pair.length && c.pair[0].date !== main.pair[0].date ? weekendDates(c.days) : '',
  }))
  const open = columns.filter((c) => c.items.length)
  const pick = bestBets(
    open.filter((c) => !c.dates),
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
    forecast: leaders((c) => (c.chance === undefined || c.dates ? undefined : -c.chance)),
    recent: leaders((c) => (c.fell == null ? undefined : -c.fell)),
    season: leaders((c) => (c.seasonal == null ? undefined : Number(c.seasonal))),
    climbs: leaders((c) => c.items.length),
    saved: leaders((c) => c.saved),
    classics: leaders((c) => c.classics.length),
  }
  const top = [...columns].sort((a, b) => b.saved - a.saved)[0]
  // Another area is only worth naming for having more of them.
  const most = pick?.saved === top.saved ? pick : top
  const reason =
    pick &&
    (pick.rain === undefined
      ? pick.wet + '% wet days in a typical ' + months[month]
      : pick.dry && pick.rain === 0
        ? 'dry forecast'
        : pick.rain + '% peak chance of rain or snow')
  const verdict = pick
    ? pick.area +
      ' is the best bet · ' +
      (most.saved
        ? (most.area === pick.area ? '' : most.area + ' has ') + most.saved + ' of your saved climbs'
        : reason)
    : !open.length
      ? 'No climbs match your filters in these areas.'
      : columns.every((c) => c.washedOut)
        ? 'No best bet. Rain or snow is likely in ' +
          (columns.length === 2 ? 'both' : 'all') +
          ' of these areas.'
        : ruledOut(open)
          ? 'No clear pick. ' + ruledOut(open)
          : open.some((c) => c.dates)
            ? 'No best bet, as these forecasts are for different weekends.'
            : open.some((c) => c.access?.restricted)
              ? 'No best bet. Check closures and permission for these areas first.'
              : 'No seasonal data to rank these areas.'
  const title = weekendTitle(main?.days)
  return { filters, omitted, columns, best, verdict, title, winner: pick?.area }
}
