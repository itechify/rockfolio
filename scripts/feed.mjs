// Reading YouTube's public channel feed, which covers the latest 15 uploads.
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) =>
    name ? (entities[name] ?? whole) : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)),
  )
/** Upload day in California, which is how the catalog has always recorded it. */
const day = (time) => new Date(time).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })

/** Date and description for each video in a feed. */
export function readFeed(xml) {
  const found = new Map()
  for (const [, entry] of xml.matchAll(/<entry>(.*?)<\/entry>/gs)) {
    const id = entry.match(/<yt:videoId>([\w-]{11})</)?.[1]
    const published = entry.match(/<published>([^<]+)</)?.[1]
    if (!id || !published) continue
    const description = entry.match(/<media:description>(.*?)<\/media:description>/s)?.[1] ?? ''
    found.set(id, { date: day(published), description: decode(description) })
  }
  return found
}
export const guideLink = (description) =>
  description.match(
    /https:\/\/(?:www\.mountainproject\.com|kaya-app\.kayaclimb\.com|www\.thecrag\.com)\/[^\s)]+/,
  )?.[0] ?? ''
/** Lines that give a moment in the video, such as "2:10 Genesis". */
export const timedLines = (description) =>
  description
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /(?:^|\s)\d{0,2}:\d\d(?!\d)/.test(line))
/** Whether a title still reads the same. Listings don't always keep the spaces of the original. */
export const sameTitle = (a, b) => {
  const [one, other] = [a, b].map((title) => title.replace(/\s+/g, ' ').trim())
  return one === other
}
/** Titles come from other people. A code span keeps them from linking or notifying anyone. */
export const quoted = (text) => '`' + text.replace(/[`\r\n]+/g, ' ').trim() + '`'
