// Public filters live in the address. A Saved search can match private notes, so it
// stays in the browser history entry, out of requests and copied links.
import { groupBy, mapRegion, searchText, slug, solid, type Climb } from './catalog.ts'
import { chapterCues, transferred, type Cruxes } from './crux.ts'
import { europeanTest } from './grades.ts'
import { isAdrift, isUnplaced, levelFor, placesAt, type Box } from './geo.ts'
import { noMarks, type Marks, type Notes } from './marks.ts'

export const pages = ['Explore', 'Areas', 'Compare', 'Saved'] as const
export type Page = (typeof pages)[number]
// Areas and places are looked up by name. A spot is a pin drawn at boulder scale or the visible map.
export type Scope =
  | { kind: 'area'; label: string }
  | { kind: 'region'; label: string }
  | { kind: 'place'; label: string; level: number }
  | { kind: 'spot'; label: string; box: Box; area: string }
  | { kind: 'map'; label: string; box: Box }
  | { kind: 'climb'; label: string; id: string }
export type Band = [string, string]
export type View = {
  circuit?: Band[]
  meet?: number
  page: Page
  shortlist?: string[]
  reply?: string
  q: string
  grade: string
  /** -1 includes every rating. null is unrated. */
  rating: number | null
  type: string
  sort: string
  scope: Scope | null
  /** Climbs in a list someone shared. */
  list: string[] | null
  /** Keep a shared itinerary when the recipient changes the display order. */
  plan?: boolean
  /** Notes and cues. Only a link to your own other device has these. */
  notes: Notes
  cruxes?: Cruxes
}

/** For one place or a saved list. Elsewhere the list keeps its featured order. */
export const walking = 'Walking order'
const last = (n: number | null) => n ?? -Infinity
export const sorts: Record<string, (a: Climb, b: Climb) => number> = {
  Featured: (a, b) => a.rank - b.rank,
  // Depends on the whole list, so `walkingOrder` does the work where this makes sense.
  [walking]: (a, b) => a.rank - b.rank,
  Newest: (a, b) => a.position - b.position,
  'Highest rated': (a, b) => (b.rating ?? -1) - (a.rating ?? -1),
  Hardest: (a, b) => (a.difficulty === b.difficulty ? 0 : last(b.difficulty) - last(a.difficulty)),
  Easiest: (a, b) =>
    a.difficulty === b.difficulty ? 0 : (a.difficulty ?? Infinity) - (b.difficulty ?? Infinity),
  'Name (A–Z)': (a, b) => a.name.localeCompare(b.name),
}
/** Orders by the visitor's own marks, the date or the weather, and the page that each belongs to. */
const ownOrders: Record<string, Page> = {
  'Most cruxes': 'Saved',
  'Most saved': 'Areas',
  'In season': 'Areas',
  'Driest weekend': 'Areas',
}
export const blank: View = {
  page: 'Explore',
  q: '',
  grade: '',
  rating: -1,
  type: '',
  sort: 'Featured',
  scope: null,
  list: null,
  notes: {},
}

export const boulderGrade = (g: string) =>
  g === 'V-Easy' ? -1 : /^V\d+$/.test(g) ? Number(g.slice(1)) : null
const routeGrade = /^5\.\d+(?:[a-d](?:\/[b-d])?)?$/
export const isBoulderGrade = (g: string) => boulderGrade(g) !== null
/** Both ends of "V3-V5". A single grade is a range of one. */
export function gradeRange(grade: string): [number, number] | null {
  const [, from, to] = grade.match(/^(V-Easy|V\d+)(?:-(V\d+))?$/) ?? []
  if (!from) return null
  const ends = [boulderGrade(from)!, boulderGrade(to ?? from)!]
  return [Math.min(...ends), Math.max(...ends)]
}
export const gradeLabel = (grade: string) => grade.replace(/(?<=V-Easy|V\d+)-(?=V\d)/, '–')
// Filtering asks about every climb, and the catalog has few distinct grades. Read each once.
const ranges = new Map<string, [number, number] | null>()
const values = new Map<string, number | null>()
function cached<T>(map: Map<string, T>, key: string, read: (key: string) => T) {
  if (map.has(key)) return map.get(key)!
  const value = read(key)
  map.set(key, value)
  return value
}
/** Routes are graded finely, as in 5.10a to 5.10d. The grade filter takes them by their number. */
export const wholeGrade = (g: string) => g.match(/^5\.\d+/)?.[0] ?? g
export function matchesGrade(c: Pick<Climb, 'filters'>, grade: string) {
  if (!grade) return true
  const range = cached(ranges, grade, gradeRange)
  if (!range) return c.filters.some((g) => g === grade || wholeGrade(g) === grade)
  return c.filters.some((g) => {
    const value = cached(values, g, boulderGrade)
    return value !== null && value >= range[0] && value <= range[1]
  })
}
/** The first choice picks a grade, the second stretches it to a range, the third starts over. */
export function extendGrade(current: string, next: string) {
  const range = gradeRange(current)
  if (current === next) return ''
  if (!range || range[0] !== range[1] || !isBoulderGrade(next)) return next
  const ends = [current, next].sort((a, b) => boulderGrade(a)! - boulderGrade(b)!)
  return ends.join('-')
}

/** A search as typed, without what only separates its words, as in "Bishop, V 3" or "Iron Man (V4)". */
export const tidy = (q: string) =>
  searchText(q)
    // A slash joins the names of two climbs, or two grades.
    .replace(/(?<=\p{L}{2}|\s)\/(?=\p{L}{2}|\s)/gu, ' ')
    .replace(/[,;()[\]\s]+/g, ' ')
    .replace(/\bv (?=\d)/g, 'v')
    .trim()
/** A search in words, where "v3 to v5" is one of them and "near" and "the" are none. */
export function wordsOf(q: string) {
  const words = tidy(q)
    .replace(/\b(v\d+|vb)\s*(?:-|–|\bto\b)\s*(v?\d+)\b/g, '$1-$2')
    .replace(/\b(sds|sit[ -]?start)\b/g, 'sit')
    .split(/\s+/)
    .filter(Boolean)
  const found = words.filter((word) => word !== 'near' && word !== 'the')
  return found.length ? found : words
}
/** A name or a search to compare by `nameRank`, as people rarely type "The". */
export const rankText = (text: string) => tidy(text).replace(/^the (?=.)/, '')
/** How well a climb's own name answers a search: exactly, from its start, somewhere or not at all.
 * Both come from `rankText`. */
export function nameRank(name: string, query: string) {
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  // The rest of the search can say where it is, as in "Swing Dance Tramway".
  if (name && (query.startsWith(name + ' ') || query.endsWith(' ' + name))) return 1
  if (name.includes(query)) return 2
  return 3
}
/** "v4+" means V4 and up, which includes climbs graded V4+. */
const andUp = /^v(\d+)\+$/
function vGrade(word: string) {
  if (word === 'vb') return 'V-Easy'
  const easy = word.match(/^vb-v?(\d+)$/)
  if (easy) return 'V-Easy-V' + easy[1]
  const grade = word.match(/^v(\d+)(?:[-–]v?(\d+))?$/)
  return grade ? 'V' + grade[1] + (grade[2] ? '-V' + grade[2] : '') : ''
}

/** A grade-only search travels with a comparison. Preserve both tests when a
 * split grade can satisfy a search and a different Grade filter. */
export function comparisonFilters({ q, grade, type, rating }: View) {
  const word = wordsOf(q).join(' ')
  const v = vGrade(word)
  const query =
    v ||
    (europeanTest(word) || andUp.test(word) || /^5\.\d+[a-d]?[+-]?$/i.test(q.trim()) ? q.trim() : '')
  return {
    filters: { ...blank, type, rating, grade: grade || v, q: v && (!grade || grade === v) ? '' : query },
    omitted: !!word && !query,
  }
}

// "v3" means the grade itself, so it never matches V10 and up. Other words match anywhere.
function wordTest(word: string): (c: Climb) => boolean {
  const grade = vGrade(word)
  if (grade) return (c) => matchesGrade(c, grade)
  const [, from] = word.match(andUp) ?? []
  if (from) return (c) => matchesGrade(c, 'V' + from + '-V99')
  const european = europeanTest(word)
  if (european) return european
  // "Swing Dance" can be typed as one word. A short one would match the start of too many names.
  const joined = solid(word)
  if (joined.length < 5) return (c) => c.search.includes(word)
  return (c) => c.search.includes(word) || c.joined.includes(' ' + joined)
}
export function searchTest(q: string) {
  const tests = wordsOf(q).map(wordTest)
  return (c: Climb) => tests.every((test) => test(c))
}

/** Suppress matches as well as snippets for every chapter of a protected video. */
export function searchableMarks(marks: Marks, hidden: Set<string>) {
  if (!hidden.size) return marks
  const visible = (id: string) => !hidden.has(id.split('~')[0])
  return {
    ...marks,
    notes: Object.fromEntries(Object.entries(marks.notes).filter(([id]) => visible(id))),
    cruxes: Object.fromEntries(Object.entries(marks.cruxes ?? {}).filter(([id]) => visible(id))),
  }
}

/** A long text from just before the first word that matches, since a row shows only two lines. */
function from(text: string, matches: (word: string) => boolean) {
  const words = [...text.matchAll(/\S+/g)]
  const first = words.findIndex(([word]) => matches(searchText(word)))
  if (first < 0 || words[first].index < 50) return text
  return '… ' + text.slice(words[first - 3]?.index ?? words[first].index)
}
/** Return the private field that explains a match, or an empty string for a catalog match.
 * As in Explore, a grade word always tests the climb's grade. */
export function savedMatch(q: string, marks: Marks) {
  const tests = wordsOf(q).map(wordTest)
  return (c: Climb) => {
    let missing = tests.filter((test) => !test(c))
    if (!missing.length) return ''
    const fields = [
      ['Note', marks.notes[c.id]],
      ...chapterCues(c, marks.cruxes).map((item) => ['Cue', item.cue]),
    ]
    const matched = []
    for (const [label, text] of fields) {
      if (!text) continue
      const field = { ...c, search: searchText(text) }
      const left = missing.filter((test) => !test(field))
      if (left.length === missing.length) continue
      const gone = missing.filter((test) => !left.includes(test))
      matched.push(
        label + ' · ' + from(text, (word) => gone.some((test) => test({ ...c, search: word }))),
      )
      if (!left.length) return matched.join(' · ')
      missing = left
    }
  }
}

/** Edits needed to turn one word into another, giving up once past the limit. */
function distance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const swap =
        i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : Infinity
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), swap)
    }
    if (Math.min(...next) > limit) return limit + 1
    before = row
    row = next
  }
  return row[b.length]
}
const vocabularies = new WeakMap<Climb[], Map<string, number>>()
function vocabulary(list: Climb[]) {
  let words = vocabularies.get(list)
  if (!words) {
    words = new Map()
    for (const c of list)
      for (const word of new Set(c.search.match(/[\p{L}\d]{3,}/gu)))
        words.set(word, (words.get(word) ?? 0) + 1)
    vocabularies.set(list, words)
  }
  return words
}
const names = new WeakMap<Climb[], Map<string, string>>()
/** The names of climbs and areas, found by their letters alone. */
function nameIndex(list: Climb[]) {
  let index = names.get(list)
  if (!index) {
    index = new Map(
      list.flatMap((c) => [c.name, c.area]).map((name) => [solid(searchText(name)), tidy(name)]),
    )
    names.set(list, index)
  }
  return index
}
/** A nearby spelling that has results, for a query that has none. */
export function suggest(q: string, list: Climb[]) {
  const words = vocabulary(list)
  const named = nameIndex(list)
  const typed = tidy(q)
  // Only the spaces are different, as in "white fl ight".
  const whole = named.get(solid(typed))
  if (whole && whole !== typed && list.some(searchTest(whole))) return whole
  // A hyphen joins two words, each with a spelling of its own.
  const parts = wordsOf(typed.replace(/(?<=\p{L}{2})-(?=\p{L}{2})/gu, ' '))
  // A short word is near too many others to go by, unless a longer one comes with it.
  const long = parts.filter((word) => word.length > 3 && !vGrade(word)).length
  const least = long ? 3 : 4
  // For each word, itself and what it could stand for, by the number of edits.
  const options = parts.map((word) => {
    const test = wordTest(word)
    const found = [{ text: word, edits: 0, uses: 0, test }]
    // Two longer words name a climb without the one between them, as in "leap off logic".
    if (long > 1 && word.length < 4 && /^\p{L}+$/u.test(word) && !vGrade(word))
      found.push({ text: '', edits: 1.5, uses: 0, test: () => true })
    // Ratings have a filter of their own, and no search finds them.
    if (word.length < least || /^stars?$/.test(word) || vGrade(word)) return found
    const apart = named.get(word)
    if (apart && apart !== word)
      found.push({ text: apart, edits: 0.5, uses: 0, test: searchTest(apart) })
    const limit = word.length < 8 ? 1 : 2
    for (const [text, uses] of words) {
      const edits = distance(word, text, limit)
      if (!edits || edits > limit) continue
      // As a word of its own, since "old" is no better than "cold" for "cld".
      const whole = new RegExp(`(?<![\\p{L}\\d])${text}(?![\\p{L}\\d])`, 'u')
      found.push({ text, edits, uses, test: (c) => c.search.includes(text) && whole.test(c.search) })
    }
    return found.sort((a, b) => a.edits - b.edits || b.uses - a.uses)
  })
  // The climb that takes the fewest edits has all of the words, not just each of them somewhere.
  let best = ''
  let score = Infinity
  for (const c of list) {
    let edits = 0
    let uses = 0
    const fixed = []
    for (const choices of options) {
      const choice = choices.find(({ test }) => test(c))
      if (!choice) break
      edits += choice.edits
      uses += Math.min(choice.uses, 99)
      fixed.push(choice.text)
    }
    const value = edits - uses / 1000
    if (fixed.length < options.length || !edits || value >= score) continue
    score = value
    best = fixed.filter(Boolean).join(' ')
  }
  return best && list.some(searchTest(best)) ? best : ''
}

// Addresses round coordinates, so a climb on the very edge needs a meter of slack.
const slack = 1e-5
const inside = ([x, y]: number[], [west, south, east, north]: Box) =>
  x >= west - slack && x <= east + slack && y >= south - slack && y <= north + slack
/** Every climb in a scope, whatever the other filters are. */
export function scopeItems(scope: Scope, list: Climb[]): Climb[] {
  if (scope.kind === 'region')
    return scope.label === 'World' ? list : list.filter((c) => c.point && mapRegion(c) === scope.label)
  if (scope.kind === 'area') return list.filter((c) => c.area === scope.label)
  if (scope.kind === 'climb') return list.filter((c) => c.id === scope.id)
  if (scope.kind === 'map') return list.filter((c) => c.point && inside(c.point, scope.box))
  if (scope.kind === 'spot') {
    // Climbs without a spot of their own sit at the center of the area, under a pin of their own.
    const adrift = isUnplaced(scope.label)
    return list.filter(
      (c) => c.area === scope.area && c.point && isAdrift(c) === adrift && inside(c.point, scope.box),
    )
  }
  // Some names cover more ground when zoomed out, so start at the level where the pin was drawn.
  for (const level of [scope.level, 7, 6, 5, 3]) {
    const match = placesAt(list, level).find(([name]) => name === scope.label)
    if (match) return match[1]
  }
  return []
}
/**
 * Describe a pin by where it is, so that later filter changes apply to the whole place.
 * `listed` holds the climbs that the pins were drawn from.
 */
export function scopeOf(label: string, items: Climb[], listed: Climb[], zoom: number): Scope {
  const { area } = items[0]
  if (items.some((c) => c.area !== area)) return { kind: 'place', label, level: levelFor(listed, zoom) }
  if (listed.filter((c) => c.area === area && c.point).length === items.length)
    return { kind: 'area', label: area }
  const points = items.flatMap((c) => (c.point ? [c.point] : []))
  const lng = points.map((p) => p[0])
  const lat = points.map((p) => p[1])
  return {
    kind: 'spot',
    label,
    area,
    box: [Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)],
  }
}

type Skip = 'grade' | 'rating' | 'type'
/** Skip one filter to count what each of its options would show. */
export function filterClimbs(list: Climb[], view: View, marks: Marks = noMarks, skip?: Skip) {
  const only = view.page === 'Saved' ? new Set(view.list ?? marks.saved) : null
  const test = searchTest(view.q)
  const personal = only && !view.list && view.q ? savedMatch(view.q, marks) : null
  const matches = (c: Climb) => {
    if (personal) return personal(c) !== undefined
    const note = only && view.list && view.notes[c.id]
    return test(note ? { ...c, search: c.search + ' ' + searchText(note) } : c)
  }
  return (view.scope ? scopeItems(view.scope, list) : list).filter(
    (c) =>
      (!only || only.has(c.id)) &&
      (skip === 'grade' || matchesGrade(c, view.grade)) &&
      (skip === 'rating' || view.rating === -1 || c.rating === view.rating) &&
      (skip === 'type' || !view.type || c.type === view.type) &&
      matches(c),
  )
}
export const isFiltered = (v: View) => !!(v.grade || v.type || v.q || v.rating !== -1 || v.scope)

const keys = [
  'page',
  'shortlist',
  'reply',
  'circuit',
  'meet',
  'q',
  'grade',
  'rating',
  'type',
  'sort',
  'area',
  'region',
  'place',
  'level',
  'spot',
  'map',
  'pin',
  'list',
  'plan',
  'cruxes',
  'check',
  // Sends, their days and attempt notes from older versions. Never read, and cleared on writing.
  'show',
  'day',
  'bucket',
  'done',
  'dates',
  'practice',
]
const note = 'note.'
/** Parts of a view that `fold` moved behind the #. Older links may start with a part no longer read. */
export const folded = /^#(reply=|list=|day=|dates=|cruxes=|practice=|note\.)/
/** Write a view into the current query, leaving the channel and unrelated parameters alone. */
export function writeView(view: View, query: string) {
  const params = new URLSearchParams(query)
  for (const key of [...params.keys()])
    if (keys.includes(key) || key.startsWith(note)) params.delete(key)
  const set = (key: string, value: string) => value && params.set(key, value)
  const { scope } = view
  if (view.page === 'Areas' || view.page === 'Saved') set('page', view.page.toLowerCase())
  if (scope?.kind === 'area' && view.page === 'Explore' && view.circuit) {
    set('circuit', view.circuit.map((b) => b.join('~')).join(',') || 'setup')
    if (view.meet && view.circuit.length) set('meet', String(view.meet))
  }
  if (view.shortlist) set('shortlist', view.shortlist.map(slug).join('.'))
  if (view.shortlist && view.reply) set('reply', view.reply)
  if (view.page !== 'Saved') set('q', view.q.trim())
  set('grade', view.grade)
  if (view.rating !== -1) set('rating', view.rating === null ? 'unrated' : String(view.rating))
  set('type', view.type)
  if (view.sort !== blank.sort) set('sort', view.sort)
  if (scope?.kind === 'region') set('region', scope.label)
  if (scope?.kind === 'area') set('area', scope.label)
  if (scope?.kind === 'place') {
    set('place', scope.label)
    set('level', String(scope.level))
  }
  if (scope?.kind === 'climb') set('pin', scope.id)
  if (scope?.kind === 'spot') {
    set('area', scope.area)
    set('spot', scope.label)
  }
  if (scope && 'box' in scope) set('map', scope.box.map((n) => Number(n.toFixed(5))).join(','))
  if (view.list) {
    // Older links used Walking order to mark a day plan. Only write exceptions.
    if (!!view.plan !== (view.sort === walking)) set('plan', view.plan ? '1' : '0')
    set('list', view.list.join('.'))
    for (const id of view.list) set(note + id, view.notes[id] ?? '')
    if (view.cruxes) {
      const videos = new Set(view.list.map((id) => id.split('~')[0]))
      const entries = Object.entries(view.cruxes).filter(([id]) => videos.has(id))
      if (entries.length) set('cruxes', JSON.stringify(Object.fromEntries(entries)))
    }
  }
  const text = params.toString().replaceAll('%2C', ',')
  return text && '?' + text
}
/**
 * What follows the # in an address is never sent to a server. Notes and cues are private, so they go
 * there.
 * So does a long list, since servers refuse addresses of about 8,000 characters.
 */
export function fold(query: string) {
  const params = new URLSearchParams(query)
  const take = (wanted: (key: string) => boolean) => {
    const taken = [...params].filter(([key]) => wanted(key))
    for (const [key] of taken) params.delete(key)
    return taken
  }
  const notes = take((key) => key.startsWith(note))
  const texts = take((key) => key === 'reply' || key === 'cruxes')
  const long = params.toString().length >= 6000
  const lists = long ? take((key) => key === 'list') : []
  const hidden = new URLSearchParams([...lists, ...notes, ...texts])
  // Safari before 17 can't count them.
  return hidden.toString() ? '?' + params + '#' + hidden : query
}
/** A number for the list, notes and cruxes in a query, which changes when any of it is lost. */
function sumOf(params: URLSearchParams) {
  let sum = 0
  for (const [key, value] of params)
    if (key === 'list' || key === 'cruxes' || key.startsWith(note))
      for (const c of key + value + ' ') sum = (Math.imul(sum, 31) + c.codePointAt(0)!) >>> 0
  return sum.toString(36)
}
/** Puts that number first in a link meant for another device. Messages can cut off a long address. */
export const seal = (query: string) =>
  '?check=' + sumOf(new URLSearchParams(query)) + '&' + query.replace('?', '')
/** Whether part of such a link is missing. Links from older versions don't say. */
export function cutShort(query: string) {
  const params = new URLSearchParams(query)
  return params.has('check') && params.get('check') !== sumOf(params)
}
/** Read a view back. Anything the catalog does not recognize is ignored. */
export function readView(query: string, hash: string, list: Climb[], savedQuery = ''): View {
  const params = new URLSearchParams(query + (folded.test(hash) ? '&' + hash.slice(1) : ''))
  const get = (key: string) => params.get(key) ?? ''
  const named = pages.find((p) => p.toLowerCase() === get('page').toLowerCase())
  const page = named !== 'Saved' && /^#compare(\/|$)/.test(hash) ? 'Compare' : (named ?? 'Explore')
  const grade = get('grade')
  const rating = get('rating')
  const stars = rating === 'unrated' ? null : /^[0-4]$/.test(rating) ? Number(rating) : -1
  // Links from before send tracking was removed can ask for its sort by its old name.
  const asked = get('sort') === 'Most to do' ? 'Most saved' : get('sort')
  const sort = [...Object.keys(sorts), ...Object.keys(ownOrders)].find((s) => s === asked)
  const box = get('map').split(',').map(Number)
  const real =
    box.length === 4 && box.every(Number.isFinite) && [box[1], box[3]].every((y) => Math.abs(y) <= 90)
  const boxed = get('map') && real ? (box as Box) : null
  const pin = list.find((c) => c.id === get('pin'))
  let scope: Scope | null = null
  if (pin) scope = { kind: 'climb', label: pin.name, id: pin.id }
  else if (boxed && get('spot'))
    scope = { kind: 'spot', label: get('spot'), area: get('area'), box: boxed }
  else if (boxed) scope = { kind: 'map', label: 'Map view', box: boxed }
  else if (get('area')) {
    const wanted = slug(get('area'))
    const label = list.find((c) => slug(c.area) === wanted)?.area ?? ''
    scope = { kind: 'area', label }
  } else if (get('place'))
    scope = { kind: 'place', label: get('place'), level: Number(get('level')) || 7 }
  else if (get('region') && (page === 'Explore' || page === 'Areas'))
    scope = { kind: 'region', label: get('region') }
  if (scope && scope.kind !== 'map' && !scopeItems(scope, list).length) scope = null
  const ids = new Set(list.map((c) => c.id))
  const listed = (key: string) => [...new Set(get(key).split('.'))].filter((id) => ids.has(id))
  const shared = listed('list')
  const type = list.some((c) => c.type === get('type')) ? get('type') : ''
  if (get('circuit') && scope?.kind === 'area' && page === 'Explore' && !shared.length) {
    const value = get('circuit')
    if (value === 'setup') return { ...blank, scope, type, circuit: [] }
    const bands = value.split(',').map((b) => b.split('~'))
    const order = gradeOrder(list)
    const valid = (b: string[]): b is Band =>
      b.length === 2 &&
      order.includes(b[0]) &&
      order.indexOf(b[0]) <= order.indexOf(b[1]) &&
      (b.every(isBoulderGrade) || b.every((g) => g.startsWith('5.')))
    if (bands.length >= 2 && bands.length <= 4 && bands.every(valid))
      return {
        ...blank,
        scope,
        type,
        circuit: bands,
        ...(/^[1-4]$/.test(get('meet')) && { meet: Number(get('meet')) }),
      }
  }
  const shortlist: string[] = []
  if (get('shortlist') && !shared.length && (page === 'Areas' || page === 'Explore')) {
    const names = new Map([...new Set(list.map((c) => c.area))].map((area) => [slug(area), area]))
    for (const key of new Set(get('shortlist').split('.'))) {
      const area = names.get(key)
      if (area) shortlist.push(area)
      if (shortlist.length === 4) break
    }
  }
  return {
    page: shared.length ? 'Saved' : page,
    ...(shortlist.length >= 2 && { shortlist }),
    ...(shortlist.length >= 2 && get('reply') && { reply: get('reply') }),
    q: get('q') || (page === 'Saved' || shared.length ? savedQuery : ''),
    // Another channel's grade is worth saying nothing matches. A misspelled one is not.
    grade:
      gradeRange(grade) || routeGrade.test(grade) || list.some((c) => c.filters.includes(grade))
        ? grade
        : '',
    // A filter without a control would be hard to undo.
    rating: list.some((c) => c.rating !== null) ? stars : -1,
    type,
    sort: sort ?? blank.sort,
    scope,
    list: shared.length ? shared : null,
    ...(shared.length && (get('plan') === '1' || (sort === walking && get('plan') !== '0'))
      ? { plan: true }
      : {}),
    ...(get('cruxes') && {
      cruxes: transferred(
        get('cruxes'),
        new Map(list.filter((c) => shared.includes(c.id)).map((c) => [c.videoId, c.seconds])),
      ),
    }),
    notes: Object.fromEntries(shared.map((id) => [id, get(note + id)]).filter(([, text]) => text)),
  }
}

const numeric = new Intl.Collator('en', { numeric: true })
export const gradeOrder = (list: Climb[]) =>
  groupBy(
    list.flatMap((c) => c.filters),
    (g) => g,
  )
    .map(([g]) => g)
    .sort((a, b) => {
      const kind = (v: string) =>
        isBoulderGrade(v) ? 0 : v.startsWith('V-') ? 1 : v === 'Ungraded' ? 3 : 2
      return (
        kind(a) - kind(b) || (boulderGrade(a) ?? 0) - (boulderGrade(b) ?? 0) || numeric.compare(a, b)
      )
    })
