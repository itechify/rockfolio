import assert from 'node:assert/strict'
import test from 'node:test'
import { channel, channels, climbs, otherBeta, portfolios } from '../src/catalog.ts'
import { readScout, scoutSettings } from '../src/scout.ts'

test('damaged scout settings cannot supply a reveal', () => {
  for (const raw of [null, '!', 'null'])
    assert.deepEqual(readScout(raw), { defaultOnly: false, choices: {} })
  const settings = readScout('{"defaultOnly":true,"choices":{"betabyj/a":"false","betabyj/b":false}}')
  assert.deepEqual(settings.choices, { 'betabyj/b': false })
  assert.equal(scoutSettings(settings).only({ id: 'a' }), true)
})

test('a reveal belongs only to this channel and chapter, and leaves shared previews still', () => {
  const c = climbs.find(otherBeta)
  const key = channel.key + '/' + c.id
  const scout = scoutSettings({ defaultOnly: true, choices: { [key]: false } })
  assert.equal(scout.only(c), false)
  assert.equal(scout.only(c, channels[1]), true)
  const chapter = portfolios.jaredsartini.find((c) => c.id.includes('~'))
  const selected = scoutSettings({
    defaultOnly: false,
    choices: { ['jaredsartini/' + chapter.id]: true },
  })
  assert.equal(selected.only(chapter, channels[1]), true)
  assert.equal(selected.only({ id: chapter.videoId }, channels[1]), false)
  assert.ok(selected.still.has(chapter.videoId))
  assert.deepEqual(scout.partners(c), [])
  assert.equal(scout.still.has(c.videoId), false)
  assert.equal(scout.still.has(climbs.find((x) => x !== c).videoId), true)
})

test('a protected partner is never embedded by comparison', () => {
  const c = climbs.find(otherBeta)
  const partner = otherBeta(c)
  const choices = { [partner.channel.key + '/' + partner.climb.id]: true }
  const scout = scoutSettings({ defaultOnly: false, choices })
  assert.equal(scout.only(c), false)
  assert.ok(!scout.partners(c).includes(partner))
})
