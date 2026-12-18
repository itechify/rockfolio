import {
  areas,
  catalogInfo,
  channel,
  channels,
  groupBy,
  nicknames,
  normalize,
  portfolios,
  regions,
  type Channel,
  type Climb,
} from './catalog.ts'
import { english } from './here.ts'
import { nameRank, pages, rankText, searchTest, suggest, tidy, wordsOf } from './view.ts'

// The catalog already indexes each climb's full search text. Keep its name separately for ranking.
export type Entry = { channel: Channel; climb: Climb }
function index(profiles: Channel[]) {
  return profiles
    .flatMap((profile) =>
      portfolios[profile.key].map((climb) => ({
        climb,
        channel: profile,
        name: rankText(climb.name),
      })),
    )
    .sort((a, b) => a.climb.rank - b.climb.rank)
}
const home = index([channel])
let rest: typeof home = []
let indexed: Channel[] | undefined
/** One list for as long as no other channel arrives, as its words are collected once. */
let everything: Climb[] = []
export const entryKey = (entry: Entry) => 'climb/' + entry.channel.key + '/' + entry.climb.id

/** From the directory built with the site, so other channels' areas show before their climbs load. */
const places = channels
  .flatMap((profile) =>
    Object.entries(catalogInfo[profile.key].areas).map(([label, count]) => {
      const region = areas[label]?.region ?? ''
      const detail = [regions[region] || region, areas[label]?.rock].filter(Boolean).join(' · ')
      return {
        channel: profile,
        label,
        detail,
        count,
        name: rankText(label),
        search: normalize([label, nicknames[label], region, detail].join(' ')),
      }
    }),
  )
  .sort((a, b) => Number(b.channel === channel) - Number(a.channel === channel) || b.count - a.count)

export function lookup(text: string, ready = channels, selected = '') {
  const query = tidy(text)
  const words = query ? wordsOf(query) : []
  const named = rankText(query)
  const test = searchTest(query)
  const byName = (a: { name: string }, b: { name: string }) =>
    nameRank(a.name, named) - nameRank(b.name, named)
  if (indexed !== ready) {
    indexed = ready
    rest = index(ready.filter((p) => p !== channel))
    everything = [...home, ...rest].map((entry) => entry.climb)
  }
  /** How many climbs match on each channel, by its key. */
  const totals: Record<string, number> = {}
  const find = (entries: typeof home, limit: number): Entry[] => {
    const matches = entries
      .filter(({ climb }) => test(climb))
      .sort((a, b) => byName(a, b) || (query ? Number(a.climb.chapter) - Number(b.climb.chapter) : 0))
    // Each channel's best match has a place, and the best of the rest fill up the others.
    const best = new Set<(typeof home)[number]>()
    for (const item of matches) {
      const { key } = item.channel
      if (!totals[key]) best.add(item)
      totals[key] = (totals[key] ?? 0) + 1
    }
    let room = limit - best.size
    const shown = matches.slice(0, limit * 2).filter((item) => best.has(item) || room-- > 0)
    for (const item of best) if (!shown.includes(item)) shown.push(item)
    // A later catalog can push the highlighted climb below the cutoff.
    if (selected && !shown.some((item) => entryKey(item) === selected)) {
      const keep = matches.find((item) => entryKey(item) === selected)
      if (keep) shown.push(keep)
    }
    return shown
  }
  const local = find(home, query ? 4 : 3)
  const other = find(rest, 5)
  const everyArea = places
    .filter((place) => words.every((word) => place.search.includes(word)))
    .sort(byName)
  const matchedAreas = everyArea.slice(0, query ? channels.length : 2)
  // A destination should open with Enter even if its name occurs in many video titles.
  const areaFirst = matchedAreas[0]?.name === named
  /** Channels that have a climb of this name, when this one only has others that match. */
  const rank = (entry?: Entry) => (query && entry ? nameRank(rankText(entry.climb.name), named) : 3)
  const namedElsewhere = new Set(
    Math.min(3, ...local.map(rank)) < 3
      ? []
      : other.filter((entry) => rank(entry) < 2).map((entry) => entry.channel.key),
  )
  const actionFirst = pages.some((page) => normalize(page) === query)
  /** Every climb and area found, listed or not. */
  const found = Object.values(totals).reduce((sum, n) => sum + n, everyArea.length)
  return {
    local,
    other,
    totals,
    found,
    places: matchedAreas,
    words,
    areaFirst,
    actionFirst,
    namedElsewhere,
  }
}

/** A nearby spelling that some channel has results for. Only for a search that found nothing. */
export const correct = (text: string) => suggest(text, everything)

// Making a formatter takes longer than the rest of a search, so each is made once, when first needed.
const formats = [
  { year: 'numeric' },
  { year: 'numeric', month: 'short' },
  { year: 'numeric', month: 'short', day: 'numeric' },
] as const
const formatters: Intl.DateTimeFormat[] = []

/**
 * When each of these was uploaded, for climbs that would otherwise look the same: the year, or as
 * much more of the date as it takes to tell them apart.
 */
export function uploadDates(entries: Entry[]) {
  const dates = new Map<string, string>()
  const alike = groupBy(entries, ({ channel: { key }, climb: c }) =>
    [key, c.name, c.area, c.grade, c.chapter && c.title].join('|'),
  )
  for (const [, group] of alike) {
    if (group.length < 2 || !group.every(({ climb }) => climb.date)) continue
    for (const [i, options] of formats.entries()) {
      const { format } = (formatters[i] ??= new Intl.DateTimeFormat(english, options))
      const labels = group.map(({ climb }) => format(new Date(climb.date + 'T12:00')))
      const told = new Set(labels).size
      // Even the full date can be the same for some of them.
      if (told < group.length && !('day' in options && told > 1)) continue
      group.forEach((entry, n) => dates.set(entryKey(entry), labels[n]))
      break
    }
  }
  return dates
}

/** Map a normalized match back to the original spelling, including accents and punctuation. */
export function highlights(label: string, words: string[]) {
  const text = normalize(label)
  if (!words.some((word) => text.includes(word))) return []
  const indices: number[] = []
  for (let i = 0; i < label.length; i++) if (/\s/.test(label[i]) || normalize(label[i])) indices.push(i)
  const ranges: [number, number][] = []
  for (let i = 0; i < text.length; i++) {
    const word = words.find((word) => word && text.startsWith(word, i))
    if (!word) continue
    ranges.push([indices[i], indices[i + word.length - 1] + 1])
    i += word.length - 1
  }
  return ranges
}
