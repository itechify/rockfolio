import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogInfo, channel, channels, climbs, otherBeta, portfolios } from '../src/catalog.ts'
import { readScout, revealScope, scoutSettings } from '../src/scout.ts'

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

test('legacy Scout choices protect all verified recordings, including cold comparison partners', () => {
  const c = climbs.find((c) => c.name === 'Black Dot')
  const jared = channels.find((p) => p.key === 'jaredsartini')
  const group = catalogInfo[jared.key].siblings.find((ids) => ids.includes('8yXevX2oJvY'))
  const prefs = {
    defaultOnly: false,
    choices: { 'jaredsartini/8yXevX2oJvY': true, 'jaredsartini/nNr9nGLYfiM': false },
  }
  const scout = scoutSettings(prefs)
  for (const id of group) {
    assert.ok(scout.only({ id }, jared))
    assert.ok(scout.still.has(id))
    assert.equal(scout.only({ id }, channel), false)
  }
  assert.equal(
    scout.partners(c).some((p) => p.channel === jared),
    false,
  )
  const alex = channels.find((p) => p.key === 'adistefano91')
  const midnight = portfolios[alex.key].find((c) => c.name === 'Midnight Lightning')
  assert.equal(revealScope(midnight), 'both recordings of Midnight Lightning')
  assert.equal(
    scoutSettings({ defaultOnly: true, choices: { ['adistefano91/' + midnight.id]: false } }).only(
      midnight,
      alex,
    ),
    true,
  )
})
