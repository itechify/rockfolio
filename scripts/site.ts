// Build steps for the published site: link previews, offline support and absolute addresses.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { channels, locationName, portfolios, type Climb } from '../src/catalog.ts'

const root = new URL('../', import.meta.url)
const { homepage } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
/** Previews need absolute addresses. Set SITE_URL when publishing anywhere else. */
export const site = new URL(process.env.SITE_URL ?? homepage).href.replace(/\/?$/, '/')

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const html = (s: string) => s.replace(/[&<>"]/g, (c) => escapes[c])
const kinds: Record<string, string> = {
  Route: 'route',
  MoonBoard: 'MoonBoard problem',
  Gym: 'gym climb',
}

/** Apps that unfurl links never see the part after #, so each climb also has a page that forwards. */
export function climbPage(c: Climb, channel: (typeof channels)[number]) {
  const title = [c.name, c.grade].filter(Boolean).join(' ') + ' · ' + locationName(c)
  const kind = kinds[c.type] ?? 'boulder'
  const stars = c.rating === 4 ? 'Classic ' : c.rating ? c.rating + '-star ' : ''
  const lead = stars + kind
  const summary =
    lead[0].toUpperCase() +
    lead.slice(1) +
    ' filmed by ' +
    channel.name +
    '. Watch the beta on Rockfolio.'
  const app = '../../?channel=' + channel.key + '#climb/' + c.id
  const image = site + c.thumb.slice(2)
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${html(title)} · Rockfolio</title>
    <meta name="description" content="${html(summary)}" />
    <meta property="og:site_name" content="Rockfolio" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${html(title)}" />
    <meta property="og:description" content="${html(summary)}" />
    <meta property="og:url" content="${site}climb/${c.id}/" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:alt" content="${html('Climbing ' + c.name)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/svg+xml" href="../../icon.svg" />
    <script>location.replace(${JSON.stringify(app)})</script>
  </head>
  <body>
    <h1>${html(title)}</h1>
    <p>${html(summary)}</p>
    <p><a href="${html(app)}">Open in Rockfolio</a></p>
  </body>
</html>
`
}

export function publish(): Plugin {
  return {
    name: 'rockfolio-site',
    transformIndexHtml: (page) => page.replaceAll('%SITE%', site),
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const built = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !f.endsWith('.map'))
        // Other alphabets load when a title needs them.
        const shell = built.filter(
          (f) => !/-(latin-ext|cyrillic|cyrillic-ext|greek|vietnamese)-/.test(f),
        )
        const fixed = ['icon.svg', 'manifest.webmanifest', ...channels.map((c) => c.avatar.slice(2))]
        const files = ['./', ...[...fixed, ...shell.sort()].map((f) => './' + f)]
        const worker = readFileSync(new URL('src/sw.js', root), 'utf8')
        const page = readFileSync(new URL('index.html', root), 'utf8')
        // Any change to a stored file has to produce a new worker, or visitors keep the old one.
        const hash = createHash('sha256').update(files.join() + page + worker)
        for (const file of fixed) hash.update(readFileSync(new URL('public/' + file, root)))
        const version = hash.digest('hex').slice(0, 10)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker
            .replace('__VERSION__', version)
            .replace('__SHELL__', JSON.stringify(files, null, 2)),
        })
        for (const channel of channels)
          for (const c of portfolios[channel.key])
            this.emitFile({
              type: 'asset',
              fileName: 'climb/' + c.id + '/index.html',
              source: climbPage(c, channel),
            })
      },
    },
  }
}
