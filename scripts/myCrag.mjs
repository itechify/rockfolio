import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { planWalk } from '../src/geo.ts'
import { service, weather } from './weather.mjs'
import { localOnly } from './local.mjs'

export async function checkMyCrag(browser, base, capture = async () => {}) {
  const old = 'KDy7P7GkgAI'
  const recent = 'MDbROa1HTHY'
  const hidden = 'UuAvEfF6z1U'
  const projects = [recent, hidden, old].map((id) => climbs.find((c) => c.id === id))
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 780
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: 'reduce',
      locale: 'en-US',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const press = (el) => (phone ? el.tap() : el.click())
    const guide = page.getByRole('button', { name: /^My crag/ })
    const dialog = page.locator('dialog.my-crag')
    const url = base + '?channel=betabyj&area=Bishop'
    await page.goto(url)
    await page.locator('.guide-toggle').waitFor()
    assert.equal(await guide.count(), 0)
    await page.evaluate(
      ({ old, recent, hidden }) => {
        const put = (suffix, data) =>
          localStorage.setItem('rockfolio:@BetaByJ' + suffix, JSON.stringify(data))
        const sent = 'CZUYu_3TOos'
        put('', [old, hidden, recent, sent, 'ArbWSd4-jhU', 'd9gn2nRVPr8'])
        put(':sent', [sent, 'd9gn2nRVPr8'])
        put(':dates', { [sent]: '2025-04-10', d9gn2nRVPr8: '2025-03-11' })
        put(':notes', {
          [recent]: 'Trust the left foot through the cross and keep the right hip close to the wall.',
          [hidden]: 'Secret note',
        })
        const correction = (text) => ({
          kind: 'correction',
          at: 1741118400000,
          day: '2025-03-04',
          move: '',
          text,
        })
        put(':practice', {
          [old]: [correction('Keep the heel high')],
          [hidden]: [correction('Secret cue')],
        })
        localStorage.setItem(
          'rockfolio:scout',
          JSON.stringify({ choices: { ['betabyj/' + hidden]: true } }),
        )
        const session = (date, entries) => {
          const started = new Date(date + 'T12:00').getTime()
          return {
            started,
            ended: started + 3600000,
            area: 'Bishop',
            ids: Object.keys(entries),
            entries,
          }
        }
        put(':sessions', {
          finished: [
            session('2025-06-09', { [recent]: { attempts: 4 }, wjOOryDUvrI: { attempts: 1 } }),
            session('2025-04-10', { [hidden]: { attempts: 3 } }),
            session('2025-03-04', { [old]: { attempts: 2 } }),
          ],
        })
      },
      { old, recent, hidden },
    )
    await page.reload()
    await guide.waitFor()
    await capture(page, width, 'guide')
    await press(guide)
    await dialog.waitFor()
    assert.equal(page.url(), url)
    assert.match(await dialog.innerText(), /2 sent · 3 projects · 1 tried · 1 saved, untried/)
    assert.doesNotMatch(await dialog.innerText(), /Secret/)
    assert.equal(await dialog.locator('.crag-line:visible').count(), 7)
    await dialog.getByText('Keep the heel high').waitFor()
    await dialog.getByText(/Trust the left foot/).waitFor()
    assert.ok(await dialog.locator('.crag-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await capture(page, width, 'index')
    await press(dialog.locator('summary'))
    await dialog.getByText('Which Road').waitFor()
    await press(dialog.getByRole('button', { name: /Molly Dyno.*Last tried Mar 4, 2025/ }))
    await page.locator('.video h1', { hasText: 'Molly Dyno' }).waitFor()
    assert.equal(new URL(page.url()).hash, '#climb/' + old)
    await press(page.getByRole('button', { name: 'Close video' }))
    await page.waitForURL(url)
    await press(dialog.getByRole('button', { name: 'All to do · 4' }))
    await dialog.getByRole('button', { name: 'Start here · 4 climbs' }).waitFor()
    if (width !== 360) await press(dialog.getByRole('button', { name: 'Projects · 3' }))
    await press(dialog.getByRole('button', { name: /^Start here/ }))
    await page.locator('dialog.session').waitFor()
    assert.equal(page.url(), url)
    assert.deepEqual(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:sessions')).active.ids,
      ),
      planWalk(
        width === 360 ? [...projects, climbs.find((c) => c.id === 'ArbWSd4-jhU')] : projects,
        null,
      ).list.map((c) => c.id),
    )
    if (width === 390) {
      const gems = base + '?channel=boulderinggems&area=Bishop'
      await page.goto(gems)
      await page.locator('.guide-toggle').waitFor()
      assert.equal(await guide.count(), 0)
      await page.evaluate(() =>
        localStorage.setItem('rockfolio:@BoulderingGems', JSON.stringify(['3mgid6CCQ4I~2'])),
      )
      await page.reload()
      await press(guide)
      await dialog.locator('.grade-credit:visible').filter({ hasText: 'OpenBeta' }).waitFor()
      assert.equal(await dialog.getByRole('button', { name: /^Projects/ }).count(), 0)
      await dialog.getByText('Start here · 1 climb').waitFor()
      await capture(page, width, 'gems')
      await press(dialog.getByRole('button', { name: 'Close My crag' }))
      await dialog.waitFor({ state: 'detached' })
    }
    if (width === 360) {
      const id = 'wjEYyWXA35Q'
      await page.evaluate((id) => {
        const key = 'rockfolio:@BetaByJ'
        const yesterday = new Date()
        yesterday.setDate(yesterday.getDate() - 1)
        const started = yesterday.setHours(12, 0, 0, 0)
        localStorage.setItem(key, JSON.stringify([id]))
        localStorage.setItem(
          key + ':sessions',
          JSON.stringify({
            finished: [
              {
                started,
                ended: started + 3600000,
                area: 'Joshua Tree',
                ids: [id],
                entries: { [id]: { attempts: 9 } },
              },
            ],
          }),
        )
      }, id)
      await page.goto(base + '?channel=betabyj&area=Joshua+Tree')
      await press(guide)
      await dialog.getByText('9 tries · Last tried yesterday').waitFor()
      assert.equal(await dialog.getByText('Flight Attendant', { exact: true }).count(), 1)
      assert.equal(await dialog.locator('.crag-head p').innerText(), '1 project')
      assert.equal(await dialog.locator('.crag-foot button').count(), 1)
      await dialog.getByText('Start here · 1 climb').waitFor()
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
}
