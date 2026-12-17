import assert from 'node:assert/strict'
import test from 'node:test'
import { upNext } from '../src/queue.ts'

test('up next follows the filtered order and wraps without repeating the current climb', () => {
  const results = ['c', 'a', 'd', 'b']
  assert.deepEqual(upNext('d', results, 'b'), ['d', 'b', 'c', 'a'])
  assert.deepEqual(upNext('b', results, 'c'), ['b', 'c', 'a', 'd'])
  assert.deepEqual(upNext('a', ['a'], 'a'), ['a'])
})

test('a nearby or unsaved climb keeps its place before the next result', () => {
  assert.deepEqual(upNext('b', ['a', 'c', 'd'], 'c'), ['b', 'c', 'd', 'a'])
  assert.deepEqual(upNext('b', []), ['b'])
})

test('a large queue only draws a window, even across the end of the list', () => {
  const results = Array.from({ length: 1000 }, (_, i) => i)
  assert.deepEqual(upNext(997, results, 998), [997, 998, 999, 0, 1, 2, 3, 4, 5, 6, 7, 8])
})
