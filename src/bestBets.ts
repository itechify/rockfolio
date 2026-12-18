import { sandstone, type Climb } from './catalog.ts'
import { rainWindow, weekendChance, type Day } from './forecast.ts'
import { inSeason, years } from './season.ts'

export type AreaSummary = {
  area: string
  items: Climb[]
  days?: Day[]
  fell: number
  saved: number
}

/** Out of 100. Conditions matter more than the size of a channel's collection. */
export function weekendScore(seasonal: boolean, wet: number, climbs: number, saved: number) {
  return (seasonal ? 40 : 0) + 40 * (1 - wet / 100) + Math.min(10, climbs / 5) + Math.min(10, 2 * saved)
}

/** More likely wet than dry on its wetter day. No season or number of saves makes that a best bet. */
export const washedOut = (days?: Day[]) => (weekendChance(days) ?? 0) >= 50

export function bestBets(groups: AreaSummary[], month: number) {
  return groups
    .flatMap(({ area, items, days, fell, saved }) => {
      const year = years[area]
      if (!year) return []
      if (sandstone(area)) {
        const { wet, incomplete } = rainWindow(days, fell)
        if (wet || incomplete || (days?.length && fell == null)) return []
      }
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
          wet,
          score: weekendScore(seasonal, wet, items.length, saved),
        },
      ]
    })
    .sort((a, b) => b.score - a.score || b.items.length - a.items.length || a.area.localeCompare(b.area))
    .slice(0, 3)
}
