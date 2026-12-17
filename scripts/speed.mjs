// Run after npm run build. Measure cold page loads separately from the offline shell download.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { localOnly } from './local.mjs'

const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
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
    function check() {
      const photo = document.querySelector('.row img')
      if (!performance.getEntriesByName('row').length && photo?.complete && photo.naturalWidth)
        performance.mark('row')
      if (
        !performance.getEntriesByName('pin').length &&
        document.querySelector('.pin:not([tabindex="-1"])')?.offsetWidth
      )
        performance.mark('pin')
      if (performance.getEntriesByType('mark').filter((m) => ['row', 'pin'].includes(m.name)).length < 2)
        requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  await page.goto(server.resolvedUrls.local[0] + '?channel=' + channel, { waitUntil: 'commit' })
  await page.waitForFunction(() =>
    ['row', 'pin'].every((name) => performance.getEntriesByName(name).length),
  )
  const result = await page.evaluate(() => {
    const js = performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js'))
    const ms = (name) => Math.round(performance.getEntriesByName(name)[0].startTime)
    return {
      rowMs: ms('row'),
      pinMs: ms('pin'),
      jsBytes: js.reduce((sum, r) => sum + r.encodedBodySize, 0),
      rawBytes: js.reduce((sum, r) => sum + r.decodedBodySize, 0),
    }
  })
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
