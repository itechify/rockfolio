// Public filters live in the address. A Saved search can match private notes, so it
// stays in the browser history entry, out of requests and copied links.
import { groupBy, mapRegion, normalize, slug, type Climb } from './catalog.ts'
import {
  chapterCues,
  cueHistory,
  readPractice,
  type Practice,
  transferred,
  type Cruxes,
} from './crux.ts'
import { europeanTest } from './grades.ts'
import { clusters, unplaced, type Box } from './geo.ts'
import {
  isDate,
  isSent,
  sendDays,
  sendId,
  sentRows,
  noMarks,
  type Dates,
  type Marks,
  type Notes,
} from './marks.ts'

export const pages = ['Explore', 'Areas', 'Compare', 'Saved'] as const
export type Page = (typeof pages)[number]
export const shows = ['all', 'todo', 'sent'] as const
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
  /** A sends chart counts a split climb only at its first grade. */
  bucket?: boolean
  /** -1 includes every rating. null is unrated. */
  rating: number | null
  type: string
  sort: string
  scope: Scope | null
  /** Part of the saved list. */
  show: (typeof shows)[number]
  /** A selected day in the visitor’s own send calendar. */
  day: string
  /** Climbs in a list someone shared. */
  list: string[] | null
  /** Keep a shared itinerary when the recipient changes the display order. */
  plan?: boolean
  /** Which of those were sent and when, and notes. Only a link to your own other device has these. */
  done: string[]
  dates: Dates
  repeats?: Marks['repeats']
  notes: Notes
  cruxes?: Cruxes
  practice?: Practice
}

/** For one place or a saved list. Elsewhere the list keeps its featured order. */
export const walking = 'Walking order'
const last = (n: number | null) => n ?? -Infinity
export const sorts: Record<string, (a: Climb, b: Climb) => number> = {
  Featured: (a, b) => a.rank - b.rank,
  Newest: (a, b) => a.position - b.position,
  'Highest rated': (a, b) => (b.rating ?? -1) - (a.rating ?? -1),
  Hardest: (a, b) => (a.difficulty === b.difficulty ? 0 : last(b.difficulty) - last(a.difficulty)),
  Easiest: (a, b) =>
    a.difficulty === b.difficulty ? 0 : (a.difficulty ?? Infinity) - (b.difficulty ?? Infinity),
  'Name (A–Z)': (a, b) => a.name.localeCompare(b.name),
  // Depends on the whole list, so `walkingOrder` does the work where this makes sense.
  [walking]: (a, b) => a.rank - b.rank,
}
/** Orders by the visitor's own marks, the date or the weather, and the page that each belongs to. */
export const ownOrders: Record<string, Page> = {
  'Last sent': 'Saved',
  'Most cruxes': 'Saved',
  'Most to do': 'Areas',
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
  show: 'all',
  day: '',
  list: null,
  done: [],
  dates: {},
  notes: {},
}

export const boulderGrade = (g: string) =>
  g === 'V-Easy' ? -1 : /^V\d+$/.test(g) ? Number(g.slice(1)) : null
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
export function matchesGrade(c: Pick<Climb, 'filters'>, grade: string) {
  if (!grade) return true
  const range = cached(ranges, grade, gradeRange)
  if (!range) return c.filters.includes(grade)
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

function vGrade(word: string) {
  const grade = word.match(/^v(\d+)(?:[-–]v?(\d+))?$/)
  return grade ? 'V' + grade[1] + (grade[2] ? '-V' + grade[2] : '') : ''
}

/** A grade-only search travels with a comparison. Preserve both tests when a
 * split grade can satisfy a search and a different Grade filter. */
export function comparisonFilters({ q, grade, type, rating }: View) {
  const word = normalize(q)
  const v = vGrade(word)
  const query = v || (europeanTest(word) || /^5\.\d+[a-d]?[+-]?$/i.test(q.trim()) ? q.trim() : '')
  return {
    filters: { ...blank, type, rating, grade: grade || v, q: v && (!grade || grade === v) ? '' : query },
    omitted: !!word && !query,
  }
}

// "v3" means the grade itself, so it never matches V10 and up. Other words match anywhere.
function wordTest(word: string): (c: Climb) => boolean {
  const grade = vGrade(word)
  if (grade) return (c) => matchesGrade(c, grade)
  return europeanTest(word) ?? ((c) => c.search.includes(word))
}
export function searchTest(q: string) {
  const tests = normalize(q).split(/\s+/).filter(Boolean).map(wordTest)
  return (c: Climb) => tests.every((test) => test(c))
}

/** Suppress matches as well as snippets for every chapter of a protected video. */
export function searchableMarks(marks: Marks, hidden: Set<string>) {
  if (!hidden.size) return marks
  const visible = (id: string) => !hidden.has(id.split('~')[0])
  return {
    ...marks,
    notes: Object.fromEntries(Object.entries(marks.notes).filter(([id]) => visible(id))),
    practice: Object.fromEntries(Object.entries(marks.practice ?? {}).filter(([id]) => visible(id))),
    cruxes: Object.fromEntries(Object.entries(marks.cruxes ?? {}).filter(([id]) => visible(id))),
  }
}

/** Return the private field that explains a match, or an empty string for a catalog match.
 * As in Explore, a grade word always tests the climb's grade. */
export function savedMatch(q: string, marks: Marks) {
  const tests = normalize(q).split(/\s+/).filter(Boolean).map(wordTest)
  return (c: Climb) => {
    let missing = tests.filter((test) => !test(c))
    if (!missing.length) return ''
    const fields = [
      ['Note', marks.notes[c.id]],
      ...cueHistory(marks, c.id)
        .filter((e) => e.kind === 'correction')
        .reverse()
        .map((e) => ['Correction', e.text]),
      ...chapterCues(c, marks.cruxes).map((item) => ['Cue', item.cue]),
    ]
    const matched = []
    for (const [label, text] of fields) {
      if (!text) continue
      const field = { ...c, search: normalize(text) }
      const left = missing.filter((test) => !test(field))
      if (left.length === missing.length) continue
      matched.push(label + ' · ' + text)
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
/** A nearby spelling that has results, for a query that has none. */
export function suggest(q: string, list: Climb[]) {
  const words = vocabulary(list)
  const fixed = normalize(q)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length < 4 || list.some((c) => c.search.includes(word))) return word
      const limit = word.length < 8 ? 1 : 2
      let best = word
      let score = Infinity
      for (const [candidate, uses] of words) {
        const edits = distance(word, candidate, limit)
        const value = edits - Math.min(uses, 99) / 100
        if (edits <= limit && value < score) {
          best = candidate
          score = value
        }
      }
      return best
    })
    .join(' ')
  return fixed !== normalize(q) && list.some(searchTest(fixed)) ? fixed : ''
}

// Addresses round coordinates, so a climb on the very edge needs a meter of slack.
const slack = 1e-5
const inside = ([x, y]: number[], [west, south, east, north]: Box) =>
  x >= west - slack && x <= east + slack && y >= south - slack && y <= north + slack
/** Every climb in a scope, whatever the other filters are. */
export function scopeItems(scope: Scope, list: Climb[]): Climb[] {
  if (scope.kind === 'region')
    return scope.label === 'World' ? list : list.filter((c) => mapRegion(c) === scope.label)
  if (scope.kind === 'area') return list.filter((c) => c.area === scope.label)
  if (scope.kind === 'climb') return list.filter((c) => c.id === scope.id)
  if (scope.kind === 'map') return list.filter((c) => c.point && inside(c.point, scope.box))
  if (scope.kind === 'spot') {
    // Climbs without a spot of their own sit at the center of the area, under a pin of their own.
    const vague = scope.label === unplaced
    return list.filter(
      (c) => c.area === scope.area && c.point && c.precise === !vague && inside(c.point, scope.box),
    )
  }
  // Some names cover more ground when zoomed out, so start at the level where the pin was drawn.
  for (const level of [scope.level, 7, 6, 5, 3]) {
    const match = clusters(list, level).find((p) => p.label === scope.label)
    if (match) return match.items
  }
  return []
}
/**
 * Describe a pin by where it is, so that later filter changes apply to the whole place.
 * `listed` holds the climbs that the pins were drawn from.
 */
export function scopeOf(label: string, items: Climb[], listed: Climb[], zoom: number): Scope {
  const { area } = items[0]
  if (items.some((c) => c.area !== area))
    return { kind: 'place', label, level: zoom < 4 ? 3 : zoom < 5.5 ? 5 : zoom < 6.9 ? 6 : 7 }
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
  const part = view.page === 'Saved' && !view.list ? view.show : 'all'
  const test = searchTest(view.q)
  const bucket = only && !view.list && view.bucket && view.grade
  const personal = only && !view.list && view.q ? savedMatch(view.q, marks) : null
  const matches = (c: Climb) => {
    if (personal) return personal(c) !== undefined
    const note = only && view.list && view.notes[c.id]
    return test(note ? { ...c, search: c.search + ' ' + normalize(note) } : c)
  }
  const matchesView = (view.scope ? scopeItems(view.scope, list) : list).filter(
    (c) =>
      (!only || only.has(c.id)) &&
      (part === 'all' || isSent(marks, c.id) === (part === 'sent')) &&
      (part !== 'sent' || !view.day || sendDays(marks, sendId(marks, c.id) ?? '').includes(view.day)) &&
      (skip === 'grade' || (bucket ? c.filters[0] === bucket : matchesGrade(c, view.grade))) &&
      (skip === 'rating' || view.rating === -1 || c.rating === view.rating) &&
      (skip === 'type' || !view.type || c.type === view.type) &&
      matches(c),
  )
  return part === 'sent' ? sentRows(matchesView, marks) : matchesView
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
  'bucket',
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
  'show',
  'day',
  'list',
  'plan',
  'done',
  'dates',
  'cruxes',
  'practice',
]
const note = 'note.'
/** Parts of a view that `fold` moved behind the #. */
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
  if (view.bucket && view.grade && view.page === 'Saved' && !view.list) set('bucket', '1')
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
  if (view.page === 'Saved' && view.show !== 'all') set('show', view.show)
  if (view.page === 'Saved' && !view.list && view.show === 'sent') set('day', view.day)
  if (view.list) {
    // Older links used Walking order to mark a day plan. Only write exceptions.
    if (!!view.plan !== (view.sort === walking)) set('plan', view.plan ? '1' : '0')
    set('list', view.list.join('.'))
    set('done', view.done.join('.'))
    for (const id of view.list) set(note + id, view.notes[id] ?? '')
    if (view.cruxes) {
      const videos = new Set(view.list.map((id) => id.split('~')[0]))
      const entries = Object.entries(view.cruxes).filter(([id]) => videos.has(id))
      if (entries.length) set('cruxes', JSON.stringify(Object.fromEntries(entries)))
    }
    if (view.practice) {
      const entries = Object.entries(view.practice).filter(([id]) => view.list!.includes(id))
      if (entries.length) set('practice', JSON.stringify(Object.fromEntries(entries)))
    }
    // In the same order as the sent climbs.
    if (view.done.some((id) => view.dates[id] || view.repeats?.[id]))
      set(
        'dates',
        view.done
          .map((id) =>
            [view.dates[id] ?? '', ...(view.repeats?.[id] ?? [])].join(',').replaceAll('-', ''),
          )
          .join('.'),
      )
  }
  const text = params.toString().replaceAll('%2C', ',')
  return text && '?' + text
}
/**
 * What follows the # in an address is never sent to a server. Notes and dates are private, so they go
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
  const dates = take(
    (key) =>
      key === 'reply' || key === 'dates' || key === 'day' || key === 'cruxes' || key === 'practice',
  )
  const long = params.toString().length >= 6000
  const lists = long ? take((key) => key === 'list' || key === 'done') : []
  // Versions from before there were dates only know the other two by the start of this.
  const hidden = new URLSearchParams([...lists, ...notes, ...dates])
  // Safari before 17 can't count them.
  return hidden.toString() ? '?' + params + '#' + hidden : query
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
  const sort = [...Object.keys(sorts), ...Object.keys(ownOrders)].find((s) => s === get('sort'))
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
  let practice: Practice | undefined
  if (shared.length && get('practice')) {
    try {
      practice = readPractice(JSON.parse(get('practice')), (id) => shared.includes(id))
    } catch {
      // A damaged history should not prevent importing the rest of the list.
    }
  }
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
  // One dot-separated field per video, with optional additional days after commas.
  const dates: Dates = {}
  const repeats: NonNullable<Marks['repeats']> = {}
  const days = get('dates').split('.')
  get('done')
    .split('.')
    .forEach((id, i) => {
      if (!shared.includes(id) || !days[i]) return
      const [day, ...more] = days[i]
        .split(',')
        .map((day) => day.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'))
      if (isDate(day)) dates[id] = day
      const valid = more.filter((d) => !d || isDate(d))
      if (valid.length) repeats[id] = valid
    })
  return {
    page: shared.length ? 'Saved' : page,
    ...(shortlist.length >= 2 && { shortlist }),
    ...(shortlist.length >= 2 && get('reply') && { reply: get('reply') }),
    q: get('q') || (page === 'Saved' || shared.length ? savedQuery : ''),
    grade: gradeRange(grade) || list.some((c) => c.filters.includes(grade)) ? grade : '',
    ...(page === 'Saved' &&
    !shared.length &&
    get('bucket') === '1' &&
    list.some((c) => c.filters[0] === grade)
      ? { bucket: true }
      : {}),
    // A filter without a control would be hard to undo.
    rating: list.some((c) => c.rating !== null) ? stars : -1,
    type,
    sort: sort ?? blank.sort,
    scope,
    day:
      page === 'Saved' && !shared.length && get('show') === 'sent' && isDate(get('day'))
        ? get('day')
        : '',
    show: shows.find((s) => s === get('show')) ?? 'all',
    list: shared.length ? shared : null,
    ...(shared.length && (get('plan') === '1' || (sort === walking && get('plan') !== '0'))
      ? { plan: true }
      : {}),
    done: listed('done').filter((id) => shared.includes(id)),
    dates,
    ...(Object.keys(repeats).length && { repeats }),
    ...(practice && { practice }),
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
