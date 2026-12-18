// Checks that saves, notes and cues reach storage and other devices whole, or say that they didn't.
import assert from 'node:assert/strict'
import { climbs as catalog, portfolios } from '../src/catalog.ts'
import { sorts } from '../src/view.ts'
import { ownClipboard } from './local.mjs'

const climbs = catalog.toSorted(sorts.Featured)
const key = 'rockfolio:@BetaByJ'
const gemsKey = 'rockfolio:@BoulderingGems'
const write = (page, items) =>
  page.evaluate(
    (items) => items.forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value))),
    Object.entries(items),
  )
const read = (page, key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
const rows = (page) =>
  page.locator('article[data-id]').evaluateAll((all) => all.map((el) => el.dataset.id))

export function checkKeeping(check, base, standIn) {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

  check('each channel is reminded to back up its own saves', {}, async ({ page, btn }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' }),
    )
    await page.goto(base)
    await write(page, {
      [key]: [climbs[0].id],
      [gemsKey]: [portfolios.boulderinggems[0].id],
    })
    await page.goto(base + '?page=saved')
    await btn('Copy a backup link for Beta by J').waitFor()
    await btn('Dismiss').click()
    await page.reload()
    await page.locator('.row').first().waitFor()
    assert.equal(await page.locator('.reminder').count(), 0)
    await page.goto(base + '?channel=boulderinggems&page=saved')
    await btn('Copy a backup link for BoulderingGems').waitFor()
  })

  check('a note that can’t be stored says so beside it', phone, async ({ page, btn }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (window.full && /:notes$/.test(key)) throw new DOMException('Full', 'QuotaExceededError')
        return set.call(this, key, value)
      }
    })
    await page.goto(base + '#climb/' + climbs[0].id)
    const note = page.getByRole('textbox', { name: 'Your note' })
    const warning = page.locator('dialog.video').getByRole('alert').filter({ hasText: 'can’t store' })
    await note.fill('Dry')
    assert.equal(await warning.count(), 0)
    await page.evaluate(() => (window.full = true))
    await note.pressSequentially(' holds')
    await warning.waitFor()
    assert.equal(await note.inputValue(), 'Dry holds')
    // Another tab has room again and saves a climb, which this one must not undo.
    await page.evaluate(
      ([key, ids]) => {
        window.full = false
        localStorage.setItem(key, JSON.stringify(ids))
      },
      [key, [climbs[0].id, climbs[1].id]],
    )
    await note.pressSequentially('!')
    await warning.waitFor({ state: 'detached' })
    assert.deepEqual(await read(page, key), [climbs[0].id, climbs[1].id])
    assert.deepEqual(await read(page, key + ':notes'), { [climbs[0].id]: 'Dry holds!' })
  })

  check('a crux marked in the next climb of a video saves that climb', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const left = portfolios.boulderinggems.find((c) => c.name === 'Bachar Problem Left')
    const right = portfolios.boulderinggems.find((c) => c.name === 'Bachar Problem Right')
    await page.goto(base + '?channel=boulderinggems#climb/' + left.id)
    await btn('Half speed').click()
    await page.waitForFunction(() => window.fake)
    await page.evaluate((at) => window.fake.seekTo(at), right.start + 10)
    await btn('Mark crux').click()
    await btn('start earlier by 0.5 seconds').waitFor()
    assert.deepEqual(await read(page, gemsKey), [right.id])
    // Marked by accident, it takes that save along.
    await page.getByRole('button', { name: /^Delete/ }).click()
    await page.getByText('Crux deleted').waitFor()
    assert.deepEqual(await read(page, gemsKey), [])
  })

  check('a climb saved from a private link keeps the note shown there', phone, async ({ page, btn }) => {
    const [a, b] = climbs
    const note = encodeURIComponent('Good landing')
    await page.goto(base + '?page=saved&list=' + a.id + '.' + b.id + '&note.' + a.id + '=' + note)
    await page.locator('.noted', { hasText: 'Good landing' }).waitFor()
    await btn('Save ' + a.name).tap()
    assert.deepEqual(await read(page, key), [a.id])
    assert.deepEqual(await read(page, key + ':notes'), { [a.id]: 'Good landing' })
    await btn('Save ' + b.name).tap()
    // With both here, the link says that it has nothing more.
    await page.getByRole('status').filter({ hasText: 'All of these are already saved' }).waitFor()
    await btn('My saved climbs').tap()
    await page.locator('.sort .toggle', { hasText: 'Last saved' }).waitFor()
    await page.waitForFunction(
      (id) => document.querySelector('article[data-id]')?.dataset.id === id,
      b.id,
    )
    assert.deepEqual(await rows(page), [b.id, a.id])
  })

  check('a shared list is saved in the order it was shared', {}, async ({ page, btn }) => {
    await ownClipboard(page.context())
    const ids = [climbs[3], climbs[0], climbs[2], climbs[1]].map((c) => c.id)
    await page.goto(base)
    await write(page, { [key]: ids })
    await page.goto(base + '?page=saved')
    await page.locator('.row').nth(3).waitFor()
    const order = await rows(page)
    assert.deepEqual(order, ids.toReversed())
    await page.locator('.sort .toggle').click()
    await btn('Nearest').waitFor()
    assert.equal(await btn('Most cruxes').count(), 0, 'There are no cruxes to count')
    await page.keyboard.press('Escape')
    await btn('Share 4 climbs').click()
    await page.locator('.toast', { hasText: 'copied' }).waitFor()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    await page.evaluate((key) => localStorage.removeItem(key), key)
    await page.goto(link.replace('?', '?visit=1&'))
    await btn('Save all 4').click()
    await btn('My saved climbs').click()
    await page.waitForFunction(
      (id) => document.querySelector('article[data-id]')?.dataset.id === id,
      order[0],
    )
    assert.deepEqual(await rows(page), order)
  })
}
