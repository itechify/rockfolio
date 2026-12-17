import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'

export async function checkWarmup(browser, base, capture = async () => {}) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 600
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const press = (element) => (phone ? element.tap() : element.click())
    const button = (name) => page.getByRole('button', { name, exact: true })
    const key = 'rockfolio:@BoulderingGems'
    const project = 'J-44OzmCRF0'
    const easier = '_NUPg31fl-E'
    const saved = base + '?channel=boulderinggems&page=saved'
    await page.addInitScript(
      ({ key, project, phone }) => {
        if (window !== top || localStorage.getItem(key)) return
        localStorage.setItem('rockfolio:units', phone ? 'metric' : 'miles')
        localStorage.setItem(key, JSON.stringify([project]))
        const started = Date.now() - 3600000
        const ids = [project]
        const day = {
          started,
          ended: started + 1000,
          area: 'Owens River Gorge',
          ids,
          current: project,
          entries: { [project]: { attempts: 2 } },
          pin: { name: 'Gorge projects', ids },
        }
        localStorage.setItem(key + ':sessions', JSON.stringify({ finished: [day] }))
      },
      { key, project, phone },
    )
    await page.goto(saved)
    const card = page.getByRole('region', { name: 'Warm up first' })
    await card.getByText('From Chocolate to Morphine').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.pin').first().waitFor()
    await capture(page, width, 'pinned')
    const row = page.locator('article[data-id="' + project + '"] .row')
    await page.context().setOffline(true)
    await press(row)
    const video = page.locator('dialog.video')
    const offer = video.locator('.warmup')
    await offer.getByText('Grade from OpenBeta', { exact: true }).last().waitFor()
    assert.match(await offer.innerText(), phone ? /150 m/ : /500 ft/)
    assert.match(await offer.innerText(), /5\.11d/)
    await offer.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, width, 'viewer')
    await press(button('Climb details for From Chocolate to Morphine'))
    await video.getByRole('heading', { name: 'From Chocolate to Morphine' }).waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await page.goBack()
    await button('Save warm-up').waitFor()
    const count = () => page.evaluate((key) => Number(localStorage.getItem(key + ':warmups')), key)
    await page.context().setOffline(false)
    await press(button('Play From Chocolate to Morphine'))
    await video.getByRole('heading', { name: 'From Chocolate to Morphine' }).waitFor()
    assert.equal(await count(), 0)
    await page.goBack()
    await press(button('Save warm-up'))
    await button('Warm-up saved').waitFor()
    assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key), [
      project,
      easier,
    ])
    assert.equal(await count(), 1)
    await press(button('Close video'))
    await page.waitForURL(saved)
    await page.reload()
    const pair = button('Start with warm-up')
    await pair.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await capture(page, width, 'pair')
    await press(pair)
    await page.locator('dialog.session h2', { hasText: 'From Chocolate to Morphine' }).waitFor()
    const ids = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key + ':sessions')).active.ids,
      key,
    )
    assert.deepEqual(ids, [easier, project])
    await press(button('End session'))
    await page.locator('dialog.session').waitFor({ state: 'detached' })
    await press(button('Add warm-up'))
    await press(button('Added first'))
    assert.equal(await count(), 1)
    await press(button('Add warm-up'))
    await press(button('Start list'))
    await page.locator('dialog.session h2', { hasText: 'From Chocolate to Morphine' }).waitFor()
    const shelf = await page.evaluate((key) => JSON.parse(localStorage.getItem(key + ':sessions')), key)
    assert.deepEqual(shelf.active.ids, [easier, project])
    assert.deepEqual(shelf.finished[0].pin.ids, [project])
    assert.equal(await count(), 2)
    assert.deepEqual(errors, [])
    await page.close()
  }
}
