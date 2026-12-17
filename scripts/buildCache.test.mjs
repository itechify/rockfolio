import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cache, key, pool } from './buildCache.ts'

const folder = () => join(mkdtempSync(join(tmpdir(), 'rockfolio-cache-')), 'nested')
const cleanup = (dir) => rmSync(join(dir, '..'), { recursive: true })

test('keys change with any part and keep parts apart', () => {
  assert.equal(key('a', 'b'), key('a', 'b'))
  assert.notEqual(key('a', 'b'), key('ab', ''))
  assert.notEqual(key('a', 'b'), key('a', 'c'))
  assert.notEqual(key('a', new Uint8Array([1])), key('a', new Uint8Array([2])))
})

test('a stored product is reused and a new key makes a new one', async () => {
  const dir = folder()
  const get = cache(dir)
  let made = 0
  const make = (text) => async () => (made++, new TextEncoder().encode(text))
  assert.equal(new TextDecoder().decode(await get('one', make('first'))), 'first')
  // A second build, and so a second reader, finds it without making it.
  assert.equal(new TextDecoder().decode(await cache(dir)('one', make('second'))), 'first')
  assert.equal(new TextDecoder().decode(await get('two', make('other'))), 'other')
  assert.equal(made, 2)
  assert.deepEqual(readdirSync(dir).sort(), ['one', 'two'])
  cleanup(dir)
})

test('empty or unwritable entries are made again instead of trusted', async () => {
  const dir = folder()
  const get = cache(dir)
  await get('x', async () => new Uint8Array([1]))
  writeFileSync(join(dir, 'x'), '')
  assert.deepEqual([...(await cache(dir)('x', async () => new Uint8Array([7])))], [7])
  // A folder that can't exist only costs time.
  const blocked = cache(join(dir, 'x', 'inside'))
  assert.deepEqual([...(await blocked('y', async () => new Uint8Array([9])))], [9])
  cleanup(dir)
})

test('builds running together never leave a partial file', async () => {
  const dir = folder()
  const big = new Uint8Array(1 << 20).fill(5)
  await Promise.all(Array.from({ length: 8 }, () => cache(dir)('same', async () => big.slice())))
  assert.deepEqual(readdirSync(dir), ['same'])
  assert.equal((await cache(dir)('same', async () => new Uint8Array(1))).length, big.length)
  cleanup(dir)
})

test('pruning keeps only what the run asked for', async () => {
  const dir = folder()
  const old = cache(dir)
  await old('gone', async () => new Uint8Array([1]))
  const get = cache(dir)
  await get('kept', async () => new Uint8Array([2]))
  get.prune()
  assert.deepEqual(readdirSync(dir), ['kept'])
  assert.ok(existsSync(join(dir, 'kept')))
  cleanup(dir)
})

test('the pool bounds work in flight and keeps order', async () => {
  let running = 0
  let peak = 0
  const out = await pool(
    [...Array(20).keys()],
    async (n) => {
      peak = Math.max(peak, ++running)
      await new Promise((resolve) => setTimeout(resolve, 2))
      running--
      return n * 2
    },
    3,
  )
  assert.equal(peak, 3)
  assert.deepEqual(out, [...Array(20).keys()].map((n) => n * 2))
  assert.deepEqual(await pool([], async () => 1), [])
})
