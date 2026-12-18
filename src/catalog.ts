import { directory, load, loadIds, type Directory, type Facts, type Partner } from './uploads.ts'
import { parseAlexTitle } from './alex.ts'
import { parseBaileyTitle } from './bailey.ts'
import { parseGemsTitle } from './gems.ts'
import { american } from './grades.ts'
import { parseJaredTitle } from './jared.ts'
import { channel, channels, type Channel } from './channels.ts'
import sectors from './sectors.json' with { type: 'json' }
export { channel, channels, type Channel, isUnnamed, rememberChannel } from './channels.ts'

export type Point = [number, number]
type Area = { region: string; center: Point | null; group?: string; rock?: string }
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
  'Lake Tahoe': { region: 'CA', center: [-120.0, 38.86], group: 'Lake Tahoe', rock: 'Granite' },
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
  'Priest Draw': { region: 'AZ', center: [-111.601, 35.0819], group: 'Flagstaff', rock: 'Limestone' },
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
  'MoonBoard 2016': { region: '', center: null },
  'Mount Rubidoux': {
    region: 'CA',
    center: [-117.39268, 33.98421],
    group: 'Riverside',
    rock: 'Quartz monzonite',
  },
  Riverside: { region: 'CA', center: [-117.3962, 33.9534], group: 'Riverside' },
  'Juniper Flats': { region: 'CA', center: [-117.13635, 33.78368], group: 'Riverside' },
  'Simpson Park': { region: 'CA', center: [-116.91982, 33.70353], group: 'Riverside' },
  'Lake Perris': { region: 'CA', center: [-117.17265, 33.83803], group: 'Riverside', rock: 'Granite' },
  'Snow Valley': { region: 'CA', center: [-117.05504, 34.22007], group: 'Big Bear' },
  'New Jack City': { region: 'CA', center: [-116.9853, 34.66666], rock: 'Volcanic' },
  'Spy Mountain': { region: 'CA', center: [-116.39807, 34.33083], rock: 'Granite' },
  'Stoney Point': { region: 'CA', center: [-118.60396, 34.27066], group: 'LA Basin', rock: 'Sandstone' },
  'Purple Stones': {
    region: 'CA',
    center: [-118.59162, 34.07691],
    group: 'LA Basin',
    rock: 'Sandstone',
  },
  'Malibu Tunnels': {
    region: 'CA',
    center: [-118.70419, 34.07393],
    group: 'LA Basin',
    rock: 'Sandstone',
  },
  'The Temporals': { region: 'CA', center: [-118.93271, 34.06552], group: 'LA Basin' },
  'Pine Mountain': { region: 'CA', center: [-119.31619, 34.6391], rock: 'Sandstone' },
  'Skofield Park': {
    region: 'CA',
    center: [-119.6949, 34.45606],
    group: 'Santa Barbara',
    rock: 'Sandstone',
  },
  'Deerhorn Valley': { region: 'CA', center: [-116.76, 32.69], group: 'San Diego', rock: 'Granite' },
  'Suicide Rock': { region: 'CA', center: [-116.6958, 33.77072], group: 'Idyllwild', rock: 'Granite' },
  'The Needles': {
    region: 'CA',
    center: [-118.48474, 36.10945],
    group: 'Southern Sierra',
    rock: 'Granite',
  },
  'Dome Rock': {
    region: 'CA',
    center: [-118.52882, 36.06681],
    group: 'Southern Sierra',
    rock: 'Granite',
  },
  'Owens River Gorge': {
    region: 'CA',
    center: [-118.57067, 37.5151],
    group: 'Eastern Sierra',
    rock: 'Volcanic tuff',
  },
  'Mammoth Lakes': {
    region: 'CA',
    center: [-118.9455, 37.62273],
    group: 'Eastern Sierra',
    rock: 'Granite and volcanic',
  },
  'Rock Creek': {
    region: 'CA',
    center: [-118.7147, 37.5103],
    group: 'Eastern Sierra',
    rock: 'Granite',
  },
  'Crystal Ridge': { region: 'CA', center: [-118.16043, 36.94032], group: 'Eastern Sierra' },
  'Saline Valley': { region: 'CA', center: [-117.8, 36.75] },
  'Smith Rock': {
    region: 'OR',
    center: [-121.13926, 44.3689],
    group: 'Central Oregon',
    rock: 'Volcanic tuff and basalt',
  },
  'The Depot': { region: 'OR', center: [-121.33324, 44.03134], group: 'Central Oregon' },
  'Meadow Camp': {
    region: 'OR',
    center: [-121.37788, 44.00144],
    group: 'Central Oregon',
    rock: 'Basalt',
  },
  Leavenworth: { region: 'WA', center: [-120.72751, 47.54189], rock: 'Granite' },
  Vantage: { region: 'WA', center: [-119.96847, 47.02471], rock: 'Basalt' },
  'Gold Bar': { region: 'WA', center: [-121.61213, 47.84341], rock: 'Granite' },
  'Little Cottonwood Canyon': { region: 'UT', center: [-111.74972, 40.57259], rock: 'Granite' },
  "Joe's Valley": { region: 'UT', center: [-111.18539, 39.31017], rock: 'Sandstone' },
  'Big Bend': { region: 'UT', center: [-109.48425, 38.65074], group: 'Moab', rock: 'Sandstone' },
  Canyonlands: { region: 'UT', center: [-109.91068, 38.47554], group: 'Moab', rock: 'Sandstone' },
  Flagstaff: { region: 'AZ', center: [-111.6287, 35.2191], group: 'Flagstaff', rock: 'Volcanic' },
  'Kelly Canyon': {
    region: 'AZ',
    center: [-111.69776, 35.06585],
    group: 'Flagstaff',
    rock: 'Sandstone',
  },
  'Horsetooth Reservoir': { region: 'CO', center: [-105.15633, 40.56326], rock: 'Sandstone' },
  Morrison: { region: 'CO', center: [-105.18671, 39.6529], rock: 'Sandstone' },
  Evergreen: { region: 'CO', center: [-105.3496, 39.62613], rock: 'Granite' },
  'Dynamite Shacks': { region: 'CO', center: [-108.6067, 39.05019] },
  'Electric Hills': { region: 'CO', center: [-107.98632, 38.41759] },
  'Fremont Canyon': { region: 'WY', center: [-106.80601, 42.47678], rock: 'Granite' },
  'Devils Tower': { region: 'WY', center: [-104.71571, 44.59047], rock: 'Phonolite' },
  'The Gunks': { region: 'NY', center: [-74.18354, 41.74113], rock: 'Conglomerate' },
  'McKenzie Pond': {
    region: 'NY',
    center: [-74.09669, 44.30822],
    group: 'Adirondacks',
    rock: 'Granite',
  },
  'Crane Mountain': { region: 'NY', center: [-73.96352, 43.54016], group: 'Adirondacks' },
  'Snowy Mountain': {
    region: 'NY',
    center: [-74.33472, 43.7012],
    group: 'Adirondacks',
    rock: 'Anorthosite',
  },
  'Lincoln Woods': { region: 'RI', center: [-71.43341, 41.89838], rock: 'Granite' },
  'Virgin Gorda': { region: 'British Virgin Islands', center: [-64.4454, 18.42937], rock: 'Granite' },
  Fontainebleau: { region: 'France', center: [2.60038, 48.40969], rock: 'Sandstone' },
  'Val Masino': { region: 'Italy', center: [9.6397, 46.2191], rock: 'Granite' },
  Brione: { region: 'Switzerland', center: [8.79, 46.29], rock: 'Gneiss' },
  Rocklands: { region: 'South Africa', center: [19.06897, -32.09379], rock: 'Sandstone' },
  'Indian Flats': { region: 'CA', center: [-116.66098, 33.34944], group: 'San Diego', rock: 'Granite' },
  'Echo Cliffs': { region: 'CA', center: [-118.92602, 34.12534], group: 'LA Basin', rock: 'Volcanic' },
  "Lizard's Mouth": {
    region: 'CA',
    center: [-119.8665, 34.5024],
    group: 'Santa Barbara',
    rock: 'Sandstone',
  },
  'Flagstaff Mountain': { region: 'CO', center: [-105.29477, 40.00272], rock: 'Sandstone' },
  'Clear Creek Canyon': { region: 'CO', center: [-105.3413, 39.741], rock: 'Gneiss' },
}
/** What climbers type instead of the full name. */
export const nicknames: Record<string, string> = {
  'Joshua Tree': 'jtree j-tree josh',
  'Horse Pens 40': 'hp40 hp 40 horsepens',
  'Stone Fort': 'little rock city lrc chattanooga',
  'Black Mountain': 'black mtn blackmtn',
  'Mt. Woodson': 'mount woodson mtn woodson',
  'Mount Yonah': 'mt yonah',
  'Mount Rubidoux': 'mt rubidoux',
  'Mt. Baldy': 'mount baldy',
  'Little Cottonwood Canyon': 'lcc',
  Rocklands: 'cederberg pakhuis',
  'Indian Flats': 'ataxam mamtaash warner springs',
  'Echo Cliffs': 'circle x malibu',
  'Clear Creek Canyon': 'ccc golden',
  "Moe's Valley": 'moes st george',
  'Red Rock': 'red rocks las vegas canyon',
  Tramway: 'palm springs san jacinto',
  'Priest Draw': 'flagstaff',
}
/** What climbers call part of an area, which takes in sectors with names of their own. */
const parts: [area: string, sector: RegExp, names: string][] = [
  [
    'Bishop',
    /buttermilk|peabody|dale's west|cave area|checkerboard|pollen/i,
    'buttermilk country buttermilks',
  ],
  ['Bishop', /happ|slow dance|tom peter|savannah|serengeti|west rim/i, 'happy boulders happies'],
  ['Bishop', /^sad|kindergarten/i, 'sad boulders sads'],
  ['Bishop', /^(happ|sad)/i, 'volcanic tablelands'],
  ['Bishop', /^druid/i, 'druids'],
  ['Red Rock', /kraft/i, 'kraft boulders'],
]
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
  OR: 'Oregon',
  WY: 'Wyoming',
  NY: 'New York',
  RI: 'Rhode Island',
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
/** What a search looks through, where "&" and "and" are the same. */
export const searchText = (value: string) => normalize(value).replaceAll('&', 'and')
/** Only the letters and digits, for names that are typed as one word. */
export const solid = (text: string) => text.replace(/[^\p{L}\d]/gu, '')
/** Each of these names as one word, with a space before it. */
export const joinNames = (names: string[]) =>
  names.map((name) => name && ' ' + solid(searchText(name))).join('')
export function parseTitle(title: string) {
  const match = title.match(/^(.+?)\s*\(((?:V|5\.|\d[a-c])[^)]+)\)(.*?)\s*(?: - |\|)\s*(.+)$/i)
  if (!match) return null
  const [, raw, grade, info, place] = match
  const name = raw.replace('➡️', '').replaceAll('’', "'").trim()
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
  if (guide.includes('boolder')) return 'Boolder'
  if (guide.includes('bleau.info')) return 'Bleau.info'
  if (guide.includes('madboulder')) return 'MadBoulder'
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
  /** Where it is, when the title names a wider area or none. */
  area?: string
  /** Another spelling, such as the guide's. */
  aka?: string
  /** Routes look like boulders in titles without a grade. */
  type?: string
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
  /** When it begins, in a video of several climbs. */
  start?: number
  /** Nobody is known to have climbed it before. */
  first?: boolean
}
/** Without a start, it is somewhere in the video. */
type Chapter = Detail & { name: string }
export type Parsed = {
  area: string
  name: string
  grade: string
  sector: string
  type: string
  rating: number | null
  /** A second name in the title. */
  aka?: string
  first?: boolean
}
/** What the grade filter lists a climb under. Fontainebleau's grades go with their V grades. */
export function gradeFilters(title: string): string[] {
  if (!title) return ['Ungraded']
  const grade = american(title) || title
  if (grade.includes(', ')) return grade.split(', ')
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
  if (gradeFilters(grade)[0] === 'V-Easy') return -1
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
/** Thousands of climbs share a few dozen grades. Read each once while the catalog loads. */
const readGrades = new Map<string, { filters: string[]; difficulty: number | null }>()
function readGrade(grade: string) {
  let read = readGrades.get(grade)
  if (!read) {
    read = { filters: gradeFilters(grade), difficulty: difficulty(grade) }
    readGrades.set(grade, read)
  }
  return read
}
function makeClimb(
  video: Video,
  parsed: Parsed,
  details: Detail,
  /** Order among climbs of the same quality. */
  turn: number,
  position: number,
  part = 0,
  split = false,
  /** One of the climbs listed for a longer video. */
  chapter = false,
  /** Where in the video it begins and ends, if known. */
  clip?: [number, number],
) {
  const grade = parsed.grade || details.grade || ''
  const rating = parsed.rating ?? details.rating ?? null
  const read = readGrade(grade)
  // Each climb keeps a list of its own.
  const filters = [...read.filters]
  const area = details.area ?? parsed.area
  const type = details.type ?? parsed.type
  const first = parsed.first || !!details.first
  const sector = parsed.sector || details.sector || ''
  const crag = cragName(details.crag)
  const { region, center, group, rock } = areas[area] ?? { region: '', center: null }
  const far = (sectors as unknown as Record<string, Record<string, Point>>)[area]
  const around = details.point ? '' : ([crag, sector].find((name) => far?.[name]) ?? '')
  const point = (details.point as Point | null) ?? far?.[around] ?? center
  // After the hand-picked ones, the best rated. Among the rest, those that can be looked up and found.
  const tier = 5 - (rating ? rating + 1 : grade && details.point ? 1 : 0)
  const country = region === 'BC' ? 'Canada' : regions[region] ? 'United States USA' : region
  const search = searchText(
    [
      split ? parsed.name : video.title,
      crag,
      parsed.name,
      parsed.aka,
      details.aka,
      grade,
      area,
      nicknames[area],
      sector,
      ...parts.flatMap(([place, part, names]) => (place === area && part.test(sector) ? names : [])),
      region,
      regions[region],
      country,
      type,
      first ? 'first ascent FA' : '',
      group,
      rock,
      rating === 4 ? 'classic' : '',
      /\bSDS\b/i.test(video.title) ? 'sit' : '',
    ].join(' '),
  )
  return {
    ...parsed,
    area,
    type,
    first,
    sector,
    grade,
    rating,
    difficulty: read.difficulty,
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
    chapter,
    /** Where it begins is known, or it has the video to itself. */
    timed: !chapter || !!clip,
    /** A later climb of a title that names several. Nobody has noted where it begins. */
    later: part > 0 && !clip,
    aka: details.aka ?? parsed.aka ?? '',
    also: parsed.aka ?? '',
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
    /** Its name and those of its places, to find them typed as one word. */
    joined: joinNames([parsed.name, area, sector, crag]),
    precise: !!details.point,
    /** The far part of the area that stands in for its position. */
    around,
    rank: turn < 0 ? turn : tier * 10000 + turn,
    thumb: './thumbs/' + video.id + '.webp',
    small: './small/' + video.id + '.webp',
  }
}

function betaByJ(videos: (Video & Detail)[]) {
  const newest = [...videos].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return videos.map((video, index) => {
    const parsed = parseTitle(video.title)
    if (!parsed) throw new Error('Review video title: ' + video.title)
    const pick = featured.indexOf(video.id)
    return makeClimb(video, parsed, video, pick < 0 ? index : picked + pick, newest.indexOf(video))
  })
}
/** From a climb's start to the next one's, whether the title or the description names that. */
function clipOf(video: Video, { start }: Detail): [number, number] | undefined {
  if (start === undefined) return
  const parts = [...(video.details ?? []), ...(video.chapters ?? [])]
  const later = parts.flatMap((p) => (p.start !== undefined && p.start > start ? [p.start] : []))
  return [start, Math.min(video.seconds, ...later)]
}
/** For channels that name several climbs in one title or list those in a longer video. */
function catalogOf(uploads: Video[], parse: (title: string) => Parsed[]) {
  const list = uploads.flatMap((video, index) => {
    const parts = parse(video.title)
    if (!parts.length) throw new Error('Review video title: ' + video.title)
    const details = video.details ?? []
    const whole = parts.map((p, i) => {
      const clip = clipOf(video, details[i] ?? {})
      const turn = video.featured === undefined ? index : picked + video.featured
      return makeClimb(video, p, details[i] ?? {}, turn, index, i, parts.length > 1, !!clip, clip)
    })
    const chapters = (video.chapters ?? []).map((c, i) => {
      const { area, sector } = { ...parts[0], ...details[0] }
      const parsed = {
        area,
        // Its own part of the area, or that of the whole video.
        sector: c.sector ?? sector ?? '',
        name: c.name,
        grade: '',
        rating: null,
        type: 'Boulder',
      }
      const turn = uploads.length + index
      return makeClimb(video, parsed, c, turn, index, parts.length + i, true, true, clipOf(video, c))
    })
    return [...whole, ...chapters]
  })
  // A video has one photograph, so Featured shows every video once before any other climb in it.
  const shown = new Set<string>()
  for (const c of [...list].sort((a, b) => a.rank - b.rank)) {
    if (shown.has(c.videoId)) c.rank += 60000
    shown.add(c.videoId)
  }
  // Where no climb has a rating, the lack of one says nothing.
  if (list.some((c) => c.rating !== null))
    for (const c of list) if (c.rating === null) c.search += ' unrated'
  return list
}
export type Climb = ReturnType<typeof makeClimb>

export function mapRegion(c: Climb) {
  if (c.region === 'HI') return 'Hawaii'
  if (c.region === 'CO') return 'Colorado'
  if (c.region === 'WY') return 'Wyoming'
  if (['AL', 'GA', 'SC', 'TN'].includes(c.region)) return 'Southeast'
  if (['NY', 'RI'].includes(c.region)) return 'Northeast'
  if (['BC', 'WA', 'OR'].includes(c.region)) return 'Pacific Northwest'
  if (c.region === 'British Virgin Islands') return 'Caribbean'
  if (c.region === 'South Africa') return 'South Africa'
  if (['France', 'Italy', 'Portugal', 'Spain', 'Switzerland'].includes(c.region)) return 'Europe'
  // Mammoth goes with Bishop, which shares its pin.
  if (c.region === 'CA' && c.point && c.point[1] > 37.55 && c.group !== 'Eastern Sierra')
    return 'NorCal & Sierra'
  return 'Southwest'
}

const parse: Record<string, (videos: Video[]) => Climb[]> = {
  betabyj: betaByJ,
  jaredsartini: (videos) => catalogOf(videos, parseJaredTitle),
  boulderinggems: (videos) => catalogOf(videos, parseGemsTitle),
  adistefano91: (videos) => catalogOf(videos, parseAlexTitle),
  rockclimbingaddict11: (videos) => catalogOf(videos, parseBaileyTitle),
}
export const portfolios: Record<string, Climb[]> = {}
/** About the areas of the channel on the page. */
export let facts: Facts
const pending = new Map<string, Promise<void>>()
const found = new Map<string, Beta[]>()
const failed = new Set<Channel>()
const listeners = new Set<() => void>()
function snapshot() {
  const ready = channels.filter(({ key }) => portfolios[key])
  return { ready, missing: [...failed], loading: ready.length + failed.size < channels.length }
}
let state = snapshot()
export const catalogState = () => state
export function subscribeCatalogs(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function publish() {
  state = snapshot()
  listeners.forEach((listener) => listener())
}
/** A guide's page for one problem tells which videos show it. Shared guide pages can cover several variants,
 * so compare the video names (not a common guide alias) as well. */
export function problemKey({ guide, name, type, id }: Climb) {
  const route = guide.match(/^https?:\/\/(?:www\.)?mountainproject\.com\/route\/(\d+)\b/)?.[1]
  const beta = guide.match(/^https?:\/\/(?:www\.)?openbeta\.io\/climb\/([\da-f-]+)\b/i)?.[1]
  const font = guide.match(/^https?:\/\/(?:www\.)?boolder\.com\/(?:[^/]+\/)+(\d+)-/)?.[1]
  const key = route ? 'mp' + route : beta ? 'ob' + beta : font ? 'font' + font : ''
  return key && name && !/^(unnamed|unknown)/i.test(name)
    ? [key, type, bareName({ name })].join('|')
    : id
}
function read(profile: Channel) {
  const { key } = profile
  if (!pending.has(key)) {
    if (failed.delete(profile)) publish()
    pending.set(
      key,
      load(key)
        .then(({ videos, partners, facts: own }) => {
          portfolios[key] = parse[key](videos)
          if (profile === channel) facts = own
          if (profile === channel && partners) {
            for (const [id, entries] of Object.entries(partners))
              found.set(
                id,
                entries.map(({ key, climb }) => ({
                  channel: channels.find((p) => p.key === key)!,
                  climb,
                })),
              )
          }
        })
        .catch((error) => {
          pending.delete(key)
          failed.add(profile)
          throw error
        })
        .finally(publish),
    )
  }
  return pending.get(key)!
}
export const loadAll = () => Promise.allSettled(channels.map(read))
let listed: Record<string, string[]> = {}
const ids = new Map<string, Set<string>>()
/** The climbs of a channel, or nothing until its catalog or the list of all IDs has loaded. */
export function idsOf({ key }: Channel) {
  const known = portfolios[key]?.map((c) => c.id) ?? listed[key]
  if (!ids.has(key) && known) ids.set(key, new Set(known))
  return ids.get(key)
}
let listing: Promise<void> | undefined
/** Never fails. Until a later call gets through, the other channels' climbs stay unknown. */
export function loadAllIds() {
  listing ??= loadIds()
    .then((all) => {
      listed = all
      publish()
    })
    .catch(() => {
      listing = undefined
    })
  return listing
}
/** Whether this device has marks, which can be on or lead to any channel. */
function hasMarks() {
  try {
    return Object.keys(localStorage).some((key) =>
      /^rockfolio:(scout|@[^:]+(:notes|:cruxes)?)$/.test(key),
    )
  } catch {
    return false
  }
}
if (directory) {
  await Promise.all([read(channel), hasMarks() && loadAllIds()])
  // A link can name a climb that only another channel has.
  const id = location.href.replace(/%7E/gi, '~').match(/(?:climb|compare)\/([\w~-]+)/)?.[1]
  if (id && !idsOf(channel)!.has(id)) await loadAllIds()
} else await Promise.all(channels.map(read))
export const catalogInfo: Directory =
  directory ??
  Object.fromEntries(
    channels.map(({ key }) => {
      const items = portfolios[key]
      const siblings = groupBy(items, problemKey)
        .filter(([, group]) => group.length > 1)
        .map(([, group]) => group.map((c) => c.id))
      return [
        key,
        {
          count: items.length,
          siblings,
          areas: Object.fromEntries(
            groupBy(items, (c) => c.area).map(([area, list]) => [area, list.length]),
          ),
          mapRegions: [...new Set(items.filter((c) => c.point).map(mapRegion))],
          mapped: new Set(items.filter((c) => c.point).map((c) => c.area)).size,
          ratings: [...new Set(items.map((c) => c.rating))],
          featured: [...items]
            .sort((a, b) => a.rank - b.rank)
            .slice(0, 3)
            .map(({ id, small, crop }) => ({ id, small, crop })),
          top: groupBy(
            items.filter((c) => c.point),
            (c) => c.area,
          )
            .sort((a, b) => b[1].length - a[1].length)
            .slice(0, 3)
            .map(([area]) => area),
        },
      ]
    }),
  )
// Scout needs sibling IDs before comparison partners' catalogs load.
const equivalents = new Map<string, string[]>()
for (const info of Object.values(catalogInfo))
  for (const ids of info.siblings) for (const id of ids) equivalents.set(id, ids)
export const anglesOf = (id: string) => equivalents.get(id)
export const problemOf = (id: string) => anglesOf(id)?.[0] ?? id
/** The first video of each problem, in order. Other angles of the same climb add nothing to a plan. */
export function oneVideoEach(items: Climb[]) {
  const seen = new Set<string>()
  return items.filter((c) => {
    const problem = problemOf(c.id)
    if (seen.has(problem)) return false
    seen.add(problem)
    return true
  })
}

export const climbs = portfolios[channel.key]
/** Not every channel gives its climbs stars. */
export const rated = climbs.some((c) => c.rating !== null)
/** A longer video has one photograph, which may show any of its climbs. */
export const photoAlt = (c: Climb) => (c.chapter ? 'From ' + c.title : 'Climbing ' + c.name)
export const locationName = (c: Climb) => [c.area, c.region].filter(Boolean).join(', ')
export function positionLabel(c: Climb) {
  if (c.creatorPoint) return 'Position from the channel'
  if (!c.point) return 'No map location'
  return c.precise ? 'Position from a guide' : 'Approximate area'
}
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
export type Beta = { channel: Channel; climb: Partner }
/** What two channels or a guide would agree on: "The Swedge" and "Swedge", or "Up Dog" and "Updog". */
export function bareName({ name, aka }: { name: string; aka?: string }) {
  return normalize((aka || name).replace(/\s*\((?:two betas|alt\. angle|2nd view)\)/i, ''))
    .replace(/^the /, '')
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\d]/gu, '')
}
function sameNames(c: Climb) {
  // Humber Park is the trailhead above Idyllwild, and the channels file its boulders differently.
  const area = c.area === 'Humber Park' ? 'Idyllwild' : c.area
  // Guides put a second name in parentheses: "Dancing Queen (aka The Cube)".
  const spelled = [c.name, c.aka].flatMap((name) => {
    const [, one, other] = name.match(/^(.+?)\s*\(a\.?k\.?a\.?,?\s*(.+)\)$/i) ?? []
    return one ? [one, other] : []
  })
  const names = [
    bareName(c),
    ...[...spelled, c.name, ...(c.also ? [c.also] : [])].map((name) => bareName({ name })),
  ]
  return [...new Set(names)].map((name) => area + '|' + name)
}
/** Two climbs in an area can share a name. Grades this far apart tell them apart. */
function gradesClash(a: Climb, b: Climb) {
  const [one, other] = [difficulty(a.grade), difficulty(b.grade)]
  return one !== null && other !== null && Math.abs(one - other) > 2.5
}
/** Look up the same climb on every other channel. Prefer guide pages over normalized names. */
export function betaBeyond(home: Channel) {
  const others = channels
    .filter((profile) => profile !== home)
    .map((profile) => {
      type Match = { channel: Channel; climb: Climb }
      const byRoute = new Map<string, Match[]>()
      const byName = new Map<string, Match[]>()
      // A video of its own is a better match than a moment in a longer one.
      const list = portfolios[profile.key]
      for (const climb of [...list.filter((c) => !c.chapter), ...list.filter((c) => c.chapter)]) {
        // Nobody wants to search a long video for it.
        if (!climb.timed) continue
        const entry = { channel: profile, climb }
        const route = climb.area + '|' + climb.guide
        if (/\/(route|climb)\//.test(climb.guide))
          byRoute.set(route, [...(byRoute.get(route) ?? []), entry])
        if (/^unnamed|^unknown/i.test(climb.name)) continue
        for (const name of sameNames(climb)) byName.set(name, [...(byName.get(name) ?? []), entry])
      }
      return { byRoute, byName }
    })
  return (current: Climb) =>
    others.flatMap(({ byRoute, byName }) => {
      const named = sameNames(current).flatMap((name) => byName.get(name) ?? [])
      const likely = named.find(({ climb }) => !gradesClash(current, climb))
      // Variations can share a guide page. The one with the same name comes first.
      const linked = byRoute.get(current.area + '|' + current.guide) ?? []
      return linked.find((b) => named.includes(b)) ?? linked[0] ?? likely ?? []
    })
}
if (!directory) {
  const beyond = betaBeyond(channel)
  for (const c of climbs) found.set(c.id, beyond(c))
}
/** The same climb on each of the other channels that filmed it. */
export function allBeta(c: Climb) {
  return found.get(c.id) ?? []
}
/** The one to compare with first. There is nothing to line up until this climb's own start is known. */
export const otherBeta = (c: Climb): Beta | null => (c.timed && allBeta(c)[0]) || null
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
  // Routes, and boulders graded like routes, on their own scale.
  const yds = [...new Set(items.flatMap((c) => c.filters).filter((g) => g.startsWith('5.')))].sort(
    // A plain 5.10 is as hard as 5.10b, and goes before it.
    (a, b) => difficulty(a)! - difficulty(b)! || a.localeCompare(b),
  )
  const routes = yds.length ? [...new Set([yds[0], yds.at(-1)!])].join('–') : ''
  return { range, routes, classics }
}
