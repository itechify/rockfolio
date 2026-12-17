import { channel, type Climb } from './catalog'
import type { Dates } from './marks'
import { progress, sendCharts } from './sendStats'
import { elapsed, type Session, type sessionStats } from './session'
import { download } from './share'

const ink = '#21231f'
const paper = '#ffffff'
const sentBar = 'color-mix(in srgb, #21231f 50%, #a7c99a)'
const land = '#f3efdf'
const head = '"Manrope Variable", sans-serif'
const body = '"DM Sans Variable", sans-serif'
const date = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

async function image(src: string) {
  const img = new Image()
  img.src = src
  // Photos that haven't yet been cached may be missing offline.
  return img.decode().then(
    () => img,
    () => null,
  )
}

async function card() {
  const [mark, avatar] = await Promise.all([
    image('./icon.svg'),
    image(channel.avatar),
    document.fonts.load('800 80px ' + head),
    document.fonts.load('650 32px ' + body),
    document.fonts.ready,
  ])
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')!
  function text(
    value: string | number,
    x: number,
    y: number,
    size: number,
    color = paper,
    align: CanvasTextAlign = 'left',
    max = 960,
  ) {
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.font = size >= 40 ? '800 ' + size + 'px ' + head : '650 ' + size + 'px ' + body
    ctx.letterSpacing = size >= 40 ? -size * 0.03 + 'px' : '0px'
    ctx.fillText(String(value), x, y, max)
  }
  function box(x: number, y: number, w: number, h: number, r = 10) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  function photo(img: HTMLImageElement, x: number, y: number, w: number, h: number, crop = 0.5, r = 10) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.clip()
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const width = scale * img.naturalWidth
    const height = scale * img.naturalHeight
    ctx.drawImage(img, x + (w - width) / 2, y + (h - height) * crop, width, height)
    ctx.restore()
  }

  ctx.fillStyle = ink
  ctx.fillRect(0, 0, 1080, 1350)
  if (mark) ctx.drawImage(mark, 56, 49, 68, 57)
  text('Rockfolio', 132, 94, 48)
  text(channel.name, avatar ? 934 : 1020, 89, 32, land, 'right')
  if (avatar) photo(avatar, 956, 44, 64, 64, 0.5, 32)
  return { mark, canvas, ctx, text, box, photo }
}

type Day = { session: Session; stats: ReturnType<typeof sessionStats> }

async function render(items: Climb[], period: string, day?: Day) {
  const { records, areas, boulders, routes, ungraded } = progress(items)
  const { charts, split, sources } = sendCharts(items)
  const frames = [...new Map(items.map((c) => [c.thumb, c])).values()].slice(0, 4)
  const [{ mark, canvas, ctx, text, box, photo }, photos] = await Promise.all([
    card(),
    Promise.all(frames.map(async (c) => ({ c, img: await image(c.thumb) }))),
  ])
  text(day ? 'My session' : 'My season', 56, 228, 96, paper, 'left', 510)
  text(period, 1020, 223, 31, land, 'right', 425)

  const loaded = photos.flatMap(({ c, img }) => (img ? [{ c, img }] : []))
  const portraits = loaded.filter(({ img }) => img.naturalHeight > img.naturalWidth)
  const strips = portraits.length >= loaded.length / 2
  const top = 280
  const height = day ? 480 : charts.length ? 395 : 600
  // Tall frames share one row. Stack landscape frames in pairs to avoid
  // cropping the climber out of the top or bottom of a panoramic strip.
  const frameColumns = strips ? loaded.length : Math.min(2, loaded.length)
  const frameWidth = (960 + 12) / (frameColumns || 1) - 12
  loaded.forEach(({ c, img }, i) => {
    const column = i % frameColumns
    const paired = loaded.length > column + frameColumns
    const row = Math.floor(i / frameColumns)
    const h = paired ? (height - 12) / 2 : height
    photo(
      img,
      60 + column * (frameWidth + 12),
      top + row * (h + 12),
      frameWidth,
      h,
      parseFloat(c.crop.split(' ')[1]) / 100,
    )
  })
  if (!loaded.length) {
    ctx.fillStyle = land
    box(60, top, 960, height)
    if (mark) ctx.drawImage(mark, 408, top + (height - 220) / 2, 264, 220)
  }

  if (day) {
    const {
      session,
      stats: { sent, tried, attempts, perSend, records },
    } = day
    text(session.area, 540, 846, 62, paper, 'center')
    const values = [
      [elapsed(session.ended! - session.started), 'Duration'],
      [tried.length, 'Climbs tried'],
      [sent.length, 'Sends'],
      [attempts, 'Attempts'],
      [perSend ?? '—', 'Attempts per send'],
    ]
    values.forEach(([value, label], i) => {
      const x = [186, 410, 558, 700, 910][i]
      text(value, x, 960, 54, paper, 'center', i === 0 ? 260 : 145)
      text(label, x, 1000, 25, land, 'center', i === 4 ? 208 : 144)
    })
    ctx.fillStyle = land
    box(60, 1060, 960, 230, 18)
    if (!records.length)
      text(
        sent.length
          ? 'Sent · ' + sent[0].name
          : tried.length
            ? 'Tried · ' + tried[0].name
            : 'My session · ' + session.area,
        540,
        1192,
        52,
        ink,
        'center',
        884,
      )
    records.forEach(({ climb: c, label }, i) => {
      const y = 1175 + (i - (records.length - 1) / 2) * 66
      text(records.length === 1 ? 'Hardest send' : 'Hardest ' + label, 88, y + 10, 28, ink, 'left', 208)
      text(c.name, 318, y + 10, 42, ink, 'left', 448)
      text(c.grade, 986, y + (c.gradeFrom ? 0 : 10), 42, ink, 'right', 190)
      if (c.gradeFrom) text('From ' + c.gradeFrom, 986, y + 26, 21, ink, 'right', 210)
    })
    return png(canvas)
  }
  const stats = [
    [items.length, items.length === 1 ? 'Send' : 'Sends'],
    [areas, areas === 1 ? 'Area' : 'Areas'],
    ...records.map(({ label, climb }) => [climb.grade, 'Hardest ' + label]),
  ]
  const column = 960 / stats.length
  const baseline = top + height + 92
  stats.forEach(([value, label], i) => {
    const x = 60 + (i + 0.5) * column
    text(value, x, baseline, 76, paper, 'center', column - 14)
    text(label, x, baseline + 40, 28, land, 'center', column - 12)
  })
  text(
    [
      boulders + (boulders === 1 ? ' boulder' : ' boulders'),
      routes + (routes === 1 ? ' route' : ' routes'),
      ungraded + ' ungraded',
    ].join('   ·   '),
    540,
    baseline + 98,
    30,
    land,
    'center',
  )

  // Give longer scales extra columns, with room for every grade even on a mixed card.
  const groups = charts.map(({ title, total, rows }) => {
    const filled = rows.filter((row) => row.count).reverse()
    return { title, total, filled, columns: Math.ceil(filled.length / 12) }
  })
  const columns = groups.reduce((sum, group) => sum + group.columns, 0)
  const stride = 918 / Math.max(1, columns)
  let left = 94
  if (columns) {
    ctx.fillStyle = land
    box(60, 906, 960, 384, 18)
  }
  for (const { title, total, filled, columns } of groups) {
    text(title + ' · ' + total + ' sent', left, 955, 30, ink, 'left', stride * columns - 26)
    const per = Math.ceil(filled.length / columns)
    const step = Math.min(48, 264 / per)
    const width = stride - 26
    filled.forEach(({ grade, count, fraction }, i) => {
      const x = left + Math.floor(i / per) * stride
      const y = 1105 + ((i % per) - (per - 1) / 2) * step
      const size = Math.min(28, step * 0.86)
      text(grade, x, y + size * 0.35, size, ink, 'left', 98)
      text(count, x + width, y + size * 0.35, size, ink, 'right')
      const w = Math.max(6, (width - 168) * fraction)
      ctx.fillStyle = sentBar
      box(x + 104 + (width - 168 - w) / 2, y - step * 0.32, w, step * 0.64, 6)
    })
    left += stride * columns
  }
  if (split) text('Split grades count at the first grade', 94, 1270, 22, ink)
  if (sources.length) text('Grades from ' + sources.join(', '), 986, 1270, 22, ink, 'right', 480)
  return png(canvas)
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))),
      'image/png',
    ),
  )
}

export async function shareSeason(sent: Climb[], dates: Dates, start: string, end: string) {
  const recent = sent.filter((c) => dates[c.id] >= start && dates[c.id] <= end)
  const period = recent.length
    ? date.format(new Date(start)) + ' – ' + date.format(new Date(end))
    : 'All time'
  const items = (recent.length ? recent : [...sent]).sort((a, b) =>
    (dates[b.id] ?? '').localeCompare(dates[a.id] ?? ''),
  )
  const blob = await render(items, period)
  return shareCard(blob, 'season')
}

export async function shareSession(session: Session, stats: ReturnType<typeof sessionStats>) {
  const items = [...stats.sent, ...stats.tried]
  const period = new Date(session.started).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return shareCard(await render(items, period, { session, stats }), 'session')
}

type StoryCard = Pick<Climb, 'name' | 'grade' | 'gradeFrom' | 'thumb' | 'small' | 'crop'> & {
  summary: string
  area: string
  cues: [string, string][]
}

/** Receives only what the visitor chose to print. */
export async function shareStory(story: StoryCard) {
  const [{ mark, canvas, ctx, text, box, photo }, frame] = await Promise.all([
    card(),
    image(story.thumb).then((img) => img ?? image(story.small)),
  ])
  const height = 776 - story.cues.length * 54
  if (frame) photo(frame, 60, 150, 960, height, parseFloat(story.crop.split(' ')[1]) / 100, 18)
  else {
    ctx.fillStyle = land
    box(60, 150, 960, height, 18)
    if (mark) ctx.drawImage(mark, 408, 150 + (height - 220) / 2, 264, 220)
  }
  const top = 150 + height
  text(story.name, 60, top + 98, 78)
  const grade = story.grade
    ? story.grade + (story.gradeFrom ? ' from ' + story.gradeFrom : '')
    : 'Ungraded'
  text([grade, story.area].filter(Boolean).join('   ·   '), 60, top + 159, 36, land)
  story.cues.forEach(([time, cue], i) => {
    const y = top + 225 + i * 54
    text(time, 60, y, 30, land, 'left', 230)
    text(cue || 'Crux', 312, y, 32, paper, 'left', 708)
  })
  ctx.fillStyle = land
  box(60, 1150, 960, 140, 18)
  ctx.fillStyle = '#a7c99a'
  box(100, 1184, 72, 72, 36)
  ctx.strokeStyle = ink
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(118, 1219)
  ctx.lineTo(131, 1232)
  ctx.lineTo(153, 1208)
  ctx.stroke()
  text(story.summary, 206, 1239, 58, ink, 'left', 770)
  return shareCard(await png(canvas), 'story')
}

async function shareCard(blob: Blob, kind: 'season' | 'session' | 'story') {
  const filename = 'rockfolio-' + channel.key + '-' + kind + '.png'
  const files = [new File([blob], filename, { type: blob.type })]
  try {
    if (navigator.canShare?.({ files })) {
      await navigator.share({ files, title: 'My ' + kind + ' · Rockfolio' })
      return
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return
  }
  download([blob], filename, blob.type)
}
