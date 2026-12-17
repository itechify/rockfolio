import assert from 'node:assert/strict'
import test from 'node:test'
import { climbs, portfolios } from '../src/catalog.ts'
import { cruxHash, cueHistory, cueLimit, nextMove, readPractice } from '../src/crux.ts'
import {
  gains,
  importPreview,
  joinMarks,
  noMarks,
  takeBack,
  writeCrux,
  writePractice,
} from '../src/marks.ts'
import { encodeReply } from '../src/replies.ts'
import { gpx } from '../src/share.ts'
import { spreadsheet } from '../src/sheet.ts'
import {
  blank,
  filterClimbs,
  fold,
  readView,
  savedMatch,
  searchableMarks,
  writeView,
} from '../src/view.ts'

const c = climbs[0]
const heel = { id: 'heel', start: 2, end: 4, cue: 'High heel' }
const toe = { id: 'toe', start: 5, end: 7, cue: 'Engage toe' }
const moves = writeCrux(writeCrux(noMarks, c, heel), c, toe)
const event = (at, move, text) => ({
  at,
  day: at < 5 ? '2026-12-12' : '2026-12-15',
  kind: text === undefined ? 'star' : 'correction',
  move: move?.id ?? '',
  text: text ?? move?.cue ?? '',
})
const starred = writePractice(moves, c.id, event(1, heel))
const first = writePractice(starred, c.id, event(2, heel, 'Pull inward'))
const later = writePractice(first, c.id, event(5, heel, 'Twist left'))

test('one star per climb, with dated corrections for each cue and a climb fallback', () => {
  assert.deepEqual(cueHistory(moves, c.id), [])
  assert.deepEqual(nextMove(later, c), { move: heel, correction: event(5, heel, 'Twist left') })
  const switched = writePractice(later, c.id, event(6, toe))
  assert.deepEqual(nextMove(switched, c), { move: toe, correction: undefined })
  const cleared = writePractice(switched, c.id, event(7))
  const general = writePractice(cleared, c.id, event(8, undefined, 'Rest more'))
  assert.deepEqual(nextMove(general, c), {
    move: undefined,
    correction: event(8, undefined, 'Rest more'),
  })
  const back = writePractice(general, c.id, event(9, heel))
  assert.deepEqual(nextMove(back, c), nextMove(later, c))
  const changed = writeCrux(back, c, { ...heel, cue: 'Heel down' })
  assert.equal(nextMove(changed, c).move.cue, 'Heel down')
  assert.deepEqual(cueHistory(changed, c.id).slice(0, 3), [
    event(1, heel),
    event(2, heel, 'Pull inward'),
    event(5, heel, 'Twist left'),
  ])
  assert.equal(nextMove(writeCrux(back, c, heel, true), c).move, undefined)
})

test('typing edits a single correction, clearing it restores the previous reminder', () => {
  const typing = writePractice(later, c.id, event(5, heel, 'x'.repeat(120)))
  assert.equal(nextMove(typing, c).correction.text.length, cueLimit)
  assert.equal(cueHistory(typing, c.id).length, 3)
  assert.deepEqual(writePractice(typing, c.id, event(5, heel, ' ')), first)
  const general = writePractice(noMarks, c.id, event(4, undefined, 'Rest'))
  assert.deepEqual(general.saved, [c.id])
  assert.equal(general.cruxes, undefined)
  assert.equal(general.notes[c.id], undefined)
})

test('a private transfer includes only selected chapters and never puts corrections in the query', () => {
  const chapters = portfolios.jaredsartini.filter((c) => c.videoId === 'rFzC2cHpHGo')
  const [a, b] = chapters
  let marks = writeCrux(writeCrux(noMarks, a, heel), b, toe)
  marks = writePractice(marks, a.id, event(1, heel))
  marks = writePractice(marks, b.id, event(2, toe))
  marks = writePractice(marks, b.id, event(3, toe, 'Hidden'))
  assert.equal(nextMove(marks, a).move.id, 'heel')
  assert.equal(nextMove(marks, b).move.id, 'toe')
  const { brought } = importPreview(marks, [a.id])
  assert.deepEqual(brought.practice, { [a.id]: [event(1, heel)] })
  const transfer = fold(
    writeView(
      { ...blank, page: 'Saved', list: [a.id], practice: marks.practice, cruxes: marks.cruxes },
      '',
    ),
  )
  const [query, hash] = transfer.split('#')
  assert.doesNotMatch(query, /practice|heel|crux/)
  assert.doesNotMatch(transfer, /Hidden/)
  assert.deepEqual(readView(query, '#' + hash, chapters).practice, brought.practice)
  assert.equal(readView(query, '#practice=broken', chapters).list[0], a.id)
})

test('imports merge new history once and undo preserves later local work', () => {
  const joined = joinMarks(first, later)
  assert.equal(gains(first, joined), '1 cue update')
  assert.deepEqual(joinMarks(joined, later), joined)
  assert.deepEqual(takeBack(joined, first, joined), first)
  assert.deepEqual(takeBack(later, noMarks, first), {
    ...starred,
    cruxes: { [c.videoId]: [heel] },
    practice: { [c.id]: [event(1, heel), event(5, heel, 'Twist left')] },
  })
  assert.equal(nextMove(joinMarks(writePractice(first, c.id, event(7, toe)), later), c).move.id, 'toe')
})

test('damaged or foreign events do not displace valid history', () => {
  const good = event(4, heel, 'Pull')
  assert.deepEqual(
    readPractice(
      {
        other: [good],
        [c.id]: [
          null,
          1,
          {},
          good,
          good,
          { ...good, day: '2026-02-30' },
          { ...good, at: -1 },
          { ...good, move: 5 },
          { ...good, text: 5 },
          { ...good, kind: 'other' },
        ],
      },
      (id) => id === c.id,
    ),
    { [c.id]: [good] },
  )
})

test('public crux, partner reply, GPX and spreadsheet omit private focus and corrections', () => {
  const reply = { area: c.area, problems: [c], name: 'J', band: null }
  assert.equal(encodeReply({ ...reply, ...later }), encodeReply(reply))
  assert.equal(cruxHash(c.id, nextMove(later, c).move), '#climb/' + c.id + '/crux/2/4')
  for (const output of [
    gpx([c], 'Trip', later.notes),
    Buffer.concat(spreadsheet([c], later)).toString(),
    Buffer.concat(spreadsheet([c], later, { includeNotes: true })).toString(),
  ])
    assert.doesNotMatch(output, /practice|High heel|Twist left|Pull inward/)
})

test('an old star only coaches a chapter while the cue overlaps it', () => {
  const chapter = { ...c, start: 4, length: 1 }
  const rest = writePractice(later, c.id, event(6, undefined, 'Rest'))
  assert.deepEqual(nextMove(rest, chapter), { move: undefined, correction: event(6, undefined, 'Rest') })
  assert.equal(nextMove(writePractice(rest, c.id, event(7, toe)), chapter).move, undefined)
  const crossing = { ...heel, end: 4.5 }
  assert.deepEqual(nextMove(writeCrux(rest, c, crossing), chapter), {
    move: crossing,
    correction: event(5, heel, 'Twist left'),
  })
})

test('Saved searches every correction and just the cues in the selected chapter', () => {
  const left = { ...c, start: 0, length: 5 }
  const right = { ...c, id: c.id + '~2', start: 5, length: 10 }
  const marks = { ...later, saved: [left.id, right.id], notes: { [left.id]: 'Secret note 437' } }
  const matches = (q, patch = {}) =>
    filterClimbs([left, right], { ...blank, page: 'Saved', q, ...patch }, marks)
  assert.deepEqual(matches('engage toe'), [right])
  assert.deepEqual(matches('pull inward'), [left])
  assert.deepEqual(matches('twist 437'), [left])
  assert.equal(savedMatch('engage', marks)(right), 'Cue · Engage toe')
  assert.equal(savedMatch('inward', marks)(left), 'Correction · Pull inward')
  assert.equal(savedMatch('437', marks)(left), 'Note · Secret note 437')
  const protectedMarks = searchableMarks(marks, new Set([left.videoId]))
  for (const q of ['engage', 'inward', '437']) {
    assert.deepEqual(filterClimbs([left, right], { ...blank, page: 'Saved', q }, protectedMarks), [])
    assert.deepEqual(matches(q, { list: marks.saved }), [])
    assert.deepEqual(matches(q, { page: 'Explore' }), [])
  }
})
