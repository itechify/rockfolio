// Keep all browser journeys local, including requests made by the published service worker.
// A flat tile lets the offline area download exercise Cache Storage without calling Mapzen.
import sharp from 'sharp'
import { whatsNew, seenKey } from '../src/whatsNew.ts'
const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#800000' } })
  .png()
  .toBuffer()

export async function localOnly(context, { firstVisit = false, showUpdates = false } = {}) {
  if (!firstVisit)
    await context.addInitScript(
      ({ key, seen }) => {
        if (window !== window.top) return
        localStorage.setItem('rockfolio:welcome', '1')
        if (seen) localStorage.setItem(key, JSON.stringify(seen))
      },
      { key: seenKey, seen: showUpdates ? null : whatsNew.map((entry) => entry.id) },
    )
  await context.route(/^https:/, (route) => {
    const url = new URL(route.request().url())
    const headers = { 'access-control-allow-origin': '*' }
    if (url.pathname.startsWith('/elevation-tiles-prod/'))
      return route.fulfill({ headers, body: tile, contentType: 'image/png' })
    if (url.hostname === 'tiles.openfreemap.org') {
      if (url.pathname === '/planet')
        return route.fulfill({
          headers,
          json: { tiles: ['https://tiles.openfreemap.org/{z}/{x}/{y}.pbf'] },
        })
      return route.fulfill({ headers, body: '' })
    }
    return route.abort()
  })
}
