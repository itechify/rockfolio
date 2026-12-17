import { test } from 'node:test'
import assert from 'node:assert/strict'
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
