// Node reads every source for the build and tests. The Vite plugin supplies the same
// interface to the browser, with one dynamic import per channel.
import videos from '../scripts/videos.json' with { type: 'json' }
import alex from '../scripts/alex.json' with { type: 'json' }
import bailey from '../scripts/bailey.json' with { type: 'json' }
import gems from '../scripts/gems.json' with { type: 'json' }
import jared from '../scripts/jared.json' with { type: 'json' }
import access from './access.json' with { type: 'json' }
import climate from './climate.json' with { type: 'json' }
import heights from './heights.json' with { type: 'json' }
import parking from './parking.json' with { type: 'json' }
import starts from './starts.json' with { type: 'json' }
import type { Climb, Video } from './catalog.ts'

export const uploads = {
  betabyj: videos,
  jaredsartini: jared,
  boulderinggems: gems,
  adistefano91: alex,
  rockclimbingaddict11: bailey,
}
/** What is known about places. All by area, except for heights, which are by position. */
export const facts = {
  access: access as Record<string, object>,
  climate: climate as Record<string, object>,
  heights: heights as Record<string, number>,
  parking: parking as Record<string, unknown[]>,
  starts: starts as Record<string, object[]>,
}
export type Facts = typeof facts
export type Partner = Pick<
  Climb,
  | 'id'
  | 'videoId'
  | 'name'
  | 'area'
  | 'small'
  | 'crop'
  | 'short'
  | 'start'
  | 'seconds'
  | 'grade'
  | 'gradeFrom'
>
export type Partners = Record<string, { key: string; climb: Partner }[]>
export type Directory = Record<
  string,
  {
    count: number
    siblings: string[][]
    areas: Record<string, number>
    mapped: number
    mapRegions: string[]
    ratings: (number | null)[]
    /** The first photographs in Featured order, for the welcome. */
    featured: { id: string; small: string; crop?: string }[]
    /** Mapped areas with the most climbs. */
    top: string[]
  }
>
export const directory: Directory | undefined = undefined
/** In the browser, a channel brings the facts about its own areas only. */
export async function load(
  key: string,
): Promise<{ videos: Video[]; partners?: Partners; facts: Facts }> {
  return { videos: uploads[key as keyof typeof uploads], facts }
}
/** Every climb's ID by channel. They hardly compress, and a first visit can do without them. */
export async function loadIds(): Promise<Record<string, string[]>> {
  return {}
}
