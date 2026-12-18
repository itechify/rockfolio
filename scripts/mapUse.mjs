// Checks that the map stays where the visitor takes it, and answers wherever they touch it.
import assert from 'node:assert/strict'
import { portfolios } from '../src/catalog.ts'
import { service, weather } from './weather.mjs'

/** Where each pin stands on the screen, once the map and its pins are at rest. */
const pinsAt = (page) =>
  page.evaluate(async () => {
    const read = () =>
      Array.from(document.querySelectorAll('.pin'), (el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return [el.dataset.id, Math.round(x + width / 2), Math.round(y + height / 2)]
      })
    let last = ''
    for (let same = 0, left = 400; same < 12 && left; left--) {
      await new Promise(requestAnimationFrame)
      const now = JSON.stringify(read())
      same = now === last && read().length && !document.querySelector('[data-moving]') ? same + 1 : 0
      last = now
    }
    return Object.fromEntries(read().map(([id, x, y]) => [id, [x, y]]))
  })
/** The same from the middle of the map, which stays put when a line above the map arrives late. */
async function viewAt(page) {
  const pins = await pinsAt(page)
  const { x, y, width, height } = await page.locator('.map').boundingBox()
  const from = ([px, py]) => [Math.round(px - x - width / 2), Math.round(py - y - height / 2)]
  return Object.fromEntries(Object.entries(pins).map(([id, at]) => [id, from(at)]))
}
/** Whether every pin is back where it was, give or take the rounding of a kept camera. */
const alike = (a, b) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([id, [x, y]]) => b[id] && Math.hypot(b[id][0] - x, b[id][1] - y) <= 2)
const same = (a, b, when) =>
  assert.ok(alike(a, b), when + ': ' + JSON.stringify(a) + ' became ' + JSON.stringify(b))
/** The pin closest to the middle of the map, which has room around it. */
async function middlePin(page) {
  const pins = await pinsAt(page)
  const { x, y, width, height } = await page.locator('.map').boundingBox()
  const off = ([, [px, py]]) => Math.hypot(px - x - width / 2, py - y - height / 2)
  // Pins of places joined for lack of room only zoom in.
  const joined = await page
    .locator('.pin:has(.pin-label > span)')
    .evaluateAll((els) => els.map((el) => el.dataset.id))
  const [id, at] = Object.entries(pins)
    .filter(([id]) => !joined.includes(id))
    .sort((a, b) => off(a) - off(b))[0]
  return { id, at, pins }
}

export function checkMapUse(check, base) {
  const still = { reducedMotion: 'reduce' }
  const phone = { ...still, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

  check('a drag or a wheel can begin on a pin', still, async ({ page }) => {
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    const { id, at, pins } = await middlePin(page)
    const address = page.url()
    await page.mouse.move(...at)
    await page.mouse.down()
    await page.mouse.move(at[0] + 40, at[1] + 30, { steps: 6 })
    await page.mouse.move(at[0] + 80, at[1] + 60, { steps: 6 })
    // Held still, so that it doesn't glide on.
    await page.waitForTimeout(250)
    await page.mouse.up()
    const dragged = await pinsAt(page)
    assert.ok(
      Math.abs(dragged[id][0] - at[0] - 80) < 12 && Math.abs(dragged[id][1] - at[1] - 60) < 12,
      'The map follows the pointer: ' + at + ' to ' + dragged[id],
    )
    assert.equal(page.url(), address, 'A drag is no click')
    const before = await middlePin(page)
    await page.mouse.move(...before.at)
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -240)
    const closer = await pinsAt(page)
    assert.ok(!alike(before.pins, closer), 'The wheel zooms in from a pin')
    assert.ok(!alike(pins, closer))
    // A press still opens what the pin stands for.
    const next = await middlePin(page)
    await page.mouse.click(...next.at)
    await page.waitForFunction((from) => location.href !== from, address)
  })

  check('two fingers on a pin zoom the map, not the page', phone, async ({ page }) => {
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    const { at, pins } = await middlePin(page)
    const address = page.url()
    const touch = await page.context().newCDPSession(page)
    const send = (type, spread) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: spread
          ? [
              { x: at[0] - spread, y: at[1], id: 1 },
              { x: at[0] + spread, y: at[1], id: 2 },
            ]
          : [],
      })
    await send('touchStart', 8)
    for (let spread = 12; spread <= 90; spread += 6) await send('touchMove', spread)
    await send('touchEnd')
    assert.ok(!alike(pins, await pinsAt(page)), 'The map zooms')
    assert.equal(await page.evaluate(() => visualViewport.scale), 1)
    assert.equal(page.url(), address)
  })

  for (const [size, options] of [
    ['desktop', still],
    ['phone', phone],
  ])
    check(
      'Back, Forward and a reload find the map where it was on a ' + size,
      options,
      async ({ page }) => {
        await page.goto(base)
        await page.locator('.pin').first().waitFor()
        const zoom = page.getByRole('button', { name: 'Zoom in', exact: true })
        const start = await viewAt(page)
        await zoom.click()
        const taken = await viewAt(page)
        assert.ok(!alike(start, taken))
        const { id } = await middlePin(page)
        await page.locator('.pin[data-id="' + id + '"]').click()
        await page.waitForURL(/[?&](?:area|place|spot|pin|map)=/)
        await page.waitForFunction(() => !document.querySelector('.page-turning'))
        const opened = await viewAt(page)
        assert.ok(!alike(taken, opened), 'What was opened is framed')
        await zoom.click()
        const inside = await viewAt(page)
        assert.ok(!alike(opened, inside))
        await page.goBack()
        await page.waitForURL((url) => !/[?&](?:area|place|spot|pin|map)=/.test(url.href))
        await page.locator('.summary h1', { hasText: /climbs/ }).waitFor({ state: 'attached' })
        same(taken, await viewAt(page), 'Back')
        await page.goForward()
        await page.waitForURL(/[?&](?:area|place|spot|pin|map)=/)
        same(inside, await viewAt(page), 'Forward')
        await page.reload()
        await page.locator('.pin').first().waitFor()
        same(inside, await viewAt(page), 'Reload')
        // Asking for all results is a wish for a new view, which a reload keeps as well.
        await page.getByRole('button', { name: 'Fit all results' }).click()
        const fitted = await pinsAt(page)
        await page.reload()
        await page.locator('.pin').first().waitFor()
        same(fitted, await pinsAt(page), 'After Fit all results')
      },
    )

  check('a look at the list leaves the map where it was', phone, async ({ page, btn }) => {
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    await btn('Zoom in').tap()
    const taken = await pinsAt(page)
    const search = page.getByRole('searchbox')
    await search.tap()
    await page.locator('.full-list').waitFor()
    await page.locator('.show-map').tap()
    await page.locator('main:not(.full-list)').waitFor()
    same(taken, await pinsAt(page), 'After the list')
    // Another list is framed anew.
    await search.tap()
    await search.fill('Tramway')
    await page.locator('.summary h1', { hasText: /^\d+ climbs$/ }).waitFor()
    await page.locator('.show-map').tap()
    await page.locator('main:not(.full-list)').waitFor()
    assert.ok(!alike(taken, await pinsAt(page)))
  })

  check('taking a climb off Saved leaves the map where it was', still, async ({ page, btn }) => {
    const saved = ['Joshua Tree', 'Bishop', 'Red Rock'].flatMap((area) =>
      portfolios.jaredsartini.filter((c) => c.area === area && c.precise).slice(0, 4),
    )
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    await page.evaluate(
      (ids) => localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify(ids)),
      saved.map((c) => c.id),
    )
    await page.goto(base + '?channel=jaredsartini&page=saved')
    await page.locator('.pin').first().waitFor()
    await pinsAt(page)
    await btn('Zoom out').click()
    // The pin that loses a climb can move to the middle of the others.
    const places = async () => {
      const { 'Red Rock': _, ...others } = await page.evaluate(
        (at) =>
          Object.fromEntries(
            Array.from(document.querySelectorAll('.pin'), (el) => [
              el.querySelector('.pin-label').textContent.replace(/\W*\d+$/, ''),
              at[el.dataset.id],
            ]),
          ),
        await pinsAt(page),
      )
      return others
    }
    const taken = await places()
    assert.deepEqual(Object.keys(taken).sort(), ['Eastern Sierra', 'SoCal'])
    await page.locator('.results article', { hasText: 'Red Rock' }).nth(1).locator('.save').click()
    await page.locator('.summary h1', { hasText: '11 saved' }).waitFor()
    same(taken, await places(), 'After a removal')
    await btn('Undo').click()
    await page.locator('.summary h1', { hasText: '12 saved' }).waitFor()
    same(taken, await places(), 'After Undo')
    // Another list is framed anew.
    await page.getByRole('searchbox').fill('Bishop')
    await page.locator('.summary h1', { hasText: '4 saved' }).waitFor()
    assert.ok(!alike(taken, await places()))
  })

  check('on Areas a place with one climb opens, rather than its video', still, async ({ page, btn }) => {
    await page.goto(base + '?page=areas')
    await page.locator('.area-choice').first().waitFor()
    await btn('Regions').click()
    await btn('Europe').click()
    const pin = page.locator('.pin', { hasText: 'Sintra' })
    await pin.waitFor()
    await pinsAt(page)
    await pin.click()
    await page.waitForURL(/area=Sintra/)
    assert.equal(await page.locator('dialog[open]').count(), 0)
    assert.ok(!page.url().includes('#climb'))
  })

  /** A phone that takes its time to find itself. */
  const slow = (page, at) =>
    page.addInitScript((at) => {
      navigator.geolocation.getCurrentPosition = (done) => {
        window.found = () => done({ coords: { latitude: at[1], longitude: at[0], accuracy: 10 } })
      }
    }, at)
  check('a position that comes late leaves the map alone', still, async ({ page, btn }) => {
    await slow(page, [-105.27, 40.01])
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    await pinsAt(page)
    await btn('Show my location').click()
    await page.locator('.area-choice, .row').first().waitFor()
    const { id } = await middlePin(page)
    await page.locator('.pin[data-id="' + id + '"]').click()
    await page.waitForURL(/[?&](?:area|place|spot|pin|map)=/)
    const opened = await pinsAt(page)
    await page.evaluate(() => window.found())
    await page.locator('.located').waitFor()
    same(opened, await pinsAt(page), 'Late')
  })
  check('a position far from any climb still shows the closest', still, async ({ page, btn }) => {
    // Kansas, hours from anything filmed.
    await slow(page, [-98.5, 38.5])
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    await pinsAt(page)
    await btn('Show my location').click()
    await page.evaluate(() => window.found())
    await page.locator('.here').waitFor()
    await pinsAt(page)
    const map = await page.locator('.map').boundingBox()
    const inside = ({ x, y }) =>
      x > map.x && y > map.y && x < map.x + map.width && y < map.y + map.height
    assert.ok(inside(await page.locator('.here').boundingBox()), 'The visitor')
    const pins = await page.locator('.pin').evaluateAll((els) =>
      els.map((el) => {
        const { x, y } = el.getBoundingClientRect()
        return { x, y }
      }),
    )
    assert.ok(pins.some(inside), 'and a climb')
  })

  check(
    'every stop of a group circuit is on a small map',
    { ...phone, viewport: { width: 360, height: 740 } },
    async ({ page }) => {
      for (const circuit of ['V1~V3,V4~V6', 'V0~V2,V3~V4,V5~V6,V7~V9']) {
        await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree&circuit=' + circuit)
        await page.locator('.pin-label').nth(3).waitFor()
        await pinsAt(page)
        const out = await page.evaluate(() => {
          const { left, right, bottom } = document.querySelector('.map').getBoundingClientRect()
          return Array.from(document.querySelectorAll('.pin-label'), (el) => [
            el,
            el.getBoundingClientRect(),
          ])
            .filter(([, r]) => r.left < left || r.right > right || r.bottom > bottom - 16)
            .map(([el]) => el.textContent)
        })
        assert.deepEqual(out, [], circuit)
      }
    },
  )

  check('Best bets wait for the forecast before they offer a link', still, async ({ page }) => {
    const held = Promise.withResolvers()
    await page.unroute(service)
    await page.route(service, async (route) => {
      await held.promise
      await weather()(route)
    })
    await page.goto(base + '?page=areas')
    const bets = page.locator('.best-bets')
    await bets.getByText('Checking weekend forecasts').waitFor()
    assert.equal(await bets.locator('a').count(), 0)
    const { height } = await bets.boundingBox()
    held.resolve()
    await bets.locator('a').nth(2).waitFor()
    const after = await bets.boundingBox()
    assert.ok(Math.abs(after.height - height) < 40, height + ' to ' + after.height)
  })

  check('satellite images that fail say so', still, async ({ page, btn }) => {
    await page.route(/arcgisonline/, (route) => route.abort())
    await page.goto(base)
    await page.locator('.pin').first().waitFor()
    await pinsAt(page)
    await btn('Map options').click()
    await btn('Satellite').click()
    await page.getByText('Satellite images aren’t loading').waitFor()
    if (!(await btn('Terrain').isVisible())) await btn('Map options').click()
    await btn('Terrain').click()
    await page.getByText('Satellite images aren’t loading').waitFor({ state: 'detached' })
  })
}
