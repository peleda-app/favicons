import { expect, test } from 'bun:test'

import { JOIN_MS, MAX_STEPS, record, redo, startHistory, undo } from './create-history.ts'

test('quick changes are one step, and undo and redo walk the steps', () => {
  let history = startHistory('a')
  history = record(history, 'b', 1000, 'x')
  history = record(history, 'c', 1000 + JOIN_MS - 1, 'x')
  history = record(history, 'd', 5000, 'x')
  expect(history.past).toEqual(['a', 'c'])
  history = undo(undo(history))
  expect(history.now).toBe('a')
  expect(undo(history)).toBe(history)
  history = redo(redo(history))
  expect(history.now).toBe('d')
  expect(redo(history)).toBe(history)
})

test('a change right after undo is its own step and drops what was undone', () => {
  const back = undo(record(record(startHistory('a'), 'b', 0, 'x'), 'c', 1000, 'x'))
  const next = record(back, 'd', 1001, 'x')
  expect(next.past).toEqual(['a', 'b'])
  expect(next.next).toEqual([])
})

test('the same value is not a step and old steps are dropped', () => {
  let history = startHistory(0)
  expect(record(history, 0, 0, 'x')).toBe(history)
  for (let i = 1; i <= MAX_STEPS + 20; i++) history = record(history, i, i * 1000, 'x')
  expect(history.past).toHaveLength(MAX_STEPS)
})

test('changes of another kind are steps of their own, however quick', () => {
  let history = record(startHistory('a'), 'b', 0, 'name')
  history = record(history, 'c', 1, 'size')
  history = record(history, 'd', 2, null)
  history = record(history, 'e', 3, null)
  expect(history.past).toEqual(['a', 'b', 'c', 'd'])
})
