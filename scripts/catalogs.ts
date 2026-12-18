import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { betaBeyond, catalogInfo, channels, portfolios, type Channel } from '../src/catalog.ts'
import { facts, uploads, type Facts, type Partners } from '../src/uploads.ts'

function partnersOf(home: Channel) {
  const beyond = betaBeyond(home)
  const partners: Partners = {}
  for (const c of portfolios[home.key]) {
    const others = beyond(c)
    if (others.length)
      partners[c.id] = others.map(({ channel, climb }) => {
        const { id, videoId, name, area, small, crop, short, start, seconds, grade, gradeFrom } = climb
        return {
          key: channel.key,
          climb: { id, videoId, name, area, small, crop, short, start, seconds, grade, gradeFrom },
        }
      })
  }
  return partners
}

/** Only what a channel's own climbs can ask for. The rest would be read on every visit for nothing. */
export function factsOf({ key }: Channel): Facts {
  const areas = new Set(portfolios[key].map((c) => c.area))
  const points = new Set(portfolios[key].map((c) => c.point?.join()))
  const pick = <T>(all: Record<string, T>, names: Set<string | undefined>) =>
    Object.fromEntries(Object.entries(all).filter(([name]) => names.has(name)))
  return {
    access: pick(facts.access, areas),
    climate: pick(facts.climate, areas),
    heights: pick(facts.heights, points),
    parking: pick(facts.parking, areas),
    starts: pick(facts.starts, areas),
  }
}

// Generate these modules in memory in development and on every build. Vite hashes the
// imports like other chunks, so the worker also stores every channel for offline use.
export function catalogs(): Plugin {
  const source = fileURLToPath(new URL('../src/uploads.ts', import.meta.url))
  const prefix = 'virtual:catalog/'
  const modules = [...channels.map(({ key }) => key), 'ids']
  let building = false
  return {
    name: 'rockfolio-catalogs',
    configResolved(config) {
      building = config.command === 'build'
    },
    enforce: 'pre',
    resolveId(id) {
      if (id.startsWith(prefix)) return '\0' + id
    },
    load(id) {
      if (id === source) {
        // A failed module URL can stay failed for the life of a tab. A new fragment
        // gives retries a fresh module identity but still hits the offline shell.
        if (building) {
          const urls = modules.map((key) => {
            const ref = this.emitFile({
              type: 'chunk',
              id: prefix + key + '.js',
              name: key,
              preserveSignature: 'strict',
            })
            return JSON.stringify(key) + ': import.meta.ROLLUP_FILE_URL_' + ref
          })
          return `export const directory = ${JSON.stringify(catalogInfo)}
          const urls = {${urls.join(',')}}
          const attempts = {}
          export function load(key) {
            const attempt = attempts[key] || 0
            attempts[key] = attempt + 1
            return import(/* @vite-ignore */ urls[key] + (attempt ? '#' + attempt : ''))
          }
          export const loadIds = () => load('ids').then(({ ids }) => ids)`
        }
        const imports = modules.map(
          (key) => JSON.stringify(key) + ': () => import("virtual:catalog/' + key + '.js")',
        )
        return `export const directory = ${JSON.stringify(catalogInfo)}
        const catalogs = {${imports.join(',')}}
        export const load = key => catalogs[key]()
        export const loadIds = () => load('ids').then(({ ids }) => ids)`
      }
      if (!id.startsWith('\0' + prefix)) return
      if (id === '\0' + prefix + 'ids.js') {
        const ids = channels.map(({ key }) => [key, portfolios[key].map((c) => c.id)])
        return `export const ids = ${JSON.stringify(Object.fromEntries(ids))}`
      }
      const profile = channels.find(({ key }) => id === '\0' + prefix + key + '.js')!
      const videos = uploads[profile.key as keyof typeof uploads]
      return `export const videos = ${JSON.stringify(videos)}
      export const partners = ${JSON.stringify(partnersOf(profile))}
      export const facts = ${JSON.stringify(factsOf(profile))}`
    },
  }
}
