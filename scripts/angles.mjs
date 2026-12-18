import assert from 'node:assert/strict'
import { localOnly, ownClipboard } from './local.mjs'

export async function checkAngles(browser, base, { published = false, capture = async () => {} } = {}) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 650
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await localOnly(page.context())
    await ownClipboard(page.context())
    const button = (name) => page.getByRole('button', { name, exact: true })
    const press = (el) => (phone ? el.tap() : el.click())
    const dialog = page.getByRole('dialog', { name: 'Another angle' })
    const id = '9TWqTNhgS6k'
    const other = 'RYBBNLWGV2s'
    const home = base + '?channel=betabyj#climb/' + id
    const peer = base + '?channel=boulderinggems#climb/' + other
    const cue = 'Set the right heel before reaching'
    const target = 'Keep the toe turned out'
    const otherKey = 'rockfolio:@BoulderingGems'
    const key = 'rockfolio:@BetaByJ'
    const read = () =>
      page.evaluate(
        ([key, otherKey, id, other]) => [
          JSON.parse(localStorage.getItem(key + ':cruxes'))[id][0],
          JSON.parse(localStorage.getItem(otherKey + ':cruxes'))[other][0],
        ],
        [key, otherKey, id, other],
      )
    const catalogs = []
    page.on('request', (r) => {
      if (r.url().includes('/assets/boulderinggems-')) catalogs.push(r.url())
    })
    await page.addInitScript(
      ({ id, cue, key, phone }) => {
        if (window !== window.top || localStorage.getItem(key)) return
        // Black Dot on Jared has three recordings. Protect a different one from the default match.
        if (!phone)
          localStorage.setItem(
            'rockfolio:scout',
            JSON.stringify({ choices: { 'jaredsartini/8yXevX2oJvY': true } }),
          )
        localStorage.setItem(key, JSON.stringify([id]))
        localStorage.setItem(
          key + ':cruxes',
          JSON.stringify({ [id]: [{ id: 'heel', start: 7.5, end: 11, cue }] }),
        )
      },
      { id, cue, key, phone },
    )
    try {
      await page.goto(home)
      await button('Pair this move').waitFor()
      if (published) assert.equal(catalogs.length, 0)
      // Back closes the angles, not the video under them.
      await press(button('Pair this move'))
      await dialog.waitFor()
      await page.goBack()
      await dialog.waitFor({ state: 'detached' })
      assert.match(page.url(), new RegExp('#climb/' + id + '$'))
      await press(button('Pair this move'))
      await dialog.waitFor()
      if (phone) await press(dialog.getByRole('button', { name: 'BoulderingGems' }))
      else assert.equal(await dialog.getByRole('button', { name: /Jared/i }).count(), 0)
      await dialog.getByText('from OpenBeta').waitFor()
      if (published) assert.ok(catalogs.length > 0)
      // Videos that can't be controlled still play by themselves.
      await dialog.getByText('can’t be controlled together right now').waitFor()
      assert.equal(await dialog.locator('iframe.loaded').count(), 2)
      assert.equal(await dialog.locator('.pair-poster').count(), 0)
      const without = async (why) => {
        await dialog.getByText(why).waitFor()
        assert.equal(await dialog.locator('iframe').count(), 0)
        await page.waitForFunction(
          () =>
            [...document.querySelectorAll('.move-pair .pair-poster img')].filter(
              (el) => el.naturalWidth > 0,
            ).length === 2,
        )
        assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
      }
      await dialog.getByLabel('Start', { exact: true }).fill('20')
      await dialog.getByLabel('End', { exact: true }).fill('120')
      const same = button('This is the same move')
      assert.ok(await same.isDisabled())
      await dialog.getByLabel('End', { exact: true }).fill('24')
      await dialog.getByLabel('New cue').fill(target)
      await capture(page, width, 'pair')
      await press(same)
      await button('View paired move').waitFor()
      await capture(page, width, 'cue')
      assert.equal(page.url(), home)
      const [one, two] = await read()
      assert.equal(one.cue, cue)
      assert.equal(two.cue, target)
      assert.equal(two.angle.move, one.id)
      assert.equal(one.angle.move, two.id)
      await page.context().setOffline(true)
      await press(button('View paired move'))
      await without('Video unavailable offline')
      for (const text of [cue, target, '0:07.5–0:11', '0:20–0:24'])
        await dialog.getByText(text, { exact: true }).waitFor()
      await capture(page, width, 'paired')
      await page.keyboard.press('Escape')
      await button('View paired move').waitFor()
      await page.context().setOffline(false)
      if (!phone) {
        await press(button('Edit crux at 0:07.5'))
        await press(button('Share crux'))
        await button('Share crux').getByText('Copied').waitFor()
        const shared = await page.evaluate(() => navigator.clipboard.readText())
        assert.equal(shared, home + '/crux/7.5/11')
      }
      await page.evaluate((other) => {
        localStorage.setItem(
          'rockfolio:scout',
          JSON.stringify({ choices: { ['boulderinggems/' + other]: true } }),
        )
      }, other)
      await page.reload()
      await page.locator('.video').getByText(cue, { exact: false }).first().waitFor()
      assert.equal(await page.locator('.cue-angle').count(), 0)
      await page.goto(peer)
      await page.locator('.scout-photo').waitFor()
      assert.equal(await page.locator('.cue-angle').count(), 0)
      assert.ok(!(await page.locator('.video').innerText()).includes(target))
      await page.evaluate(() => localStorage.removeItem('rockfolio:scout'))
      await page.addInitScript(() => {
        window.plays = []
        window.YT = {
          PlayerState: { ENDED: 0, PLAYING: 1 },
          Player: class {
            constructor(frame, { events }) {
              this.name = frame.title
              queueMicrotask(() => events.onReady({ target: this }))
            }
            mute() {}
            pauseVideo() {}
            seekTo(start) {
              this.start = start
            }
            setPlaybackRate() {}
            playVideo() {
              window.plays.push([this.name, this.start])
            }
            getPlayerState() {
              return 1
            }
            getCurrentTime() {
              return window.unplayed ? 0 : (this.start ?? 14) + 6
            }
            destroy() {}
          },
        }
      })
      await page.reload()
      await press(button('View paired move'))
      await page.waitForFunction(() => window.plays.length === 2)
      assert.deepEqual(await page.evaluate(() => window.plays), [
        ['BoulderingGems · Black Dot', 20],
        ['Beta by J · Black Dot', 7.5],
      ])
      await press(button('Unpair'))
      await button('Pair this move').waitFor()
      const [left, right] = await read()
      assert.equal(left.angle, undefined)
      assert.equal(right.angle, undefined)
      assert.equal(left.cue, cue)
      assert.equal(right.cue, target)
      await press(button('Pair this move'))
      // Nothing has been shown of it yet.
      await page.evaluate(() => (window.unplayed = true))
      await press(button('Use last 4 s'))
      assert.equal(await dialog.getByLabel('End', { exact: true }).inputValue(), '')
      await page.evaluate(() => (window.unplayed = false))
      await press(button('Use last 4 s'))
      assert.equal(await dialog.getByLabel('Start', { exact: true }).inputValue(), '0:16')
      assert.equal(await dialog.getByLabel('End', { exact: true }).inputValue(), '0:20')
      await press(button('Close angles'))
      if (width === 1366) {
        // Restore one side from a transfer and check repair without deleting the cue.
        await page.evaluate(
          ({ key, id, one }) => localStorage.setItem(key + ':cruxes', JSON.stringify({ [id]: [one] })),
          { key, id, one },
        )
        await page.goto(home)
        await press(button('View paired move'))
        await dialog.getByText(/Transfer your saves/).waitFor()
        await capture(page, width, 'missing-peer')
        await press(button('Pair again'))
        await dialog.getByLabel('Start', { exact: true }).fill('24')
        await dialog.getByLabel('End', { exact: true }).fill('28')
        await dialog.getByLabel('New cue').fill('Repaired cue')
        await press(same)
        await dialog.waitFor({ state: 'detached' })
        // Delete after reloading, before the peer catalog is available.
        await page.reload()
        await press(button('Edit crux at 0:07.5'))
        await press(button('Delete crux'))
        await page.goto(peer)
        await page
          .locator('.crux-chip')
          .getByText(/Repaired cue/)
          .waitFor()
        await page.locator('.crux-chip').getByText(new RegExp(target)).waitFor()
        assert.equal(await button('Pair this move').count(), 2)
        assert.equal(await button('View paired move').count(), 0)
        await capture(page, width, 'detached-peer')
      }
      assert.deepEqual(errors, [])
    } finally {
      await page.close()
    }
  }
}
