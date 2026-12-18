import type { Parsed } from './catalog.ts'

// Bailey Schmidt's titles give the place, the climb and its grade: "Red Rock - Subzero V7".
// The channel's own names for places go with the area and the part of it that they stand for here.
const places: Record<string, [area: string, sector?: string]> = {
  'red rock': ['Red Rock'],
  'red rocks': ['Red Rock'],
  kraft: ['Red Rock', 'Kraft'],
  'palm springs tramway': ['Tramway'],
  'joes valley': ["Joe's Valley"],
  "joe's valley": ["Joe's Valley"],
  buttermilk: ['Bishop', 'Buttermilk Country'],
  buttermilks: ['Bishop', 'Buttermilk Country'],
  happies: ['Bishop', 'Happy Boulders'],
  'happy boulders': ['Bishop', 'Happy Boulders'],
  'sad boulders': ['Bishop', 'Sad Boulders'],
  'mt. emerson': ['Bishop', 'Mount Emerson'],
  'way lake': ['Mammoth Lakes', 'Way Lake'],
  'chaos canyon': ['Estes Park', 'Chaos Canyon'],
  'emerald lake': ['Estes Park', 'Emerald Lake'],
  'riverside quarry': ['Riverside', 'Riverside Quarry'],
  // The hill above Boulder, Colorado, not the town in Arizona.
  flagstaff: ['Flagstaff Mountain'],
  colorado: ['Multiple areas'],
}
/** Older titles in other forms, or without a place, as they would be written now. */
const rewritten: Record<string, string> = {
  '3 Weeks in Rocklands - Climbing Paradise': 'Rocklands - 3 Weeks in Rocklands',
  'Rocklands 2025 - 3 weeks in paradise': 'Rocklands - 3 weeks in paradise',
  'Rocklands 2018 Bouldering Highlights': 'Rocklands - 2018 Highlights',
  'Joes Valley 2020 Trip': 'Joes Valley - 2020 Trip',
  'Joes Valley Bouldering 2019': 'Joes Valley - 2019 Trip',
  'Colorado Bouldering Tour': 'Colorado - Colorado Bouldering Tour',
  'Way Lake Bouldering 7/20/15': 'Way Lake - Way Lake Session',
  'Mt. Emerson Free Solo': 'Mt. Emerson - Southeast Face 5.4',
  'Mt. Emerson south east face free solo (full version)':
    'Mt. Emerson - Southeast Face (Full Version) 5.4',
  'Angel Dyno - V7': 'Kraft - Angel Dyno V7',
  'Angel Dyno V7- Red Rocks, NV': 'Kraft - Angel Dyno V7',
  'The Dirty Rail - V7': 'Red Rock - The Dirty Rail V7',
  'Fear of a Black Hat - V9': 'Kraft - Fear of a Black Hat V9',
  'Kraft Bouldering: Monkey Bars with no feet': 'Kraft - Monkey Bars (No Feet)',
  'Tour De France - V7': 'Black Mountain - Tour De France V7',
  'Crimp Ladder - V7': 'Way Lake - Crimp Ladder V7',
  'Flyboy Sit - V8': 'Buttermilks - Flyboy Sit V8',
  'Seven Spanish Angels - V6': 'Buttermilks - Seven Spanish Angels V6',
  'High Plains Drifter V7': 'Buttermilks - High Plains Drifter V7',
  'Black magic V3 highball': 'Happies - Black Magic V3',
  'Jedi mind tricks V4. Bishop CA': 'Buttermilks - Jedi Mind Tricks V4',
  'Bishop, CA heavenly path boulder': 'Buttermilks - Heavenly Path',
  'Bishop, CA 5.9 free solo': 'Bishop - Unnamed Solo 5.9',
  'Bishop Bouldering, Ironman V4': 'Buttermilks - Iron Man Traverse V4',
  'Buttermilks Bouldering - Iron man traverse send train':
    'Buttermilks - Iron Man Traverse (Send Train)',
  'Rock climbing Sad boulders, maximum relaxum V3': 'Sad Boulders - Maximum Relaxum V3',
  'Bishop Sport Climbing 10 c owens river gorge': 'Owens River Gorge - Unnamed Route 5.10c',
  'Bishop Sport Climb 5.10 b owens river gorge': 'Owens River Gorge - Unnamed Route 5.10b',
  'Bouldering Tramway: swingdance V7 with toe hook beta': 'Tramway - Swingdance V7',
  'California Rock Climbing: Tramway swingdance V7': 'Tramway - Swingdance V7',
  'California Climbing: red spark V6 tramway': 'Tramway - Red Spark V6',
  'California Rock climbing: Square dance V4': 'Tramway - Square Dance V4',
  'California Climbing: death by chocolate 5.10d': 'Echo Cliffs - Death by Chocolate 5.10d',
  'California climbing: 5.10D in echo cliffs, CA classic climb': 'Echo Cliffs - Unnamed Route 5.10d',
  'Rock Climbing Echo Cliffs, 5.11c lead route': 'Echo Cliffs - Unnamed Route 5.11c',
  'Rock Climbing Riverside Quarry, 5.10b': 'Riverside Quarry - Unnamed Route 5.10b',
  'Riverside Quarry Rock Climbing, 5.10': 'Riverside Quarry - Unnamed Route 5.10',
  'Smith Rock - Cosmos 5 10a': 'Smith Rock - Cosmos 5.10a',
  'Joshua Tree - False up 20 V tall': 'Joshua Tree - False Up 20',
  'Tramway bouldering franks roof V3': "Tramway - Frank's Roof V3",
  'Joshua Tree bouldering, false hueco traverse V2': 'Joshua Tree - False Hueco Traverse V2',
  'Lizards mouth bouldering: Lord of the flies V2 rock climb': "Lizard's Mouth - Lord of the Flies V2",
  'Brickyard, CA bouldering: Watch the dog V5': 'Brickyard - Watch the Dog V5',
  'San Diego Bouldering - Bloodline V10': 'San Diego - Bloodline V10',
  'Black Mountain - Vegan Shovler V7': 'Black Mountain - Vegan Shoveler V7',
  'Red Rock - Tiger Lilly V6': 'Red Rock - Tiger Lily V6',
  'go pro red rocks 10d black corridor': 'Red Rock - Unnamed Route in the Black Corridor 5.10d',
  'Red Rocks, NV Climbing need a rest 10c black corridor': 'Red Rock - Need a Rest 5.10c',
  'Red Rocks, NV Climbing hunter s thompson 5.8': 'Red Rock - Hunter S. Thompson 5.8',
  'Red Rocks, NV Climbing 5.10c': 'Red Rock - Unnamed Route 5.10c',
  'Red Rocks, NV go pro video caustic 11c': 'Red Rock - Caustic 5.11c',
  'Gopro rebel without a pause 11b red rocks': 'Red Rock - Rebel Without a Pause 5.11b',
}
/** What a title says about the day, the rock's height or the ascent rather than the climb. */
const notes = /\s*(?:\(flash\)|\(\d+\/\d+\/\d+\)|#\w+|\bnight send|\bhighball|\btall|\bR\.?)$/i
const grades = /[\s-]+(V\d+(?:\/\d+)?\s?[+-]?|5\.\d+[a-d]?)$/i

export function parseBaileyTitle(title: string): Parsed[] {
  const clean = title.replace('\uFFFC', '').trim().replace(/\s+/g, ' ').replaceAll('’', "'")
  const [, where = '', raw = ''] = (rewritten[clean] ?? clean).match(/^(.+?)(?: -|:) ?(.+)$/) ?? []
  const first = /\s*(?:\(FA\)|\bFA)$/.test(raw)
  let rest = raw.replace(/\s*(?:\(FA\)|\bFA)$/, '')
  while (notes.test(rest)) rest = rest.replace(notes, '')
  const grade = rest.match(grades)?.[1].replace(/\s/g, '').replace(/^v/, 'V') ?? ''
  const name = rest.replace(grades, '').trim()
  if (!name || /^V\d/.test(name)) return []
  const place = where.replace(/ (?:bouldering|(?:rock )?climbing)$/i, '')
  const [area, sector = ''] = places[place.toLowerCase()] ?? [
    place.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()).replace(/'S\b/g, "'s"),
  ]
  return [
    {
      area,
      sector,
      name: name[0].toUpperCase() + name.slice(1),
      grade,
      type: grade.startsWith('5.') ? 'Route' : 'Boulder',
      rating: null,
      first,
    },
  ]
}
