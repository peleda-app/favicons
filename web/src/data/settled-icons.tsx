import { type ComponentProps, createContext, useContext, useEffect, useRef, useState } from 'react'

import { type Fetcher, fetchIcon, type Sleeper, sleep, svgDataUri } from './probe.ts'

const PARALLEL = 2
const PATIENCE = 5
const ATTEMPTS = 12

export type Settle = (url: string) => Promise<string | undefined>

export function createSettle(options: { fetch?: Fetcher; sleep?: Sleeper } = {}): Settle {
  const fetcher: Fetcher = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const wait = options.sleep ?? sleep
  const known = new Map<string, Promise<string | undefined>>()
  const waiting: (() => void)[] = []
  let running = 0

  const limited: Fetcher = async (input, init) => {
    if (running >= PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve))
    else running++
    try {
      return await fetcher(input, init)
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }

  const load = async (url: string) => {
    try {
      const icon = await fetchIcon(url, {
        fetch: limited,
        sleep: (ms, signal) => wait(ms * PATIENCE, signal),
        maxAttempts: ATTEMPTS,
      })
      return icon.attempts > 1 ? svgDataUri(icon.svg) : undefined
    } catch {
      return undefined
    }
  }

  return (url) => {
    let result = known.get(url)
    if (!result) {
      result = load(url)
      known.set(url, result)
    }
    return result
  }
}

export const SettleContext = createContext<Settle | null>(null)

export function SettledIcon({ src, ...props }: ComponentProps<'img'> & { src: string }) {
  const settle = useContext(SettleContext)
  const [final, setFinal] = useState<{ src: string; uri: string } | null>(null)
  const current = useRef<string | null>(src)
  current.current = src
  useEffect(
    () => () => {
      current.current = null
    },
    [],
  )
  const check = async () => {
    if (!settle || final?.src === src) return
    const uri = await settle(src)
    if (uri && current.current === src) setFinal({ src, uri })
  }
  return (
    <img
      loading="lazy"
      src={final?.src === src ? final.uri : src}
      alt=""
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => void check()}
      onError={() => void check()}
      {...props}
    />
  )
}
