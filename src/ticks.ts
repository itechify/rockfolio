// Reads what Mountain Project exports: ticks, with the day and how it went, and to-do lists.
import { bareName, groupBy, type Climb } from './catalog.ts'
import { isDate, isSent, joinNotes, noMarks, type Marks } from './marks.ts'
import routes from './routes.json' with { type: 'json' }

export type Tick = { route: string; name: string; day: string; sent: boolean; note: string }

/** Lines of a comma-separated file. Quoted fields can hold commas, line breaks and doubled quotes. */
function lines(text: string) {
  const list: string[][] = [[]]
  const fields = /(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n][^,\r\n]*)?)(,|\r?\n|\r|$)/g
  for (const [, quoted, plain, end] of text.replace(/^﻿/, '').matchAll(fields)) {
    list.at(-1)!.push((quoted?.replaceAll('""', '"') ?? plain ?? '').trim())
    if (end !== ',') list.push([])
  }
  return list
}
/** Everything in an exported file, or null for some other file. */
export function readExport(text: string): Tick[] | null {
  // Other files, which can be large and have anything in them, stop here.
  if (!/^[^\n]*\bURL\b/.test(text)) return null
  const [names, ...rest] = lines(text)
  const at = (name: string) => names.indexOf(name)
  if (at('URL') < 0 || at('Route') < 0) return null
  const logged = at('Style') >= 0 && at('Date') >= 0
  return rest.flatMap((line) => {
    const get = (name: string) => line[at(name)] ?? ''
    const route = get('URL').match(/mountainproject\.com\/route\/(\d+)/)?.[1]
    if (!route) return []
    // Boulders are a send, a flash or an attempt. Routes led with a fall, followed or on a top rope
    // are still to do. Old ticks may not say, and were climbed.
    const clean = /^(|send|flash|solo|lead)$/i.test(get('Style')) && !/^fell/i.test(get('Lead Style'))
    const day = isDate(get('Date')) ? get('Date') : ''
    return [{ route, name: get('Route'), day, sent: logged && clean, note: get('Notes') }]
  })
}

const routeOf = (c: Climb) =>
  c.guide.match(/mountainproject\.com\/route\/(\d+)/)?.[1] ??
  String((routes as Record<string, number>)[c.id] ?? '')
/** What a file says about these climbs. Each route is marked on one video, as it would be by hand. */
export function marksFrom(ticks: Tick[], list: Climb[], own: Marks): Marks {
  const byRoute = new Map(groupBy(list, routeOf))
  const marks: Marks = structuredClone(noMarks)
  for (const [route, all] of groupBy(ticks, (tick) => tick.route)) {
    const videos = byRoute.get(route) ?? []
    const named = videos.filter(({ name }) => bareName({ name }) === bareName(all[0]))
    // Several climbs can share one page there. Without the same name, there is no telling which it was.
    const climbs = new Set(videos.map(({ name }) => bareName({ name })))
    const likely = named.length || climbs.size > 1 ? named : videos
    const climb =
      likely.find((c) => isSent(own, c.id)) ??
      likely.find((c) => own.saved.includes(c.id)) ??
      likely.sort((a, b) => a.name.length - b.name.length)[0]
    if (!climb) continue
    marks.saved.push(climb.id)
    const sends = all.filter((tick) => tick.sent)
    if (sends.length) marks.sent.push(climb.id)
    // The first send is the one to remember.
    const [day] = sends.flatMap((tick) => tick.day || []).sort()
    if (day) marks.dates[climb.id] = day
    for (const { note } of [...all].sort((a, b) => a.day.localeCompare(b.day)))
      if (note) marks.notes = joinNotes(marks.notes, { [climb.id]: note })
  }
  return marks
}
