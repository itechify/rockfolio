// Roads, trails and places to park or camp near the climbs, in a small file for each area. They add
// to the map of an open area, and stand in for its roads where the map's tiles can't load.
import type { FeatureCollection, LineString, MultiLineString, Point } from 'geojson'
import type { LayerSpecification } from 'maplibre-gl'
import { slug } from './catalog.ts'

export type Ground = FeatureCollection<MultiLineString | LineString | Point> & {
  /** In meters, at the climbs and parking. Trails have theirs in each point. */
  heights?: Record<string, number>
}
export const groundFile = (area: string) => './trails/' + slug(area) + '.json'

const files = new Map<string, Promise<Ground>>()
function load(area: string) {
  let file = files.get(area)
  if (!file) {
    file = fetch(groundFile(area)).then(async (response) => {
      if (!response.ok) throw new Error('Nothing for ' + area)
      return (await response.json()) as Ground
    })
    // Ask again once there is a signal.
    file.catch(() => files.delete(area))
    files.set(area, file)
  }
  return file
}
/** What is known around these areas. One that can't load leaves the others alone. */
export async function groundOf(areas: string[]): Promise<Ground> {
  const found = await Promise.allSettled(areas.map(load))
  const loaded = found.flatMap((file) => (file.status === 'fulfilled' ? [file.value] : []))
  return {
    type: 'FeatureCollection',
    features: loaded.flatMap((file) => file.features),
    heights: Object.assign({}, ...loaded.map((file) => file.heights)),
  }
}

const source = 'ground'
export const groundSource = (data: Ground) => ({
  type: 'geojson' as const,
  data,
  // The same words as the map's own credit, which then shows them once.
  attribution:
    'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
})
/** Drawn below the map's own roads, which cover them wherever they load. */
export const groundWays = (satellite: boolean): LayerSpecification[] => [
  {
    id: 'ground-road-edges',
    type: 'line',
    source,
    minzoom: 11,
    filter: ['in', 'kind', 'minor_road', 'major_road', 'highway'],
    paint: {
      'line-color': satellite ? '#272821' : '#bfae8c',
      'line-opacity': satellite ? 0.3 : 0.75,
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 15, 4.4],
    },
  },
  {
    id: 'ground-roads',
    type: 'line',
    source,
    minzoom: 9,
    filter: ['in', 'kind', 'minor_road', 'major_road', 'highway'],
    paint: {
      'line-color': satellite ? '#ffffff' : '#fffef8',
      'line-opacity': satellite ? 0.55 : 1,
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 15, 3],
    },
  },
  {
    id: 'ground-paths',
    type: 'line',
    source,
    minzoom: 12,
    filter: ['==', 'kind', 'path'],
    paint: {
      'line-color': satellite ? '#ffe9b8' : '#a69375',
      'line-opacity': satellite ? 0.9 : 0.6,
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 2],
    },
  },
]
/** `named` shows what trails and roads are called, for when the map's own names are missing. */
export const groundPlaces = (satellite: boolean, named: boolean): LayerSpecification[] => {
  const paint = {
    'text-color': satellite ? '#fff' : '#4e504a',
    'text-halo-color': satellite ? '#272821' : '#fffdf4',
    'text-halo-width': 1.5,
  }
  return [
    {
      id: 'ground-names',
      type: 'symbol',
      source,
      minzoom: 13,
      filter: ['==', '$type', 'LineString'],
      layout: {
        visibility: named ? 'visible' : 'none',
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name'], ''],
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
      },
      paint,
    },
    {
      id: 'ground-places',
      type: 'symbol',
      source,
      minzoom: 11.5,
      filter: ['==', '$type', 'Point'],
      layout: {
        'icon-image': ['get', 'kind'],
        'icon-padding': 1,
        'symbol-sort-key': ['match', ['get', 'kind'], 'parking', 0, 'trailhead', 1, 'camp_site', 2, 3],
        'text-field': ['step', ['zoom'], '', 14, ['coalesce', ['get', 'name'], '']],
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
        'text-anchor': 'top',
        'text-offset': [0, 1],
        'text-max-width': 9,
        'text-optional': true,
      },
      paint,
    },
  ]
}

const kinds: Record<string, string> = {
  parking: 'Parking',
  trailhead: 'Trailhead',
  camp_site: 'Campground',
  toilets: 'Toilets',
  drinking_water: 'Drinking water',
}
export const placeName = (kind: string) => kinds[kind] ?? ''
/** Lucide's shapes, drawn 24 units wide. */
const shapes: Record<string, string> = {
  parking: 'M9 17V7h4a3 3 0 0 1 0 6H9',
  trailhead:
    'M12 13v8M12 3v3M2.354 10.354a1.207 1.207 0 0 1 0-1.708l2.06-2.06A2 2 0 0 1 5.828 6h12.344a2 2 0 0 1 1.414.586l2.06 2.06a1.207 1.207 0 0 1 0 1.708l-2.06 2.06a2 2 0 0 1-1.414.586H5.828a2 2 0 0 1-1.414-.586z',
  camp_site: 'M3.5 21 14 3M20.5 21 10 3M15.5 21 12 15l-3.5 6M2 21h20',
  toilets:
    'M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8',
  drinking_water:
    'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7',
}
export const placeScale = 3
/** A small dark sign with a white symbol, or nothing for a kind it doesn't know. */
export function placeSign(kind: string) {
  if (!shapes[kind]) return null
  const size = 18 * placeScale
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  pen.scale(placeScale, placeScale)
  pen.fillStyle = '#4e504a'
  pen.strokeStyle = '#fff'
  pen.lineWidth = 1
  pen.beginPath()
  pen.roundRect(0.5, 0.5, 17, 17, 5)
  pen.fill()
  pen.stroke()
  const scale = kind === 'parking' ? 0.72 : 0.46
  pen.translate(9 - 12 * scale, 9 - 12 * scale)
  pen.scale(scale, scale)
  pen.lineWidth = kind === 'parking' ? 2.4 : 2.6
  pen.lineCap = pen.lineJoin = 'round'
  pen.stroke(new Path2D(shapes[kind]))
  return pen.getImageData(0, 0, size, size)
}
