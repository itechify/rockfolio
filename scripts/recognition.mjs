import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function recognize(page, phone, shots) {
  const press = (target) => (phone ? target.tap() : target.click())
  const name = await page.locator('.session h2').innerText()
  const card = page.getByRole('dialog', { name: 'Find it · ' + name })
  await press(page.getByRole('button', { name: 'Find it', exact: true }))
  await card.waitFor()
  assert.equal(await page.locator('iframe').count(), 0)
  const frame = card.locator('.find-frame')
  await card.locator('.find-detail img').evaluate((img) => img.decode())
  assert.match(await frame.locator('img').getAttribute('src'), /thumbs\//)
  assert.match(await card.innerText(), /NW\s+Straight line from Chilao Day Use Parking Area/)
  assert.match(await card.innerText(), /Position from a guide/)
  assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth))
  if (shots) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: shots + '/' + name + '-' + page.viewportSize().width + '.png' })
  }
  const crop = () => card.locator('.find-detail img').getAttribute('style')
  const initial = await crop()
  if (phone) await frame.tap({ position: { x: 10, y: 10 } })
  else await frame.press('ArrowLeft')
  assert.notEqual(await crop(), initial)
  await press(card.getByRole('button', { name: 'Back to session' }))
  await card.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.session h2').innerText(), name)
}

export async function checkRecognition(browser, base, shots) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 500
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    const context = page.context()
    await localOnly(context)
    await context.route(service, weather())
    const missing = '**/c8v2NOBEDaI.webp'
    await context.route(missing, (route) => route.abort())
    const press = (target) => (phone ? target.tap() : target.click())
    const click = (name) => press(page.getByRole('button', { name, exact: true }))
    try {
      await page.goto(base + '?channel=jaredsartini&area=Horse+Flats')
      await click('Start session')
      for (const name of ['The Falcon', 'Pie Slice Traverse']) {
        await press(page.locator('.session-list button', { hasText: name }))
        await page.locator('.session h2', { hasText: name }).waitFor()
        await recognize(page, phone, shots)
      }
      await context.setOffline(true)
      await page.waitForFunction(() => !navigator.onLine)
      await press(page.locator('.session-list button', { hasText: 'Missing Link Dyno' }))
      await click('View climb details')
      await press(page.locator('.video .find-button'))
      const card = page.locator('.find-it')
      await card.locator('.missing-photo').waitFor()
      assert.match(await card.innerText(), /Photo unavailable/)
      assert.match(await card.innerText(), /Approximate area/)
      assert.doesNotMatch(await card.innerText(), /straight line/i)
      if (shots) await page.screenshot({ path: shots + '/missing-' + width + '.png' })
      await context.unroute(missing)
      await context.setOffline(false)
      await card.locator('.find-detail img').evaluate((img) => img.decode())
      await page.keyboard.press('Escape')
      await card.waitFor({ state: 'detached' })
      await click('Close video')
      assert.equal(await page.locator('.session h2').innerText(), 'Missing Link Dyno')
    } finally {
      await context.close()
    }
  }
}
