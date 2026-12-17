import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'

export async function checkNextMove(browser, base, capture = async () => {}) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 600
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await localOnly(page.context())
    const press = (el) => (phone ? el.tap() : el.click())
    const button = (name) => page.getByRole('button', { name, exact: true })
    const input = page.getByRole('textbox', { name: 'Next try' })
    const cue = 'Left heel before the pinch'
    const change = 'Pull the heel in before reaching for the lip.'
    const id = 'wjEYyWXA35Q'
    const saved = base + '?channel=betabyj&page=saved'
    await page.goto(saved)
    await page.evaluate(
      ({ id, cue }) => {
        const key = 'rockfolio:@BetaByJ'
        localStorage.setItem(key, JSON.stringify([id]))
        localStorage.setItem(
          key + ':cruxes',
          JSON.stringify({
            [id]: [
              { id: 'heel', start: 31, end: 34, cue },
              { id: 'toe', start: 42, end: 46, cue: 'Flag the right foot' },
            ],
          }),
        )
      },
      { id, cue },
    )
    await page.reload()
    const row = page.locator('article[data-id="' + id + '"] .row')
    await press(row)
    const heel = button('Star crux at 0:31 for next attempt')
    const unstar = button('Unstar crux at 0:31')
    const toe = button('Star crux at 0:42 for next attempt')
    await press(toe)
    await press(heel)
    await toe.waitFor()
    await unstar.waitFor()
    await press(button('Next try'))
    await input.fill('Turn the knee out.')
    await input.press('Enter')
    await page.reload()
    const card = page.getByRole('region', { name: 'Next try' })
    await card.getByText('Turn the knee out.').waitFor()
    assert.equal(await card.getByRole('button', { name: /visit/ }).count(), 0)
    await unstar.waitFor()
    await press(button('Close video'))
    await press(button('Start session'))
    const attempt = button('Attempt')
    await press(attempt)
    await press(button('Not now, skip correction'))
    if (phone) await press(attempt)
    else {
      await attempt.press('Enter')
      assert.ok(await input.evaluate((el) => el === document.activeElement))
    }
    await input.fill(change)
    await capture(page, width, 'correction')
    await press(button('Done with correction'))
    await card.getByText(change).waitFor()
    await press(attempt)
    await input.fill('Discard this draft')
    await press(button('Done with correction'))
    await page.reload()
    await press(button('Undo attempt'))
    await card.getByText(change).waitFor()
    assert.doesNotMatch(
      await page.evaluate(() => localStorage.getItem('rockfolio:@BetaByJ:practice')),
      /Discard this draft/,
    )
    await press(button('End session'))
    await press(button('Done'))
    await press(button('Start session'))
    await page.locator('.session-moves').getByText('Last session · 2 attempts').waitFor()
    await button('Last visit').waitFor()
    await page.context().setOffline(true)
    await button('View climb details').waitFor()
    assert.match(await card.innerText(), /0:31–0:34/)
    await card.getByText(cue).waitFor()
    await card.getByText(change).waitFor()
    assert.ok(await card.locator('time').getAttribute('datetime'))
    assert.equal(await card.getByRole('button', { name: /^Replay/ }).count(), 0)
    await press(button('Last visit'))
    const visit = page.getByRole('dialog', { name: 'Last visit' })
    await visit.getByText('2 attempts').waitFor()
    assert.equal(await visit.getByRole('button', { name: /^Use this today/ }).count(), 2)
    await press(button('Close visits'))
    assert.ok(await page.locator('.next-move + .session-actions').isVisible())
    await capture(page, width, 'session')
    await press(button('View climb details'))
    await page.locator('.video .next-move').getByText(change).waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    assert.equal(await page.locator('.video').getByText(cue, { exact: true }).count(), 1)
    assert.equal(await page.locator('.crux-chip', { hasText: cue }).count(), 0)
    const viewer = page.locator('.video .next-move')
    await viewer.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, width, 'viewer')
    await press(button('Edit crux at 0:31'))
    const field = viewer.getByLabel('Crux cue')
    await field.fill(cue + '!')
    await field.press('Enter')
    await viewer.getByText(cue + '!').waitFor()
    await press(unstar)
    await heel.waitFor()
    await press(button('Next try'))
    await input.fill('Rest longer between tries.')
    await input.press('Enter')
    await press(button('Close video'))
    await page.locator('.session .next-move').getByText('Rest longer between tries.').waitFor()
    await page.context().setOffline(false)
    await press(button('Minimize session'))
    await press(page.getByRole('button', { name: /^Share 1 climb/ }))
    await page.locator('.toast').filter({ hasText: 'copied' }).waitFor()
    const copied = () => page.evaluate(() => navigator.clipboard.readText())
    const publicLink = new URL(await copied())
    assert.equal(publicLink.hash, '')
    assert.equal(publicLink.searchParams.get('list'), id)
    assert.doesNotMatch(publicLink.search, /practice|crux|heel|Rest/)
    await press(button('Manage'))
    await press(page.getByRole('button', { name: /^My other device/ }))
    await page.locator('.toast').filter({ hasText: 'Link copied' }).waitFor()
    const backup = await copied()
    assert.match(new URL(backup).hash, /practice=/)
    await page.evaluate(() => localStorage.clear())
    await page.goto(backup)
    await press(page.getByRole('button', { name: /^Import all 1/ }))
    await press(row)
    await card.getByText('Rest longer between tries.').waitFor()
    await press(heel)
    await card.getByText(change).waitFor()
    if (!phone) {
      await press(button('Close video'))
      await page.waitForURL((url) => !url.hash.startsWith('#climb/'))
      await page.goto(saved)
      await page.locator('article .sent').click()
      await page.evaluate(() => {
        window.printed = []
        const draw = CanvasRenderingContext2D.prototype.fillText
        CanvasRenderingContext2D.prototype.fillText = function (...args) {
          if (this.canvas.width === 1080) window.printed.push(args[0])
          return draw.apply(this, args)
        }
      })
      const download = page.waitForEvent('download')
      await press(page.getByRole('button', { name: /^My logbook/ }))
      await press(page.getByRole('button', { name: /^Season image/ }))
      await download
      const printed = await page.evaluate(() => window.printed.join(' '))
      assert.match(printed, /My season/)
      assert.doesNotMatch(printed, /heel|Rest longer|Turn the knee|The move/)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
}
