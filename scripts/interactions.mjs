// npm run build && node scripts/interactions.mjs [--runs 3] [--rate 6] [--channel jaredsartini] [--cpu] [--reduced]
// Responsiveness on a slow phone: the longest event (an INP proxy) and main-thread blocking
// for each interaction, from the production files. Lab numbers, so compare runs on one machine.
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { localOnly } from './local.mjs'
import { service, weather } from './weather.mjs'

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name)
  return i < 0 ? fallback : process.argv[i + 1]
}
const runs = Number(arg('runs', 3))
const rate = Number(arg('rate', 6))
const only = arg('channel')
// With --profile areas,saved and a build from `vite build --minify false --outDir dist-prof`,
// print the functions that took the most time in those interactions.
const profiled = arg('profile', '').split(',')
// With --trace area,areas, sum the main thread's style, layout, paint and script time in those interactions.
const traced = arg('trace', '').split(',')
// With --cpu, also report the main thread's CPU time per interaction. Unlike wall time, other
// processes competing for the machine barely change it.
const cpu = process.argv.includes('--cpu')
function cpuTime(events) {
  // The busiest renderer is the page. Others are the blank page before it or other frames.
  const mains = new Set(
    events
      .filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
      .map((e) => e.pid + ':' + e.tid),
  )
  const totals = new Map()
  for (const e of events) {
    const key = e.pid + ':' + e.tid
    if (e.name === 'RunTask' && e.ph === 'X' && mains.has(key))
      totals.set(key, (totals.get(key) ?? 0) + (e.tdur ?? 0) / 1000)
  }
  return Math.round(Math.max(0, ...totals.values()))
}
const server = await preview({
  configFile: false,
  build: { outDir: arg('dir', 'dist') },
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader'],
})

async function measure(channel) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    // Without view transitions, which software GL makes far slower to capture than a phone's GPU.
    reducedMotion: process.argv.includes('--reduced') ? 'reduce' : 'no-preference',
  })
  await localOnly(context)
  await context.route(service, weather())
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await page.addInitScript(() => {
    window.tasks = []
    window.events = []
    new PerformanceObserver((list) => window.tasks.push(...list.getEntries())).observe({
      type: 'longtask',
      buffered: true,
    })
    new PerformanceObserver((list) => window.events.push(...list.getEntries())).observe({
      type: 'event',
      durationThreshold: 16,
      buffered: true,
    })
    requestAnimationFrame(function check() {
      const row = document.querySelector('.results article .row')
      if (row?.getBoundingClientRect().top < innerHeight) performance.mark('row')
      else requestAnimationFrame(check)
    })
  })
  const result = {}
  async function stopTrace() {
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    const { stream } = await done
    let text = ''
    for (;;) {
      const { data, eof, base64Encoded } = await cdp.send('IO.read', { handle: stream })
      text += base64Encoded ? Buffer.from(data, 'base64').toString() : data
      if (eof) break
    }
    await cdp.send('IO.close', { handle: stream })
    const json = JSON.parse(text)
    return Array.isArray(json) ? json : json.traceEvents
  }
  const t0 = Date.now()
  if (traced.includes('load') || cpu)
    await cdp.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      traceConfig: {
        includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8'],
      },
    })
  if (profiled.includes('load')) {
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
    await cdp.send('Profiler.start')
  }
  await page.goto(server.resolvedUrls.local[0] + '?channel=' + channel, { waitUntil: 'commit' })
  await page.waitForFunction(() => performance.getEntriesByName('row').length)
  result.rowMs = await page.evaluate(() => Math.round(performance.getEntriesByName('row')[0].startTime))
  await page.waitForFunction(() => document.querySelector('.pin'), null, { timeout: 60000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  if (traced.includes('load') || cpu) {
    const events = await stopTrace()
    if (traced.includes('load')) traceReport('load', events)
    if (cpu) result.loadCpu = cpuTime(events)
  }
  if (profiled.includes('load')) report('load', (await cdp.send('Profiler.stop')).profile)
  result.loadTbt = await page.evaluate(() =>
    window.tasks.reduce((n, t) => n + Math.max(0, t.duration - 50), 0),
  )
  result.loadLongest = await page.evaluate(() =>
    Math.round(Math.max(0, ...window.tasks.map((t) => t.duration))),
  )

  /** Runs `act`, waits for quiet, then reports the slowest event and blocking time since. */
  async function time(name, act, settle = 600) {
    const mark = await page.evaluate(() => performance.now())
    const profiling = profiled.includes(name)
    if (profiling) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
      await cdp.send('Profiler.start')
    }
    const tracing = traced.includes(name) || cpu
    if (tracing)
      await cdp.send('Tracing.start', {
        transferMode: 'ReturnAsStream',
        traceConfig: {
          includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8'],
        },
      })
    await act()
    // Wait until two animation frames pass without a long task.
    await page.waitForTimeout(settle)
    await page.evaluate(
      () =>
        new Promise((done) => {
          let last = performance.now()
          requestAnimationFrame(function frame(t) {
            if (t - last < 100) return done()
            last = t
            requestAnimationFrame(frame)
          })
        }),
    )
    const { inp, tbt } = await page.evaluate((mark) => {
      const events = window.events.filter((e) => e.startTime >= mark && e.interactionId)
      const tasks = window.tasks.filter((t) => t.startTime >= mark)
      return {
        inp: Math.max(0, ...events.map((e) => e.duration)),
        tbt: Math.round(tasks.reduce((n, t) => n + Math.max(0, t.duration - 50), 0)),
      }
    }, mark)
    if (tracing) {
      const events = await stopTrace()
      if (traced.includes(name)) traceReport(name, events)
      if (cpu) result[name + 'Cpu'] = cpuTime(events)
    }
    if (profiling) report(name, (await cdp.send('Profiler.stop')).profile)
    result[name + 'Inp'] = inp
    result[name + 'Tbt'] = tbt
  }

  const search = page.locator('input[type=search]')
  await time('type', async () => {
    await search.tap()
    await page.keyboard.type('moon', { delay: 120 })
  })
  await time('clear', async () => {
    await page.locator('button[aria-label="Clear search"]').tap()
  })
  await page.locator('.reveal-map, .results').first().waitFor()
  await search.evaluate((el) => el.blur())
  await time('gradeOpen', () => page.locator('.dropdown.grade-filter > button').first().tap())
  await time('grade', () => page.locator('.bars button:not([disabled])').nth(3).tap())
  await page.keyboard.press('Escape')
  await time('moreOpen', () => page.locator('.dropdown.more-filters > button').tap())
  await time('type2', () => page.locator('.dropdown.more-filters .popover button').last().tap())
  await page.keyboard.press('Escape')
  await time('clearFilters', () => page.getByRole('button', { name: 'Clear filters' }).tap())
  await time('scroll', async () => {
    for (let i = 0; i < 12; i++) {
      await page.locator('.results').evaluate((el) => el.scrollBy(0, 400))
      await page.waitForTimeout(80)
    }
  })
  await page.locator('.results').evaluate((el) => el.scrollTo(0, 0))
  await page.waitForTimeout(300)
  await time('save', async () => {
    for (let i = 0; i < 6; i++) {
      await page.locator('.results article button.save:not(.marked)').first().tap()
      await page.waitForTimeout(150)
    }
  })
  await time('open', () => page.locator('.results article .row').first().tap(), 1200)
  await page.locator('dialog[open] .watch').waitFor()
  await time('close', () => page.locator('.watch .close').tap(), 1200)
  await page.locator('dialog').waitFor({ state: 'detached' })
  await time('allChannels', () => page.locator('.search-scope button').nth(1).tap(), 1200)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await time('areas', () => page.locator('nav a').nth(1).tap(), 1500)
  await page.locator('.area-choice a').first().waitFor()
  await time('area', () => page.locator('.area-choice a.area').first().tap(), 1500)
  await time('compare', () => page.locator('nav a').nth(2).tap(), 1500)
  await time('saved', () => page.locator('nav a').nth(3).tap(), 1500)
  await time('savedType', async () => {
    await page.locator('input[type=search]').tap()
    await page.keyboard.type('the', { delay: 120 })
  })
  await time('explore', () => page.locator('nav a').nth(0).tap(), 1500)
  const map = page.locator('.map canvas')
  await time(
    'pan',
    async () => {
      const box = await map.boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      for (let i = 1; i <= 10; i++) await page.mouse.move(x - i * 15, y - i * 6)
      await page.mouse.up()
      for (let i = 0; i < 4; i++) {
        await page.mouse.wheel(0, -240)
        await page.waitForTimeout(150)
      }
    },
    2000,
  )
  result.totalS = Math.round((Date.now() - t0) / 1000)
  await context.close()
  return result
}

function traceReport(name, events) {
  const main = events.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
  const sums = new Map()
  const mine = events.filter((e) => e.ph === 'X' && e.tid === main?.tid && e.pid === main?.pid)
  for (const e of mine) sums.set(e.name, (sums.get(e.name) ?? 0) + e.dur / 1000)
  // The longest tasks, with what took most of each.
  const t0 = Math.min(...mine.map((e) => e.ts))
  const tasks = mine.filter((e) => e.name === 'RunTask' && e.dur > 50000).sort((a, b) => b.dur - a.dur)
  for (const task of tasks.slice(0, 6)) {
    const inside = new Map()
    for (const e of mine)
      if (e !== task && e.ts >= task.ts && e.ts + e.dur <= task.ts + task.dur) {
        const label =
          e.name === 'FunctionCall' || e.name === 'EvaluateScript'
            ? e.name +
              ' ' +
              (e.args?.data?.url ?? '').split('/').at(-1) +
              ':' +
              (e.args?.data?.functionName ?? '')
            : e.name
        inside.set(label, (inside.get(label) ?? 0) + e.dur / 1000)
      }
    const top = [...inside].sort((a, b) => b[1] - a[1]).slice(0, 5)
    console.log(
      '  task at ' +
        ((task.ts - t0) / 1000).toFixed(0) +
        ' ms, ' +
        (task.dur / 1000).toFixed(0) +
        ' ms: ' +
        top.map(([k, v]) => k + ' ' + v.toFixed(0)).join(', '),
    )
  }
  const wanted = [
    'RunTask',
    'EventDispatch',
    'FunctionCall',
    'TimerFire',
    'FireAnimationFrame',
    'RunMicrotasks',
    'V8.GC_SCAVENGER',
    'MajorGC',
    'MinorGC',
    'UpdateLayoutTree',
    'Layout',
    'PrePaint',
    'Paint',
    'Layerize',
    'Commit',
    'HitTest',
    'ParseHTML',
    'v8.compile',
    'EvaluateScript',
    'v8.callFunction',
  ]
  console.log(
    '\n== trace ' +
      name +
      '\n' +
      wanted
        .filter((k) => sums.has(k))
        .map((k) => sums.get(k).toFixed(0).padStart(6) + ' ms  ' + k)
        .join('\n'),
  )
}
function report(name, { nodes, samples, timeDeltas }) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const self = new Map()
  const total = new Map()
  const parent = new Map()
  for (const n of nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const label = (n) => {
    const f = n.callFrame
    return (f.functionName || '(anon)') + ' ' + f.url.split('/').at(-1) + ':' + (f.lineNumber + 1)
  }
  samples.forEach((id, i) => {
    const dt = (timeDeltas[i] ?? 0) / 1000
    const n = byId.get(id)
    const key = label(n)
    self.set(key, (self.get(key) ?? 0) + dt)
    const seen = new Set()
    for (let at = id; at !== undefined; at = parent.get(at)) {
      const k = label(byId.get(at))
      if (seen.has(k)) continue
      seen.add(k)
      total.set(k, (total.get(k) ?? 0) + dt)
    }
  })
  const top = (map, n) =>
    [...map]
      .filter(([k]) => !/^\((idle|program|root)\)|react-|maplibre-gl-| :\d+$/.test(k))
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => v.toFixed(0).padStart(6) + ' ms  ' + k)
      .join('\n')
  console.log('\n== ' + name + ' self\n' + top(self, 25) + '\n== ' + name + ' total\n' + top(total, 40))
}

try {
  for (const channel of only ? [only] : ['betabyj', 'jaredsartini']) {
    const all = []
    for (let i = 0; i < runs; i++) all.push(await measure(channel))
    const median = (key) => {
      const values = all.map((run) => run[key]).sort((a, b) => a - b)
      return values[Math.floor(values.length / 2)]
    }
    if (arg('json')) {
      const { appendFileSync } = await import('node:fs')
      for (const run of all) appendFileSync(arg('json'), JSON.stringify({ channel, ...run }) + '\n')
    }
    console.log(channel, 'CPU ' + rate + 'x')
    console.table(
      Object.fromEntries(
        Object.keys(all[0]).map((key) => [key, [...all.map((r) => r[key]), median(key)]]),
      ),
    )
  }
} finally {
  await browser.close()
  await server.close()
}
