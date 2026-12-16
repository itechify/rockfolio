// Finds the Mountain Project number of climbs that link to OpenBeta, which keeps it from when the two
// shared their data. Files exported from Mountain Project name climbs by these numbers.
// Run after adding guide links: node scripts/routes.mjs
import { writeFileSync } from 'node:fs'
import { portfolios } from '../src/catalog.ts'

const climbs = Object.values(portfolios).flat()
const pageOf = (c) => c.guide.match(/openbeta\.io\/climb\/([\da-f-]{36})/)?.[1]
const pages = [...new Set(climbs.map(pageOf).filter(Boolean))]
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function ask(query, tries = 6) {
  const answer = await fetch('https://api.openbeta.io', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'climbing-atlas-build' },
    body: JSON.stringify({ query }),
  }).catch(() => null)
  const data = answer?.ok && (await answer.json()).data
  if (data) return data
  if (!tries) throw Error('OpenBeta is not answering')
  await wait(5000)
  return ask(query, tries - 1)
}

const numbers = new Map()
for (let i = 0; i < pages.length; i += 40) {
  const asked = pages
    .slice(i, i + 40)
    .map((id, n) => `c${n}: climb(uuid: "${id}") { uuid metadata { mp_id } }`)
  for (const climb of Object.values(await ask('{' + asked.join(' ') + '}')))
    if (/^\d+$/.test(climb?.metadata.mp_id)) numbers.set(climb.uuid, Number(climb.metadata.mp_id))
  await wait(1000)
}
const found = climbs.flatMap((c) => (numbers.has(pageOf(c)) ? [[c.id, numbers.get(pageOf(c))]] : []))
writeFileSync(
  new URL('../src/routes.json', import.meta.url),
  JSON.stringify(Object.fromEntries(found), null, 2) + '\n',
)
console.log(found.length + ' climbs, from ' + numbers.size + ' of ' + pages.length + ' pages')
