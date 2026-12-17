import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { localOnly } from './local.mjs'

export async function checkSavedLayout(browser, base) {
  const [project, noted] = climbs
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [1366, 900],
  ]) {
    const phone = width < 500
    const options = {
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce',
    }
    const page = await browser.newPage(options)
    await localOnly(page.context())
    const press = (target) => (phone ? target.tap() : target.click())
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.addInitScript(
      ({ project, noted }) => {
        const put = (suffix, data) =>
          localStorage.setItem('rockfolio:@BetaByJ' + suffix, JSON.stringify(data))
        put('', [project.id, noted.id])
        put(':notes', { [noted.id]: 'Keep the heel high' })
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (link) => {
              window.copied = link
            },
          },
        })
      },
      { project, noted },
    )
    await page.goto(base + '?page=saved')
    const offline = button('Get ready offline')
    await offline.waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('.summary h1').innerText(), '2 saved climbs')
    const photo = page.locator('article .thumbnail img').first()
    await photo.evaluate((img) => img.decode())
    const inside = async (target) => {
      const box = await target.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, JSON.stringify({ width, box }))
    }
    await inside(offline)
    await inside(photo)
    const manage = button('Manage')
    await press(manage)
    await press(page.locator('.moves summary', { hasText: 'Export' }))
    await button('Spreadsheet').waitFor()
    await page.keyboard.press('Escape')
    assert.ok(await manage.evaluate((el) => el === document.activeElement))
    if (width === 360) {
      await press(manage)
      await press(button(/^My other device.*saves, notes and cruxes/))
      await page.waitForFunction(() => window.copied)
      const other = await browser.newPage(options)
      await localOnly(other.context())
      await other.goto(await page.evaluate(() => window.copied))
      await press(other.getByRole('button', { name: 'Import all 2 · 1 note' }))
      await press(other.getByRole('button', { name: 'My saved climbs' }))
      await other.locator('.noted', { hasText: 'Keep the heel high' }).waitFor()
      await other.close()
    }
    if (width === 390) {
      // Saving in another area widens the same download.
      const extra = climbs.find((c) => c.area === 'Joshua Tree')
      await page.evaluate((id) => {
        const key = 'rockfolio:@BetaByJ'
        localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key)), id]))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, extra.id)
      await press(offline)
      await page.locator('.trip-place', { hasText: '2 areas · 3 climbs' }).waitFor()
    }
    await page.close()
  }
}
