// A content-addressed store for build products that are slow to make and fully determined by their inputs.
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'

/** Everything that could change an encoder's output without the source changing. */
export const toolchain = (versions: Record<string, string | undefined>) =>
  JSON.stringify([versions, process.platform, process.arch])

/** The address of a product: a hash over each part, with lengths so parts can't run together. */
export function key(...parts: (string | Uint8Array)[]) {
  const hash = createHash('sha256')
  for (const part of parts) {
    const bytes = typeof part === 'string' ? Buffer.from(part) : part
    hash.update(String(bytes.length) + ':').update(bytes)
  }
  return hash.digest('hex')
}

/**
 * Returns the stored product for `id`, or makes and stores it. Products are written beside their
 * final name and renamed into place, so a reader or a build running at the same time sees either
 * nothing or the whole file. A cache that can't be read or written only costs time.
 */
export function cache(dir: URL | string) {
  const folder = dir instanceof URL ? dir.pathname : dir
  let ready = false
  const used = new Set<string>()
  const get = async (id: string, make: () => Promise<Uint8Array>) => {
    used.add(id)
    const file = join(folder, id)
    try {
      const stored = readFileSync(file)
      // Nothing we make is empty, so an empty file is a write that didn't survive.
      if (stored.length) return new Uint8Array(stored)
    } catch {}
    const product = await make()
    try {
      if (!ready) mkdirSync(folder, { recursive: true })
      ready = true
      const temporary = file + '.' + process.pid + '.' + randomBytes(4).toString('hex') + '.tmp'
      writeFileSync(temporary, product)
      try {
        renameSync(temporary, file)
      } catch (error) {
        rmSync(temporary, { force: true })
        throw error
      }
    } catch {}
    return product
  }
  /**
   * Deletes what this run never asked for: photographs that changed or were removed. Only call it
   * when this run asked for everything the folder should keep, such as the build that publishes.
   */
  get.prune = () => {
    try {
      for (const name of readdirSync(folder)) if (!used.has(name)) rmSync(join(folder, name), { force: true })
    } catch {}
  }
  return get
}

/** Runs `work` over every item with at most `limit` in flight, keeping results in order. */
export async function pool<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<R>,
  limit = availableParallelism(),
) {
  const results = new Array<R>(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        results[i] = await work(items[i])
      }
    }),
  )
  return results
}
