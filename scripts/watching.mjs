// Checks that videos, cues and Autoplay do what the visitor meant.
import assert from 'node:assert/strict'
import { climbs, otherBeta, portfolios } from '../src/catalog.ts'
import { sorts } from '../src/view.ts'

const jared = portfolios.jaredsartini
/** Inside a longer video, where each climb has a known start. */
const inside = jared.find((c) => c.id === '79y2d15eWes~5')
const key = 'rockfolio:@JaredSartini'
const ids = (page, key) =>
  page.evaluate((key) => {
    const name = Object.keys(localStorage).find((k) => k.toLowerCase() === key.toLowerCase())
    return JSON.parse(localStorage.getItem(name) ?? '[]')
  }, key)
const ready = async (page, seconds = 60) => {
  await page.waitForFunction(() => window.fake)
  await page.evaluate((seconds) => (window.fake.getDuration = () => seconds), seconds)
}
const pausedAt = (page, at) =>
  page.evaluate((at) => {
    window.fake.state = 2
    window.fake.at = at
  }, at)

export function checkWatching(check, base, standIn) {
  check('a crux marked at a climb’s first moment is about that climb', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?channel=jaredsartini#climb/' + inside.id)
    await btn('Half speed').click()
    await ready(page, inside.seconds)
    for (const [state, at] of [
      [2, inside.start + 0.2],
      // Not played yet, when the player says it is at the beginning of the video.
      [-1, 0],
    ]) {
      await page.evaluate(
        ([state, at]) => ((window.fake.state = state), (window.fake.at = at)),
        [state, at],
      )
      await btn('Mark crux').click()
      await btn('start earlier by 0.5 seconds').waitFor()
      assert.deepEqual(await ids(page, key), [inside.id])
      await page.getByRole('button', { name: /^Delete/ }).click()
      await page.getByText('Crux deleted').waitFor()
    }
  })

  check(
    'Repeat stays in the part of a video that the visitor went back to',
    {},
    async ({ page, btn }) => {
      await page.route(/iframe_api/, standIn())
      await page.goto(base + '?channel=jaredsartini#climb/' + inside.id)
      await btn('Half speed').click()
      await ready(page, inside.seconds)
      await pausedAt(page, inside.start - 33)
      await btn('Repeat last 5 s').click()
      await page.waitForFunction(() => window.fake.seeks.length)
      assert.equal(await page.evaluate(() => window.fake.seeks.at(-1)), inside.start - 38)
      // Near its beginning, the climb before stays out of it.
      await page.locator('.study [aria-pressed=true]', { hasText: '–' }).click()
      await pausedAt(page, inside.start + 2)
      await btn('Repeat last 5 s').click()
      await page.waitForFunction((at) => window.fake.seeks.at(-1) === at, inside.start)
    },
  )

  check('a crux at the end of a looping Short goes on repeating', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const c = climbs.toSorted(sorts.Featured)[0]
    await page.goto(base)
    await page.evaluate(
      ([id, video, length]) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id]))
        const cue = { id: 'top', start: length - 4, end: length, cue: 'Top out' }
        localStorage.setItem('rockfolio:@BetaByJ:cruxes', JSON.stringify({ [video]: [cue] }))
      },
      [c.id, c.videoId, c.seconds],
    )
    await page.goto(base + '?q=#climb/' + c.id)
    await page.locator('.crux-chip button', { hasText: 'Top out' }).click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
    // The video ends just before the cue does, and starts over without saying so.
    await page.evaluate((length) => {
      window.fake.getDuration = () => length
      window.fake.seekTo(length - 1)
    }, c.seconds)
    await page.waitForFunction((to) => window.fake.getCurrentTime() > to, c.seconds - 0.4)
    const sent = await page.evaluate(() => {
      const { length } = window.fake.seeks
      window.fake.at = 0
      window.fake.since = performance.now()
      return length
    })
    await page.waitForFunction((n) => window.fake.seeks.length > n, sent)
    assert.equal(await page.evaluate(() => window.fake.seeks.at(-1)), c.seconds - 4)
    assert.equal(await btn('Exit loop').count(), 1)
  })

  check('Autoplay goes on from a video that YouTube won’t play', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Autoplay').click()
    await ready(page)
    await page.evaluate(() => {
      window.fake.state = -1
      window.fake.broken({ target: window.fake, data: 150 })
    })
    await page.locator('.autoplay', { hasText: 'Next in' }).waitFor()
    await page.waitForURL((url) => !url.href.endsWith(climbs[0].id))
    // The next one plays in the same frame, and isn't taken for the one before it.
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.autoplay').innerText(), 'Autoplay')
  })

  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1024, 768],
  ])
    check('Next stays under the pointer at ' + width + ' px', {}, async ({ page, btn }) => {
      await page.setViewportSize({ width, height })
      // Upright and wide videos, whose windows have different sizes, take turns here.
      await page.goto(base + '?channel=jaredsartini&area=Bishop')
      await page.locator('.row').first().click()
      await page.locator('dialog.video .theater').waitFor()
      // Opening moves the window up for a moment.
      await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running'))
      const box = await btn('Next climb').boundingBox()
      const shapes = new Set()
      for (let i = 0; i < 25; i++) {
        const was = page.url()
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await page.waitForFunction((was) => location.href !== was, was)
        shapes.add(await page.locator('dialog.video').getAttribute('class'))
      }
      assert.ok(shapes.size > 1, [...shapes].join())
    })

  check('a video that is slow to arrive offers YouTube', {}, async ({ page }) => {
    const held = Promise.withResolvers()
    await page.route(/youtube-nocookie/, async (route) => {
      await held.promise
      await route.fulfill({ contentType: 'text/html', body: '' })
    })
    // The wait before it says so is 8 seconds.
    await page.addInitScript(() => {
      const wait = window.setTimeout
      window.setTimeout = (run, ms, ...rest) => wait(run, ms === 8000 ? 200 : ms, ...rest)
    })
    await page.goto(base + '#climb/' + climbs[0].id)
    const late = page.getByRole('status').filter({ hasText: 'taking a while' })
    await late.waitFor()
    // The frame over it lets the press through.
    await late.getByRole('link', { name: 'Watch on YouTube' }).click({ trial: true })
    held.resolve()
    await late.waitFor({ state: 'detached' })
  })

  check('a control says that it waits for the player', {}, async ({ page, btn }) => {
    const held = Promise.withResolvers()
    await page.route(/iframe_api/, async (route) => {
      await held.promise
      await standIn()(route)
    })
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Half speed').click()
    const waiting = page.getByText('Connecting to the player')
    await waiting.waitFor()
    held.resolve()
    await waiting.waitFor({ state: 'detached' })
    await page.waitForFunction(() => window.fake?.rate === 0.5)
  })

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 720 },
  ])
    check('who else filmed a climb is in view at ' + viewport.width, { viewport }, async ({ page }) => {
      const c = portfolios.boulderinggems.find((c) => c.name === 'Crack O Pop')
      await page.goto(base + '?channel=boulderinggems#climb/' + c.id)
      const links = page.locator('.also .other-beta')
      await links.first().waitFor()
      assert.ok((await links.count()) >= 2)
      const hidden = await links.evaluateAll(
        (all) =>
          all.filter((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            return height < 44 || !el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
          }).length,
      )
      assert.equal(hidden, 0)
    })

  check('Autoplay waits for whoever pauses after the climb', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?channel=jaredsartini&sort=Newest#climb/' + inside.id)
    await btn('Autoplay').click()
    await ready(page, inside.seconds)
    await page.evaluate((at) => window.fake.seekTo(at), inside.start + inside.length + 0.5)
    await page.locator('.autoplay', { hasText: 'Next in' }).waitFor()
    await page.evaluate(() => window.fake.pauseVideo())
    await page.locator('.autoplay', { hasText: 'Autoplay' }).waitFor()
    await page.waitForTimeout(4600)
    assert.ok(page.url().endsWith(inside.id))
    await page.evaluate(() => window.fake.playVideo())
    await page.waitForURL((url) => !url.href.endsWith(inside.id))
  })

  check('Autoplay plays a video without known starts once', {}, async ({ page, btn }) => {
    const list = portfolios.adistefano91.toSorted(sorts.Featured)
    const at = list.findIndex(
      (c, i) => !c.timed && !list[i + 1].timed && list[i + 1].videoId === c.videoId,
    )
    let next = at
    while (!list[next].timed && list[next].videoId === list[at].videoId) next++
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?channel=adistefano91#climb/' + list[at].id)
    await btn('Autoplay').click()
    await ready(page)
    await page.evaluate(() => (window.fake.seekTo(59.9), (window.fake.state = 0)))
    await page.waitForURL((url) => !url.href.endsWith(list[at].id))
    assert.equal(new URL(page.url()).hash.split('/')[1], list[next].id)
    // Next still goes to each of them.
    await btn('Previous').click()
    await page.waitForURL((url) => url.href.endsWith(list[next - 1].id))
  })

  check('Next pair goes on from a climb that left the list', {}, async ({ page, btn }) => {
    const alone = climbs.filter((c) => !otherBeta(c)).slice(0, 3)
    const paired = climbs.filter(otherBeta).slice(0, 5)
    await page.goto(base)
    await page.evaluate(
      (list) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(list)),
      // The last one saved comes first.
      [...alone, ...paired].map((c) => c.id).reverse(),
    )
    await page.goto(base + '?page=saved')
    await page.locator('article[data-id="' + paired[0].id + '"] .row').click()
    await page.locator('dialog.video .place-save .save').click()
    await btn('Compare videos').click()
    await page.getByRole('button', { name: /next pair/i }).click()
    await page.waitForURL((url) => url.hash.startsWith('#compare/') && !url.hash.includes(paired[0].id))
    assert.equal(new URL(page.url()).hash.split('/')[1], paired[1].id)
  })

  check('another angle that fails with a signal can be tried again', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const id = '9TWqTNhgS6k'
    await page.goto(base)
    await page.evaluate((id) => {
      localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id]))
      const cue = { id: 'heel', start: 7.5, end: 11, cue: 'Right heel' }
      localStorage.setItem('rockfolio:@BetaByJ:cruxes', JSON.stringify({ [id]: [cue] }))
    }, id)
    await page.goto(base + '?q=#climb/' + id)
    await ready(page).catch(() => {})
    await btn('Pair this move').click()
    const dialog = page.getByRole('dialog', { name: 'Another angle' })
    await dialog.locator('iframe.loaded').first().waitFor()
    await page.evaluate(() => window.fake.broken())
    await dialog.getByText('can’t be played together right now').waitFor()
    assert.equal(await dialog.getByText('offline').count(), 0)
    await btn('Try again').click()
    await dialog.locator('iframe.loaded').first().waitFor()
    assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)))
  })
}
