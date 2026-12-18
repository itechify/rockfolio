// What a screen reader user hears and where their focus lands, beyond what axe can see.
import assert from 'node:assert/strict'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

/** Records each live region's text as it changes, the way a screen reader would queue it. */
function listen() {
  window.heard = []
  new MutationObserver((records) => {
    for (const { target } of records) {
      const element = target.nodeType === 1 ? target : target.parentElement
      const region = element?.closest('[aria-live],[role=status],[role=alert]')
      const text = region?.textContent.trim()
      if (text && region.getAttribute('aria-live') !== 'off' && window.heard.at(-1) !== text)
        window.heard.push(text)
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true })
}

export async function checkScreenReader(browser, base) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' })
  await localOnly(page.context())
  await page.route(service, weather())
  const heard = () => page.evaluate(() => window.heard.splice(0))
  const focusedRow = () =>
    page.evaluate(
      () =>
        document.activeElement.matches('.row') && document.activeElement.closest('article').dataset.id,
    )
  const button = (name) => page.getByRole('button', { name, exact: true })
  try {
    await page.goto(base + '?channel=jaredsartini')
    await page.locator('.row').first().waitFor()
    await page.evaluate(listen)

    // The count is said once typing pauses, not at every keystroke.
    const h1 = page.locator('.summary h1')
    assert.equal(await h1.getAttribute('aria-live'), null)
    const count = page.locator('.summary [role=status]')
    const search = page.getByRole('searchbox')
    await search.pressSequentially('Tramway', { delay: 90 })
    await count.filter({ hasText: /^\d+ climbs$/ }).waitFor()
    assert.deepEqual(await heard(), [await h1.innerText()])
    // Enter reads the count out on the heading, so the status stays quiet.
    await search.pressSequentially(' v4', { delay: 30 })
    await search.press('Enter')
    assert.ok(await h1.evaluate((el) => el === document.activeElement))
    await page.waitForTimeout(1000)
    assert.deepEqual(await heard(), [])

    // Quick jump says how many matches there are, or that there are none.
    await page.keyboard.press('Control+k')
    const jump = page.getByRole('combobox', { name: 'Search all channels' })
    await jump.pressSequentially('joshua v4', { delay: 60 })
    const matches = page.locator('.palette [role=status]')
    await matches.filter({ hasText: /^\d+ matches$/ }).waitFor()
    assert.equal((await heard()).length, 1)
    await jump.pressSequentially('zzqq', { delay: 60 })
    await matches.filter({ hasText: 'No matches across channels' }).waitFor()
    assert.deepEqual(await heard(), ['No matches across channels'])
    await page.keyboard.press('Escape')

    // Up next and nearby climbs are named by the climb before its grade.
    await page.locator('.row').first().press('Enter')
    const next = page.locator('dialog .filmstrip a').first()
    const name = await next.locator('b').innerText()
    assert.ok(
      (await next.ariaSnapshot()).startsWith('- link "' + name + ' '),
      'Up next names the climb first',
    )
    await page.keyboard.press('Escape')

    // An open area names itself in the outline, under the count.
    await page.goto(base + '?channel=jaredsartini&area=Joshua+Tree')
    await page.getByRole('heading', { level: 2, name: /^Joshua Tree California/ }).waitFor()

    // Undo returns focus to the row it brings back, not to the top of the list.
    for (const save of (await page.locator('article .save').all()).slice(0, 3)) await save.click()
    await page.getByRole('link', { name: /^Saved/ }).click()
    await page.locator('.list-tools').waitFor()
    const row = page.locator('.results article').nth(1)
    const id = await row.getAttribute('data-id')
    await row.locator('.save').focus()
    await page.keyboard.press('Enter')
    await button('Undo').and(page.locator(':focus')).waitFor()
    await page.keyboard.press('Enter')
    await page.waitForFunction((id) => document.activeElement.closest('article')?.dataset.id === id, id)
    assert.equal(await focusedRow(), id)

    // Area links read their name and summary without the grade histogram.
    await page.goto(base + '?channel=jaredsartini&page=areas')
    const card = page.locator('a.area').first()
    const summary = (await card.ariaSnapshot()).split('\n')[0]
    assert.match(summary, /^- link "Tramway California · \d+ climbs V/)
    assert.doesNotMatch(summary, /V\d: \d/)

    // The comparison names each row once, inside each area's column.
    await button('Shortlist Joshua Tree').click()
    await button('Shortlist Red Rock').click()
    await page.locator('.shortlist-open').click()
    const comparison = page.getByRole('dialog', { name: 'Weekend shortlist' })
    await comparison.getByRole('group', { name: 'Your saves' }).first().waitFor()
    const outline = await comparison.ariaSnapshot()
    assert.equal(outline.match(/Your saves/g).length, 2)
    // One climb's parking says nothing about a whole area.
    assert.doesNotMatch(outline, /Approach|parking/i)
  } finally {
    await page.close()
  }
}
