import assert from 'node:assert/strict'
import test from 'node:test'
import { cardPosition, clearOf, edgeArrow, shared } from '../src/mapGeometry.ts'

const map = { width: 800, height: 600 }
const card = { width: 256, height: 200 }

test('pin cards flip below the top pins and stay clear of both map edges', () => {
  const above = cardPosition({ left: 795, top: 580 }, map, card)
  assert.ok(above.top + card.height < 580)
  assert.ok(above.left + card.width < map.width)
  const below = cardPosition({ left: 5, top: 15 }, map, card)
  assert.ok(below.top > 15)
  assert.ok(below.left > 0)
  assert.equal(cardPosition({ left: 400, top: 300 }, map, card).left, 272)
})

test('short maps place the card beside the pin', () => {
  for (const left of [100, 700]) {
    const pos = cardPosition({ left, top: 150 }, { ...map, height: 300 }, card)
    assert.ok(left < pos.left || left > pos.left + card.width)
    assert.ok(pos.top > 0 && pos.top + card.height < 300)
  }
})

test('edge arrow appears only outside the map and points along the line to the pin', () => {
  assert.equal(edgeArrow({ left: 0, top: 600 }, map), null)
  for (const [x, y] of [
    [500, 0],
    [-500, 0],
    [0, 400],
    [0, -400],
    [800, -400],
    [-500, 900],
  ]) {
    const arrow = edgeArrow({ left: 400 + x, top: 300 + y }, map)
    assert.equal(arrow.angle, Math.atan2(y, x))
    assert.ok(Math.abs((arrow.left - 400) * y - (arrow.top - 300) * x) < 1e-6)
    assert.ok((arrow.left - 400) * x + (arrow.top - 300) * y > 0)
    assert.equal(Math.round(Math.min(arrow.left, arrow.top, 800 - arrow.left, 600 - arrow.top)), 24)
  }
})

test('a view shares what an earlier one covered', () => {
  const known = [0, 0, 10, 10]
  assert.equal(shared(known, known), 1)
  assert.equal(shared(known, [2, 2, 4, 4]), 1)
  assert.equal(shared(known, [5, 0, 15, 10]), 0.5)
  assert.equal(shared(known, [-5, -5, 15, 15]), 0.25)
  assert.equal(shared(known, [20, 20, 30, 30]), 0)
})

test('a card moves the shortest way clear of the buttons, and stays on the map', () => {
  const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height })
  const frame = box(0, 0, 390, 400)
  const tools = box(336, 200, 44, 190)
  const region = box(12, 12, 120, 44)
  assert.equal(clearOf(box(60, 100, 208, 90), [tools, region], frame), null)
  // A nudge to the left is less than lifting it over the buttons.
  assert.deepEqual(clearOf(box(140, 250, 208, 90), [tools, region], frame), [-18, 0])
  // Moving left would leave the map, so it goes up.
  assert.deepEqual(clearOf(box(4, 180, 340, 60), [tools, region], frame), [0, -46])
  // Buttons without a size are hidden.
  assert.equal(clearOf(box(60, 100, 208, 90), [box(100, 120, 0, 0)], frame), null)
})
