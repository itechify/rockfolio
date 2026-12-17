import assert from 'node:assert/strict'
import test from 'node:test'
import { channel, climbs } from '../src/catalog.ts'
import { scales } from '../src/circuit.ts'
import { noMarks } from '../src/marks.ts'
import { decodeReply, encodeReply, overlap } from '../src/replies.ts'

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
