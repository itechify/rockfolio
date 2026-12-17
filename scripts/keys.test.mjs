import assert from 'node:assert/strict'
import test from 'node:test'
import { rowIndex, shortcut } from '../src/keys.ts'

test('move through filtered results without wrapping, including an empty list', () => {
  assert.equal(rowIndex(-1, 0, 'next'), -1)
  assert.equal(rowIndex(-1, 5, 'next'), 0)
  assert.equal(rowIndex(0, 5, 'previous'), 0)
  assert.equal(rowIndex(1, 5, 'next'), 2)
  assert.equal(rowIndex(4, 5, 'previous'), 3)
  assert.equal(rowIndex(4, 5, 'next'), 4)
})

test('arrows stay local and actions need a focused climb', () => {
  for (const [key, arrow, move] of [
    ['j', 'ArrowDown', 'next'],
    ['k', 'ArrowUp', 'previous'],
  ]) {
    assert.equal(shortcut({ key, repeat: true }, false, false), move)
    assert.equal(shortcut({ key: arrow }, false, false), undefined)
    assert.equal(shortcut({ key: arrow }, true, false), move)
  }
  for (const [key, action] of [
    ['s', 'save'],
    ['o', 'open'],
    ['x', 'compare'],
  ]) {
    assert.equal(shortcut({ key }, true, true), action)
    assert.equal(shortcut({ key }, true, false), undefined)
    assert.equal(shortcut({ key, repeat: true }, true, true), undefined)
  }
  assert.equal(shortcut({ key: 'Enter' }, true, true), undefined)
})

test('distinguish quick jump, help and search from list keys and browser shortcuts', () => {
  assert.equal(shortcut({ key: 'k', metaKey: true }, true, true), 'jump')
  assert.equal(shortcut({ key: 'k', ctrlKey: true }, false, false), 'jump')
  assert.equal(shortcut({ key: '?', shiftKey: true }, false, false), 'help')
  assert.equal(shortcut({ key: '/' }, false, false), 'search')
  assert.equal(shortcut({ key: 's', ctrlKey: true }, true, true), undefined)
  assert.equal(shortcut({ key: 'j', altKey: true }, true, true), undefined)
  assert.equal(shortcut({ key: 'ArrowDown', shiftKey: true }, true, true), undefined)
})
