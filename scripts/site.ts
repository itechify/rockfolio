// Build steps for the published site: link previews, offline support and absolute addresses.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import type { Plugin } from 'vite'
import { cache, key, pool, toolchain } from './buildCache.ts'
import {
  areaInfo,
  areas,
  betaBeyond,
  channels,
  groupBy,
  heading,
  locationName,
  photoAlt,
  portfolios,
  slug,
  type Beta,
  type Climb,
} from '../src/catalog.ts'
import { namedLots } from '../src/geo.ts'
import { bestTime, land, seasonName, years } from '../src/season.ts'
import { directions, youtube } from '../src/share.ts'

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
  Buildering: 'buildering problem',
}

type Channel = (typeof channels)[number]
type Card = {
  path: string
  title: string
  summary: string
  image: string
  alt: string
  /** The same place within the app. */
  app: string
  /** Shown until the app starts, and to readers that don't run it. */
  body: string
  /** The address search engines should list, when this page repeats another. */
  canonical?: string
  data?: object
  /** The photograph shown first: the climb's own, or the one leading an area's list. */
  photo?: string
}
/**
 * The app's own page, opened at one climb, pair or area. Apps that unfurl links and search engines
 * never see the part after #, so each gets an address and a description of its own.
 */
function appPage(template: string, card: Card) {
  const { path, title, summary, image, alt, app, body, canonical = path, data, photo } = card
  const up = '../'.repeat(path.split('/').length - 1)
  const meta = `<meta name="description" content="${html(summary)}" />
    <meta property="og:site_name" content="Rockfolio" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${html(title)}" />
    <meta property="og:description" content="${html(summary)}" />
    <meta property="og:url" content="${site}${path}" />
    <meta property="og:image" content="${site}${image}" />
    <meta property="og:image:alt" content="${html(alt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="canonical" href="${site}${canonical}" />${
      data
        ? '\n    <script type="application/ld+json">' +
          JSON.stringify(data).replaceAll('<', '\\u003c') +
          '</script>'
        : ''
    }`
  // The base only serves the first requests. From there the address is the app's own.
  // Marked starts follow a comparison's address.
  const starts = path.startsWith('compare/') ? " + location.hash.replace('#', '/')" : ''
  const start = `<script>history.replaceState(null, '', ${JSON.stringify(app)}${starts});document.querySelector('base').remove()</script>`
  const parts: [string | RegExp, string][] = [
    [/<!-- card -->.*<!-- \/card -->/s, meta],
    ['<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <base href="${up}" />`],
    [/<title>.*?<\/title>/, `<title>${html(title)} · Rockfolio</title>`],
    ['</head>', `  ${start}\n  </head>`],
    [/<div id="root">.*?<\/div>\s*<\/div>/s, `<div id="root"><div class="page">${body}</div></div>`],
  ]
  if (photo) {
    // Ahead of the app's modules, but after the stylesheet the page is drawn with.
    const [sheet] = template.match(/ *<link rel="stylesheet"[^>]*>\n/) ?? ['<link rel="stylesheet"']
    parts.push([
      sheet,
      sheet + `    <link rel="preload" as="image" fetchpriority="high" href="${photo}" />\n`,
    ])
  }
  return parts.reduce((page, [from, to]) => {
    const next = page.replace(from, () => to)
    if (next === page) throw new Error('index.html no longer has ' + from)
    return next
  }, template)
}
const link = (href: string, text: string) => `<a href="${html(href)}">${html(text)}</a>`
const paths = {
  climb: (c: Climb) => 'climb/' + c.id + '/',
  pair: (c: Climb) => 'compare/' + c.id + '/',
  area: (channel: Channel, area: string) => 'area/' + channel.key + '/' + slug(area) + '/',
}
function climbPage(template: string, c: Climb, channel: Channel) {
  const stars = c.rating === 4 ? 'Classic ' : c.rating ? c.rating + '-star ' : ''
  const lead = stars + (kinds[c.type] ?? 'boulder')
  const summary =
    lead[0].toUpperCase() +
    lead.slice(1) +
    ' filmed by ' +
    channel.name +
    '. ' +
    (c.gradeFrom ? 'Grade from ' + c.gradeFrom + '. ' : '') +
    'Watch the beta on Rockfolio.'
  return appPage(template, {
    path: paths.climb(c),
    title: heading(c),
    summary,
    image: c.thumb.slice(2),
    alt: photoAlt(c),
    app: '?channel=' + channel.key + '#climb/' + c.id,
    photo: c.small,
    body:
      `<img src="${c.small}" alt="${html(photoAlt(c))}" /><h1>${html(heading(c))}</h1>` +
      `<p>${html(summary)}</p><p>${link(youtube(c), 'Watch on YouTube')}` +
      (areas[c.area] ? ` · ${link(paths.area(channel, c.area), 'More climbs at ' + c.area)}` : '') +
      '</p>',
    // Search engines ask for the upload date, which the catalog doesn't have for every channel.
    data: c.date
      ? {
          '@context': 'https://schema.org',
          '@type': 'VideoObject',
          name: c.title,
          description: summary,
          thumbnailUrl: site + c.thumb.slice(2),
          uploadDate: c.date,
          duration: 'PT' + c.seconds + 'S',
          embedUrl: 'https://www.youtube-nocookie.com/embed/' + c.videoId,
        }
      : undefined,
  })
}
function pairPage(template: string, c: Climb, channel: Channel, beta: Beta[]) {
  const others = beta.map((b) => b.channel)
  const [other] = others
  const names = [channel, ...others].map((profile) => profile.name)
  const summary =
    names.join(', ').replace(/, ([^,]+)$/, ' and $1') +
    ' on the same climb. Compare their beta side by side.'
  return appPage(template, {
    path: paths.pair(c),
    canonical: paths.climb(c),
    title: heading(c),
    summary,
    image: paths.pair(c) + 'pair.jpg',
    alt: channel.name + ' and ' + other.name + ' climbing ' + c.name,
    app: '?channel=' + channel.key + '#compare/' + c.id,
    body:
      `<h1>${html(heading(c))}</h1><p>${html(summary)}</p>` +
      `<p>${link(youtube(c), channel.name + ' on YouTube')}` +
      beta.map((b) => ' · ' + link(youtube(b.climb), b.channel.name + ' on YouTube')).join('') +
      ` · ${link(paths.climb(c), 'More about this climb')}</p>`,
  })
}
function areaPage(template: string, area: string, items: Climb[], channel: Channel) {
  const { range: boulders, routes } = areaInfo(items)
  const range = [boulders, routes].filter(Boolean).join(' and ')
  const count = items.length + (items.length === 1 ? ' climb' : ' climbs')
  const season = years[area] && bestTime(seasonName(years[area]))
  const { manager, page, need = '' } = land[area] ?? {}
  const { rock } = areas[area]
  const summary =
    `${count}${rock ? ' on ' + rock.toLowerCase().replace(/volcanic$/, '$& rock') : ''} filmed by ${channel.name}${range ? ', ' + range.replaceAll('–', ' to ') : ''}. ` +
    `${season ? season + '. ' : ''}Find them on the map and watch the beta.`
  const parking = namedLots(area, items).map(({ name, at, park }) => link(directions(park ?? at), name))
  const [cover] = [...items].sort((a, b) => a.rank - b.rank)
  return appPage(template, {
    path: paths.area(channel, area),
    title: locationName(cover) + ' climbing videos · ' + channel.name,
    summary,
    image: cover.thumb.slice(2),
    photo: cover.small,
    alt: photoAlt(cover),
    app: '?channel=' + channel.key + '&area=' + encodeURIComponent(area),
    body:
      `<h1>${html(locationName(cover))}</h1><p>${html(summary)}</p>` +
      (manager ? `<p>${page ? link(page, manager) : html(manager)}. ${html(need)}</p>` : '') +
      (parking.length ? `<p>Parking: ${parking.join(', ')}</p>` : '') +
      '<ul>' +
      items
        .map((c) => `<li>${link(paths.climb(c), [c.name, c.grade].filter(Boolean).join(' '))}</li>`)
        .join('') +
      '</ul>',
  })
}

const source = (c: Climb) => readFileSync(new URL('public/' + c.thumb.slice(2), root))
/** Two photographs side by side, framed the way the app frames them. */
async function pairPhoto(left: Climb, right: Climb) {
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

/** Keep twice the typical 130px row width even on the short side, preserving the crop. */
const smallPhoto = (file: URL | string) =>
  sharp(file instanceof URL ? readFileSync(file) : file)
    .resize({ width: 260, height: 260, fit: 'outside', withoutEnlargement: true })
    .webp({ quality: 68, effort: 4 })
    .toBuffer()

/**
 * Photographs are re-encoded on every build otherwise, which is most of its time. Each product is
 * stored under a hash of its source bytes, the code that renders it and the encoder's version, so
 * a changed photograph, setting or sharp release finds nothing and is made again.
 */
const store = cache(new URL('node_modules/.cache/rockfolio/', root))
const encoder = toolchain(sharp.versions)
const digests = new Map<string, string>()
const digest = (file: URL) => {
  let hash = digests.get(file.href)
  if (!hash) digests.set(file.href, (hash = key(readFileSync(file))))
  return hash
}
const storedSmallPhoto = (file: URL) =>
  store('small-' + key(encoder, smallPhoto.toString(), digest(file)) + '.webp', () => smallPhoto(file))
const storedPairPhoto = (left: Climb, right: Climb) =>
  store(
    'pair-' +
      key(
        encoder,
        pairPhoto.toString(),
        source.toString(),
        ...[left, right].flatMap((c) => [digest(new URL('public/' + c.thumb.slice(2), root)), c.crop]),
      ) +
      '.jpg',
    () => pairPhoto(left, right),
  )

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
    transformIndexHtml: (page) =>
      page
        .replaceAll('%SITE%', site)
        .replace('%CHANNELS%', channels.map((c) => link(c.url, c.name)).join(' ')),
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
        const pairs: [string, Climb, Climb][] = []
        const emit = (fileName: string, source: string | Uint8Array) =>
          this.emitFile({ type: 'asset', fileName, source })
        const index = bundle['index.html']
        if (index?.type !== 'asset') throw new Error('Expected the built index.html')
        // Otherwise the browser only learns about the fonts once the app has drawn text with them.
        const fonts = built
          .filter((f) => /-latin-wght-normal-.*\.woff2$/.test(f))
          .map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="./${f}" />`)
        if (fonts.length !== 2) throw new Error('Expected the two Latin fonts')
        // These modules are needed on every landing page. Discover them alongside
        // the stylesheet instead of waiting for startup to execute its import().
        const modules = built
          .filter((f) => /^assets\/(atlas|react|catalog)-.*\.js$/.test(f))
          .map((f) => `<link rel="modulepreload" href="./${f}" />`)
        // After the stylesheet and entry, which an HTTP/1.1 connection would otherwise queue behind them.
        const template = String(index.source).replace(
          /(?=  <\/head>)/,
          () => '    ' + [...fonts, ...modules].join('\n    ') + '\n',
        )
        // The ordinary landing page can start both requests while the main module is
        // still arriving. Leave filtered lists and video links to choose their own photo.
        const starts = Object.fromEntries(
          channels.map(({ key }) => {
            const chunk = built.find(
              (file) => file.startsWith('assets/' + key + '-') && file.endsWith('.js'),
            )
            if (!chunk) throw new Error('Missing catalog chunk for ' + key)
            const first = portfolios[key].toSorted((a, b) => a.rank - b.rank)[0]
            return [key, ['./' + chunk, first.small]]
          }),
        )
        const preload = `<script>
      (() => {
        const query = new URLSearchParams(location.search)
        if (document.querySelector('base') || location.hash || [...query.keys()].some(key => key !== 'channel')) return
        let key = query.get('channel')?.toLowerCase()
        if (key == null) {
          try { key = history.state?.channel ?? localStorage.getItem('rockfolio:channel') } catch {}
        }
        const starts = ${JSON.stringify(starts)}
        const [catalog, photo] = starts[Object.hasOwn(starts, key) ? key : '${channels[0].key}']
        document.head.append(
          Object.assign(document.createElement('link'), {rel:'modulepreload', href:catalog}),
          Object.assign(document.createElement('link'), {rel:'preload', as:'image', href:photo})
        )
      })()
    </script>`
        index.source = template
          .replace(/ *<!-- \/?card -->\n/g, '')
          .replace('<title>', preload + '\n    <title>')
        // A landing page knows its channel and the view the app opens first, whose first render
        // waits for that view's module. Ask for both with the rest, not once the app has started.
        function feature(name: string) {
          const entry = Object.values(bundle).find(
            (file) => file.type === 'chunk' && file.facadeModuleId?.endsWith('/src/' + name + '.ts'),
          )
          if (entry?.type !== 'chunk') throw new Error('Missing the ' + name + ' chunk')
          const scripts = new Set<string>()
          const styles = new Set<string>()
          const visit = (file: string) => {
            const chunk = bundle[file]
            if (scripts.has(file) || chunk?.type !== 'chunk') return
            scripts.add(file)
            for (const style of chunk.viteMetadata?.importedCss ?? []) styles.add(style)
            chunk.imports.forEach(visit)
          }
          visit(entry.fileName)
          return [
            ...[...scripts].map((file) => `<link rel="modulepreload" href="./${file}" />`),
            // The app adds these stylesheets itself, with crossorigin, and then uses the preloaded copy.
            ...[...styles].map(
              (file) => `<link rel="preload" as="style" crossorigin href="./${file}" />`,
            ),
          ].filter((link) => !template.includes(link.match(/href="(.*?)"/)![1]))
        }
        const features = { playback: feature('playback'), places: feature('places') }
        const landing = (channel: Channel, view: keyof typeof features) =>
          template.replace(
            /(?=  <\/head>)/,
            () =>
              '    ' +
              [`<link rel="modulepreload" href="${starts[channel.key][0]}" />`, ...features[view]].join(
                '\n    ',
              ) +
              '\n',
          )
        const listed = ['']
        for (const channel of channels) {
          const allBeta = betaBeyond(channel)
          const climbs = portfolios[channel.key]
          const [player, guide] = [landing(channel, 'playback'), landing(channel, 'places')]
          for (const [area, items] of groupBy(climbs, (c) => c.area)) {
            if (!areas[area]) continue
            const path = paths.area(channel, area)
            emit(path + 'index.html', areaPage(guide, area, items, channel))
            listed.push(path)
          }
          for (const c of climbs) {
            emit(paths.climb(c) + 'index.html', climbPage(player, c, channel))
            listed.push(paths.climb(c))
            const others = allBeta(c)
            if (!others.length || !c.timed) continue
            emit(paths.pair(c) + 'index.html', pairPage(player, c, channel, others))
            pairs.push([paths.pair(c) + 'pair.jpg', c, others[0].climb])
          }
        }
        // Neither kind of photograph depends on another, so they share one bounded set of workers.
        await pool(
          [
            ...[...photos].map(
              (id) => async () =>
                emit(
                  'small/' + id + '.webp',
                  await storedSmallPhoto(new URL('public/thumbs/' + id + '.webp', root)),
                ),
            ),
            ...pairs.map(
              ([path, left, right]) =>
                async () =>
                  emit(path, await storedPairPhoto(left, right)),
            ),
          ],
          (job) => job(),
        )
        // The published build runs on a fresh machine, so it keeps only what the site uses.
        if (process.env.PRUNE_PHOTO_CACHE) store.prune()
        // GitHub Pages shows this for any address it has no file for, at any depth.
        emit(
          '404.html',
          `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>Page not found · Rockfolio</title>
    <style>
      body { margin: 20vh auto; padding: 0 24px; max-width: 420px; font: 17px/1.5 system-ui, sans-serif; color: #21231f }
      a { color: #be3b14; font-weight: 650 }
    </style>
  </head>
  <body>
    <h1>That page isn’t here</h1>
    <p>The link may be old or mistyped.</p>
    <p><a href="${site}">Open Rockfolio</a></p>
  </body>
</html>
`,
        )
        emit(
          'sitemap.xml',
          '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            listed.map((path) => `  <url><loc>${site}${path}</loc></url>\n`).join('') +
            '</urlset>\n',
        )
      },
    },
  }
}
