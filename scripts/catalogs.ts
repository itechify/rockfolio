import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { betaBeyond, catalogInfo, channels, portfolios, type Channel } from '../src/catalog.ts'
import { uploads, type Partners } from '../src/uploads.ts'

function partnersOf(home: Channel) {
  const beyond = betaBeyond(home)
  const partners: Partners = {}
  for (const c of portfolios[home.key]) {
    const others = beyond(c)
    if (others.length)
      partners[c.id] = others.map(({ channel, climb }) => {
        const { id, videoId, name, small, crop, short, start, seconds, grade, gradeFrom } = climb
        return {
          key: channel.key,
          climb: { id, videoId, name, small, crop, short, start, seconds, grade, gradeFrom },
        }
      })
  }
  return partners
}

// Generate these modules in memory in development and on every build. Vite hashes the
// imports like other chunks, so the worker also stores every channel for offline use.
export function catalogs(): Plugin {
  const source = fileURLToPath(new URL('../src/uploads.ts', import.meta.url))
  const prefix = 'virtual:catalog/'
  return {
    name: 'rockfolio-catalogs',
    enforce: 'pre',
    resolveId(id) {
      if (id.startsWith(prefix)) return '\0' + id
    },
    load(id) {
      if (id === source) {
        const imports = channels.map(
          ({ key }) => JSON.stringify(key) + ': () => import("virtual:catalog/' + key + '.js")',
        )
        return `export const directory = ${JSON.stringify(catalogInfo)}
        const catalogs = {${imports.join(',')}}
        export const load = key => catalogs[key]()`
      }
      if (!id.startsWith('\0' + prefix)) return
      const profile = channels.find(({ key }) => id === '\0' + prefix + key + '.js')!
      const videos = uploads[profile.key as keyof typeof uploads]
      return `export const videos = ${JSON.stringify(videos)}
      export const partners = ${JSON.stringify(partnersOf(profile))}`
    },
  }
}
