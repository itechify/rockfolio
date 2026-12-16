// Append previously unseen, parseable uploads. Never overwrite geocoding or remove older videos.
// Listings and the channel feed supply everything, because YouTube refuses video pages to servers.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { areas, channels, parseTitle } from '../src/catalog.ts'
import { parseJaredTitle } from '../src/jared.ts'
import { guideLink, quoted, readFeed, timedLines } from './feed.mjs'

const key = (process.argv[2] ?? 'betabyj').replace(/^@/, '').toLowerCase()
const channel = channels.find((c) => c.key === key)
if (!channel) throw new Error('Choose @BetaByJ or @jaredsartini')
const jared = channel.key === 'jaredsartini'
const source = {
  betabyj: { id: 'UCew0TDudoL5nH3_cqYSzPwg', notClimbs: ['Gf-ya5psCcM'] },
  jaredsartini: {
    id: 'UCWF-th-N6jaSiLzf3kJPGOQ',
    notClimbs: ['vaVo4nfjvnA', 'aBy84bx7B0Q', 'kSz3hHxsFd4', 'dfH88sORMI0'],
  },
}[channel.key]
const target = new URL(jared ? './jared.json' : './videos.json', import.meta.url)
const videos = JSON.parse(readFileSync(target, 'utf8'))

function yt(...args) {
  return execFileSync('yt-dlp', ['--ignore-config', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).trim()
}
const list = (url) =>
  yt('--flat-playlist', '--dump-json', url)
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
// The channel page has the portrait photographs. The uploads playlist has lengths and the order.
const rows = list(channel.url)
const uploads = new Map(
  list('https://www.youtube.com/playlist?list=UU' + source.id.slice(2)).map((entry, index) => [
    entry.id,
    { seconds: entry.duration, index },
  ]),
)
const existing = new Set(videos.map((v) => v.id))
const gone = videos.filter((v) => !uploads.has(v.id))
// A few removals are plausible. Many mean that the listing came back incomplete.
if (gone.length > 10) throw new Error(gone.length + ' known videos are missing from the listing')
const response = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + source.id)
const feed = response.ok ? readFeed(await response.text()) : new Map()

/** The feed, or the video's own page for anything older. */
function about(id) {
  if (feed.has(id)) return feed.get(id)
  const page = JSON.parse(yt('--skip-download', '--dump-json', 'https://www.youtube.com/watch?v=' + id))
  return {
    date: page.upload_date.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'),
    description: page.description ?? '',
  }
}
async function photograph(entry) {
  const url = entry.thumbnails?.[0]?.url
  if (!url) throw new Error('no photograph')
  const res = await fetch(url, { headers: { Accept: 'image/webp' } })
  if (!res.ok) throw new Error('photograph unavailable')
  const image = Buffer.from(await res.arrayBuffer())
  if (image.toString('ascii', 8, 12) !== 'WEBP') throw new Error('photograph is not WebP')
  return image
}

const added = []
const problems = []
const link = (id) => '[watch](https://www.youtube.com/watch?v=' + id + ')'
for (const entry of rows.reverse()) {
  const { id, title } = entry
  if (existing.has(id) || source.notClimbs.includes(id)) continue
  const parsed = jared ? parseJaredTitle(title) : [parseTitle(title)].filter(Boolean)
  if (!parsed.length || parsed.some((p) => !p.name) || !/^[-_a-zA-Z0-9]{11}$/.test(id)) {
    problems.push(
      quoted(title) +
        ' ' +
        link(id) +
        ' has a title the catalog can’t read. If it isn’t a climb, add `' +
        id +
        '` to `notClimbs` in `scripts/sync.mjs`.',
    )
    continue
  }
  try {
    const { seconds } = uploads.get(id) ?? {}
    if (!seconds) throw new Error('length unknown')
    const { date, description } = about(id)
    const image = await photograph(entry)
    writeFileSync(new URL('../public/thumbs/' + id + '.webp', import.meta.url), image)
    const guide = guideLink(description)
    videos.unshift({
      id,
      title,
      date,
      seconds,
      short: entry.url.includes('/shorts/'),
      ...(jared
        ? { details: parsed.length === 1 ? [{ guide }] : [] }
        : { guide, point: null, crag: '' }),
    })
    const notes = [...new Set(parsed.map((p) => p.area))]
      .filter((area) => !areas[area])
      .map((area) => quoted(area) + ' is a new area. Add its center to `src/catalog.ts`.')
    const times = timedLines(description)
    if (jared && times.length)
      notes.push('Names climbs inside it. Copy them to `chapters`: ' + times.map(quoted).join(', '))
    added.push(
      quoted(title) +
        ' ' +
        link(id) +
        (guide ? ' · [guide](' + guide + ')' : '') +
        notes.map((note) => '\n  - ' + note).join(''),
    )
  } catch (e) {
    const reason = String(e.message).split('\n')[0]
    problems.push(quoted(title) + ' ' + link(id) + ' could not be added: ' + quoted(reason))
  }
}
for (const v of gone) problems.push(quoted(v.title) + ' is in the catalog but no longer on the channel.')

if (added.length) {
  if (jared)
    videos.sort(
      (a, b) => (uploads.get(a.id)?.index ?? Infinity) - (uploads.get(b.id)?.index ?? Infinity),
    )
  const tmp = new URL(target.href + '.tmp')
  writeFileSync(tmp, JSON.stringify(videos, null, 2) + '\n')
  renameSync(tmp, target)
}
const section = (heading, items) =>
  items.length ? '### ' + heading + '\n\n' + items.map((item) => '- ' + item).join('\n') + '\n\n' : ''
const report =
  section(channel.name + ': added', added) + section(channel.name + ': needs a look', problems)
if (report) console.log(report)
// The weekly check collects both channels in one file.
if (report && process.env.REPORT) appendFileSync(process.env.REPORT, report)
console.log(rows.length + ' uploads checked, ' + added.length + ' videos added.')
