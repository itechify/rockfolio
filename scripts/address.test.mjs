import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { blank, readView, writeView, fold } from '../src/view.ts'
import { encodeReply } from '../src/replies.ts'
import { comparisonHash, identity, savedQuery } from '../src/address.ts'

test('an offline comparison keeps the selected partner and both marked starts', () => {
  assert.equal(
    comparisonHash('/rockfolio/compare/o2rO_Xt-Yj0/', '#0.1/2.3/boulderinggems'),
    '#compare/o2rO_Xt-Yj0/0.1/2.3/boulderinggems',
  )
})

test('an encoded chapter ID works without a fragment or trailing slash', () => {
  assert.equal(comparisonHash('/compare/lemqmZ_BbEM%7E2', ''), '#compare/lemqmZ_BbEM~2')
  assert.equal(comparisonHash('/climb/lemqmZ_BbEM~2/', ''), undefined)
})

test('an offline reply keeps the channel and shortlist in the query and the pick in the fragment', () => {
  const reply = encodeReply({
    area: 'Joshua Tree',
    name: 'Renée & J #1',
    problems: [],
    band: null,
    stamp: { weekend: '2026-12-19', id: 'sender-123', revision: 2 },
  })
  const plan = { ...blank, page: 'Areas', shortlist: ['Red Rock', 'Joshua Tree'], reply }
  const url = new URL(fold(writeView(plan, '?channel=betabyj')), 'https://local.test/')
  assert.equal(url.search, '?channel=betabyj&page=areas&shortlist=red-rock.joshua-tree')
  assert.match(url.hash, /^#reply=/)
  assert.deepEqual(readView(url.search, url.hash, climbs), plan)
  assert.equal(readView('?page=areas', url.hash, climbs).reply, undefined)
})

test('Saved searches stay in history, including on a shared list and behind a video', () => {
  const q = 'pink & gold #3 / 50%'
  const id = climbs[0].id
  for (const list of [null, [id]]) {
    const view = { ...blank, page: 'Saved', list, q }
    const query = fold(writeView(view, '?channel=betabyj&q=old'))
    assert.doesNotMatch(query, /q=|pink|gold/)
    assert.equal(readView(query, '', climbs).q, '')
    for (const hash of ['', '#climb/' + id, '#compare/' + id])
      assert.deepEqual(readView(query, hash, climbs, savedQuery(view)), view)
    assert.notEqual(identity(view), identity({ ...view, q: 'blue' }))
  }
  assert.equal(readView('?page=saved&q=legacy', '', climbs).q, 'legacy')
  assert.equal(readView('', '', climbs, q).q, '')
  assert.equal(savedQuery({ ...blank, q }), '')
  assert.equal(readView(writeView({ ...blank, q }, ''), '', climbs).q, q)
})
