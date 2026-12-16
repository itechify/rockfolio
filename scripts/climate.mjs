// A typical year at each area, from ten years of daily records: `node scripts/climate.mjs`.
// Adds areas that src/climate.json is missing. To redo one, delete its entry first.
import { readFileSync, writeFileSync } from 'node:fs'
import { areas, portfolios } from '../src/catalog.ts'

const file = new URL('../src/climate.json', import.meta.url)
const known = JSON.parse(readFileSync(file, 'utf8'))
// A gym is good all year.
const outdoors = Object.values(portfolios)
  .flat()
  .filter((c) => c.type !== 'Gym')
const used = new Set(outdoors.map((c) => c.area))
const wanted = Object.keys(areas).filter((area) => used.has(area) && areas[area].center)
const average = (numbers) => Math.round(numbers.reduce((a, b) => a + b, 0) / numbers.length)

for (const area of wanted.filter((name) => !known[name])) {
  const [longitude, latitude] = areas[area].center
  const query = new URLSearchParams({
    latitude,
    longitude,
    start_date: '2015-01-01',
    end_date: '2024-12-31',
    daily: 'temperature_2m_max,precipitation_sum',
    temperature_unit: 'fahrenheit',
    timezone: 'auto',
  })
  const response = await fetch('https://archive-api.open-meteo.com/v1/archive?' + query)
  if (!response.ok) throw new Error(area + ': ' + (await response.text()))
  const { elevation, daily } = await response.json()
  const high = []
  const wet = []
  for (let month = 1; month <= 12; month++) {
    const days = daily.time.flatMap((date, i) => (Number(date.slice(5, 7)) === month ? [i] : []))
    high.push(average(days.map((i) => daily.temperature_2m_max[i])))
    // A millimeter is enough to wet the rock.
    wet.push(average(days.map((i) => (daily.precipitation_sum[i] >= 1 ? 100 : 0))))
  }
  // `high` in °F, `wet` as the share of days with rain or snow, `elevation` in meters.
  known[area] = { elevation: Math.round(elevation), high, wet }
  const sorted = Object.keys(areas).filter((name) => known[name])
  writeFileSync(
    file,
    '{\n' +
      sorted.map((name) => `  ${JSON.stringify(name)}: ${JSON.stringify(known[name])}`).join(',\n') +
      '\n}\n',
  )
  console.log(area, high.join(' '), '|', wet.join(' '))
  // Ten years counts as about fifty calls, and the free service allows 5,000 an hour.
  await new Promise((resolve) => setTimeout(resolve, 45000))
}
