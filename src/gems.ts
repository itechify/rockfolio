import type { Parsed } from './catalog.ts'

// BoulderingGems' titles give the place first: "Joshua Tree - Scam Artist (First Ascent)".
// The channel's own names for places go with the area and the part of it that they stand for here.
const places: Record<string, [area: string, sector?: string]> = {
  'Mount Woodson': ['Mt. Woodson'],
  'Palm Springs Tram': ['Tramway'],
  'Red Rocks': ['Red Rock'],
  Buttermilks: ['Bishop', 'Buttermilk Country'],
  'Happy Boulders': ['Bishop', 'Happy Boulders'],
  'Sad Boulders': ['Bishop', 'Sad Boulders'],
  'Druid Stones': ['Bishop', 'Druid Stones'],
  'Little Egypt': ['Bishop', 'Little Egypt'],
  'Moonboard 2016': ['MoonBoard 2016'],
  'Moonboard 2024': ['MoonBoard'],
  'Tuolumne Meadows': ['Tuolumne'],
  Yosemite: ['Yosemite Valley'],
  Zion: ['Zion National Park'],
  Suicide: ['Suicide Rock'],
  Needles: ['The Needles'],
  'South Ridge': ['Idyllwild', 'South Ridge Boulders'],
  'The Beach': ['Corona Del Mar'],
  'Holcomb Valley Pinnacles': ['Holcomb Valley'],
  'Way Lake': ['Mammoth Lakes', 'Way Lake'],
  Pocketopia: ['Mammoth Lakes', 'Pocketopia'],
  Mammoth: ['Mammoth Lakes'],
  'Bachar Boulders': ['June Lake', 'Bachar Boulders'],
  'Deadman Summit': ['June Lake', 'Deadman Summit'],
  Magnolia: ['Santee', 'Magnolia'],
  Gunks: ['The Gunks'],
  'Big Bend Boulders': ['Big Bend'],
}
/** Titles without a place. */
const unplaced: Record<string, string> = {
  'Whitney Portal Campground Crack': 'Whitney Portal',
  'Crystal Ridge Boulder': 'Crystal Ridge',
  'Riverside Roof Crack': 'Riverside',
  'Belligerent Subman, Borderline Combative': 'Area unknown',
}
/** One climb, though the name looks like several. */
const single = /^(?:Laverne & Shirley|Gorge & Purge|Tar & Feathers|Block & Tackle|Drawn & Quartered)$/
/** Several climbs that share a word. */
const shared: Record<string, string[]> = {
  "Devil's Butt Left & Right": ["Devil's Butt Left", "Devil's Butt Right"],
  'Cadaver Crack & Face': ['Cadaver Crack', 'Cadaver Face'],
  'Super Crack I & II': ['Super Crack I', 'Super Crack II'],
}
/** "Hoof & Mouth, Slime, Pliers" is three climbs, but "Jump, Stick & Suffer" is one. */
function climbsIn(names: string) {
  if (single.test(names)) return [names]
  if (shared[names]) return shared[names]
  const list = names.split(', ')
  return list.length > 2 ? list : list.length > 1 ? [names] : names.split(' & ')
}
/** What a title says about the day rather than the climb. */
const notes = /^\w+ redpoints |\s*\b(?:onsight|flash)$/i

export function parseGemsTitle(title: string): Parsed[] {
  const clean = title.trim().replace(/\s+/g, ' ').replaceAll('’', "'")
  const [, place = '', raw = clean] = clean.match(/^(.+?) - (.+)$/) ?? []
  if (!place && !unplaced[clean.replace(/ \(.*/, '')]) return []
  const [area, sector = ''] = places[place] ?? [place || unplaced[clean.replace(/ \(.*/, '')]]
  const first = /\(First (?:Known )?Ascents?\)/i.test(raw)
  const names = raw.replace(/\s*\(First (?:Known )?Ascents?\)/i, '')
  return climbsIn(names).map((part) => {
    const [name, aka] = part.replace(notes, '').split(/ AKA /i)
    const type = area.startsWith('MoonBoard') ? 'MoonBoard' : area === 'Buildering' ? area : 'Boulder'
    return { area, sector, name: name.trim(), grade: '', type, rating: null, first, aka }
  })
}
