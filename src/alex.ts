import type { Parsed } from './catalog.ts'

// Alex Di Stefano's titles have the climb and its grade: "Stained Glass V10" or "Gargantoit 7a+".
// The place is in the description, so the catalog keeps it with each video.
const grades = /\s+(V\d+(?:\/\d+)?[+-]?|[3-9][abc](?:\/?\+)?|[345]\+?)$/i

export function parseAlexTitle(title: string): Parsed[] {
  const clean = title.trim().replace(/\s+/g, ' ').replaceAll('’', "'")
  const grade = clean.match(grades)?.[1] ?? ''
  const name = clean.replace(grades, '')
  return [{ area: '', sector: '', name, grade, type: 'Boulder', rating: null }]
}
/** The places in the descriptions. The first that fits counts, so wider names come last. */
const places: [RegExp, string][] = [
  [/fontainebleau/i, 'Fontainebleau'],
  [/brione/i, 'Brione'],
  [/masino/i, 'Val Masino'],
  [/squamish/i, 'Squamish'],
  [/joe.s valley/i, "Joe's Valley"],
  [/moe.s valley/i, "Moe's Valley"],
  [/las vegas|red rocks?\b|kraft/i, 'Red Rock'],
  [/stoney point/i, 'Stoney Point'],
  [/tunnel boulders/i, 'Malibu Tunnels'],
  [/temporals/i, 'The Temporals'],
  [/brickyard/i, 'Brickyard'],
  [/castle rock/i, 'Castle Rock'],
  [/horse flats/i, 'Horse Flats'],
  [/culp valley/i, 'Culp Valley'],
  [/woodson/i, 'Mt. Woodson'],
  [/jupiter boulders/i, 'Jupiter Boulders'],
  [/tram(?:way)?\b/i, 'Tramway'],
  [/black m(?:oun)?tain/i, 'Black Mountain'],
  [/joshua tree|j tree/i, 'Joshua Tree'],
  [/(?:yosemite|camp 4|housekeeping|candyland)/i, 'Yosemite Valley'],
  [/(?:bishop|buttermilks|happy boulders)/i, 'Bishop'],
  [/june lake|lee vining/i, 'June Lake'],
  [/rock creek/i, 'Rock Creek'],
  [/truckee|donner|soda springs/i, 'Truckee'],
  [/tahoe/i, 'Lake Tahoe'],
]
/** The area a description names, if it's a known one. */
export function placeAlex(description: string) {
  const found = places.find(([name]) => name.test(description))
  return found && { area: found[1] }
}
