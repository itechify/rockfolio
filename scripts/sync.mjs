// Append previously unseen, parseable uploads. Never overwrite geocoding or remove older videos.
// Listings and the channel feed supply everything, because YouTube refuses video pages to servers.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { parseAlexTitle, placeAlex } from '../src/alex.ts'
import { parseBaileyTitle } from '../src/bailey.ts'
import { areas, channels, parseTitle } from '../src/catalog.ts'
import { parseGemsTitle } from '../src/gems.ts'
import { parseJaredTitle } from '../src/jared.ts'
import { guideLink, quoted, readFeed, sameTitle, timedLines } from './feed.mjs'

const key = (process.argv[2] ?? 'betabyj').replace(/^@/, '').toLowerCase()
const channel = channels.find((c) => c.key === key)
if (!channel) throw new Error('Choose ' + channels.map((c) => c.handle).join(' or '))
const source = {
  betabyj: {
    id: 'UCew0TDudoL5nH3_cqYSzPwg',
    file: 'videos.json',
    parse: (title) => [parseTitle(title)].filter(Boolean),
    notClimbs: ['Gf-ya5psCcM'],
  },
  jaredsartini: {
    id: 'UCWF-th-N6jaSiLzf3kJPGOQ',
    file: 'jared.json',
    parse: parseJaredTitle,
    notClimbs: ['vaVo4nfjvnA', 'aBy84bx7B0Q', 'kSz3hHxsFd4', 'dfH88sORMI0'],
  },
  boulderinggems: {
    id: 'UCJL3Hr76eBj-T7IWWrzGqCA',
    file: 'gems.json',
    parse: parseGemsTitle,
    // Music, workouts and falls.
    notClimbs: [
      'SFIE52aDIdE',
      '0587jHSrnKo',
      'wGGqacBBGAI',
      'n-LVvV-AXDA',
      '0l4336n25oU',
      'oj_IOeLiUao',
      'b4FIJId2z1o',
      'cArJGncGhxg',
      'fAxKsH9pNts',
      'RtF-2gegowE',
      'CcDSFk1LupY',
      'aRQ4qm1yd7Y',
    ],
  },
  adistefano91: {
    id: 'UCecjhR-C6GMk-wtN9jvBK3w',
    file: 'alex.json',
    parse: parseAlexTitle,
    // The titles don't say where the climbs are.
    place: placeAlex,
    notClimbs: [],
  },
  rockclimbingaddict11: {
    id: 'UCQGmWQsqVmrDOysr4vnseUw',
    file: 'bailey.json',
    parse: parseBaileyTitle,
    // Surfing, music, family, gyms, falls, and clips that name neither a climb nor a grade.
    notClimbs: [
      'HNkGeO7Y6jY',
      'yN4WZEs6TQw',
      'n6ssgtKm1UY',
      'Rht9Bo8ZEpg',
      'ieEguoi0nm4',
      'GJ_Wiw8SHKY',
      'LJhuzre6aJA',
      '1nUBu40wFVA',
      'Vmau4s3o9aU',
      'co6sxFRXSMg',
      'eEYZwtZajdY',
      'vMImYRpbz9o',
      'wLFhUqsy31o',
      'Vms7DYmRWO8',
      'DQK0LO_2mjI',
      'tjjWidw_j44',
      '_CI-GIOrl98',
      'fuWMs-RBUsY',
      't4pU4rJCNbk',
      'czE_CIhpBxc',
      'MjgI34dI4nw',
      'RN8nvr3VLV0',
      'wkSn7ifG43o',
      'iex0_F3s_zM',
      'NNcOFNX_BhU',
      'X5o-Lk2u8oo',
      'KxIzUyR6dys',
      '-X1yi4sFd4k',
      'o_4bgluy3fc',
      'ogIqs6FRknM',
      'sMAWlgT1gdU',
      'DWNEhwrQycI',
      'mt7qCq7OMW0',
      '5fJFUzOd3kQ',
      'dI3wFEcOtJY',
      'fXw3uWnhv14',
      'rKSroresP_g',
      'wS3rHqynl5g',
      'xT6RwQQP6j0',
      // Portrait crops and second uploads of videos that are here.
      'esUETiYdJL4',
      'XZk2WAsls4g',
      'MF8BDYKZGkE',
      'iG26Hl-mQjE',
      'yTwnwwZCuT0',
      'kRYrdA7X_z0',
      'Pq9FHIZAB8M',
      'QnyfFW8cFOQ',
      'wVfAcQ6fLqE',
      'N6PQm5QET8I',
    ],
  },
}[channel.key]
/** Taken off a channel but kept here on purpose, so they need no look every week. */
const knownGone = []
/** The first channel's videos hold one climb each. The others follow the order of their uploads. */
const several = source.file !== 'videos.json'
const target = new URL(source.file, import.meta.url)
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
const gone = videos.filter((v) => !uploads.has(v.id) && !knownGone.includes(v.id))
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
  const parsed = source.parse(title)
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
    const found = source.place?.(description)
    const place = source.place && (found ?? { area: 'Area unknown' })
    videos.unshift({
      id,
      title,
      date,
      seconds,
      short: entry.url.includes('/shorts/'),
      ...(several
        ? { details: parsed.length === 1 ? [{ guide, ...place }] : [] }
        : { guide, point: null, crag: '' }),
    })
    const notes = (place ? [found?.area] : [...new Set(parsed.map((p) => p.area))])
      .filter((area) => area && !areas[area])
      .map((area) => quoted(area) + ' is a new area. Add its center to `src/catalog.ts`.')
    if (source.place && !found)
      notes.push('The description names no place the catalog knows. Set its `area` by hand.')
    // These titles are whatever the channel wrote, so talks and trips look like climbs.
    if (source.place && !parsed.every((p) => p.grade))
      notes.push(
        'Has no grade. If it isn’t a climb, take it out and add `' +
          id +
          '` to `notClimbs` in `scripts/sync.mjs`.',
      )
    // An ending the parser doesn't know leaves the grade in the name.
    for (const { name, grade } of parsed)
      if (!grade && /\bV\d|\b5\.\d/i.test(name))
        notes.push(quoted(name) + ' still holds a grade. Teach `parse` to read its title.')
    const times = timedLines(description)
    if (several && times.length)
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
for (const v of gone)
  problems.push(
    quoted(v.title) +
      ' is in the catalog but no longer on the channel. Take it out, or add `' +
      v.id +
      '` to `knownGone` in `scripts/sync.mjs`.',
  )
const titles = new Map(rows.map((entry) => [entry.id, entry.title]))
for (const v of videos) {
  const title = titles.get(v.id)
  if (title && !sameTitle(title, v.title))
    problems.push(
      quoted(v.title) + ' ' + link(v.id) + ' is now called ' + quoted(title) + '. Update its `title`.',
    )
}

if (added.length) {
  if (several)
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
// The weekly check collects every channel in one file.
if (report && process.env.REPORT) appendFileSync(process.env.REPORT, report)
console.log(rows.length + ' uploads checked, ' + added.length + ' videos added.')
