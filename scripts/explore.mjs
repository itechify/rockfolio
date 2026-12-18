import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkExplore(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  await localOnly(page.context(), { firstVisit: true })
  await page.route(service, weather())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const search = page.getByRole('searchbox')
  const jump = page.getByRole('combobox', { name: 'Search all channels' })
  try {
    await page.goto(base)
    await button('Just explore Start with Beta by J · ' + climbs.length + ' climbs').tap()
    await page.locator('.pin').first().waitFor()
    assert.equal(await page.locator('.quick-jump').isVisible(), false)
    await button('Map options').tap()
    for (const name of ['Satellite', '3D terrain', 'Tour']) await button(name).tap({ trial: true })
    await page.keyboard.press('Escape')
    await page.locator('.map-menu .toggle:focus').waitFor()
    await button('More filters').tap()
    for (const name of ['Boulder', 'Classic', 'Route']) await button(name).tap({ trial: true })
    await page.keyboard.press('Escape')
    await search.tap()
    await search.fill('Midnight Lightning')
    await page.getByRole('link', { name: '2 climbs on Alex Di Stefano' }).waitFor()
    assert.equal(await button('Clear filters').count(), 0)
    assert.equal(await button('Clear search').count(), 1)
    await button('All channels').tap()
    assert.equal(await jump.inputValue(), 'Midnight Lightning')
    await page
      .getByRole('option', { name: /Midnight Lightning/ })
      .nth(1)
      .waitFor()
    await jump.fill('Joystick')
    await page.getByRole('dialog').getByRole('button', { name: 'This channel' }).tap()
    await page.locator('.search input:focus').waitFor()
    assert.equal(await search.inputValue(), 'Joystick')
    await button('More filters').tap()
    await button('Route').tap()
    await page.locator('.empty').waitFor()
    assert.equal(await button('Clear filters').count(), 1)
    await button('Clear filters').tap()
    assert.equal(await search.inputValue(), '')
    // The list is back in its own order once it is whole.
    await page.locator('.summary h1', { hasText: climbs.length + ' climbs' }).waitFor()
    // Saved has a search only once there are climbs to choose from.
    for (const i of [0, 1]) await page.locator('article .save').nth(i).tap()
    await page.getByRole('link', { name: 'Saved', exact: true }).tap()
    await search.fill('private heel correction')
    assert.equal(await page.locator('.search-scope').count(), 0)
    await page.locator('.quick-jump').tap()
    assert.equal(await jump.inputValue(), '')
    assert.doesNotMatch(page.url(), /private/)
  } finally {
    await page.close()
  }
}
