import assert from 'node:assert/strict'
import test from 'node:test'
import { channel, climbs } from '../src/catalog.ts'
import { scales } from '../src/circuit.ts'
import { noMarks } from '../src/marks.ts'
import {
  decodeReply,
  editBand,
  encodeReply,
  overlap,
  nextSaturday,
  receiveReply,
  weekendLabel,
} from '../src/replies.ts'

const area = 'Joshua Tree'
const items = climbs.filter((c) => c.area === area)
const problems = ['o2rO_Xt-Yj0', 'qOQTDIcdLO8'].map((id) => items.find((c) => c.id === id))
const grades = scales(climbs)
const reply = { area, problems, name: 'Sam & Léa', band: ['V3', 'V5'] }
const read = (raw) => decodeReply(raw, [{ area, items }], grades)

test('only the channel and chosen fields are in a reply', () => {
  const raw = encodeReply({
    ...reply,
    notes: { private: 'beta' },
    sent: [problems[0].id],
    saved: ['other'],
  })
  assert.deepEqual(JSON.parse(raw), [
    channel.key,
    'joshua-tree',
    problems.map((c) => c.id),
    reply.name,
    reply.band,
  ])
  assert.deepEqual(read(raw), reply)
  const minimal = { area, problems: [], name: '', band: null }
  assert.deepEqual(read(encodeReply(minimal)), minimal)
})
test('reject foreign, mismatched, oversized and malformed picks', () => {
  const raw = encodeReply(reply)
  for (const bad of [
    raw.replace(channel.key, 'other'),
    raw.replace('joshua-tree', 'red-rock'),
    '{',
    ...[
      { band: ['V5', 'V3'] },
      { band: ['V3', '5.10a'] },
      { problems: [...problems, items[3]] },
      { problems: [problems[0], problems[0]] },
      { problems: [climbs.find((c) => c.area !== area)] },
      { name: 'x'.repeat(33) },
    ].map((change) => encodeReply({ ...reply, ...change })),
  ])
    assert.equal(read(bad), undefined)
  assert.equal(decodeReply(raw, [{ area, items: problems.slice(1) }], grades), undefined)
})
test('overlap includes unsent saves and the easiest other climbs in the partner’s band', () => {
  const marks = { ...noMarks, saved: problems.map((c) => c.id), sent: [problems[1].id] }
  const { shared, warmups } = overlap(reply, climbs, marks)
  assert.deepEqual(shared, [problems[0]])
  assert.equal(warmups.length, 2)
  for (const c of warmups)
    assert.ok(c.area === area && c.filters.includes('V3') && !problems.includes(c))
  assert.deepEqual(overlap({ ...reply, band: null }, climbs, noMarks), { shared: [], warmups: [] })
})

test('dated replies use a real Saturday and a scoped revision, while old picks remain undated', () => {
  const stamp = { weekend: '2026-12-19', id: 'sender-123', revision: 1 }
  const pick = { ...reply, stamp }
  assert.deepEqual(read(encodeReply(pick)), pick)
  assert.equal(read(encodeReply(reply)).stamp, undefined)
  for (const change of [
    { weekend: '2026-12-20' },
    { weekend: '2026-02-31' },
    { revision: -1 },
    { revision: 1.5 },
    { id: '' },
  ]) {
    assert.equal(read(encodeReply({ ...reply, stamp: { ...stamp, ...change } })), undefined)
  }
  assert.equal(nextSaturday(new Date(2026, 11, 19)), stamp.weekend)
  assert.equal(nextSaturday(new Date(2026, 11, 20)), '2026-12-26')
  assert.match(weekendLabel(stamp.weekend), /Dec 19.*20.*2026/)
  const sameName = { ...pick, stamp: { ...stamp, id: 'sender-456' } }
  const edited = { ...pick, problems: [], stamp: { ...stamp, revision: 2 } }
  const newer = receiveReply([pick, sameName], edited)
  assert.deepEqual(newer, [edited, sameName])
  assert.deepEqual(receiveReply(newer, pick), newer)
  assert.equal(receiveReply(newer, { ...pick, stamp: { ...stamp, weekend: '2026-12-26' } }).length, 3)
})

test('editing either end keeps a valid grade band on a single scale', () => {
  const scales = [
    ['V9', 'V10'],
    ['5.11a', '5.11a/b', '5.12a/b'],
  ]
  const band = ['5.11a/b', '5.12a/b']
  assert.deepEqual(editBand(null, 0, 'V9', scales), ['V9', 'V9'])
  assert.deepEqual(editBand(['V9', 'V10'], 0, 'V9', scales), ['V9', 'V10'])
  assert.deepEqual(editBand(band, 0, '5.11a', scales), ['5.11a', '5.12a/b'])
  assert.deepEqual(editBand(band, 1, '5.11a', scales), ['5.11a', '5.11a'])
  assert.deepEqual(editBand(['5.11a', '5.11a/b'], 0, '5.12a/b', scales), ['5.12a/b', '5.12a/b'])
  for (const end of [0, 1]) assert.deepEqual(editBand(band, end, 'V9', scales), ['V9', 'V9'])
  assert.equal(editBand(band, 0, '', scales), null)
})
