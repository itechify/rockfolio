import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { encodeReply } from '../src/replies.ts'
import { readView, walking } from '../src/view.ts'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkCompromise(browser, base) {
  for (const width of [1366, 390]) {
    const phone = width === 390
    const page = await browser.newPage({
      viewport: { width, height: phone ? 844 : 900 },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    const from = Date.parse('2026-12-16T12:00:00Z')
    await page.clock.setFixedTime(new Date(from))
    await page.route(service, weather({ from }))
    await page.addInitScript(() => {
      localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(['o2rO_Xt-Yj0', 'BwGsfTnWuuI']))
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url) => {
            window.copied = url
          },
        },
      })
    })
    const url = base + '?channel=betabyj&page=areas&shortlist=red-rock.joshua-tree&grade=V3-V6'
    const dialog = page.locator('.short-compare')
    const click = async (name) => {
      const button = dialog.getByRole('button', { name })
      if (phone) await button.tap()
      else await button.click()
    }
    const sam = ['o2rO_Xt-Yj0', 'qOQTDIcdLO8']
    const jo = ['6GHqEHtsLhU', 'QC47g2QT08c']
    for (const [name, area, ids, band] of [
      ['Sam', 'Joshua Tree', sam, ['V3', 'V5']],
      ['Jo', 'Red Rock', jo, ['V4', 'V6']],
    ]) {
      const reply = encodeReply({
        name,
        area,
        problems: ids.map((id) => climbs.find((c) => c.id === id)),
        band,
        stamp: { weekend: '2026-12-19', revision: 1, id: 'sender-' + name },
      })
      await page.goto(url + '#reply=' + encodeURIComponent(reply))
      await dialog.getByText(name + ' picked ' + area).waitFor()
    }
    await click('Include these 2 climbs')
    await click(/Included · Undo/)
    await click('Include this climb')
    await click('Include these 2 climbs')
    await click('Compare areas')
    await dialog.locator('.short-grid').waitFor()
    await click(/Partner picks/)
    if (phone) await click(/Review plan · 4 climbs/)
    const plan = dialog.locator('.plan-review')
    const text = await plan.innerText()
    assert.match(text, /Day plan · 4 climbs/)
    assert.match(text, /\d[.,]\d (mi|km) more/)
    assert.match(text, /1 extra drive/)
    assert.match(text, /Extra stop for Jo/)
    assert.match(text, /Kraft Mountain Parking Area/)
    assert.match(text, /Jo .*V4–V6\s+Jenna's Jewelry · V3 · Below band/)
    assert.match(text, /Sam .*V3–V5\s+.*V3 · In band/)
    assert.ok(await plan.evaluate((el) => el.scrollWidth === el.clientWidth))
    if (phone) {
      await click('Edit picks')
      await click(/Review plan · 4 climbs/)
    }
    await click('Copy day plan link')
    await plan.getByText('Link copied').waitFor()
    const link = new URL(await page.evaluate(() => window.copied))
    assert.equal(link.searchParams.get('channel'), 'betabyj')
    assert.deepEqual([...link.searchParams.keys()].sort(), ['channel', 'list', 'page', 'sort'])
    assert.equal(link.hash, '')
    const view = readView(link.search, link.hash, climbs)
    assert.equal(view.sort, walking)
    assert.deepEqual(view.list.toSorted(), [...sam, ...jo].toSorted())
    await page.goto(link.href)
    await page.locator('article[data-id]').nth(3).waitFor()
    assert.equal(await page.locator('article[data-id]').count(), 4)
    await page.close()
  }
}
