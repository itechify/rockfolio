// Checks for what an iPhone does that other phones don't: a notch on one side, zooming in on small
// fields, and bars that leave little height when it is held sideways.
import assert from 'node:assert/strict'
import { openGuide } from './local.mjs'

export function checkIphone(check, base) {
  const still = { hasTouch: true, isMobile: true, reducedMotion: 'reduce' }
  const sideways = { ...still, viewport: { width: 844, height: 340 } }
  const upright = { ...still, viewport: { width: 390, height: 664 } }

  for (const [width, height, notch] of [
    [844, 340, 59],
    [812, 325, 50],
  ])
    check('the notch covers no control at ' + width + ' px', sideways, async ({ page, btn }) => {
      await page.setViewportSize({ width, height })
      const session = await page.context().newCDPSession(page)
      const insets = { left: notch, right: notch, bottom: 21 }
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets })
      /** What can be pressed in the part of the page on top, but reaches under either side. */
      const clear = async (where) => {
        const covered = await page.evaluate((notch) => {
          // A row of choices that moves sideways can continue past the edge, and so can the map's pins.
          const slides = (el) => {
            for (let up = el.parentElement; up; up = up.parentElement)
              if (up.scrollWidth > up.clientWidth && /auto|scroll/.test(getComputedStyle(up).overflowX))
                return true
          }
          const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document
          return [...top.querySelectorAll('button:not(.pin), a, input, select')]
            .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
            .filter((el) => !slides(el))
            .map((el) => [el.ariaLabel || el.innerText || el.className, el.getBoundingClientRect()])
            .filter(([, r]) => r.width > 1 && r.top < innerHeight && r.bottom > 0)
            .filter(([, r]) => r.left < notch - 1 || r.right > innerWidth - notch + 1)
            .map(([name, r]) => `${name}: ${Math.round(r.left)} to ${Math.round(r.right)}`)
        }, notch)
        assert.deepEqual(covered, [], where)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where)
      }
      await page.goto(base + '?channel=jaredsartini&area=Bishop')
      await page.locator('.row').first().waitFor()
      await btn('Zoom in').waitFor()
      await clear('Explore')
      const expand = await btn('Expand map').boundingBox()
      for (const name of ['Show my location', 'Zoom in']) {
        const { y } = await btn(name).boundingBox()
        assert.ok(y >= expand.y + expand.height, name + ' is under Expand map')
      }
      await openGuide(page)
      await btn(/^Before you leave/).tap()
      await page.getByLabel('Plan date').waitFor()
      await clear('The checklist')
      await btn('Close checklist').tap()
      await page.locator('.row').first().tap()
      await page.locator('dialog.video').waitFor()
      await clear('A video')
      await btn('Close video').tap()
      await page.locator('dialog.video').waitFor({ state: 'detached' })
      for (const name of ['Areas', 'Saved', 'Compare']) {
        await page.locator('nav a', { hasText: name }).tap()
        await page.locator('nav a[aria-current]', { hasText: name }).waitFor()
        await clear(name)
      }
      await page.locator('article .row').first().tap()
      await page.locator('dialog.comparison').waitFor()
      await clear('A comparison')
    })

  check('no field is small enough for Safari to zoom in on', upright, async ({ page, btn }) => {
    const large = async (where) => {
      const fields = await page
        .locator('input:not([type=checkbox], [type=radio]), select, textarea')
        .evaluateAll((all) =>
          all
            .filter((el) => el.checkVisibility())
            .map((el) => [
              el.ariaLabel || el.placeholder || el.className,
              getComputedStyle(el).fontSize,
            ]),
        )
      assert.ok(fields.length, where)
      assert.deepEqual(
        fields.filter(([, size]) => parseFloat(size) < 16),
        [],
        where,
      )
    }
    for (const size of [upright.viewport, sideways.viewport]) {
      await page.setViewportSize(size)
      await page.goto(base + '?channel=jaredsartini&area=Bishop')
      await page.locator('.row').first().waitFor()
      await large('Explore')
      await openGuide(page)
      await btn(/^Before you leave/).tap()
      await page.getByLabel('Plan date').waitFor()
      await large('The checklist')
      await page.goto(base + '?channel=jaredsartini&page=compare')
      await page.locator('article .row').first().tap()
      await page.locator('dialog.comparison').waitFor()
      await large('A comparison')
    }
  })

  check('the channel menu only scrolls down on a short window', sideways, async ({ page }) => {
    await page.goto(base + '?channel=betabyj')
    await page.locator('.row').first().waitFor()
    await page.locator('.profile > button').tap()
    const menu = page.locator('.profile .popover')
    await menu.waitFor()
    assert.ok(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth))
    const box = await menu.boundingBox()
    for (const name of ['Use kilometers', 'Show European grades']) {
      const setting = menu.getByText(name)
      await setting.scrollIntoViewIfNeeded()
      const { x, width } = await setting.boundingBox()
      assert.ok(x >= box.x && x + width <= box.x + box.width, name)
    }
  })
}
