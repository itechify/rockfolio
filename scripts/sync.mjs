// Append previously unseen, parseable uploads. Never overwrite geocoding or remove older videos.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { channels, parseTitle } from '../src/catalog.ts'
import { parseJaredTitle } from '../src/jared.ts'

const key = (process.argv[2] ?? 'betabyj').replace(/^@/, '').toLowerCase()
const channel = channels.find((c) => c.key === key)
if (!channel) throw new Error('Choose @BetaByJ or @jaredsartini')
const jared = channel.key === 'jaredsartini'
const target = new URL(jared ? './jared.json' : './videos.json', import.meta.url)
const videos = JSON.parse(readFileSync(target, 'utf8'))

function yt(...args) {
  return execFileSync('yt-dlp', ['--ignore-config', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).trim()
}
const existing = new Set(videos.map((v) => v.id))
const rows = yt('--flat-playlist', '--dump-json', channel.url).split('\n').filter(Boolean)
let added = 0
for (const raw of rows.reverse()) {
  const entry = JSON.parse(raw)
  if (existing.has(entry.id)) continue
  if (jared && ['vaVo4nfjvnA', 'aBy84bx7B0Q', 'kSz3hHxsFd4', 'dfH88sORMI0'].includes(entry.id)) continue
  const parsed = jared ? parseJaredTitle(entry.title).length : parseTitle(entry.title)
  if (!parsed || !/^[-_a-zA-Z0-9]{11}$/.test(entry.id)) {
    console.warn('Skipped unrecognized title:', entry.title)
    continue
  }
  const { id, title } = entry
  const meta = JSON.parse(yt('--skip-download', '--dump-json', 'https://www.youtube.com/watch?v=' + id))
  const url = entry.thumbnails?.[0]?.url
  if (!url || !meta.upload_date || !meta.duration) throw new Error('Incomplete video metadata: ' + id)
  const res = await fetch(url, { headers: { Accept: 'image/webp' } })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/'))
    throw new Error('Thumbnail unavailable: ' + id)
  const thumbnail = Buffer.from(await res.arrayBuffer())
  if (thumbnail.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Expected WebP thumbnail for ' + id)
  writeFileSync(new URL('../public/thumbs/' + id + '.webp', import.meta.url), thumbnail)
  const guide =
    meta.description?.match(
      /https:\/\/(?:www\.mountainproject\.com|kaya-app\.kayaclimb\.com|www\.thecrag\.com)\/[^\s)]+/,
    )?.[0] ?? ''
  videos.unshift({
    id,
    title,
    date: meta.upload_date.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'),
    seconds: meta.duration,
    short: entry.url.includes('/shorts/'),
    ...(jared
      ? { details: parseJaredTitle(title).length === 1 ? [{ guide }] : [] }
      : { guide, point: null, crag: '' }),
  })
  console.log('Review guide and location:', id, title, guide)
  // A session can name several climbs. Copy the named ones into this video's `chapters`.
  for (const c of meta.chapters ?? []) console.log('  Chapter', Math.round(c.start_time), c.title)
  existing.add(id)
  added++
}
if (added) {
  if (jared) {
    const uploads = yt(
      '--flat-playlist',
      '--dump-json',
      'https://www.youtube.com/playlist?list=UUWF-th-N6jaSiLzf3kJPGOQ',
    )
    const positions = new Map(uploads.split('\n').map((line, index) => [JSON.parse(line).id, index]))
    videos.sort((a, b) => (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity))
  }
  const tmp = new URL(target.href + '.tmp')
  writeFileSync(tmp, JSON.stringify(videos, null, 2) + '\n')
  renameSync(tmp, target)
}
console.log(rows.length + ' uploads checked, ' + added + ' videos added.')
