import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'

export async function checkVisits(browser, base, screenshots) {
  const id = 'wjEYyWXA35Q'
  const key = 'rockfolio:@BetaByJ'
  const earlier = 'Press through the left heel'
  const later = 'Keep hips low'
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 600
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const press = (target) => (phone ? target.tap() : target.click())
    const button = (name) => page.getByRole('button', { name, exact: true })
    const compare = button('Last two visits')
    const dialog = page.getByRole('dialog', { name: 'Last two visits' })
    const shot = async (name) => {
      if (!screenshots) return
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: screenshots + '/' + name + '-' + width + '.png' })
    }
    await page.goto(base + '?channel=betabyj&page=saved')
    await page.evaluate(
      ({ id, key, earlier, later }) => {
        const put = (suffix, value) => localStorage.setItem(key + suffix, JSON.stringify(value))
        const a = '2025-12-06'
        const b = '2025-12-12'
        put('', [id])
        put(':notes', { [id]: a + ' · Cold rock, good friction.\nUndated observation' })
        put(':cruxes', {
          [id]: [
            { id: 'heel', start: 31, end: 34, cue: 'Set the heel' },
            { id: 'toe', start: 42, end: 46, cue: 'Flag the right foot' },
          ],
        })
        put(':practice', {
          [id]: [
            { at: 1, day: a, kind: 'star', move: 'heel', text: 'Heel before the pinch' },
            { at: 2, day: a, kind: 'correction', move: 'heel', text: earlier },
            { at: 3, day: b, kind: 'star', move: 'toe', text: 'Flag the right foot' },
            { at: 4, day: b, kind: 'correction', move: 'toe', text: later },
          ],
        })
        function session(day, attempts) {
          const started = new Date(day + 'T09:00').getTime()
          return {
            started,
            ended: started + 3600000,
            ids: [id],
            current: id,
            area: 'Joshua Tree',
            entries: { [id]: { attempts } },
          }
        }
        put(':sessions', { finished: [session(b, 3), session(a, 6)] })
      },
      { id, key, earlier, later },
    )
    await page.reload()
    await press(button('Start session'))
    await compare.waitFor()
    await shot('session')
    await page.context().setOffline(true)
    await button('View climb details').waitFor()
    const url = page.url()
    if (phone) await press(compare)
    else await compare.press('Enter')
    await dialog.getByRole('heading', { name: 'Last two visits' }).waitFor()
    const days = dialog.getByRole('region')
    assert.equal(await days.count(), 2)
    assert.match(
      await days.first().innerText(),
      /6 attempts[\s\S]+Heel before the pinch[\s\S]+Cold rock/,
    )
    assert.match(await days.last().innerText(), /3 attempts[\s\S]+New move[\s\S]+New: Keep hips low/)
    assert.doesNotMatch(await dialog.innerText(), /Undated observation/)
    const first = await days.first().boundingBox()
    const second = await days.last().boundingBox()
    assert.ok(phone ? second.y >= first.y + first.height : second.x >= first.x + first.width)
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await shot('visits')
    if (!phone) {
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached' })
      assert.ok(await compare.evaluate((el) => el === document.activeElement))
      await compare.press('Space')
    }
    await press(button('Apply to 0:42: ' + earlier))
    await page.locator('.session .next-move').getByText(earlier).waitFor()
    assert.equal(page.url(), url)
    const practice = () =>
      page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key + ':practice'))[id], {
        key,
        id,
      })
    const history = await practice()
    assert.equal(history.length, 5)
    assert.equal(history.at(-1).text, earlier)
    assert.equal(history.at(-1).move, 'toe')
    await press(button('View climb details'))
    await page.locator('.video .next-move').getByText(earlier).waitFor()
    await page.context().setOffline(false)
    await press(page.locator('.video').getByRole('button', { name: 'Last two visits' }))
    await dialog.waitFor()
    await shot('viewer')
    await press(button('Use this today: ' + later))
    await page.locator('.video .next-move').getByText(later).waitFor()
    assert.deepEqual((await practice()).slice(0, -1), history)
    await press(page.locator('.video').getByRole('button', { name: 'Last two visits' }))
    await press(button('Use original move'))
    await page.locator('.video .next-move').getByText('Set the heel').waitFor()
    assert.deepEqual(
      (await practice()).slice(-2).map((e) => [e.kind, e.move]),
      [
        ['star', 'heel'],
        ['correction', 'heel'],
      ],
    )
    assert.deepEqual((await practice()).slice(0, history.length), history)
    await page.reload()
    await page.locator('.video .next-move').getByText(earlier).waitFor()
    await page.evaluate(() =>
      localStorage.setItem('rockfolio:scout', JSON.stringify({ defaultOnly: true })),
    )
    await page.reload()
    await page.locator('.scout-photo').waitFor()
    assert.equal(await compare.count(), 0)
    assert.doesNotMatch(await page.locator('body').innerText(), /Keep hips low|Press through/)
    assert.deepEqual(errors, [])
    await page.close()
  }
}
