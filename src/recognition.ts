import type { Climb, Point } from './catalog.ts'
import { parkingNear } from './geo.ts'

/** Local bearing from the walking start (the upper station when there's a lift). */
export function approach(c: Climb) {
  const lot = parkingNear(c)
  if (!lot || !c.point) return
  const [lng, lat] = lot.at
  const east = (c.point[0] - lng) * Math.cos((lat * Math.PI) / 180)
  const north = c.point[1] - lat
  const turn = (Math.round((Math.atan2(east, north) * 4) / Math.PI) + 8) % 8
  return {
    origin: lot.park ? 'the top of ' + lot.name : lot.name || 'nearest mapped parking',
    meters: lot.meters,
    degrees: turn * 45,
    direction: lot.meters < 1 ? '' : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][turn],
  }
}

/** A square window within the original frame. Keep taps near an edge inside the photo. */
export function detailWindow(aspect: number, [x, y]: Point) {
  const width = 0.55 * Math.min(1, 1 / aspect)
  const height = width * aspect
  return {
    left: Math.max(0, Math.min(1 - width, x - width / 2)),
    top: Math.max(0, Math.min(1 - height, y - height / 2)),
    width,
    height,
  }
}

// The index crops only vertically. In a tighter square some climbers fall outside
// that crop, particularly on traverses. These are photograph details, not start holds.
const details: Record<string, Point> = {
  NGwaMvVSyHs: [0.43, 0.46],
  '2u9bdmhLBkg': [0.64, 0.28],
  MDbROa1HTHY: [0.34, 0.79],
  'o2rO_Xt-Yj0': [0.54, 0.68],
  QC47g2QT08c: [0.36, 0.3],
  JevxefOyzNc: [0.25, 0.3],
  '74nMim8SmOM': [0.41, 0.24],
  '1ZKg_dPeMsY': [0.46, 0.57],
  '1ELAw-8NZAQ': [0.48, 0.17],
  zv41E69yf7M: [0.63, 0.57],
  YK33pVebaMo: [0.58, 0.65],
  '2wN-MZYGKHs': [0.48, 0.33],
  EnpkEvl53Qo: [0.3, 0.51],
  ddBPcyjrmLk: [0.4, 0.62],
  '2HGcPfkATxg': [0.18, 0.48],
  'JipRHv3d-xI': [0.49, 0.68],
  '72HtVkCXHvQ': [0.39, 0.62],
  BhQF4i6nTwY: [0.9, 0.49],
  ArnCfXQyM5M: [0.36, 0.6],
  pFeiyge2Qms: [0.6, 0.72],
  idsarsIa_zY: [0.36, 0.47],
  '5WRlHXWsHUE': [0.59, 0.42],
  'G-zAE3N8Qzc': [0.41, 0.74],
  fdTuERSIvns: [0.4, 0.44],
  rTP2P17aFpo: [0.67, 0.33],
  BLAmsWSXtJQ: [0.38, 0.69],
  gemWOidaNPo: [0.25, 0.28],
  P8CFM2cH2Zc: [0.37, 0.31],
  c8v2NOBEDaI: [0.48, 0.65],
  Mom8WOgix1M: [0.59, 0.6],
  'NRkRJxZz-yg': [0.75, 0.39],
  _WwXPvLT_5U: [0.3, 0.47],
  x1Bflu_fvCo: [0.34, 0.32],
  Ha5iBjtbcwM: [0.24, 0.21],
}
export const frameFocus = (c: Climb): Point =>
  details[c.videoId] ?? [0.5, parseFloat(c.crop.split(' ')[1]) / 100]
