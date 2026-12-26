import { useCallback, useEffect, useState } from 'react'

export const ONBOARDING_KEY = 'favicons-studio-onboarding'

export interface OnboardingStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function browserStorage(): OnboardingStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readSeen(storage: OnboardingStorage | null): boolean {
  try {
    return storage?.getItem(ONBOARDING_KEY) === 'done'
  } catch {
    return false
  }
}

export function writeSeen(storage: OnboardingStorage | null): void {
  try {
    storage?.setItem(ONBOARDING_KEY, 'done')
  } catch {
    return
  }
}

export function nextStep(step: number, steps: number): number | null {
  return step + 1 < steps ? step + 1 : null
}

export interface Onboarding {
  readonly step: number | null
  readonly next: () => void
  readonly skip: () => void
}

export function useOnboarding(steps: number): Onboarding {
  const [step, setStep] = useState<number | null>(null)

  useEffect(() => {
    if (!readSeen(browserStorage())) setStep(0)
  }, [])

  const skip = useCallback(() => {
    writeSeen(browserStorage())
    setStep(null)
  }, [])

  const next = useCallback(() => {
    const following = step === null ? null : nextStep(step, steps)
    if (following === null) skip()
    else setStep(following)
  }, [step, steps, skip])

  return { step, next, skip }
}
