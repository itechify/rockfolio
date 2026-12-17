import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkPlanning(browser, base) {
  const plan = base + '?channel=betabyj&page=areas&shortlist=red-rock.joshua-tree&grade=V3-V6'
  const btn = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (page, name) => btn(page, name).click()
  const week = async (page, day) => {
    const from = Date.parse('2026-12-' + day + 'T12:00Z')
    await page.clock.setFixedTime(new Date(from))
    await page.route(service, weather({ from }))
  }
  const setup = async (width) => {
    const context = await browser.newContext({
      viewport: {
        width,
        height: width === 360 ? 740 : width === 390 ? 844 : width === 1024 ? 768 : 900,
      },
      hasTouch: width < 400,
      reducedMotion: 'reduce',
    })
    await localOnly(context)
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url) => {
            window.copied = url
          },
        },
      }),
    )
    const page = await context.newPage()
    await week(page, 16)
    return page
  }
  const mine = (page) =>
    page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:shortlist')))
  for (const width of [360, 1366]) {
    const page = await setup(width)
    const ids = 'ArnCfXQyM5M.0IwrfPiQm1Y'
    await page.goto(
      base +
        '?channel=adistefano91&page=saved&list=' +
        ids +
        '&done=' +
        ids +
        '#dates=20250310.20260310',
    )
    await click(page, 'Import all 2 · 2 sends')
    await click(page, 'My saved climbs')
    await page.locator('.logbook').waitFor()
    await page.reload()
    await page.locator('article[data-id="0IwrfPiQm1Y"] .row').click()
    const date = page.getByLabel('Sent on')
    const persisted = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@Adistefano91:dates')))
    const both = await persisted()
    await date.focus()
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(key)
    assert.equal(await date.inputValue(), '2025-03-10')
    assert.ok(await date.evaluate((el) => el === document.activeElement))
    assert.deepEqual(await persisted(), both)
    assert.equal(await btn(page, 'Merge').count(), 0)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal((await persisted())['0IwrfPiQm1Y'], '2024-03-10')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await click(page, 'Cancel')
    assert.equal(await date.inputValue(), '2024-03-10')
    await date.fill('2026-03-10')
    await date.blur()
    await date.fill('2025-03-10')
    await date.blur()
    await btn(page, 'Merge').waitFor()
    assert.deepEqual(await persisted(), both)
    await click(page, 'Merge')
    assert.deepEqual(await persisted(), { ArnCfXQyM5M: '2025-03-10' })
    assert.ok(await date.evaluate((el) => el === document.activeElement))
    await click(page, 'Undo')
    assert.ok(await date.evaluate((el) => el === document.activeElement))
    assert.deepEqual(await persisted(), both)
    assert.equal(await date.inputValue(), '2026-03-10')

    await page.evaluate(() =>
      localStorage.setItem(
        'rockfolio:@BetaByJ:shortlist',
        JSON.stringify(['Tramway', 'Joshua Tree', 'Bishop']),
      ),
    )
    await page.goto(base + '?page=areas&shortlist=red-rock.squamish')
    await click(page, 'Save to my shortlist')
    assert.ok(await btn(page, /^Merge/).isDisabled())
    await page.getByRole('checkbox', { name: 'Red Rock' }).uncheck()
    await page.getByText('4 of 4 areas').waitFor()
    assert.ok(await page.locator('.short-save').evaluate((el) => el.scrollHeight <= el.clientHeight))
    assert.equal(await page.locator('.short-column').count(), 2)
    assert.equal((await mine(page)).length, 3)
    await click(page, /^Merge/)
    assert.deepEqual(await mine(page), ['Tramway', 'Joshua Tree', 'Bishop', 'Squamish'])
    await page.context().close()
  }
  for (const width of [360, 390, 1366]) {
    const page = await setup(width)
    const press = (target) => (width < 400 ? target.tap() : target.click())
    await page.goto(
      base +
        '?channel=boulderinggems&page=areas&shortlist=joshua-tree.mt-woodson.idyllwild.smith-rock&type=Route',
    )
    await press(btn(page, 'Reply with my pick'))
    const form = page.locator('.reply-form')
    await form.getByLabel(/Name/).fill('Sam')
    await page.getByLabel('Lowest grade').selectOption('5.11a/b')
    await page.getByLabel('Highest grade').selectOption('5.12a/b')
    await page.evaluate(() => document.fonts.ready)
    for (const select of await page.locator('.reply-fields select').all()) {
      assert.ok(
        await select.evaluate((el) => {
          const ctx = document.createElement('canvas').getContext('2d')
          const style = getComputedStyle(el)
          ctx.font = style.fontSize + ' ' + style.fontFamily
          return style.fontSize === '16px' && el.clientWidth >= ctx.measureText(el.value).width + 32
        }),
      )
    }
    const low = form.getByLabel('Lowest grade')
    const high = form.getByLabel('Highest grade')
    await low.selectOption('5.11a')
    assert.equal(await high.inputValue(), '5.12a/b')
    const hercules = form.getByLabel(/Hercules/)
    await press(hercules)
    await press(btn(form, 'Idyllwild'))
    assert.equal(await form.getByRole('checkbox', { checked: true }).count(), 0)
    await press(form.getByRole('checkbox').first())
    await press(btn(form, 'Joshua Tree'))
    assert.ok(await hercules.isChecked())
    assert.equal(
      await form.locator('section p').innerText(),
      'Sam · Joshua Tree · 5.11a–5.12a/b · Hercules',
    )
    await press(btn(form, 'Copy reply link'))
    await btn(form, 'Reply link copied').waitFor()
    const link = new URL(await page.evaluate(() => window.copied))
    const reply = JSON.parse(new URLSearchParams(link.hash.slice(1)).get('reply'))
    assert.deepEqual(reply.slice(0, 5), [
      'boulderinggems',
      'joshua-tree',
      ['yOiyt218okc'],
      'Sam',
      ['5.11a', '5.12a/b'],
    ])
    await low.selectOption('5.11a/b')
    await high.selectOption('5.11a')
    assert.equal(await low.inputValue(), '5.11a')
    await page.context().close()
  }
  const a = await setup(1024)
  const b = await a.context().newPage()
  await week(b, 16)
  await a.goto(base + '?page=areas')
  await click(a, 'Shortlist Bishop')
  await b.goto(plan)
  for (const action of ['Escape', 'Close reply']) {
    await click(b, 'Reply with my pick')
    await b.locator('.reply-fields input').fill('Sam')
    if (action === 'Escape') await b.keyboard.press('Escape')
    else await click(b, action)
    await b.locator('.reply-open:focus').waitFor()
    assert.equal(b.url(), plan)
  }
  await click(b, 'Save to my shortlist')
  await b.getByText('3 of 4 areas').waitFor()
  await click(a, 'Shortlist Tramway')
  await b.getByText('4 of 4 areas').waitFor()
  await click(a, 'Shortlist Tramway')
  await b.getByText('3 of 4 areas').waitFor()
  await click(b, /^Merge/)
  await btn(b, 'Undo').waitFor()
  await a.locator('.shortlist-remove').nth(2).waitFor()
  await click(a, 'Shortlist Tramway')
  await btn(b, 'Undo').waitFor({ state: 'detached' })
  await a.reload()
  assert.deepEqual(await mine(a), ['Bishop', 'Red Rock', 'Joshua Tree', 'Tramway'])
  await a.context().close()

  for (const width of [390, 1366]) {
    const friend = await setup(width)
    const page = await setup(width)
    const form = friend.locator('.reply-form')
    async function pick(area, climb) {
      await friend.goto(plan)
      await click(friend, 'Reply with my pick')
      await click(form, area)
      await form.getByLabel(climb).first().check()
      await form.getByLabel(/Name/).fill('Sam')
      await form.getByLabel('Lowest grade').selectOption('V3')
      await form.getByLabel('Highest grade').selectOption('V5')
      await click(form, 'Copy reply link')
      return friend.evaluate(() => window.copied)
    }
    await friend.goto(plan)
    await click(friend, 'Reply with my pick')
    await form.getByLabel(/Name/).fill('Sam')
    await friend.keyboard.press('Escape')
    await friend.locator('.reply-open:focus').waitFor()
    assert.equal(friend.url(), plan)
    const first = await pick('Joshua Tree', /Roof Romp/)
    await page.goto(first)
    await page.getByText(/Sam picked Joshua Tree/).waitFor()
    await click(page, 'Include this climb')
    await btn(page, 'Included · Undo').waitFor()
    const revised = await pick('Red Rock', /The Pearl/)
    await page.goto(revised)
    await page.getByText(/Sam picked Red Rock/).waitFor()
    await btn(page, 'Include this climb').waitFor()
    const picks = page.locator('.partner-picks strong')
    assert.equal(await picks.count(), 1)
    await page.goto(first)
    await page.getByText(/Sam picked Red Rock/).waitFor()
    await btn(page, 'Include this climb').waitFor()
    await week(page, 23)
    await week(friend, 23)
    await page.goto(base + '?page=areas')
    await page.goto(plan)
    await page.locator('.short-date', { hasText: 'Dec 26' }).first().waitFor({ state: 'attached' })
    assert.equal(await picks.count(), 0)
    await page.goto(first)
    await page
      .locator('.archived')
      .getByText(/Past .*Dec 19/)
      .waitFor()
    await page.goto(await pick('Joshua Tree', /Roof Romp/))
    await page.locator('.pick-date', { hasText: /Dec 26/ }).waitFor()
    assert.equal(await picks.count(), 1)
    await click(page, 'Dismiss pick from Sam')
    await picks.waitFor({ state: 'detached' })
    await page.reload()
    await page.locator('.short-compare').waitFor()
    assert.equal(await picks.count(), 0)
    await friend.context().close()
    await page.context().close()
  }
}
