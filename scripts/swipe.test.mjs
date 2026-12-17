import assert from 'node:assert/strict'
import { test } from 'node:test'
import { direction, release } from '../src/gesture.ts'

test('wait out taps and leave sideways or diagonal movement to the browser', () => {
  assert.equal(direction(2, -9), 'pending')
  assert.equal(direction(-20, 5), 'horizontal')
  assert.equal(direction(16, -18), 'horizontal')
  assert.equal(direction(5, -15), 'vertical')
  assert.equal(direction(-5, 15), 'vertical')
})

test('a sustained pull or a short flick steps once in either direction', () => {
  for (const sign of [-1, 1]) {
    const drag = (distance, ms) => release(sign * distance, ms, 844, false, false)
    assert.equal(drag(35, 10), 0)
    assert.equal(drag(55, 80), -sign)
    assert.equal(drag(55, 500), 0)
    assert.equal(drag(99, 500), 0)
    assert.equal(drag(100, 500), -sign)
  }
  assert.equal(release(-75, 500, 500, true, false), 1)
})

test('only a long downward pull closes the first or only climb', () => {
  assert.equal(release(120, 90, 844, true, false), 0)
  assert.equal(release(160, 900, 844, true, false), 'close')
  assert.equal(release(110, 900, 500, true, true), 'close')
  assert.equal(release(-200, 200, 844, true, true), 0)
})
