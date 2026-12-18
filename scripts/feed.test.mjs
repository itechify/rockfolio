import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideLink, quoted, readFeed, sameTitle, timedLines } from './feed.mjs'

const entry = (id, published, description) => `<entry>
  <yt:videoId>${id}</yt:videoId>
  <published>${published}</published>
  <media:group><media:description>${description}</media:description></media:group>
</entry>`
test('the channel feed gives each video its California day and plain description', () => {
  const feed = readFeed(
    '<feed><published>2020-01-01T00:00:00+00:00</published>' +
      entry('VeIUhXWscTo', '2026-12-14T04:58:05+00:00', 'Don&#39;s &amp; &lt;Co&gt;\nline two') +
      entry('abcdefghijk', '2026-07-01T18:00:00+00:00', '') +
      '</feed>',
  )
  assert.deepEqual(feed.get('VeIUhXWscTo'), {
    date: '2026-12-13',
    description: "Don's & <Co>\nline two",
  })
  assert.deepEqual(feed.get('abcdefghijk'), { date: '2026-07-01', description: '' })
  assert.equal(feed.size, 2)
})
test('descriptions offer guide links and the times of climbs', () => {
  const text =
    'Fun day https://example.com/route/1\n0:41 Ketchup\nManhattan Project V6 0:31\n:06 Slab\n' +
    'https://www.mountainproject.com/route/111915745/nightcrawler)'
  assert.equal(guideLink(text), 'https://www.mountainproject.com/route/111915745/nightcrawler')
  assert.equal(guideLink('nothing here'), '')
  assert.deepEqual(timedLines(text), ['0:41 Ketchup', 'Manhattan Project V6 0:31', ':06 Slab'])
})
test('titles stay inert in a pull request', () => {
  assert.equal(quoted('Thanks `@someone`\n# big'), '`Thanks  @someone # big`')
})

test('a title counts as changed for its words, not its spaces', () => {
  assert.ok(sameTitle('Hidden  - Mt. Woodson\u00a0Bouldering ', 'Hidden - Mt. Woodson Bouldering'))
  assert.ok(!sameTitle('Hidden - Mt. Woodson Bouldering', 'Hidden Sit - Mt. Woodson Bouldering'))
})
