// Invariants for the climb catalog and the files beside it. They hold for the data as audited on
// December 17, 2026. A failure means a recent import or edit broke one. Fix the data, or add the
// exception to an allowlist below with a reason: every list here is meant to stay short.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  areaInfo,
  areas,
  bareName,
  betaBeyond,
  channels,
  normalize,
  portfolios,
  slug,
} from '../src/catalog.ts'
import { facts, uploads } from '../src/uploads.ts'
import { parseAlexTitle } from '../src/alex.ts'
import { parseBaileyTitle } from '../src/bailey.ts'
import { parseGemsTitle } from '../src/gems.ts'
import { parseJaredTitle } from '../src/jared.ts'
import { parseTitle } from '../src/catalog.ts'
import sectors from '../src/sectors.json' with { type: 'json' }
import { farParts } from './sectors.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const entries = Object.entries(portfolios).flatMap(([key, list]) => list.map((c) => ({ key, ...c })))
const label = (c) => c.key + ' ' + c.id + ' "' + c.name + '"'
const parsers = {
  betabyj: (title) => [parseTitle(title)].filter(Boolean),
  jaredsartini: parseJaredTitle,
  boulderinggems: parseGemsTitle,
  adistefano91: parseAlexTitle,
  rockclimbingaddict11: parseBaileyTitle,
}
/** Kilometers, accurate enough at the scale of an area. */
function km(a, b) {
  const rad = Math.PI / 180
  const x = (a[0] - b[0]) * Math.cos(((a[1] + b[1]) / 2) * rad) * 111.32
  return Math.hypot(x, (a[1] - b[1]) * 110.57)
}
/** Rough boxes, south, north, west and east, for where each region's climbs can be. */
const boxes = {
  CA: [32.4, 42.1, -124.5, -114.1],
  UT: [36.9, 42.1, -114.1, -109],
  AZ: [31.3, 37.1, -114.9, -109],
  NV: [35, 42.1, -120.1, -114],
  WA: [45.5, 49.1, -124.9, -116.9],
  OR: [41.9, 46.3, -124.7, -116.4],
  CO: [36.9, 41.1, -109.1, -102],
  WY: [40.9, 45.1, -111.1, -104],
  NY: [40.4, 45.1, -79.8, -71.8],
  RI: [41.1, 42.1, -71.9, -71.1],
  GA: [30.3, 35.1, -85.7, -80.7],
  AL: [30.1, 35.1, -88.6, -84.8],
  SC: [32, 35.3, -83.4, -78.4],
  TN: [34.9, 36.7, -90.4, -81.6],
  HI: [18.8, 22.3, -160.3, -154.7],
  BC: [48.2, 60.1, -139.1, -114],
  Portugal: [36.9, 42.2, -9.6, -6.1],
  Spain: [35.9, 43.9, -9.4, 3.4],
  France: [41.3, 51.2, -5.2, 9.6],
  Italy: [35.4, 47.1, 6.5, 18.6],
  Switzerland: [45.8, 47.9, 5.9, 10.6],
  'British Virgin Islands': [18.3, 18.8, -64.8, -64.2],
  'South Africa': [-34.9, -22.1, 16.4, 32.9],
}
const inside = ([lng, lat], [south, north, west, east]) =>
  lat >= south && lat <= north && lng >= west && lng <= east

// ---- Areas ----

/** Places a title can name that have no center on purpose: nobody knows where, or it isn't outdoors. */
const placeless = new Set(['Area unknown', 'Multiple areas', 'Buildering'])

test('every climb names an area in the table, apart from the few with no place', () => {
  const missing = entries.filter((c) => !areas[c.area] && !placeless.has(c.area))
  assert.deepEqual(missing.map(label), [])
  for (const c of entries.filter((c) => placeless.has(c.area))) assert.equal(c.point, null, label(c))
})

test('every area has climbs, a region and a unique spelling and address', () => {
  const used = new Set(entries.map((c) => c.area))
  assert.deepEqual(
    Object.keys(areas).filter((a) => !used.has(a)),
    [],
    'areas that no channel has a climb in',
  )
  const spellings = Object.groupBy([...Object.keys(areas), ...used], (a) =>
    normalize(a)
      .replace(/[^a-z0-9]/g, '')
      .replace(/s$/, ''),
  )
  for (const [key, names] of Object.entries(spellings))
    assert.equal(new Set(names).size, 1, 'one area spelled several ways: ' + [...new Set(names)])
  const slugs = Object.groupBy(Object.keys(areas), slug)
  for (const [address, names] of Object.entries(slugs))
    assert.equal(names.length, 1, address + ' is the address of ' + names)
  for (const [name, { region, center }] of Object.entries(areas)) {
    if (!center) continue
    assert.ok(region, name + ' has no region')
    assert.ok(boxes[region], name + ' is in a region with no known bounds: ' + region)
    assert.ok(inside(center, boxes[region]), name + ' has its center outside ' + region + ': ' + center)
  }
})

test('every mapped area has trails, and every trails file belongs to a mapped area', () => {
  // A climbing gym in San Diego has no trails to show.
  const gyms = new Set(['Mesa Rim Mission Valley'])
  const files = readdirSync(new URL('../public/trails/', import.meta.url)).map((f) =>
    f.replace(/\.json$/, ''),
  )
  const mapped = Object.keys(areas).filter((a) => areas[a].center && !gyms.has(a))
  assert.deepEqual(
    mapped.filter((a) => !files.includes(slug(a))),
    [],
  )
  assert.deepEqual(
    files.filter((f) => !Object.keys(areas).some((a) => areas[a].center && slug(a) === f)),
    [],
  )
})

test('the files keyed by area name only name areas that exist', () => {
  for (const file of ['climate', 'access', 'parking', 'starts']) {
    const stale = Object.keys(JSON.parse(read('../src/' + file + '.json'))).filter((a) => !areas[a])
    assert.deepEqual(stale, [], file + '.json names areas that are gone')
  }
  const used = new Set(entries.map((c) => c.id))
  assert.deepEqual(
    Object.keys(JSON.parse(read('../src/routes.json'))).filter((id) => !used.has(id)),
    [],
    'routes.json lists climbs that are gone',
  )
})

// ---- Coordinates ----

test('coordinates are real positions inside their region and near their area', () => {
  /** A boulder this far from its area's center is probably on the wrong continent. The farthest known is 30 km. */
  const reach = 40
  for (const c of entries) {
    if (!c.point) continue
    const [lng, lat] = c.point
    assert.ok(
      Number.isFinite(lng) && Number.isFinite(lat),
      label(c) + ' has a position that is not a number',
    )
    assert.equal(c.point.length, 2, label(c))
    assert.ok(lng !== 0 && lat !== 0, label(c) + ' sits on a zero coordinate')
    const { region, center } = areas[c.area]
    if (boxes[region])
      assert.ok(inside(c.point, boxes[region]), label(c) + ' is outside ' + region + ': ' + c.point)
    // A swapped pair lands in the wrong hemisphere or far outside the area.
    if (center)
      assert.ok(
        km(c.point, center) < reach,
        label(c) + ' is ' + km(c.point, center).toFixed(0) + ' km from ' + c.area,
      )
  }
})

test('a climb without a position of its own shows at its area center or the far part it is in', () => {
  for (const c of entries) {
    if (c.precise) continue
    const center = areas[c.area]?.center ?? null
    assert.deepEqual(c.point, sectors[c.area]?.[c.around] ?? center, label(c))
    if (c.around) assert.ok([c.crag, c.sector].includes(c.around), label(c))
  }
  for (const c of entries) if (c.precise) assert.equal(c.around, '', label(c))
})

// A climb from Laws Caramba Trail once showed in the middle of Idyllwild, 6 km from there.
test('far parts with unplaced climbs are on record, about where their placed climbs are', () => {
  const parts = farParts()
  assert.ok(parts.length > 10)
  for (const [area, name, point] of parts) {
    const kept = sectors[area]?.[name]
    assert.ok(kept, `${area}: ${name} is missing. Run node scripts/sectors.mjs`)
    assert.ok(km(kept, point) < 1, `${area}: ${name} has moved. Run node scripts/sectors.mjs`)
  }
  const unplaced = entries.filter((c) => !c.precise).map((c) => c.area + '|' + c.around)
  for (const [area, names] of Object.entries(sectors))
    for (const name of Object.keys(names)) assert.ok(unplaced.includes(area + '|' + name), name)
})

test('identical coordinates are only shared inside one area, and not by a crowd', () => {
  const byPoint = Object.groupBy(
    entries.filter((c) => c.precise),
    (c) => c.point.join(),
  )
  const channelsAt = {}
  for (const [point, group] of Object.entries(byPoint)) {
    assert.equal(
      new Set(group.map((c) => c.area)).size,
      1,
      point + ' is shared by ' + group.map((c) => c.area),
    )
    for (const c of group) channelsAt[c.key + '|' + point] = (channelsAt[c.key + '|' + point] ?? 0) + 1
  }
  // Sector coordinates are shared by a sector's climbs. The largest sector has 12.
  const crowd = Object.entries(channelsAt).filter(([, n]) => n > 14)
  assert.deepEqual(crowd, [], 'many climbs stacked on one spot')
})

// ---- Grades ----

const gradeForms = [
  /^V\d{1,2}[+-]?\??$/, // V5, V5+, V5-, V6?
  /^V\d{1,2}[-/]\d{1,2}$/, // V3-4, V3/4
  /^V\d{1,2}, V\d{1,2}$/, // a title naming two climbs with two grades
  /^V-(?:Easy|Green|Blue|Yellow)$/, // V-Easy and circuit colors
  /^5\.\d{1,2}[a-d]?[+-]?$/, // 5.10a, 5.10+, 5.9
  /^5\.\d{1,2}[a-d]\/[a-d]$/, // 5.10a/b
  /^\d[abc]\+?(?:\/\+)?$/i, // Fontainebleau: 6b+, 7a/+
  /^[3-9]$/, // Fontainebleau without a letter
  /^\d[ABC]\+?(?: ?\/ ?V\d+| ?\/V\d+)?$/, // 6B+ / V4
  /^\d[ABC]\+?\/V\d+$/,
]
test('every grade is in one of the scales the catalog reads', () => {
  for (const c of entries) {
    if (!c.grade) continue
    assert.ok(
      gradeForms.some((form) => form.test(c.grade)),
      label(c) + ' has the grade ' + JSON.stringify(c.grade),
    )
    assert.equal(c.grade, c.grade.trim())
    // "V-easy" and "V-Easy" would show as two grades.
    if (/^V-easy$/i.test(c.grade)) assert.equal(c.grade, 'V-Easy', label(c))
    const range = c.grade.match(/^V(\d+)[-/](\d+)$/)
    if (range)
      assert.equal(
        Number(range[2]),
        Number(range[1]) + 1,
        label(c) + ' has a range of more than two grades',
      )
    if (/^V\d+/.test(c.grade)) assert.ok(Number(c.grade.match(/V(\d+)/)[1]) <= 17, label(c))
  }
})

test('grades give every climb the filters and place on the difficulty scale the lists need', () => {
  /** Circuit colors have no place on the V scale, by design. */
  const circuit = /^V-(?:Green|Blue|Yellow)$/
  for (const c of entries) {
    assert.ok(c.filters.length > 0, label(c))
    if (!c.grade) assert.deepEqual(c.filters, ['Ungraded'], label(c))
    else if (!circuit.test(c.grade))
      assert.notEqual(c.difficulty, null, label(c) + ' cannot be ordered by grade')
    if (c.type === 'Route') assert.match(c.grade, /^5\./, label(c) + ' is a route without a route grade')
    // A grade in one scale is not both: Font grades only come from channels that use them.
    if (/^\d/.test(c.grade) && !/^5\./.test(c.grade))
      assert.ok(['adistefano91', 'betabyj'].includes(c.key), label(c) + ' has a Font grade')
  }
  const stars = {
    betabyj: [0, 1, 2, 3, 4],
    jaredsartini: [null, 1, 2, 3, 4],
    boulderinggems: [null],
    adistefano91: [null],
    rockclimbingaddict11: [null],
  }
  for (const c of entries)
    assert.ok(stars[c.key].includes(c.rating), label(c) + ' has the rating ' + c.rating)
})

// ---- Duplicates and links between channels ----

test('no channel lists a video twice, or numbers a climb twice', () => {
  for (const [key, videos] of Object.entries(uploads)) {
    const ids = videos.map((v) => v.id)
    assert.equal(new Set(ids).size, ids.length, key + ' has a video twice')
    for (const v of videos) assert.match(v.id, /^[-_\w]{11}$/, key + ' ' + v.id)
    // A re-upload of one video keeps its length. The same title and another length is another take.
    const takes = Object.groupBy(videos, (v) => normalize(v.title) + '|' + v.seconds)
    for (const [take, group] of Object.entries(takes))
      assert.equal(group.length, 1, key + ' repeats ' + take)
  }
  const ids = entries.map((c) => c.key + '|' + c.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('every video is long enough for its climbs, and its parts line up with its title', () => {
  for (const [key, videos] of Object.entries(uploads)) {
    for (const v of videos) {
      assert.ok(v.seconds > 0, key + ' ' + v.id + ' has no length')
      if (v.date) assert.match(v.date, /^\d{4}-\d\d-\d\d$/, key + ' ' + v.id)
      const starts = (v.chapters ?? []).map((c) => c.start)
      const timed = starts.filter((s) => s !== undefined)
      assert.deepEqual(
        timed,
        [...timed].sort((a, b) => a - b),
        key + ' ' + v.id + ' lists its chapters out of order',
      )
      for (const s of starts.filter((s) => s !== undefined))
        assert.ok(s >= 0 && s < v.seconds, key + ' ' + v.id + ' has a chapter at ' + s)
      // Details line up with the parts of the title. A longer list would leave some unused.
      if (key !== 'betabyj')
        assert.ok((v.details ?? []).length <= parsers[key](v.title).length, key + ' ' + v.id)
    }
  }
})

/** The same problem in two places is two climbs only if a guide says so. */
test('a guide page never puts one problem in two areas', () => {
  const byGuide = Object.groupBy(
    entries.filter((c) => /\/(route|climb)\//.test(c.guide) && !c.chapter),
    (c) => c.guide,
  )
  for (const [guide, group] of Object.entries(byGuide)) {
    // Humber Park is the trailhead above Idyllwild, and the channels file its boulders differently.
    const areaNames = new Set(group.map((c) => (c.area === 'Humber Park' ? 'Idyllwild' : c.area)))
    assert.equal(areaNames.size, 1, guide + ' is in ' + [...areaNames])
  }
})

const idx = Object.fromEntries(entries.map((c) => [c.key + '|' + c.id, c]))
/** Every name a climb answers to. */
function spellings(c) {
  const out = [c.name, c.aka, c.also]
  for (const n of [c.name, c.aka]) {
    const m = (n ?? '').match(/^(.+?)\s*\(a\.?k\.?a\.?,?\s*(.+)\)$/i)
    if (m) out.push(m[1], m[2])
  }
  return new Set(out.filter(Boolean).map((name) => bareName({ name })))
}
const pairs = channels.flatMap((home) => {
  const beyond = betaBeyond(home)
  return portfolios[home.key].flatMap((c) =>
    beyond(c).map(({ channel, climb }) => [
      idx[home.key + '|' + c.id],
      idx[channel.key + '|' + climb.id],
    ]),
  )
})

test('cross-channel pairs are in one area, near each other and graded alike', () => {
  assert.ok(pairs.length > 700, 'only ' + pairs.length + ' pairs')
  for (const [a, b] of pairs) {
    const where = label(a) + ' with ' + label(b)
    const area = (c) => (c.area === 'Humber Park' ? 'Idyllwild' : c.area)
    assert.equal(area(a), area(b), where)
    if (a.precise && b.precise)
      assert.ok(
        km(a.point, b.point) < 0.5,
        where + ' are ' + km(a.point, b.point).toFixed(2) + ' km apart',
      )
    if (a.guide && a.guide === b.guide) assert.equal(a.type, b.type, where + ' share a guide page')
    if (a.difficulty !== null && b.difficulty !== null)
      assert.ok(
        Math.abs(a.difficulty - b.difficulty) <= 2.5,
        where + ' differ by more than two and a half grades',
      )
  }
})

test('a pair on one guide page shares a name, except the reviewed few', () => {
  // Pairs on one guide page whose names share nothing, all read by hand. Most add a sector to one name
  // or are a longer video of the same problem.
  const reviewed = new Set(
    [
      // Names with an addition: "Moffat Problem/Chili Sauce", "(Xenophilia Area)".
      'jaredsartini m4XpmVsp4lI|adistefano91 e43oi3OWFfM',
      'jaredsartini Zmkwk9B6ZIQ|adistefano91 LZIN7m8GQiM',
      'jaredsartini qBvOIcRZ49Y|adistefano91 dPJBQshXUT0',
      'jaredsartini m4XpmVsp4lI|rockclimbingaddict11 TNSkw428AxY',
      'jaredsartini Zmkwk9B6ZIQ|rockclimbingaddict11 Soi1W-aK1Os',
      'jaredsartini aaVb7tnA0kM|boulderinggems qcKwn7_VGlc',
      // The same page for the sit start and its "Yabo".
      'betabyj PBm1FtI5A3s|adistefano91 ZpxIyIda8wQ',
      // A video of three problems, the first of which is the page's problem.
      'jaredsartini MoYs7KDWX3Y|boulderinggems BRik0YobkjE',
      'jaredsartini MoYs7KDWX3Y|adistefano91 2JzPUbk2xtc',
    ].flatMap((pair) => {
      const [a, b] = pair.split('|')
      return [pair, b + '|' + a]
    }),
  )
  const strangers = pairs.flatMap(([a, b]) => {
    const key = a.key + ' ' + a.id + '|' + b.key + ' ' + b.id
    const shared = [...spellings(a)].some((name) => spellings(b).has(name))
    return shared || reviewed.has(key) ? [] : [key + ': ' + a.name + ' | ' + b.name]
  })
  assert.deepEqual(strangers, [], 'These share no name')
})

test('a climb is paired both ways, unless it is one of several in a longer video with no start', () => {
  const found = new Set(pairs.map(([a, b]) => a.key + '|' + a.id + '|' + b.key))
  for (const [a, b] of pairs) {
    if (!found.has(b.key + '|' + b.id + '|' + a.key))
      assert.equal(a.timed, false, label(a) + ' finds ' + label(b) + ' but is not found back')
  }
  // Climbs on one problem page are paired across channels, unless the other has no moment to open.
  const problems = Object.groupBy(
    entries.filter((c) => /\/(route|climb)\//.test(c.guide) && c.timed),
    (c) => c.area + '|' + c.guide,
  )
  for (const group of Object.values(problems))
    for (const a of group)
      for (const b of group)
        if (a.key !== b.key && !a.chapter)
          assert.ok(
            pairs.some(([x, y]) => x === a && y.key === b.key),
            label(a) + ' has no match on ' + b.key,
          )
})

// ---- Assets ----

test('every video has a thumbnail, and no thumbnail is left over', () => {
  const have = readdirSync(new URL('../public/thumbs/', import.meta.url)).map((f) =>
    f.replace(/\.webp$/, ''),
  )
  const want = new Set(Object.values(uploads).flatMap((v) => v.map((x) => x.id)))
  assert.deepEqual(
    [...want].filter((id) => !have.includes(id)),
    [],
    'videos without a thumbnail',
  )
  assert.deepEqual(
    have.filter((id) => !want.has(id)),
    [],
    'thumbnails no video uses',
  )
  for (const id of want) {
    const file = readFileSync(new URL('../public/thumbs/' + id + '.webp', import.meta.url))
    assert.equal(file.toString('ascii', 8, 12), 'WEBP', id + ' is not a WebP image')
  }
})

// ---- Names ----

test('names, places and guides are clean text', () => {
  for (const c of entries) {
    for (const [field, value] of [
      ['name', c.name],
      ['area', c.area],
      ['sector', c.sector],
      ['crag', c.crag],
      ['aka', c.aka],
    ]) {
      assert.equal(value, value.trim(), label(c) + ' has stray space in its ' + field)
      assert.ok(!/\s{2,}/.test(value), label(c) + ' has double spaces in its ' + field)
      assert.ok(!/\p{Extended_Pictographic}/u.test(value), label(c) + ' has an emoji in its ' + field)
      assert.ok(
        !/[’‘“”]/.test(value),
        label(c) + ' has curly quotes in its ' + field + '; the channels use straight ones',
      )
    }
    assert.ok(c.name, label(c) + ' has no name')
    assert.ok(
      !/#[a-z]|\bshorts\b|\|\s*(?:beta|moonboard)|beta video|https?:|@\w/i.test(c.name),
      label(c) + ' has clutter in its name',
    )
    assert.ok(!/[-,:;|(]$|^[-,:;)|]/.test(c.name), label(c) + ' has punctuation hanging off its name')
    assert.equal((c.name.match(/\(/g) ?? []).length, (c.name.match(/\)/g) ?? []).length, label(c))
    assert.ok(
      c.guide === '' || /^https:\/\//.test(c.guide),
      label(c) + ' has a guide that is not a link',
    )
  }
})

test('the parts of a place are spelled one way within an area', () => {
  for (const field of ['sector', 'crag']) {
    const groups = Object.groupBy(
      entries.filter((c) => c[field]),
      (c) =>
        c.area +
        '|' +
        normalize(c[field])
          .replace(/^the /, '')
          .replace(/[^a-z0-9]/g, ''),
    )
    for (const [key, group] of Object.entries(groups))
      assert.equal(
        new Set(group.map((c) => c[field])).size,
        1,
        key + ' is spelled ' + [...new Set(group.map((c) => c[field]))].join(' and '),
      )
  }
})

test('raw titles keep the stray spaces the channels typed, and the parsers remove them', () => {
  // Five Jared and BoulderingGems titles have a double space, which must not reach the names.
  const messy = Object.entries(uploads).flatMap(([key, list]) =>
    list.filter((v) => /\s{2,}/.test(v.title) || v.title !== v.title.trim()).map((v) => ({ key, ...v })),
  )
  for (const v of messy)
    for (const part of parsers[v.key](v.title)) {
      assert.equal(part.name, part.name.replace(/\s+/g, ' ').trim(), v.id)
      assert.equal(part.area, part.area.replace(/\s+/g, ' ').trim(), v.id)
    }
})
// Leavenworth's weather once came from a ridge a kilometer above every boulder.
test('the weather of an area is for a height where somebody climbs', () => {
  const placed = Object.groupBy(
    Object.values(portfolios)
      .flat()
      .filter((c) => c.precise && c.point && facts.climate[c.area]),
    (c) => c.area,
  )
  const wrong = Object.entries(placed)
    .filter(([, list]) => list.length > 1 && list.every((c) => facts.heights[c.point.join()]))
    .map(([area]) => area)
  assert.deepEqual(wrong, [])
})

test('a climb that one channel places has that position on the others too', () => {
  const missing = channels.flatMap((channel) => {
    const beyond = betaBeyond(channel)
    return portfolios[channel.key]
      .filter((c) => !c.precise)
      .flatMap((c) => {
        const other = beyond(c).find((o) => o.climb.precise)
        return other ? [`${channel.key} ${c.id} "${c.name}" is placed by ${other.channel.key}`] : []
      })
  })
  assert.deepEqual(missing, [])
})

// A guide can put a boulder in the wrong canyon, and a title can name the wrong sector.
test('a climb is near the others of its sector, and no area borrows a sector from another', () => {
  const placed = Object.values(portfolios)
    .flat()
    .filter((c) => c.precise && c.point && c.sector)
  const far = Object.values(Object.groupBy(placed, (c) => c.area + '|' + c.sector)).flatMap((list) => {
    if (list.length < 3) return []
    const middle = [0, 1].map((i) => list.map((c) => c.point[i]).sort((a, b) => a - b)[list.length >> 1])
    return list.filter((c) => km(c.point, middle) > 8).map((c) => c.id + ' ' + c.name)
  })
  assert.deepEqual(far, [])
  // These names are common. Any other that shows up twice deserves a look.
  const common = ['The Beach', 'Trailside Boulders', 'Cathedral Boulders']
  const homes = Map.groupBy(Object.values(portfolios).flat(), (c) => c.sector)
  const shared = [...homes]
    .filter(([sector, list]) => sector && new Set(list.map((c) => c.area)).size > 1)
    .map(([sector]) => sector)
  assert.deepEqual(
    shared.filter((name) => !common.includes(name)),
    [],
  )
})

test('parking is near its area, and grades go from easy to hard', () => {
  for (const [area, places] of Object.entries(facts.parking)) {
    const points = Object.values(portfolios)
      .flat()
      .flatMap((c) => (c.area === area && c.point ? [c.point] : []))
    for (const [x, y, name] of places)
      assert.ok(
        points.some((point) => km(point, [x, y]) < 10),
        area + ' has its parking elsewhere: ' + name,
      )
  }
  const climb = (filters) => ({ type: 'Route', filters })
  assert.equal(areaInfo([climb(['5.10b']), climb(['5.10'])]).routes, '5.10–5.10b')
})
