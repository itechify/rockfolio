import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkQuickSession(browser, base) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 780,
      reducedMotion: 'reduce',
      timezoneId: 'Asia/Tokyo',
      locale: 'en-US',
    })
    await localOnly(page.context())
    const from = Date.parse('2026-06-18T21:00Z')
    await page.clock.setFixedTime(from)
    const press = (locator) => (width < 780 ? locator.tap() : locator.click())
    const dialog = page.getByRole('dialog', { name: 'Quick session' })
    const open = async () => {
      const guide = page.locator('.guide-toggle')
      if ((await guide.getAttribute('aria-expanded')) === 'false') await press(guide)
      await press(page.getByRole('button', { name: 'Quick session' }))
      await dialog.waitFor()
      assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    }
    const arrive = dialog.getByLabel('Arrive at parking')
    const back = dialog.getByLabel('Back at car')
    const plan = dialog.getByRole('button', { name: 'Plan these climbs' })
    if (width === 360) {
      await page.route('**/trails/*.json', (route) => route.abort())
      await page.goto(base + '?channel=boulderinggems&area=Joshua+Tree')
      await open()
      await dialog.getByText(/Daily forecast unavailable/).waitFor()
      await dialog.getByText(/straight line/).waitFor()
      await dialog.locator('.grade-credit').first().waitFor()
      assert.ok(await plan.isEnabled())
      await page.close()
      continue
    }
    await page.route(
      service,
      weather({
        from,
        day: (_, date) => ({
          precipitation_probability_max: 35,
          precipitation_sum: date === '2026-06-17' ? 0.1 : 0,
        }),
      }),
    )
    await page.goto(base + '?channel=betabyj&area=Red+Rock')
    await open()
    await dialog.getByText(/partly on trails/).waitFor()
    await dialog.getByText(/0.1 in of rain/).waitFor()
    assert.match(await dialog.innerText(), /Jun 18/)
    assert.match(await dialog.innerText(), /Daily forecast.*35%/)
    assert.match(await dialog.innerText(), /Wet sandstone breaks/)
    assert.match(await dialog.innerText(), /timed reservation/)
    assert.equal(await arrive.inputValue(), '17:30')
    assert.equal(await back.inputValue(), '19:30')
    await back.fill('17:55')
    await dialog.getByText('Closest to parking').waitFor()
    assert.ok(await plan.isHidden())
    await arrive.fill('21:00')
    await dialog.getByText(/No daylight/).waitFor()
    assert.ok(await plan.isHidden())
    await arrive.fill('17:00')
    await back.fill('19:00')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await page.reload()
    await open()
    await dialog.getByText(/partly on trails/).waitFor()
    assert.equal(await arrive.inputValue(), '17:00')
    assert.equal(await back.inputValue(), '19:00')
    assert.match(await dialog.innerText(), /~1 h \d+ min on rock/)
    const names = await dialog.locator('.quick-climb strong').allTextContents()
    assert.ok(names.length >= 2 && names.length <= 3)
    await press(plan)
    const session = page.getByRole('dialog', { name: 'Climbing session' })
    await session.locator('.session-list strong').first().waitFor()
    assert.deepEqual(await session.locator('.session-list strong').allTextContents(), names)
    await page.close()
  }
}
