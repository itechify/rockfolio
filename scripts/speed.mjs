// npm run build && node scripts/speed.mjs --phone
// Cold loads, separate from the offline shell. Vite's preview API uses an ephemeral port.
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

const phone = process.argv.includes('--phone')
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})
async function measure(channel) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  await localOnly(context)
  await context.route(service, weather())
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 1_600_000 / 8,
    uploadThroughput: 750_000 / 8,
  })
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(1000)
    window.tasks = []
    new PerformanceObserver((list) => window.tasks.push(...list.getEntries())).observe({
      type: 'longtask',
      buffered: true,
    })
    new PerformanceObserver((list) => (window.lcp = list.getEntries().at(-1).startTime)).observe({
      type: 'largest-contentful-paint',
      buffered: true,
    })
    function check() {
      const photo = document.querySelector('.row img')
      const row = photo?.closest('article')
      if (
        row &&
        !performance.getEntriesByName('row-visible').length &&
        row.getBoundingClientRect().top < innerHeight &&
        Number(getComputedStyle(row).opacity) > 0
      )
        performance.mark('row-visible')
      if (!performance.getEntriesByName('row').length && photo?.complete && photo.naturalWidth)
        performance.mark('row')
      if (
        !performance.getEntriesByName('pin').length &&
        document.querySelector('.pin:not([tabindex="-1"])')?.offsetWidth
      )
        performance.mark('pin')
      if (!['row-visible', 'row', 'pin'].every((name) => performance.getEntriesByName(name).length))
        requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  await page.goto(server.resolvedUrls.local[0] + '?channel=' + channel, { waitUntil: 'commit' })
  await page.waitForFunction(() =>
    ['row-visible', 'row', 'pin'].every((name) => performance.getEntriesByName(name).length),
  )
  // The browser can report idle while the map module is still evaluating.
  // Include requests started when its pins and the nearby rows first appear.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.pin img, .row img[src]')].every((img) => img.complete),
  )
  await page.waitForLoadState('networkidle')
  const result = await page.evaluate(() => {
    const ms = (name) => Math.round(performance.getEntriesByName(name)[0].startTime)
    const bytes = {
      html: performance.getEntriesByType('navigation')[0].transferSize,
      js: 0,
      css: 0,
      font: 0,
      image: 0,
      other: 0,
    }
    let rawBytes = 0,
      requests = 1
    for (const r of performance.getEntriesByType('resource')) {
      if (new URL(r.name).origin !== location.origin) continue
      requests++
      const type = r.name.split('.').at(-1)
      if (type === 'js') rawBytes += r.decodedBodySize
      bytes[
        type === 'js' || type === 'css'
          ? type
          : type === 'woff2'
            ? 'font'
            : /^(webp|jpg|png|svg)$/.test(type)
              ? 'image'
              : 'other'
      ] += r.transferSize
    }
    const fcp = ms('first-contentful-paint')
    // Lab TBT from FCP through network idle, before the first input.
    const tasks = window.tasks.filter((t) => t.startTime >= fcp)
    return {
      fcpMs: fcp,
      lcpMs: Math.round(window.lcp),
      visibleMs: ms('row-visible'),
      rowMs: ms('row'),
      pinMs: ms('pin'),
      tasks: tasks.length,
      tbtMs: tasks.reduce((n, t) => n + t.duration - 50, 0),
      requests,
      ...bytes,
      rawBytes,
    }
  })
  const { usedSize } = await session.send('Runtime.getHeapUsage')
  result.heapMiB = +(usedSize / 2 ** 20).toFixed(1)
  if (phone) {
    // Start in the document, so Playwright's round trip isn't part of the measurement.
    // Sample the first frame with the new content, not the end of the animation.
    async function latency(selector, changed, query) {
      const target = page.locator(selector).first()
      await target.evaluate(
        (el, { changed, query }) => {
          const before = document.querySelector(changed)?.textContent
          window.latency = undefined
          el.addEventListener(
            query ? 'input' : 'click',
            (e) => {
              requestAnimationFrame(function check() {
                const next = document.querySelector(changed)
                if (next?.offsetWidth && next.textContent !== before)
                  window.latency = Math.round(performance.now() - e.timeStamp)
                else requestAnimationFrame(check)
              })
            },
            { once: true },
          )
        },
        { changed, query },
      )
      if (query) await target.fill(query)
      else await target.tap()
      await page.waitForFunction(() => window.latency !== undefined)
      return page.evaluate(() => window.latency)
    }
    result.openMs = await latency('.row', 'dialog[open] .watch')
    await page.locator('.watch .close').tap()
    await page.locator('dialog').waitFor({ state: 'detached' })
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    )
    result.pageMs = await latency('nav a:nth-child(2)', '.area-choice a')
    await page.locator('.best-bets [role=status]:has-text("Weekend forecasts available")').waitFor()
    result.areaMs = await latency('.area-choice a.area[href*="joshua-tree"]', '.area-guide')
    result.searchMs = await latency('input[type=search]', '.summary h1', 'v4')
  }
  await context.close()
  return result
}

try {
  for (const channel of ['betabyj', 'jaredsartini']) {
    const runs = []
    for (let i = 0; i < 3; i++) runs.push(await measure(channel))
    console.log(channel)
    const median = (key) => runs.map((run) => run[key]).sort((a, b) => a - b)[1]
    console.table({
      ...runs,
      median: Object.fromEntries(Object.keys(runs[0]).map((key) => [key, median(key)])),
    })
  }
} finally {
  await browser.close()
  await server.close()
}
