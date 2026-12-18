import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { capture, nudge, timedRange, cruxHash, parseCrux, readCruxes, cueLimit } from '../src/crux.ts'
import { gains, joinMarks, noMarks, writeCrux, writeNote } from '../src/marks.ts'
import { blank, fold, writeView, readView } from '../src/view.ts'

const c = climbs[0]
const move = { start: 5.5, end: 9.5, id: 'one', cue: 'Right heel & bump #2' }
test('the last four seconds end at the closest half second, within the video', () => {
  assert.deepEqual(capture(9.41, 40), { start: 5.5, end: 9.5 })
  assert.deepEqual(capture(0, 40), { start: 0, end: 0.5 })
  assert.deepEqual(capture(1.1, 40), { start: 0, end: 1 })
  assert.deepEqual(capture(8, 3), { start: 0, end: 3 })
  // A climb in a longer video leaves out the one before, unless the player is still there.
  assert.deepEqual(capture(64, 198, 62), { start: 62, end: 64 })
  assert.deepEqual(capture(80, 198, 62), { start: 76, end: 80 })
  assert.deepEqual(capture(50, 198, 62), { start: 46, end: 50 })
})
test('timed drafts accept minutes or seconds and obey the same half-second video limits as links', () => {
  assert.deepEqual(timedRange(' 1:03.5 ', '2:00', 120), { start: 63.5, end: 120 })
  assert.deepEqual(timedRange('0', '0.5', 1), { start: 0, end: 0.5 })
  assert.deepEqual(timedRange('90', '1:31', 91), { start: 90, end: 91 })
  for (const from of ['', '1:6', '0:60', '1:00.1', '-5', '0x10', '2e1', '1:02:03', '0:01.55'])
    assert.equal(timedRange(from, '120', 120), undefined)
  assert.equal(timedRange('10', '10', 20), undefined)
  assert.equal(timedRange('10', '9', 20), undefined)
  assert.equal(timedRange('10', '0:20.5', 20), undefined)
})
test('step either end without crossing the other or leaving the video', () => {
  const tiny = { start: 0, end: 0.5 }
  for (const [edge, by] of [
    ['start', -0.5],
    ['start', 0.5],
    ['end', -0.5],
    ['end', 0.5],
  ])
    assert.deepEqual(nudge(tiny, edge, by, 0.5), tiny)
  assert.deepEqual(nudge(move, 'start', 0.5, 20), { start: 6, end: 9.5 })
  assert.deepEqual(nudge(move, 'end', -0.5, 20), { start: 5.5, end: 9 })
})
test('chapter links carry only times and ignore invalid or unrelated fragments', () => {
  const id = 'video~2'
  const hash = cruxHash(id, move)
  assert.equal(hash, '#climb/video~2/crux/5.5/9.5')
  assert.deepEqual(parseCrux(hash, id, 10), { start: 5.5, end: 9.5 })
  assert.equal(parseCrux(hash, id, 9), undefined)
  assert.equal(parseCrux(hash, 'video', 10), undefined)
  for (const suffix of [
    '',
    '/1/2',
    '/crux/0/0',
    '/crux/1/0',
    '/crux/-1/1',
    '/crux/1/2.8',
    '/crux/1/2/3',
  ])
    assert.equal(parseCrux('#climb/' + id + suffix, id, 20), undefined)
  assert.equal(parseCrux('#compare/' + id + '/crux/1/2', id, 20), undefined)
})
test('old and corrupt shelves retain only valid marks from this catalog', () => {
  const length = (id) => (id === c.videoId ? c.seconds : 0)
  for (const input of [undefined, null, {}, [], false]) assert.deepEqual(readCruxes(input, length), {})
  const input = {
    missing: [move],
    [c.videoId]: [
      null,
      42,
      {},
      { ...move, end: 99999 },
      { ...move, cue: 3 },
      move,
      move,
      { ...move, id: 'two', cue: 'x'.repeat(100) },
    ],
  }
  assert.deepEqual(readCruxes(input, length), {
    [c.videoId]: [move, { ...move, id: 'two', cue: 'x'.repeat(cueLimit) }],
  })
})
test('device links round-trip private cues separately from notes, for saved videos only', () => {
  const own = writeCrux(writeNote(noMarks, c.id, 'Pad below'), c, move)
  const another = writeCrux(own, climbs[1], { ...move, id: 'two', cue: 'Hidden' })
  const link = fold(
    writeView(
      { ...blank, page: 'Saved', list: own.saved, notes: own.notes, cruxes: another.cruxes },
      '',
    ),
  )
  const [query, hidden] = link.split('#')
  assert.ok(!query.includes('crux') && !link.includes('Hidden'))
  const view = readView(query, '#' + hidden, climbs)
  assert.deepEqual(view.notes, own.notes)
  assert.deepEqual(view.cruxes, own.cruxes)
  const imported = joinMarks(noMarks, { ...own, cruxes: view.cruxes })
  assert.match(gains(noMarks, imported), /1 crux/)
  assert.deepEqual(joinMarks(imported, own), imported)
  assert.deepEqual(writeCrux(own, c, move, true).cruxes, {})
  assert.equal(readView(query, '#cruxes=broken', climbs).list[0], c.id)
})
