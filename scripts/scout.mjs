import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkScout(browser, base) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
  ]) {
    const phone = width === 390
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    const context = page.context()
    await localOnly(context)
    await context.route(service, weather())
    const errors = []
    const playback = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (/youtube|ytimg/.test(request.url())) playback.push(request.url())
    })
    // Also catch transient and unsourced frames, even if they disappear before the next assertion.
    await page.addInitScript(() => {
      window.framesCreated = 0
      new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) {
            if (node instanceof Element)
              window.framesCreated +=
                Number(node.matches('iframe')) + node.querySelectorAll('iframe').length
          }
      }).observe(document, { childList: true, subtree: true })
    })
    const press = (el) => (phone ? el.tap() : el.click())
    const click = (name) => press(page.getByRole('button', { name, exact: true }))
    const safe = async () => {
      assert.deepEqual(playback, [])
      assert.equal(await page.evaluate(() => window.framesCreated), 0)
      assert.equal(
        await page
          .locator(
            'iframe,script[src*="youtube"],.crux-timeline,.crux-hint,.study,.next-move,.session-moves,.correction,.autoplay',
          )
          .count(),
        0,
      )
      assert.doesNotMatch(await page.locator('body').innerText(), /Heel hook|Stay left/)
    }
    const id = 'wjEYyWXA35Q'
    const saved = base + '?channel=betabyj&page=saved'
    const still = page.locator('.scout-photo img')
    try {
      await page.goto(saved)
      await page.evaluate((id) => {
        const key = 'rockfolio:@BetaByJ'
        localStorage.setItem(key, JSON.stringify([id]))
        localStorage.setItem(
          key + ':cruxes',
          JSON.stringify({ [id]: [{ id: 'heel', start: 31, end: 34, cue: 'Heel hook' }] }),
        )
        localStorage.setItem(
          key + ':practice',
          JSON.stringify({
            [id]: [
              { at: 1, day: '2026-12-01', kind: 'star', move: 'heel', text: 'Heel hook' },
              { at: 2, day: '2026-12-01', kind: 'correction', move: 'heel', text: 'Stay left' },
            ],
          }),
        )
      }, id)
      await page.reload()
      await press(page.locator('.profile .toggle'))
      await click('Scout only by default')
      const row = page.locator('article[data-id="' + id + '"] .row')
      await row.getByText('Scout only').waitFor()
      if (!phone) {
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await row.locator('.thumbnail').hover()
        await page.locator('.pin').first().waitFor()
        await page.emulateMedia({ reducedMotion: 'reduce' })
      }
      await press(row)
      await still.evaluate((img) => img.decode())
      await page.keyboard.press('m')
      await safe()
      await click('Find it')
      await page.locator('.find-detail img').evaluate((img) => img.decode())
      await safe()
      await click('Back to climb')
      await click('Reveal beta')
      await click('Cancel')
      await safe()
      await click('Close video')
      await click('Start session')
      await click('Scout only')
      await still.waitFor()
      await safe()
      await click('Close video')
      await click('Attempt')
      await page.locator('.session .meta').getByText('1 attempt').waitFor()
      await click('Sent')
      await page.getByRole('button', { name: 'Undo send', exact: true }).waitFor()
      await safe()
      await click('End session')
      await click('Done')
      for (const hash of ['#compare/' + id, '#climb/' + id + '/crux/31/34']) {
        await page.goto(base + '?channel=betabyj' + hash)
        await still.waitFor()
        await safe()
      }
      await click('Reveal beta')
      await click('Show beta')
      await page.locator('iframe').waitFor()
      await page.locator('.next-move').getByText('Stay left').waitFor()
      assert.equal(await page.locator('iframe').count(), 1)
      await click('Scout only')
      await still.waitFor()
      assert.equal(await page.locator('iframe').count(), 0)
      playback.length = 0
      await page.reload()
      await still.waitFor()
      await safe()
      await page.goto(base + '?channel=boulderinggems#climb/TI3Gf7pYLGk')
      await still.waitFor()
      assert.match(await page.locator('.details .meta').innerText(), /Grade from OpenBeta/)
      await safe()
      assert.deepEqual(errors, [])
    } finally {
      await context.close()
    }
  }
}
