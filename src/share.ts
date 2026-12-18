import type { MouseEvent } from 'react'
import {
  areas,
  channel,
  locationName,
  rated,
  ratingName,
  slug,
  type Climb,
  type Point,
} from './catalog.ts'
import type { Notes } from './marks.ts'

/** Published climbs and areas have pages of their own. Development only has the app. */
const links = new Map<string, string>()
function published(path: string) {
  // Every row and area card asks again on each draw. A published page moves to the app's own address.
  const base = location.origin + location.pathname
  const key = base + ' ' + path
  let link = links.get(key)
  if (link === undefined) {
    link = new URL(path, base).href
    links.set(key, link)
  }
  return link
}
export const climbLink = (c: Climb) =>
  import.meta.env.PROD ? published('climb/' + c.id + '/') : pageLink('#climb/' + c.id)
export const compareLink = (c: Climb) =>
  import.meta.env.PROD ? published('compare/' + c.id + '/') : pageLink('#compare/' + c.id)
export const areaLink = (area: string) =>
  import.meta.env.PROD && areas[area]
    ? published('area/' + channel.key + '/' + slug(area) + '/')
    : pageLink('&area=' + encodeURIComponent(area))
/** Act within the app, but let the browser open a new tab or window when asked to. */
export const follow = (act: () => void) => (e: MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  act()
}
/** A comparison with its marked starts, taken from the current address. */
export function pairLink() {
  const [, id, ...starts] = location.hash.split('/')
  if (!import.meta.env.PROD) return pageLink(location.hash)
  return published('compare/' + id + '/') + (starts.length ? '#' + starts.join('/') : '')
}
export const pageLink = (rest: string) =>
  location.origin + location.pathname + '?channel=' + channel.key + rest
/** Phones get the system share sheet. Elsewhere the link is copied. */
export const sharesNatively = () =>
  typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches
/** Resolves to false when the link could not be shared or copied. */
export async function share(
  url: string,
  title: string,
  text?: string,
  sent?: (how: 'shared' | 'copied') => void,
) {
  if (sharesNatively()) {
    try {
      await navigator.share({ url, title, text })
      sent?.('shared')
      return true
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return true
    }
  }
  try {
    await navigator.clipboard.writeText(text ? text + '\n' + url : url)
    sent?.('copied')
    return true
  } catch {
    return false
  }
}

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
/** Text for an XML file, without the characters that XML has no way to write. */
export const xml = (text: string, most = Infinity) =>
  text
    .replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .slice(0, most)
    .replace(/[&<>"]/g, (c) => escapes[c])
export const youtube = (c: Pick<Climb, 'videoId' | 'start'>) =>
  'https://www.youtube.com/watch?v=' + c.videoId + (c.start ? '&t=' + c.start + 's' : '')
export const directions = ([lng, lat]: Point) =>
  'https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lng
const places = (line: Point[]) =>
  line.map(([lng, lat]) => `<trkpt lat="${lat.toFixed(5)}" lon="${lng.toFixed(5)}"/>`).join('')
/** Waypoints for GPS apps, and the way between them. Climbs without coordinates are left out. */
export function gpx(list: Climb[], name: string, notes: Notes = {}, ways: Point[][] = []) {
  const tracks = ways
    .filter((line) => line.length > 1)
    .map((line, i) => `  <trk><name>On foot ${i + 1}</name><trkseg>${places(line)}</trkseg></trk>\n`)
  // The way follows OpenStreetMap's trails, which asks for its name on what is made from them.
  const credit = `<copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright>`
  const points = list
    .filter((c) => c.point)
    .map((c) => {
      const about = [
        c.grade || 'Ungraded',
        c.gradeFrom && 'Grade from ' + c.gradeFrom,
        rated ? ratingName(c.rating) : '',
        [c.crag, locationName(c)].filter(Boolean).join(', '),
        c.precise ? '' : 'Approximate area, not the climb itself',
        notes[c.id],
      ]
      return `  <wpt lat="${c.point![1]}" lon="${c.point![0]}">
    <name>${xml([c.name, c.grade].filter(Boolean).join(' '))}</name>
    <desc>${xml(about.filter(Boolean).join(' · '))}</desc>
    <link href="${xml(youtube(c))}"><text>${xml(channel.name)} on YouTube</text></link>
  </wpt>`
    })
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rockfolio" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${xml(name)}</name>${tracks.length ? credit : ''}</metadata>
${points.join('\n')}
${tracks.join('')}</gpx>
`
}
export function download(content: BlobPart[], filename: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(content, { type }))
  link.download = filename
  link.click()
  // An iPhone asks first, and reads the file once the visitor has answered.
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
