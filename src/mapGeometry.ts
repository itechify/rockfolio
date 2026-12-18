import type { Box } from './geo.ts'

type Size = { width: number; height: number }
type Anchor = { left: number; top: number }

/** The photo is centered on the anchor, but the count and label extend past it. */
export function cardPosition(pin: Anchor, map: Size, card: Size) {
  const margin = 12
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(value, max - margin))
  const left = clamp(pin.left - card.width / 2, map.width - card.width)
  const above = pin.top - 56 - card.height
  const below = pin.top + 82
  if (above >= margin) return { left, top: above }
  if (below + card.height <= map.height - margin) return { left, top: below }
  // On a short map use whichever side has more room.
  const right = pin.left < map.width / 2
  return {
    left: clamp(pin.left + (right ? 90 : -90 - card.width), map.width - card.width),
    top: clamp(pin.top - card.height / 2, map.height - card.height),
  }
}

/** Intersect the ray from the map center to an off-screen pin with the inset map edge. */
export function edgeArrow(pin: Anchor, { width, height }: Size) {
  const cx = width / 2
  const cy = height / 2
  const x = pin.left - cx
  const y = pin.top - cy
  if (!width || !height || (Math.abs(x) <= cx && Math.abs(y) <= cy)) return null
  const inset = Math.min(24, cx / 2, cy / 2)
  const scale = Math.min((cx - inset) / Math.abs(x), (cy - inset) / Math.abs(y))
  return { left: cx + x * scale, top: cy + y * scale, angle: Math.atan2(y, x) }
}

export type Obstacle = { left: number; right: number; top: number; bottom: number }

/** The controls and notices lying over the map. */
export const obstacles =
  '.map-layers, .map-tools, .region-btn, .expand, .search-view, .map-error, .maplibregl-ctrl-attrib'

/** The shortest way to move a card clear of everything else within the map, if it isn't clear yet. */
export function clearOf(card: Obstacle, others: Obstacle[], map: Obstacle): [number, number] | null {
  const gap = 6
  const covered = (x: number, y: number) =>
    others.some(
      (o) =>
        o.right > o.left &&
        card.left + x < o.right + gap - 1 &&
        card.right + x > o.left - gap + 1 &&
        card.top + y < o.bottom + gap - 1 &&
        card.bottom + y > o.top - gap + 1,
    )
  const inside = (x: number, y: number) =>
    card.left + x >= map.left &&
    card.right + x <= map.right &&
    card.top + y >= map.top &&
    card.bottom + y <= map.bottom
  if (!covered(0, 0)) return null
  const ways = others.flatMap((o): [number, number][] => [
    [0, o.top - gap - card.bottom],
    [0, o.bottom + gap - card.top],
    [o.left - gap - card.right, 0],
    [o.right + gap - card.left, 0],
  ])
  const clear = ways.filter(([x, y]) => inside(x, y) && !covered(x, y))
  const far = ([x, y]: [number, number]) => Math.abs(x + y)
  return clear.sort((a, b) => far(a) - far(b))[0] ?? null
}

/** Space around the photo center for the badge above and the padded label below. */
export function pinSize(textWidth: number, small: boolean) {
  const pill = small ? Math.min(138, textWidth + 12) : Math.min(180, textWidth + 18)
  return {
    half: Math.max(small ? 31 : 42, Math.ceil(pill / 2) + 3),
    above: small ? 27 : 39,
    below: small ? 48 : 67,
  }
}

/** How much of `view` lies inside `known`, from 0 to 1. */
export function shared(known: Box, view: Box) {
  const across = Math.min(known[2], view[2]) - Math.max(known[0], view[0])
  const down = Math.min(known[3], view[3]) - Math.max(known[1], view[1])
  const size = (view[2] - view[0]) * (view[3] - view[1])
  return size ? (Math.max(0, across) * Math.max(0, down)) / size : 0
}
