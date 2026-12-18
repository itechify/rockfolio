import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { areas, climbs, parseTitle, normalize, sandstone } from '../src/catalog.ts'
import { clusters, distance } from '../src/geo.ts'
import { groundFile } from '../src/ground.ts'
import { land, years } from '../src/season.ts'
import { youtube } from '../src/share.ts'
import { facts } from '../src/uploads.ts'
import { factsOf } from './catalogs.ts'
test('ratings use the channel scale including Classic and no stars', () => {
  for (const [n, mark] of ['', '⭐', '⭐⭐', '⭐⭐⭐', '🌟'].entries()) {
    assert.equal(parseTitle('Arete (V5) ' + mark + ' - Bishop, CA').rating, n)
  }
  assert.equal(parseTitle('How not to mantle (ft. The Chube) #bouldering #fail'), null)
})
test('international grades, variants and routes', () => {
  const v = parseTitle("Don's Dyno (aka The Outcast) (V5) ⭐⭐⭐ - Tramway, CA")
  assert.equal(v.name, "Don's Dyno (aka The Outcast)")
  assert.equal(parseTitle('Spiral Tree Face (5.9) ⭐⭐⭐ - Humber Park, CA').type, 'Route')
  assert.equal(
    parseTitle('Gatorade in a Wine Glass (6B+ / V4) | MoonBoard 2024 Benchmark').type,
    'MoonBoard',
  )
  assert.equal(parseTitle('Ninho de Cucos (6b+) 🌟 - Sintra, Portugal').type, 'Boulder')
  assert.equal(normalize('Albarracín'), 'albarracin')
  assert.equal(parseTitle('Solarium (V4) 🌟 - Bishop, CA (Happy Boulders)').sector, 'Happy Boulders')
})
test('every entry has a unique video and thumbnail, with no placeholder pins', () => {
  assert.equal(new Set(climbs.map((c) => c.id)).size, climbs.length)
  for (const c of climbs) {
    assert.match(c.id, /^[\w-]{11}$/)
    assert.ok(existsSync(new URL('../public/' + c.thumb, import.meta.url)))
    if (c.point) assert.ok(Math.abs(c.point[0]) <= 180 && Math.abs(c.point[1]) <= 85)
    if (c.precise) assert.ok(c.guide)
    if (c.type === 'MoonBoard') assert.equal(c.point, null)
  }
})
test('zooming preserves the exact set of mapped climbs across clusters', () => {
  const ids = climbs
    .filter((c) => c.point)
    .map((c) => c.id)
    .sort()
  for (const z of [2, 4.6, 6, 8.5, 12, 15, 18]) {
    assert.deepEqual(
      clusters(climbs, z)
        .flatMap((p) => p.items.map((c) => c.id))
        .sort(),
      ids,
    )
  }
})

import { parseAlexTitle, placeAlex } from '../src/alex.ts'
import { betaBeyond, channels, portfolios, gradeFilters, otherBeta } from '../src/catalog.ts'
import { parseGemsTitle } from '../src/gems.ts'
import { parseBaileyTitle } from '../src/bailey.ts'
import { american } from '../src/grades.ts'
import { parseJaredTitle } from '../src/jared.ts'
test('Jared uses asterisks, including Classic, and missing ratings stay unranked', () => {
  for (const [stars, expected] of [
    ['', null],
    ['*', 1],
    ['**', 2],
    ['***', 3],
    ['****', 4],
  ]) {
    assert.equal(parseJaredTitle('Face V5 ' + stars + ' - Bishop Bouldering')[0].rating, expected)
  }
  const [first, second] = parseJaredTitle("Cole Arete ** / Yabba Dabba Don't *** Joshua Tree Bouldering")
  assert.deepEqual(
    [first.name, first.rating, second.name, second.rating],
    ['Cole Arete', 2, "Yabba Dabba Don't", 3],
  )
  assert.equal(parseJaredTitle('Emerald City ****  Tramway Bouldering')[0].area, 'Tramway')
  assert.equal(parseJaredTitle('Holds V8/9 - Red Rocks Bouldering')[0].grade, 'V8/9')
  assert.deepEqual(gradeFilters('V8/9'), ['V8', 'V9'])
  assert.deepEqual(gradeFilters('V10'), ['V10'])
})
test("Fontainebleau's grades keep their name and go with the V grades", () => {
  for (const [grade, filters] of [
    ['6b+', ['V4']],
    ['7a/+', ['V6', 'V7']],
    ['6C', ['V5']],
    ['5', ['V1']],
    ['4b', ['V0']],
    ['8A', ['V11']],
  ])
    assert.deepEqual(gradeFilters(grade), filters, grade)
  // Grades for routes look alike, and a title can have both.
  for (const grade of ['5.10a', 'V7', '6C/V5', 'V-Easy', '']) assert.equal(american(grade), '', grade)
  const font = portfolios.adistefano91.find((c) => c.name === 'Graviton')
  assert.deepEqual([font.grade, font.filters, font.gradeFrom], ['7a', ['V6'], ''])
})
test('BoulderingGems gives the place first, and several climbs in one title', () => {
  const read = (title) => parseGemsTitle(title).map((p) => p.name)
  const [arm] = parseGemsTitle('Joshua Tree - Scam Artist (First Ascent)')
  assert.deepEqual([arm.area, arm.name, arm.first, arm.grade], ['Joshua Tree', 'Scam Artist', true, ''])
  const [cue] = parseGemsTitle('Happy Boulders - Cue Ball')
  assert.deepEqual([cue.area, cue.sector, cue.first], ['Bishop', 'Happy Boulders', false])
  const [darshan] = parseGemsTitle('Owens River Gorge - Darshan AKA Ripoff')
  assert.deepEqual([darshan.name, darshan.aka], ['Darshan', 'Ripoff'])
  assert.deepEqual(read('Mount Rubidoux - Circle Crack onsight & Circle Crack Arete onsight'), [
    'Circle Crack',
    'Circle Crack Arete',
  ])
  assert.deepEqual(read('Stoney Point - Hoof & Mouth, Slime, Pliers'), [
    'Hoof & Mouth',
    'Slime',
    'Pliers',
  ])
  for (const name of ['Jump, Stick & Suffer', 'Tar & Feathers', 'Really, Lily?'])
    assert.deepEqual(read('Suicide - ' + name), [name])
  assert.deepEqual(read('Smith Rock - Tom redpoints Toxic'), ['Toxic'])
  assert.equal(parseGemsTitle('Whitney Portal Campground Crack')[0].area, 'Whitney Portal')
  assert.deepEqual(parseGemsTitle('Clair de Lune'), [])
})
test("Alex Di Stefano's titles end in the grade, and the place is in the description", () => {
  const read = (title) => parseAlexTitle(title).map((p) => [p.name, p.grade])[0]
  assert.deepEqual(read('Squozimodo V9/10'), ['Squozimodo', 'V9/10'])
  assert.deepEqual(read('Holey Moley 7a/+'), ['Holey Moley', '7a/+'])
  assert.deepEqual(read('Gargantoit Assis 7b+'), ['Gargantoit Assis', '7b+'])
  assert.deepEqual(read('squamish 2025'), ['squamish 2025', ''])
  // A number at the end is a grade only where Fontainebleau has one without a letter.
  assert.deepEqual(read('Roche aux Sabots 4+'), ['Roche aux Sabots', '4+'])
  assert.deepEqual(read('Boulder 9'), ['Boulder 9', ''])
  assert.deepEqual(placeAlex('Bishop, CA\nHappy Boulders'), { area: 'Bishop' })
  assert.deepEqual(placeAlex('Split Rock\nTruckee, CA'), { area: 'Truckee' })
  assert.deepEqual(placeAlex('Donner Lake\nLake Tahoe, CA'), { area: 'Truckee' })
  assert.equal(placeAlex('One of the best!'), undefined)
})
test("Bailey Schmidt's titles give the place, the climb and its grade", () => {
  const read = (title) => {
    const [p] = parseBaileyTitle(title)
    return p && [p.area, p.sector, p.name, p.grade, p.first]
  }
  assert.deepEqual(read('Red Rock - Subzero V7'), ['Red Rock', '', 'Subzero', 'V7', false])
  assert.deepEqual(read('Indian Flats - Obsidian Edge (FA)'), [
    'Indian Flats',
    '',
    'Obsidian Edge',
    '',
    true,
  ])
  assert.deepEqual(read('Joe’s Valley - Wills of Fire V6')?.slice(0, 4), [
    "Joe's Valley",
    '',
    'Wills of Fire',
    'V6',
  ])
  assert.deepEqual(read('Rocklands bouldering - Kasteelport V9')?.slice(0, 4), [
    'Rocklands',
    '',
    'Kasteelport',
    'V9',
  ])
  // The hill above Boulder, Colorado, has the same name as the town in Arizona.
  assert.equal(read('Flagstaff Bouldering - New Beginnings V8')[0], 'Flagstaff Mountain')
  assert.equal(read('Clear Creek Canyon - Handicapable 5.12b')[3], '5.12b')
  assert.equal(read('Just a session'), undefined)
})
test('Jared entries preserve media IDs, per-climb links, stars and map grouping', () => {
  const js = portfolios.jaredsartini
  assert.ok(js.length > 1100)
  assert.equal(new Set(js.map((c) => c.id)).size, js.length)
  for (const c of js) {
    assert.match(c.videoId, /^[\w-]{11}$/)
    assert.ok(existsSync(new URL('../public/' + c.thumb, import.meta.url)))
    assert.ok(c.name && c.area && c.seconds > 0)
    if (c.point) assert.ok(Math.abs(c.point[0]) <= 180 && Math.abs(c.point[1]) <= 85)
    if (c.precise) assert.ok(c.guide || c.near || c.creatorPoint, c.id)
    if (c.gradeFrom) assert.ok(c.guide || c.near || c.gradeFrom === 'Beta by J', c.id)
  }
  const pair = js.filter((c) => c.title.startsWith('Cole Arete ** /'))
  assert.equal(pair.length, 2)
  assert.equal(pair[0].videoId, pair[1].videoId)
  assert.deepEqual(
    pair.map((c) => c.rating),
    [2, 3],
  )
  assert.ok(js.filter((c) => c.rating === 4).length >= 24)
  assert.equal(otherBeta(climbs.find((c) => c.name === 'Emerald City')).climb.area, 'Tramway')
  for (const zoom of [2, 5, 6, 8, 11, 16]) {
    assert.equal(clusters(js, zoom).flatMap((c) => c.items).length, js.filter((c) => !!c.point).length)
  }
})

test('Jared names leave out first ascents, grades and the occasion', () => {
  const names = (title) => parseJaredTitle(title).map((p) => p.name)
  for (const [title, name] of [
    ['Arpeggio Possible FA (alt. angle) - Culp Valley Bouldering', 'Arpeggio (alt. angle)'],
    ['Unnamed Face, Possible FA - Culp Valley Bouldering', 'Unnamed Face'],
    ['Hyperjets V6 FA (possible) - Culp Valley Bouldering', 'Hyperjets'],
    ['Circus Tent Traverse V5 FA - Culp Valley Bouldering', 'Circus Tent Traverse'],
    ['"Idyllically" (Possible First Ascent) - Idyllwild Bouldering', 'Idyllically'],
    ['The Cave TR 5.11a - Mount Woodson', 'The Cave'],
    ['Cracked Egg CVPC - Culp Valley Bouldering', 'Cracked Egg'],
    // A name that only begins like one.
    ['Fat Cat V3 - Culp Valley Bouldering', 'Fat Cat'],
  ])
    assert.deepEqual(names(title), [name], title)
  assert.deepEqual(names('Snake Eyes V4/Direct V2 - Tramway Bouldering'), [
    'Snake Eyes',
    'Snake Eyes Direct',
  ])
  const jabba = parseJaredTitle(
    "Jabba's Arete, Jabba's Face, Road Arete (V-Greens) - Black Mountain Bouldering",
  )
  assert.deepEqual(
    jabba.map((p) => [p.name, p.grade]),
    [
      ["Jabba's Arete", 'V-Green'],
      ["Jabba's Face", 'V-Green'],
      ['Road Arete', 'V-Green'],
    ],
  )
})

test('BoulderingGems and Alex Di Stefano have complete entries of their own', () => {
  const [gems, alex] = [portfolios.boulderinggems, portfolios.adistefano91]
  assert.ok(gems.length > 950 && alex.length > 250)
  for (const c of [...gems, ...alex]) {
    assert.match(c.videoId, /^[\w-]{11}$/)
    assert.ok(existsSync(new URL('../public/' + c.thumb, import.meta.url)), c.title)
    assert.ok(c.name && c.seconds > 0, c.title)
    assert.ok(areas[c.area] || ['Buildering', 'Area unknown'].includes(c.area), c.title + ': ' + c.area)
    if (c.precise) assert.ok(c.guide || c.near, c.id)
    // Every time these channels give no rating, and BoulderingGems no grade, the app says where from.
    assert.equal(c.rating, null)
    assert.ok(c.creatorPoint || !c.grade || alex.includes(c) || c.gradeFrom, c.title)
    assert.ok(c.start + c.length <= c.seconds, c.title)
    // A climb inside a longer video ends where the next one starts.
    const next = [...gems, ...alex].filter(
      (b) => c.start && b.videoId === c.videoId && b.timed && b.start > c.start,
    )
    for (const b of next) assert.ok(c.start + c.length <= b.start, c.title)
  }
  for (const list of [gems, alex]) assert.equal(new Set(list.map((c) => c.id)).size, list.length)
})
test('a climb lists every other channel that filmed it, and a namesake of another grade is not it', () => {
  const on = (key) => channels.find((c) => c.key === key)
  for (const home of channels) {
    const others = betaBeyond(home)
    for (const c of portfolios[home.key]) {
      const found = others(c).map((b) => b.channel.key)
      assert.ok(!found.includes(home.key) && new Set(found).size === found.length, c.title)
      // There is nothing to play side by side in a long video until someone finds the climb in it.
      assert.ok(
        others(c).every((b) => b.climb.timed),
        c.title,
      )
    }
  }
  // A second name in parentheses finds it too.
  const cube = portfolios.betabyj.find((c) => c.name === 'The Cube (aka Dancing Queen)')
  assert.ok(betaBeyond(on('betabyj'))(cube).length >= 2)
  const most = Math.max(...portfolios.betabyj.map((c) => betaBeyond(on('betabyj'))(c).length))
  assert.ok(most >= 2)
  // A climb with a second name is still found under its first, and a misspelled one under its second.
  for (const [id, key] of [
    ['avq_TvDd9Aw', 'boulderinggems'],
    ['tLJ0867GBx8', 'adistefano91'],
    ['FZLYOte1eqg', 'adistefano91'],
  ]) {
    const climb = portfolios.rockclimbingaddict11.find((c) => c.videoId === id)
    assert.ok(
      betaBeyond(on('rockclimbingaddict11'))(climb).some((b) => b.channel.key === key),
      climb.title,
    )
  }
  // The guide adds the part of the rock to this one's name, as one channel does.
  const blasted = portfolios.adistefano91.find((c) => c.name === 'Blasted Rock 3 (Center)')
  assert.deepEqual(
    betaBeyond(on('adistefano91'))(blasted).map((b) => b.channel.key),
    ['betabyj', 'jaredsartini'],
  )
  // Jared filmed two climbs called The Wave at the tramway, V2 and V5.
  const waves = portfolios.jaredsartini.filter((c) => c.name === 'The Wave' && c.area === 'Tramway')
  const gems = waves.map((c) =>
    betaBeyond(on('jaredsartini'))(c).some((b) => b.channel.key === 'boulderinggems'),
  )
  assert.deepEqual(Object.fromEntries(waves.map((c, i) => [c.grade, gems[i]])), { V2: false, V5: true })
})
test('a position belongs to its climb, not to a whole section of a guide', () => {
  // Mountain Project gives every climb in a section without boulders the section's own coordinate.
  const all = Object.values(portfolios).flat()
  const sections = ['-116.71303,33.73938', '-116.71304,33.73939', '-116.713,33.7394']
  for (const c of all.filter((c) => c.precise)) assert.ok(!sections.includes(c.point.join()), c.name)
  const grade = (id) => all.find((c) => c.id === id)
  assert.deepEqual([grade('ZraZ8S7SJMw').name, grade('ZraZ8S7SJMw').grade], ['The Talon', 'V4-5'])
  assert.equal(grade('sLWgzV14IIk').name, 'Red')
})
test('beta pairs link distinct videos of the same climb', () => {
  const paired = climbs.filter(otherBeta)
  assert.ok(paired.length >= 57)
  for (const c of paired) {
    const alt = otherBeta(c).climb
    assert.notEqual(alt.videoId, c.videoId)
    if (c.precise && alt.precise) assert.ok(distance(c.point, alt.point) < 6000, c.name)
  }
  const other = (name) => otherBeta(climbs.find((c) => c.name === name))?.climb.title
  // Articles, spacing, notes about the video and the two names for one trailhead.
  assert.equal(other('The Swedge'), 'Swedge V5 - Tramway Bouldering')
  assert.equal(other('Up Dog'), 'Updog - Black Mountain Bouldering')
  assert.equal(other('La Migra'), 'La Migra (Two Betas) - Joshua Tree Bouldering')
  assert.equal(other('Spiral Tree Face'), 'Spiral Tree Face - Idyllwild Bouldering')
  // Another line on the same boulder is a different climb.
  assert.equal(other('Buttermilk Face Right'), undefined)
  assert.equal(other("Don's Scoop Right"), undefined)
})
test('each outdoor area has its roads and trails, small enough to keep', () => {
  const outdoors = Object.values(portfolios)
    .flat()
    .filter((c) => c.point && c.type !== 'Gym')
  for (const area of new Set(outdoors.map((c) => c.area))) {
    const file = new URL('../public/' + groundFile(area), import.meta.url)
    assert.ok(existsSync(file), 'Run `node scripts/trails.mjs` for ' + area)
    const text = readFileSync(file, 'utf8')
    assert.ok(text.length < 400000, area)
    const { features } = JSON.parse(text)
    const ways = features.filter((f) => f.geometry.type === 'MultiLineString')
    assert.ok(ways.length, area)
    for (const { geometry } of ways)
      for (const line of geometry.coordinates) assert.ok(line.length > 1, area)
  }
})
test('land managers and typical years belong to mapped areas', () => {
  const mapped = Object.values(portfolios)
    .flat()
    .filter((c) => areas[c.area]?.center && c.type !== 'Gym')
    .map((c) => c.area)
  assert.deepEqual(
    [...new Set(mapped)].filter((area) => !years[area]),
    [],
    'Run `node scripts/climate.mjs` for these',
  )
  for (const { high, wet } of Object.values(years)) {
    assert.ok(high.length === 12 && high.every((t) => t > -20 && t < 125))
    assert.ok(wet.length === 12 && wet.every((share) => share >= 0 && share <= 100))
  }
  for (const [area, { manager, page, need = '' }] of Object.entries(land)) {
    assert.ok(areas[area], area)
    assert.ok(manager.length <= 52 && need.length <= 90, area)
    // Private land and some cities have no page about it.
    if (page) assert.match(page, /^https:/)
  }
})
test('sandstone is known, and a search finds it', () => {
  const all = Object.values(portfolios).flat()
  const found = all.filter((c) => c.search.includes('sandstone'))
  const places = new Set(found.map((c) => c.area))
  assert.ok(places.size === 27 && [...places].every(sandstone))
  for (const area of ['Red Rock', 'Horse Pens 40', "Moe's Valley", 'Albarracín'])
    assert.ok(places.has(area), area)
  assert.ok(!sandstone('Joshua Tree') && !sandstone('Nowhere'))
})
test('featured climbs open with the chosen ones, then go by rating', () => {
  for (const list of Object.values(portfolios)) {
    const order = [...list].sort((a, b) => a.rank - b.rank)
    const chosen = order.filter((c) => c.rank < 0).length
    assert.ok(chosen >= 10 && chosen < 30)
    // Climbs that share a video share its photograph, so every video comes once before any repeats.
    const videos = new Set(list.map((c) => c.videoId)).size
    assert.equal(new Set(order.slice(0, videos).map((c) => c.videoId)).size, videos)
    for (const part of [order.slice(chosen, videos), order.slice(videos)]) {
      const stars = part.map((c) => c.rating || 0)
      assert.deepEqual(
        stars,
        [...stars].sort((a, b) => b - a),
      )
    }
    // Climbs that can't be looked up or found come last.
    const plain = order.slice(chosen, videos).filter((c) => !c.rating)
    const found = plain.map((c) => !!c.grade && c.precise)
    assert.equal(found.lastIndexOf(true), found.indexOf(false) - 1)
  }
})
test('climbs inside longer videos have their own entry and start', () => {
  const js = portfolios.jaredsartini
  const chapters = js.filter((c) => c.chapter)
  assert.ok(chapters.length >= 130)
  for (const [id, list] of Object.entries(Object.groupBy(chapters, (c) => c.videoId))) {
    const whole = js.find((c) => c.id === id)
    assert.ok(whole && whole.start === 0, id)
    // A title can name each of them. Otherwise the whole video is an entry of its own, before them.
    const titled = list[0] === whole
    assert.equal(whole.chapter, titled, id)
    for (const [i, c] of list.entries()) {
      if (c !== whole) assert.equal(c.id, id + '~' + (i + (titled ? 1 : 2)))
      assert.ok(c.length > 0 && c.start + c.length === (list[i + 1]?.start ?? c.seconds), c.name)
    }
  }
  const short = chapters.find((c) => c.name === 'Short Crack' && c.videoId === 'hanVUTX72U0')
  assert.deepEqual([short.start, short.later], [70, false])
  const windows = chapters.find((c) => c.name === 'Power Windows')
  assert.deepEqual([windows.start, windows.grade, windows.rating], [113, 'V6', 4])
  assert.ok(youtube(windows).endsWith('watch?v=tqgVdnYOeO4&t=113s'))
  assert.equal(chapters.find((c) => c.name === 'Ketchup').gradeFrom, 'OpenBeta')
  // The guide's spelling finds a title spelled another way.
  assert.ok(js.find((c) => c.id === 'H9sipdQHves').search.includes('moroccan menace'))
})
test('pins stay near their area and borrowed grades name their source', () => {
  for (const c of Object.values(portfolios).flat()) {
    const center = areas[c.area]?.center
    if (c.precise && center) assert.ok(distance(c.point, center) < 30000, c.title)
    assert.doesNotMatch(c.crag, /, (The|A|An)$/)
  }
  const js = portfolios.jaredsartini
  const from = (title) => js.find((c) => c.title.startsWith(title)).gradeFrom
  assert.equal(from('Updog'), 'Beta by J')
  assert.equal(from('Jaws'), 'OpenBeta')
  assert.equal(from('Swedge V5'), '')
})

import { areaInfo } from '../src/catalog.ts'
test('area previews show both ends of split grades and include V-Easy', () => {
  const boulders = ['V-Easy', 'V3/4', 'V5/6', ''].map((grade) => ({
    filters: gradeFilters(grade),
    type: 'Boulder',
    rating: 4,
  }))
  assert.deepEqual(areaInfo(boulders), { range: 'V-Easy–V6', routes: '', classics: 4 })
  assert.equal(areaInfo([{ filters: ['5.9'], type: 'Route' }]).range, '')
  // Routes get a range of their own, on their own scale.
  const routes = [['5.10a'], ['5.9'], ['5.12b']].map((filters) => ({ filters, type: 'Route' }))
  assert.equal(areaInfo(routes).routes, '5.9–5.12b')
})
test('each channel brings every fact about its own climbs, and no others', () => {
  for (const channel of channels) {
    const own = factsOf(channel)
    const list = portfolios[channel.key]
    for (const c of list) {
      for (const kind of ['access', 'climate', 'parking', 'starts'])
        assert.deepEqual(own[kind][c.area], facts[kind][c.area], channel.key + ' ' + kind + ' ' + c.area)
      assert.equal(own.heights[c.point?.join()], facts.heights[c.point?.join()])
    }
    const used = new Set(list.map((c) => c.area))
    assert.deepEqual(
      Object.keys(own.climate).filter((area) => !used.has(area)),
      [],
    )
  }
})
