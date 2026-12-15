import { groupBy, type Climb, type Point } from './catalog.ts'

export type Cluster = { label: string; items: Climb[]; point: Point }
export function mapRegion(c: Climb) {
  if (c.region === 'HI') return 'Hawaii'
  if (c.region === 'CO') return 'Colorado'
  if (['AL', 'GA', 'SC', 'TN'].includes(c.region)) return 'Southeast'
  if (['BC', 'WA'].includes(c.region)) return 'Pacific Northwest'
  if (['Portugal', 'Spain'].includes(c.region)) return 'Europe'
  if (c.region === 'CA' && c.point && c.point[1] > 37.55) return 'NorCal & Sierra'
  return 'Southwest'
}
export function clusters(climbs: Climb[], zoom: number) {
  const mapped = climbs.filter((c) => c.point)
  const bigBear = mapped.some((m) => m.group === 'Big Bear')
  const southernUtah = mapped.some((m) => m.group === 'Southern Utah')
  const groups = groupBy(mapped, (c) => {
    const region = mapRegion(c)
    if (zoom < 4) return region
    if (zoom < 5.5) {
      if (region === 'NorCal & Sierra') return 'NorCal & Sierra'
      if (region === 'Southeast' || region === 'Colorado') return region
      if (c.region === 'CA') return c.point![1] > 36 ? 'Eastern Sierra' : 'SoCal'
      if (c.region === 'WA') return 'Washington'
      if (c.region === 'UT' && southernUtah) return 'Southern Utah'
      return c.area
    }
    if (zoom < 6.9) {
      if (c.group === 'Big Bear' || (c.group === 'Idyllwild' && bigBear)) return 'Inland Empire'
      if (c.group === 'High Sierra') return 'High Sierra'
      if (c.region === 'UT' && southernUtah) return 'Southern Utah'
    }
    if (zoom < 8) return c.group || c.area
    if (zoom < 10.5) return c.area
    const grid = 360 / (512 * Math.pow(2, Math.floor(zoom)))
    const [x, y] = c.point!
    return c.area + '-' + Math.round(x / (grid * 84)) + '-' + Math.round(y / (grid * 66))
  })
  return groups.map(([key, items]): Cluster => {
    const point: Point = [0, 0]
    for (const c of items) {
      point[0] += c.point![0] / items.length
      point[1] += c.point![1] / items.length
    }
    const commonCrag = items.every((c) => c.crag === items[0].crag) ? items[0].crag : ''
    const label =
      zoom < 10.5
        ? key
        : items.length === 1
          ? items[0].name
          : commonCrag || items[0].sector || items[0].area
    return { label, items, point }
  })
}

export function arrange(
  list: Cluster[],
  project: (p: Point) => { x: number; y: number },
  zoom: number,
  small: boolean,
) {
  const placed: { x: number; y: number }[] = []
  const gap = small ? 69 : 102
  const width = small ? 85 : 113
  const nudges: Record<string, Point> = {
    'Inland Empire': [-0.65, -0.16],
    Idyllwild: [-0.6, -0.15],
    'Joshua Tree': [0.4, -0.23],
    'Anza-Borrego': [0.48, 0.19],
    'San Diego': [-0.35, 0.22],
    Index: [0.2, -0.24],
    'North Bend': [-0.2, 0.23],
  }
  const wideRegion: Record<string, Point> = {
    'Southern Utah': [0.12, -0.27],
    'Priest Draw': [-0.76, 0.68],
    'Eastern Sierra': [0.34, 0.5],
    'NorCal & Sierra': [0.45, 0.14],
    'Red Rock': [0.1, 0.21],
  }
  const mobileWest =
    list.length > 1 && zoom < 5.5 && small && list.some((m) => m.label === 'NorCal & Sierra')
  return list.map((marker) => {
    const { x, y } = project(marker.point)
    const [dx, dy] = mobileWest
      ? (wideRegion[marker.label] ?? [0, 0])
      : zoom >= 5.5 && zoom < 7.5 && list.length > 1
        ? (nudges[marker.label] ?? [0, 0])
        : [0, 0]
    let left = x + dx * gap,
      top = y + dy * gap
    // Displace nearby markers in screen space, keeping their geographic anchor.
    const overlaps = (a: number, b: number) =>
      placed.some((p) => Math.abs(p.x - a) < width && Math.abs(p.y - b) < gap)
    if (overlaps(left, top)) {
      search: for (let r = 1; r <= 5; r++)
        for (let i = 0; i < 16; i++) {
          const theta = (Math.PI * i) / 8
          const a = left + width * r * Math.cos(theta),
            b = top + gap * r * Math.sin(theta)
          if (!overlaps(a, b)) {
            left = a
            top = b
            break search
          }
        }
    }
    placed.push({ x: left, y: top })
    return { ...marker, x, y, left, top }
  })
}
