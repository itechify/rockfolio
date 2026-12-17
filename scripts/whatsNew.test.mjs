import assert from 'node:assert/strict'
import test from 'node:test'
import { returning, seenKey, unseen, whatsNew } from '../src/whatsNew.ts'

test('a welcome, last channel or channel marks identify earlier visits', () => {
  assert.equal(returning([]), false)
  assert.equal(returning([seenKey, 'unrelated']), false)
  for (const key of ['welcome', 'channel', '@BetaByJ', '@jaredsartini:sent', '@Adistefano91:notes'])
    assert.equal(returning(['rockfolio:' + key]), true)
})

test('only new ids appear, even for releases on the same day or in a different order', () => {
  const ids = whatsNew.map((entry) => entry.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const { date } of whatsNew) assert.match(date, /^\d{4}-\d{2}-\d{2}$/)
  assert.deepEqual(unseen(undefined), whatsNew)
  assert.deepEqual(unseen(ids), [])
  assert.deepEqual(unseen(['retired', ...ids.slice(1).reverse()]), [whatsNew[0]])
})
