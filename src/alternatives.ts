import { gradeBuckets } from './area.ts'
import { areas, groupBy, sandstone, type Climb } from './catalog.ts'
import {
  rainAdvice,
  rainWindow,
  precipitation,
  weekend,
  weekendDates,
  weekendChance,
  type Weather,
} from './forecast.ts'
import { distance } from './geo.ts'
import { land } from './season.ts'
import { comparisonFilters, filterClimbs, type View } from './view.ts'

function distribution(items: Climb[]) {
  const buckets = gradeBuckets(items).filter((b) => b.grade !== 'Ungraded')
  const total = buckets.reduce((sum, b) => sum + b.count, 0)
  return new Map(buckets.map((b) => [b.grade, b.count / total]))
}

// The share of the two grade charts in common, independent of collection size.
function similar(a: Map<string, number>, b: Map<string, number>) {
  let shared = 0
  for (const [grade, share] of a) shared += Math.min(share, b.get(grade) ?? 0)
  return shared >= 0.4
}

/**
 * A day's drive, in a straight line. Roads run about 30% longer, so 350 miles is some 455 to drive:
 * seven and a half hours at 60 mph.
 */
const dayDrive = 350 * 1609.344

export function alternatives(
  catalog: Climb[],
  view: View,
  shortlist: string[],
  { forecasts, fell, timing }: Weather,
) {
  const { filters } = comparisonFilters(view)
  const grade = !!(filters.grade || filters.q)
  const picks = new Map<
    string,
    { area: string; items: Climb[]; meters: number; dates: string; advice?: string }
  >()
  if (!forecasts) return picks
  const groups = groupBy(filterClimbs(catalog, filters), (c) => c.area).map(([area, items]) => {
    const days = forecasts[area] ?? []
    const pair = weekend(days)
    const chance = weekendChance(days)
    const { recent, forecast, incomplete } = rainWindow(
      days,
      fell[area],
      undefined,
      timing?.[area]?.last,
    )
    const wet = recent || (sandstone(area) && !!forecast) || pair.some(precipitation)
    const access = land[area]
    const dry =
      access?.manager &&
      !access.restricted &&
      !wet &&
      !incomplete &&
      Number.isFinite(fell[area]) &&
      chance != null &&
      chance < 20 &&
      pair.every((d) => d.rain! >= 0 && d.fell === 0)
    return {
      area,
      items,
      pair,
      wet,
      dry,
      center: areas[area]?.center,
      preferred: shortlist.includes(area),
      chart: grade ? new Map() : distribution(items),
    }
  })
  const candidates = groups.filter((g) => g.dry && g.center)
  for (const source of groups) {
    const { center, wet, pair } = source
    if (!wet || !center) continue
    const best = candidates
      .filter(
        (c) =>
          (!pair.length || pair[0].date === c.pair[0].date) && (grade || similar(source.chart, c.chart)),
      )
      .map((c) => ({ ...c, meters: distance(center, c.center!) }))
      .filter((c) => c.meters <= dayDrive)
      .sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.meters - b.meters)[0]
    if (best)
      picks.set(source.area, {
        area: best.area,
        items: best.items,
        meters: best.meters,
        dates: weekendDates(best.pair),
        advice:
          timing?.[best.area] &&
          rainAdvice(forecasts[best.area], fell[best.area], timing[best.area], false),
      })
  }
  return picks
}
