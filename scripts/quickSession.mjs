import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkQuickSession(browser, base, shots) {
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
      await press(page.getByRole('button', { name: 'Plan', exact: true }))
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
    const begin = dialog.getByRole('button', { name: 'Start now' })
    await begin.waitFor()
    assert.equal(await session.count(), 0)
    await page.reload()
    await open()
    await begin.waitFor()
    if (shots) await page.screenshot({ path: shots + '/draft-' + width + '.png' })
    await press(dialog.locator('.departure-button'))
    const checklist = page.locator('dialog.departure')
    await checklist.getByText('Check access', { exact: true }).waitFor()
    assert.doesNotMatch(await checklist.innerText(), /Reservation not confirmed/)
    if (shots) await page.screenshot({ path: shots + '/advisory-' + width + '.png' })
    await press(checklist.getByRole('button', { name: 'Done' }))
    await page.clock.setFixedTime(Date.parse('2026-06-19T00:00Z'))
    await press(begin)
    await session.locator('.session-list strong').first().waitFor()
    assert.deepEqual(await session.locator('.session-list strong').allTextContents(), names)
    await session.getByText(/Head back by .*At car 7:00 PM/).waitFor()
    if (shots) await page.screenshot({ path: shots + '/live-' + width + '.png' })
    await press(session.getByRole('button', { name: 'Attempt', exact: true }))
    await page.clock.setFixedTime(Date.parse('2026-06-19T00:30Z'))
    await press(session.getByRole('button', { name: 'End session' }))
    await page.locator('.session-summary').waitFor()
    const finished = await page.evaluate(
      () => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:sessions')).finished[0],
    )
    assert.equal(finished.ended - finished.started, 1800000)
    await press(page.locator('.session-summary').getByRole('button', { name: 'Done' }))
    await page.locator('dialog.session').waitFor({ state: 'detached' })
    await page.clock.setFixedTime(Date.parse('2026-06-19T05:00Z'))
    await page.goto(base + '?channel=betabyj&area=Red+Rock')
    await open()
    await dialog.getByText(/window has passed/).waitFor()
    assert.ok(await plan.isHidden())
    if (shots) await page.screenshot({ path: shots + '/late-' + width + '.png' })
    await press(dialog.getByRole('button', { name: /Plan for Fri, Jun 19/ }))
    await plan.waitFor()
    await page.close()
  }
}
