import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

/** Check both sides of the production worker. The page request alone doesn't show what the host sees. */
export async function savedSearch(browser, base) {
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 780,
      reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    await localOnly(context)
    await context.route(service, weather())
    const page = await context.newPage()
    const requests = []
    context.on('request', (request) => {
      requests.push({
        worker: !!request.serviceWorker(),
        url: request.url(),
        referrer: request.headers().referer,
      })
    })
    const search = page.locator('input[type=search]')
    const press = (key) => page.keyboard.press(key)
    const saved = page.locator('nav a', { hasText: 'Saved' })
    try {
      await page.goto(base + '?channel=adistefano91&area=Tramway&circuit=setup')
      await page.locator('.circuit h1:focus').waitFor()
      await page.keyboard.type('/jugs')
      assert.equal(await search.inputValue(), 'jugs')
      await page.locator('.row', { hasText: 'Roof Jugs Left' }).waitFor()
      assert.ok(await search.evaluate((el) => el === document.activeElement))
      assert.equal(await saved.innerText(), 'Saved')
      assert.equal(new URL(page.url()).searchParams.get('q'), 'jugs')
      if (width === 360) continue

      const jared = base + '?channel=jaredsartini'
      await page.goto(jared + '&q=Angel+Dyno')
      const row = page.locator('article .row', { hasText: 'Angel Dyno' })
      const note = page.getByLabel('Your note')
      await row.click()
      await note.fill('Project code marigold')
      await press('Escape')
      await page.waitForURL(jared + '&q=Angel+Dyno')
      await saved.click()
      await page.locator('nav a[aria-current]', { hasText: 'Saved' }).waitFor()
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      await search.fill('marigold')
      const matching = async () => {
        await page.locator('.summary h1', { hasText: '1 saved climb' }).waitFor()
        await row.waitFor()
        assert.equal(await search.inputValue(), 'marigold')
        assert.doesNotMatch(page.url(), /marigold/)
        assert.doesNotMatch(
          await page.locator('a').evaluateAll((links) => links.map((a) => a.href).join()),
          /marigold/,
        )
      }
      await matching()
      await page.reload()
      await matching()
      const navigations = requests.filter(({ url }) => url.startsWith(jared + '&page=saved'))
      assert.ok(navigations.some((r) => !r.worker))
      assert.ok(navigations.some((r) => r.worker))
      await page.getByRole('button', { name: 'Share', exact: true }).click()
      await page.getByRole('button', { name: /^Share 1 climb/ }).click()
      await page.locator('.toast', { hasText: 'copied' }).waitFor()
      const link = await page.evaluate(() => navigator.clipboard.readText())
      assert.match(link, /channel=jaredsartini.*list=/)
      assert.doesNotMatch(link, /marigold/)

      await row.click()
      await note.waitFor()
      await page.reload()
      await note.waitFor()
      assert.equal(await search.inputValue(), 'marigold')
      await page.goBack()
      await matching()
      await page.goForward()
      await note.waitFor()
      await press('Escape')
      await page.waitForURL(jared + '&page=saved')
      await matching()
      assert.doesNotMatch(JSON.stringify(requests), /marigold/)

      // The browser supplies an old link to the worker once. Only the clean URL may go upstream.
      requests.length = 0
      await page.goto(jared + '&page=saved&q=legacy')
      await search.waitFor()
      assert.equal(await search.inputValue(), 'legacy')
      assert.equal(page.url(), jared + '&page=saved')
      const upstream = requests.filter((r) => r.worker)
      assert.ok(upstream.some((r) => r.url === jared + '&page=saved'))
      assert.doesNotMatch(JSON.stringify(upstream), /legacy/)
      await search.fill('marigold')
      await matching()
      await press('Enter')
      await press('j')
      await page.locator('.row:focus').waitFor()
      await press('Enter')
      await note.fill('Right heel')
      await press('Escape')
      await page.locator('.summary h1:focus', { hasText: '0 saved climbs' }).waitFor()
      assert.equal(await row.count(), 0)
    } finally {
      await context.close()
    }
  }
}
