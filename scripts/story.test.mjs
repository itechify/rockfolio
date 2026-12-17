import assert from 'node:assert/strict'
import test from 'node:test'
import { portfolios } from '../src/catalog.ts'
import { noMarks, toggleSent } from '../src/marks.ts'
import { sendStory } from '../src/story.ts'

const [a, b] = portfolios.boulderinggems.filter((c) => c.name === 'Tour de France')
const sent = (date) => toggleSent(noMarks, a.id, date)
const session = (c, day, attempts) => ({
  started: new Date(day + 'T23:30').getTime(),
  entries: { [c.id]: { attempts } },
})

test('sorts local session dates, merging tries across angles and ignoring later outings', () => {
  const story = sendStory(a, sent('2025-03-10'), [
    session(b, '2025-03-11', 8),
    session(a, '2025-03-10', 1),
    session(a, '2025-03-08', 2),
    session(b, '2025-03-08', 5),
    session(a, '2025-03-01', 0),
    session({ id: 'other' }, '2025-02-28', 3),
  ])
  assert.deepEqual(story.timeline, [
    { day: '2025-03-08', attempts: 7, milestone: '', corrections: [] },
    { day: '2025-03-10', attempts: 1, milestone: 'Sent', corrections: [] },
  ])
  assert.equal(story.summary, '8 attempts · 2 days')
})

test('elapsed calendar days include leap days across years, with a same-day ascent at zero', () => {
  const marks = sent('2025-01-01')
  const story = (day) => sendStory(a, marks, [session(a, day, 1)])
  assert.equal(story('2023-12-31').elapsed, 367)
  assert.equal(story('2024-12-31').summary, '1 attempt · 1 day')
  assert.equal(story('2025-01-01').elapsed, 0)
  assert.equal(story('2025-01-01').summary, '1 attempt · same day')
})

test('thin and undated stories never infer an attempt, a send date or a duration', () => {
  const thin = sendStory(a, sent('2025-03-10'), [])
  assert.equal(thin.summary, 'Sent Mar 10, 2025 · No attempts on this device')
  assert.equal(thin.elapsed, null)
  const unknown = sendStory(a, sent(''), [])
  assert.equal(unknown.summary, 'Sent · No attempts on this device')
  const undated = sendStory(a, sent(''), [session(a, '2025-04-01', 2)])
  assert.equal(undated.elapsed, null)
  assert.equal(undated.summary, '2 attempts')
  assert.deepEqual(undated.timeline.at(-1), { day: '', attempts: 0, milestone: 'Sent', corrections: [] })
})

test('repeats are separate milestones, excluding same-day duplicates and hidden sends', () => {
  const ids = [a.id, b.id]
  const marks = {
    ...noMarks,
    saved: ids,
    sent: ids,
    dates: { [a.id]: '2025-03-09', [b.id]: '2025-03-01' },
  }
  const story = sendStory(b, marks, [session(b, '2025-02-28', 2), session(a, '2025-03-07', 3)])
  assert.deepEqual(
    story.timeline.map(({ milestone }) => milestone),
    ['', 'Sent', '', 'Repeat'],
  )
  assert.equal(story.summary, '5 attempts · 9 days')
  assert.equal(sendStory(a, { ...marks, saved: [a.id] }, []).timeline.length, 1)
  assert.equal(
    sendStory(a, { ...marks, dates: { [a.id]: '2025-03-01', [b.id]: '2025-03-01' } }, []).timeline
      .length,
    1,
  )
  assert.equal(sendStory(a, marks, []).timeline.length, 2)
})

test('includes current cues overlapping this chapter in video order and only this angle’s note', () => {
  const chapter = { ...a, start: 10, length: 8 }
  const later = { id: 'later', start: 16, end: 21, cue: 'Heel down' }
  const earlier = { id: 'earlier', start: 9.5, end: 11, cue: 'Left hand' }
  const marks = {
    ...sent('2025-03-10'),
    notes: { [a.id]: 'Remember the reach', [b.id]: 'Other note' },
    cruxes: {
      [a.videoId]: [later, { id: 'before', start: 2, end: 10, cue: 'Earlier chapter' }, earlier],
    },
  }
  const story = sendStory(chapter, marks, [])
  assert.equal(story.note, 'Remember the reach')
  assert.deepEqual(story.cues, [earlier, later])
})

test('shows the current star once and groups corrections through the send without inventing tries', () => {
  const first = { id: 'a', start: 3, end: 5, cue: 'Left foot' }
  const move = { id: 'b', start: 31, end: 34, cue: 'Left heel before the pinch' }
  const marks = {
    ...sent('2025-03-10'),
    cruxes: { [a.videoId]: [first, move] },
    practice: {
      [a.id]: [
        { at: 1, day: '2025-03-01', kind: 'star', move: first.id, text: first.cue },
        { at: 2, day: '2025-03-03', kind: 'correction', move: first.id, text: 'Toe in' },
        { at: 3, day: '2025-03-08', kind: 'star', move: move.id, text: 'Old wording' },
        { at: 4, day: '2025-03-08', kind: 'correction', move: move.id, text: 'Keep my hips low' },
        { at: 5, day: '2025-03-08', kind: 'correction', move: '', text: 'Rest longer' },
        { at: 6, day: '2025-03-10', kind: 'correction', move: '', text: 'Chalk up' },
        { at: 7, day: '2025-03-11', kind: 'correction', move: '', text: 'After the send' },
      ],
      [b.id]: [{ at: 8, day: '2025-03-08', kind: 'correction', move: '', text: 'Other angle' }],
    },
  }
  const story = sendStory(a, marks, [session(b, '2025-03-08', 2)])
  assert.deepEqual(story.move, move)
  assert.deepEqual(story.cues, [first])
  assert.deepEqual(story.timeline, [
    { day: '2025-03-03', attempts: 0, milestone: '', corrections: ['Toe in'] },
    { day: '2025-03-08', attempts: 2, milestone: '', corrections: ['Keep my hips low', 'Rest longer'] },
    { day: '2025-03-10', attempts: 0, milestone: 'Sent', corrections: ['Chalk up'] },
  ])
  assert.equal(story.summary, '2 attempts · 2 days')
  marks.practice[a.id].push({ at: 9, day: '2025-03-12', kind: 'star', move: '', text: '' })
  const cleared = sendStory(a, marks, [])
  assert.equal(cleared.move, undefined)
  assert.deepEqual(cleared.cues, [first, move])
})

test('an undated send keeps dated corrections separate and never infers a duration', () => {
  const marks = {
    ...sent(''),
    practice: {
      [a.id]: [
        { at: 1, day: '2025-03-01', kind: 'star', move: 'deleted', text: 'Removed cue' },
        { at: 2, day: '2025-03-02', kind: 'correction', move: 'deleted', text: 'Stand higher' },
      ],
    },
  }
  const story = sendStory(a, marks, [])
  assert.equal(story.move, undefined)
  assert.equal(story.elapsed, null)
  assert.deepEqual(story.timeline, [
    { day: '2025-03-02', attempts: 0, milestone: '', corrections: ['Stand higher'] },
    { day: '', attempts: 0, milestone: 'Sent', corrections: [] },
  ])
})
