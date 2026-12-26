export interface History<T> {
  readonly past: readonly T[]
  readonly now: T
  readonly next: readonly T[]
  readonly at: number
  readonly what: string | null
}

export const JOIN_MS = 600
export const MAX_STEPS = 100

export const startHistory = <T>(now: T): History<T> => ({
  past: [],
  now,
  next: [],
  at: -Infinity,
  what: null,
})

export function record<T>(
  history: History<T>,
  now: T,
  time: number,
  what: string | null,
): History<T> {
  if (now === history.now) return history
  const joined =
    what !== null && what === history.what && time - history.at < JOIN_MS && history.past.length > 0
  const past = joined ? history.past : [...history.past, history.now].slice(-MAX_STEPS)
  return { past, now, next: [], at: time, what }
}

export function undo<T>(history: History<T>): History<T> {
  const now = history.past.at(-1)
  if (now === undefined) return history
  return {
    past: history.past.slice(0, -1),
    now,
    next: [history.now, ...history.next],
    at: -Infinity,
    what: null,
  }
}

export function redo<T>(history: History<T>): History<T> {
  const [now, ...next] = history.next
  if (now === undefined) return history
  return { past: [...history.past, history.now], now, next, at: -Infinity, what: null }
}
