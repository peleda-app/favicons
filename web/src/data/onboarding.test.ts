import { describe, expect, test } from 'bun:test'

import { nextStep, ONBOARDING_KEY, readSeen, writeSeen } from './onboarding.ts'

test('walks the welcome slides and closes after the last one', () => {
  expect(nextStep(0, 3)).toBe(1)
  expect(nextStep(1, 3)).toBe(2)
  expect(nextStep(2, 3)).toBeNull()
})

describe('storage', () => {
  test('remembers', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    }
    expect(readSeen(storage)).toBe(false)
    writeSeen(storage)
    expect(map.get(ONBOARDING_KEY)).toBe('done')
    expect(readSeen(storage)).toBe(true)
  })
  test('survives a throwing storage', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readSeen(storage)).toBe(false)
    expect(() => writeSeen(storage)).not.toThrow()
    expect(readSeen(null)).toBe(false)
  })
})
