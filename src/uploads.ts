// Node reads every source for the build and tests. The Vite plugin supplies the same
// interface to the browser, with one dynamic import per channel.
import videos from '../scripts/videos.json' with { type: 'json' }
import alex from '../scripts/alex.json' with { type: 'json' }
import bailey from '../scripts/bailey.json' with { type: 'json' }
import gems from '../scripts/gems.json' with { type: 'json' }
import jared from '../scripts/jared.json' with { type: 'json' }
import type { Climb, Video } from './catalog.ts'

export const uploads = {
  betabyj: videos,
  jaredsartini: jared,
  boulderinggems: gems,
  adistefano91: alex,
  rockclimbingaddict11: bailey,
}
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
export async function load(key: string): Promise<{ videos: Video[]; partners?: Partners }> {
  return { videos: uploads[key as keyof typeof uploads] }
}
/** Every climb's ID by channel. They hardly compress, and a first visit can do without them. */
export async function loadIds(): Promise<Record<string, string[]>> {
  return {}
}
