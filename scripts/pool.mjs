// Runs independent browser checks a few at a time. Each check opens its own browser
// context, so checks share nothing but the browser process and the local server.
// BROWSER_JOBS sets how many run at once (default 3; 1 runs them one by one, in order).
// TIMING=1 prints how long each check took.
// CHECKS=a,b runs only the checks with those names, or CHECKS='a|b' when a name has a comma (end a
// single one with |); REPEAT=n queues each check n times,
// to chase a flaky one. Both default to everything, once.
// KEEP_GOING=1 runs the rest after a failure too, to see them all.

const jobs = Math.max(1, Number(process.env.BROWSER_JOBS) || 3)
const timing = !!process.env.TIMING
const keepGoing = !!process.env.KEEP_GOING
const only = process.env.CHECKS?.split(process.env.CHECKS.includes('|') ? '|' : ',')
  .map((name) => name.trim())
  .filter(Boolean)
const chosen = (name) => !only?.length || only.includes(name)
const repeat = Math.max(1, Number(process.env.REPEAT) || 1)
const seconds = (ms) => (ms / 1000).toFixed(1) + 's'

export function suite(title) {
  const queue = []
  const times = []
  const unknown = new Set(only)
  const started = performance.now()
  async function time(name, run) {
    const start = performance.now()
    try {
      await run()
    } catch (e) {
      e.message = name + ': ' + e.message
      throw e
    }
    const ms = performance.now() - start
    times.push([name, ms])
    if (timing) console.log('[time] ' + name + ' ' + seconds(ms))
  }
  return {
    /** Queue a check that is safe to run beside others. Long ones start first, so
     * that they do not end up running alone at the end. */
    add(name, run, { long = false } = {}) {
      unknown.delete(name)
      if (!chosen(name)) return
      for (let i = 0; i < repeat; i++) {
        const at = long && jobs > 1 ? queue.findIndex((c) => !c.long) : -1
        queue.splice(at < 0 ? queue.length : at, 0, { name, run, long })
      }
    },
    /** Run a check by itself, for example one that budgets milliseconds. */
    async alone(name, run) {
      unknown.delete(name)
      if (chosen(name)) for (let i = 0; i < repeat; i++) await time(name, run)
    },
    /** Run everything queued. The first failure stops new checks from starting. */
    async run() {
      if (unknown.size) throw Error('No such check: ' + [...unknown].join(', '))
      const pending = queue.splice(0)
      let failure
      const worker = async () => {
        while (pending.length && (keepGoing || !failure)) {
          const { name, run } = pending.shift()
          try {
            await time(name, run)
          } catch (e) {
            if (failure) console.error(e)
            else failure = e
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(jobs, pending.length) }, worker))
      if (failure) throw failure
      if (timing)
        for (const [name, ms] of times.toSorted((a, b) => b[1] - a[1]).slice(0, 8))
          console.log('[slowest] ' + seconds(ms) + ' ' + name)
      console.log(
        title + ' passed in ' + seconds(performance.now() - started) + ', ' + jobs + ' at once',
        ...(only?.length ? ['(' + times.length + ' runs of ' + only.join(', ') + ')'] : []),
      )
    },
  }
}
