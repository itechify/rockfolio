import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channels, portfolios } from '../src/catalog.ts'
import { counterpart, detachPeer, pairMoves, unpairMoves } from '../src/angles.ts'
import { cruxHash, readCruxes } from '../src/crux.ts'
import { gains, joinMarks, noMarks, takeBack, writeCrux } from '../src/marks.ts'
import { blank, fold, writeView, readView } from '../src/view.ts'

const [jared, gems] = channels.slice(1)
const chapter = portfolios[jared.key].find((c) => c.id === 'psTEOaHkUPQ~6')
const other = portfolios[gems.key].find((c) => c.id === 'SkCxw3geWHk')
const a = {
  climb: chapter,
  channel: jared,
  move: { start: 383.5, end: 387, id: 'heel', cue: 'Weight the heel' },
}
const b = {
  climb: other,
  channel: gems,
  move: { start: 45, end: 49, id: 'toe', cue: 'Turn the toe out' },
}
const initial = writeCrux(noMarks, chapter, a.move)
const paired = pairMoves(a, b, initial, noMarks)
const one = { ...a, move: paired.own.cruxes[chapter.videoId][0] }
const two = { ...b, move: paired.other.cruxes[other.videoId][0] }

test('each channel owns one cue and a reciprocal reference, even after independent edits', () => {
  assert.equal(counterpart(one, gems, other, paired.other), two.move)
  assert.equal(counterpart(two, jared, chapter, paired.own), one.move)
  assert.deepEqual(paired.own.saved, [chapter.id])
  assert.deepEqual(paired.other.saved, [other.id])
  assert.deepEqual(initial.cruxes[chapter.videoId], [a.move])
  assert.ok(!JSON.stringify(paired.own).includes(b.move.cue))
  assert.ok(!JSON.stringify(paired.other).includes(a.move.cue))
  const changed = writeCrux(paired.other, other, { ...two.move, cue: 'Press down', start: 45.5 })
  assert.equal(counterpart(one, gems, other, changed).cue, 'Press down')
  const unpaired = unpairMoves(one, gems, other, paired.own, { ...changed, saved: [] })
  assert.deepEqual(unpaired.own, initial)
  assert.deepEqual(unpaired.other.saved, [])
  assert.deepEqual(unpaired.other.cruxes[other.videoId], [{ ...b.move, start: 45.5, cue: 'Press down' }])
})

test('a chapter, not its whole upload, owns a pair', () => {
  const neighbor = portfolios[jared.key].find((c) => c.id === 'psTEOaHkUPQ~5')
  assert.equal(pairMoves({ ...a, climb: neighbor }, b, initial, noMarks), undefined)
  assert.equal(pairMoves(a, { ...b, channel: jared }, initial, noMarks), undefined)
  assert.equal(pairMoves(one, b, paired.own, noMarks), undefined)
  assert.equal(counterpart(two, jared, neighbor, paired.own), undefined)
  const stale = writeCrux(paired.other, other, {
    ...two.move,
    angle: { ...two.move.angle, move: 'different' },
  })
  assert.equal(counterpart(one, gems, other, stale), undefined)
  assert.equal(unpairMoves(one, gems, other, paired.own, stale).other, stale)
  assert.equal(counterpart(one, gems, other, noMarks), undefined)
})

test('private per-channel transfers reconnect in either order and public crux links carry only times', () => {
  function transfer(marks, profile) {
    const link = fold(
      writeView({ ...blank, page: 'Saved', list: marks.saved, cruxes: marks.cruxes }, ''),
    )
    const [query, fragment] = link.split('#')
    assert.doesNotMatch(query, /cruxes|angle/)
    const view = readView(query, '#' + fragment, portfolios[profile.key])
    const restored = joinMarks(noMarks, { ...noMarks, saved: view.list, cruxes: view.cruxes })
    assert.deepEqual(restored, marks)
    return restored
  }
  const own = transfer(paired.own, jared)
  const theirs = transfer(paired.other, gems)
  assert.deepEqual(
    counterpart({ ...one, move: own.cruxes[chapter.videoId][0] }, gems, other, theirs),
    two.move,
  )
  assert.equal(cruxHash(chapter.id, one.move), '#climb/' + chapter.id + '/crux/383.5/387')
  assert.doesNotMatch(writeView({ ...blank, page: 'Saved', list: own.saved }, ''), /cruxes|angle|heel/)
})

test('damaged link metadata cannot destroy a valid cue or smuggle in another cue', () => {
  for (const angle of [
    true,
    {},
    { ...one.move.angle, move: 1 },
    { ...one.move.angle, owner: 'foreign' },
  ]) {
    const restored = readCruxes({ [chapter.videoId]: [{ ...a.move, angle }] }, () => chapter.seconds)
    assert.deepEqual(restored, initial.cruxes)
  }
  const angle = { ...one.move.angle, cue: 'not part of this record' }
  assert.deepEqual(
    readCruxes({ [chapter.videoId]: [{ ...a.move, angle }] }, () => chapter.seconds),
    paired.own.cruxes,
  )
})

test('transferring a later pairing preserves local edits and can be undone', () => {
  const local = writeCrux(initial, chapter, { ...a.move, cue: 'Lower heel first' })
  const restored = joinMarks(local, paired.own)
  assert.equal(gains(local, restored), '1 paired cue')
  assert.deepEqual(restored.cruxes[chapter.videoId][0], { ...one.move, cue: 'Lower heel first' })
  assert.deepEqual(joinMarks(restored, paired.own), restored)
  assert.deepEqual(takeBack(restored, local, restored), local)
  assert.deepEqual(takeBack(paired.own, noMarks, initial), paired.own)
})

test('deleting one cue detaches only the reciprocal reference and leaves peer data intact', () => {
  const peer = { ...paired.other, saved: [], notes: { [other.id]: 'Unrelated note' } }
  const detached = detachPeer(one, gems, peer)
  assert.deepEqual(detached, { ...peer, cruxes: { [other.videoId]: [b.move] } })
  assert.equal(detachPeer(one, gems, detached), detached)
  const reassigned = writeCrux(peer, other, { ...two.move, angle: { ...two.move.angle, move: 'new' } })
  assert.equal(detachPeer(one, gems, reassigned), reassigned)
  assert.equal(detachPeer(one, jared, peer), peer)
})
