// Checks on the built site: link previews and browsing without a connection.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { climbs, otherBeta, portfolios } from '../src/catalog.ts'

const outDir = mkdtempSync(join(tmpdir(), 'rockfolio-'))
let server, browser
try {
  await build({ build: { outDir, emptyOutDir: true }, logLevel: 'error' })
  const page = (id) => readFileSync(join(outDir, 'climb', id, 'index.html'), 'utf8')
  for (const c of [...climbs, ...portfolios.jaredsartini]) {
    assert.match(page(c.id), /<meta property="og:image" content="https:\/\/[^"]+\.webp" \/>/)
    assert.ok(page(c.id).includes('#climb/' + c.id + '"'))
  }
  server = await preview({
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  })
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const tab = await context.newPage()
  tab.setDefaultTimeout(8000)
  const errors = []
  tab.on('pageerror', (e) => errors.push(e.message))
  // A preview page forwards to its climb, and Back does not return to it.
  const guest = portfolios.jaredsartini.find((c) => c.id.includes('~2'))
  await tab.goto(base)
  await tab.goto(base + 'climb/' + guest.id + '/')
  await tab.waitForURL('**/?channel=jaredsartini#climb/' + guest.id)
  assert.equal(await tab.locator('dialog h1').innerText(), guest.name)
  await tab.goBack()
  await tab.waitForURL(base)
  await tab.locator('.row').first().waitFor()
  // Comparisons keep the marked starts that follow the page address.
  const pair = climbs.find(otherBeta)
  assert.match(
    readFileSync(join(outDir, 'compare', pair.id, 'index.html'), 'utf8'),
    /og:image" content="https:\/\/[^"]+\/pair\.jpg"/,
  )
  await tab.goto(base + 'compare/' + pair.id + '/#2/4')
  await tab.waitForURL('**/?channel=betabyj#compare/' + pair.id + '/2/4')
  assert.equal(await tab.locator('.credit small').last().innerText(), '0:04')
  await tab.goto(base)
  await tab.locator('.row').first().waitFor()
  // A climb without its channel opens in the right one.
  await tab.goto(base + '#climb/' + guest.id)
  await tab.waitForURL('**/?channel=jaredsartini#climb/' + guest.id)

  await tab.goto(base)
  await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await tab.reload()
  await tab.locator('.row').first().waitFor()
  await tab.locator('.pin').first().waitFor({ state: 'attached' })
  await tab.waitForFunction(() => document.querySelector('.thumbnail img')?.naturalWidth > 0)
  await tab.waitForTimeout(2500)
  await context.setOffline(true)
  await tab.reload()
  await tab.locator('.row').first().waitFor()
  assert.equal(await tab.locator('.row').count(), climbs.length)
  await tab.waitForFunction(() => document.querySelector('.thumbnail img')?.naturalWidth > 0)
  await tab.locator('.pin').first().waitFor({ state: 'attached' })
  assert.equal(await tab.locator('.map-error').count(), 0, 'The visited map should still load')
  // Past this point errors can come from inside the YouTube player.
  assert.deepEqual(errors, [])
  if (process.env.SHOT) {
    await tab.waitForTimeout(3000)
    await tab.screenshot({ path: process.env.SHOT })
  }
  await tab.locator('.row').first().click()
  await tab.locator('.offline').filter({ hasText: 'offline' }).waitFor()
  assert.equal(await tab.locator('dialog iframe').count(), 0)
  await context.setOffline(false)
  await tab.locator('dialog iframe').waitFor()
  await context.setOffline(true)
  await tab.waitForTimeout(200)
  assert.equal(await tab.locator('dialog iframe').count(), 1, 'A loaded video must stay')
  await tab.goto(base + '?channel=jaredsartini&area=Bishop')
  await tab
    .locator('.summary h1')
    .filter({ hasText: /^\d+ climbs$/ })
    .waitFor()
  await tab.goto(base + 'climb/' + guest.id + '/')
  await tab.locator('dialog h1').filter({ hasText: guest.name }).waitFor()
  console.log('Published build passed')
} finally {
  await browser?.close()
  await server?.close()
  rmSync(outDir, { recursive: true, force: true })
}
