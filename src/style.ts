import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl'
import { groundPlaces, groundSource, groundWays, type Ground } from './ground.ts'

export const elevationTiles = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
const elevation = {
  type: 'raster-dem' as const,
  tiles: [elevationTiles],
  tileSize: 256,
  encoding: 'terrarium' as const,
  maxzoom: 14,
  attribution: 'Elevation © Mapzen',
}
export const relief = { source: 'relief-dem', exaggeration: 1.35 }
export function mapStyle(
  satellite: boolean,
  tilted: boolean,
  ground: Ground,
  named: boolean,
): StyleSpecification {
  const vector = { source: 'earth' }
  const name: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']]
  const labels: LayerSpecification[] = []
  for (const [kind, low, high, size] of [
    ['country', 1, 5, 14],
    ['state', 4, 9, 13],
    ['city', 4, 18, 14],
    ['town', 7, 18, 12],
    ['village', 10, 18, 11],
  ] as const) {
    const major = kind === 'state' || kind === 'country'
    labels.push({
      id: kind,
      type: 'symbol',
      ...vector,
      'source-layer': 'place',
      minzoom: low,
      maxzoom: high,
      filter: ['==', 'class', kind],
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], low, size - 1, high, size + 2],
        'text-letter-spacing': major ? 0.18 : 0,
        'text-max-width': 10,
        'text-transform': major ? 'uppercase' : 'none',
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 20],
        'text-padding': major ? 12 : 9,
      },
      paint: {
        'text-color': satellite ? '#fff' : major ? '#807b70' : '#4e504a',
        'text-halo-color': satellite ? '#272821' : '#fffdf4',
        'text-halo-width': major ? 1.2 : 1.5,
        'text-halo-blur': 0.6,
      },
    })
  }
  const land: LayerSpecification[] = [
    { id: 'land', type: 'background', paint: { 'background-color': '#f3efdf' } },
    {
      id: 'parks',
      type: 'fill',
      ...vector,
      'source-layer': 'park',
      paint: { 'fill-color': '#c7ddb2', 'fill-opacity': 0.38 },
    },
    {
      id: 'wood',
      type: 'fill',
      ...vector,
      'source-layer': 'landcover',
      filter: ['in', 'class', 'wood', 'grass', 'scrub'],
      paint: { 'fill-color': '#a7c99a', 'fill-opacity': 0.64, 'fill-antialias': false },
    },
    {
      id: 'city-blocks',
      type: 'fill',
      ...vector,
      'source-layer': 'landuse',
      filter: ['==', 'class', 'residential'],
      paint: { 'fill-color': '#e3ddce', 'fill-opacity': 0.7 },
    },
    {
      id: 'relief',
      type: 'hillshade',
      source: 'height',
      paint: {
        'hillshade-shadow-color': '#675f4e',
        'hillshade-highlight-color': '#fffef8',
        'hillshade-accent-color': '#888472',
        'hillshade-exaggeration': 0.56,
      },
    },
    {
      id: 'water',
      type: 'fill',
      ...vector,
      'source-layer': 'water',
      paint: { 'fill-color': '#a9d7e6' },
    },
    {
      id: 'rivers',
      type: 'line',
      ...vector,
      'source-layer': 'waterway',
      paint: { 'line-color': '#a3cbd7', 'line-width': 1 },
    },
    ...groundWays(false),
    {
      id: 'roads',
      type: 'line',
      ...vector,
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['!in', 'class', 'rail', 'path', 'ferry'],
      paint: {
        'line-color': '#fffef8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 15, 3],
      },
    },
    {
      id: 'paths',
      type: 'line',
      ...vector,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['in', 'class', 'path', 'track'],
      paint: { 'line-color': '#a69375', 'line-width': 1.2, 'line-dasharray': [3, 2] },
    },
    {
      id: 'highway-case',
      type: 'line',
      ...vector,
      'source-layer': 'transportation',
      filter: ['in', 'class', 'motorway', 'trunk', 'primary'],
      paint: {
        'line-color': '#d3b697',
        'line-opacity': 0.85,
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8, 1.8, 14, 6],
      },
    },
    {
      id: 'highways',
      type: 'line',
      ...vector,
      'source-layer': 'transportation',
      filter: ['in', 'class', 'motorway', 'trunk', 'primary'],
      paint: {
        'line-color': '#fffcf4',
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.3, 8, 1.1, 14, 4],
      },
    },
    {
      id: 'street-names',
      type: 'symbol',
      ...vector,
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'text-field': name,
        'text-font': ['Noto Sans Regular'],
        'text-size': 11,
      },
      paint: { 'text-color': '#717364', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
    },
  ]
  return {
    version: 8,
    ...(tilted ? { terrain: relief } : {}),
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      'relief-dem': { ...elevation },
      earth: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      ground: groundSource(ground),
      ...(satellite
        ? {
            sat: {
              type: 'raster' as const,
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 18,
              attribution: 'Tiles © Esri, Maxar, Earthstar Geographics',
            },
          }
        : {
            height: { ...elevation },
          }),
    },
    layers: [
      ...(satellite
        ? [{ id: 'satellite', type: 'raster' as const, source: 'sat' }, ...groundWays(true)]
        : land),
      {
        id: 'borders',
        type: 'line',
        ...vector,
        'source-layer': 'boundary',
        filter: ['all', ['<=', 'admin_level', 4], ['!=', 'maritime', 1]],
        paint: {
          'line-color': satellite ? 'white' : '#9d9080',
          'line-opacity': 0.9,
          'line-width': 1.25,
          'line-dasharray': [6, 3, 1.5, 3],
        },
      },
      ...groundPlaces(satellite, named),
      ...labels,
    ],
  }
}
