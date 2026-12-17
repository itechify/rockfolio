// The saved list as an Excel workbook, which every spreadsheet app opens. A CSV file would turn the
// grade 5.10 into 5.1, and lands in a single column where commas mark decimals.
import { catalogInfo, channel, locationName, ratingName, type Climb } from './catalog.ts'
import { isSent, sentOn, type Marks } from './marks.ts'
import { youtube } from './share.ts'

type Cell = string | number | { day: string } | { link: string }
const fieldsOfClimb: [title: string, width: number, value: (c: Climb, marks: Marks) => Cell][] = [
  ['Climb', 28, (c) => c.name],
  ['Grade', 9, (c) => c.grade ?? ''],
  ['Grade source', 20, (c) => c.gradeFrom],
  ['Rating', 12, (c) => (c.rating === null ? '' : ratingName(c.rating))],
  ['Type', 10, (c) => c.type],
  ['Area', 22, locationName],
  ['Boulder or sector', 24, (c) => c.crag || c.sector || ''],
  ['Sent', 7, (c, marks) => (isSent(marks, c.id) ? 'Yes' : 'No')],
  ['Sent on', 12, (c, marks) => ({ day: sentOn(marks, c.id) })],
  ['Note', 40, (c, marks) => marks.notes[c.id] ?? ''],
  ['Video', 30, (c) => ({ link: youtube(c) })],
  ['Guide', 30, (c) => ({ link: c.guide ?? '' })],
  // Only where they point at the climb itself.
  ['Latitude', 11, (c) => (c.precise && c.point ? c.point[1] : '')],
  ['Longitude', 11, (c) => (c.precise && c.point ? c.point[0] : '')],
]

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const xml = (text: string) =>
  text
    // Characters that XML has no way to write.
    .replace(/[\0-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '')
    // The most that Excel accepts in a cell.
    .slice(0, 32767)
    .replace(/[&<>"]/g, (c) => escapes[c])
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const packaged = 'http://schemas.openxmlformats.org/package/2006/'
const relations = (items: [type: string, target: string][]) =>
  head +
  `<Relationships xmlns="${packaged}relationships">` +
  items
    .map(([type, target], i) => {
      const outside = type === 'hyperlink' ? ' TargetMode="External"' : ''
      return `<Relationship Id="rId${i + 1}" Type="${office}/${type}" Target="${xml(target)}"${outside}/>`
    })
    .join('') +
  '</Relationships>'
/** In the order of the styles below. */
const [bold, date, wrapped, linked] = [1, 2, 3, 4]

function sheet(list: Climb[], marks: Marks, rated: boolean, includeNotes: boolean) {
  const columns = fieldsOfClimb.filter(
    ([title]) => (rated || title !== 'Rating') && (includeNotes || title !== 'Note'),
  )
  const links: [string, string][] = []
  const places: string[] = []
  const text = (at: string, value: string, style = 0) =>
    value &&
    `<c r="${at}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
  const letter = (i: number) => String.fromCharCode(65 + i)
  const rows = list.map((c, i) => {
    const cells = columns.map(([title, , value], k) => {
      const at = letter(k) + (i + 2)
      const cell = value(c, marks)
      if (typeof cell === 'number') return `<c r="${at}"><v>${cell}</v></c>`
      if (typeof cell === 'string') return text(at, cell, title === 'Note' ? wrapped : 0)
      if ('day' in cell) {
        // Counted from the end of 1899, as Excel does.
        const days = Date.parse(cell.day + 'T00:00Z') / 864e5 + 25569
        return cell.day && `<c r="${at}" s="${date}"><v>${days}</v></c>`
      }
      if (cell.link) {
        links.push(['hyperlink', cell.link])
        places.push(`<hyperlink ref="${at}" r:id="rId${links.length}"/>`)
      }
      return text(at, cell.link, linked)
    })
    return `<row r="${i + 2}">${cells.join('')}</row>`
  })
  const titles = columns.map(([title], k) => text(letter(k) + 1, title, bold)).join('')
  const widths = columns.map(
    ([, width], k) => `<col min="${k + 1}" max="${k + 1}" width="${width}" customWidth="1"/>`,
  )
  const body =
    head +
    `<worksheet xmlns="${main}" xmlns:r="${office}">` +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    `</sheetView></sheetViews><cols>${widths.join('')}</cols>` +
    `<sheetData><row r="1">${titles}</row>${rows.join('')}</sheetData>` +
    `<autoFilter ref="A1:${letter(columns.length - 1)}${list.length + 1}"/>` +
    (places.length ? `<hyperlinks>${places.join('')}</hyperlinks>` : '') +
    '</worksheet>'
  return { body, links: relations(links) }
}
const styles =
  head +
  `<styleSheet xmlns="${main}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>` +
  '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
  '<font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  // Number format 14 is a short date in the order of the reader's own country.
  '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">' +
  '<alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>'

/** A row for each climb, with its date and links. Notes are opt-in for each download. */
export function spreadsheet(
  list: Climb[],
  marks: Marks,
  { includeNotes = false, key = channel.key } = {},
) {
  const rated = catalogInfo[key].ratings.some((rating) => rating !== null)
  const { body, links } = sheet(list, marks, rated, includeNotes)
  const kind = 'application/vnd.openxmlformats-'
  const part = (name: string, type: string) =>
    `<Override PartName="/xl/${name}.xml" ContentType="${kind}officedocument.spreadsheetml.${type}+xml"/>`
  return zip({
    '[Content_Types].xml':
      head +
      `<Types xmlns="${packaged}content-types">` +
      `<Default Extension="rels" ContentType="${kind}package.relationships+xml"/>` +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      part('workbook', 'sheet.main') +
      part('worksheets/sheet1', 'worksheet') +
      part('styles', 'styles') +
      '</Types>',
    '_rels/.rels': relations([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml':
      head +
      `<workbook xmlns="${main}" xmlns:r="${office}"><sheets>` +
      '<sheet name="Climbs" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relations([
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
    ]),
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': body,
    'xl/worksheets/_rels/sheet1.xml.rels': links,
  })
}

const table = Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})
function checksum(bytes: Uint8Array) {
  let sum = -1
  for (const byte of bytes) sum = (sum >>> 8) ^ table[(sum ^ byte) & 255]
  return ~sum >>> 0
}
/** Numbers of two or four bytes, the smallest part first. */
function fields(...values: [size: 2 | 4, value: number][]) {
  return Uint8Array.from(
    values.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255)),
  )
}
/** Files stored one after another without compression, then a list of where each one starts. */
function zip(files: Record<string, string>) {
  const encode = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const index: Uint8Array<ArrayBuffer>[] = []
  const size = (list: Uint8Array[]) => list.reduce((sum, part) => sum + part.length, 0)
  for (const [path, text] of Object.entries(files)) {
    const [name, data] = [encode.encode(path), encode.encode(text)]
    const about = fields(
      // Version 2.0, UTF-8 names, no compression, midnight on January 1, 1980.
      ...([
        [2, 20],
        [2, 0x800],
        [2, 0],
        [2, 0],
        [2, 33],
        [4, checksum(data)],
        [4, data.length],
        [4, data.length],
        [2, name.length],
        [2, 0],
      ] as [2 | 4, number][]),
    )
    const start = size(parts)
    parts.push(fields([4, 0x04034b50]), about, name, data)
    index.push(fields([4, 0x02014b50], [2, 20]), about)
    index.push(fields([2, 0], [2, 0], [2, 0], [4, 0], [4, start]), name)
  }
  const count = Object.keys(files).length
  const end = fields([4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count])
  return [...parts, ...index, end, fields([4, size(index)], [4, size(parts)], [2, 0])]
}
