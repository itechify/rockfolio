// Jared's uploads include several naming conventions and sometimes more than one line.
const aliases: Record<string, string> = {
  'Mt Woodson': 'Mt. Woodson',
  'Mount Woodson': 'Mt. Woodson',
  'Red Rocks': 'Red Rock',
  'Red Rocks B': 'Red Rock',
  'Big Rock SC': 'Big Rock',
  'Big Rock, SC': 'Big Rock',
  'Mt. Yonah': 'Mount Yonah',
  'Sequoia NP': 'Sequoia National Park',
  'Big Bear Lake Area': 'Big Bear',
  'Rancho Penasquitos Canyon': 'Rancho Penasquitos',
  'Culp Valley Primitive Campground': 'Culp Valley',
  'Culp Valley Promitive Campground': 'Culp Valley',
  'Cottonwood Lakes Trail': 'Cottonwood Lakes',
  'Zion National Park Problem': 'Zion National Park',
  Tahoe: 'Lake Tahoe',
  'Truckee Veterans Memorial Boulder': 'Truckee',
  Rainbow: 'Rainbow Boulders',
  Snowshed: 'Snowshed Boulders',
  Painted: 'Painted Boulders',
  Jupiter: 'Jupiter Boulders',
  Satellite: 'Satellite Boulders',
  Buttermilks: 'Bishop',
  'Sads Bishop': 'Bishop',
  'Happy Boulders Bishop': 'Bishop',
}
const locations: Record<string, string> = {
  'Piute Lake Block': 'Piute Lake',
  'More boulders in the woods': 'Area unknown',
  'A bunch of boulders in the woods': 'Area unknown',
  'Horse Pens Bouldering: First Impressions': 'Horse Pens 40',
  'A Sampler at Cherokee Bluffs, GA Bouldering': 'Cherokee Bluffs',
  'Scenes from The Trough (5.4) up Tahquitz': 'Tahquitz',
  'Two Winter Sessions at Jasper': 'Culp Valley',
  'My First Day in Tuolomne (Bouldering)': 'Tuolumne',
  'Favorite Full-On Dynos': 'Multiple areas',
  'An Afternoon At Mt. Baldy, CA - Bouldering': 'Mt. Baldy',
}
const locationsByName: Record<string, string> = {
  'Bear Ridge 1st Session': 'Bear Ridge',
  'Old Castle Bouldering (1st Session)': 'Old Castle',
  'Double Clutch': 'McCain Valley',
  'Trailside Arete': 'Cedar Creek Falls',
}
/** What else a title says beside the name: a boulder, the occasion or how dangerous it is. */
const renamed: Record<string, string> = {
  'Ludicrous Speed Low ish': 'Ludicrous Speed Low',
  'Hueco Problem CVPC Steel Toe': 'Steel Toe',
  'Unnamed R': 'Unnamed',
  'R Arete': 'Arete',
  'False Up 20: A Pair of Flashes': 'False Up 20',
  'Homage, Cupeño Boulder': 'Homage',
  'Homage, right Cupeño Boulder': 'Homage, right',
  'Medicine Doctor, Cupeño Boulder': 'Medicine Doctor',
  'Redacted, Cupeño Boulder': 'Redacted',
  'Thanos, Marvel Area': 'Thanos',
  'Hocus Pocus, 2 Betas': 'Hocus Pocus',
  'Jump Chump J1': 'Jump Chump',
  'Star Boulder (GTR) on my birthday': 'Star Boulder (GTR)',
  'All Pain, No Gain (Chosspile Area at Barker Dam)': 'All Pain, No Gain',
  'Hueco Right (Boulder Basin Dyno Boulder)': 'Hueco Right',
  'Orange Jules (Dog Area)': 'Orange Jules',
}
const splitClimbs =
  /\s+(?:\+|\/|&)\s+|(?<=\(V4\)|V3|”) and (?=The Penthouse|Left Arete|“Beyond Pluto)|(?<=Snake Eyes V4)\//
const gradePattern = /\bV(?:\d+(?:[/-]\d+)?[+\-]?|-(?:Green|Blue|Yellow))s?/i

export function parseJaredTitle(title: string) {
  const clean = title.trim().replace(/\s+/g, ' ').replaceAll('’', "'")
  const match = clean.match(
    /^(.+?)(?:\s*- |, (?=Red Rocks|Calavera Lake)| (?=(?:Tramway|Joshua Tree|Culp Valley) Bouldering$))(.+)$/,
  )
  if (!match && !locations[clean]) return []
  const raw = (match?.[1] ?? clean).trim()
  const place = (match?.[2] ?? '').replace(/ (?:Bouldering|Boulders|Climbing)(?: \(.*\))?$/, '')
  let area = locations[clean] ?? aliases[place] ?? place
  if (area === 'San Diego')
    area = raw.includes('McCain Valley')
      ? 'McCain Valley'
      : (locationsByName[raw.replace(/[“”"]/g, '')] ?? area)
  const sector: Record<string, string> = {
    'Sads Bishop': 'Sad Boulders',
    Buttermilks: 'Buttermilk Country',
    'Happy Boulders Bishop': 'Happy Boulders',
  }
  const parts = /Lamda \/ Tree Shark|Manx \/ Pig Sty|Jump, Stick, & Surmount/.test(raw)
    ? [raw]
    : raw.startsWith("Jabba's Arete")
      ? // One grade for all three.
        raw
          .replace(' (V-Greens)', '')
          .split(', ')
          .map((name) => name + ' (V-Green)')
      : raw.split(splitClimbs)
  return parts
    .filter((p) => p !== 'Others')
    .map((part) => {
      const stars = part.match(/\*+/)?.[0].length
      const rating = stars && stars <= 4 ? stars : null
      const v = part.match(gradePattern)?.[0]
      const yds = part.match(/\b5\.\d+[a-d]?/)?.[0]
      const paired = part.match(/V\d+, V\d+/)?.[0]
      const grade = paired ?? v?.replace(/s$/, '').replace(/^V-easy$/i, 'V-Easy') ?? yds ?? ''
      const type = yds && !v && !part.startsWith('5.') ? 'Route' : 'Boulder'
      let name = part
        .replace(/\*+/g, '')
        .replace(/[“”"]/g, '')
        .replace(/\s*\((?:possible (?:FAs?|first ascent)|flash!?)\)/gi, '')
      if (paired) name = name.replace(paired, '')
      else if (v) name = name.replace(gradePattern, '')
      if (yds && !part.startsWith('5.')) name = name.replace(yds, '')
      name = name
        .replace(/\(\s*\)|,\s*\)|\s+TR\s*$|\s+Send Train$|\s+(?:Flash|OS)$/gi, (t) =>
          t.trim().startsWith(',') ? ')' : '',
        )
        .replace(/\s+/g, ' ')
        .replace(/\s+([,:])/, '$1')
        // A first ascent shows on its own, where the title is sure of it.
        .replace(/,?\s+(?:possible FA|FA(?: \((?:possible|potential)\))?)(?=$|[\s,])/i, '')
        .replace(/\s+CVPC\s*$/, '')
        .trim()
        .replace(/^Direct$/, raw.startsWith('Snake Eyes') ? 'Snake Eyes Direct' : 'Direct')
        .replace(/^ChIna Cat/, 'China Cat')
        .trim()
        .replace(/,$/, '')
      return { area, name: renamed[name] ?? name, grade, type, rating, sector: sector[place] ?? '' }
    })
}
