import assert from 'node:assert/strict'
import test from 'node:test'
import { upNext } from '../src/queue.ts'

test('up next follows the filtered order and wraps without repeating the current climb', () => {
  const results = ['c', 'a', 'd', 'b']
  assert.deepEqual(upNext('d', results, 'b'), ['b', 'c', 'a'])
  assert.deepEqual(upNext('b', results, 'c'), ['c', 'a', 'd'])
  assert.deepEqual(upNext('a', ['a'], 'a'), [])
})

test('an unsaved climb keeps its place before the next result', () => {
  assert.deepEqual(upNext('b', ['a', 'c', 'd'], 'c'), ['c', 'd', 'a'])
  assert.deepEqual(upNext('b', []), [])
})

test('a large queue only draws a window, even across the end of the list', () => {
  const results = Array.from({ length: 1000 }, (_, i) => i)
  assert.deepEqual(upNext(997, results, 998), [998, 999, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
})
