import assert from 'node:assert/strict'
import { test } from 'node:test'
import { portfolios, positionLabel } from '../src/catalog.ts'
import { approach, detailWindow } from '../src/recognition.ts'

test('the bearing starts at the upper tram station, not the distant parking lot', () => {
  const c = portfolios.boulderinggems.find((c) => c.id === 'nLYBYEgwSvk')
  const { origin, meters, direction } = approach(c)
  assert.equal(origin, 'the top of Palm Springs Aerial Tramway')
  assert.equal(direction, 'NW')
  assert.equal(Math.round(meters), 894)
  assert.equal(positionLabel(c), 'Position from a guide')
  assert.equal(positionLabel({ ...c, creatorPoint: true }), 'Position from the channel')
  assert.equal(approach({ ...c, precise: false }), undefined)
  assert.equal(positionLabel({ ...c, precise: false }), 'Approximate area')
  assert.equal(approach({ ...c, point: null }), undefined)
  assert.equal(positionLabel({ ...c, point: null }), 'No map location')
})

test('the close-up is square and stays on the rock at either edge of a portrait or landscape frame', () => {
  for (const aspect of [9 / 16, 16 / 9, 1]) {
    const { left, top, width, height } = detailWindow(aspect, [0, 1])
    assert.equal(left, 0)
    assert.equal(top + height, 1)
    assert.equal(width * aspect, height)
    const center = detailWindow(aspect, [0.5, 0.5])
    assert.equal(center.left + width / 2, 0.5)
    assert.equal(center.top + height / 2, 0.5)
  }
})
