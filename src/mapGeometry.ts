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

/** Space around the photo center for the badge above and the padded label below. */
export function pinSize(textWidth: number, small: boolean) {
  const pill = small ? Math.min(114, textWidth + 12) : Math.min(150, textWidth + 18)
  return {
    half: Math.max(small ? 31 : 42, Math.ceil(pill / 2) + 3),
    above: small ? 27 : 39,
    below: small ? 48 : 67,
  }
}
