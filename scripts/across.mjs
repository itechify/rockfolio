// Moving between channels keeps the search, the place and what is saved in sight.
import assert from 'node:assert/strict'
import { catalogInfo, channels, portfolios } from '../src/catalog.ts'
import { searchTest } from '../src/view.ts'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

const sizes = [
  [360, 740],
  [390, 844],
  [1440, 900],
]
const matching = (key, q) => portfolios[key].filter(searchTest(q))

/** Adds each check to the suite, so that they can run side by side. */
export function checkAcross(checks, browser, base) {
  function add(name, run) {
    for (const [width, height] of sizes)
      checks.add(name + ' at ' + width + 'x' + height, async () => {
        const phone = width < 500
        const page = await browser().newPage({
          viewport: { width, height },
          hasTouch: phone,
          isMobile: phone,
          reducedMotion: 'reduce',
        })
        await localOnly(page.context())
        await page.route(service, weather())
        page.setDefaultTimeout(15000)
        const open = async (query) => {
          await page.goto(base + query)
          await page.locator('.row').first().waitFor()
          await page.evaluate(() => document.fonts.ready)
        }
        const count = (text) => page.locator('.summary h1').filter({ hasText: text }).waitFor()
        await run({ page, open, count, phone, width, height })
        await page.close()
      })
  }
  const jump = async (page, text) => {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search all channels' }).fill(text)
  }

  add('All channels leads to every match', async ({ page, open, count, phone }) => {
    const q = 'joshua tree v4'
    const total = channels.reduce((sum, { key }) => sum + matching(key, q).length, 0)
    await open('?channel=betabyj&grade=V7')
    await jump(page, q)
    // The total, and not just the results listed.
    await page.locator('.palette [role=status]', { hasText: total + ' matches' }).waitFor()
    for (const { key, name } of channels) {
      const group = page.getByRole('group', { name: 'Climbs · ' + name })
      const n = matching(key, q).length
      assert.ok((await group.getByRole('option').count()) > 0)
      const all = group.getByRole('option').filter({ hasText: 'All ' + n + ' on ' + name })
      // Only where results are left out, and after them.
      const links = await all.count()
      const listed = (await group.getByRole('option').count()) - links
      assert.equal(links, listed < n ? 1 : 0, name)
      if (links) {
        assert.match(await group.getByRole('option').last().innerText(), /^All \d+ on /)
        if (phone) assert.ok((await all.boundingBox()).height >= 44)
      }
    }
    // The arrow keys reach the links, and Enter follows them.
    const field = page.getByRole('combobox')
    const selected = page.getByRole('option', { selected: true })
    const jared = 'All ' + matching('jaredsartini', q).length + ' on Jared Sartini'
    for (let i = 0; !(await selected.innerText()).includes(jared); i++) {
      assert.ok(i < 20, 'The arrow keys never reach ' + jared)
      await field.press('ArrowDown')
      assert.equal(await selected.count(), 1)
      assert.equal(await field.getAttribute('aria-activedescendant'), await selected.getAttribute('id'))
    }
    await field.press('Enter')
    await page.waitForURL('**/?channel=jaredsartini&q=joshua+tree+v4')
    await count(new RegExp('^' + matching('jaredsartini', q).length + ' climbs$'))
    // On the open channel it lists them in place, whatever was open before.
    await open('?channel=betabyj&area=Bishop&grade=V5')
    await jump(page, q)
    await page
      .getByRole('option')
      .filter({ hasText: /on Beta by J/ })
      .click()
    await count(new RegExp('^' + matching('betabyj', q).length + ' climbs$'))
    assert.equal(new URL(page.url()).search, '?channel=betabyj&q=joshua+tree+v4')
    // Two videos of one climb say when each was uploaded. Others have no need to.
    await jump(page, 'Midnight Lightning')
    const twins = page.getByRole('option', { name: /Midnight Lightning/ })
    await twins.nth(1).waitFor()
    assert.deepEqual(
      (await twins.allInnerTexts()).map((text) => text.match(/\w+ 2021/)?.[0]),
      ['Oct 2021', 'Nov 2021'],
    )
    await page.getByRole('combobox').fill('mf doom')
    await page.getByRole('option', { name: /MF Doom Memorial Problem Jared/ }).waitFor()
    assert.doesNotMatch(await page.locator('#jump-results').innerText(), /\b20\d\d\b/)
  })

  add('closing another channel’s video lists its matches', async ({ page, open, count }) => {
    const close = async () => {
      await page.locator('dialog h1').waitFor()
      await page.getByRole('button', { name: 'Close video' }).click()
      await page.locator('dialog').waitFor({ state: 'detached' })
    }
    const filmedBy = page.locator('.other-beta', { hasText: 'Jared Sartini' })
    await open('?channel=betabyj')
    await jump(page, 'Midnight Lightning')
    await page
      .getByRole('option', { name: /Midnight Lightning/ })
      .first()
      .click()
    await page.waitForURL(/channel=adistefano91/)
    await close()
    await count(/^2 climbs$/)
    const area = async (name) => {
      const there = catalogInfo.jaredsartini.areas[name]
      await count(new RegExp('^' + there + ' climbs$'))
      assert.equal(new URL(page.url()).searchParams.get('area'), name)
      assert.equal(new URL(page.url()).searchParams.get('q'), null)
    }
    const filmed = async (query, title) => {
      await open('?channel=betabyj' + query)
      await page.locator('.row', { hasText: title }).first().click()
      await filmedBy.waitFor()
    }
    const follow = async () => {
      await filmedBy.click()
      await page.waitForURL(/channel=jaredsartini/)
      await close()
    }
    await filmed('&q=mf+doom', 'MF Doom Memorial Problem')
    await follow()
    await count(new RegExp('^' + matching('jaredsartini', 'mf doom').length + ' climbs$'))
    // Jared gives this one another grade, so only the search goes along.
    await filmed('&q=nightcrawler&grade=V4', 'NightCrawler')
    await follow()
    assert.equal(new URL(page.url()).search, '?channel=jaredsartini&q=nightcrawler')
    await page
      .locator('.row', { hasText: /NightCrawler/i })
      .first()
      .waitFor()
    // A sector that only the other catalog can tell about.
    await filmed('&q=windy', 'Black Dot')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.other-beta')].some((a) => /jaredsartini&q=windy#/.test(a.href)),
    )
    await follow()
    await count(new RegExp('^' + matching('jaredsartini', 'windy').length + ' climbs$'))
    // Jared calls it The Cube alone. Without a search there is only the area to go by.
    assert.equal(matching('jaredsartini', 'dancing').length, 0)
    await filmed('&q=dancing', 'The Cube')
    await follow()
    await area('Tramway')
    await filmed('', 'White Flight')
    await follow()
    await area('Tramway')
    // What is typed on Saved can be private, and stays there.
    const dot = portfolios.betabyj.find((c) => c.name === 'Black Dot')
    const another = portfolios.betabyj.find((c) => c !== dot)
    await page.evaluate(
      ([id, other]) => {
        localStorage.setItem('rockfolio:@BetaByJ', JSON.stringify([id, other]))
        localStorage.setItem('rockfolio:@BetaByJ:notes', JSON.stringify({ [id]: 'private heel' }))
      },
      [dot.id, another.id],
    )
    await open('?channel=betabyj&page=saved')
    await page.getByRole('searchbox').fill('private heel')
    await page.locator('.noted', { hasText: 'private heel' }).waitFor()
    await page.locator('.row').first().click()
    await filmedBy.waitFor()
    for (const link of await page.locator('a').evaluateAll((links) => links.map((a) => a.href)))
      assert.doesNotMatch(link, /private|heel/)
    assert.doesNotMatch(page.url(), /private|heel/)
    await follow()
    await area('Culp Valley')
  })

  add('an area ends with what other channels have there', async ({ page, open, width }) => {
    await open('?channel=betabyj&area=Joshua+Tree&grade=V4')
    const links = page.locator('.elsewhere')
    const wanted = channels
      .slice(1)
      .map(({ key, name }) => matching(key, 'joshua tree v4').length + ' more climbs here by ' + name)
    await links.nth(2).waitFor()
    assert.deepEqual(await links.allInnerTexts(), wanted)
    assert.equal(await page.locator('.area-guide .elsewhere').count(), 0)
    const below = await page.evaluate(() => {
      const last = [...document.querySelectorAll('.results article')].at(-1).getBoundingClientRect()
      const first = document.querySelector('.elsewhere').getBoundingClientRect()
      return { gap: first.top - last.bottom, height: first.height }
    })
    assert.ok(below.gap >= 0 && below.gap < 24 && below.height >= 44, JSON.stringify(below))
    // In a long list they wait for its last climb.
    if (width === 1440) {
      await open('?channel=jaredsartini&area=Joshua+Tree')
      assert.equal(await links.count(), 0)
      for (let i = 0; !(await links.count()); i++) {
        assert.ok(i < 60, 'The list never ends')
        await page.locator('.results').evaluate((el) => el.scrollTo(0, el.scrollHeight))
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
      }
      assert.equal(await page.locator('article').count(), catalogInfo.jaredsartini.areas['Joshua Tree'])
    }
    // With nothing to list, they show once, among the other ways on.
    await page.goto(base + '?channel=betabyj&area=Tramway&grade=V6')
    const jared = links.filter({ hasText: 'Jared Sartini' })
    await jared.waitFor()
    assert.equal(await jared.count(), 1)
  })

  add('Saved names its channel and the others', async ({ page, open, phone, height }) => {
    const save = (saves) =>
      page.evaluate((saves) => {
        for (const [handle, ids] of saves)
          localStorage.setItem('rockfolio:' + handle, JSON.stringify(ids))
      }, saves)
    const some = (i, n) => [channels[i].handle, portfolios[channels[i].key].slice(0, n).map((c) => c.id)]
    const line = page.locator('.saved-here')
    const fits = async (first) => {
      const { box, sort, results, cut } = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect().toJSON()
        return {
          box: rect('.saved-here'),
          sort: rect('.sort .toggle'),
          results: rect('article'),
          cut: [...document.querySelectorAll('.saved-here a')].some(
            (a) =>
              a.getBoundingClientRect().right >
              a.closest('.summary').querySelector('.sort').getBoundingClientRect().left + 1,
          ),
        }
      })
      assert.ok(!cut && box.right <= sort.left + 1 && sort.right <= innerWidth(), 'The line runs on')
      if (first) assert.ok(results.bottom <= height, 'The first saved climb is off the screen')
    }
    const innerWidth = () => page.viewportSize().width
    await open('?channel=betabyj')
    await save([some(0, 5)])
    await open('?channel=betabyj&page=saved')
    assert.equal(await line.innerText(), 'On Beta by J')
    await save([some(1, 2)])
    await open('?channel=betabyj&page=saved')
    assert.equal(await page.locator('.summary h1').innerText(), '5 saved climbs')
    const two = page.getByRole('link', { name: '2 saved climbs on Jared Sartini', exact: true })
    await two.waitFor()
    await fits(true)
    await save([some(2, 2), some(3, 12)])
    // The longest name, with a count for each of the others.
    for (const key of ['betabyj', 'boulderinggems']) {
      await open('?channel=' + key + '&page=saved')
      assert.equal(await line.locator('a').count(), 3)
      await fits(true)
      if (phone)
        for (const link of await line.locator('a').all()) {
          const { width, height } = await link.boundingBox()
          assert.ok(width >= 44 && height >= 44)
        }
    }
    // With saves on every channel, the line still says whose these are.
    await save([some(4, 3)])
    for (const { key, name } of channels) {
      await open('?channel=' + key + '&page=saved')
      assert.equal(await line.locator('a').count(), 4)
      await fits(true)
      const on = page.locator('.saved-on')
      assert.equal(await on.innerText(), 'on ' + name)
      assert.ok(await on.evaluate((el) => el.scrollWidth <= el.clientWidth), name + ' is cut short')
    }
    // A change in another tab counts at once. A frame of its own stands in for the tab.
    await page.evaluate(
      ([handle, ids]) => {
        const frame = document.body.appendChild(document.createElement('iframe'))
        frame.contentWindow.localStorage.setItem('rockfolio:' + handle, JSON.stringify(ids))
      },
      some(2, 4),
    )
    await page.getByRole('link', { name: '4 saved climbs on BoulderingGems', exact: true }).waitFor()
    // The channel menu leads from saves to saves as well.
    await page.locator('.profile .toggle').click()
    await page.locator('.channels a', { hasText: 'Alex Di Stefano' }).click()
    await page.waitForURL('**/?channel=adistefano91&page=saved')
    await two.click()
    await page.waitForURL('**/?channel=jaredsartini&page=saved')
    await page.locator('.summary h1', { hasText: '2 saved climbs' }).waitFor()
  })

  add('Undo from another page leaves its list alone', async ({ page, open }) => {
    await open('?channel=jaredsartini')
    // Explore has these rows drawn, so focus could follow the climb there.
    const ids = await page
      .locator('.results article')
      .evaluateAll((rows) => rows.slice(0, 5).map((row) => row.dataset.id))
    await page.evaluate(
      (ids) => localStorage.setItem('rockfolio:@jaredsartini', JSON.stringify(ids)),
      ids,
    )
    await open('?channel=jaredsartini&page=saved')
    await page.locator('.results .save').first().click()
    const undo = page.getByRole('button', { name: 'Undo', exact: true })
    await undo.waitFor()
    await page.locator('nav a', { hasText: 'Explore' }).click()
    await page.locator('.summary h1', { hasText: '1,' }).waitFor()
    const results = page.locator('.results')
    await results.evaluate((el) => el.scrollTo(0, 900))
    const at = await results.evaluate((el) => el.scrollTop)
    assert.ok(at > 500)
    await undo.click()
    await undo.waitFor({ state: 'detached' })
    // Focus moves within the next frames.
    await page.evaluate(async () => {
      for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
    })
    assert.equal(await results.evaluate((el) => el.scrollTop), at)
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('rockfolio:@jaredsartini')))
    assert.deepEqual(kept, ids)
  })

  add('a misspelled climb of another channel is found from the list', async ({ page, open }) => {
    await open('?channel=betabyj')
    await page.getByRole('searchbox').fill('soul slingr')
    const fix = page.locator('.rescue p button', { hasText: 'soul slinger' })
    await fix.click()
    // This channel still has none, and those that do are a tap away.
    const { key, name } = channels.find(({ key }) => matching(key, 'soul slinger').length)
    const there = page.locator('.empty a', { hasText: name }).first()
    await there.waitFor()
    assert.match(await there.getAttribute('href'), new RegExp('channel=' + key))
  })

  add('All channels puts the climb that was named above others that match', async ({ page, open }) => {
    const q = 'cracker boy'
    assert.ok(matching('betabyj', q).every((c) => !c.name.includes('Cracker Boy')))
    await open('?channel=betabyj')
    await jump(page, q)
    const choices = page.locator('.palette').getByRole('option')
    await choices.filter({ hasText: 'Cracker Boy' }).nth(2).waitFor()
    await page.waitForFunction(() =>
      document.querySelector('.palette [role=option] strong')?.textContent.startsWith('Cracker Boy'),
    )
    assert.equal(await choices.first().getAttribute('aria-selected'), 'true')
  })

  add('a later climb of a video says that its start is unknown', async ({ page, open }) => {
    const c = portfolios.jaredsartini.find(
      ({ name, videoId, id }) => /^Yabba/.test(name) && id !== videoId,
    )
    await open('?channel=jaredsartini')
    await page.goto(base + '?channel=jaredsartini#climb/' + c.id)
    await page.locator('.details .collection', { hasText: 'plays from the beginning' }).waitFor()
    // The first one begins with the video.
    await page.goto(base + '?channel=jaredsartini#climb/' + c.videoId)
    await page.locator('dialog h1', { hasText: 'Cole Arete' }).waitFor()
    assert.equal(await page.locator('.details .collection').count(), 0)
  })

  checks.add('every page counts climbs and areas alike', async () => {
    const page = await browser().newPage({ viewport: { width: 1440, height: 900 } })
    await localOnly(page.context())
    await page.route(service, weather())
    for (const { key, name } of channels) {
      await page.goto(base + '?channel=' + key + '&page=areas')
      const areas = await page.locator('.summary h1', { hasText: 'areas' }).innerText()
      await page.locator('.profile .toggle').click()
      const menu = page.locator('.channels a', { hasText: name })
      const climbs = portfolios[key].length.toLocaleString('en-US') + ' climbs'
      assert.equal(await menu.locator('small').innerText(), climbs + ' · ' + areas)
      await page.getByRole('button', { name: 'About Rockfolio' }).click()
      await page.locator('.welcome-profile', { hasText: climbs + ' · ' + areas }).waitFor()
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /\bentries\b|\brecordings\b|\bplaces\b/,
      )
    }
    await page.close()
  })
}
