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
    if (shots && phone)
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.webkitTapHighlightColor = 'transparent'
        })
      })
    const press = (target) => (phone ? target.tap() : target.click())
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const click = (name) => press(btn(name))
    const choose = (name) => press(page.locator('.session-list button', { hasText: name }))
    const date = (day) => page.clock.setFixedTime(new Date('2026-12-' + day + 'T12:00:00'))
    const shoot = async (name) => {
      if (shots) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: shots + '/' + name + '-' + page.viewportSize().width + '.png',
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
    await click('Edit results')
    await click("Mark sent for Ryan's Roof")
    await summary.locator('.session-best strong', { hasText: "Ryan's Roof" }).waitFor()
    await click("Remove send for Ryan's Roof")
    await summary.locator('.session-best').waitFor({ state: 'detached' })
    await shoot('editing')
    await click('Undo send change')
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
    if (width === 390) {
      await page.clock.setFixedTime(new Date('2026-12-19T15:00:00'))
      await page.goto(base + '?channel=betabyj&area=Joshua+Tree')
      await click('Start session')
      await choose('Roof Romp')
      assert.ok(await btn('Logged today').isDisabled())
      await click('Attempt')
      await click('Not now, skip correction')
      await click('End session')
      await click('Edit results')
      assert.equal(await btn('Mark sent for Roof Romp').count(), 0)
      await shoot('transfer')
      await click('Move send here for Roof Romp')
      await click('Done')
      await date(20)
      await page.goto(base + '?channel=betabyj&page=saved')
      if (phone) await click('Toggle climb list')
      await press(page.locator('.session-history summary'))
      const history = page.locator('.session-history button')
      assert.match(await history.first().innerText(), /1 send/)
      assert.match(await history.last().innerText(), /0 sends/)
      await press(history.last())
      await click('Edit results')
      await click('Move send here for Roof Romp')
      await click('Undo send change')
      await click('Done')
      await page.locator('dialog.session').waitFor({ state: 'detached' })
      assert.match(await history.first().innerText(), /1 send/)
      assert.match(await history.last().innerText(), /0 sends/)

      // Existing shelves could credit both outings for the same calendar send.
      await page.evaluate(() => {
        const key = 'rockfolio:@BetaByJ:sessions'
        const shelf = JSON.parse(localStorage.getItem(key))
        const [later, earlier] = shelf.finished
        earlier.entries = later.entries
        localStorage.setItem(key, JSON.stringify(shelf))
      })
      await page.reload()
      await press(page.locator('.session-history summary'))
      await press(history.first())
      await click('Edit results')
      await click('Remove send for Roof Romp')
      await click('Done')
      await page.locator('dialog.session').waitFor({ state: 'detached' })
      await page.reload()
      await press(page.locator('.session-history summary'))
      assert.match(await history.first().innerText(), /0 sends/)
      assert.match(await history.last().innerText(), /1 send/)
      await page
        .locator('.send-calendar')
        .getByText(/1 send on 1 day/)
        .waitFor()
      await click('Toggle climb list')
      await shoot('preserved')
    }
    if (width === 360) {
      await page.goto(base + '?channel=adistefano91&q=Bush+Pilot')
      await click('Save Bush Pilot')
      await press(page.getByRole('link', { name: /^Saved/ }))
      await click('Toggle climb list')
      await click('Start session')
      await click('Attempt')
      await click('Attempt')
      await shoot('live')
      await click('Undo attempt')
      await page.locator('.session .meta').getByText('1 attempt').waitFor()
      await click('Attempt')
      await click('Sent')
      await click('End session')
      await click('Edit results')
      await click('Remove send for Bush Pilot')
      await click('Mark sent for Bush Pilot')
      await click('Subtract attempt for Bush Pilot')
      assert.ok(await btn('Subtract attempt for Bush Pilot').isDisabled())
      assert.deepEqual(await summary.locator('dd').allInnerTexts(), ['00:00:00', '1', '1', '1', '1'])
      await shoot('attempts')
      const share = page.waitForEvent('download')
      await page.evaluate(() => (window.printed = []))
      await click('Share image')
      await share
      const image = await page.evaluate(() => window.printed)
      assert.equal(image[image.indexOf('Attempts') - 1], '1')
      await click('Done')
      await page.locator('dialog.session').waitFor({ state: 'detached' })
      await page.reload()
      await press(page.locator('.record button'))
      await page.locator('.story-summary', { hasText: '1 attempt · same day' }).waitFor()
      await shoot('corrected-story')
    }
    if (!phone) {
      await page.setViewportSize({ width: 1024, height: 768 })
      const horse = base + '?channel=jaredsartini&area=Horse+Flats'
      await date(21)
      await page.goto(horse)
      await click('Start session')
      await choose('Bow Sprits')
      await click('Sent')
      await choose('Daddy Long Legs')
      await click('Attempt')
      await click('Not now, skip correction')
      await click('End session')
      await click('Edit results')
      await click('Remove send for Bow Sprits')
      await click('Finish correcting')
      await click('Pin as list')
      await page.getByLabel('Project list name').fill('Return in spring')
      await click('Pin in Saved')
      await click('Undo send change')
      await page.reload()
      await summary.getByText('Return in spring', { exact: false }).waitFor()
      await summary.locator('.session-best strong', { hasText: 'Bow Sprits' }).waitFor()
      await summary.locator('.session-pin').scrollIntoViewIfNeeded()
      await shoot('pin')
      await page.evaluate(() => localStorage.clear())
      await date(22)
      await page.goto(horse + '&grade=V1-V3')
      await click('Start session')
      for (const [climb, text] of [
        ['Bow Sprits', 'Soft foot'],
        ['Swiss Cheese', 'Reach high'],
      ]) {
        await choose(climb)
        await click('Attempt')
        await page.getByRole('textbox', { name: 'Next try' }).fill(text)
        await click('Done with correction')
      }
      await click('Play beta')
      await page.getByLabel('Your note').fill('Use the outside edge of the right foot. '.repeat(10))
      await click('Close video')
      await choose('Bow Sprits')
      await btn('Attempt').focus()
      for (const name of ['Sent', 'Skip', 'Next']) {
        await page.keyboard.press('Tab')
        assert.ok(await btn(name).evaluate((el) => el === document.activeElement))
      }
      await page.keyboard.press('Enter')
      const heading = page.locator('.session h2', { hasText: 'Swiss Cheese' })
      await heading.waitFor()
      assert.ok(await heading.evaluate((el) => el === document.activeElement))
      const box = await page.locator('dialog.session').boundingBox()
      const next = await btn('Next').boundingBox()
      assert.ok(next.y + next.height <= box.y + box.height)
      await shoot('keyboard')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
}
