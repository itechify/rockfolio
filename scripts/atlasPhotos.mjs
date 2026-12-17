import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

const tramway = '?channel=jaredsartini&area=Tramway'

export async function photoIndex(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 768 },
    serviceWorkers: 'block',
  })
  await localOnly(page.context())
  await page.route(service, weather())
  try {
    await page.goto(base + tramway)
    const late = page.locator('article', { hasText: /Tooth Fairy|Thin White Duke|Ephemerality/ })
    const check = async () => {
      await late.nth(1).evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const photos = late.locator('.thumbnail img[data-photo]')
      assert.equal(await photos.count(), 3)
      for (const photo of await photos.all()) {
        await photo.and(page.locator('[src]')).waitFor()
        await photo.evaluate((img) => img.decode())
        assert.ok(await photo.evaluate((img) => img.naturalWidth > 0))
      }
    }
    await check()
    await page.getByRole('button', { name: 'Plan', exact: true }).click()
    await page.getByRole('button', { name: 'Plan for a group' }).click()
    await page.getByRole('button', { name: 'Tramway', exact: true }).click()
    await check()
  } finally {
    await page.close()
  }
}

export async function offlinePhotos(browser, base) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  await localOnly(context)
  await context.route(service, weather())
  const page = await context.newPage()
  const hint = page.getByText('Photos unavailable offline', { exact: true })
  try {
    await page.goto(base)
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
    await page.locator('.thumbnail img.loaded').first().waitFor()
    await context.setOffline(true)
    await page.waitForFunction(() => !navigator.onLine)
    assert.equal(await hint.isVisible(), false)
    await page.getByRole('searchbox').tap()
    await page.getByRole('button', { name: 'All channels' }).tap()
    await page.getByRole('combobox').fill('Tramway')
    await page
      .getByRole('group', { name: 'Areas', exact: true })
      .getByRole('option', { name: /Tramway.*Jared Sartini/ })
      .tap()
    await page.waitForURL(base + tramway)
    await hint.waitFor()
    await page.locator('.pin .missing-photo').first().waitFor()
    await page.locator('.guide-photos .missing-photo:visible').waitFor()
    assert.ok(await page.locator('.pin-label').first().innerText())
    assert.match(await page.locator('.pin .count').first().innerText(), /\d/)
    await page.locator('.grip').tap()
    await page.locator('.thumbnail .missing-photo').first().waitFor()
    assert.equal(await hint.count(), 1)
    const deferred = page.locator('article').last()
    assert.equal(await deferred.locator('img[data-photo]:not([src])').count(), 1)
    assert.equal(await deferred.locator('.missing-photo').count(), 0)
    // Reordering can move a failed priority photo into a row that waits for scrolling.
    const first = page.locator('article', { hasText: 'Behind the Boil' })
    await first.locator('.missing-photo').waitFor()
    await page.locator('.sort .toggle').tap()
    await page.getByText('Newest', { exact: true }).tap()
    await first.locator('img[data-photo]:not([src])').waitFor({ state: 'attached' })
    assert.equal(await first.locator('.missing-photo').count(), 0)
    await page.locator('.grip').tap()
    await context.setOffline(false)
    // Playwright brings the page online before its service worker. In between, the page's own
    // retry and any photo drawn as the page reacts to the signal can meet an offline worker.
    // Once both are online and every such request has failed or loaded, announce the signal again.
    await page.waitForFunction(() =>
      [...document.querySelectorAll('img[src]')].every(
        (img) =>
          img.closest('.frames') ||
          (img.complete && (img.naturalWidth > 0 || img.hasAttribute('data-missing'))),
      ),
    )
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await hint.waitFor({ state: 'detached' })
    await page.locator('.missing-photo').first().waitFor({ state: 'detached' })
    for (const selector of ['.pin', '.guide-photos', '.thumbnail']) {
      await page.waitForFunction((s) => document.querySelector(s + ' img')?.naturalWidth > 0, selector)
    }
    await first.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await first.locator('.thumbnail img.loaded').waitFor()
  } finally {
    await context.close()
  }
}
