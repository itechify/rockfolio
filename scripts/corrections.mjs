import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkCorrections(browser, base, shots) {
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [1366, 900],
  ]) {
    const phone = width < 500
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const press = (target) => (phone ? target.tap() : target.click())
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => press(btn(name))
    const choose = (name) => press(page.locator('.session-list button', { hasText: name }))
    const date = (day) => page.clock.setFixedTime(new Date('2026-12-' + day + 'T12:00:00'))
    const shoot = async (name) => {
      if (shots) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: shots + '/' + name + '-' + width + '.png',
          style: '* { -webkit-tap-highlight-color: transparent !important; }',
        })
      }
    }
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText
      window.printed = []
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        if (this.canvas.width === 1080 && this.canvas.height === 1350) window.printed.push(String(value))
        draw.call(this, value, ...args)
      }
    })
    await date(19)
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await click('Start session')
    await choose("Ryan's Roof")
    await click('Sent')
    await choose('Fidelman Arete')
    await click('Attempt')
    await click('End session')
    await click('Done')
    await page.locator('dialog.session').waitFor({ state: 'detached' })
    await date(20)
    await press(page.getByRole('link', { name: /^Saved/ }))
    if (phone) await click('Toggle climb list')
    await click("Sent Ryan's Roof")
    await press(page.locator('.toast button', { hasText: 'Undo' }))
    await page.locator('.record strong', { hasText: "Ryan's Roof" }).waitFor()
    await click("Sent Ryan's Roof")
    await page.reload()
    if (phone) await click('Toggle climb list')
    await press(page.locator('.session-history summary'))
    await press(page.locator('.session-history button'))
    const summary = page.locator('.session-summary')
    await summary.waitFor()
    assert.deepEqual(await summary.locator('dd').allInnerTexts(), ['00:00:00', '1', '0', '1', '—'])
    assert.equal(await summary.locator('.session-best').count(), 0)
    await shoot('corrected')
    const download = page.waitForEvent('download')
    await click('Share image')
    const file = await download
    if (shots) await file.saveAs(shots + '/card-' + width + '.png')
    const printed = await page.evaluate(() => window.printed)
    assert.equal(printed[printed.indexOf('Sends') - 1], '0')
    assert.ok(printed.includes('Tried · Fidelman Arete'))
    assert.ok(!printed.includes("Ryan's Roof"))
    await click('Correct this session')
    await click("Mark sent for Ryan's Roof")
    await summary.locator('.session-best strong', { hasText: "Ryan's Roof" }).waitFor()
    await click("Remove send for Ryan's Roof")
    await summary.locator('.session-best').waitFor({ state: 'detached' })
    await shoot('editing')
    await click('Undo')
    await summary.locator('.session-best strong', { hasText: "Ryan's Roof" }).waitFor()
    await click('Done')
    await page.locator('.record strong', { hasText: "Ryan's Roof" }).waitFor()
    await page
      .locator('.send-calendar')
      .getByText(/1 send on 1 day/)
      .waitFor()
    await date(18)
    await page.goto(base + '?channel=betabyj&q=Roof+Romp')
    await click('Save Roof Romp')
    await press(page.getByRole('link', { name: /^Saved/ }))
    if (phone) await click('Toggle climb list')
    await click('Sent Roof Romp')
    await click('Save Roof Romp')
    await date(19)
    await page.goto(base + '?channel=betabyj&area=Joshua+Tree')
    await click('Start session')
    await page.locator('.session-list').waitFor()
    await page.context().setOffline(true)
    await choose('Roof Romp')
    await click('Attempt')
    await shoot('repeat')
    await click('Logged Dec 18 · Review')
    await page.locator('.video').waitFor()
    assert.equal(await btn('Mark sent').count(), 0)
    assert.equal(await btn('Undo').count(), 0)
    await btn('Restore Dec 18 send').scrollIntoViewIfNeeded()
    await shoot('restore')
    await click('Restore Dec 18 send')
    assert.equal(await page.getByLabel('Sent on').inputValue(), '2026-12-18')
    await click('Close video')
    await page.locator('.session-list').getByText('0 sent').waitFor()
    await click('Sent again today')
    await page.locator('.session-list').getByText('1 sent').waitFor()
    await click('Undo send')
    await btn('Logged Dec 18 · Review').waitFor()
    await click('Sent again today')
    await click('End session')
    await summary.waitFor()
    assert.deepEqual(await summary.locator('dd').allInnerTexts(), ['00:00:00', '1', '1', '1', '1'])
    await page.context().setOffline(false)
    await page.goto(base + '?channel=betabyj&page=saved')
    if (phone) await click('Toggle climb list')
    await page
      .locator('.send-calendar')
      .getByText(/2 sends on 2 days/)
      .waitFor()
    await press(page.locator('.record button'))
    const story = page.locator('.send-story')
    await story.waitFor()
    assert.deepEqual(await story.locator('time').allTextContents(), ['Dec 18, 2026', 'Dec 19, 2026'])
    await shoot('story')
    await page.keyboard.press('Escape')
    await page.getByLabel('Pick a send day').selectOption('2026-12-18')
    await click('Sent Roof Romp')
    await page.goto(base + '?channel=betabyj&page=saved')
    await page
      .locator('.send-calendar')
      .getByText(/1 send on 1 day/)
      .waitFor()
    assert.match(await page.locator('.session-history button').textContent(), /1 send/)
    assert.deepEqual(errors, [])
    await page.close()
  }
}
