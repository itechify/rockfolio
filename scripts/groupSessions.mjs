import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

export async function groupSessions(browser, base, shots) {
  for (const [width, height] of [
    [360, 740],
    [1366, 900],
    [390, 844],
  ]) {
    const phone = width < 500
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      reducedMotion: 'reduce',
    })
    await localOnly(page.context())
    await page.route(service, weather())
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (url) => {
            window.copied = url
          },
        },
      }),
    )
    const go = (q) => page.goto(base + '?' + q)
    const btn = (name) => page.getByRole('button', { name, exact: true })
    const press = (locator) => (phone ? locator.tap() : locator.click())
    const click = (name) => press(btn(name))
    const expand = async () => {
      if (phone) await page.locator('.grip').tap()
    }
    const shot = async (name) => {
      if (shots) await page.screenshot({ path: shots + '/' + name + '-' + width + '.png' })
    }
    const gems = 'channel=boulderinggems&area=Yosemite+Valley'
    if (width !== 390) {
      await go(gems + '&type=Route')
      await click('Plan')
      await click('Plan for a group')
      assert.equal(await page.getByLabel('Climber 1 minimum').inputValue(), '5.9')
      await click('Build circuit')
      await expand()
      await page.locator('.circuit-stats').waitFor()
      assert.match(await page.locator('.circuit-stats').innerText(), /1 move/)
      await shot('routes')
      await click(/^Share plan/)
      await page.waitForFunction(() => window.copied)
      const url = await page.evaluate(() => window.copied)
      assert.equal(new URL(url).searchParams.get('type'), 'Route')
      await page.goto(url)
      await page.locator('.stop-option').first().waitFor()
      assert.deepEqual(
        [
          ...new Set(
            await page
              .locator('.stop-option span')
              .evaluateAll((els) => els.map((el) => el.firstChild.textContent)),
          ),
        ].sort(),
        ['Butterballs', 'The Nose'],
      )

      await go(gems + '&circuit=V1~V3,V4~V6')
      await expand()
      await page
        .getByText(/3 drives/)
        .first()
        .waitFor()
      await page.getByText('Four Mile Trail Parking Lot').first().waitFor()
      await click('Start session')
      await btn('Pocket topo').waitFor()
      await page.reload()
      await click('Pocket topo')
      const topo = page.locator('.pocket-topo')
      await topo.locator('.topo-map canvas').waitFor()
      const leg = await topo.locator('.topo-stop').nth(1).innerText()
      assert.match(
        leg,
        /Stop 2.*B-1 Boulder[\s\S]*Back to the car[\s\S]*Drive to Four Mile Trail Parking Lot[\s\S]*from parking/,
      )
      assert.equal(await topo.locator('.way path').count(), 0)
      await shot('topo')
      await press(topo.locator('.topo-stop').nth(2))
      await click('Pocket topo')
      await topo.locator('.topo-stop').first().waitFor()
      assert.deepEqual(await topo.locator('.topo-stop b').allTextContents(), [
        'Stop 1',
        'Stop 2',
        'Stop 3',
        'Stop 4',
      ])
      assert.match(
        await topo.locator('.topo-stop[aria-current]').innerText(),
        /Stop 3 · Camp 4 Boulders/,
      )
      assert.match(
        await topo.locator('.topo-stop').nth(3).innerText(),
        /Stop 4[\s\S]*Drive to Valley Trailhead Parking/,
      )

      await go('channel=betabyj&area=Joshua+Tree&circuit=setup')
      await click('Build circuit')
      await click('Start session')
      await click('Attempt')
      await click('Minimize session')
      await btn('Resume Joshua Tree · 1/8').waitFor()
      assert.equal(await page.locator('.circuit-primary').count(), 0)
      await go('channel=betabyj&area=Tramway&circuit=V3~V5,V4~V6')
      await btn('Switch to Tramway').waitFor()
      assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 1)
      await shot('switch')
      await click('Switch to Tramway')
      await shot('confirm')
      await click('Go back')
      await go('channel=betabyj&page=areas&shortlist=tramway.joshua-tree.bishop')
      await press(page.getByRole('link', { name: 'Open Bishop guide' }))
      await expand()
      await btn('Back to comparison').waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.ok(
        await btn('Resume Joshua Tree · 1/8')
          .locator(':scope > span')
          .evaluate((e) => e.clientWidth >= e.scrollWidth),
      )
      await shot('footer')
      await go('channel=betabyj&area=Tramway&circuit=V3~V5,V4~V6')
      await click('Switch to Tramway')
      await click('Finish & start')
      await page.locator('.session-place', { hasText: 'Tramway' }).waitFor()
      const shelf = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('rockfolio:@BetaByJ:sessions')),
      )
      assert.equal(shelf.finished[0].area, 'Joshua Tree')
      assert.equal(shelf.finished[0].entries[shelf.finished[0].ids[0]].attempts, 1)
      await click('End session')
      await page.locator('.session').waitFor({ state: 'detached' })
    }
    if (width !== 360) {
      await go(phone ? 'channel=betabyj&area=Joshua+Tree&grade=V4' : 'channel=betabyj&area=Tramway')
      await expand()
      await click('Start session')
      if (phone) {
        await click('Play beta')
        await click('Mark sent')
        await click('Close video')
        await page.waitForURL((url) => !url.hash)
        await click('Next')
        assert.equal(await page.locator('.session h2').innerText(), 'Sloper Safari')
        await page.context().setOffline(true)
      }
      await click('Attempt')
      await click('End session')
      const focused = async (name) => {
        assert.ok(
          await btn(name).evaluate((el) => {
            const r = el.getBoundingClientRect()
            return (
              document.activeElement === el &&
              r.bottom <=
                document.querySelector('.session-summary .session-actions').getBoundingClientRect()
                  .top &&
              el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            )
          }),
          name,
        )
      }
      await click('Pin list')
      await click('Cancel')
      await focused('Pin list')
      await page.keyboard.press('Enter')
      await page.keyboard.press('Tab')
      await focused('Cancel')
      await page.keyboard.press('Tab')
      await focused('Pin in Saved')
      await page.keyboard.press('Enter')
      await focused('Edit list')
      await shot('pinned')
      await page.keyboard.press('Shift+Tab')
      await focused('Save as to-do')
      await click('Done')
      await press(page.getByRole('link', { name: /^Saved/ }))
      await click('Start list')
      await click('Sent')
      await click('End session')
      await click('Done')
      await page.locator('.session-pinned', { hasText: 'Complete' }).waitFor()
      assert.equal(await btn('Start list').count(), 0)
      await shot('complete')
      await press(page.locator('.session-pinned button'))
      await page.locator('.session-projects .sent-tag').waitFor()
      assert.match(
        await page.locator('.session-projects').innerText(),
        phone ? /Sloper Safari/ : /Left Face/,
      )
      await shot('review')
    }
    await page.close()
  }
}
