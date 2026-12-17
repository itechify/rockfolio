import assert from 'node:assert/strict'
import { climbs } from '../src/catalog.ts'
import { encodeReply } from '../src/replies.ts'
import { readView, walking } from '../src/view.ts'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function checkCompromise(browser, base) {
  for (const width of [1366, 390, 360]) {
    const phone = width < 400
    const settings = {
      viewport: { width, height: width === 360 ? 740 : phone ? 844 : 900 },
      hasTouch: phone,
      reducedMotion: 'reduce',
    }
    const page = await browser.newPage(settings)
    await localOnly(page.context())
    const from = Date.parse('2026-12-18T12:00:00Z')
    await page.clock.setFixedTime(new Date(from))
    await page.route(service, weather({ from }))
    await page.addInitScript(() => {
      if (innerWidth !== 360)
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
    if (width === 360) {
      await dialog.getByRole('button', { name: 'Include these 2 climbs' }).first().tap()
    } else {
      await click('Include these 2 climbs')
      await click(/Included · Undo/)
      await click('Include this climb')
    }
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
    assert.match(text, /153 mi in a straight line/)
    assert.match(text, /long drive for one day/)
    assert.equal(await dialog.getByRole('button', { name: 'Share shortlist' }).count(), 0)
    const copy = plan.getByRole('button', { name: 'Copy day plan link' })
    const bounds = await copy.boundingBox()
    assert.ok(bounds.y > 0 && bounds.y + bounds.height <= settings.viewport.height)
    if (width !== 360) assert.match(text, /Extra stop for Jo/)
    assert.match(text, /Kraft Mountain Parking Area/)
    assert.match(text, /Jo .*V4–V6\s+Jenna's Jewelry · V3 · Below band/)
    assert.match(text, /Sam .*V3–V5\s+.*V3 · In band/)
    assert.ok(await plan.evaluate((el) => el.scrollWidth === el.clientWidth))
    if (phone) {
      await click('Edit picks')
      await click(/Review plan · 4 climbs/)
    }
    await click('Just Red Rock')
    await plan.getByText(/Sam misses out/).waitFor()
    await click('Copy day plan link')
    const red = new URL(await page.evaluate(() => window.copied))
    assert.deepEqual(red.searchParams.get('list').split('.').sort(), jo.toSorted())
    await click('Just Joshua Tree')
    await plan.getByText(/Jo misses out/).waitFor()
    await click('All areas')
    await click('Copy day plan link')
    await plan.getByText('Day plan link copied').waitFor()
    const link = new URL(await page.evaluate(() => window.copied))
    assert.equal(link.searchParams.get('channel'), 'betabyj')
    assert.deepEqual([...link.searchParams.keys()].sort(), ['channel', 'list', 'page', 'sort'])
    assert.equal(link.hash, '')
    const view = readView(link.search, link.hash, climbs)
    assert.equal(view.sort, walking)
    assert.deepEqual(view.list.toSorted(), [...sam, ...jo].toSorted())
    await click('Compare areas')
    await click('Share shortlist')
    await dialog.getByRole('button', { name: 'Shortlist link copied' }).waitFor()
    assert.equal(new URL(await page.evaluate(() => window.copied)).searchParams.has('list'), false)
    await click(/Partner picks/)
    await copy.waitFor()
    await page.reload()
    await dialog.getByText('Included · Undo').nth(1).waitFor()
    if (phone) await click(/Review plan · 4 climbs/)
    await plan.getByText('Day plan · 4 climbs').waitFor()
    if (phone) await click('Edit picks')
    await click('Reset day plan')
    await page.reload()
    await dialog.getByText(/Jo picked/).waitFor()
    assert.equal(await dialog.getByText('Included · Undo').count(), 0)
    await page.close()

    const recipient = await browser.newPage(settings)
    await localOnly(recipient.context())
    await recipient.route(service, weather({ from }))
    await recipient.addInitScript(() => {
      // White Flight in Tramway belongs to the recipient, outside the shared day.
      localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify(['Ng7rCFC5SH8']))
    })
    await recipient.goto(link.href)
    const press = (name) => {
      const action = recipient.getByRole('button', { name, exact: true })
      return phone ? action.tap() : action.click()
    }
    if (phone) await press('Toggle climb list')
    await recipient.locator('article[data-id]').nth(3).waitFor()
    assert.deepEqual(
      await recipient.locator('article[data-id]').evaluateAll((rows) => rows.map((r) => r.dataset.id)),
      view.list,
    )
    const active = () =>
      recipient.evaluate(
        () => JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:sessions')).active.ids,
      )
    const shared = recipient.locator('.shared-day')
    assert.equal(await recipient.locator('aside h1').innerText(), 'Day plan · 4 climbs')
    assert.equal(await recipient.getByRole('searchbox').count(), 0)
    assert.equal(await recipient.getByRole('button', { name: /^Sort:/ }).count(), 0)
    assert.match(await shared.innerText(), /2 legs.*153 mi in a straight line/s)
    assert.match(
      await shared.innerText(),
      /long drive for one day.*Road distance will be longer.*Start Red Rock/s,
    )
    assert.doesNotMatch(await shared.innerText(), /Sam|\bJo\b|V3–V5|V4–V6/)
    await press('Find in plan')
    await press('Sort: Walking order')
    await press('Hardest')
    await recipient.reload()
    await shared.getByText('Start Red Rock · 2').waitFor()
    assert.equal(new URL(recipient.url()).searchParams.get('sort'), 'Hardest')
    await press('Get ready offline')
    await recipient.locator('.trip-place', { hasText: '2 areas · 4 climbs' }).waitFor()
    await press('Close offline checklist')
    if (phone) await press('Find in plan')
    else {
      await recipient.keyboard.press('/')
      await recipient.waitForSelector('input[type=search]:focus')
    }
    await press('Grade')
    await press('V4, 1 climb')
    await press('Grade: V4')
    await recipient.locator('aside h1', { hasText: 'Showing 1 of 4' }).waitFor()
    await shared.getByText('Start full plan · Red Rock · 2').waitFor()
    await shared.getByText(/long drive for one day/).waitFor()
    await press('Start filtered walk · Joshua Tree · 1')
    await recipient.locator('dialog.session').waitFor()
    assert.deepEqual(await active(), [sam[0]])
    await press('Attempt')
    await press('End session')
    await press('Back to day plan')
    await press('Clear filters')
    await shared.getByText('Start Red Rock · 2').waitFor()
    await press('Find in plan')
    await press('Save all 4')
    await recipient.getByText('Next · Joshua Tree · 2 climbs').waitFor()
    await press('Get ready offline')
    await recipient.locator('.trip-place', { hasText: '2 areas · 4 climbs' }).waitFor()
    await press('Close offline checklist')
    await press('My saved climbs')
    if (phone) await press('Toggle climb list')
    await press('Back to day plan · 4 climbs')
    await press('Start Red Rock · 2')
    await recipient.locator('dialog.session').waitFor()
    assert.deepEqual(await active(), view.list.slice(0, 2))
    await press('Attempt')
    await press('End session')
    await press('Back to day plan')
    await press('Start Joshua Tree · 2')
    await recipient.locator('dialog.session').waitFor()
    assert.deepEqual(await active(), view.list.slice(2))
    await recipient.close()
  }
}
