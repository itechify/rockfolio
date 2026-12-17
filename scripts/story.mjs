import assert from 'node:assert/strict'
import sharp from 'sharp'
import { portfolios } from '../src/catalog.ts'
import { localOnly } from './local.mjs'

export async function checkStories(browser, base, screenshots) {
  const [other, c] = portfolios.boulderinggems.filter((c) => c.name === 'Tour de France')
  const thin = portfolios.boulderinggems.find((c) => c.name === 'White Mamba')
  const note = 'The right foot finally stayed on the smear.'
  const cue = 'Keep the heel low'
  for (const [width, height] of [
    [1366, 900],
    [390, 844],
    [360, 740],
  ]) {
    const phone = width < 500
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    const press = (target) => (phone ? target.tap() : target.click())
    await localOnly(page.context())
    await page.addInitScript(
      ({ c, other, thin, note, cue }) => {
        const key = 'rockfolio:@BoulderingGems'
        const ids = [c.id, other.id, thin.id]
        const put = (suffix, value) => localStorage.setItem(key + suffix, JSON.stringify(value))
        put('', ids)
        put(':sent', ids)
        put(':dates', { [other.id]: '2025-03-02', [c.id]: '2025-03-10', [thin.id]: '2025-02-12' })
        put(':notes', { [c.id]: note })
        put(':cruxes', {
          [c.videoId]: [
            { id: 'a', start: 4.5, end: 8, cue },
            { id: 'b', start: 11, end: 14, cue: 'Breathe before the reach' },
          ],
        })
        function session(id, date, attempts) {
          const started = new Date(date + 'T09:30').getTime()
          return {
            started,
            ended: started + 3600000,
            ids: [id],
            current: id,
            area: c.area,
            entries: { [id]: { attempts } },
          }
        }
        put(':sessions', {
          finished: [
            session(c.id, '2025-03-10', 1),
            session(other.id, '2025-03-02', 2),
            session(c.id, '2025-02-28', 4),
            session(other.id, '2025-02-22', 5),
          ],
        })
        const draw = CanvasRenderingContext2D.prototype.fillText
        window.printed = []
        CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
          if (this.canvas.width === 1080 && this.canvas.height === 1350) window.printed.push(value)
          draw.call(this, value, ...args)
        }
      },
      { c, other, thin, note, cue },
    )
    await page.goto(base + '?channel=boulderinggems&page=saved&show=sent')
    const url = page.url()
    const sheet = page.getByRole('dialog', { name: /Send story/ })
    const trigger = (item) => page.locator('article[data-id="' + item.id + '"] .row-story')
    if (phone) await press(page.getByRole('button', { name: 'Toggle climb list' }))
    await press(page.locator('.record button').first())
    await sheet.waitFor()
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    await press(trigger(c))
    await sheet.getByText('12 attempts · 16 days').waitFor()
    assert.equal(page.url(), url)
    assert.deepEqual(await sheet.locator('time').allTextContents(), [
      'Feb 22, 2025',
      'Feb 28, 2025',
      'Mar 2, 2025',
      'Mar 10, 2025',
    ])
    assert.deepEqual(await sheet.locator('li strong').allTextContents(), ['Sent', 'Repeat'])
    assert.ok(await sheet.getByText(note).isVisible())
    assert.ok(await sheet.getByText('0:04.5–0:08').isVisible())
    assert.equal(await sheet.getByRole('checkbox', { checked: true }).count(), 0)
    assert.ok(
      await sheet.evaluate(
        (e) =>
          e.scrollWidth <= e.clientWidth &&
          e.querySelector('.story-scroll').scrollWidth <= e.clientWidth,
      ),
    )
    if (phone) assert.equal(await sheet.evaluate((e) => e.getAnimations({ subtree: true }).length), 0)
    if (screenshots) {
      await sheet.locator('img').evaluate((img) => img.decode())
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: screenshots + '/story-' + width + '.png', animations: 'disabled' })
    }
    for (const extra of [false, true]) {
      if (extra) {
        await press(sheet.getByLabel('Area'))
        await press(sheet.getByRole('checkbox', { name: 'Cues' }))
      }
      const [png] = await Promise.all([
        page.waitForEvent('download'),
        press(sheet.getByRole('button', { name: 'Share story' })),
      ])
      assert.equal(png.suggestedFilename(), 'rockfolio-boulderinggems-story.png')
      const info = await sharp(await png.path()).metadata()
      assert.deepEqual([info.format, info.width, info.height], ['png', 1080, 1350])
      const printed = await page.evaluate(() => window.printed.splice(0).join(' '))
      for (const value of [c.name, c.grade, c.gradeFrom, '12 attempts · 16 days'])
        assert.ok(printed.includes(value), printed)
      for (const value of [note, c.crag, c.sector, ...c.point.map(String)])
        assert.ok(!printed.includes(value), printed)
      for (const value of [cue, c.area, '0:04.5–0:08'])
        assert.equal(printed.includes(value), extra, printed)
      if (screenshots)
        await png.saveAs(screenshots + '/share-' + (extra ? 'extras' : 'default') + '.png')
    }
    const close = () => press(sheet.getByRole('button', { name: 'Close story' }))
    await close()
    await press(trigger(thin))
    await sheet.getByText('Sent Feb 12, 2025 · no attempts logged').waitFor()
    assert.equal(await sheet.locator('ol').count(), 0)
    if (screenshots)
      await page.screenshot({ path: screenshots + '/thin-' + width + '.png', animations: 'disabled' })
    await close()
    if (screenshots)
      await page.screenshot({ path: screenshots + '/rows-' + width + '.png', animations: 'disabled' })
    await page.goto(base + '?channel=boulderinggems&list=' + c.id + '&done=' + c.id)
    await page.locator('article .sent-tag').waitFor()
    assert.equal(await page.locator('.row-story').count(), 0)
    await page.close()
  }
}
