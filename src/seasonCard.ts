import { channel, type Climb } from './catalog'
import type { Dates } from './marks'
import { progress, pyramid } from './sendStats'
import { download } from './share'
import { gradeOrder, isBoulderGrade } from './view'

const ink = '#21231f'
const paper = '#ffffff'
const wood = '#a7c99a'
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

async function render(items: Climb[], period: string) {
  const { hardest, areas } = progress(items)
  const frames = [...new Map(items.map((c) => [c.thumb, c])).values()].slice(0, 4)
  const [mark, avatar, photos] = await Promise.all([
    image('./icon.svg'),
    image(channel.avatar),
    Promise.all(frames.map(async (c) => ({ c, img: await image(c.thumb) }))),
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
  text('My season', 56, 228, 96, paper, 'left', 510)
  text(period, 1020, 223, 31, land, 'right', 425)

  const loaded = photos.flatMap(({ c, img }) => (img ? [{ c, img }] : []))
  const portraits = loaded.filter(({ img }) => img.naturalHeight > img.naturalWidth)
  const strips = portraits.length >= loaded.length / 2
  const top = 280
  const height = 510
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
    if (mark) ctx.drawImage(mark, 408, top + 145, 264, 220)
  }

  const stats = [
    [items.length, items.length === 1 ? 'Send' : 'Sends'],
    [areas, areas === 1 ? 'Area' : 'Areas'],
    [hardest?.grade ?? '—', 'Hardest'],
  ]
  stats.forEach(([value, label], i) => {
    text(value, 220 + i * 320, 910, 92, paper, 'center', 300)
    text(label, 220 + i * 320, 956, 32, land, 'center')
  })
  ctx.fillStyle = land
  box(60, 1008, 960, 282, 18)
  const sources = [...new Set(items.map((c) => c.gradeFrom).filter(Boolean))]
  const grades = gradeOrder(items)
  const boulders = grades.filter(isBoulderGrade)
  const rows = pyramid(items, boulders.length ? boulders : grades).reverse()
  text(boulders.length ? 'Boulders by grade' : 'Sends by grade', 94, 1063, 32, ink)
  if (sources.length) text('Grades from ' + sources.join(', '), 986, 1062, 23, ink, 'right', 555)
  // On a long scale put half the grades in each column, keeping every label legible.
  const columns = rows.length > 9 ? 2 : 1
  const per = Math.ceil(rows.length / columns)
  const step = Math.min(48, 188 / per)
  const width = columns === 1 ? 884 : 420
  rows.forEach(({ grade, count, fraction }, i) => {
    const x = 98 + Math.floor(i / per) * 464
    const y = 1169 + ((i % per) - (per - 1) / 2) * step
    const size = Math.min(28, step * 0.85)
    text(grade, x, y + size * 0.35, size, ink, 'left', 105)
    text(count, x + width, y + size * 0.35, size, ink, 'right')
    const w = Math.max(6, (width - 220) * fraction)
    ctx.fillStyle = wood
    box(x + (width - w) / 2, y - step * 0.32, w, step * 0.64, 6)
  })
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
  const filename = 'rockfolio-' + channel.key + '-season.png'
  const files = [new File([blob], filename, { type: blob.type })]
  try {
    if (navigator.canShare?.({ files })) {
      await navigator.share({ files, title: 'My season · Rockfolio' })
      return
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return
  }
  download([blob], filename, blob.type)
}
