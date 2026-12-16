// Build steps for the published site: link previews, offline support and absolute addresses.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import type { Plugin } from 'vite'
import { betaBeyond, channels, locationName, photoAlt, portfolios, type Climb } from '../src/catalog.ts'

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

type Channel = (typeof channels)[number]
/** Apps that unfurl links never see the part after #, so these pages carry the preview and forward. */
function previewPage(card: {
  path: string
  title: string
  summary: string
  image: string
  alt: string
  app: string
}) {
  const { path, title, summary, image, alt, app } = card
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
    <meta property="og:url" content="${site}${path}" />
    <meta property="og:image" content="${site}${image}" />
    <meta property="og:image:alt" content="${html(alt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" type="image/svg+xml" href="../../icon.svg" />
    <script>location.replace(${JSON.stringify(app)} + location.hash.replace('#', '/'))</script>
  </head>
  <body>
    <h1>${html(title)}</h1>
    <p>${html(summary)}</p>
    <p><a href="${html(app)}">Open in Rockfolio</a></p>
  </body>
</html>
`
}
const heading = (c: Climb) => [c.name, c.grade].filter(Boolean).join(' ') + ' · ' + locationName(c)
export function climbPage(c: Climb, channel: Channel) {
  const stars = c.rating === 4 ? 'Classic ' : c.rating ? c.rating + '-star ' : ''
  const lead = stars + (kinds[c.type] ?? 'boulder')
  return previewPage({
    path: 'climb/' + c.id + '/',
    title: heading(c),
    summary:
      lead[0].toUpperCase() +
      lead.slice(1) +
      ' filmed by ' +
      channel.name +
      '. Watch the beta on Rockfolio.',
    image: c.thumb.slice(2),
    alt: photoAlt(c),
    app: '../../?channel=' + channel.key + '#climb/' + c.id,
  })
}
export const pairPage = (c: Climb, channel: Channel, other: Channel) =>
  previewPage({
    path: 'compare/' + c.id + '/',
    title: heading(c),
    summary:
      channel.name + ' and ' + other.name + ' on the same climb. Compare their beta side by side.',
    image: 'compare/' + c.id + '/pair.jpg',
    alt: channel.name + ' and ' + other.name + ' climbing ' + c.name,
    app: '../../?channel=' + channel.key + '#compare/' + c.id,
  })

const source = (c: Climb) => readFileSync(new URL('public/' + c.thumb.slice(2), root))
/** Two photographs side by side, framed the way the app frames them. */
export async function pairPhoto(left: Climb, right: Climb) {
  const [width, height, gap] = [398, 420, 4]
  const halves = await Promise.all(
    [left, right].map(async (c) => {
      const photo = sharp(source(c))
      const size = await photo.metadata()
      const scale = Math.max(width / size.width, height / size.height)
      const w = Math.max(width, Math.round(size.width * scale))
      const h = Math.max(height, Math.round(size.height * scale))
      const [x, y] = c.crop.split(' ').map((part) => parseFloat(part) / 100)
      return photo
        .resize(w, h)
        .extract({ left: Math.round((w - width) * x), top: Math.round((h - height) * y), width, height })
        .toBuffer()
    }),
  )
  return sharp({ create: { width: width * 2 + gap, height, channels: 3, background: '#ffffff' } })
    .composite(halves.map((input, i) => ({ input, left: i * (width + gap), top: 0 })))
    .jpeg({ quality: 80 })
    .toBuffer()
}

/** Lists and pins show photographs about 130 pixels wide. The originals are up to ten times heavier. */
export const smallPhoto = (file: URL | string) =>
  sharp(file instanceof URL ? readFileSync(file) : file)
    .resize({ width: 320, height: 320, fit: 'outside', withoutEnlargement: true })
    .webp({ quality: 68, effort: 4 })
    .toBuffer()

export function publish(): Plugin {
  return {
    name: 'rockfolio-site',
    // Development serves the originals, so there is nothing to generate first.
    configureServer(server) {
      server.middlewares.use((req, _, next) => {
        req.url = req.url?.replace(/^\/small\//, '/thumbs/')
        next()
      })
    },
    transformIndexHtml: (page) => page.replaceAll('%SITE%', site),
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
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
        const photos = new Set(Object.values(portfolios).flatMap((list) => list.map((c) => c.videoId)))
        await Promise.all(
          [...photos].map(async (id) =>
            this.emitFile({
              type: 'asset',
              fileName: 'small/' + id + '.webp',
              source: await smallPhoto(new URL('public/thumbs/' + id + '.webp', root)),
            }),
          ),
        )
        const emit = (fileName: string, source: string | Uint8Array) =>
          this.emitFile({ type: 'asset', fileName, source })
        for (const channel of channels) {
          const otherBeta = betaBeyond(channel)
          for (const c of portfolios[channel.key]) {
            emit('climb/' + c.id + '/index.html', climbPage(c, channel))
            const other = otherBeta(c)
            if (!other) continue
            emit('compare/' + c.id + '/index.html', pairPage(c, channel, other.channel))
            emit('compare/' + c.id + '/pair.jpg', await pairPhoto(c, other.climb))
          }
        }
      },
    },
  }
}
