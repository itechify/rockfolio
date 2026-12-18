import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatMove, shiftPair, startAt } from '../src/sync.ts'

test('comparison marks use tenths and stay inside the video', () => {
  assert.equal(startAt(-0.1, 30), 0)
  assert.equal(startAt(2.59, 30), 2.5)
  assert.equal(startAt(30, 30), 29.9)
  assert.equal(startAt(0.7 + 0.1, 30), 0.8)
})

test('both players move by the same amount, even when one runs out of room', () => {
  const starts = [2.5, 100]
  const lengths = [30, 119]
  assert.deepEqual(shiftPair([5, 102.5], 2, starts, lengths), [7, 104.5])
  assert.deepEqual(shiftPair([3, 100.5], -2, starts, lengths), starts)
  assert.deepEqual(
    shiftPair([20, 118], 2, starts, lengths).map((t) => t.toFixed(1)),
    ['20.9', '118.9'],
  )
  assert.deepEqual(shiftPair([5, 100], -0.1, starts, lengths), [5, 100])
  // A video that has ended no longer limits the other one.
  assert.deepEqual(shiftPair([32, 60], 2, starts, [Infinity, 119]), [34, 62])
  assert.deepEqual(shiftPair([5, 101], 0.1, starts, lengths), [5.1, 101.1])
})

test('repeating respects chapter starts and the shorter remaining video', () => {
  assert.deepEqual(repeatMove([12, 21], [1, 10], [30, 60]), { from: [7, 16], to: [12, 21] })
  assert.deepEqual(repeatMove([2, 11], [1, 10], [30, 60]), { from: [1, 10], to: [6, 15] })
  assert.deepEqual(repeatMove([4, 13], [1, 10], [30, 13]), { from: [1, 10], to: [4, 13] })
  assert.deepEqual(repeatMove([33, 33], [0, 0], [Infinity, 60]), { from: [28, 28], to: [33, 33] })
})
