import type { MouseEvent } from 'react'
import { areas, channel, locationName, ratingName, slug, type Climb, type Point } from './catalog.ts'
import type { Notes } from './marks.ts'

/** Published climbs and areas have pages of their own. Development only has the app. */
const published = (path: string) => new URL(path, location.origin + location.pathname).href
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
export async function share(url: string, title: string) {
  if (sharesNatively()) {
    try {
      await navigator.share({ url, title })
      return true
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return true
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    return true
  } catch {
    return false
  }
}

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => escapes[c])
export const youtube = (c: Climb) =>
  'https://www.youtube.com/watch?v=' + c.videoId + (c.start ? '&t=' + c.start + 's' : '')
export const directions = ([lng, lat]: Point) =>
  'https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lng
/** Waypoints for GPS apps. Climbs without coordinates are left out. */
export function gpx(list: Climb[], name: string, notes: Notes = {}) {
  const points = list
    .filter((c) => c.point)
    .map((c) => {
      const about = [
        c.grade || 'Ungraded',
        ratingName(c.rating),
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
  <metadata><name>${xml(name)}</name></metadata>
${points.join('\n')}
</gpx>
`
}
export function download(content: BlobPart[], filename: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(content, { type }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
