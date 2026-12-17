// Keep all browser journeys local, including requests made by the published service worker.
// A flat tile lets the offline area download exercise Cache Storage without calling Mapzen.
import sharp from 'sharp'
const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#800000' } })
  .png()
  .toBuffer()

export async function localOnly(context, { firstVisit = false } = {}) {
  if (!firstVisit)
    await context.addInitScript(() => {
      if (window === window.top) localStorage.setItem('rockfolio:welcome', '1')
    })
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
