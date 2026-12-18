// When an area is usually pleasant to climb in, and what its land manager asks of visitors.
import { facts } from './catalog.ts'

/** Highs in °F and the share of days with rain or snow, January first. Elevation in meters. */
type Year = { elevation: number; high: number[]; wet: number[] }
export const years: Record<string, Year> = facts.climate as Record<string, Year>
type Access = {
  /** Who looks after the land, with their own page about it. */
  manager: string
  /** Closures or permission requirements rule out an automatic recommendation. */
  restricted?: boolean
  page?: string
  /** What the land manager asks of visitors. */
  need?: string
  /** The note is only for information: it names no pass, permit, reservation or closure that a day
   * visitor has to check before leaving. Any other note asks for that. */
  advice?: boolean
  requirement?: {
    document: string
    months?: number[]
    from?: string
    until?: string
    /** Named parking that it doesn't concern. Anywhere else it might. */
    elsewhere?: string[]
  }
}
export const land: Record<string, Access> = facts.access as Record<string, Access>

export const months = [
  ...['January', 'February', 'March', 'April', 'May', 'June', 'July'],
  ...['August', 'September', 'October', 'November', 'December'],
]
/** Cool enough for good friction, warm enough for bare hands, and dry on most days. */
const pleasant = ({ high, wet }: Year, month: number) =>
  high[month] >= 48 && high[month] <= 78 && wet[month] <= 45
export const inSeason = (area: string, month: number) => !!years[area] && pleasant(years[area], month)
export const seasonMonths = (year: Year) => months.map((_, month) => pleasant(year, month))
/** "Oct–Apr", "Mar–May and Sep–Nov", "All year" or nothing, as in the tropics. */
export function seasonName(year: Year) {
  const good = seasonMonths(year)
  if (good.filter(Boolean).length < 2) return ''
  if (!good.includes(false)) return 'All year'
  const short = (month: number) => months[month % 12].slice(0, 3)
  const runs: string[] = []
  // A season can run through the new year, so each one starts where the month before it is not good.
  for (let start = 0; start < 12; start++) {
    if (!good[start] || good[(start + 11) % 12]) continue
    let end = start
    while (good[(end + 1) % 12]) end++
    runs.push(short(start) + (end > start ? '–' + short(end) : ''))
  }
  return runs.join(', ').replace(/, ([^,]+)$/, ' and $1')
}
/** The season as a sentence of its own. */
export const bestTime = (season: string) =>
  season && (season === 'All year' ? 'Good all year' : 'Best ' + season)
