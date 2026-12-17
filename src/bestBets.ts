import { sandstone, type Climb } from './catalog.ts'
import { soaked, weekendChance, type Day } from './forecast.ts'
import { mapRegion } from './geo.ts'
import { inSeason, years } from './season.ts'

export type AreaSummary = {
  area: string
  items: Climb[]
  days?: Day[]
  fell: number
  todo: number
}

/** Out of 100. Conditions matter more than the size of a channel's collection. */
export function weekendScore(seasonal: boolean, wet: number, climbs: number, todo: number) {
  return (seasonal ? 40 : 0) + 40 * (1 - wet / 100) + Math.min(10, climbs / 5) + Math.min(10, 2 * todo)
}

export function bestBets(groups: AreaSummary[], month: number, region: string) {
  return groups
    .flatMap(({ area, items, days, fell, todo }) => {
      const year = years[area]
      if (!year || (sandstone(area) && soaked(fell))) return []
      if (region !== 'Regions' && region !== 'World' && !items.some((c) => mapRegion(c) === region))
        return []
      const seasonal = inSeason(area, month)
      const rain = weekendChance(days)
      const wet = rain ?? year.wet[month]
      return [
        {
          area,
          items,
          todo,
          seasonal,
          rain,
          wet,
          score: weekendScore(seasonal, wet, items.length, todo),
        },
      ]
    })
    .sort((a, b) => b.score - a.score || b.items.length - a.items.length || a.area.localeCompare(b.area))
    .slice(0, 3)
}
