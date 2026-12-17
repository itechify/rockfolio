import test from 'node:test'
import assert from 'node:assert/strict'
import { gradeFilters, portfolios } from '../src/catalog.ts'
import { noMarks } from '../src/marks.ts'
import { projectWarmup, warmupDistance, withWarmup } from '../src/warmup.ts'

test('Beta by J keeps the V grade and finds a warm-up on the project boulder', () => {
  const list = portfolios.betabyj
  const project = list.find((c) => c.id === 'NGwaMvVSyHs')
  const pick = projectWarmup(project, list, noMarks)
  assert.equal(pick.climb.name, 'Sentinel')
  assert.equal(pick.climb.grade, 'V2')
  assert.equal(pick.reason, 'Same boulder')
  assert.equal(pick.meters, 0)
  assert.equal(warmupDistance(pick.meters, false), 'Under 50 ft')
})

test('BoulderingGems keeps the guide credit and counts YDS steps across a number change', () => {
  const list = portfolios.boulderinggems
  const project = list.find((c) => c.id === 'J-44OzmCRF0')
  const pick = projectWarmup(project, list, noMarks)
  const items = [project]
  assert.deepEqual(withWarmup(pick.climb, items), [pick.climb, project])
  assert.deepEqual(withWarmup(undefined, items), [project])
  assert.equal(project.grade, '5.12b')
  assert.equal(pick.climb.type, 'Route')
  assert.equal(pick.climb.grade, '5.11d')
  assert.equal(pick.gap, 2)
  assert.equal(pick.climb.gradeFrom, 'OpenBeta')
  assert.equal(pick.climb.rating, null)
  assert.equal(pick.reason, 'Same sector')
  assert.equal(warmupDistance(pick.meters, true), '150 m')
  assert.equal(warmupDistance(pick.meters, false), '500 ft')
})

function climb(id, grade, options = {}) {
  return {
    id,
    grade,
    filters: gradeFilters(grade),
    area: 'Bishop',
    type: 'Boulder',
    crag: 'West Rock',
    sector: 'West',
    precise: true,
    point: [0, 0],
    rating: null,
    ...options,
  }
}
const project = climb('project', 'V6')
const pick = (...others) => projectWarmup(project, others, noMarks)?.climb

test('within two to four grades prefer rock, sector, distance, then rating', () => {
  const next = climb('next', 'V2', { crag: 'Next', point: [0.001, 0] })
  const rock = climb('rock', 'V4', { point: [0.002, 0] })
  const away = climb('away', 'V3', { sector: 'East', crag: 'East Rock', rating: 4 })
  const classic = { ...next, id: 'classic', rating: 4 }
  const close = { ...next, id: 'close', point: [0.0005, 0] }
  assert.equal(pick(away, next, rock), rock)
  assert.equal(pick(away, next), next)
  assert.equal(pick(classic, close), close)
  assert.equal(pick(next, classic), classic)
})

test('the easiest fallback must be below the whole project grade', () => {
  const easy = climb('easy', 'V-Easy')
  const near = climb('near', 'V5')
  const ideal = climb('ideal', 'V3/4', { point: [0.004, 0] })
  assert.equal(pick(easy, near, ideal), ideal)
  assert.equal(pick(easy, near), easy)
  assert.equal(pick(near), near)
  assert.equal(pick(climb('split', 'V5/6'), climb('unknown', ''), climb('hard', 'V7')), undefined)
  assert.equal(projectWarmup(climb('split', 'V5-6'), [near], noMarks), undefined)
})

test('stay nearby and on the same scale and discipline, even for YDS-graded boulders', () => {
  assert.equal(
    pick(
      climb('route', 'V3', { type: 'Route' }),
      climb('yds', '5.8'),
      climb('far', 'V4', { point: [0.008, 0] }),
      climb('gone', 'V4', { point: null }),
      climb('elsewhere', 'V4', { area: 'Other' }),
      climb('color', 'V-Blue'),
    ),
    undefined,
  )
  const yds = climb('slab', '5.11a')
  const lower = climb('low', '5.10a/b')
  assert.equal(projectWarmup(yds, [climb('unknown', '5.10'), lower], noMarks).climb, lower)
  const font = climb('font', '7a/+')
  assert.equal(projectWarmup(font, [climb('v', 'V4'), climb('f', '6c')], noMarks).gap, 2)
})

test('area centers never imply a short walk and estimates lose to located fallbacks', () => {
  const estimate = climb('estimate', 'V3', { precise: false })
  const known = climb('known', 'V5', { point: [0.002, 0] })
  assert.equal(pick(estimate, known), known)
  assert.equal(pick({ ...estimate, crag: '', sector: '' }), undefined)
  assert.equal(projectWarmup(project, [estimate], noMarks).meters, undefined)
  assert.equal(projectWarmup({ ...project, precise: false }, [known], noMarks).meters, undefined)
  assert.equal(projectWarmup({ ...project, point: null }, [known], noMarks), undefined)
})

test('never repeat a pinned project, hidden send or another angle of either', () => {
  const angle = climb('vlwP9nAzZB4', 'V3')
  const other = climb('GKah5xqgZb0', 'V3')
  const catalog = [angle, other]
  assert.equal(projectWarmup(project, catalog, { ...noMarks, sent: [angle.id] }), undefined)
  assert.equal(projectWarmup(project, catalog, noMarks, [angle.id]), undefined)
  assert.equal(projectWarmup({ ...project, id: other.id }, catalog, noMarks), undefined)
  assert.ok(projectWarmup(project, catalog, { ...noMarks, sent: [angle.id], saved: [angle.id] }))
})
