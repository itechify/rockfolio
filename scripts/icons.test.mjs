import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { icon } from '../src/icons.ts'

const src = new URL('../src/', import.meta.url)
const names = new Set()
for (const file of readdirSync(src))
  for (const [, name] of readFileSync(new URL(file, src), 'utf8').matchAll(
    /'lucide-react\/icons\/([\w-]+)'/g,
  ))
    names.add(name)

test('shared icons draw the markup lucide-react does', async () => {
  assert.ok(names.size > 5, 'finds the icons that lists import')
  const variants = [
    { size: 14 },
    { size: 10, fill: 'white' },
    { size: 15, fill: 'currentColor', strokeWidth: 1.5 },
    { size: 13, 'aria-hidden': 'true' },
    { size: 16, role: 'img', 'aria-label': 'Partly cloudy' },
  ]
  for (const name of names) {
    const module = await import('lucide-react/icons/' + name)
    for (const { size, ...rest } of variants)
      assert.equal(
        renderToStaticMarkup(icon(module.__iconData, size, rest)),
        renderToStaticMarkup(createElement(module.default, { size, ...rest })),
        name + ' ' + JSON.stringify(rest),
      )
  }
})

test('a shared icon keeps its key', () => {
  assert.equal(icon({ name: 'x', node: [] }, 12, { key: 2 }).key, '2')
})
