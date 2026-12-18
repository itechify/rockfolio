// Checks that the parts that help to plan a weekend agree on which days they are about.
import assert from 'node:assert/strict'
import { openGuide } from './local.mjs'
import { service, weather } from './weather.mjs'

export function checkWeekend(check, base) {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
  const still = { ...phone, reducedMotion: 'reduce' }
  /** A Thursday, unless it says otherwise, with this weather for every place. */
  async function on(page, day, date = '2026-12-17') {
    const from = Date.parse(date + 'T20:00Z')
    await page.clock.setFixedTime(new Date(from))
    await page.unroute(service)
    await page.route(service, weather({ from, day: (_, at) => day(at) }))
  }
  const wet = { weather_code: 61, precipitation_probability_max: 90, precipitation_sum: 0.5 }

  check('a plan is for the weekend its advice was about', still, async ({ page, btn }) => {
    await page.addInitScript(() =>
      Object.assign(navigator.clipboard, { writeText: async (text) => void (window.copied = text) }),
    )
    await on(page, (at) => (at === '2026-12-19' || at === '2026-12-20' ? wet : {}))
    const leave = page.getByRole('button', { name: /^Before you leave/ })
    const date = page.getByLabel('Plan date')
    const toggle = page.locator('.guide-toggle')
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await openGuide(page)
    await leave.tap()
    assert.equal(await date.inputValue(), '2026-12-19')
    await page.locator('.departure li', { hasText: 'Weather' }).getByText(/90%/).waitFor()
    // Another day goes along to the group, to what it shares, and to the next area.
    await date.selectOption('2026-12-21')
    await btn('Close checklist').tap()
    await btn('Plan for a group').tap()
    await page.getByLabel('Climber 1 minimum').selectOption('V0')
    await page.getByLabel('Climber 1 maximum').selectOption('V1')
    await btn('Build circuit').tap()
    await btn('Share plan').tap()
    await page.waitForFunction(() => window.copied)
    assert.match(
      await page.evaluate(() => window.copied),
      /^Mon, Dec 21 · Joshua Tree group circuit\nhttp/,
    )
    // The guide is still open behind the circuit.
    await page.locator('.circuit-nav button').first().tap()
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    await page.goto(base + '?channel=jaredsartini&area=Bishop')
    await openGuide(page)
    await leave.tap()
    assert.equal(await date.inputValue(), '2026-12-21')
    // A new visit has the group that a downloaded circuit was built for.
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await openGuide(page)
    await btn('Plan for a group').tap()
    assert.equal(await page.getByLabel('Climber 1 minimum').inputValue(), 'V0')
    assert.equal(await page.getByLabel('Climber 1 maximum').inputValue(), 'V1')
  })

  check('advice on Areas fits the days it names', still, async ({ page }) => {
    const bets = page.locator('.best-bets')
    const ready = bets.getByText('Weekend forecasts available')
    // A low chance of rain with a little of it anyway.
    const light = { weather_code: 61, precipitation_probability_max: 15, precipitation_sum: 0.08 }
    await on(page, (at) => (at === '2026-12-19' ? light : {}))
    await page.goto(base + '?channel=jaredsartini&page=areas')
    await ready.waitFor({ state: 'attached' })
    assert.ok((await bets.getByText('15% rain or snow').count()) > 0)
    assert.equal(await bets.getByText('Dry forecast').count(), 0)
    // Places that ask for permission first are never the pick.
    await page.goto(base + '?channel=jaredsartini&page=areas&shortlist=cedar-creek-falls.tramway')
    await page.getByText(/Tramway is the best bet/).waitFor()
    // Rain on Monday leaves sandstone wet today, and dry by Saturday.
    await on(page, (at) => (at === '2026-12-21' ? wet : {}), '2026-12-24')
    await page.goto(base + '?channel=jaredsartini&area=Red+Rock')
    await page.getByText('Rain on sandstone Monday. Wait at least 72 hours.').waitFor()
    // On the last day of September, the weekend is in October.
    await on(page, () => ({}), '2027-09-30')
    await page.goto(base + '?channel=jaredsartini&page=areas')
    await ready.waitFor({ state: 'attached' })
    await bets.getByText('Oct 2–3').waitFor()
    const tree = page.locator('.area', { hasText: 'Joshua Tree' }).first()
    assert.match(await tree.innerText(), /In season/)
  })
}
