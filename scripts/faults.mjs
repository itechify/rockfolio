// Checks for what goes wrong in use: lost downloads, slow positions, old tabs and lost focus.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'
import { climbs as catalog, otherBeta, portfolios } from '../src/catalog.ts'
import { parkingNear } from '../src/geo.ts'
import { sorts } from '../src/view.ts'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

// In the order shown, since only the first rows are drawn at once.
const climbs = catalog.toSorted(sorts.Featured)

const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const base = app.resolvedUrls.local[0]
const jared = portfolios.jaredsartini
let browser
/** Each check gets a browser profile of its own. */
async function check(name, options, run) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...options })
  await localOnly(context)
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/youtube/, (route) => route.abort())
  await page.route(service, weather())
  const btn = (label) => page.getByRole('button', { name: label, exact: true })
  const focused = () => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 300) ?? '')
  try {
    await run({ page, btn, focused })
    assert.deepEqual(errors, [])
  } catch (e) {
    e.message = name + ': ' + e.message
    throw e
  }
  await context.close()
}
const rowOf = (page, c) => page.locator('article[data-id="' + c.id + '"]')
const stored = (page, sent = '') =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), 'rockfolio:@BetaByJ' + sent)
const store = (page, ids) =>
  page.evaluate((ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)), ids)
/** A player that answers as YouTube's would, after a while. */
const standIn =
  (delay = 0) =>
  async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delay))
    return route.fulfill({
      contentType: 'text/javascript',
      body: `window.YT = { PlayerState: { ENDED: 0, PLAYING: 1 }, Player: class {
    at = 20; rate = 1; seeks = []; since = performance.now(); state = 1
    constructor(frame, { events }) {
      window.fake = this
      this.video = frame.src.split(/[/?]/)[4]
      setTimeout(() => events.onReady({ target: this }), 50)
    }
    getVideoUrl() { return 'https://www.youtube.com/watch?v=' + this.video }
    getDuration() { return 60 }
    loadVideoById({ videoId }) { this.video = videoId; this.state = 1; this.seekTo(0) }
    getCurrentTime() { return this.at + ((performance.now() - this.since) / 1000) * this.rate }
    seekTo(to) { this.seeks.push(to); this.at = to; this.since = performance.now() }
    setPlaybackRate(rate) { this.at = this.getCurrentTime(); this.since = performance.now(); this.rate = rate }
    getPlayerState() { return this.state }
    playVideo() {}
  } }; window.onYouTubeIframeAPIReady()`,
    })
  }
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const desktop = { viewport: { width: 1366, height: 900 } }
  const touchPhone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
  const transfer =
    base +
    '?channel=boulderinggems&list=TI3Gf7pYLGk.EnpkEvl53Qo&done=TI3Gf7pYLGk.EnpkEvl53Qo#note.EnpkEvl53Qo=Good+landing&dates=20260704.20260705'
  for (const size of [desktop, touchPhone]) {
    await check(
      'preview the whole link, save a match and undo either import',
      size,
      async ({ page, btn }) => {
        await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
        await page.goto(transfer)
        const all = btn('Import all 2 · 2 sends · 1 note')
        await all.waitFor()
        const tags = page.locator('article .sent-tag')
        assert.deepEqual((await tags.allInnerTexts()).sort(), ['Sent Jul 4', 'Sent Jul 5'])
        await page.getByRole('searchbox').fill('Peanut')
        const match = btn('Save 1 match')
        await match.waitFor()
        assert.equal(await tags.innerText(), 'Sent Jul 5')
        assert.equal(await page.locator('.noted').innerText(), 'Good landing')
        await all.waitFor()
        await match.click()
        await page.locator('.toast').filter({ hasText: '1 saved, 1 marked sent, 1 note' }).waitFor()
        await btn('My saved climbs').click()
        await page.locator('.logbook').waitFor()
        assert.equal(await page.locator('article strong').innerText(), 'The Peanut')
        assert.equal(await tags.innerText(), 'Sent Jul 5')
        await btn('Undo').click()
        await page.getByText('Save your next climb').waitFor()
        await page.goBack()
        await all.focus()
        await page.keyboard.press('Enter')
        await page.locator('.toast').filter({ hasText: '2 saved, 2 marked sent, 1 note' }).waitFor()
        await page.locator('.toast button:focus').waitFor()
        await btn('Undo').click()
        await all.waitFor()
        await btn('My saved climbs').click()
        await page.getByText('Save your next climb').waitFor()
      },
    )
  }
  await check(
    'a shared problem carries its date to the other video without bookmarking it',
    desktop,
    async ({ page, btn }) => {
      await page.goto(base + '?channel=adistefano91&q=La+Marie+Rose')
      const [short, chapter] = portfolios.adistefano91
        .filter((c) => c.name === 'La Marie Rose')
        .sort((a, b) => a.length - b.length)
      const other = rowOf(page, chapter)
      await rowOf(page, short).locator('.row').click()
      await btn('Mark sent').click()
      await page.getByLabel('Sent on').fill('2026-07-05')
      await page.keyboard.press('Escape')
      await other.locator('.sent-tag').waitFor()
      assert.equal(await other.locator('.save').getAttribute('aria-pressed'), 'false')
      await other.locator('.row').click()
      assert.equal(await page.getByLabel('Sent on').inputValue(), '2026-07-05')
      assert.equal(await page.locator('dialog .sent').getAttribute('aria-pressed'), 'true')
      await btn('Save').click()
      await page.keyboard.press('Escape')
      await page.getByRole('link', { name: /^Saved/ }).click()
      await page.locator('.logbook').waitFor()
      assert.equal(await page.locator('article').count(), 2)
      await btn(/^My logbook/).click()
      assert.equal(await page.locator('.logbook dd').first().innerText(), '1')
      assert.match(await page.locator('.disciplines').innerText(), /^1 boulder /)
      await btn(/^Sent 1$/).click()
      await page.locator('.sends').waitFor()
      assert.equal(await page.locator('article').count(), 1)
    },
  )
  await check(
    'correct the last send on a day and return to the day control',
    desktop,
    async ({ page, btn }) => {
      await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
      await page.goto(transfer)
      await btn('Import all 2 · 2 sends · 1 note').click()
      await btn('My saved climbs').click()
      await btn(/^My logbook/).click()
      await page.getByLabel('Pick a send day').selectOption('2026-07-05')
      await page.locator('.send-day').waitFor()
      await page.locator('.row').focus()
      await page.keyboard.press('Enter')
      await page.getByLabel('Sent on').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('.row:focus').waitFor()
      await page.keyboard.press('Enter')
      await page.getByLabel('Sent on').fill('2026-07-06')
      await page.keyboard.press('Escape')
      await page.locator('.send-day:focus').waitFor()
      await page.getByRole('status').getByText('Moved to Jul 6').waitFor()
      await page.keyboard.press('Enter')
      await page.getByLabel('Pick a send day').selectOption('2026-07-06')
      await page.locator('.send-day').waitFor()
      assert.equal(await page.locator('article strong').innerText(), 'The Peanut')
    },
  )
  await check('a lost channel download offers a way back', {}, async ({ page, btn }) => {
    const chunk = /virtual:catalog\/jaredsartini\.js/
    await page.route(chunk, (route) => route.abort())
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await page.getByRole('alert').filter({ hasText: 'Jared Sartini' }).waitFor()
    assert.equal(await page.locator('.startup a').count(), 3)
    assert.match(await page.title(), /Jared Sartini/)
    await page.unroute(chunk)
    await btn('Try again').click()
    await page.locator('.guide-toggle').filter({ hasText: 'Joshua Tree' }).waitFor()
  })
  await check('the list outlives a lost map download', {}, async ({ page, btn }) => {
    await page.route(/\/src\/MapView\.tsx/, (route) => route.abort())
    await page.goto(base)
    await page.getByText('Map unavailable').waitFor()
    assert.equal(await page.locator('.summary h1').innerText(), climbs.length + ' climbs')
    await page.locator('.row').first().click()
    await btn('Close video').click()
  })
  await check('Undo keeps marks made since', {}, async ({ page, btn }) => {
    const [a, b] = climbs
    await page.goto(base)
    await store(page, [a.id, b.id])
    await page.goto(base + '?page=saved')
    await btn('Save ' + a.name).click()
    await btn('Sent ' + b.name).click()
    await btn('Undo').click()
    await rowOf(page, a).waitFor()
    assert.deepEqual((await stored(page)).sort(), [a.id, b.id].sort())
    assert.deepEqual(await stored(page, ':sent'), [b.id])
  })
  await check('notes written in another tab stay', {}, async ({ page, btn }) => {
    const [a, b] = climbs
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    // A page cannot hear its own writes, like one that was away while another tab wrote.
    await page.evaluate(
      ([key, id]) => localStorage.setItem(key, JSON.stringify({ [id]: 'From the other tab' })),
      ['rockfolio:@BetaByJ:notes', a.id],
    )
    await btn('Save ' + b.name).click()
    await page.goto(base + '#climb/' + a.id)
    await page.reload()
    const note = page.getByRole('textbox', { name: 'Your note' })
    assert.equal(await note.inputValue(), 'From the other tab')
  })
  await check('a link to another device survives a reload', {}, async ({ page, btn }) => {
    const [a, b] = climbs
    await page.goto(base + '?page=saved&list=' + a.id + '.' + b.id + '#note.' + a.id + '=Bring+tape')
    assert.equal(await page.locator('.noted').innerText(), 'Bring tape')
    await page.locator('.row').first().click()
    await page.locator('dialog').waitFor()
    await page.reload()
    await btn('Close video').click()
    await btn('Import all 2 · 1 note').click()
    await page.getByText('2 saved, 1 note').waitFor()
    assert.deepEqual(await stored(page, ':notes'), { [a.id]: 'Bring tape' })
  })
  const copied = { permissions: ['clipboard-read', 'clipboard-write'] }
  await check('saves move by pasting a link', copied, async ({ page, btn }) => {
    const [a, b] = climbs
    const copy = (text) => page.evaluate((text) => navigator.clipboard.writeText(text), text)
    await page.goto(base + '?page=saved')
    const link = 'https://example.com/?channel=betabyj&page=saved&list=' + a.id + '.' + b.id
    await copy(link + '&done=' + b.id + '#dates=20240501')
    await btn('Import').click()
    await btn(/^Paste a link/).click()
    await btn('Import all 2 · 1 send').click()
    await btn('My saved climbs').click()
    assert.ok(page.url().startsWith(base))
    assert.deepEqual(await stored(page), [a.id, b.id])
    assert.deepEqual(await stored(page, ':dates'), { [b.id]: '2024-05-01' })
    // Something else was copied, so it asks.
    await copy('Two pads')
    page.once('dialog', (dialog) => dialog.accept('not a link'))
    await btn('Manage').click()
    await page.locator('.moves summary', { hasText: 'Import' }).click()
    await btn(/^Paste a link/).click()
    await page.getByText('There’s no list in that link.').waitFor()
  })
  await check(
    'visitors in Europe see their grades too',
    { timezoneId: 'Europe/Madrid' },
    async ({ page, btn }) => {
      const c = climbs.find((c) => c.grade === 'V5')
      const grade = page.locator('article[data-id="' + c.id + '"] .grade')
      const open = () => page.goto(base + '?q=' + encodeURIComponent(c.name))
      await open()
      assert.equal(await grade.innerText(), 'V5 6C/6C+')
      await btn(/^Switch Rockfolio/).click()
      await btn('Hide European grades').click()
      await page.waitForFunction(() => localStorage.getItem('rockfolio:grades') === 'plain')
      await open()
      assert.equal(await grade.innerText(), 'V5')
      await btn(/^Switch Rockfolio/).click()
      await btn('Show European grades').waitFor()
    },
  )
  await check('ticks come in from Mountain Project', {}, async ({ page, btn }) => {
    const jared = portfolios.jaredsartini.find((c) => c.name === 'The Shark')
    const number = JSON.parse(readFileSync('src/routes.json'))[jared.id]
    const bring = async (name, text, saved = false) => {
      if (saved) {
        await btn('Manage').click()
        await page.locator('.moves summary', { hasText: 'Import' }).click()
      } else await btn('Import').click()
      const choosing = page.waitForEvent('filechooser')
      await btn(/^Mountain Project file/).click()
      const buffer = Buffer.from(text)
      await (await choosing).setFiles({ name, mimeType: 'text/csv', buffer })
    }
    const [a] = climbs
    await page.goto(base + '?page=saved')
    await bring('holiday.csv', 'Day,Place\n1,Beach')
    await page.getByText('That isn’t a file of ticks or to-dos').waitFor()
    const ticks =
      'Date,Route,Rating,Notes,URL,Style,"Lead Style"\n' +
      `2023-04-15,"${a.name}",V5,"Wet, but ""dry enough""",${a.guide},Send,\n` +
      `2022-04-15,"${jared.name}",V1,,https://www.mountainproject.com/route/${number}/x,Flash,\n`
    await bring('ticks.csv', ticks)
    const toast = page.locator('.toast')
    const added = '1 saved, 1 marked sent, 1 note. Jared Sartini: 1 saved, 1 marked sent'
    await toast.filter({ hasText: added }).waitFor()
    await page.getByRole('heading', { name: '1 climb sent' }).waitFor()
    assert.deepEqual(await stored(page, ':dates'), { [a.id]: '2023-04-15' })
    assert.deepEqual(await stored(page, ':notes'), { [a.id]: 'Wet, but "dry enough"' })
    const theirs = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini:sent')))
    assert.deepEqual(await theirs(), [jared.id])
    // Undo takes back the import, not what another tab saved since.
    const tab = await page.context().newPage()
    await tab.goto(base + '?q=' + encodeURIComponent(climbs[1].name))
    await tab.getByRole('button', { name: 'Save ' + climbs[1].name, exact: true }).click()
    await tab.close()
    await btn('Undo').click()
    await page.waitForFunction(
      (id) => !JSON.parse(localStorage.getItem('rockfolio:@BetaByJ')).includes(id),
      a.id,
    )
    assert.deepEqual([await stored(page), await theirs()], [[climbs[1].id], []])
    await store(page, [])
    await page.goto(base + '?page=saved')
    await bring('ticks.csv', ticks)
    await toast.filter({ hasText: added }).waitFor()
    await bring('ticks.csv', ticks, true)
    await toast.filter({ hasText: 'Nothing in that file is new here.' }).waitFor()
    assert.deepEqual(await stored(page, ':sent'), [a.id])
  })
  await check('Safari’s visitors hear that it forgets', {}, async ({ page, btn }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.' }),
    )
    await page.goto(base)
    await store(page, [climbs[0].id])
    await page.goto(base + '?page=saved')
    await page.getByText('This browser can delete your saves').waitFor()
    await btn('Dismiss').click()
    await page.reload()
    await page.locator('.row').waitFor()
    assert.equal(await page.locator('.reminder').count(), 0)
  })
  await check('an order by date leaves with the dates', {}, async ({ page, btn }) => {
    const [a, b, c] = climbs
    await page.goto(base)
    await store(page, [a.id, b.id, c.id])
    await page.goto(base + '?page=saved')
    await btn('Sent ' + b.name).click()
    await page.locator('.sort .toggle').click()
    await btn('Last sent').click()
    await page.locator('.row strong').first().filter({ hasText: b.name }).waitFor()
    // Neither of these lists has a date to sort by.
    await page.locator('.parts button').nth(1).click()
    await page.locator('.row').nth(1).waitFor()
    await page.locator('.parts button').first().click()
    await btn('Sent ' + b.name).click()
    await page.locator('.row').nth(2).waitFor()
    // The mark was a slip, so its date comes back with it.
    const dates = { [b.id]: '2024-11-30' }
    await btn('Sent ' + b.name).click()
    await page.evaluate(
      ([key, dates]) => localStorage.setItem(key, JSON.stringify(dates)),
      ['rockfolio:@BetaByJ:dates', dates],
    )
    await page.reload()
    await btn('Sent ' + b.name).click()
    assert.deepEqual(await stored(page, ':dates'), {})
    await btn('Sent ' + b.name).click()
    assert.deepEqual(await stored(page, ':dates'), dates)
    await page.locator('nav a').first().click()
    await page.locator('.row').nth(5).waitFor()
  })
  await check('a half-typed date keeps the one before it', {}, async ({ page, btn }) => {
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Mark sent').click()
    const day = page.getByLabel('Sent on')
    const before = await day.inputValue()
    await day.focus()
    await page.keyboard.press('Backspace')
    assert.equal(await day.inputValue(), '')
    assert.deepEqual(await stored(page, ':dates'), { [climbs[0].id]: before })
    await btn('Study moves').focus()
    assert.equal(await day.inputValue(), before)
    await day.fill('')
    assert.deepEqual(await stored(page, ':dates'), {})
  })
  await check('Undo stays within reach of the keyboard', {}, async ({ page, focused }) => {
    const ids = climbs.slice(0, 6).map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.goto(base + '?page=saved')
    await page.locator('.row').first().focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    assert.match(await focused(), />Undo</)
    await page.waitForTimeout(7500)
    await page.keyboard.press('Enter')
    await page.locator('.row').nth(5).waitFor()
    assert.match(await focused(), /^<h1/)
  })
  await check('Undo stays under the mouse', {}, async ({ page, btn, focused }) => {
    await page.goto(base)
    await store(page, [climbs[0].id, climbs[1].id])
    await page.goto(base + '?page=saved')
    const row = rowOf(page, climbs[0])
    await row.locator('.save').click()
    assert.match(await focused(), /^<h1/)
    await btn('Undo').hover()
    await page.clock.install()
    await page.clock.runFor(30000)
    await btn('Undo').click()
    await row.waitFor()
  })
  await check('more climbs leave the keyboard at the first new one', {}, async ({ page, focused }) => {
    await page.goto(base)
    await page.locator('.row').nth(29).waitFor()
    await page.locator('.more').evaluate((button) => button.focus({ preventScroll: true }))
    await page.keyboard.press('Enter')
    await page.locator('.row').nth(30).waitFor()
    assert.ok((await focused()).includes('climb/' + climbs[30].id))
  })
  await check('Next goes on from a climb that left the list', {}, async ({ page, btn }) => {
    const ids = climbs.slice(0, 5).map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.goto(base + '?page=saved&show=todo')
    await page.locator('.row strong').nth(4).waitFor()
    const names = await page.locator('.row strong').allInnerTexts()
    await page.locator('.row').nth(2).click()
    await btn('Mark sent').click()
    await btn('Next climb').click()
    assert.equal(await page.locator('dialog h1').innerText(), names[3])
    await btn('Mark sent').click()
    await btn('Previous').click()
    assert.equal(await page.locator('dialog h1').innerText(), names[1])
  })
  await check('saves from a newer version survive', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, ['not-yet-kno'])
    await page.reload()
    await btn('Save ' + climbs[0].name).click()
    assert.deepEqual(await stored(page), [climbs[0].id, 'not-yet-kno'])
  })
  await check(
    'focus returns to the row, the menu and the results',
    {},
    async ({ page, btn, focused }) => {
      await page.goto(base)
      await page.locator('.pin').first().waitFor()
      await page.locator('.row').nth(11).focus()
      await page.keyboard.press('Enter')
      await page.locator('dialog').waitFor()
      // The browser's own shortcut for Back, not a step to another climb.
      const address = page.url()
      await page.keyboard.press('Alt+ArrowLeft')
      assert.equal(page.url(), address)
      await page.keyboard.press('Escape')
      await page.locator('dialog').waitFor({ state: 'detached' })
      const name = await page.locator('.row strong').nth(11).innerText()
      assert.equal(
        await page.evaluate(() => document.activeElement.querySelector('strong')?.innerText),
        name,
      )
      await page.locator('.more-filters .toggle').focus()
      await page.keyboard.press('Enter')
      await btn('Classic').focus()
      await page.keyboard.press('Enter')
      assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'More filters, Classic')
      await btn('Clear filters').focus()
      await page.keyboard.press('Enter')
      assert.match(await focused(), /^<h1/)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      assert.match(await focused(), /Skip to map/)
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.activeElement.matches('.map'))
    },
  )
  await check('stepping through pairs keeps its button', {}, async ({ page }) => {
    await page.goto(base + '#compare')
    await page.locator('.row').first().click()
    const next = page.locator('.pair-nav button').last()
    // It once shared a class with the white bar under the single player.
    assert.equal(await next.evaluate((el) => getComputedStyle(el).backgroundImage), 'none')
    assert.ok((await next.boundingBox()).width < 200)
    await next.focus()
    const first = page.url()
    await page.keyboard.press('Enter')
    await page.waitForFunction((url) => location.href !== url, first)
    assert.equal(await page.evaluate(() => document.activeElement.innerText), 'Next pair')
  })
  await check('a move repeats until the visitor goes elsewhere', {}, async ({ page, btn }) => {
    // A player with a clock of its own, in place of YouTube's.
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Study moves').click()
    await btn('Repeat last 5 s').click()
    await btn('Repeat 0:15–0:21').waitFor()
    await page.waitForFunction(() => window.fake.seeks.length === 3, null, { timeout: 15000 })
    const seeks = await page.evaluate(() => window.fake.seeks)
    assert.ok(
      seeks.every((at) => at === seeks[0] && at > 14.5 && at < 16),
      String(seeks),
    )
    await btn('Half speed').click()
    assert.equal(await page.evaluate(() => window.fake.rate), 0.5)
    await page.evaluate(() => window.fake.seekTo(40))
    await btn('Repeat last 5 s').waitFor()
  })
  await check(
    'Autoplay goes on when a video ends or starts over',
    {},
    async ({ page, btn, focused }) => {
      await page.route(/iframe_api/, standIn())
      await page.goto(base + '#climb/' + climbs[0].id)
      await btn('Autoplay').click()
      await page.waitForFunction(() => window.fake)
      const name = (c) => page.locator('dialog h1').filter({ hasText: c.name }).waitFor()
      const counting = (n) => page.locator('.autoplay', { hasText: 'Next in ' + n }).waitFor()
      const end = () => page.evaluate(() => (window.fake.seekTo(59.9), (window.fake.state = 0)))
      await end()
      await counting(2)
      // The player's own Replay is out of sight, and means to watch it again.
      await page.evaluate(() => (window.fake.seekTo(0), (window.fake.state = 1)))
      await page.locator('.autoplay', { hasText: 'Autoplay' }).waitFor()
      await page.waitForTimeout(4500)
      await name(climbs[0])
      await end()
      await counting(2)
      // Something else pressed in the meantime gives it longer.
      await btn('Save').click()
      await counting(4)
      assert.deepEqual(await stored(page), [climbs[0].id])
      await page.locator('.autoplay').focus()
      await name(climbs[1])
      assert.match(await focused(), /class="autoplay"/)
      // The same frame goes on, so it can stay full screen.
      assert.equal(await page.evaluate(() => window.fake.video), climbs[1].videoId)
      await page.evaluate(() => window.fake.seekTo(59.3))
      await page.waitForTimeout(500)
      await page.evaluate(() => window.fake.seekTo(0))
      await name(climbs[2])
      await btn('Previous').click()
      await name(climbs[1])
      await page.waitForFunction((id) => window.fake.video === id, climbs[1].videoId)
      await btn('Autoplay').click()
      await page.evaluate(() => (window.fake.state = 0))
      await page.waitForTimeout(5000)
      await name(climbs[1])
    },
  )
  await check('a late answer leaves the next video alone', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn(800))
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Study moves').click()
    await btn('Half speed').click()
    await btn('Next climb').click()
    await page.waitForFunction(() => window.YT)
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => window.fake), undefined)
    await btn('Study moves').click()
    await btn('Half speed').click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
  })
  await check('a silent player says so', {}, async ({ page, btn }) => {
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Study moves').click()
    await btn('Half speed').click()
    await page.locator('.study [role=status]').waitFor()
    assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'false')
  })
  await check('dragging out of the video leaves it open', {}, async ({ page }) => {
    await page.goto(base + '#climb/' + climbs[0].id)
    const box = await page.locator('dialog h1').boundingBox()
    await page.mouse.move(box.x + 5, box.y + 5)
    await page.mouse.down()
    await page.mouse.move(5, 5)
    await page.mouse.up()
    assert.equal(await page.locator('dialog').count(), 1)
    await page.mouse.click(5, 5)
    await page.locator('dialog').waitFor({ state: 'detached' })
  })
  await check(
    'the whole picture shows on a phone held sideways',
    { viewport: { width: 844, height: 390 } },
    async ({ page }) => {
      await page.goto(base + '#climb/' + climbs[0].id)
      const { y, height } = await page.locator('dialog iframe').boundingBox()
      assert.ok(y >= 0 && y + height <= 390, y + ' ' + height)
    },
  )
  await check(
    'a slow position does not replace a later order',
    { permissions: ['geolocation'] },
    async ({ page, btn }) => {
      await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (done) =>
          setTimeout(() => done({ coords: { longitude: -118.4, latitude: 37.36 } }), 1200)
      })
      await page.goto(base)
      await page.locator('.sort .toggle').click()
      await btn('Nearest').click()
      await page.locator('.sort .toggle').click()
      await btn('Hardest').click()
      await page.locator('.here').waitFor({ state: 'attached' })
      assert.equal(await page.locator('.sort .toggle').innerText(), 'Hardest')
    },
  )
  await check(
    'forecasts keep up with the day and the country',
    { locale: 'en-GB' },
    async ({ page }) => {
      const requests = []
      await page.route(service, weather({ from: Date.parse('2026-12-18'), asked: requests }))
      await page.clock.install({ time: new Date('2026-12-18T10:00:00Z') })
      await page.goto(base + '?page=areas')
      await page.locator('.weekend').first().waitFor()
      assert.equal(requests.length, 1)
      assert.equal(requests[0].get('temperature_unit'), 'celsius')
      assert.equal(requests[0].get('wind_speed_unit'), 'mph')
      await page.clock.setSystemTime(new Date('2026-12-20T10:00:00Z'))
      const again = page.waitForRequest(service)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await again
    },
  )
  await check('rain on sandstone comes with a warning', {}, async ({ page }) => {
    await page.route(service, weather({ day: () => ({ precipitation_sum: 0.2 }) }))
    await page.goto(base + '?page=areas')
    await page.locator('.damp').first().waitFor()
    const damp = await page
      .locator('.area')
      .filter({ has: page.locator('.damp') })
      .allInnerTexts()
    assert.ok(damp.some((text) => text.startsWith('Red Rock')))
    assert.ok(!damp.some((text) => /^(Joshua Tree|Bishop)/.test(text)))
    const fell = page.locator('.fell')
    await page.goto(base + '?area=Red+Rock')
    await page.locator('.guide-toggle .damp').waitFor()
    await page.locator('.guide-plan > summary').click()
    assert.match(await fell.innerText(), /^0\.6 in of rain or snow in the last 3 days\. Wet sandstone/)
    await page.goto(base + '?area=Joshua+Tree')
    await page.locator('.guide-plan > summary').click()
    assert.match(await fell.innerText(), /in the last 3 days\.$/)
  })
  await check('search stays in the area and can leave it', {}, async ({ page, btn, focused }) => {
    await page.goto(base + '?channel=jaredsartini&area=Tramway')
    await page.getByRole('searchbox').fill('warm')
    const here = jared.filter((c) => c.area === 'Tramway' && /warm/i.test(c.search)).length
    await page.waitForFunction((n) => document.querySelectorAll('.row').length === n, here)
    await page.getByRole('searchbox').fill('iron man')
    await btn('Search everywhere').click()
    assert.match(await focused(), /^<h1/)
    await page.locator('.row').filter({ hasText: 'Iron Man' }).first().waitFor()
    // Typed letter by letter, the first empty result is not the last one.
    await btn('Clear search').click()
    await page.getByRole('searchbox').pressSequentially('spcae wrangler', { delay: 30 })
    await btn('space wrangler').click()
    await page.locator('.row').filter({ hasText: 'Space Wrangler' }).waitFor()
  })
  await check('filters follow the climber', {}, async ({ page, btn }) => {
    await page.goto(base + '?area=Tramway&grade=V3-V5')
    await page.locator('.guide-plan > summary').click()
    const more = page.locator('.elsewhere').filter({ hasText: 'Jared Sartini' })
    const filmed = (c) => c.area === 'Tramway' && c.filters.some((g) => /^V[345]$/.test(g))
    assert.match(await more.innerText(), new RegExp('^' + jared.filter(filmed).length + ' more climbs'))
    await more.click()
    await page.waitForURL('**/?channel=jaredsartini&grade=V3-V5&area=Tramway')
    await page.locator('nav a').filter({ hasText: 'Areas' }).click()
    assert.match(page.url(), /grade=V3-V5/)
    await btn('Grade: V3–V5').waitFor()
    await page.locator('nav a').filter({ hasText: 'Saved' }).click()
    assert.doesNotMatch(page.url(), /grade/)
    // A climb that only other channels have.
    await page.goto(base + '?q=el+diablo')
    await page.locator('.empty .elsewhere').filter({ hasText: 'Jared Sartini' }).click()
    await page.locator('.row').filter({ hasText: 'El Diablo' }).first().waitFor()
  })
  await check(
    'distances only where a climb has a position',
    { permissions: ['geolocation'], geolocation: { longitude: -116.6505, latitude: 33.8147 } },
    async ({ page, btn }) => {
      await page.goto(base + '?channel=jaredsartini&area=Tramway')
      await page.locator('.sort .toggle').click()
      await btn('Nearest').click()
      await page.locator('.place').filter({ hasText: /mi$/ }).first().waitFor()
      // More rows are drawn each time the end comes near.
      for (let i = 0; i < 12; i++) {
        await page.locator('.results').evaluate((el) => el.scrollTo(0, 1e6))
        await page.waitForTimeout(100)
      }
      const places = await page.locator('.place').allTextContents()
      const vague = places.findIndex((t) => !/(mi|ft)$/.test(t))
      assert.ok(vague > 100 && places.slice(vague).every((t) => !/(mi|ft)$/.test(t)), String(vague))
      await btn('Show my location').click()
      await page.waitForTimeout(1200)
      assert.ok((await page.locator('.pin').count()) > 4, 'The boulders around the visitor')
    },
  )
  await check('a climb shows among its neighbors, and Back returns to it', {}, async ({ page }) => {
    const c = climbs.find((c) => c.name === 'White Flight')
    await page.goto(base)
    await page.goto(base + '#climb/' + c.id)
    await page.reload()
    const title = page.locator('dialog h1')
    await page.locator('.neighbors a').first().click()
    await page.waitForFunction((name) => document.querySelector('dialog h1').innerText !== name, c.name)
    await page.goBack()
    await title.filter({ hasText: c.name }).waitFor()
    await page.locator('.location').click()
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.row').count(), climbs.filter((o) => o.area === 'Tramway').length)
    assert.match(await page.locator('.highlight .pin-label').innerText(), /White Flight/)
    await page.goBack()
    await title.filter({ hasText: c.name }).waitFor()
    await page.goForward()
    await page.locator('dialog').waitFor({ state: 'detached' })
    // From the list, closing a neighbor's video returns to the list in one go.
    await page.locator('.row').first().click()
    await page.locator('.neighbors a').first().click()
    await page.getByRole('button', { name: 'Close video' }).click()
    await page.waitForURL(/area=Tramway$/)
    assert.equal(await page.locator('dialog').count(), 0)
  })
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true }
  await check('the credits of a slow map stay off the list', phone, async ({ page, btn }) => {
    await page.route(/openfreemap|elevation-tiles/, () => {})
    await page.goto(base)
    const credit = page.locator('.maplibregl-ctrl-attrib-inner')
    await credit.waitFor()
    await btn('Toggle climb list').click()
    await btn('Show map').waitFor()
    assert.ok(!(await credit.isVisible()))
  })
  await check('a shared video loads before the list', {}, async ({ page, btn }) => {
    let answer
    await page.route(/youtube/, (route) => (answer = () => route.fulfill({ body: 'A player' })))
    const { id } = climbs[0]
    await page.goto(base + '#climb/' + id)
    await page.locator('dialog iframe').waitFor()
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.row').count(), 0)
    answer()
    await page.locator('.row').nth(29).waitFor({ state: 'attached' })
    await page.locator('.pin').first().waitFor({ state: 'attached' })
    // Closing it early brings them as well.
    await page.reload()
    await page.locator('dialog iframe').waitFor()
    await btn('Close video').click()
    await page.locator('.row').nth(29).waitFor()
  })
  await check('a comparison that fails lets the list load', {}, async ({ page }) => {
    await page.goto(base + '#compare/' + climbs.find(otherBeta).id)
    await page.locator('.row').first().waitFor({ state: 'attached' })
    await page.locator('dialog').waitFor()
  })
  await check('the app opens on the channel used last', {}, async ({ page }) => {
    await page.goto(base)
    // Only a successful catalog load records the visit. Navigation can finish before it arrives.
    await page.locator('.row').first().waitFor()
    await store(page, [climbs[0].id])
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    await page.goBack()
    await page.locator('.summary h1', { hasText: climbs.length + ' climbs' }).waitFor()
    await page.goForward()
    await page.locator('.summary h1', { hasText: '1,' }).waitFor()
    await page.goto(base + '?page=saved')
    await page.locator('.empty').waitFor()
    assert.match(page.url(), /channel=jaredsartini/)
    await page.getByRole('link', { name: '1 saved climb by Beta by J' }).click()
    await rowOf(page, climbs[0]).waitFor()
    // An address that could be anyone's says whose it is.
    await page.goto(base + '?channel=betabyj')
    await page.locator('.row').first().waitFor()
    await page.goto(base)
    await page.locator('nav a', { hasText: 'Saved' }).click()
    assert.match(page.url(), /channel=betabyj&page=saved/)
  })
  await check('the visitor can change units', { locale: 'en-GB' }, async ({ page, btn }) => {
    await page.goto(base + '?area=Bishop')
    const height = page.locator('.guide-rock span:last-child')
    assert.match(await height.innerText(), /ft$/)
    const swap = async (name) => {
      await page.locator('.profile .toggle').click()
      await btn(name).click()
      await page.waitForLoadState()
      await height.waitFor()
    }
    await swap('Use kilometers and °C')
    assert.match(await height.innerText(), /\d\sm$/)
    await swap('Use miles and °C')
    assert.match(await height.innerText(), /ft$/)
  })
  await check('the list returns to a climb far down', {}, async ({ page, btn, focused }) => {
    await page.goto(base)
    await page.locator('.row').first().click()
    await page.locator('dialog[open]').waitFor()
    await page.keyboard.press('ArrowLeft')
    await btn('Close video').click()
    const last = rowOf(page, climbs.at(-1)).locator('.row')
    await last.waitFor()
    await page.waitForTimeout(100)
    const { y } = await last.boundingBox()
    assert.ok(y > 0 && y < 768, 'The row is at ' + y)
    assert.ok((await focused()).includes('climb/' + climbs.at(-1).id))
  })
  const trees = climbs.filter((c) => c.area === 'Joshua Tree' && parkingNear(c))
  const day = '?page=saved&show=todo&sort=Walking+order&area=Joshua+Tree'
  await check('each page keeps its own order in the address', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [trees[0].id, climbs.find((c) => c.area === 'Bishop').id])
    const order = async (name) => {
      await page.locator('.sort .toggle').click()
      await btn(name).click()
    }
    await page.goto(base + '?page=saved')
    await btn('Sent ' + trees[0].name).click()
    await order('Last sent')
    await page.reload()
    await page.locator('.sort .toggle', { hasText: 'Last sent' }).waitFor()
    await page.locator('nav a', { hasText: 'Areas' }).click()
    assert.doesNotMatch(page.url(), /sort/)
    await order('Most to do')
    await page.locator('.area').first().click()
    assert.doesNotMatch(page.url(), /sort/)
    await page.goBack()
    await page.locator('.sort .toggle', { hasText: 'Most to do' }).waitFor()
    assert.match(await page.locator('.area').first().innerText(), /^Bishop/)
  })
  await check('a climb marked by mistake comes back to do', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [trees[0].id])
    await page.goto(base + day)
    await btn('Sent ' + trees[0].name).click()
    await page.locator('.row').waitFor({ state: 'detached' })
    // With nothing left to do, the map stays there.
    await page.locator('.region-btn', { hasText: 'Regions' }).waitFor()
    await btn('Undo').click()
    await page.locator('.row').waitFor()
    assert.deepEqual([await stored(page, ':sent'), await stored(page, ':dates')], [[], {}])
    // It stays there as well when no area is open.
    await page.goto(base + '?page=saved&show=todo')
    const regions = page.locator('.region-btn', { hasText: 'Regions' })
    await regions.waitFor()
    await btn('Sent ' + trees[0].name).click()
    await page.locator('.row').waitFor({ state: 'detached' })
    await page.waitForTimeout(300)
    assert.ok(await regions.isVisible())
  })
  await check('a plan names the parking for each drive', {}, async ({ page, btn }) => {
    const far = trees.map((c) => c.point[1])
    const ends = [far.indexOf(Math.min(...far)), far.indexOf(Math.max(...far))].map((i) => trees[i])
    await page.goto(base)
    await store(
      page,
      ends.map((c) => c.id),
    )
    await page.goto(base + day)
    const drive = page.locator('.drive')
    assert.match(await drive.innerText(), /^Drive to .+\n[\d.]+ mi in a straight line$/)
    assert.match(await drive.locator('a').getAttribute('href'), /google\.com\/maps\/dir/)
    assert.match(await page.locator('.row .place').last().innerText(), /(from|of) parking$/)
    assert.match(await page.locator('.walk-note').first().innerText(), /, with 1 drive\n/)
    // Its walks follow the trails once they have loaded, here and in the file for a GPS app.
    await page.locator('.walk-note', { hasText: 'along trails' }).waitFor()
    await btn('Manage').click()
    await page.locator('.moves summary', { hasText: 'Export' }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'GPX' }).click(),
    ])
    const text = readFileSync(await file.path(), 'utf8')
    assert.ok(text.match(/<trk>/g).length === 2 && text.match(/<trkpt/g).length > 20)
    // The place beside a climb shows it on the map without leaving the plan.
    await page.locator('.row').last().click()
    await page.locator('.location').click()
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.row').count(), 2)
    assert.match(page.url(), /sort=Walking/)
  })
  await check('a sign on the map says what it is', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [trees[0].id])
    await page.goto(base + day)
    await page.locator('.walk-note').first().waitFor()
    // The plan's line begins at a parking sign.
    const at = async () => {
      const line = await page.locator('.way path').last().getAttribute('d')
      const [x, y] = line.match(/^M(\S+) ([^L]+)/).slice(1)
      const map = await page.locator('.map').boundingBox()
      return [map.x + Number(x), map.y + Number(y)]
    }
    const card = page.locator('.place-card')
    await page.locator('.way path').last().waitFor({ state: 'attached' })
    const pointing = () =>
      page.waitForFunction(() => document.querySelector('.map canvas').style.cursor === 'pointer')
    await page.waitForTimeout(1500)
    await page.mouse.move(...(await at()))
    await pointing()
    await page.mouse.click(...(await at()))
    assert.match(await card.innerText(), /Parking/i)
    assert.match(await card.locator('a').getAttribute('href'), /google\.com\/maps\/dir/)
    await page.keyboard.press('Escape')
    assert.equal(await card.count(), 0)
    await page.mouse.click(...(await at()))
    await card.locator('strong').waitFor()
    await btn('Sent ' + trees[0].name).click()
    await card.waitFor({ state: 'detached' })
  })
  await check('3D stays in place when its ground is late', {}, async ({ page, btn }) => {
    // Level ground at 1,536 meters.
    const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#860000' } })
      .png()
      .toBuffer()
    let arrive
    const late = new Promise((resolve) => (arrive = resolve))
    await page.route(/elevation-tiles-prod/, async (route) => {
      await late
      return route.fulfill({
        body: tile,
        contentType: 'image/png',
        headers: { 'access-control-allow-origin': '*' },
      })
    })
    await page.goto(base)
    await store(page, [trees[0].id])
    await page.goto(base + day)
    const pin = async () => (await page.locator('.pin').boundingBox()).y
    await page.waitForTimeout(2500)
    const flat = await pin()
    await btn('Map options').click()
    await btn('3D terrain').click()
    await page.waitForTimeout(1200)
    const regions = page.locator('.region-btn')
    await regions.click()
    arrive()
    await page.waitForTimeout(3800)
    assert.equal(await regions.getAttribute('aria-expanded'), 'true')
    const tilted = await pin()
    assert.ok(Math.abs(tilted - flat) < 160, 'The pin moved from ' + flat + ' to ' + tilted)
  })
  await check('what is new stays until it is opened', {}, async ({ page }) => {
    const seen = 'rockfolio:@BetaByJ:seen'
    const newest = catalog.toSorted(sorts.Newest)
    const news = page.locator('button.elsewhere')
    const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), seen)
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    assert.equal(await news.count(), 0)
    assert.equal((await read()).id, newest[0].videoId)
    const before = { id: newest[2].videoId, day: '2026-01-05' }
    await page.evaluate(([key, to]) => localStorage.setItem(key, JSON.stringify(to)), [seen, before])
    await page.reload()
    await news.waitFor()
    await page.reload()
    assert.match(await news.innerText(), /^2 new climbs since Jan 5/)
    await news.click()
    assert.match(page.url(), /sort=Newest/)
    assert.equal(await news.count(), 0)
    assert.equal(await page.locator('article').first().getAttribute('data-id'), newest[0].id)
    assert.equal((await read()).id, newest[0].videoId)
  })
  await check('sends are charted by grade', {}, async ({ page, btn }) => {
    const of = (grade) => climbs.filter((c) => c.grade === grade)
    const ids = [...of('V3').slice(0, 2), of('V6')[0]].map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.evaluate(
      ([ids, dates]) => {
        localStorage.setItem('rockfolio:@BetaByJ:sent', JSON.stringify(ids))
        localStorage.setItem('rockfolio:@BetaByJ:dates', JSON.stringify(dates))
      },
      [ids, { [ids[0]]: '2026-03-02', [ids[2]]: '2025-11-20' }],
    )
    await page.goto(base + '?page=saved')
    await page.locator('.row').nth(2).waitFor()
    assert.equal(await page.locator('.sends').count(), 0)
    await btn('Sent 3').click()
    assert.match(await page.locator('.sends').innerText(), /^1 in 2026, 1 in 2025, 1 without a date/)
    assert.deepEqual(await page.locator('.sends small').allInnerTexts(), ['2', '', '', '1'])
    await btn('V3, 2 sent').click()
    await page.locator('.row').nth(2).waitFor({ state: 'detached' })
    assert.match(page.url(), /grade=V3/)
    assert.equal(await btn('V3, 2 sent').getAttribute('aria-pressed'), 'true')
    await btn(/^My logbook/).click()
    assert.match(await page.locator('.book-season').innerText(), /All saves · Beta by J/)
    assert.equal(await page.locator('.parts-label').innerText(), 'Matching climbs')
    assert.match(await page.locator('.sends').innerText(), /All grades · 3 sent/)
    await btn(/^Share 2 climbs/).waitFor()
  })
  await check('a send bar shows exactly its own climbs', phone, async ({ page, btn }) => {
    const ids = ['Up Dog', 'Thunder Egg'].map((name) => climbs.find((c) => c.name === name).id)
    await page.goto(base)
    await store(page, ids)
    await page.evaluate(
      (ids) => localStorage.setItem('rockfolio:@BetaByJ:sent', JSON.stringify(ids)),
      ids,
    )
    await page.goto(base + '?page=saved&show=sent')
    await btn('V5, 1 sent').click()
    await page.locator('.summary h1', { hasText: '1 climb sent' }).waitFor()
    await btn('Sent 1').waitFor()
    assert.equal(await page.locator('.row strong').innerText(), 'Thunder Egg')
    await page.reload()
    await btn('Sent 1').waitFor()
    await btn('V4, 1 sent').click()
    await page.locator('.row strong', { hasText: 'Up Dog' }).waitFor()
    assert.equal(await page.locator('.row').count(), 1)
  })
  await check(
    'the short desktop guide leads straight to climbs and recovery',
    { viewport: { width: 1024, height: 768 } },
    async ({ page, btn }) => {
      await page.goto(base + '?channel=boulderinggems&area=Joshua+Tree')
      await btn('YDS grades').click()
      await page.locator('.route-plot button').first().click()
      await btn('Show climbs').click()
      assert.ok(
        await page
          .locator('.row')
          .first()
          .evaluate(
            (el) => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight,
          ),
      )
      await page.goto(base + '?channel=boulderinggems&area=Joshua+Tree&type=Route&grade=V7')
      const recovery = page.locator('.empty')
      await recovery.waitFor()
      assert.ok((await recovery.boundingBox()).y < (await page.locator('.guide-chart').boundingBox()).y)
    },
  )
  await check('nearby skips every queued video', {}, async ({ page }) => {
    await page.goto(base)
    await page.locator('.row').filter({ hasText: 'Roof Romp' }).first().click()
    await page.locator('.filmstrip a').first().waitFor()
    const links = await page.locator('.reel a').evaluateAll((links) => links.map((a) => a.href))
    assert.equal(links.length, new Set(links).size)
  })
  await check('a damaged map address opens the whole catalog', {}, async ({ page }) => {
    await page.goto(base + '?map=37.2,-118.5,37.5,-118.1')
    await page
      .locator('.summary h1')
      .filter({ hasText: climbs.length + ' climbs' })
      .waitFor()
  })
  console.log('Faults passed')
} finally {
  await browser?.close()
  await app.close()
}
