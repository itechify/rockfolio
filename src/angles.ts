import { type Channel, type Climb } from './catalog.ts'
import { overlaps, type Crux } from './crux.ts'
import { type Marks, writeCrux } from './marks.ts'

export type AngleSide = { channel: Channel; climb: Climb; move: Crux }

function pointsTo(a: AngleSide, b: AngleSide) {
  const link = a.move.angle
  return (
    link?.owner === a.climb.id &&
    link.channel === b.channel.key &&
    link.climb === b.climb.id &&
    link.move === b.move.id
  )
}

/** A one-sided transfer, a deletion or a subsequent pairing must never expose an unrelated cue. */
export function counterpart(a: AngleSide, channel: Channel, climb: Climb, marks: Marks) {
  const move = marks.cruxes?.[climb.videoId]?.find((item) => item.id === a.move.angle?.move)
  if (!move) return
  const b = { channel, climb, move }
  if (pointsTo(a, b) && pointsTo(b, a) && overlaps(climb, move) && move.end <= climb.seconds) return move
}

function unlinked({ angle: _, ...move }: Crux): Crux {
  return move
}

function linked(a: AngleSide, b: AngleSide): Crux {
  return {
    ...a.move,
    angle: { owner: a.climb.id, channel: b.channel.key, climb: b.climb.id, move: b.move.id },
  }
}

export function pairMoves(a: AngleSide, b: AngleSide, own: Marks, other: Marks) {
  if (
    a.channel.key === b.channel.key ||
    a.climb.videoId === b.climb.videoId ||
    a.move.angle ||
    b.move.angle ||
    !a.climb.timed ||
    !b.climb.timed ||
    !overlaps(a.climb, a.move) ||
    b.move.start < b.climb.start ||
    b.move.end > b.climb.start + b.climb.length ||
    !overlaps(b.climb, b.move) ||
    other.cruxes?.[b.climb.videoId]?.some((item) => item.id === b.move.id)
  )
    return
  return {
    own: writeCrux(own, a.climb, linked(a, b)),
    other: writeCrux(other, b.climb, linked(b, a)),
  }
}

function detach(marks: Marks, climb: Climb, move: Crux) {
  // Unpairing shouldn't restore a bookmark removed since the cue was made.
  return { ...writeCrux(marks, climb, unlinked(move)), saved: marks.saved }
}

export function unpairMoves(a: AngleSide, channel: Channel, climb: Climb, own: Marks, other: Marks) {
  const move = counterpart(a, channel, climb, other)
  return {
    own: detach(own, a.climb, a.move),
    other: move ? detach(other, climb, move) : other,
  }
}
