// Keep all browser journeys local, including requests made by the published service worker.
// A flat tile lets the offline area download exercise Cache Storage without calling Mapzen.
import sharp from 'sharp'
import { whatsNew, seenKey } from '../src/whatsNew.ts'
const tile = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#800000' } })
  .png()
  .toBuffer()

/** SAFARI_FOCUS=1 presses buttons and links as Safari does, which leaves them without focus unless
 * they have a tabindex. Focus goes to what holds them, or nowhere. */
export function safariFocus() {
  addEventListener(
    'mousedown',
    (e) => {
      const pressed = e.target.closest?.('button, a, summary')
      if (!pressed || pressed.hasAttribute('tabindex')) return
      e.preventDefault()
      const holder = pressed.parentElement.closest('[tabindex]')
      if (holder) holder.focus({ preventScroll: true })
      else document.activeElement?.blur()
    },
    true,
  )
}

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
  if (process.env.SAFARI_FOCUS) await context.addInitScript(safariFocus)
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

/** The system clipboard is shared by every check running in the browser, so one check could read
 * a link another just copied. Keep copied text in the tab instead. */
export async function ownClipboard(context) {
  await context.addInitScript(() => {
    // Frames without a clipboard, such as embedded players, have nothing to replace.
    if (!navigator.clipboard) return
    const key = 'test:clipboard'
    Object.assign(navigator.clipboard, {
      writeText: async (text) => sessionStorage.setItem(key, String(text)),
      readText: async () => sessionStorage.getItem(key) ?? '',
    })
  })
}

/** An area's trip actions, forecast and walk wait in its guide, which starts closed. */
export async function openGuide(page) {
  const toggle = page.locator('.guide-toggle')
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}
/** The page with every text at twice its size, as a phone's setting makes it. */
export const doubleText = (page) =>
  page.evaluate(() => {
    const sizes = [...document.querySelectorAll('body, body *')].map((el) => [
      el,
      parseFloat(getComputedStyle(el).fontSize),
    ])
    for (const [el, size] of sizes) el.style.setProperty('font-size', size * 2 + 'px', 'important')
    // Chromium keeps the old answer of a container query in em when only the text size changes. A
    // phone has its text size before the page is drawn.
    const containers = sizes
      .map(([el]) => el)
      .filter((el) => getComputedStyle(el).containerType !== 'normal')
    for (const el of containers) el.style.containerType = 'normal'
    document.body.getBoundingClientRect()
    for (const el of containers) el.style.containerType = ''
  })
