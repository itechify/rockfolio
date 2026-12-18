import { sandstone, type Climb } from './catalog.ts'
import { precipitation, rainWindow, weekend, weekendChance, type Day } from './forecast.ts'
import { inSeason, land, years } from './season.ts'

export type AreaSummary = {
  area: string
  items: Climb[]
  days?: Day[]
  fell: number
  /** The day it last rained, of the three before today. */
  last?: string
  saved: number
}

/** Out of 100. Conditions matter more than the size of a channel's collection. */
export function weekendScore(seasonal: boolean, wet: number, climbs: number, saved: number) {
  return (seasonal ? 40 : 0) + 40 * (1 - wet / 100) + Math.min(10, climbs / 5) + Math.min(10, 2 * saved)
}

/** More likely wet than dry on its wetter day. No season or number of saves makes that a best bet. */
export const washedOut = (days?: Day[]) => (weekendChance(days) ?? 0) >= 50

type Conditions = Pick<AreaSummary, 'area' | 'days' | 'fell' | 'last'>
/** Sandstone that rain before or during the weekend can leave wet. */
export const damp = ({ area, days = [], fell, last }: Conditions) =>
  sandstone(area) && (rainWindow(days, fell, undefined, last).wet || weekend(days).some(precipitation))
/** The same, or sandstone whose forecast or recent rain isn't fully known. */
function mayBeWet({ area, days, fell, last }: Conditions) {
  if (!sandstone(area)) return false
  const { incomplete } = rainWindow(days, fell)
  return damp({ area, days, fell, last }) || incomplete || (!!days?.length && fell == null)
}
/** What the weather rules out here, for when that leaves no best bet. */
export function ruledOut(groups: Conditions[]) {
  const rain = groups.some((g) => washedOut(g.days))
  const rock = groups.some(mayBeWet)
  if (rain) return 'Rain or snow is likely' + (rock ? ', or sandstone may be wet.' : '.')
  return rock ? 'Sandstone may be wet. Give it time to dry.' : ''
}

export function bestBets(groups: AreaSummary[], month: number) {
  return groups
    .flatMap(({ area, items, days, fell, last, saved }) => {
      const year = years[area]
      if (!year || land[area]?.restricted || washedOut(days) || mayBeWet({ area, days, fell, last }))
        return []
      const seasonal = inSeason(area, month)
      const rain = weekendChance(days)
      const wet = rain ?? year.wet[month]
      return [
        {
          area,
          items,
          saved,
          seasonal,
          rain,
          /** A dry enough chance can still come with a rainy sky or some rain. */
          dry: rain !== undefined && !weekend(days!).some(precipitation),
          wet,
          score: weekendScore(seasonal, wet, items.length, saved),
        },
      ]
    })
    .sort((a, b) => b.score - a.score || b.items.length - a.items.length || a.area.localeCompare(b.area))
    .slice(0, 3)
}
