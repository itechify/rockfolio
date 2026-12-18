import assert from 'node:assert/strict'
import test from 'node:test'
import { DOMParser } from '@xmldom/xmldom'
import { portfolios } from '../src/catalog.ts'
import { noMarks, writeNote } from '../src/marks.ts'
import { gpx } from '../src/share.ts'
import { spreadsheet } from '../src/sheet.ts'

const parse = (xml) => new DOMParser().parseFromString(xml, 'application/xml')
const peanut = portfolios.boulderinggems.find((c) => c.name === 'The Peanut')
const note = 'Heel on the edge & reach <left>'
const marks = writeNote(noMarks, peanut.id, note)
// A guide link and a grade credit can point to different directories.
const other = { ...peanut, id: 'other', gradeFrom: 'Mountain Project' }

test('GPX credits the grade independently of the guide and only includes notes on request', () => {
  const list = [peanut, other]
  const descriptions = (notes) => {
    const doc = parse(gpx(list, 'Day trip', notes))
    return Array.from(doc.getElementsByTagName('desc'), (el) => el.textContent)
  }
  const clean = descriptions()
  assert.match(clean[0], /^V7 · Grade from OpenBeta · /)
  assert.match(clean[1], /^V7 · Grade from Mountain Project · /)
  assert.ok(!clean[0].includes('Heel'))
  assert.deepEqual(descriptions(marks.notes), [clean[0] + ' · ' + note, clean[1]])
})

// The workbook stores the worksheet uncompressed. Read by cell address since empty cells are omitted.
function rowsOf(parts) {
  const file = Buffer.concat(parts).toString('utf8')
  const xml = file.match(/<worksheet .*?<\/worksheet>/s)[0]
  const [titles, ...rows] = Array.from(parse(xml).getElementsByTagName('row'), (row) =>
    Object.fromEntries(
      Array.from(row.getElementsByTagName('c'), (cell) => [
        cell.getAttribute('r').replace(/\d+$/, ''),
        cell.textContent,
      ]),
    ),
  )
  return rows.map((row) =>
    Object.fromEntries(Object.entries(titles).map(([key, title]) => [title, row[key]])),
  )
}

test('workbooks keep grade sources beside the grades and omit private notes by default', () => {
  const key = 'boulderinggems'
  const list = [peanut, other]
  const clean = spreadsheet(list, marks, { key })
  const [a, b] = rowsOf(clean)
  assert.equal(a.Grade, 'V7')
  assert.equal(a['Grade source'], 'OpenBeta')
  assert.equal(b['Grade source'], 'Mountain Project')
  assert.match(b.Guide, /openbeta\.io/)
  assert.ok(!('Note' in a))
  assert.ok(!Buffer.concat(clean).includes('Heel'))
  const personal = rowsOf(spreadsheet(list, marks, { key, includeNotes: true }))
  assert.equal(personal[0].Note, note)
  assert.equal(personal[1].Note, undefined)
})

test('the Rating column depends on the channel, even for a list of unrated climbs', () => {
  for (const [key, list] of Object.entries(portfolios)) {
    const climb = list.find((c) => c.rating === null) ?? list[0]
    const [row] = rowsOf(spreadsheet([climb], noMarks, { key }))
    assert.equal('Rating' in row, ['betabyj', 'jaredsartini'].includes(key), key)
  }
})

test('leaves out what XML cannot hold', () => {
  const c = portfolios.jaredsartini.find((c) => c.point)
  const file = gpx([c], 'Trip', { [c.id]: 'Left\u000b hand\u0000 & <right>' })
  assert.doesNotMatch(file, /[\0\x0b]/)
  assert.match(parse(file).getElementsByTagName('desc')[0].textContent, /Left hand & <right>$/)
})
