import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { localOnly } from './local.mjs'

export async function checkSavedLayout(browser, base) {
  const [project, sent] = climbs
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
      ({ project, sent }) => {
        const put = (suffix, data) =>
          localStorage.setItem('rockfolio:@BetaByJ' + suffix, JSON.stringify(data))
        put('', [project.id, sent.id])
        put(':sent', [sent.id])
        put(':dates', { [sent.id]: '2026-12-16' })
        put(':notes', { [sent.id]: 'Keep the heel high' })
        const started = new Date('2026-12-16T11:00').getTime()
        put(':sessions', {
          finished: [
            {
              started,
              ended: started + 3600000,
              ids: [sent.id],
              current: sent.id,
              area: sent.area,
              entries: { [sent.id]: { attempts: 1, sent: true } },
            },
          ],
        })
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (link) => {
              window.copied = link
            },
          },
        })
      },
      { project, sent },
    )
    await page.goto(base + '?page=saved')
    const book = button(/^My logbook/)
    await book.waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await book.getAttribute('aria-expanded'), 'false')
    assert.match(await book.innerText(), /1 send · 1 session/)
    const photo = page.locator('article .thumbnail img').first()
    await photo.evaluate((img) => img.decode())
    const inside = async (target) => {
      const box = await target.boundingBox()
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, JSON.stringify({ width, box }))
    }
    await inside(button('Start session'))
    await inside(button('Get ready offline'))
    await inside(photo)
    await press(book)
    await button(/^Season image/).waitFor()
    await page.locator('.send-calendar').waitFor()
    await page.locator('.session-history summary').waitFor()
    await press(book)
    const manage = button('Manage')
    await press(manage)
    await press(page.locator('.moves summary', { hasText: 'Export' }))
    await button('Spreadsheet').waitFor()
    await page.keyboard.press('Escape')
    assert.ok(await manage.evaluate((el) => el === document.activeElement))
    if (width === 360) {
      await press(page.locator('.row-story'))
      await page.getByText('1 attempt · same day').waitFor()
      await press(button('Close story'))
      await press(manage)
      await press(button(/^My other device.*Session history stays on this device/))
      await page.waitForFunction(() => window.copied)
      const other = await browser.newPage(options)
      await localOnly(other.context())
      await other.goto(await page.evaluate(() => window.copied))
      await press(other.getByRole('button', { name: /^Import all 2/ }))
      await press(other.getByRole('button', { name: 'My saved climbs' }))
      await press(other.locator('.row-story'))
      await other.locator('.story-summary', { hasText: 'No attempts on this device' }).waitFor()
      await other.locator('.send-story').getByText('Keep the heel high').waitFor()
      await other.close()
    }
    if (width === 390) {
      await press(button('Sent ' + sent.name))
      // Keep both projects, then add another area to the same list.
      const extra = climbs.find((c) => c.area === 'Joshua Tree')
      await page.evaluate((id) => {
        const key = 'rockfolio:@BetaByJ'
        localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key)), id]))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, extra.id)
      await page.getByLabel('Session area').selectOption(extra.area)
      await press(button('Get ready offline'))
      await page.locator('.trip-place', { hasText: 'Joshua Tree · 1 climb' }).waitFor()
      await press(page.getByRole('checkbox', { name: /Include all areas/ }))
      await page.locator('.trip-place', { hasText: '2 areas · 3 climbs' }).waitFor()
    }
    await page.close()
  }
}
