import { test } from 'node:test'
import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { blank, readView, writeView, fold } from '../src/view.ts'
import { encodeReply } from '../src/replies.ts'
import { comparisonHash } from '../src/address.ts'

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
