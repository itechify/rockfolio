import videos from '../scripts/videos.json' with { type: 'json' }

import jaredVideos from '../scripts/jared.json' with { type: 'json' }
import { parseJaredTitle } from './jared.ts'

export type Point = [number, number]
type Area = { region: string; center: Point | null; group?: string; rock?: string }
export const channels = [
  {
    key: 'betabyj',
    name: 'Beta by J',
    handle: '@BetaByJ',
    url: 'https://www.youtube.com/@BetaByJ',
    avatar: './avatar.jpg',
  },
  {
    key: 'jaredsartini',
    name: 'Jared Sartini',
    handle: '@jaredsartini',
    url: 'https://www.youtube.com/@jaredsartini',
    avatar: './jared.jpg',
  },
]
export type Channel = (typeof channels)[number]
export const isUnnamed = (search: string) =>
  [...new URLSearchParams(search).keys()].every((key) => ['page', 'show', 'sort'].includes(key))
/**
 * The channel an address is about. The app's own address and the saved climbs on this device name
 * none, so they open the last one used. Any other address without a name is about the first.
 */
export function channelFor(search: string, hash: string, last: string | null) {
  const key =
    new URLSearchParams(search).get('channel')?.toLowerCase() ??
    (!hash && isUnnamed(search) ? last : null)
  return channels.find((c) => c.key === key) ?? channels[0]
}
const lastKey = 'rockfolio:channel'
function lastChannel() {
  // Back to an address without a name opens what was there.
  if (history.state?.channel) return history.state.channel
  try {
    return localStorage.getItem(lastKey)
  } catch {
    return null
  }
}
export const channel = globalThis.document
  ? channelFor(location.search, location.hash, lastChannel())
  : channels[0]
export function rememberChannel() {
  try {
    localStorage.setItem(lastKey, channel.key)
  } catch {
    /* The app's own address goes on opening the first channel. */
  }
}
export const areas: Record<string, Area> = {
  Idyllwild: { region: 'CA', center: [-116.7225, 33.7441], group: 'Idyllwild', rock: 'Granite' },
  'Jupiter Boulders': {
    region: 'CA',
    center: [-116.60047, 33.87616],
    group: 'Idyllwild',
    rock: 'Granite',
  },
  Tahquitz: { region: 'CA', center: [-116.68322, 33.76025], group: 'Idyllwild', rock: 'Granite' },
  'Old Castle': { region: 'CA', center: [-117.1243, 33.25208], group: 'San Diego', rock: 'Granite' },
  'Calavera Lake': {
    region: 'CA',
    center: [-117.28366, 33.16546],
    group: 'San Diego',
    rock: 'Volcanic',
  },
  'San Diego': { region: 'CA', center: [-117.13, 32.85], group: 'San Diego' },
  'Cedar Creek Falls': { region: 'CA', center: [-116.731, 32.987], group: 'San Diego', rock: 'Granite' },
  'Mission Gorge': { region: 'CA', center: [-117.05258, 32.82394], group: 'San Diego', rock: 'Granite' },
  'Rancho Penasquitos': {
    region: 'CA',
    center: [-117.145, 32.938],
    group: 'San Diego',
    rock: 'Volcanic',
  },
  Descanso: { region: 'CA', center: [-116.63389, 32.84117], group: 'San Diego', rock: 'Granite' },
  'McCain Valley': { region: 'CA', center: [-116.26, 32.7], group: 'San Diego', rock: 'Granite' },
  'Valley of the Moon': {
    region: 'CA',
    center: [-116.0788, 32.631],
    group: 'San Diego',
    rock: 'Granite',
  },
  'Glorietta Canyon': { region: 'CA', center: [-116.38683, 33.18462], group: 'Anza-Borrego' },
  'San Felipe Creek': { region: 'CA', center: [-116.43671, 33.11756], group: 'Anza-Borrego' },
  'Anza Borrego': { region: 'CA', center: [-116.435, 33.28], group: 'Anza-Borrego' },
  Brickyard: { region: 'CA', center: [-119.86126, 34.498], group: 'Santa Barbara', rock: 'Sandstone' },
  'Painted Boulders': {
    region: 'CA',
    center: [-119.7894, 34.4992],
    group: 'Santa Barbara',
    rock: 'Sandstone',
  },
  'Mt. Baldy': { region: 'CA', center: [-117.65, 34.22], group: 'LA Basin', rock: 'Granite' },
  'Horse Flats': { region: 'CA', center: [-118.01061, 34.34216], group: 'LA Basin', rock: 'Granite' },
  'Malibu Creek': { region: 'CA', center: [-118.73074, 34.09573], group: 'LA Basin', rock: 'Volcanic' },
  'Corona Del Mar': {
    region: 'CA',
    center: [-117.87766, 33.59439],
    group: 'LA Basin',
    rock: 'Sandstone',
  },
  'Big Bear': { region: 'CA', center: [-116.91, 34.233], group: 'Big Bear', rock: 'Granite' },
  'Holcomb Valley': { region: 'CA', center: [-116.87995, 34.31063], group: 'Big Bear', rock: 'Granite' },
  'Castle Rock': { region: 'CA', center: [-122.119, 37.23], rock: 'Sandstone' },
  'Cottonwood Lakes': {
    region: 'CA',
    center: [-118.215, 36.493],
    group: 'High Sierra',
    rock: 'Granite',
  },
  'South Fork Lakes': { region: 'CA', center: [-118.23, 36.47], group: 'High Sierra' },
  'Whitney Portal': { region: 'CA', center: [-118.236, 36.588], group: 'High Sierra', rock: 'Granite' },
  'Sequoia National Park': {
    region: 'CA',
    center: [-118.62, 36.56],
    group: 'High Sierra',
    rock: 'Granite',
  },
  'Piute Lake': { region: 'CA', center: [-118.73, 37.23], group: 'High Sierra', rock: 'Granite' },
  'June Lake': {
    region: 'CA',
    center: [-119.08, 37.78],
    group: 'Yosemite',
    rock: 'Volcanic tuff and granite',
  },
  Tuolumne: { region: 'CA', center: [-119.441, 37.853], group: 'Yosemite', rock: 'Granite' },
  'Yosemite Valley': { region: 'CA', center: [-119.599, 37.738], group: 'Yosemite', rock: 'Granite' },
  Truckee: { region: 'CA', center: [-120.18, 39.33], group: 'Lake Tahoe', rock: 'Granite' },
  'Snowshed Boulders': {
    region: 'CA',
    center: [-120.31832, 39.31607],
    group: 'Lake Tahoe',
    rock: 'Granite',
  },
  'Rainbow Boulders': {
    region: 'CA',
    center: [-120.51601, 39.30929],
    group: 'Lake Tahoe',
    rock: 'Granite',
  },
  'Lake Tahoe': { region: 'CA', center: [-120.055, 39.08], group: 'Lake Tahoe', rock: 'Granite' },
  'Zion National Park': {
    region: 'UT',
    center: [-112.974, 37.23],
    group: 'Southern Utah',
    rock: 'Sandstone',
  },
  'Pioneer Park': {
    region: 'UT',
    center: [-113.578, 37.116],
    group: 'Southern Utah',
    rock: 'Sandstone',
  },
  'Priest Draw': { region: 'AZ', center: [-111.601, 35.0819], rock: 'Limestone' },
  'Waimea Bay': { region: 'HI', center: [-158.066, 21.64] },
  'Satellite Boulders': { region: 'CO', center: [-105.29029, 39.9895], rock: 'Sandstone' },
  'Estes Park': { region: 'CO', center: [-105.57, 40.37], rock: 'Granite' },
  'Stone Fort': { region: 'TN', center: [-85.22003, 35.24899], rock: 'Sandstone' },
  'Mount Yonah': { region: 'GA', center: [-83.7232, 34.6373], rock: 'Granite' },
  'Currahee Mountain': { region: 'GA', center: [-83.3759, 34.5294], rock: 'Granite' },
  'Cherokee Bluffs': { region: 'GA', center: [-83.9126, 34.13638], rock: 'Granite' },
  'Horse Pens 40': { region: 'AL', center: [-86.30839, 33.92134], rock: 'Sandstone' },
  'Big Rock': { region: 'SC', center: [-82.78961, 34.95643], rock: 'Granite' },
  Bishop: { region: 'CA', center: [-118.47, 37.38], rock: 'Granite and volcanic tuff' },
  'Joshua Tree': { region: 'CA', center: [-116.18, 34.03], rock: 'Granite' },
  'Black Mountain': { region: 'CA', center: [-116.754, 33.824], group: 'Idyllwild', rock: 'Granite' },
  Tramway: { region: 'CA', center: [-116.65, 33.815], group: 'Idyllwild', rock: 'Granite' },
  'Humber Park': { region: 'CA', center: [-116.6867, 33.7653], group: 'Idyllwild', rock: 'Granite' },
  'Culp Valley': { region: 'CA', center: [-116.456, 33.217], group: 'Anza-Borrego', rock: 'Granite' },
  'Blair Valley': { region: 'CA', center: [-116.398, 33.035], group: 'Anza-Borrego', rock: 'Granite' },
  'Bear Ridge': { region: 'CA', center: [-117.01253, 33.19948], group: 'San Diego' },
  'Mt. Woodson': { region: 'CA', center: [-116.967, 33.006], group: 'San Diego', rock: 'Granite' },
  Santee: { region: 'CA', center: [-117.024, 32.851], group: 'San Diego', rock: 'Granite' },
  'Lake Ramona': { region: 'CA', center: [-116.996, 33.031], group: 'San Diego' },
  'Mesa Rim Mission Valley': { region: 'CA', center: [-117.16, 32.763], group: 'San Diego' },
  'Red Rock': { region: 'NV', center: [-115.427, 36.156], rock: 'Sandstone' },
  "Moe's Valley": { region: 'UT', center: [-113.63, 37.067], rock: 'Sandstone' },
  Squamish: { region: 'BC', center: [-123.14, 49.687], rock: 'Granite' },
  'North Bend': { region: 'WA', center: [-121.5065, 47.542], rock: 'Volcanic' },
  Index: { region: 'WA', center: [-121.559, 47.823], rock: 'Granite' },
  Sintra: { region: 'Portugal', center: [-9.427819, 38.777072], rock: 'Granite' },
  Albarracín: { region: 'Spain', center: [-1.4, 40.385], rock: 'Sandstone' },
  MoonBoard: { region: '2024 Benchmarks', center: null },
}
/** What climbers type instead of the full name. */
const nicknames: Record<string, string> = {
  'Joshua Tree': 'jtree josh',
  'Horse Pens 40': 'hp40 hp 40 horsepens',
  'Stone Fort': 'little rock city lrc chattanooga',
  'Black Mountain': 'black mtn blackmtn',
  'Mt. Woodson': 'mount woodson mtn woodson',
  'Mount Yonah': 'mt yonah',
  "Moe's Valley": 'moes st george',
  'Red Rock': 'red rocks las vegas',
  Tramway: 'palm springs san jacinto',
  'Priest Draw': 'flagstaff',
}
export const regions: Record<string, string> = {
  CA: 'California',
  BC: 'British Columbia',
  NV: 'Nevada',
  UT: 'Utah',
  WA: 'Washington',
  AZ: 'Arizona',
  TN: 'Tennessee',
  HI: 'Hawaii',
  CO: 'Colorado',
  SC: 'South Carolina',
  GA: 'Georgia',
  AL: 'Alabama',
}
// Vertical framing for portrait Shorts in the list and on map markers.
const framing: Record<string, number> = {
  '2u9bdmhLBkg': 24,
  MDbROa1HTHY: 77,
  C_S9WBUdFgg: 22,
  'o2rO_Xt-Yj0': 77,
  QC47g2QT08c: 26,
  JevxefOyzNc: 23,
  qOQTDIcdLO8: 36,
  '74nMim8SmOM': 42,
  NGwaMvVSyHs: 53,
  LGYBrVtDCKQ: 55,
  EwSekOSgcEE: 33,
}
const featured = [
  'NGwaMvVSyHs',
  '2u9bdmhLBkg',
  'MDbROa1HTHY',
  'C_S9WBUdFgg',
  'o2rO_Xt-Yj0',
  'QC47g2QT08c',
  'JevxefOyzNc',
  'qOQTDIcdLO8',
  '74nMim8SmOM',
  'EwSekOSgcEE',
]
export const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .trim()
export function parseTitle(title: string) {
  const match = title.match(/^(.+?)\s*\(((?:V|5\.|\d[a-c])[^)]+)\)(.*?)\s*(?: - |\|)\s*(.+)$/i)
  if (!match) return null
  const [, raw, grade, info, place] = match
  const name = raw.replace('➡️', '').trim()
  const area = place.includes('MoonBoard') ? 'MoonBoard' : place.split(',')[0].trim()
  const sector = place.match(/\((.+?)\)/)?.[1] ?? ''
  const rating = info.includes('🌟') ? 4 : Math.min(3, info.split('⭐').length - 1)
  const type =
    area === 'MoonBoard'
      ? 'MoonBoard'
      : area.startsWith('Mesa Rim')
        ? 'Gym'
        : grade.startsWith('5.')
          ? 'Route'
          : 'Boulder'
  return { name, grade, rating, area, sector, type }
}
/** Guides file some names as "Cave Area, The" and blank out a few. */
const cragName = (crag = '') =>
  /^\[redacted\]$/i.test(crag) ? '' : crag.replace(/^(.+), (The|A|An)$/, '$2 $1').replace(/\s+/g, ' ')
export function guideName(guide: string) {
  if (guide.includes('openbeta.io')) return 'OpenBeta'
  if (guide.includes('mountainproject')) return 'Mountain Project'
  return guide.includes('kaya') ? 'KAYA' : 'theCrag'
}
export type Video = {
  id: string
  title: string
  seconds: number
  short: boolean
  featured?: number
  details?: Detail[]
  date?: string
  /** Climbs inside a longer video, in order. Their place in this list is part of their links. */
  chapters?: Chapter[]
}
type Detail = {
  /** Another spelling, such as the guide's. */
  aka?: string
  guide?: string
  /** A guide page for the same boulder, where the climb has none of its own. */
  near?: string
  grade?: string
  /** Part of the area, such as a canyon or campground. A sector in the title comes first. */
  sector?: string
  crag?: string
  rating?: number
  point?: number[] | null
  creatorPoint?: boolean
  creatorGrade?: boolean
  /** The other channel, when the grade comes from its video of the same climb. */
  gradeFrom?: string
}
type Chapter = Detail & { name: string; start: number }
type Parsed = {
  area: string
  name: string
  grade: string
  sector: string
  type: string
  rating: number | null
}
export function gradeFilters(grade: string) {
  if (!grade) return ['Ungraded']
  if (grade.includes(', ')) return grade.split(', ')
  if (grade === '6b+') return [grade]
  if (/^V-easy$/i.test(grade)) return ['V-Easy']
  const match = grade.match(/V(\d+)(?:[/-](\d+))?/)
  if (match)
    return match
      .slice(1)
      .filter(Boolean)
      .map((n) => 'V' + n)
  return [grade.replace(/[+-]$/, '')]
}
// One scale for sorting. Routes sit beside boulder grades of similar difficulty: 5.10 starts near V0.
const ydsStart: Record<number, [number, number]> = {
  10: [0, 0.25],
  11: [1.5, 0.5],
  12: [4, 0.75],
  13: [7, 0.75],
  14: [10, 1],
  15: [14, 1],
}
export function difficulty(grade: string) {
  if (grade === '6b+') return 4
  if (/^V-easy$/i.test(grade)) return -1
  const route = grade.match(/^5\.(\d+)([a-d])?(?:\/([a-d]))?/)
  if (route) {
    const number = Number(route[1])
    if (number < 10) return (number - 10) / 2
    const [start, step] = ydsStart[number] ?? ydsStart[15]
    const letters = route.slice(2).filter(Boolean)
    const steps = letters.map((l) => 'abcd'.indexOf(l))
    return start + step * (steps.length ? steps.reduce((a, b) => a + b, 0) / steps.length : 1)
  }
  const numbers = gradeFilters(grade)
    .filter((g) => /^V\d+$/.test(g))
    .map((g) => Number(g.slice(1)))
  if (!numbers.length) return null
  const shade = /\d\+/.test(grade) ? 0.25 : /\d-(?!\d)/.test(grade) ? -0.25 : 0
  return numbers.reduce((a, b) => a + b, 0) / numbers.length + shade
}
/** Below any upload's place in the channel, so that hand-picked climbs open the list. */
const picked = -1000
function makeClimb(
  video: Video,
  parsed: Parsed,
  details: Detail,
  /** Order among climbs of the same quality. */
  turn: number,
  position: number,
  part = 0,
  split = false,
  /** Where a climb inside a longer video begins and ends. */
  clip?: [number, number],
) {
  const grade = parsed.grade || details.grade || ''
  const rating = parsed.rating ?? details.rating ?? null
  const filters = gradeFilters(grade)
  const { area } = parsed
  const sector = parsed.sector || details.sector || ''
  const crag = cragName(details.crag)
  const { region, center, group, rock } = areas[area] ?? { region: '', center: null }
  const point = (details.point as Point | null) ?? center
  // After the hand-picked ones, the best rated. Among the rest, those that can be looked up and found.
  const tier = 5 - (rating ? rating + 1 : grade && details.point ? 1 : 0)
  const country = region === 'BC' ? 'Canada' : regions[region] ? 'United States USA' : region
  const search = normalize(
    [
      split ? parsed.name : video.title,
      crag,
      parsed.name,
      details.aka,
      grade,
      area,
      nicknames[area],
      sector,
      region,
      regions[region],
      country,
      parsed.type,
      group,
      rock,
      rating === 4 ? 'classic' : rating === null ? 'unrated' : '',
    ].join(' '),
  )
  return {
    ...parsed,
    sector,
    grade,
    rating,
    difficulty: difficulty(grade),
    filters,
    position,
    id: video.id + (part ? '~' + (part + 1) : ''),
    videoId: video.id,
    title: video.title,
    short: video.short,
    date: video.date ?? '',
    seconds: video.seconds,
    start: clip?.[0] ?? 0,
    length: clip ? clip[1] - clip[0] : video.seconds,
    chapter: !!clip,
    aka: details.aka ?? '',
    guide: details.guide ?? '',
    near: details.near ?? '',
    crag,
    creatorPoint: !!details.creatorPoint,
    /** Where the grade comes from when it isn't in the video title. */
    gradeFrom:
      parsed.grade || !details.grade || details.creatorGrade
        ? ''
        : (details.gradeFrom ?? guideName(details.guide ?? '')),
    crop: '50% ' + (framing[video.id] ?? 47) + '%',
    region,
    point,
    group,
    search,
    precise: !!details.point,
    rank: turn < 0 ? turn : tier * 10000 + turn,
    thumb: './thumbs/' + video.id + '.webp',
    small: './small/' + video.id + '.webp',
  }
}

const newest = [...videos].sort((a, b) => b.date.localeCompare(a.date))
const beta = videos.map((video, index) => {
  const parsed = parseTitle(video.title)
  if (!parsed) throw new Error('Review video title: ' + video.title)
  const pick = featured.indexOf(video.id)
  return makeClimb(video, parsed, video, pick < 0 ? index : picked + pick, newest.indexOf(video))
})
export function jaredCatalog(uploads: Video[]) {
  const list = uploads.flatMap((video, index) => {
    const parts = parseJaredTitle(video.title)
    if (!parts.length) throw new Error('Review video title: ' + video.title)
    const whole = parts.map((p, i) =>
      makeClimb(
        video,
        p,
        video.details?.[i] ?? {},
        video.featured === undefined ? index : picked + video.featured,
        index,
        i,
        parts.length > 1,
      ),
    )
    const chapters = (video.chapters ?? []).map((c, i, all) => {
      const { area, sector } = parts[0]
      const parsed = { area, sector, name: c.name, grade: '', rating: null, type: 'Boulder' }
      const clip: [number, number] = [c.start, all[i + 1]?.start ?? video.seconds]
      return makeClimb(video, parsed, c, uploads.length + index, index, parts.length + i, true, clip)
    })
    return [...whole, ...chapters]
  })
  // A video has one photograph, so Featured shows every video once before any other climb in it.
  const shown = new Set<string>()
  for (const c of [...list].sort((a, b) => a.rank - b.rank)) {
    if (shown.has(c.videoId)) c.rank += 60000
    shown.add(c.videoId)
  }
  return list
}
export const portfolios: Record<string, typeof beta> = {
  betabyj: beta,
  jaredsartini: jaredCatalog(jaredVideos),
}
export const climbs = portfolios[channel.key]
export type Climb = (typeof climbs)[number]
/** A longer video has one photograph, which may show any of its climbs. */
export const photoAlt = (c: Climb) => (c.chapter ? 'From ' + c.title : 'Climbing ' + c.name)
export const locationName = (c: Climb) => [c.area, c.region].filter(Boolean).join(', ')
/** "Power Windows V6 · Tramway, CA" */
export const heading = (c: Climb) =>
  [c.name, c.grade].filter(Boolean).join(' ') + ' · ' + locationName(c)
/** An area name as it appears in addresses. */
export const slug = (area: string) =>
  normalize(area)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
export const ratingName = (n: number | null) =>
  n === null ? 'Unrated' : ['No stars', '1 star', '2 stars', '3 stars', 'Classic'][n]
type Beta = { channel: Channel; climb: Climb }
/** What two channels or a guide would agree on: "The Swedge" and "Swedge", or "Up Dog" and "Updog". */
export const bareName = ({ name, aka }: { name: string; aka?: string }) =>
  normalize((aka || name).replace(/\s*\((?:two betas|alt\. angle|2nd view)\)/i, ''))
    .replace(/^the /, '')
    .replace(/[\s-]/g, '')
function sameName(c: Climb) {
  // Humber Park is the trailhead above Idyllwild, and the channels file its boulders differently.
  const area = c.area === 'Humber Park' ? 'Idyllwild' : c.area
  return area + '|' + bareName(c)
}
/** Look up the same climb on the other channels. Prefer guide IDs over normalized names. */
export function betaBeyond(home: Channel) {
  const byRoute = new Map<string, Beta>()
  const byName = new Map<string, Beta>()
  for (const profile of channels) {
    if (profile === home) continue
    // A video of its own is a better match than a moment in a longer one.
    const list = portfolios[profile.key]
    for (const climb of [...list.filter((c) => !c.chapter), ...list.filter((c) => c.chapter)]) {
      const entry = { channel: profile, climb }
      const name = sameName(climb)
      const route = climb.area + '|' + climb.guide
      if (climb.guide.includes('/route/') && !byRoute.has(route)) byRoute.set(route, entry)
      if (!/^unnamed|^unknown/i.test(climb.name) && !byName.has(name)) byName.set(name, entry)
    }
  }
  return (current: Climb) =>
    byRoute.get(current.area + '|' + current.guide) ?? byName.get(sameName(current)) ?? null
}
export const otherBeta = betaBeyond(channel)
const byVideo = groupBy(
  climbs.filter((c) => c.chapter),
  (c) => c.videoId,
)
/** Climbs found inside the same longer video, in the order they appear. */
export const chaptersOf = (c: Climb) => byVideo.find(([id]) => id === c.videoId)?.[1] ?? []
export const duration = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
export function groupBy<T>(list: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of list) {
    const id = key(item)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(item)
  }
  return [...groups.entries()]
}

/** Weaker for days after rain, even once it feels dry. */
export const sandstone = (area: string) => /sandstone/i.test(areas[area]?.rock ?? '')
export function areaInfo(items: Climb[]) {
  const classics = items.filter((c) => c.rating === 4).length
  const grades = items
    .filter((c) => c.type === 'Boulder')
    .flatMap((c) => c.filters)
    .flatMap((g) => (g === 'V-Easy' ? [-1] : /^V\d+$/.test(g) ? [Number(g.slice(1))] : []))
  const low = Math.min(...grades),
    high = Math.max(...grades)
  const range = grades.length
    ? (low === -1 ? 'V-Easy' : 'V' + low) + (low === high ? '' : '–V' + high)
    : ''
  return { range, classics }
}
