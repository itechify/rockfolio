import assert from 'node:assert/strict'
import { localOnly, ownClipboard } from './local.mjs'
import { service, weather } from './weather.mjs'

/** Check both sides of the production worker. The page request alone doesn't show what the host sees. */
export async function savedSearch(browser, base, capture = async () => {}) {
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
    await ownClipboard(context)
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
      // Installing precaches the whole shell, which can take a while on a busy machine.
      // Let the worker take this page before leaving it: one that activates while the
      // next page is loading can miss that page, which then stays uncontrolled until a reload.
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, {
        timeout: 90000,
      })
      if (width === 360) {
        await privateMoves(page, base, capture)
        assert.doesNotMatch(JSON.stringify(requests), /Move(\+|%20)right|toe(\+|%20)in/i)
        continue
      }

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

async function privateMoves(page, base, capture) {
  const context = page.context()
  const key = 'rockfolio:@BoulderingGems'
  const video = '3mgid6CCQ4I'
  const left = video + '~2'
  const right = video + '~3'
  const saved = base + '?channel=boulderinggems&page=saved'
  const cue = 'Right only – toe in'
  const correction = 'Move right first'
  const button = (name) => page.getByRole('button', { name, exact: true })
  const row = (id) => page.locator('article[data-id="' + id + '"] .row')
  const search = page.getByRole('searchbox')
  await page.goto(saved)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  await page.evaluate(
    ({ key, left, right }) => {
      localStorage.setItem(key, JSON.stringify([left, right]))
    },
    { key, left, right },
  )
  await page.reload()
  await row(right).waitFor()
  await context.setOffline(true)
  await row(right).tap()
  await button('Study moves').tap()
  await button('Add timed cue').tap()
  await page.getByLabel('Crux cue').fill(cue)
  await page.getByLabel('Start', { exact: true }).fill('68')
  await page.getByLabel('End', { exact: true }).fill('72')
  await button('Save cue').tap()
  await button('Close video').tap()
  await page.waitForURL(saved)
  await row(left).tap()
  const owner = page.locator('.crux-chip button', { hasText: 'Bachar Problem Right' })
  await owner.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  assert.equal(await button('Star crux at 1:08 for next attempt').count(), 0)
  assert.equal(await page.locator('.crux-timeline span').count(), 1)
  await capture(page, page.viewportSize().width, 'chapter')
  await owner.tap()
  await page.getByRole('heading', { name: 'Bachar Problem Right', exact: true }).waitFor()
  await button('Star crux at 1:08 for next attempt').tap()
  await button('Next try').tap()
  await page.getByRole('textbox', { name: 'Next try' }).fill(correction)
  await button('Done with correction').tap()
  await button('Close video').tap()
  await page.waitForURL(saved)
  // Prior versions let Left star a move wholly in Right. Validate that stored star on read.
  await page.evaluate(
    ({ key, left, right }) => {
      const events = JSON.parse(localStorage.getItem(key + ':practice'))
      events[left] = events[right].filter((event) => event.kind === 'star')
      localStorage.setItem(key + ':practice', JSON.stringify(events))
    },
    { key, left, right },
  )
  await page.reload()
  await search.fill('Bachar Problem Left')
  await page.locator('.summary h1', { hasText: '1 saved climb' }).waitFor()
  await button('Start session').tap()
  const session = page.locator('dialog.session')
  await session.getByRole('heading', { name: 'Bachar Problem Left' }).waitFor()
  assert.equal(await session.locator('.next-move, .session-moves').count(), 0)
  await button('Sent').tap()
  await button('End session').tap()
  await button('Done').tap()
  await button('Send story for Bachar Problem Left').tap()
  const story = page.locator('dialog.send-story')
  await story.waitFor()
  assert.doesNotMatch(await story.innerText(), /Right only|1:08/)
  await page.keyboard.press('Escape')
  await story.waitFor({ state: 'detached' })
  await context.setOffline(false)
  await search.fill(correction)
  await row(right)
    .getByText('Correction · ' + correction)
    .waitFor()
  await row(right).scrollIntoViewIfNeeded()
  await capture(page, page.viewportSize().width, 'correction')
  await search.fill(cue)
  await row(right)
    .getByText('Cue · ' + cue)
    .waitFor()
  assert.equal(await row(left).count(), 0)
  assert.equal(page.url(), saved)
  await page.getByRole('button', { name: /^Share 1 climb/ }).tap()
  await page.locator('.toast', { hasText: 'copied' }).waitFor()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  assert.doesNotMatch(link, /toe|right|practice|crux|move/i)
  await page.goto(link)
  await row(right).waitFor()
  assert.equal(await row(right).locator('.crux-hint').count(), 0)
  await search.fill(correction)
  await page.locator('.summary h1', { hasText: '0 shared climbs' }).waitFor()
}
