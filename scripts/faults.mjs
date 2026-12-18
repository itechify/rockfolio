// Checks for what goes wrong in use: lost downloads, slow positions, old tabs and lost focus.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'
import { allBeta, climbs as catalog, otherBeta, portfolios } from '../src/catalog.ts'
import { parkingNear, planWalk } from '../src/geo.ts'
import { sorts } from '../src/view.ts'
import { doubleText, localOnly, openGuide, ownClipboard, safariFocus } from './local.mjs'
import { service, weather } from './weather.mjs'
import { suite } from './pool.mjs'
import { checkMapUse } from './mapUse.mjs'
import { checkKeeping } from './keeping.mjs'
import { checkWatching } from './watching.mjs'
import { checkIphone } from './iphone.mjs'
import { checkWeekend } from './weekend.mjs'

// In the order shown, since only the first rows are drawn at once.
const climbs = catalog.toSorted(sorts.Featured)

const app = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
await app.listen()
const base = app.resolvedUrls.local[0]
const jared = portfolios.jaredsartini
let browser
const checks = suite('Faults')
/** Each check gets a browser profile of its own, so they can run side by side. */
function check(name, options, run) {
  checks.add(name, () => isolated(options, run))
}
async function isolated(options, run) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...options })
  // A page left open by a failure would go on drawing its map, and slow the checks after it.
  try {
    await inside(context, run)
  } finally {
    await context.close()
  }
}
async function inside(context, run) {
  await localOnly(context)
  const page = await context.newPage()
  // Several maps drawn in software at once can hold a page up for seconds.
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/youtube/, (route) => route.abort())
  await page.route(service, weather())
  const btn = (label) => page.getByRole('button', { name: label, exact: true })
  const focused = () => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 300) ?? '')
  await run({ page, btn, focused })
  assert.deepEqual(errors, [])
}
const rowOf = (page, c) => page.locator('article[data-id="' + c.id + '"]')
const stored = (page, suffix = '') =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), 'rockfolio:@BetaByJ' + suffix)
const store = (page, ids) =>
  page.evaluate((ids) => localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(ids)), ids)
/** Once what a click set off has been drawn, so that nothing more is to come. */
const settled = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
  })
/** A player that answers as YouTube's would, after a while. One in a comparison, which listens for
 * changes, waits for Play and stops at its end. */
const standIn =
  (delay = 0) =>
  async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delay))
    return route.fulfill({
      contentType: 'text/javascript',
      body: `window.feeds = []
  window.YT = { PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 }, Player: class {
    at = 20; rate = 1; seeks = []; since = performance.now(); state = 1
    constructor(frame, { events }) {
      window.fake = this
      this.changed = events.onStateChange
      this.broken = events.onError
      if (this.changed) {
        feeds.push(this)
        this.at = Number(new URL(frame.src).searchParams.get('start'))
        this.state = -1
        this.clock = setInterval(() => {
          if (this.state !== 1 || this.getCurrentTime() < this.length) return
          // YouTube starts a Short over without saying that it ended.
          if (this.loops) this.change(1, 0)
          else this.change(0, this.length)
        }, 20)
      }
      this.video = frame.src.split(/[/?]/)[4]
      setTimeout(() => events.onReady({ target: this }), 50)
    }
    getVideoUrl() { return 'https://www.youtube.com/watch?v=' + this.video }
    getDuration() { return 60 }
    loadVideoById({ videoId }) { this.video = videoId; this.state = 1; this.seekTo(0) }
    getCurrentTime() {
      return this.at + (this.state === 1 ? ((performance.now() - this.since) / 1000) * this.rate : 0)
    }
    /** One that has ended pauses when sent elsewhere. */
    seekTo(to) {
      this.seeks.push(to); this.at = to; this.since = performance.now()
      // A Short sent back to its end says it ended or paused there, but at the time it started over at.
      if (this.loops && this.state === 2 && to > this.length - 0.5) return this.change(this.loops.held, 0)
      if (this.changed && this.state !== 2) this.change(this.state === 0 ? 2 : 1, to)
    }
    change(state, at = this.getCurrentTime()) {
      this.at = at; this.since = performance.now(); this.state = state
      this.changed?.({ data: state })
    }
    setPlaybackRate(rate) { this.at = this.getCurrentTime(); this.since = performance.now(); this.rate = rate }
    getPlayerState() { return this.state }
    playVideo() { if (this.state !== 1) this.change(1, this.state === 0 ? 0 : this.at) }
    pauseVideo() { if (this.state !== 0) this.change(2) }
    mute() {}
    destroy() { clearInterval(this.clock); window.feeds = feeds.filter((p) => p !== this) }
  } }; window.onYouTubeIframeAPIReady()`,
    })
  }
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const desktop = { viewport: { width: 1366, height: 900 } }
  const tablet = { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true }
  const touchPhone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
  const transfer =
    base +
    '?channel=boulderinggems&list=TI3Gf7pYLGk.EnpkEvl53Qo&done=TI3Gf7pYLGk.EnpkEvl53Qo#note.EnpkEvl53Qo=Good+landing&dates=20260704.20260705'
  for (const size of [desktop, touchPhone]) {
    // Links from older versions also carried sends and their dates. Only saves and notes come in.
    const name = 'preview an older link, save a match and undo either import at ' + size.viewport.width
    check(name, size, async ({ page, btn }) => {
      await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
      await page.goto(transfer)
      const all = btn('Import all 2 · 1 note')
      await all.waitFor()
      assert.match(await page.locator('main').innerText(), /2 shared climbs/)
      assert.doesNotMatch(await page.locator('main').innerText(), /Sent|Jul 4|Jul 5/)
      await page.getByRole('searchbox').fill('Peanut')
      const match = btn('Save 1 match')
      await match.waitFor()
      assert.equal(await page.locator('.noted').innerText(), 'Good landing')
      await all.waitFor()
      await match.click()
      await page.locator('.toast').filter({ hasText: '1 saved, 1 note' }).waitFor()
      await btn('My saved climbs').click()
      assert.equal(await page.locator('article strong').innerText(), 'The Peanut')
      const keys = await page.evaluate(() => Object.keys(localStorage).join('\n'))
      assert.match(keys, /^rockfolio:@BoulderingGems:notes$/m)
      assert.doesNotMatch(keys, /:(sent|dates|repeats|practice|sessions)$/m)
      await btn('Undo').click()
      await page.getByText('Save your next climb').waitFor()
      await page.goBack()
      await all.focus()
      await page.keyboard.press('Enter')
      await page.locator('.toast').filter({ hasText: '2 saved, 1 note' }).waitFor()
      await page.locator('.toast button:focus').waitFor()
      await btn('Undo').click()
      await all.waitFor()
      await btn('My saved climbs').click()
      await page.getByText('Save your next climb').waitFor()
    })
  }
  check('a lost channel download offers a way back', {}, async ({ page, btn }) => {
    const chunk = /virtual:catalog\/jaredsartini\.js/
    await page.route(chunk, (route) => route.abort())
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await page.getByRole('alert').filter({ hasText: 'Jared Sartini' }).waitFor()
    assert.equal(await page.locator('.startup a').count(), 4)
    assert.match(await page.title(), /Jared Sartini/)
    await page.unroute(chunk)
    await btn('Try again').click()
    await page.locator('.guide-toggle').filter({ hasText: 'Joshua Tree' }).waitFor()
  })
  check('a channel that is slow to arrive offers a way on', {}, async ({ page, btn }) => {
    const held = Promise.withResolvers()
    await page.route(/virtual:catalog\/jaredsartini\.js/, async (route) => {
      await held.promise
      await route.continue()
    })
    // The wait before it says so is 12 seconds.
    await page.addInitScript(() => {
      const wait = window.setTimeout
      window.setTimeout = (run, ms, ...rest) => wait(run, ms === 12000 ? 200 : ms, ...rest)
    })
    await page.goto(base + '?channel=jaredsartini', { waitUntil: 'commit' })
    await page.getByRole('status').filter({ hasText: 'taking a while' }).waitFor()
    await btn('Try again').waitFor()
    assert.equal(await page.locator('.startup a').count(), 4)
    held.resolve()
    await page.locator('.row').first().waitFor()
    assert.equal(await page.locator('.startup').count(), 0)
  })
  check('the list outlives a lost map download', {}, async ({ page, btn }) => {
    await page.route(/\/src\/MapView\.tsx/, (route) => route.abort())
    await page.goto(base)
    await page.getByText('Map unavailable').waitFor()
    assert.equal(await page.locator('.summary h1').innerText(), climbs.length + ' climbs')
    await page.locator('.row').first().click()
    await btn('Close video').click()
  })
  for (const [how, late] of [
    ['fails', false],
    ['never answers', true],
  ])
    check('a ground map that ' + how + ' offers Retry', {}, async ({ page, btn }) => {
      const ground = 'https://tiles.openfreemap.org/planet'
      const answer = (route) =>
        route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { tiles: ['https://tiles.openfreemap.org/{z}/{x}/{y}.pbf'] },
        })
      const held = Promise.withResolvers()
      await page.route(ground, async (route) => {
        if (!late) return route.abort()
        await held.promise
        await answer(route)
      })
      // The wait for an answer is 20 seconds.
      await page.addInitScript(() => {
        const wait = window.setTimeout
        window.setTimeout = (run, ms, ...rest) => wait(run, ms === 20000 ? 200 : ms, ...rest)
      })
      await page.goto(base)
      const lost = page.getByText('Map unavailable')
      await lost.waitFor()
      if (late) held.resolve()
      else {
        await page.unroute(ground)
        const found = page.waitForResponse(ground)
        await btn('Retry').click()
        await found
      }
      await lost.waitFor({ state: 'detached' })
      await page.locator('.pin').first().waitFor()
    })
  check('each page names itself in the title', {}, async ({ page }) => {
    await page.goto(base + '?area=Joshua+Tree')
    await page.locator('.row').first().waitFor()
    const titles = [await page.title()]
    for (const name of ['Areas', 'Compare', 'Saved']) {
      await page.locator('nav a', { hasText: name }).click()
      await page.waitForFunction((name) => document.title.includes(name), name)
      titles.push(await page.title())
    }
    assert.match(titles[0], /^Joshua Tree · /)
    assert.equal(new Set(titles).size, 4, titles.join(' | '))
  })
  for (const [width, height] of [
    [320, 256],
    [427, 341],
    [480, 270],
    [640, 400],
    [720, 450],
  ])
    check(
      'a window of ' + width + 'x' + height + ' has room for climbs',
      { viewport: { width, height }, reducedMotion: 'reduce' },
      async ({ page }) => {
        /** How much of it shows, and whether something lies over its middle. */
        const shown = (selector) =>
          page.evaluate((selector) => {
            const el = document.querySelector(selector)
            const box = el.getBoundingClientRect()
            const header = document.querySelector('header').getBoundingClientRect().bottom
            return Math.min(box.bottom, innerHeight) - Math.max(box.top, header)
          }, selector)
        await page.goto(base + '?area=Joshua+Tree')
        await page.locator('.row').first().waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.ok((await shown('.search')) >= 44, 'search is cut off')
        // The list itself scrolls, with the filters going first where they take up the window.
        const down = async (name) => {
          await page.locator('.results').evaluate((el) => (el.scrollTop = 400))
          await settled(page)
          const room = await shown('.results')
          assert.ok(room >= (height < 300 ? 100 : 70), name + ' leaves ' + room + 'px for climbs')
        }
        await down('the half list')
        await page.locator('.results').evaluate((el) => {
          el.scrollTop = 0
          el.parentElement.scrollTop = 0
        })
        await page.locator('.grip').click()
        await page.locator('main.full-list').waitFor()
        await settled(page)
        assert.ok((await shown('.search')) >= 44, 'search is cut off in the whole list')
        await down('the whole list')
        assert.ok((await shown('.results')) >= height - 125, 'the whole list is short')
      },
    )
  check('Undo brings back every climb just removed, in order', {}, async ({ page, btn }) => {
    const [a, b, c, d] = climbs
    await page.goto(base)
    await store(page, [a.id, b.id, c.id, d.id])
    await page.goto(base + '?page=saved')
    const said = (text) => page.locator('.toast').filter({ hasText: text }).waitFor()
    await btn('Save ' + c.name).click()
    await said('Removed ' + c.name)
    await btn('Save ' + a.name).click()
    await said('Removed 2 climbs')
    await btn('Save ' + b.name).click()
    await said('Removed 3 climbs')
    await btn('Undo').click()
    await rowOf(page, a).waitFor()
    assert.deepEqual(await stored(page), [a.id, b.id, c.id, d.id])
    // Once its message has gone, a removal stays.
    await btn('Save ' + a.name).click()
    await btn('Dismiss notification').click()
    await btn('Save ' + b.name).click()
    await said('Removed ' + b.name)
    await btn('Undo').click()
    await rowOf(page, b).waitFor()
    assert.deepEqual(await stored(page), [b.id, c.id, d.id])
  })
  check('a private link that was cut off says so', {}, async ({ page, btn }) => {
    await ownClipboard(page.context())
    const ids = climbs.slice(0, 5).map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.evaluate(
      ([key, id]) => localStorage.setItem(key, JSON.stringify({ [id]: 'Bring the big pad' })),
      ['rockfolio:@BetaByJ:notes', ids[4]],
    )
    await page.goto(base + '?page=saved')
    await btn('Manage').click()
    await btn('My other device Private link with your Beta by J saves, notes and cruxes.').click()
    await page.locator('.toast').filter({ hasText: 'Link copied' }).waitFor()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    await page.evaluate(() => localStorage.removeItem('rockfolio:@BetaByJ'))
    const warning = page.getByRole('alert').filter({ hasText: 'Part of this link is missing' })
    let visit = 0
    // A change after the # alone would not load the page again.
    const open = (url) => page.goto(url.replace('?', '?visit=' + ++visit + '&'))
    await open(link)
    await page.getByRole('button', { name: /^Import all 5/ }).waitFor()
    assert.equal(await warning.count(), 0)
    await open(link.slice(0, -4))
    await warning.waitFor()
    await open(link.slice(0, link.indexOf(ids[2])))
    await warning.waitFor()
    await btn('Save all 2').waitFor()
    await open(link.slice(0, link.indexOf(ids[0]) + 4))
    await page.locator('.toast').filter({ hasText: 'That link has no climbs' }).waitFor()
    // Share sheets put a title before the link.
    await page.evaluate((text) => navigator.clipboard.writeText(text), 'My climbs on Rockfolio ' + link)
    await btn('Import').click()
    await page.getByRole('button', { name: /^Paste a link/ }).click()
    await page.getByRole('button', { name: /^Import all 5/ }).waitFor()
  })
  check('GPX says how many climbs have a place on the map', {}, async ({ page, btn }) => {
    const gems = portfolios.boulderinggems
    const placed = gems.find((c) => c.point)
    const board = gems.find((c) => !c.point)
    await page.goto(base + '?channel=boulderinggems')
    await page.evaluate(
      (ids) => localStorage.setItem('rockfolio:@BoulderingGems', JSON.stringify(ids)),
      [placed.id, board.id],
    )
    await page.goto(base + '?channel=boulderinggems&page=saved')
    await btn('Manage').click()
    await page.locator('summary', { hasText: 'Export' }).click()
    await btn('GPX · 1 of 2').waitFor()
  })
  check('a pin of several areas opens into more pins', touchPhone, async ({ page }) => {
    const pin = (name) =>
      page.locator('.pin').filter({ has: page.locator('.pin-label', { hasText: name }) })
    for (const channel of ['boulderinggems', 'jaredsartini', 'adistefano91']) {
      await page.goto(base + '?channel=' + channel)
      await page.locator('.row').first().waitFor()
      await pin(/^SoCal/)
        .first()
        .tap()
      await page.waitForURL(/place=SoCal/)
      await pin(/^SoCal$/).waitFor({ state: 'detached' })
      await page.locator('.pin').nth(1).waitFor()
      assert.equal(await page.locator('dialog.video').count(), 0, channel)
    }
  })
  check('the place and the filters stay on the way to another page', touchPhone, async ({ page }) => {
    const tab = (name) => page.locator('nav a', { hasText: name }).click()
    const heading = (text) => page.locator('.summary h1', { hasText: text }).waitFor()
    await page.goto(base + '?channel=betabyj&page=areas&grade=V4')
    await page.locator('.area').first().waitFor()
    const all = await page.locator('.area').count()
    const pin = page.locator('.pin').filter({ has: page.locator('.pin-label', { hasText: /^SoCal/ }) })
    await pin.first().click()
    await page.waitForURL(/place=SoCal/)
    await page.waitForFunction((all) => document.querySelectorAll('.area').length < all, all)
    const some = await page.locator('.area').count()
    assert.ok(some > 1)
    const address = () => new URL(page.url()).searchParams
    assert.equal(address().get('page'), 'areas')
    await tab('Explore')
    await page.locator('.row').first().waitFor()
    assert.equal(address().get('place'), 'SoCal')
    await tab('Areas')
    await page.waitForFunction((some) => document.querySelectorAll('.area').length === some, some)
    await tab('Compare')
    await heading(/pair/)
    assert.equal(address().get('grade'), 'V4')
    assert.equal(address().get('place'), null)
    await tab('Explore')
    await heading(/climb/)
    assert.equal(address().get('grade'), 'V4')
    // Saves are a list of their own.
    await tab('Saved')
    await page.waitForURL(/page=saved/)
    assert.equal(address().get('grade'), null)
  })
  check('focus goes on when its button leaves the map or the shortlist', {}, async ({ page, btn }) => {
    await page.goto(base)
    await page.evaluate(() =>
      localStorage.setItem('rockfolio:@BetaByJ:shortlist', '["Joshua Tree","Red Rock","Bishop"]'),
    )
    await page.goto(base + '?page=areas')
    const tray = page.locator('.shortlist-remove')
    await tray.nth(2).focus()
    await page.keyboard.press('Enter')
    await tray.nth(2).waitFor({ state: 'detached' })
    await page.locator('.shortlist-remove:nth-of-type(2):focus').waitFor()
    await page.evaluate(() =>
      localStorage.setItem('rockfolio:@BetaByJ:shortlist', '["Joshua Tree","Red Rock","Bishop"]'),
    )
    await page.reload()
    await btn('Compare areas').click()
    const columns = page.locator('.short-photo button')
    await columns.first().focus()
    await page.keyboard.press('Enter')
    await columns.nth(2).waitFor({ state: 'detached' })
    await page.locator('.short-photo button:focus').waitFor()
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    await btn('Zoom in').click()
    await btn('Search this area').focus()
    await page.keyboard.press('Enter')
    await btn('Search this area').waitFor({ state: 'detached' })
    await page.locator('.summary h1:focus').waitFor()
  })
  check('a full shortlist says why it takes no more', touchPhone, async ({ page, btn }) => {
    const four = ['Joshua Tree', 'Red Rock', 'Bishop', 'Tramway']
    await page.goto(base)
    await page.evaluate(
      (areas) => localStorage.setItem('rockfolio:@BetaByJ:shortlist', JSON.stringify(areas)),
      four,
    )
    await page.goto(base + '?page=areas')
    // It reads as disabled, which Playwright would wait on, but a finger still reaches it.
    await btn('Shortlist Squamish').tap({ force: true })
    await page.locator('.toast', { hasText: 'Remove one to add Squamish' }).waitFor()
    assert.equal(await page.locator('.shortlist-remove').count(), 4)
    await btn('Shortlist Bishop').tap()
    await page.locator('.shortlist-remove').nth(3).waitFor({ state: 'detached' })
    await btn('Shortlist Squamish').tap()
    await page.locator('.shortlist-remove[title*=Squamish]').waitFor()
  })
  check(
    'your location shows with the areas around it',
    { permissions: ['geolocation'], geolocation: { latitude: 32.95, longitude: -117.18 } },
    async ({ page, btn }) => {
      await page.goto(base + '?channel=jaredsartini&area=Mission+Gorge')
      await page.locator('.pin').first().waitFor()
      await btn('Show my location').click()
      await page.locator('.located').waitFor()
      await page.waitForFunction(() => {
        const map = document.querySelector('.map').getBoundingClientRect()
        const dot = document.querySelector('.me, .here')?.getBoundingClientRect()
        const shown = [...document.querySelectorAll('.pin')].some((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          const [a, b] = [x + width / 2, y + height / 2]
          return a > map.left && a < map.right && b > map.top && b < map.bottom
        })
        const centered = dot && Math.abs(dot.x + dot.width / 2 - (map.left + map.width / 2)) < 12
        return shown && centered
      })
    },
  )
  check('a note begun by accident takes its save back', {}, async ({ page }) => {
    const { id } = climbs[0]
    const note = page.getByRole('textbox', { name: 'Your note' })
    const marked = page.locator('.place-save .save.marked')
    const unmarked = page.locator('.place-save .save:not(.marked)')
    await page.goto(base + '#climb/' + id)
    await note.fill('x')
    await marked.waitFor()
    await note.fill('')
    await unmarked.waitFor()
    assert.deepEqual(await stored(page), [])
    // One saved by hand stays, also when that was after the note.
    await note.fill('Left hand first')
    await marked.click()
    await unmarked.click()
    await marked.waitFor()
    await note.fill('')
    await settled(page)
    assert.deepEqual(await stored(page), [id])
  })
  check('saving with the key is said aloud', {}, async ({ page }) => {
    await page.goto(base)
    await page.locator('.row').first().focus()
    const { name } = climbs[0]
    const said = (text) =>
      page.locator('.sr[role=status]').filter({ hasText: text }).waitFor({ state: 'attached' })
    await page.keyboard.press('s')
    await said('Saved ' + name)
    await page.keyboard.press('s')
    await said('Removed ' + name)
    assert.deepEqual(await stored(page), [])
  })
  check('a deleted crux comes back with Undo', {}, async ({ page, btn }) => {
    await page.route(/youtube/, standIn())
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Mark crux').click()
    await btn('Delete crux').waitFor()
    await page.getByRole('textbox', { name: 'Crux cue' }).fill('Left heel')
    const cues = () => page.evaluate(() => localStorage.getItem('rockfolio:@BetaByJ:cruxes'))
    const before = await cues()
    assert.match(before, /Left heel/)
    await btn('Delete crux').click()
    await page.locator('.crux-deleted button:focus').waitFor()
    assert.doesNotMatch(await cues(), /Left heel/)
    await page.keyboard.press('Enter')
    await page.locator('[data-crux]:focus', { hasText: 'Left heel' }).waitFor()
    assert.equal(await cues(), before)
    assert.equal(await page.locator('.crux-deleted').count(), 0)
  })
  check('notes written in another tab stay', {}, async ({ page, btn }) => {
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
  check('a link to another device survives a reload', {}, async ({ page, btn }) => {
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
  check('saves move by pasting a link', copied, async ({ page, btn }) => {
    const [a, b] = climbs
    const copy = (text) => page.evaluate((text) => navigator.clipboard.writeText(text), text)
    await page.goto(base + '?page=saved')
    const link = 'https://example.com/?channel=betabyj&page=saved&list=' + a.id + '.' + b.id
    // An older link with a send on it pastes as its saves.
    await copy(link + '&done=' + b.id + '#dates=20240501')
    await btn('Import').click()
    await btn(/^Paste a link/).click()
    await btn('Save all 2').click()
    await btn('My saved climbs').click()
    assert.ok(page.url().startsWith(base))
    assert.deepEqual(await stored(page), [a.id, b.id])
    assert.equal(await page.evaluate(() => localStorage.getItem('rockfolio:@BetaByJ:dates')), null)
    // Something else was copied, so it asks.
    await copy('Two pads')
    page.once('dialog', (dialog) => dialog.accept('not a link'))
    await btn('Manage').click()
    await page.locator('.moves summary', { hasText: 'Import' }).click()
    await btn(/^Paste a link/).click()
    await page.getByText('That link has no saves.').waitFor()
  })
  check(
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
  check('ticks come in from Mountain Project', {}, async ({ page, btn }) => {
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
    // Sends and flashes come in as saves, like the rest of the file.
    const added = '1 saved, 1 note. Jared Sartini: 1 saved'
    await toast.filter({ hasText: added }).waitFor()
    await page.getByRole('heading', { name: '1 saved climb' }).waitFor()
    assert.deepEqual(await stored(page, ':notes'), { [a.id]: 'Wet, but "dry enough"' })
    assert.equal(await page.evaluate(() => localStorage.getItem('rockfolio:@BetaByJ:sent')), null)
    const theirs = () => page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini')))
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
    assert.deepEqual(await stored(page), [a.id])
  })
  check('Safari’s visitors hear that it forgets', {}, async ({ page, btn }) => {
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
  check('a climb removed inside its video offers Undo after it', {}, async ({ page, btn, focused }) => {
    const [a, b, c] = climbs
    const marks = {
      '': [a.id, b.id, c.id],
      ':notes': { [a.id]: 'Left heel' },
      ':cruxes': { [a.videoId]: [{ id: 'one', start: 2, end: 6, cue: 'Toe in' }] },
    }
    const read = () =>
      page.evaluate(
        (keys) => keys.map((key) => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ' + key))),
        Object.keys(marks),
      )
    await page.goto(base)
    await page.evaluate((marks) => {
      for (const key in marks)
        localStorage.setItem('rockfolio:@BetaByJ' + key, JSON.stringify(marks[key]))
    }, marks)
    await page.goto(base + '?page=saved')
    const save = page.locator('dialog .place-save .save')
    const toast = page.locator('.toast')
    await rowOf(page, a).locator('.row').click()
    await save.click()
    assert.equal(await toast.count(), 0)
    await btn('Close video').click()
    await toast.filter({ hasText: 'Removed ' + a.name }).waitFor()
    await btn('Undo').click()
    await rowOf(page, a).locator('.noted', { hasText: 'Left heel' }).waitFor()
    const [saved, notes, cruxes] = await read()
    assert.deepEqual(saved.toSorted(), marks[''].toSorted())
    assert.deepEqual(notes, marks[':notes'])
    assert.deepEqual(cruxes, marks[':cruxes'])
    // Saving it again before closing leaves nothing to undo.
    await rowOf(page, a).locator('.row').click()
    await save.click()
    await save.click()
    await btn('Close video').click()
    await page.locator('dialog').waitFor({ state: 'detached' })
    await settled(page)
    assert.equal(await toast.count(), 0)
    // The keyboard lands on Undo, as it does after a row.
    await rowOf(page, b).locator('.row').focus()
    await page.keyboard.press('Enter')
    await save.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.locator('.toast button:focus').waitFor()
    assert.match(await focused(), />Undo</)
    await page.keyboard.press('Enter')
    await rowOf(page, b).waitFor()
    // Several at once come back together.
    await page.locator('.row').first().click()
    await save.click()
    await btn('Next climb').click()
    await save.click()
    await btn('Close video').click()
    await toast.filter({ hasText: 'Removed 2 climbs' }).waitFor()
    assert.equal(await page.locator('article').count(), 1)
    await btn('Undo').click()
    await page.locator('.row').nth(2).waitFor()
    assert.deepEqual((await read())[0].toSorted(), marks[''].toSorted())
  })
  check('a Saved search mentions saves on other channels', {}, async ({ page }) => {
    await page.goto(base)
    await page.evaluate(
      ([own, theirs]) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(own))
        localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify(theirs))
      },
      [climbs.slice(0, 2).map((c) => c.id), jared.slice(0, 4).map((c) => c.id)],
    )
    await page.goto(base + '?page=saved')
    const search = page.getByPlaceholder('Search saved climbs')
    await search.fill('private heel')
    const there = page.locator('.empty .elsewhere')
    await there.waitFor()
    assert.equal(await there.innerText(), '4 saved climbs on Jared Sartini')
    for (const href of await page.locator('a').evaluateAll((links) => links.map((a) => a.href)))
      assert.doesNotMatch(href, /private|heel/)
    await there.click()
    await page.waitForURL('**/?channel=jaredsartini&page=saved')
    await page.locator('.summary h1', { hasText: '4 saved climbs' }).waitFor()
    assert.equal(await page.getByRole('searchbox').inputValue(), '')
  })
  check('only saves in one area are sent as a day plan', {}, async ({ page, btn }) => {
    const from = (area, n) => catalog.filter((c) => c.area === area).slice(0, n)
    const picks = [...from('Bishop', 2), ...from('Joshua Tree', 2), ...from('Red Rock', 2)]
    await page.addInitScript(() => {
      navigator.share = undefined
      navigator.clipboard.writeText = async (text) => void (window.copied = text)
    })
    await page.goto(base)
    await store(
      page,
      picks.map((c) => c.id),
    )
    const send = async () => {
      await page.getByRole('button', { name: /^Share \d climbs/ }).click()
      await page.waitForFunction(() => window.copied)
      const { search, hash } = new URL(await page.evaluate(() => window.copied))
      return base + search + hash
    }
    await page.goto(base + '?page=saved')
    await page.locator('.sort .toggle').click()
    await btn('By area').click()
    await page.locator('.sort .toggle', { hasText: 'By area' }).waitFor()
    // The address keeps the older name, which links and bookmarks have.
    assert.match(page.url(), /sort=Walking\+order/)
    const far = await send()
    // Saves in one area are one walk, whether or not that area is open.
    await page.goto(base + '?page=saved&sort=Walking+order&q=Bishop')
    await page.locator('.sort .toggle', { hasText: 'Walking order' }).waitFor()
    await page.goto(base + '?page=saved&sort=Walking+order&area=Bishop')
    await page.locator('.sort .toggle', { hasText: 'Walking order' }).waitFor()
    const near = await send()
    await page.goto(far)
    await page.locator('.summary h1', { hasText: '6 shared climbs' }).waitFor()
    assert.equal(await page.locator('.shared-day').count(), 0)
    const headings = await page.locator('.stretch').allInnerTexts()
    assert.deepEqual(headings.map((text) => text.split('\n')[0].trim()).toSorted(), [
      'Bishop',
      'Joshua Tree',
      'Red Rock',
    ])
    await page.goto(near)
    await page.locator('h1', { hasText: 'Day plan · 2 climbs' }).waitFor()
    // Links sent before still open as the plans they were.
    await page.goto(base + '?page=saved&sort=Walking+order&list=' + picks.map((c) => c.id).join('.'))
    await page.locator('h1', { hasText: 'Day plan · 6 climbs' }).waitFor()
  })
  check('Undo stays within reach of the keyboard', {}, async ({ page, focused }) => {
    const ids = climbs.slice(0, 6).map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.goto(base + '?page=saved')
    const first = page.locator('.results article').first()
    const id = await first.getAttribute('data-id')
    await first.locator('.row').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    assert.match(await focused(), />Undo</)
    await page.waitForTimeout(7500)
    await page.keyboard.press('Enter')
    await page.locator('.row').nth(5).waitFor()
    // Back on the row that came back.
    await page.waitForFunction((id) => document.activeElement.closest('article')?.dataset.id === id, id)
    assert.match(await focused(), /^<a class="row"/)
  })
  check('Undo stays under the mouse', {}, async ({ page, btn, focused }) => {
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
  check('more climbs leave the keyboard at the first new one', {}, async ({ page, focused }) => {
    await page.goto(base)
    await page.locator('.row').nth(29).waitFor()
    await page.locator('.more').evaluate((button) => button.focus({ preventScroll: true }))
    await page.keyboard.press('Enter')
    await page.locator('.row').nth(30).waitFor()
    assert.ok((await focused()).includes('climb/' + climbs[30].id))
  })
  check('Next goes on from a climb that left the list', {}, async ({ page, btn }) => {
    const ids = climbs.slice(0, 5).map((c) => c.id)
    await page.goto(base)
    await store(page, ids)
    await page.goto(base + '?page=saved')
    await page.locator('.row strong').nth(4).waitFor()
    // A row out of sight has no inner text until it is drawn.
    const names = await page.locator('.row strong').allTextContents()
    const unsave = () => page.locator('dialog .place-save .save').click()
    await page.locator('.row').nth(2).click()
    await unsave()
    await btn('Next climb').click()
    assert.equal(await page.locator('dialog h1').innerText(), names[3])
    await unsave()
    await btn('Previous').click()
    assert.equal(await page.locator('dialog h1').innerText(), names[1])
  })
  check('saves on other channels outlast a lost list of climbs', {}, async ({ page }) => {
    const list = /virtual:catalog\/ids\.js/
    const theirs = page.getByRole('link', { name: '1 saved climb on Beta by J' })
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    await store(page, [climbs[0].id, 'not-yet-kno'])
    await page.route(list, (route) => route.abort())
    await page.goto(base + '?channel=jaredsartini&page=saved')
    await page.locator('.empty').waitFor()
    assert.equal(await theirs.count(), 0)
    assert.deepEqual(await stored(page), [climbs[0].id, 'not-yet-kno'])
    await page.unroute(list)
    await page.reload()
    await theirs.waitFor()
    // Without any saves, only a link to another channel's climb waits for the list.
    await page.evaluate(() => localStorage.clear())
    await page.goto(base + '?channel=betabyj#climb/' + jared[0].id)
    await page.locator('dialog.video').waitFor()
    assert.match(page.url(), /channel=jaredsartini/)
    // Nor is one lost that arrives in an open page before the list has.
    await page.evaluate(() => localStorage.clear())
    let arrive
    const arrived = new Promise((resolve) => (arrive = resolve))
    await page.route(list, async (route) => {
      await arrived
      await route.continue()
    })
    await page.goto(base + '?channel=betabyj')
    await page.locator('.row').first().waitFor()
    await page.evaluate((id) => (location.hash = '#climb/' + id), jared[0].id)
    await page.waitForFunction((id) => location.hash.endsWith(id), jared[0].id)
    arrive()
    await page.waitForURL(/channel=jaredsartini/)
    await page.locator('dialog.video').waitFor()
  })
  check('saves from a newer version survive', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, ['not-yet-kno'])
    await page.reload()
    await btn('Save ' + climbs[0].name).click()
    assert.deepEqual(await stored(page), [climbs[0].id, 'not-yet-kno'])
  })
  check('focus returns to the row, the menu and the results', {}, async ({ page, btn, focused }) => {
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
  })
  check('stepping through pairs keeps its button', {}, async ({ page }) => {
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
  check('a move repeats until the visitor goes elsewhere', {}, async ({ page, btn }) => {
    // A player with a clock of its own, in place of YouTube's.
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '#climb/' + climbs[0].id)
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
  check('Autoplay goes on when a video ends or starts over', {}, async ({ page, btn, focused }) => {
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
  })
  check('Space pauses the video and does not close it', {}, async ({ page }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base)
    await page.locator('.row').first().click()
    const video = page.locator('dialog.video')
    await video.waitFor()
    await page.keyboard.press('Space')
    await page.waitForFunction(() => window.fake?.state === 2)
    await page.keyboard.press('Space')
    await page.waitForFunction(() => window.fake.state === 1)
    // A focused button takes Space for itself.
    await page.locator('.place-save .save').focus()
    await page.keyboard.press('Space')
    await page.locator('.place-save .save.marked').waitFor()
    assert.equal(await page.evaluate(() => window.fake.state), 1)
    assert.ok(await video.isVisible())
  })
  check('a trip to Compare keeps the place and speed of the video', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const c = climbs.find((c) => otherBeta(c) && !c.start)
    await page.goto(base)
    await rowOf(page, c).or(page.locator('.row').first()).first().waitFor()
    await page.goto(base + '#climb/' + c.id)
    const frame = page.locator('dialog.video iframe')
    const slow = () => btn('Half speed').getAttribute('aria-pressed')
    await btn('Half speed').click()
    for (const back of [() => page.goBack(), () => btn('Close comparison').click()]) {
      await page.waitForFunction(() => window.fake?.rate === 0.5)
      await page.evaluate(() => window.fake.seekTo(40))
      await btn('Compare videos').click()
      await page.locator('dialog.comparison').waitFor()
      await back()
      await frame.waitFor()
      assert.match(await frame.getAttribute('src'), /&start=4\d/)
      assert.equal(await slow(), 'true')
    }
    // Opened again, it starts over.
    await page.keyboard.press('Escape')
    await frame.waitFor({ state: 'detached' })
    await page.goto(base + '?q=' + encodeURIComponent(c.name))
    await rowOf(page, c).locator('.row').click()
    await frame.waitFor()
    assert.doesNotMatch(await frame.getAttribute('src'), /&start=/)
    assert.equal(await slow(), 'false')
  })
  check('leaving a crux loop goes back to the speed before it', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const c = climbs[0]
    await page.goto(base)
    await page.evaluate(
      ([video, id]) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id]))
        const cruxes = { [video]: [{ id: 'heel', start: 5, end: 9, cue: 'Right heel' }] }
        localStorage.setItem('rockfolio:@BetaByJ:cruxes', JSON.stringify(cruxes))
      },
      [c.videoId, c.id],
    )
    await page.goto(base + '?q=#climb/' + c.id)
    const crux = page.locator('.crux-chip button', { hasText: 'Right heel' })
    for (const [rate, pressed] of [
      [0.5, 'true'],
      [1, 'false'],
    ]) {
      await btn('Half speed').click()
      await page.waitForFunction((rate) => window.fake?.rate === rate, rate)
      await crux.click()
      await btn('Exit loop').focus()
      await page.waitForFunction(() => window.fake.rate === 0.5)
      await page.keyboard.press('Enter')
      await btn('Exit loop').waitFor({ state: 'detached' })
      await page.waitForFunction((rate) => window.fake.rate === rate, rate)
      assert.equal(await btn('Half speed').getAttribute('aria-pressed'), pressed)
      assert.ok(await crux.evaluate((el) => el === document.activeElement))
    }
  })
  // One upload with five climbs: Aspen Wall, A Night at the Oscars, North Face and Aspen Arete after it.
  const aspen = 'BYTSy6PWGFA'
  const scouted = (page, ...keys) =>
    page.evaluate((keys) => {
      const choices = Object.fromEntries(keys.map((key) => [key, true]))
      localStorage.setItem('rockfolio:scout', JSON.stringify({ defaultOnly: false, choices }))
    }, keys)
  check('Autoplay leaves a shared upload without loading it again', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?channel=boulderinggems')
    await scouted(page, 'boulderinggems/' + aspen + '~5')
    await page.goto(base + '?channel=boulderinggems#climb/' + aspen + '~2')
    const frame = page.locator('dialog.video iframe')
    await frame.waitFor()
    const src = await frame.getAttribute('src')
    assert.match(src, /&end=62/)
    assert.match(await page.locator('.covered').innerText(), /^Study tools are hidden/)
    assert.equal(await btn('Half speed').count(), 0)
    await btn('Autoplay').click()
    await page.waitForFunction(() => window.fake)
    await frame.evaluate((el) => (el.same = true))
    const from = page.url()
    await page.evaluate(() => (window.fake.seekTo(59.9), (window.fake.state = 0)))
    await page.waitForFunction((from) => location.href !== from, from)
    const id = new URL(page.url()).hash.split('/')[1]
    assert.ok(!id.startsWith(aspen), id)
    await page.waitForFunction((id) => window.fake.video === id, id.split('~')[0])
    await settled(page)
    assert.equal(await frame.getAttribute('src'), src)
    assert.ok(await frame.evaluate((el) => el.same))
  })
  check('Autoplay goes on at normal speed after a comparison', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const c = climbs.find((c) => otherBeta(c) && !c.start)
    await page.goto(base + '#climb/' + c.id)
    await btn('Half speed').click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
    await btn('Compare videos').click()
    await btn('Close comparison').click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
    await btn('Autoplay').click()
    const from = page.url()
    await page.evaluate(() => (window.fake.seekTo(59.9), (window.fake.state = 0)))
    await page.waitForFunction((from) => location.href !== from, from)
    await btn('Half speed').waitFor()
    await settled(page)
    assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'false')
  })
  check('a shared crux stays at hand after its loop', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '#climb/9TWqTNhgS6k/crux/10/14')
    const chip = page.locator('.crux-chip button', { hasText: 'Shared crux · 0:10–0:14' })
    await btn('Exit loop').focus()
    assert.equal(await chip.count(), 0)
    await page.keyboard.press('Enter')
    await chip.waitFor()
    await chip.click()
    await btn('Exit loop').focus()
    // Moved elsewhere by the player's own controls, the loop ends by itself and focus stays near.
    await page.evaluate(() => window.fake.seekTo(40))
    await btn('Exit loop').waitFor({ state: 'detached' })
    assert.ok(await chip.evaluate((el) => el === document.activeElement))
    await btn('Compare videos').click()
    await page.locator('dialog.comparison').waitFor()
    await page.goBack()
    await chip.waitFor()
    await page.waitForFunction(() => window.fake?.seeks)
    await page.waitForTimeout(400)
    assert.equal(await btn('Exit loop').count(), 0)
    assert.match(await page.locator('dialog.video iframe').getAttribute('src'), /&start=4\d/)
  })
  check('a crux of another climb in the upload opens at the crux', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?channel=boulderinggems')
    await page.evaluate((video) => {
      const cruxes = { [video]: [{ id: 'heel', start: 80, end: 84, cue: 'Right heel' }] }
      localStorage.setItem('rockfolio:@BoulderingGems:cruxes', JSON.stringify(cruxes))
    }, aspen)
    await page.goto(base + '?channel=boulderinggems#climb/' + aspen + '~2')
    await page.locator('.crux-chip button', { hasText: 'A Night at the Oscars' }).click()
    await page.locator('dialog h1', { hasText: 'A Night at the Oscars' }).waitFor()
    assert.match(page.url(), /BYTSy6PWGFA~3\/crux\/80\/84$/)
    await btn('Exit loop').waitFor()
    await page.waitForFunction(() => window.fake.seeks.includes(80))
  })
  check('Escape leaves a crux cue and not the video', {}, async ({ page, btn }) => {
    const answer = Promise.withResolvers()
    await page.route(/iframe_api/, async (route) => {
      await answer.promise
      await standIn()(route)
    })
    await page.goto(base + '#climb/' + climbs[0].id)
    const editor = page.locator('.crux-editor')
    const leave = async () => {
      await editor.locator('input').first().focus()
      await page.keyboard.press('Escape')
      await editor.waitFor({ state: 'detached' })
      assert.equal(await page.locator('dialog.video').count(), 1)
    }
    await btn('Mark crux').click()
    await page.getByText('Getting video time').waitFor()
    await leave()
    // The time that comes after all doesn't bring the cue back.
    answer.resolve()
    await page.waitForFunction(() => window.fake)
    await page.waitForTimeout(300)
    assert.equal(await editor.count(), 0)
    assert.deepEqual(Object.keys(await stored(page, ':cruxes')), [])
    // With its time, the cue is saved, and Escape only closes its fields.
    await btn('Mark crux').click()
    await btn('start earlier by 0.5 seconds').waitFor()
    await leave()
    assert.equal(await page.locator('.crux-chip').count(), 1)
    await page.keyboard.press('Escape')
    await page.locator('dialog.video').waitFor({ state: 'detached' })
  })
  check('Hide beta covers a climb on every channel', {}, async ({ page, btn }) => {
    const other = base + '?channel=jaredsartini#climb/nNr9nGLYfiM'
    const still = page.locator('.scout-photo')
    await page.goto(base + '#climb/9TWqTNhgS6k')
    await btn('Hide beta').click()
    await still.waitFor()
    await page.waitForFunction(() => /jaredsartini\/nNr9nGLYfiM/.test(localStorage['rockfolio:scout']))
    await page.goto(other)
    await still.waitFor()
    assert.equal(await page.locator('iframe').count(), 0)
    await btn('Reveal beta').click()
    await btn('Show beta').click()
    await page.locator('dialog.video iframe').waitFor()
    await page.goto(base + '#climb/9TWqTNhgS6k')
    await page.locator('dialog.video iframe').waitFor()
    assert.equal(await still.count(), 0)
  })
  for (const [link, hash] of [
    ['a crux link', '#climb/9TWqTNhgS6k/crux/10/14'],
    ['a comparison link', '#compare/9TWqTNhgS6k'],
  ])
    check('Reveal opens just the climb from ' + link, {}, async (t) => {
      const { page, btn } = t
      await page.route(/iframe_api/, standIn())
      await page.goto(base)
      await scouted(page, 'betabyj/9TWqTNhgS6k')
      await page.goto(base + '?q=' + hash)
      await btn('Reveal beta').click()
      await btn('Show beta').click()
      await page.locator('dialog.video iframe').waitFor()
      await page.waitForTimeout(400)
      assert.equal(new URL(page.url()).hash, '#climb/9TWqTNhgS6k')
      assert.equal(await page.locator('iframe').count(), 1)
      assert.equal(await btn('Exit loop').count(), 0)
    })
  check(
    'a phone held sideways says only what fits about swiping',
    { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
    async ({ page, btn }) => {
      await page.goto(base + '#climb/' + climbs[1].id)
      await page.locator('.swipe-bar').waitFor()
      assert.ok(!(await btn('Dismiss swipe hint “Swipe here”').isVisible()))
      assert.ok(!(await page.locator('.swipe-bar').innerText()).includes('Next'))
      assert.ok(await btn('Next climb').isVisible())
    },
  )
  const friday = Date.parse('2026-12-18T19:00:00Z')
  const planDate = (page) => page.getByLabel('Plan date')
  /** Opens the checklist, reads or sets its date, and closes it. */
  async function dated(page, btn, choice) {
    if (choice) await planDate(page).selectOption(choice)
    const date = await planDate(page).inputValue()
    await btn('Done').click()
    await page.locator('dialog.departure').waitFor({ state: 'detached' })
    return date
  }
  check('the day of a trip holds from the comparison to the guide', {}, async ({ page, btn }) => {
    await page.clock.setFixedTime(new Date(friday))
    await page.route(service, weather({ from: friday }))
    const checks = page.locator('.area-guide .departure-button')
    await page.goto(base + '?page=areas&shortlist=tramway.joshua-tree')
    await page.locator('.short-name a', { hasText: 'Tramway' }).click()
    await openGuide(page)
    await checks.click()
    assert.equal(await dated(page, btn), '2026-12-19')
    // Chosen once, it is the day for that area, however its climbs are filtered.
    await checks.click()
    await dated(page, btn, '2026-12-20')
    await page.goto(base + '?area=Tramway&grade=V4')
    await openGuide(page)
    await checks.click()
    assert.equal(await dated(page, btn), '2026-12-20')
    // Once that has passed, the comparison is about the next weekend again.
    const tuesday = friday + 4 * 864e5
    await page.clock.setFixedTime(new Date(tuesday))
    await page.route(service, weather({ from: tuesday }))
    await page.goto(base + '?page=areas&shortlist=tramway.joshua-tree')
    await page.locator('.short-column').first().locator('.departure-button').click()
    assert.equal(await dated(page, btn), '2026-12-26')
  })
  check('a comparison without a forecast names the right weekend', {}, async ({ page }) => {
    await page.clock.setFixedTime(new Date(friday + 2 * 864e5))
    await page.route(service, (route) => route.abort())
    await page.goto(base + '?page=areas&shortlist=tramway.joshua-tree')
    await page.locator('.short-compare').waitFor()
    assert.match(await page.locator('.short-compare').innerText(), /next weekend[\s·,]*Dec 26–27/i)
  })
  check('removing the second area of a comparison can be undone', {}, async ({ page, btn }) => {
    for (const own of [true, false]) {
      await page.goto(base + '?page=areas')
      if (own) {
        for (const area of ['Tramway', 'Joshua Tree']) await btn('Shortlist ' + area).click()
        await btn('Compare areas').click()
      } else await page.goto(base + '?page=areas&shortlist=tramway.joshua-tree')
      const compare = page.locator('.short-compare')
      await compare.getByRole('button', { name: 'Remove Tramway from shortlist' }).click()
      await compare.waitFor({ state: 'detached' })
      await page.getByText('Removed Tramway').waitFor()
      await btn('Undo').click()
      if (own) await btn('Compare areas').click()
      await compare.waitFor()
      assert.equal(await compare.locator('.short-column').count(), 2)
      await btn('Close shortlist').click()
      await compare.waitFor({ state: 'detached' })
      await page.evaluate(() => localStorage.clear())
    }
  })
  check('a group circuit leads back to the guide as it was', {}, async ({ page, btn }) => {
    await page.goto(base + '?area=Joshua+Tree&grade=V4')
    await openGuide(page)
    const filtered = page.url()
    await btn('Plan for a group').click()
    const highest = page.getByLabel('Climber 1 maximum')
    await highest.selectOption('V5')
    await btn('Build circuit').click()
    await page.locator('.circuit li').first().waitFor()
    const built = page.url()
    // Back leaves the form for changing the group, not the circuit under it.
    await btn('Edit group').click()
    await highest.selectOption('V6')
    await page.goBack()
    await btn('Edit group').waitFor()
    assert.equal(page.url(), built)
    await btn('Edit group').click()
    await highest.selectOption('V4')
    await btn('Build circuit').click()
    await page.waitForFunction((built) => location.href !== built, built)
    await page.locator('.circuit li').first().waitFor()
    // Whoever planned it is reminded to share it. All of it can be saved, and taken back.
    await page.locator('.circuit .departure-button').click()
    const link = page.locator('dialog.departure li', { hasText: 'Plan link' })
    await link.getByText('Share the plan').waitFor()
    await btn('Done').click()
    await btn('Save all').click()
    await btn('Undo').click()
    await btn('Save all').waitFor()
    assert.deepEqual(await stored(page), [])
    await page.locator('.circuit-nav button', { hasText: 'Joshua Tree' }).click()
    await page.locator('.circuit').waitFor({ state: 'detached' })
    assert.equal(page.url(), filtered)
    await openGuide(page)
    await btn('Plan for a group').click()
    assert.equal(await highest.inputValue(), 'V4')
  })
  check('a partner has no plan link left to share, and sees its day', {}, async ({ page, btn }) => {
    await page.clock.setFixedTime(new Date(friday))
    await ownClipboard(page.context())
    await page.goto(base + '?circuit=V1~V3,V4~V5&area=Joshua+Tree&meet=3')
    await page.locator('.circuit .departure-button').click()
    const link = page.locator('dialog.departure li', { hasText: 'Plan link' })
    await link.getByText('Good to know').waitFor()
    assert.doesNotMatch(await page.locator('.departure-summary').innerText(), /Share the plan/)
    await planDate(page).selectOption('2026-12-19')
    await btn('Copy plan link · Sat, Dec 19').click()
    await link.getByText(/copied on this device/).waitFor()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(copied, /^Sat, Dec 19 · Meet at stop 3 · /)
  })
  check('a shared day plan keeps the order it was planned in', {}, async ({ page }) => {
    const area = catalog.filter((c) => c.area === 'Joshua Tree' && c.precise)
    const planned = planWalk(area.slice(0, 6), null).list
    const order = [...planned.slice(3), ...planned.slice(0, 3)].map((c) => c.id)
    await page.goto(base + '?page=saved&plan=1&sort=Walking+order&list=' + order.join('.'))
    const rows = page.locator('article[data-id]')
    await rows.nth(5).waitFor()
    assert.deepEqual(await rows.evaluateAll((all) => all.map((el) => el.dataset.id)), order)
    // Nothing about its drives comes before the climbs, which show each one where it is.
    assert.equal(await page.locator('.shared-day').count(), 0)
    await page.locator('.list-tools .prepare').waitFor()
  })
  check('a climb asked for by name is the first in the list', {}, async ({ page }) => {
    for (const [key, q] of [
      ['adistefano91', 'joe’s stone'],
      ['jaredsartini', 'rat poison'],
      ['boulderinggems', 'the fin'],
    ]) {
      await page.goto(base + '?channel=' + key + '&q=' + encodeURIComponent(q))
      await page.locator('article[data-id]').first().waitFor()
      const id = await page.locator('article[data-id]').first().getAttribute('data-id')
      const plain = (name) => name.toLowerCase().replace(/[’']/g, '')
      assert.equal(plain(portfolios[key].find((c) => c.id === id).name), plain(q))
    }
  })
  check('a comma in a search only separates its words', {}, async ({ page, btn }) => {
    const total = async (q) => {
      await page.goto(base + '?channel=jaredsartini&q=' + encodeURIComponent(q))
      return page.locator('aside h1').innerText()
    }
    const plain = await total('joshua tree v3')
    assert.match(plain, /^\d+ climbs$/)
    assert.equal(await total('joshua tree, v3'), plain)
    // Areas in the search of all channels take it as well.
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox').fill('joshua tree, ca')
    await page
      .getByRole('option', { name: /^Joshua Tree/ })
      .first()
      .waitFor()
  })
  check('other channels say when they haven’t been to the area', {}, async ({ page, btn }) => {
    await page.goto(base + '?channel=adistefano91&area=Yosemite%20Valley&q=v3')
    const lines = page.locator('.rescue .elsewhere')
    await lines.nth(3).waitFor()
    const texts = await lines.allInnerTexts()
    const outside = texts.map((text) => text.startsWith('Outside Yosemite Valley · '))
    assert.deepEqual(outside, [false, false, true, true], texts.join(' | '))
    // Choosing such a channel says why the area is gone.
    await page.goto(base + '?area=Squamish')
    await page.locator('.row').first().waitFor()
    await page.locator('.profile .toggle').click()
    await page
      .getByRole('link', { name: /Jared Sartini/ })
      .first()
      .click()
    await page.getByText('Jared Sartini has no climbs in that area.').waitFor()
  })
  check('a pin, map area or region goes along to another channel', {}, async ({ page }) => {
    const to = async (from, name) => {
      await page.goto(base + from)
      await page.locator('.row').first().waitFor()
      await page.locator('.profile .toggle').click()
      await page.getByRole('link', { name }).first().click()
      await page.waitForURL((url) => !url.search.includes('rockclimbingaddict11'))
    }
    const counted = async () => {
      await page.locator('.row').first().waitFor()
      return Number(
        (await page.locator('.summary h1').innerText()).match(/[\d,]+/)?.[0].replace(',', ''),
      )
    }
    const bailey = '?channel=rockclimbingaddict11&'
    const whole = portfolios.jaredsartini.length
    for (const query of ['place=Eastern+Sierra&level=6', 'map=-115.6,35.9,-115.3,36.3']) {
      await to(bailey + query, /Jared Sartini/)
      const count = await counted()
      assert.ok(count > 0 && count < whole, query + ': ' + count)
    }
    // Where that channel has nothing, it says so.
    await to(bailey + 'region=South+Africa', /Beta by J/)
    await page.getByText('Beta by J has no climbs in that area.').waitFor()
  })
  check('a tablet has room for fingers and no hints for a keyboard', tablet, async ({ page, btn }) => {
    const small = (selector) =>
      page.locator(selector).evaluateAll((all) =>
        all
          // Their size on the page. A window that is still growing open makes them look smaller.
          .filter((el) => el.offsetHeight && (el.offsetHeight < 44 || el.offsetWidth < 44))
          .map((el) => `${el.ariaLabel ?? el.textContent} ${el.offsetWidth}x${el.offsetHeight}`),
      )
    await page.goto(base + '#climb/' + climbs[0].id)
    await page.locator('dialog.video .study button').first().waitFor()
    assert.deepEqual(await small('dialog.video button'), [])
    await page.goto(base + '?page=saved')
    await btn('Explore climbs').waitFor()
    assert.deepEqual(await small('.empty button'), [])
    await page.keyboard.press('Control+k')
    await page.locator('dialog.palette').waitFor()
    assert.ok(!(await page.locator('.jump-help').isVisible()))
    assert.deepEqual(await small('.jump-field button'), [])
  })
  check('Show more climbs stays in sight by keyboard', {}, async ({ page }) => {
    await page.goto(base + '?channel=jaredsartini')
    const rows = page.locator('article[data-id]')
    await rows.nth(29).waitFor()
    const more = page.locator('button.more')
    await page.keyboard.press('Tab')
    await more.focus()
    await settled(page)
    const seen = () =>
      page.evaluate(() => {
        const { top, bottom } = document.activeElement.getBoundingClientRect()
        return top < innerHeight && bottom > 0
      })
    assert.ok(await seen())
    const count = await rows.count()
    await page.keyboard.press('Enter')
    await rows.nth(count).waitFor()
    await page.waitForFunction(() => document.activeElement.matches('.row'))
    assert.ok(await seen())
    assert.ok(await rows.nth(count).evaluate((el) => el.contains(document.activeElement)))
  })
  check('Compare opens again with the partner chosen before', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn())
    const c = climbs.find((c) => c.timed && allBeta(c).length > 1)
    const other = allBeta(c)[1].channel
    await page.goto(base + '#climb/' + c.id)
    const compare = page.locator('.compare-link')
    const chosen = page.locator('.partners [aria-pressed=true]')
    await compare.click()
    await page.locator('.partners button', { hasText: other.name }).click()
    await btn('Climb details').click()
    await compare.click()
    await chosen.waitFor()
    assert.equal((await chosen.innerText()).trim(), other.name)
    assert.match(page.url(), new RegExp('/' + other.key + '$'))
  })
  for (const [name, size] of [
    ['a desktop', desktop],
    ['a phone', touchPhone],
  ])
    check(
      'every Show me reaches what it shows on ' + name,
      { ...size, reducedMotion: 'reduce' },
      async ({ page, btn }) => {
        await page.route(/iframe_api/, standIn())
        const shown = ['Map tour', 'Weekend shortlist', 'Cruxes', 'Get ready offline', 'Smarter search']
        if (size === desktop) shown.push('Keyboard shortcuts')
        await page.goto(base)
        await page.locator('.row').first().waitFor()
        await page.evaluate(() => localStorage.setItem('rockfolio:welcome', '1'))
        for (const feature of shown) {
          await page.goto(base)
          await page.locator('.profile .toggle').click()
          await page.getByRole('button', { name: /^What’s new/ }).click()
          await btn('Show me ' + feature).click()
          await page.locator('.coach').waitFor()
          const target = page.locator('[aria-describedby="feature-tip"]')
          // Anything but the shortcuts, which are a list to read, is ready to press.
          if (feature !== 'Keyboard shortcuts')
            assert.ok(await target.evaluate((el) => el === document.activeElement), feature)
        }
      },
    )
  check(
    'new units keep the order, the forecast and the focus',
    { permissions: ['geolocation'], geolocation: { latitude: 32.95, longitude: -117.18 } },
    async ({ page, btn }) => {
      const wet = { temperature_2m_max: 50, precipitation_sum: 0.5, wind_speed_10m_max: 30 }
      await page.route(service, weather({ day: () => wet }))
      await page.goto(base + '?area=Bishop')
      await openGuide(page)
      await page.locator('.week li').first().waitFor()
      assert.match(await page.locator('.fell').innerText(), /^1\.5 in /)
      await page.goto(base)
      await page.locator('.sort .toggle').click()
      await btn('Nearest').click()
      await page.locator('.sort .toggle', { hasText: 'Nearest' }).waitFor()
      const first = await page.locator('article').first().getAttribute('data-id')
      // No signal from here on.
      await page.route(service, (route) => route.abort())
      await page.locator('.profile .toggle').click()
      await btn('Use kilometers and °C').click()
      await page.locator('.toast', { hasText: 'Showing kilometers and °C' }).waitFor()
      assert.ok(
        await page.locator('.profile .toggle').evaluate((el) => el === document.activeElement),
        'The focus is lost',
      )
      await page.locator('.sort .toggle', { hasText: 'Nearest' }).waitFor()
      assert.equal(await page.locator('article').first().getAttribute('data-id'), first)
      assert.match(await page.locator('article .place').first().innerText(), /\d (km|m)$/)
      await page.goto(base + '?area=Bishop')
      await openGuide(page)
      await page.locator('.week li').first().waitFor()
      assert.match(await page.locator('.fell').innerText(), /^38 mm /)
      assert.equal(await page.locator('.week strong').first().innerText(), '10°')
    },
  )
  for (const [locale, title, rise] of [
    ['en-GB', '19–20 Dec', /^Sunrise \d?\d:\d\d, sunset 16:/],
    ['de-DE', 'Dec 19–20', /^Sunrise \d?\d:\d\d, sunset 16:/],
    ['en-US', 'Dec 19–20', /^Sunrise \d:\d\d\sAM, sunset 4:/],
  ])
    check('dates and times suit ' + locale, { locale }, async ({ page }) => {
      const from = Date.parse('2026-12-16T12:00:00Z')
      await page.clock.setFixedTime(new Date(from))
      await page.route(service, weather({ from }))
      await page.goto(base + '?page=areas')
      await page.locator('#best-heading', { hasText: 'this weekend, ' + title }).waitFor()
      await page.goto(base + '?area=Bishop')
      await openGuide(page)
      assert.match(await page.getByText(/^Sunrise/).innerText(), rise)
    })
  check('Hide beta says what it does, and can be undone', {}, async ({ page, btn }) => {
    const paired = climbs.filter((c) => otherBeta(c))
    await page.goto(base + '?page=compare')
    const row = rowOf(page, paired[0])
    await row.waitFor()
    await page.locator('.profile .toggle').click()
    await page.getByRole('button', { name: /^Hide beta by default Hide videos until/ }).click()
    await row.getByText('Beta hidden').waitFor()
    await btn('Undo').click()
    await row.getByText('Beta hidden').waitFor({ state: 'detached' })
  })
  check('letters typed while the search loads go into it', {}, async ({ page }) => {
    const gate = Promise.withResolvers()
    await page.route(/Palette\.tsx/, async (route) => {
      await gate.promise
      await route.continue()
    })
    await page.goto(base)
    await page.locator('.row').first().focus()
    await page.keyboard.press('Control+k')
    await page.keyboard.type('spirals')
    gate.resolve()
    const box = page.getByRole('combobox')
    await box.waitFor()
    assert.equal(await box.inputValue(), 'spirals')
    assert.deepEqual(await stored(page), [])
    // The next letter goes after them.
    await page.keyboard.type('x')
    assert.equal(await box.inputValue(), 'spiralsx')
  })
  for (const [width, height] of [
    [844, 390],
    [683, 384],
  ])
    check(
      'the channel menu shows its settings at ' + width + 'x' + height,
      { viewport: { width, height } },
      async ({ page, btn }) => {
        await page.goto(base + '?page=saved')
        await page.locator('.profile .toggle').click()
        const last = await page.locator('.profile .popover > *').last().boundingBox()
        assert.ok(last.y + last.height <= height, 'The last setting ends at ' + (last.y + last.height))
        // Over a page already in use, About is closed rather than started from.
        await page.getByRole('button', { name: 'About Rockfolio' }).click()
        await page.getByRole('button', { name: /^Keep exploring You’re on/ }).click()
        await page.locator('.welcome').waitFor({ state: 'detached' })
        assert.match(page.url(), /page=saved/)
      },
    )
  check(
    'Compare’s controls keep apart in large text on a small phone',
    { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true },
    async ({ page, btn }) => {
      await page.route(/iframe_api/, standIn())
      await page.goto(base + '?page=compare')
      await page.locator('.row').first().click()
      await page.locator('.transport button:enabled', { hasText: 'Set starts' }).waitFor()
      await doubleText(page)
      await settled(page)
      const spills = await page
        .locator('.transport > *')
        .evaluateAll((all) =>
          all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText),
        )
      assert.deepEqual(spills, [])
      const bar = await page.locator('.transport').boundingBox()
      assert.ok(bar.height <= 320, 'The controls take ' + bar.height)
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
    },
  )
  checkKeeping(check, base, standIn)
  checkWatching(check, base, standIn)
  checkWeekend(check, base)
  checkIphone(check, base)
  checkMapUse(check, base)
  check('a study control answers before the player does', {}, async ({ page, btn }) => {
    const held = Promise.withResolvers()
    await page.route(/iframe_api/, async (route) => {
      await held.promise
      await standIn()(route)
    })
    await page.goto(base + '#climb/' + climbs[0].id)
    await page.locator('[aria-pressed=false]', { hasText: 'Half speed' }).click()
    await page.locator('[aria-pressed=true]', { hasText: 'Half speed' }).waitFor()
    await page.locator('[aria-pressed=false]', { hasText: 'Repeat last 5 s' }).click()
    await page.locator('[aria-pressed=true]', { hasText: 'Repeat last 5 s' }).waitFor()
    assert.equal(await page.evaluate(() => window.fake), undefined)
    held.resolve()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
    await btn('Repeat 0:15–0:21').waitFor()
  })
  check('a late answer leaves the next video alone', {}, async ({ page, btn }) => {
    await page.route(/iframe_api/, standIn(800))
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Half speed').click()
    await btn('Next climb').click()
    await page.waitForFunction(() => window.YT)
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => window.fake), undefined)
    await btn('Half speed').click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
  })
  check('folded study moves stay folded', {}, async ({ page, btn }) => {
    const toggle = btn('Study moves')
    const open = () => toggle.getAttribute('aria-expanded')
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Mark crux').waitFor()
    assert.equal(await open(), 'true')
    await toggle.click()
    await btn('Next climb').click()
    await page.waitForFunction((id) => !location.hash.includes(id), climbs[0].id)
    assert.equal(await open(), 'false')
    assert.equal(await btn('Mark crux').count(), 0)
    await toggle.click()
    await btn('Next climb').click()
    await btn('Mark crux').waitFor()
  })
  check('an empty Saved page has nothing to search or sort', {}, async ({ page, btn }) => {
    await page.goto(base + '?page=saved')
    await page.getByText('Save your next climb').waitFor()
    const tools = page.locator('.filters, .summary .toggle')
    assert.equal(await tools.count(), 0)
    // The count stays a heading that can be read and focused, but only one title shows.
    await page.getByRole('heading', { level: 1, name: '0 saved climbs' }).waitFor()
    assert.ok((await page.locator('.summary').boundingBox()).height <= 1)
    await page.keyboard.press('/')
    await page.locator('dialog[open] input').waitFor()
    await page.keyboard.press('Escape')
    await btn('Explore climbs').click()
    for (const i of [0, 1]) await page.locator('article .save').nth(i).click()
    await page.goto(base + '?page=saved')
    await page.locator('.row').nth(1).waitFor()
    assert.ok((await tools.count()) >= 2)
  })
  for (const size of [desktop, touchPhone])
    check(
      'closing a random climb goes to its row at ' + size.viewport.width,
      size,
      async ({ page, btn }) => {
        await page.goto(base)
        await page.locator('.row').first().waitFor()
        if (size === desktop) await page.locator('.random').click()
        else {
          await page.getByRole('searchbox').tap()
          await btn('All channels').tap()
          await page.locator('.palette input').fill('random')
          await page.getByRole('option', { name: /Random climb/ }).tap()
        }
        await page.locator('dialog.video').waitFor()
        const id = decodeURIComponent(new URL(page.url()).hash.split('/')[1])
        await btn('Close video').click()
        await page.waitForFunction((id) => {
          const row = document.activeElement?.closest('article')
          const box = row?.getBoundingClientRect()
          const list = document.querySelector('.results').getBoundingClientRect()
          return row?.dataset.id === id && box.top >= list.top - 1 && box.top < innerHeight
        }, id)
      },
    )
  check('a link to something that is gone says so', {}, async ({ page }) => {
    const toast = page.locator('.toast')
    for (const [address, news] of [
      ['#climb/nope1234567', /climb isn’t here/],
      ['#compare/nope1234567', /climb isn’t here/],
      ['?area=Atlantis', /no climbs in that area/],
    ]) {
      await page.goto(base + address)
      // A change after the # alone doesn't load the page again.
      await page.reload()
      await toast.filter({ hasText: news }).waitFor()
    }
    for (const address of ['?area=Tramway', '#climb/' + climbs[0].id]) {
      await page.goto(base + address)
      // A change after the # alone doesn't load the page again.
      await page.reload()
      await page.locator('.row').first().waitFor({ state: 'attached' })
      await settled(page)
      assert.equal(await toast.count(), 0)
    }
  })
  check('a route grade stays on a channel without routes', {}, async ({ page }) => {
    await page.goto(base + '?channel=betabyj&grade=5.10a')
    await page.locator('aside h1', { hasText: /^0 climbs|^No / }).waitFor()
    await page.getByRole('button', { name: /^Grade: 5\.10a/ }).waitFor()
    await page.getByRole('button', { name: /^Any grade/ }).click()
    await page.locator('.row').first().waitFor()
  })
  check(
    'the Regions menu ends above the list and shows that it goes on',
    touchPhone,
    async ({ page }) => {
      for (const height of [915, 844, 820, 740, 730, 664]) {
        await page.setViewportSize({ width: 390, height })
        await page.goto(base + '?channel=jaredsartini')
        await page.locator('.row').first().waitFor()
        await page.locator('.region-btn').tap()
        const { over, cut } = await page.locator('.region .popover').evaluate((menu) => {
          const end = menu.getBoundingClientRect().bottom
          const rows = [...menu.querySelectorAll('button')].map((row) => row.getBoundingClientRect())
          return {
            over: end - document.querySelector('aside').getBoundingClientRect().top,
            cut: rows.at(-1).bottom <= end || rows.some((r) => r.top < end - 12 && r.bottom > end + 12),
          }
        })
        assert.ok(over <= 0 && cut, height + ': ' + over + ', ' + cut)
      }
    },
  )
  check('menus and keys work where a pressed button gets no focus', {}, async ({ page, btn }) => {
    await page.addInitScript(safariFocus)
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    for (const name of ['More filters', 'Regions', 'Map options']) {
      const toggle = btn(name)
      const open = (state) => page.locator(`button[aria-expanded="${state}"]`).and(toggle).waitFor()
      await toggle.click()
      await open(true)
      await page.keyboard.press('Escape')
      await open(false)
      await toggle.click()
      await open(true)
      await toggle.click()
      await open(false)
      await toggle.click()
      await open(true)
      await page.locator('aside h1').click()
      await open(false)
    }
    // A choice still counts, after opening with the keyboard as well.
    await btn('More filters').focus()
    await page.keyboard.press('Enter')
    await btn('Boulder').click()
    await page.waitForFunction(() => /type=Boulder/.test(location.search))
    await btn('Regions').focus()
    await page.keyboard.press('Enter')
    await page.locator('.region .popover button').nth(1).click()
    await page.locator('.region .popover').waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.querySelector('.region-btn').ariaLabel)

    await page.locator('.row').first().click()
    const name = await page.locator('dialog h1').innerText()
    await page.locator('dialog .place-save .save').click()
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction((name) => document.querySelector('dialog h1').innerText !== name, name)
  })
  check('a silent player says so', {}, async ({ page, btn }) => {
    await page.goto(base + '#climb/' + climbs[0].id)
    await btn('Half speed').click()
    await page.locator('.study [role=status]').waitFor()
    assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'false')
  })
  check('dragging out of the video leaves it open', {}, async ({ page }) => {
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
  check(
    'the whole picture shows on a phone held sideways',
    { viewport: { width: 844, height: 390 } },
    async ({ page }) => {
      await page.goto(base + '#climb/' + climbs[0].id)
      const { y, height } = await page.locator('dialog iframe').boundingBox()
      assert.ok(y >= 0 && y + height <= 390, y + ' ' + height)
    },
  )
  check(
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
  check('forecasts keep up with the day and the country', { locale: 'en-GB' }, async ({ page }) => {
    const requests = []
    await page.route(service, weather({ from: Date.parse('2026-12-18'), asked: requests }))
    await page.clock.install({ time: new Date('2026-12-18T10:00:00Z') })
    await page.goto(base + '?page=areas')
    await page.locator('.weekend').first().waitFor()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].get('temperature_unit'), 'celsius')
    assert.equal(requests[0].get('wind_speed_unit'), 'mph')
    assert.equal(requests[0].get('precipitation_unit'), 'mm')
    await page.clock.setSystemTime(new Date('2026-12-20T10:00:00Z'))
    const again = page.waitForRequest(service)
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await again
  })
  check(
    'a forecast arrives with the signal, and its days turn over at midnight',
    {},
    async ({ page }) => {
      await page.route(service, weather({ from: Date.parse('2026-12-18') }))
      await page.clock.install({ time: new Date('2026-12-18T23:30:00Z') })
      await page.goto(base)
      await page.locator('.row').first().waitFor()
      await page.context().setOffline(true)
      await page.locator('nav a').filter({ hasText: 'Areas' }).click()
      await page.getByText('Based on a typical December').waitFor()
      await page.context().setOffline(false)
      await page.locator('.weekend').first().waitFor()
      await page.locator('.area', { hasText: 'Bishop' }).first().click()
      await openGuide(page)
      const first = () => page.locator('.area-guide').innerText()
      await page.getByText('Today', { exact: true }).waitFor()
      assert.match(await first(), /Today[\s\S]*\bSat\b[\s\S]*\bSun\b/)
      await page.clock.setSystemTime(new Date('2026-12-19T00:20:00Z'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await page.waitForFunction(() =>
        /Today\s+(?:\S+\s+){0,12}?Sun\b/.test(
          document.querySelector('.area-guide').innerText.split('Sat')[0],
        ),
      )
    },
  )
  check('a failed forecast says so, and only once it has failed', {}, async ({ page }) => {
    const asked = Promise.withResolvers()
    let reply = Promise.withResolvers()
    const from = Date.parse('2026-12-16T12:00:00Z')
    await page.clock.setFixedTime(new Date(from))
    await page.route(service, async (route) => {
      asked.resolve()
      await reply.promise
      await route.abort()
    })
    const typical = page.locator('.best-bets').getByText('Based on a typical December')
    const missing = page.locator('.area-guide').getByText('Forecast unavailable')
    await page.goto(base + '?page=areas')
    await page.locator('.bet-coming').first().waitFor()
    await asked.promise
    await settled(page)
    assert.equal(await typical.count(), 0)
    reply.resolve()
    await typical.waitFor()
    await page.locator('.area', { hasText: 'Bishop' }).first().click()
    await openGuide(page)
    await missing.waitFor()
    // Explore needs no forecast. Back asks again, and nothing has failed until that answer is in.
    await page.locator('nav a').filter({ hasText: 'Explore' }).click()
    await page.locator('.area-guide').waitFor({ state: 'detached' })
    reply = Promise.withResolvers()
    const again = page.waitForRequest(service)
    await page.goBack()
    await openGuide(page)
    await again
    await settled(page)
    assert.equal(await missing.count(), 0)
    reply.resolve()
    await missing.waitFor()
    assert.match(
      await page.locator('.no-forecast').innerText(),
      /Typical December: highs near \d+°, \d+% wet days/,
    )
    // Boards have no weather to miss.
    await page.goto(base + '?area=MoonBoard')
    await openGuide(page)
    await settled(page)
    assert.equal(await missing.count(), 0)
    // An older forecast still shows, with its age, instead of a typical month.
    await page.route(service, weather({ from }))
    await page.goto(base + '?area=Bishop')
    await openGuide(page)
    await page.locator('.week li').first().waitFor()
    await page.clock.setFixedTime(new Date(from + 864e5))
    await page.route(service, (route) => route.abort())
    await page.reload()
    await openGuide(page)
    await page.locator('.credit-weather', { hasText: 'Last updated Wednesday' }).waitFor()
    assert.equal(await missing.count(), 0)
    await page.goto(base + '?page=areas')
    await page.locator('.best-bets', { hasText: 'Forecast from Wednesday' }).waitFor()
    assert.equal(await typical.count(), 0)
  })
  check('rain on sandstone comes with a warning', {}, async ({ page }) => {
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
    await page.locator('.guide-notice', { hasText: /ain on sandstone/ }).waitFor()
    await openGuide(page)
    assert.match(await fell.innerText(), /^0\.6 in of rain or snow in the last 3 days\. Wet sandstone/)
    await page.goto(base + '?area=Joshua+Tree')
    await openGuide(page)
    assert.match(await fell.innerText(), /in the last 3 days\.$/)
    assert.equal(await page.locator('.guide-notice', { hasText: 'rain' }).count(), 0)
  })
  check('search stays in the area and can leave it', {}, async ({ page, btn, focused }) => {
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
  check('filters follow the climber', {}, async ({ page, btn }) => {
    await page.goto(base + '?area=Tramway&grade=V3-V5')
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
  check(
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
  check('a climb shows among its neighbors, and Back returns to it', {}, async ({ page }) => {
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
    // The rest of the rows are drawn after the first screenful.
    const tramway = climbs.filter((o) => o.area === 'Tramway').length
    await page
      .locator('.row')
      .nth(tramway - 1)
      .waitFor()
    assert.equal(await page.locator('.row').count(), tramway)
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
  check('the credits of a slow map stay off the list', phone, async ({ page, btn }) => {
    await page.route(/openfreemap|elevation-tiles/, () => {})
    await page.goto(base)
    const credit = page.locator('.maplibregl-ctrl-attrib-inner')
    await credit.waitFor()
    await btn('Toggle climb list').click()
    await btn('Show map').waitFor()
    assert.ok(!(await credit.isVisible()))
  })
  check('a shared video loads before the list', {}, async ({ page, btn }) => {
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
  /** Opens a comparison of two players with clocks of their own, as long as their videos. */
  async function comparing(page, hash) {
    await page.route(/iframe_api/, standIn())
    await page.goto(base + hash)
    await connected(page)
  }
  /** The players, once the last change has brought its own. */
  async function connected(page) {
    await page.locator('dialog.comparison .start-pair:enabled').waitFor()
    const [, id] = new URL(page.url()).hash.split('/')
    const c = climbs.find((c) => c.id === id)
    const seconds = Object.fromEntries(
      [c, ...allBeta(c).map((o) => o.climb)].map((c) => [c.videoId, c.seconds]),
    )
    await page.evaluate((seconds) => {
      for (const p of feeds) p.length = seconds[p.video]
    }, seconds)
  }
  const values = (page, key) => page.evaluate((key) => feeds.map((p) => p[key]), key)
  const times = (page) => page.evaluate(() => feeds.map((p) => p.getCurrentTime()))
  /** Moves each video by its own controls. */
  const scrub = (page, at) => page.evaluate((at) => feeds.forEach((p, i) => p.seekTo(at[i])), at)
  const play = { PLAYING: 1, PAUSED: 2, ENDED: 0 }
  const until = (page, states) =>
    page.waitForFunction((states) => feeds.every((p, i) => p.state === states[i]), states)
  const near = (a, b, by, what) => assert.ok(Math.abs(a - b) < by, what + ': ' + a + ', not ' + b)
  /** Steps back until the video that ended has something to show again, however long this has taken. */
  async function rejoin(page, btn, state) {
    for (let i = 0; i < 15 && (await values(page, 'state'))[0] !== state; i++)
      await btn('Back 2 s').click()
  }
  // NightCrawler is 31 seconds on this channel and 82 on the other.
  const uneven = climbs.find((c) => c.id === 'VeIUhXWscTo')
  check('the longer video of a comparison plays to its end', {}, async ({ page, btn }) => {
    const { PLAYING, PAUSED, ENDED } = play
    const long = allBeta(uneven)[0].climb.seconds
    await comparing(page, '#compare/' + uneven.id + '/1/3')
    await btn('Play both').click()
    await until(page, [PLAYING, PLAYING])
    await scrub(page, [30.6, 32.6])
    await until(page, [ENDED, PLAYING])
    // Everything that works on both leaves the one that ended alone.
    await btn('Half speed').click()
    assert.equal((await values(page, 'rate'))[1], 0.5)
    await btn('Half speed').click()
    const before = await values(page, 'seeks')
    await btn('Pause both').click()
    await until(page, [ENDED, PAUSED])
    await btn('Play both').click()
    await until(page, [ENDED, PLAYING])
    assert.deepEqual(await values(page, 'seeks'), before)
    await btn('Pause both').click()
    const [, paused] = await times(page)
    await btn('Forward 2 s').click()
    await btn('Forward 2 s').click()
    near((await times(page))[1], paused + 4, 0.01, 'the longer one goes on alone')
    assert.deepEqual(await values(page, 'state'), [ENDED, PAUSED])
    // Back where both have something to show, they are as far apart as they were.
    await rejoin(page, btn, PAUSED)
    assert.deepEqual(await values(page, 'state'), [PAUSED, PAUSED])
    const [a, b] = await times(page)
    near(b - a, 2, 0.5, 'still in step')
    // The last five seconds can have only one video in them.
    await scrub(page, [30.9, 32.9])
    await btn('Play both').click()
    await until(page, [ENDED, PLAYING])
    await page.evaluate(() => feeds[1].seekTo(60))
    await btn('Repeat last 5 s').click()
    near((await times(page))[1], 55, 0.5, 'the start of the loop')
    await page.waitForTimeout(1500)
    near((await times(page))[1], 56.5, 0.7, 'the loop runs on')
    await page.evaluate(() => feeds[1].seekTo(60.1))
    await page.waitForFunction(() => feeds[1].getCurrentTime() < 57)
    assert.deepEqual(await values(page, 'state'), [ENDED, PLAYING])
    await btn('Repeat last 5 s').click()
    // Both play again only once neither has anything left.
    await page.evaluate((to) => feeds[1].seekTo(to), long - 0.2)
    await until(page, [ENDED, ENDED])
    await btn('Play both').click()
    await until(page, [PLAYING, PLAYING])
    const again = await times(page)
    near(again[0], 1, 0.5, 'this channel’s start')
    near(again[1], 3, 0.5, 'the other channel’s start')
  })
  for (const loops of [undefined, 'ENDED', 'PAUSED'])
    check('its own replay plays the shorter video again, ' + loops, {}, async ({ page, btn }) => {
      const { PLAYING, ENDED } = play
      const over = loops ? play[loops] : ENDED
      await comparing(page, '#compare/' + uneven.id + '/1/3')
      if (loops) await page.evaluate((held) => feeds.forEach((p) => (p.loops = { held })), over)
      await btn('Play both').click()
      await scrub(page, [30.6, 32.6])
      await until(page, [over, PLAYING])
      await page.waitForTimeout(500)
      await page.evaluate(() => feeds[0].change(1, 0))
      await page.waitForTimeout(1500)
      assert.deepEqual(await values(page, 'state'), [PLAYING, PLAYING])
      near((await times(page))[0], 1.5, 0.5, 'it plays on from its beginning')
    })
  for (const held of ['ENDED', 'PAUSED'])
    check('a Short that YouTube starts over stays at its end, ' + held, {}, async ({ page, btn }) => {
      const { PLAYING } = play
      const ENDED = play[held]
      await comparing(page, '#compare/' + uneven.id + '/1/3')
      await page.evaluate((held) => feeds.forEach((p) => (p.loops = { held })), ENDED)
      await btn('Play both').click()
      await scrub(page, [30.5, 32.5])
      await until(page, [ENDED, PLAYING])
      await btn('Pause both').click()
      await btn('Play both').click()
      await page.waitForTimeout(300)
      assert.deepEqual(await values(page, 'state'), [ENDED, PLAYING])
      // It joins in again where it has something to show.
      await rejoin(page, btn, PLAYING)
      assert.deepEqual(await values(page, 'state'), [PLAYING, PLAYING])
      const [a, b] = await times(page)
      near(b - a, 2, 0.5, 'still in step')
      await scrub(page, [30.5, 32.5])
      await until(page, [ENDED, PLAYING])
      await page.evaluate(() => feeds[1].seekTo(feeds[1].length - 0.4))
      await until(page, [ENDED, ENDED])
      await btn('Play both').click()
      await page.waitForTimeout(300)
      assert.deepEqual(await values(page, 'state'), [PLAYING, PLAYING])
      const again = await times(page)
      near(again[0], 1.4, 0.4, 'this channel’s start')
      near(again[1], 3.4, 0.4, 'the other channel’s start')
    })
  check('stepping back goes on past the starts', {}, async ({ page, btn }) => {
    await comparing(page, '#compare/' + uneven.id)
    await btn('Play both').click()
    await btn('Pause both').click()
    await scrub(page, [5, 8])
    await btn('Set starts').click()
    assert.deepEqual(await times(page), [5, 8])
    await btn('Back 2 s').click()
    assert.deepEqual(await times(page), [3, 6])
    await btn('Back 0.1 seconds').click()
    assert.deepEqual(
      (await times(page)).map((t) => t.toFixed(1)),
      ['2.9', '5.9'],
    )
    // The first to reach its beginning holds both.
    await btn('Back 2 s').click()
    await btn('Back 2 s').click()
    const [a, b] = await times(page)
    assert.equal(a, 0)
    near(b, 3, 0.001, 'still in step')
    await btn('Replay').click()
    const replayed = await times(page)
    near(replayed[0], 5, 0.5, 'Replay keeps the start')
  })
  /** Climbs that several other channels filmed. */
  const crowd = catalog.filter((c) => allBeta(c).length > 1)
  check('the speed goes along to a comparison and through its partners', {}, async ({ page, btn }) => {
    const slow = async (what) => {
      await connected(page)
      assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'true', what)
      assert.deepEqual(await values(page, 'rate'), [0.5, 0.5], what)
    }
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?page=compare')
    await page.goto(base + '#climb/' + crowd[0].id)
    await btn('Half speed').click()
    await page.waitForFunction(() => window.fake?.rate === 0.5)
    await page.locator('.compare-link').click()
    await slow('from the video')
    await page.locator('.partners button[aria-pressed=false]').first().click()
    await slow('with another partner')
    const was = page.url()
    await btn('Next pair').click()
    await page.waitForFunction((was) => location.href !== was, was)
    await slow('with the next pair')
    // Opened from a list, a comparison starts at normal speed.
    await page.goto(base + '#compare')
    await page.reload()
    await page.locator('.row').first().click()
    await connected(page)
    assert.equal(await btn('Half speed').getAttribute('aria-pressed'), 'false')
  })
  check('starts that are set come back as they were', {}, async ({ page, btn }) => {
    await comparing(page, '#compare/' + uneven.id)
    await btn('Play both').click()
    await btn('Pause both').click()
    await scrub(page, [5, 8])
    await btn('Set starts').click()
    await btn('Hide starts').click()
    await scrub(page, [7, 10])
    await btn('Edit starts').click()
    assert.deepEqual(await page.locator('.alignment small').allTextContents(), ['0:05', '0:08'])
    assert.match(page.url(), /\/5\/8$/)
    await btn('Reset').click()
    await btn('Hide starts').click()
    await btn('Set starts').waitFor()
  })
  check('a new partner still to be lined up shows its start', {}, async ({ page, btn }) => {
    await comparing(page, '#compare/' + crowd[0].id)
    await btn('Play both').click()
    await btn('Pause both').click()
    await scrub(page, [5, 8])
    await btn('Set starts').click()
    await btn('Hide starts').click()
    await page.locator('.partners button[aria-pressed=false]').first().click()
    await connected(page)
    assert.equal(await page.locator('.alignment').count(), 2)
    assert.equal(await page.locator('.alignment small').first().textContent(), '0:05')
  })
  for (const [width, height] of [
    [1366, 768],
    [820, 1180],
    [390, 844],
    [360, 640],
  ])
    check(
      'a wide video beside an upright one fits at ' + width,
      { viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 },
      async ({ page, btn }) => {
        const mixed = (wideFirst) =>
          climbs.find(
            (c) => otherBeta(c) && !c.short === wideFirst && !otherBeta(c).climb.short !== wideFirst,
          )
        for (const wideFirst of [true, false]) {
          const c = mixed(wideFirst)
          await comparing(page, '?q=' + c.id + '#compare/' + c.id)
          await page.evaluate(() => document.fonts.ready)
          const measure = () =>
            page.evaluate(() => {
              const box = (el) => el.getBoundingClientRect()
              const bar = box(document.querySelector('.transport'))
              return {
                frames: [...document.querySelectorAll('.angle iframe')].map((el) => {
                  const { width, height, bottom } = box(el)
                  return { width, height, over: bottom > bar.top + 0.5 }
                }),
                cut: [...document.querySelectorAll('.alignment')].some((el) =>
                  [...el.children].some((child) => box(child).right > box(el).right + 1),
                ),
              }
            })
          const { frames } = await measure()
          const [wide, tall] = wideFirst ? frames : frames.toReversed()
          assert.ok(!wide.over && !tall.over, JSON.stringify(frames))
          assert.ok(tall.height >= 119, JSON.stringify(frames))
          if (width > 650) assert.ok(wide.width > tall.width * 1.3, JSON.stringify(frames))
          else if (height >= 700) {
            assert.ok(Math.abs(wide.height - (wide.width * 9) / 16) < 2, JSON.stringify(frames))
            assert.ok(tall.height > wide.height * 1.2, JSON.stringify(frames))
          }
          await btn('Set starts').click()
          await page.locator('.alignment').nth(1).waitFor()
          const out = await measure()
          assert.ok(!out.cut && out.frames.every((f) => !f.over && f.height >= 119), JSON.stringify(out))
        }
      },
    )
  check(
    'a phone held sideways gives the videos the room of the channels',
    { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
    async ({ page, btn }) => {
      const long = crowd.toSorted((a, b) => b.name.length - a.name.length)[0]
      for (const c of [crowd[0], long]) {
        await comparing(page, '?q=' + c.id + '#compare/' + c.id)
        const heights = await page
          .locator('.angle iframe')
          .evaluateAll((all) => all.map((el) => el.offsetHeight))
        assert.ok(Math.min(...heights) > 205, c.name + ' ' + heights)
        for (const control of await page
          .locator('.copy-pair, .dismiss, .partners button:first-child')
          .all())
          await control.click({ trial: true })
      }
    },
  )
  check('matching a move keeps the videos of a slow player', {}, async ({ page, btn }) => {
    const held = Promise.withResolvers()
    await page.route(/youtube-nocookie/, (route) =>
      route.fulfill({ contentType: 'text/html', body: '' }),
    )
    await page.route(/iframe_api/, async (route) => {
      await held.promise
      await standIn()(route)
    })
    // The wait for an answer is 10 seconds.
    await page.addInitScript(() => {
      const wait = window.setTimeout
      window.setTimeout = (run, ms, ...rest) => wait(run, ms === 10000 ? 300 : ms, ...rest)
    })
    const c = climbs.find(otherBeta)
    await page.goto(base)
    await page.evaluate(
      ([id, video, start]) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id]))
        const cue = { id: 'heel', start: start + 4, end: start + 8, cue: 'Heel' }
        localStorage.setItem('rockfolio:@BetaByJ:cruxes', JSON.stringify({ [video]: [cue] }))
      },
      [c.id, c.videoId, c.start],
    )
    await page.goto(base + '?q=#climb/' + c.id)
    await page.locator('.crux-chip button').first().click()
    await page.getByRole('button', { name: /^Edit crux/ }).click()
    await btn('Pair this move').click()
    const pair = page.locator('.move-pair')
    await pair.getByText('can’t be controlled together').waitFor()
    assert.equal(await pair.locator('iframe.loaded').count(), 2)
    assert.equal(await pair.locator('.pair-poster').count(), 0)
    // It recovers by itself once the player answers.
    held.resolve()
    await btn('Use last 4 s').waitFor()
    assert.equal(await btn('Try again').count(), 0)
  })
  check('lined-up starts stay with their pair', {}, async ({ page, btn }) => {
    const dialog = page.locator('dialog.comparison')
    const tail = () => new URL(page.url()).hash.split('/').slice(2).join('/')
    const starts = () => dialog.locator('.alignment small').allTextContents()
    const own = async (at, what) => {
      await connected(page)
      assert.deepEqual([tail(), await starts()], [at, ['0:05', '0:08']], what)
    }
    await page.route(/iframe_api/, standIn())
    await page.goto(base + '?q=NightCrawler#compare')
    const row = rowOf(page, uneven).locator('.row')
    await row.click()
    await connected(page)
    assert.equal(tail(), '')
    await btn('Play both').click()
    await btn('Pause both').click()
    await scrub(page, [5, 8])
    await btn('Set starts').click()
    await own('5/8', 'set')
    await btn('Climb details').click()
    await page.locator('.compare-link').click()
    await own('5/8', 'after Climb details')
    await btn('Close comparison').click()
    await btn('Close video').click()
    await page.locator('dialog').waitFor({ state: 'detached' })
    await row.click()
    await own('5/8', 'opened again')
    const [first, second] = allBeta(uneven).map((o) => o.channel)
    await dialog.locator('.partners button', { hasText: second.name }).click()
    await connected(page)
    assert.equal(tail(), '5/0/' + second.key)
    await dialog.locator('.partners button', { hasText: first.name }).click()
    await own('5/8/' + first.key, 'after the other partner')
    // The address keeps them through a reload, and they are known from then on.
    await page.reload()
    await own('5/8/' + first.key, 'after a reload')
    await btn('Climb details').click()
    await page.locator('.compare-link').click()
    await own('5/8', 'after a reload and Climb details')
    // A link has starts of its own.
    await page.evaluate((hash) => (location.hash = hash), '#climb/' + uneven.id)
    await page.locator('dialog.video').waitFor()
    await page.evaluate((hash) => (location.hash = hash), '#compare/' + uneven.id + '/2/4')
    await connected(page)
    assert.deepEqual([tail(), await starts()], ['2/4', ['0:02', '0:04']])
    await page.goBack()
    await page.locator('dialog.video').waitFor()
    await page.goForward()
    await connected(page)
    assert.deepEqual([tail(), await starts()], ['2/4', ['0:02', '0:04']])
    await btn('Reset').click()
    assert.equal(tail(), '')
    await btn('Climb details').click()
    await page.locator('.compare-link').click()
    await connected(page)
    assert.equal(tail(), '')
  })
  check('lined-up starts survive a look at the next pair', {}, async ({ page, btn }) => {
    await comparing(page, '#compare/' + uneven.id + '/5/8')
    await btn('Next pair').click()
    await page.waitForFunction((id) => !location.hash.includes(id), uneven.id)
    assert.equal(new URL(page.url()).hash.split('/').length, 2)
    await btn('Previous').click()
    await page.waitForFunction((id) => location.hash === '#compare/' + id + '/5/8', uneven.id)
    assert.equal(await page.locator('.alignment').count(), 2)
  })
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [720, 450],
  ])
    check(
      'a comparison says how to line up at ' + width + 'x' + height,
      { viewport: { width, height }, hasTouch: width < 400, isMobile: width < 400 },
      async ({ page, btn }) => {
        await page.route(/iframe_api/, standIn())
        // Two partners, then one, then a name that takes two lines.
        for (const id of [uneven.id, '8mhLiVyk0Xs', 'alvPbtkEo2M']) {
          // Only a new document has frames of its own.
          await page.goto(base + '#compare/' + id)
          await page.reload()
          await connected(page)
          await page.evaluate(() => document.fonts.ready)
          const covered = () =>
            page.evaluate(() => {
              const box = (el) => el.getBoundingClientRect()
              const bar = box(document.querySelector('.transport'))
              const hint = document.querySelector('.hint')
              const told = innerWidth < 500 && /Scrub/.test(hint.innerText) ? [hint] : []
              const over = [...document.querySelectorAll('.dismiss, .angle iframe'), ...told]
                .filter((el) => box(el).top < 0 || box(el).bottom > bar.top + 0.5)
                .map((el) => (el.className || el.title) + ' ' + box(el).bottom + ' > ' + bar.top)
              return bar.bottom > innerHeight ? [...over, 'controls'] : over
            })
          assert.deepEqual(await covered(), [], id)
          const heights = await page
            .locator('.angle iframe')
            .evaluateAll((all) => all.map((el) => el.offsetHeight))
          assert.ok(
            heights.every((h) => h >= 120),
            id + ' ' + heights,
          )
          await btn('Set starts').click()
          await page.locator('.hint', { hasText: 'Reset' }).waitFor()
          assert.deepEqual(await covered(), [], id + ' with starts')
        }
      },
    )
  check('a comparison that fails lets the list load', {}, async ({ page }) => {
    await page.goto(base + '#compare/' + climbs.find(otherBeta).id)
    await page.locator('.row').first().waitFor({ state: 'attached' })
    await page.locator('dialog').waitFor()
  })
  for (const size of [desktop, touchPhone, { viewport: { width: 720, height: 450 } }])
    check(
      'a comparison without shared controls at ' + size.viewport.width,
      size,
      async ({ page, btn }) => {
        const dialog = page.locator('dialog.comparison')
        await page.route(/embed/, (route) => route.fulfill({ contentType: 'text/html', body: 'Player' }))
        await page.goto(base + '#compare/' + climbs.find(otherBeta).id)
        await btn('Try again').waitFor()
        // Nothing that can't be used is left, and both videos stay.
        assert.equal(
          await dialog.locator(':is(.transport, .alignment) :is(button, select):visible').count(),
          0,
        )
        assert.equal(await dialog.locator('iframe:visible').count(), 2)
        const { y, height } = await btn('Try again').boundingBox()
        assert.ok(height >= 44 && y + height <= size.viewport.height, y + ' ' + height)
        await page.route(/iframe_api/, (route) =>
          route.fulfill({
            contentType: 'text/javascript',
            body: `window.YT = { PlayerState: {}, Player: class {
            constructor(frame, { events }) {
              if (!frame.isConnected) throw Error('A frame that is gone')
              setTimeout(() => events.onReady({ target: this }))
            }
            mute() {} destroy() {}
          } }; window.onYouTubeIframeAPIReady()`,
          }),
        )
        await btn('Try again').focus()
        await page.keyboard.press('Enter')
        await dialog.locator('.start-pair:enabled').waitFor()
        assert.equal(await btn('Try again').count(), 0)
        // Focus stays in the dialog, so that its shortcuts work at once.
        assert.ok(await dialog.evaluate((el) => el === document.activeElement))
      },
    )
  check('the app opens on the channel used last', {}, async ({ page }) => {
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
    await page.getByRole('link', { name: '1 saved climb on Beta by J' }).click()
    await rowOf(page, climbs[0]).waitFor()
    // An address that could be anyone's says whose it is.
    await page.goto(base + '?channel=betabyj')
    await page.locator('.row').first().waitFor()
    await page.goto(base)
    await page.locator('nav a', { hasText: 'Saved' }).click()
    assert.match(page.url(), /channel=betabyj&page=saved/)
  })
  check('the visitor can change units', { locale: 'en-GB' }, async ({ page, btn }) => {
    await page.goto(base + '?area=Bishop')
    const height = page.locator('.guide-info small')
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
  check('the list returns to a climb far down', {}, async ({ page, btn, focused }) => {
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
  for (const [name, size] of [
    ['a desktop', desktop],
    ['a phone', touchPhone],
  ])
    check('a climb someone sent stays in the list on ' + name, size, async ({ page, btn, focused }) => {
      const order = jared.toSorted(sorts.Featured)
      const sent = order[806]
      const row = rowOf(page, sent)
      /** Whether its row shows, at rest. */
      const shows = () =>
        page.waitForFunction((id) => {
          const row = document.querySelector('.results article[data-id="' + id + '"]')
          const list = document.querySelector('.results')?.getBoundingClientRect()
          const { top, bottom } = row?.getBoundingClientRect() ?? {}
          return !!list && top >= list.top - 1 && top < innerHeight && bottom > list.top
        }, sent.id)
      const kept = () => page.waitForFunction(() => history.state?.place)
      const link = base + '?channel=jaredsartini#climb/' + sent.id
      await page.goto(link)
      await page.locator('dialog.video').waitFor()
      await btn('Close video').click()
      await shows()
      await page.waitForFunction(
        (id) => document.activeElement.closest('article')?.dataset.id === id,
        sent.id,
      )
      assert.ok((await focused()).includes('climb/' + sent.id))
      // All the rows before it would hold up a phone.
      assert.ok((await page.locator('.results article').count()) <= 100)
      await kept()
      await page.reload()
      await shows()
      const drawn = await page.locator('.results article').count()
      assert.ok(drawn <= 100, drawn + ' rows are drawn after Reload')
      // Rows above it are drawn on the way up, in their order, and nothing moves meanwhile.
      await page.goto(link.replace('#', '&again#'))
      await btn('Close video').click()
      await shows()
      await kept()
      const jumps = await page.evaluate(async () => {
        const list = document.querySelector('.results')
        const frame = () => new Promise(requestAnimationFrame)
        const jumps = []
        for (let i = 0; i < 25; i++) {
          const top = list.getBoundingClientRect().top
          const row = [...list.querySelectorAll('article')].find(
            (row) => row.getBoundingClientRect().bottom > top,
          )
          const before = row.getBoundingClientRect().top
          list.scrollBy(0, -200)
          await frame()
          await frame()
          jumps.push(Math.abs(row.getBoundingClientRect().top - before - 200))
        }
        return jumps
      })
      assert.ok(Math.max(...jumps) < 30, 'The list jumps: ' + jumps)
      const ids = await page
        .locator('.results article')
        .evaluateAll((rows) => rows.map((row) => row.dataset.id))
      const at = order.findIndex((c) => c.id === ids[0])
      assert.ok(at < 786, 'No rows above were drawn')
      assert.deepEqual(
        ids,
        order.slice(at, at + ids.length).map((c) => c.id),
      )
      // So does a jump to the very top.
      await page.locator('.results').evaluate((el) => el.scrollTo(0, 0))
      await rowOf(page, order[0]).waitFor()
      assert.equal(await page.locator('.results article').first().getAttribute('data-id'), order[0].id)
      // A list without the climb stays where it is.
      await page.goto(base + '?channel=jaredsartini&grade=V0#climb/' + sent.id)
      await btn('Close video').click()
      await page.locator('.row').first().waitFor()
      await settled(page)
      assert.equal(await row.count(), 0)
      assert.equal(await page.locator('.results').evaluate((el) => el.scrollTop), 0)
    })
  check('a climb found in All channels stays in the list', {}, async ({ page, btn }) => {
    const order = jared.toSorted(sorts.Featured)
    const sent = order[806]
    const shown = () =>
      page.waitForFunction((id) => document.activeElement.closest('article')?.dataset.id === id, sent.id)
    const find = async () => {
      await page.locator('.row').first().waitFor()
      await page.keyboard.press('Control+k')
      await page.getByPlaceholder('Search all channels').fill(sent.name)
      await page.getByRole('option').filter({ hasText: sent.name }).first().click()
      await page.locator('dialog.video').waitFor()
    }
    await page.goto(base + '?channel=jaredsartini')
    await find()
    await btn('Close video').click()
    await shown()
    // Back leaves the list where it was.
    await page.goto(base + '?channel=jaredsartini&page=explore')
    await find()
    await page.goBack()
    await page.locator('dialog').waitFor({ state: 'detached' })
    await settled(page)
    assert.equal(await page.locator('.results').evaluate((el) => el.scrollTop), 0)
  })
  for (const [name, size, full] of [
    ['a desktop', { viewport: { width: 1440, height: 900 } }],
    ['the half-open sheet', { ...phone, isMobile: true }],
    ['the full list', { ...phone, isMobile: true }, true],
  ])
    check('Back and Reload keep the place in ' + name, size, async ({ page, btn }) => {
      const results = page.locator('.results')
      const nav = (label) => page.locator('nav a', { hasText: label }).click()
      const top = () => results.evaluate((el) => el.scrollTop)
      /** The climb or area at the top edge, and its distance from that edge. */
      const place = () =>
        results.evaluate((el) => {
          const { top } = el.getBoundingClientRect()
          const item = [...el.querySelectorAll('article[data-id], [data-area]')].find(
            (item) => item.getBoundingClientRect().bottom > top,
          )
          return [item.dataset.id ?? item.dataset.area, item.getBoundingClientRect().top - top]
        })
      const expand = async () => {
        if (full && !(await page.locator('main.full-list').count())) await page.locator('.grip').click()
      }
      const scroll = async (to) => {
        await expand()
        // More rows are drawn on the way down, and rows coming into sight take their real height.
        await page.waitForFunction((to) => {
          const el = document.querySelector('.results')
          if (el.scrollTop < to - 1) el.scrollTo(0, to)
          return el.scrollTop >= to - 1 && document.querySelectorAll('.row, .area').length
        }, to)
        return rested()
      }
      /** The place once the history has it. */
      const rested = async () => {
        const at = await still()
        await page.waitForFunction(
          ([id, offset]) =>
            history.state?.place?.id === id && Math.abs(history.state.place.offset - offset) <= 1,
          at,
        )
        return at
      }
      /** The place once it stays the same for a number of frames. */
      const still = async () => {
        let last,
          same = 0
        while (same < 5) {
          const next = await place()
          same = JSON.stringify(next) === JSON.stringify(last) ? same + 1 : 0
          last = next
          await page.evaluate(() => new Promise(requestAnimationFrame))
        }
        return last
      }
      const back = async ([id, offset], what) => {
        await page
          .waitForFunction(
            ([id, offset]) => {
              const list = document.querySelector('.results')
              const item = list?.querySelector(`article[data-id="${id}"], [data-area="${id}"]`)
              if (!item) return false
              const at = item.getBoundingClientRect().top - list.getBoundingClientRect().top
              return Math.abs(at - offset) <= 2
            },
            [id, offset],
          )
          .catch(() => {})
        const first = await still()
        // Between two rows, a fraction of a pixel decides which is the first. Measure the one that was.
        const now = await results.evaluate((el, id) => {
          const item = el.querySelector(`article[data-id="${id}"], [data-area="${id}"]`)
          return item && item.getBoundingClientRect().top - el.getBoundingClientRect().top
        }, id)
        assert.ok(
          now !== null && Math.abs(now - offset) <= 2,
          `${what}: ${id} is at ${now} instead of ${offset}, under ${first}`,
        )
        assert.equal(await page.locator('main.full-list').count(), full ? 1 : 0, what + ': list size')
      }
      await page.goto(base + '?channel=jaredsartini')
      await page.locator('.row').nth(29).waitFor({ state: 'attached' })
      for (const to of ['Areas', 'Saved']) {
        const before = await scroll(4000)
        await nav(to)
        await page
          .locator(to === 'Areas' ? '.area' : '.empty')
          .first()
          .waitFor()
        assert.equal(await top(), 0, to + ' opens at its top')
        await page.goBack()
        await back(before, 'Back from ' + to)
      }
      let before = await scroll(5000)
      // Nothing is written while the list moves, however long that takes.
      await page.evaluate(() => {
        window.writes = 0
        const replace = history.replaceState.bind(history)
        history.replaceState = (...args) => (window.writes++, replace(...args))
      })
      for (let i = 0; i < 30; i++)
        await results.evaluate((el) => {
          el.scrollBy(0, 4)
          return new Promise(requestAnimationFrame)
        })
      assert.ok((await page.evaluate(() => window.writes)) <= 2)
      before = await rested()
      await page.reload()
      await back(before, 'Reload')
      // With a video open, the list behind it comes back as well.
      await page.locator(`article[data-id="${before[0]}"] + article .row`).evaluate((row) => row.click())
      await page.locator('dialog.video').waitFor()
      await page.reload()
      await btn('Close video').click()
      await page.locator('dialog').waitFor({ state: 'detached' })
      await back(before, 'Reload under a video')
      // A new order, a filter or a search starts at the top, also after one has been kept.
      await page.locator('.sort .toggle').click()
      await btn('Newest').click()
      await page.waitForFunction(() => document.querySelector('.results').scrollTop === 0)
      await scroll(2000)
      await page.getByRole('searchbox').fill('V4')
      await page.waitForFunction(() => document.querySelector('.results').scrollTop === 0)
      await page.goto(base + '?channel=jaredsartini&page=areas')
      await page.locator('.area .weekend').first().waitFor()
      before = await scroll(3000)
      await page.locator(`[data-area="${before[0]}"] + [data-area] .area`).evaluate((a) => a.click())
      await page.locator('.row').first().waitFor()
      assert.equal(await top(), 0, 'An area opens at its top')
      await page.goBack()
      await back(before, 'Back from an area')
      // The forecast arrives later and makes the cards above taller.
      await page.reload()
      await page.locator('.area .weekend').first().waitFor({ state: 'attached' })
      await back(before, 'Reload of Areas')
    })
  for (const size of [desktop, phone])
    check(
      'a comparison returns to the video it came from at ' + size.viewport.width,
      size,
      async ({ page, btn, focused }) => {
        const pair = climbs.filter((c) => otherBeta(c) && c.timed)
        const [c] = pair
        const video = page.locator('dialog.video')
        const comparison = page.locator('dialog.comparison')
        const compare = async () => {
          await page.locator('.compare-link').click()
          await comparison.waitFor()
        }
        const returned = async () => {
          await video.waitFor()
          assert.match(page.url(), new RegExp('#climb/' + c.id + '$'))
          assert.equal(await page.getByLabel('Your note').inputValue(), 'Left heel')
        }
        await page.goto(base)
        await rowOf(page, c).locator('.row').click()
        await page.getByLabel('Your note').fill('Left heel')
        await compare()
        await btn('Close comparison').click()
        await returned()
        assert.match(await focused(), /compare-link/)
        await page.goForward()
        await comparison.waitFor()
        await page.goBack()
        await returned()
        // Another pair on the way changes neither what is below nor the way back to it.
        await compare()
        await page.keyboard.press('Shift+ArrowRight')
        await page.waitForFunction((id) => !location.hash.includes(id), c.id)
        await page.keyboard.press('Escape')
        await returned()
        // The video's own page is not listed twice.
        await compare()
        await btn('Climb details').click()
        await returned()
        await page.keyboard.press('Escape')
        await page.locator('dialog').waitFor({ state: 'detached' })
        // The address follows once the browser has gone back.
        const listed = () => page.waitForFunction(() => !location.hash)
        await listed()
        assert.ok((await focused()).includes('climb/' + c.id))
        // From the list, both ways lead back to the list.
        for (const leave of [() => btn('Close comparison').click(), () => page.goBack()]) {
          await rowOf(page, c).locator('.compare-row').click()
          await comparison.waitFor()
          await leave()
          await page.locator('dialog').waitFor({ state: 'detached' })
          await listed()
        }
        // A link to a comparison has no video below it.
        await page.goto(base + '#compare/' + c.id)
        await page.reload()
        await comparison.waitFor()
        await btn('Close comparison').click()
        await page.locator('dialog').waitFor({ state: 'detached' })
        // A linked video does, and closes into the list afterwards.
        await page.goto(base + '#climb/' + c.id)
        await page.reload()
        await compare()
        await page.reload()
        await comparison.waitFor()
        await btn('Close comparison').click()
        await returned()
        await btn('Close video').click()
        await page.locator('dialog').waitFor({ state: 'detached' })
      },
    )
  const trees = climbs.filter((c) => c.area === 'Joshua Tree' && parkingNear(c))
  const day = '?page=saved&sort=Walking+order&area=Joshua+Tree'
  check('each page keeps its own order in the address', {}, async ({ page, btn }) => {
    await page.goto(base)
    const bishop = climbs.filter((c) => c.area === 'Bishop').slice(0, 2)
    await store(page, [trees[0].id, ...bishop.map((c) => c.id)])
    await page.evaluate(
      (cruxes) => localStorage.setItem('rockfolio:@BetaByJ:cruxes', JSON.stringify(cruxes)),
      { [trees[0].videoId]: [{ id: 'heel', start: 4, end: 8, cue: 'Heel' }] },
    )
    const order = async (name) => {
      await page.locator('.sort .toggle').click()
      await btn(name).click()
    }
    await page.goto(base + '?page=saved')
    await order('Most cruxes')
    await page.reload()
    await page.locator('.sort .toggle', { hasText: 'Most cruxes' }).waitFor()
    await page.locator('nav a', { hasText: 'Areas' }).click()
    assert.doesNotMatch(page.url(), /sort/)
    await order('Most saved')
    await page.locator('.area').first().click()
    assert.doesNotMatch(page.url(), /sort/)
    await page.goBack()
    await page.locator('.sort .toggle', { hasText: 'Most saved' }).waitFor()
    assert.match(await page.locator('.area').first().innerText(), /^Bishop/)
  })
  check('a climb taken off by mistake comes back', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [trees[0].id])
    const settled = async () => {
      await page.locator('.pin').waitFor()
      await page.waitForFunction(() => !document.querySelector('[data-moving]'))
    }
    await page.goto(base + day)
    await settled()
    await btn('Save ' + trees[0].name).click()
    await page.locator('.row').waitFor({ state: 'detached' })
    await btn('Undo').click()
    await page.locator('.row').waitFor()
    assert.deepEqual(await stored(page), [trees[0].id])
    // With nothing left saved, the map shows the whole area instead of leaving it.
    await settled()
    await btn('Save ' + trees[0].name).click()
    await page.locator('.row').waitFor({ state: 'detached' })
    await page.waitForFunction(() => !document.querySelector('[data-moving]'))
    await btn('Zoom in').click()
    await page.waitForFunction(() => !document.querySelector('[data-moving]'))
    await btn('Search this area').click()
    await page.waitForURL(/[?&]map=/)
    const [west, south, east, north] = new URL(page.url()).searchParams.get('map').split(',').map(Number)
    const [lng, lat] = trees[0].point
    assert.ok(east - west < 1 && Math.abs((west + east) / 2 - lng) < 0.5, west + ' to ' + east)
    assert.ok(Math.abs((south + north) / 2 - lat) < 0.5, south + ' to ' + north)
    // With no area open, it doesn't move at all.
    await store(page, [trees[0].id])
    await page.goto(base + '?page=saved')
    await settled()
    await btn('Save ' + trees[0].name).click()
    await page.locator('.row').waitFor({ state: 'detached' })
    await page.waitForTimeout(300)
    assert.equal(await page.locator('[data-moving]').count(), 0)
  })
  check('a grade without climbs can end a range', {}, async ({ page, btn }) => {
    await page.goto(base + '?area=Bishop')
    await btn('Grade').click()
    const grades = page.getByRole('group', { name: 'Boulder grades' })
    await grades.getByRole('button', { name: 'V3, 0 climbs' }).click()
    await grades.getByRole('button', { name: /^V5, [1-9]/ }).click()
    await page.waitForURL(/grade=V3-V5/)
    assert.ok(await page.locator('.row').count())
    // Regions only show where choosing one changes the list.
    const regions = page.locator('.region-btn')
    for (const [to, count] of [
      ['', 1],
      ['?page=areas', 1],
      ['?page=saved', 0],
      ['#compare', 0],
    ]) {
      await page.goto(base + to)
      await page.locator('.map-tools').waitFor()
      assert.equal(await regions.count(), count, to)
    }
  })
  check('a plan names the parking for each drive', {}, async ({ page, btn }) => {
    const far = trees.map((c) => c.point[1])
    const ends = [far.indexOf(Math.min(...far)), far.indexOf(Math.max(...far))].map((i) => trees[i])
    await page.goto(base)
    await store(
      page,
      ends.map((c) => c.id),
    )
    await page.goto(base + day)
    await openGuide(page)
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
  check('a sign on the map says what it is', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [trees[0].id])
    await page.goto(base + day)
    await page.locator('.row').first().waitFor()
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
    await btn('Save ' + trees[0].name).click()
    await card.waitFor({ state: 'detached' })
  })
  check('3D stays in place when its ground is late', {}, async ({ page, btn }) => {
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
    const menu = btn('Map options')
    if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click()
    arrive()
    await page.waitForTimeout(3800)
    assert.equal(await menu.getAttribute('aria-expanded'), 'true')
    const tilted = await pin()
    assert.ok(Math.abs(tilted - flat) < 160, 'The pin moved from ' + flat + ' to ' + tilted)
  })
  check('what is new stays until it is opened', {}, async ({ page }) => {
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
  check(
    'the short desktop guide leads straight to climbs and recovery',
    { viewport: { width: 1024, height: 768 } },
    async ({ page }) => {
      await page.goto(base + '?channel=boulderinggems&area=Joshua+Tree')
      const first = page.locator('.row').first()
      await first.waitFor()
      assert.ok(await first.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
      await page.goto(base + '?channel=boulderinggems&area=Joshua+Tree&type=Route&grade=V7')
      const recovery = page.locator('.empty')
      await recovery.waitFor()
      await openGuide(page)
      const actions = page.locator('.guide-actions')
      assert.ok((await recovery.boundingBox()).y < (await actions.boundingBox()).y)
    },
  )
  check('nearby skips every queued video', {}, async ({ page }) => {
    await page.goto(base)
    await page.locator('.row').filter({ hasText: 'Roof Romp' }).first().click()
    await page.locator('.filmstrip a').first().waitFor()
    const links = await page.locator('.reel a').evaluateAll((links) => links.map((a) => a.href))
    assert.equal(links.length, new Set(links).size)
  })
  check('a damaged map address opens the whole catalog', {}, async ({ page }) => {
    await page.goto(base + '?map=37.2,-118.5,37.5,-118.1')
    await page
      .locator('.summary h1')
      .filter({ hasText: climbs.length + ' climbs' })
      .waitFor()
  })
  // On a phone, Back is how people close a dialog. It used to leave the page, or the app.
  const mobile = { ...phone, isMobile: true }
  check('back closes the checklist and stays in the area', mobile, async ({ page, btn }) => {
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    await page.goto(base + '?channel=jaredsartini&area=Bishop')
    await page.locator('.row').first().waitFor()
    await openGuide(page)
    const url = page.url()
    const entries = () => page.evaluate(() => history.length)
    const state = () => page.evaluate(() => history.state)
    const before = await state()
    const opener = page.locator('.area-guide .departure-button')
    const checklist = page.locator('dialog.departure')
    const files = page.locator('dialog.trip')
    await opener.tap()
    await checklist.waitFor()
    await page.goBack()
    await checklist.waitFor({ state: 'detached' })
    assert.equal(page.url(), url)
    await page.locator('.area-guide .week').waitFor()
    assert.deepEqual(await state(), before)
    // A dialog over the checklist closes first.
    await opener.tap()
    await btn('What’s included').tap()
    await files.waitFor()
    await page.goBack()
    await files.waitFor({ state: 'detached' })
    assert.ok(await checklist.isVisible())
    await page.goBack()
    await checklist.waitFor({ state: 'detached' })
    assert.equal(page.url(), url)
    // However it closes, and however soon it opens again, no entry is left behind.
    const closed = async () => {
      await checklist.waitFor({ state: 'detached' })
      await page.waitForFunction(() => !history.state?.dialog)
      assert.deepEqual(await state(), before)
    }
    const most = await entries()
    for (const close of [
      () => btn('Done').tap(),
      () => btn('Close checklist').tap(),
      () => page.keyboard.press('Escape'),
    ]) {
      await opener.tap()
      await checklist.waitFor()
      await close()
      await closed()
    }
    await opener.tap()
    await checklist.waitFor()
    await page.evaluate(() => {
      document.querySelector('dialog.departure .departure-footer .primary').click()
      setTimeout(() => document.querySelector('.area-guide .departure-button').click())
    })
    await settled(page)
    await checklist.waitFor()
    await page.waitForFunction(() => history.state?.dialog === 1)
    await page.goBack()
    await closed()
    // Forward has no dialog to go to.
    await page.goForward()
    await closed()
    // Reload closes both dialogs, and Back then leaves at once.
    await opener.tap()
    await btn('What’s included').tap()
    await files.waitFor()
    await page.reload()
    await page.locator('.row').first().waitFor()
    await closed()
    assert.equal(page.url(), url)
    assert.ok((await entries()) <= most + 1)
    await page.goBack()
    await page.waitForURL((to) => !to.search.includes('area='))
  })
  check('back closes the offline check on saved climbs', mobile, async ({ page, btn }) => {
    await page.goto(base)
    await store(page, [climbs[0].id, climbs[1].id])
    await page.goto(base + '?page=saved')
    await btn('Get ready offline').tap()
    const files = page.locator('dialog.trip')
    await files.waitFor()
    await page.goBack()
    await files.waitFor({ state: 'detached' })
    assert.match(page.url(), /page=saved/)
    assert.equal(await page.locator('.row').count(), 2)
    await btn('Get ready offline').tap()
    await btn('Close offline checklist').tap()
    await page.waitForFunction(() => !history.state?.dialog)
    await page.goBack()
    await page.waitForURL((to) => !to.search.includes('page=saved'))
  })
  check('back closes a reply and stays in the comparison', mobile, async ({ page, btn }) => {
    await page.goto(base)
    await page.goto(base + '?channel=jaredsartini&page=areas&shortlist=bishop.joshua-tree')
    const form = page.locator('.reply-form')
    const comparison = page.locator('.short-compare')
    const opened = async () => {
      await btn('Reply with my pick').tap()
      await form.waitFor()
    }
    await opened()
    await page.goBack()
    await form.waitFor({ state: 'detached' })
    assert.ok(await comparison.isVisible())
    assert.match(page.url(), /shortlist=/)
    // A tap outside closes it too, and Back then leaves the comparison.
    await opened()
    await form.evaluate((el) => el.click())
    await form.waitFor({ state: 'detached' })
    await page.waitForFunction(() => !history.state?.dialog)
    assert.ok(await comparison.isVisible())
    await page.goBack()
    await page.waitForURL((to) => !to.search.includes('shortlist='))
  })
  check('the last climb saved comes first on Saved', {}, async ({ page, btn }) => {
    const ids = [climbs[2].id, climbs[0].id, climbs[1].id]
    await page.goto(base)
    await store(page, ids)
    await page.goto(base + '?page=saved')
    const rows = page.locator('.results article')
    const order = () => rows.evaluateAll((rows) => rows.map((row) => row.dataset.id))
    await rows.nth(2).waitFor()
    assert.deepEqual(await order(), ids.toReversed())
    await page.locator('.sort .toggle', { hasText: 'Last saved' }).waitFor()
    // Undo puts a climb back in its place, and so does saving it again before its video closes.
    await rows.nth(1).locator('.save').click()
    await rows.nth(2).waitFor({ state: 'detached' })
    await btn('Undo').click()
    await rows.nth(2).waitFor()
    assert.deepEqual(await order(), ids.toReversed())
    await rows.nth(2).locator('.row').click()
    const save = page.locator('.place-save .save')
    await save.click()
    await page.locator('.place-save .save:not(.marked)').waitFor()
    await save.click()
    await page.locator('.place-save .save.marked').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'detached' })
    assert.deepEqual(await order(), ids.toReversed())
  })
  check('All channels offers the right spelling', touchPhone, async ({ page, btn }) => {
    await page.goto(base + '?channel=jaredsartini')
    await page.getByRole('searchbox').tap()
    await page.getByRole('searchbox').fill('huntsmen grafiti')
    await btn('All channels').tap()
    await page.locator('.jump-empty').getByRole('button', { name: 'huntsman graffiti' }).tap()
    await page
      .getByRole('option', { name: /Huntsman Graffiti/i })
      .first()
      .waitFor()
    assert.equal(await page.locator('.palette input').inputValue(), 'huntsman graffiti')
  })
  check('search across channels starts from what was typed', {}, async ({ page }) => {
    await page.goto(base + '?channel=jaredsartini')
    const field = page.getByRole('searchbox')
    const jump = page.locator('.palette input')
    await field.fill('iron man')
    await page.keyboard.press('Control+k')
    await jump.waitFor()
    assert.equal(await jump.inputValue(), 'iron man')
    // Typing starts over.
    await page.keyboard.type('bishop')
    assert.equal(await jump.inputValue(), 'bishop')
    await page.keyboard.press('Escape')
    await jump.waitFor({ state: 'detached' })
    assert.equal(await field.inputValue(), 'iron man')
    await page.locator('.quick-jump').click()
    assert.equal(await jump.inputValue(), 'iron man')
  })
  check('Saved opens on its climbs on a phone', touchPhone, async ({ page, btn }) => {
    const area = climbs[0].area
    const ids = climbs.filter((c) => c.area === area).map((c) => c.id)
    const full = page.locator('main.full-list')
    const some = page.locator('main:not(.full-list)')
    const tab = (name) => page.locator('nav a', { hasText: name }).tap()
    await page.goto(base)
    await store(page, ids.slice(0, 6))
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    await some.waitFor()
    await tab('Saved')
    await full.waitFor()
    await page.locator('.row').first().waitFor()
    assert.ok((await page.locator('.row').first().boundingBox()).y < 480)
    await page.goBack()
    await some.waitFor()
    await page.goForward()
    await full.waitFor()
    await page.reload()
    await full.waitFor()
    await btn('Show map').tap()
    await some.waitFor()
    await page.locator('.pin').first().waitFor()
    await tab('Explore')
    await some.waitFor()
    // A walk is for looking at on the map.
    await page.goto(base + '?page=saved&sort=Walking+order&area=' + encodeURIComponent(area))
    await page.locator('.row').first().waitFor()
    await some.waitFor()
    // Someone else's plan shows its climbs first, and saves by area are no walk.
    await page.goto(base + '?page=saved&plan=1&sort=Walking+order&list=' + ids.slice(0, 4).join('.'))
    await full.waitFor()
    await page.locator('.row').first().waitFor()
    assert.ok((await page.locator('.row').first().boundingBox()).y < 480)
  })
  check('Saved keeps its order by area and leaves out their total', touchPhone, async ({ page }) => {
    const spread = ['Joshua Tree', 'Bishop'].flatMap((area) =>
      catalog.filter((c) => c.area === area && c.precise).slice(0, 4),
    )
    await page.goto(base)
    await store(
      page,
      spread.map((c) => c.id),
    )
    await page.goto(base + '?page=saved')
    await page.locator('.sort .toggle').tap()
    await page.locator('.sort').getByText('By area', { exact: true }).tap()
    await page.locator('.stretch').nth(1).waitFor()
    assert.equal(await page.locator('.results > .walk-note', { hasText: ' on foot' }).count(), 0)
    await page.locator('nav a', { hasText: 'Explore' }).tap()
    await page.locator('nav a[aria-current]', { hasText: 'Explore' }).waitFor()
    await page.locator('nav a', { hasText: 'Saved' }).tap()
    await page.locator('.sort .toggle', { hasText: 'By area' }).waitFor()
    await page.locator('main.full-list').waitFor()
    assert.ok((await page.locator('.row').first().boundingBox()).y < 480)
  })
  check('a single saved climb has nothing to search or sort', {}, async ({ page }) => {
    await page.goto(base)
    await store(page, [climbs[0].id])
    await page.goto(base + '?page=saved')
    await page.locator('.summary h1', { hasText: '1 saved climb' }).waitFor()
    assert.equal(await page.locator('.filters').count(), 0)
    assert.equal(await page.locator('.sort').count(), 0)
    // The search key looks through every channel instead.
    await page.keyboard.press('/')
    await page.locator('.palette input').waitFor()
    await page.keyboard.press('Escape')
    await page.evaluate(
      (id) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(id))
      },
      climbs.slice(0, 2).map((c) => c.id),
    )
    await page.reload()
    await page.locator('.filters').waitFor()
  })
  check(
    'leaving a boulder leads back to its area, and a walk stays behind',
    {},
    async ({ page, btn }) => {
      await page.goto(base + '?channel=jaredsartini&area=Bishop&sort=Walking+order')
      const title = page.locator('.summary h1')
      const bishop = portfolios.jaredsartini.filter((c) => c.area === 'Bishop').length
      await title.filter({ hasText: bishop + ' climbs' }).waitFor()
      // No two pins of one sector carry the same name.
      await page.locator('.pin').nth(2).waitFor()
      const labels = await page.locator('.pin-label').allInnerTexts()
      assert.equal(new Set(labels).size, labels.length, labels.join(', '))
      const sizes = await page
        .locator('.pin')
        .evaluateAll((all) => all.map((el) => Number(el.querySelector('b, .count')?.textContent ?? 1)))
      const some = sizes.findIndex((n) => n > 1)
      await page.locator('.pin').nth(some).click()
      await page.waitForURL((url) => url.searchParams.has('spot'))
      await page.locator('.within').click()
      await title.filter({ hasText: bishop + ' climbs' }).waitFor()
      assert.equal(await page.locator('.within').innerText(), 'Bishop')
      await page.locator('.sort .toggle', { hasText: 'Walking order' }).waitFor()
      await page.locator('.within').click()
      await title.filter({ hasText: /^1,/ }).waitFor()
      assert.doesNotMatch(page.url(), /sort=/)
    },
  )
  check(
    'the only pin of a place opens up before it plays',
    { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true },
    async ({ page }) => {
      await page.goto(base + '?channel=boulderinggems&area=' + encodeURIComponent('Moe’s Valley'))
      await page.locator('.pin').first().waitFor()
      assert.equal(await page.locator('.pin').count(), 1)
      // Its boulders are so close together that this can take two taps.
      for (let taps = 0; taps < 2 && (await page.locator('.pin').count()) < 2; taps++) {
        const label = await page.locator('.pin-label').innerText()
        await page.locator('.pin').tap()
        await page.waitForFunction(
          (label) => document.querySelector('.pin-label')?.innerText !== label,
          label,
        )
        assert.equal(await page.locator('dialog.video').count(), 0)
      }
      assert.ok((await page.locator('.pin').count()) > 1)
    },
  )
  check('a map at full size stays so while it leads to more pins', touchPhone, async ({ page, btn }) => {
    await page.goto(base + '?channel=jaredsartini')
    await btn('Expand map').tap()
    await page.locator('main.wide').waitFor()
    await page.locator('.pin', { hasText: 'SoCal' }).tap()
    await page.locator('.pin', { hasText: 'SoCal' }).waitFor({ state: 'detached' })
    await page.locator('main.wide').waitFor()
  })
  check('no match at a boulder leads to its area on other channels', {}, async ({ page }) => {
    const spot = '&spot=Buttermilk+Country&map=-118.57901,37.32837,-118.57473,37.33004'
    await page.goto(base + '?channel=jaredsartini&area=Bishop&grade=V10' + spot)
    const there = portfolios.adistefano91.filter((c) => c.area === 'Bishop' && c.filters.includes('V10'))
    assert.ok(there.length > 0)
    const link = page.locator('.rescue .elsewhere', { hasText: 'Alex Di Stefano' })
    await link.waitFor()
    assert.match(await link.innerText(), new RegExp('^In Bishop · ' + there.length + ' climbs? on Alex'))
    assert.equal(await page.locator('.rescue', { hasText: 'Outside' }).count(), 0)
    await link.click()
    await page.locator('.within', { hasText: 'Bishop' }).waitFor()
    await page.locator('.summary h1', { hasText: new RegExp('^' + there.length + ' ') }).waitFor()
  })
  check('a climb without a rating says nothing about it', {}, async ({ page }) => {
    await page.goto(base + '?channel=jaredsartini&area=Bishop')
    await page.locator('.row').nth(5).waitFor()
    assert.equal(await page.locator('.row', { hasText: 'Unrated' }).count(), 0)
    // Those that have one still show it.
    await page.goto(base + '?channel=jaredsartini&rating=3')
    await page.locator('.row .stars').first().waitFor()
  })
  check('the Manage menu has room for its words', {}, async ({ page, btn }) => {
    await page.goto(base)
    await store(
      page,
      climbs.slice(0, 8).map((c) => c.id),
    )
    await page.goto(base + '?page=saved')
    await btn('Manage').click()
    assert.ok((await page.locator('.moves .popover').boundingBox()).width >= 300)
  })
  check('the arrow key goes on from the number of results', {}, async ({ page }) => {
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    await page.keyboard.press('/')
    await page.keyboard.type('iron man')
    await page.keyboard.press('Enter')
    await page.locator('.summary h1:focus', { hasText: /^2 climbs/ }).waitFor()
    await page.keyboard.press('ArrowDown')
    await page.locator('article').first().locator('.row:focus').waitFor()
    assert.match(await page.locator('article:has(.row:focus)').innerText(), /Iron Man/i)
  })
  check('deleting a crux marked by accident takes its save back', {}, async ({ page, btn }) => {
    await page.route(/youtube/, standIn())
    const saves = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ') ?? '[]'))
    const { id } = climbs[0]
    const marked = page.locator('.place-save .save.marked')
    const unmarked = page.locator('.place-save .save:not(.marked)')
    await page.goto(base + '#climb/' + id)
    await unmarked.waitFor()
    await btn('Mark crux').click()
    await marked.waitFor()
    await btn('Delete crux').click()
    await unmarked.waitFor()
    assert.deepEqual(await saves(), [])
    // One saved by hand stays.
    await btn('Mark crux').click()
    await marked.waitFor()
    await marked.click()
    await unmarked.click()
    await marked.waitFor()
    await btn('Delete crux').click()
    await btn('Delete crux').waitFor({ state: 'detached' })
    assert.deepEqual(await saves(), [id])
  })
  check('search opened while a video closes stays open', {}, async ({ page, btn }) => {
    await page.addInitScript(() => {
      // Holds the way back from the video until the search is open.
      const go = history.go.bind(history)
      history.go = (n) => {
        window.goNow = () => go(n)
        history.go = go
      }
    })
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    const url = page.url()
    await page.locator('.row').first().click()
    await page.waitForURL(/#climb/)
    await page.locator('dialog h1').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('dialog').waitFor({ state: 'detached' })
    await page.keyboard.press('Control+k')
    const jump = page.locator('dialog.palette')
    await jump.waitFor()
    assert.match(page.url(), /#climb/)
    await page.evaluate(() => window.goNow())
    await page.waitForURL(url)
    await settled(page)
    assert.ok(await jump.isVisible())
    await page.goBack()
    await jump.waitFor({ state: 'detached' })
    assert.equal(page.url(), url)
    assert.equal(await page.locator('dialog').count(), 0)
  })
  // These open videos and pages themselves, which then follow the page under the dialog.
  check('back closes search, shortcuts, updates and about', mobile, async ({ page, btn }) => {
    await page.goto(base)
    await page.locator('.row').first().waitFor()
    await page.goto(base + '?channel=jaredsartini&area=Bishop')
    await page.locator('.row').first().waitFor()
    const url = page.url()
    const state = () => page.evaluate(() => history.state?.dialog ?? 0)
    const menu = async (name) => {
      await page.locator('.profile .toggle').tap()
      await page.getByRole('button', { name }).tap()
    }
    const jump = page.locator('dialog.palette')
    const search = async (text) => {
      await page.keyboard.press('Control+k')
      await jump.waitFor()
      if (text) await page.getByPlaceholder('Search all channels').fill(text)
    }
    for (const [open, dialog] of [
      [() => search(), jump],
      [() => page.keyboard.press('?'), page.locator('dialog.shortcuts')],
      [() => menu(/^What’s new/), page.locator('dialog.whats-new')],
      [() => menu(/^About Rockfolio/), page.locator('dialog.welcome')],
    ]) {
      await open()
      await dialog.waitFor()
      await page.goBack()
      await dialog.waitFor({ state: 'detached' })
      assert.equal(page.url(), url)
      assert.equal(await state(), 0)
      await open()
      await dialog.waitFor()
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      await page.waitForFunction(() => !history.state?.dialog)
      assert.equal(page.url(), url)
    }
    // A video from search: Back returns to the page, and Forward to the video.
    await search('Roof Romp')
    await page.locator('.palette [role=option]', { hasText: 'Roof Romp' }).first().tap()
    const video = page.locator('dialog.watch, dialog[aria-label]').first()
    await page.waitForURL(/#climb/)
    await video.waitFor()
    const opened = page.url()
    await page.goBack()
    await page.waitForURL(url)
    await page.locator('.row').first().waitFor()
    assert.equal(await state(), 0)
    await page.goForward()
    await page.waitForURL(opened)
    await page.goBack()
    await page.waitForURL(url)
    // So does a video from the updates, which play over the page.
    await menu(/^What’s new/)
    await page.locator('.update-card', { hasText: 'crux' }).getByRole('button').first().tap()
    await page.waitForURL(/#climb/)
    await page.goBack()
    await page.waitForURL(url)
    assert.equal(await state(), 0)
    // Another channel is a new page, and Back leads to this one without its search.
    await search('switch to')
    await page.locator('.palette [role=option]').first().tap()
    await page.waitForURL((to) => !to.search.includes('jaredsartini'))
    await page.locator('.row').first().waitFor()
    const other = page.url()
    await page.goBack()
    await page.waitForURL(url)
    await page.locator('.row').first().waitFor()
    assert.equal(await state(), 0)
    assert.equal(await jump.count(), 0)
    await page.goForward()
    await page.waitForURL(other)
    await page.goBack()
    await page.waitForURL(url)
    await page.locator('.row').first().waitFor()
    await page.goBack()
    await page.waitForURL((to) => !to.search.includes('area='))
    assert.equal(await state(), 0)
  })
  await checks.run()
} finally {
  await browser?.close()
  await app.close()
}
