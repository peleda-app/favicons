import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import type { Mode } from '../content/create.ts'
import { isCreateHash } from '../lib/create.ts'
import { iconName } from '../lib/export-snippets.ts'
import type { IconSet } from '../lib/icon-set.ts'
import type { EditorMemory, ProjectState } from './create.ts'

export const FLUSH = 'favicons:flush'

export interface SiteName {
  readonly domain: string
  readonly name: string
}

export function nameFor(named: SiteName | null, domain: string): string {
  return (named?.domain === domain && named.name.trim()) || iconName(domain)
}

export interface StudioSession {
  readonly hashes: Record<Mode, string>
  editor: EditorMemory | null
  change: ProjectState['change'] | null
  blocked: 'off' | 'error' | null
  seed: string | null
  set: IconSet
  named: SiteName | null
  switched: boolean
}

export const newSession = (): StudioSession => ({
  hashes: { sites: '', create: '#/create' },
  editor: null,
  change: null,
  blocked: null,
  seed: null,
  set: 'website',
  named: null,
  switched: false,
})

const modeOf = (hash: string): Mode => (isCreateHash(hash) ? 'create' : 'sites')

export function useMode(): readonly [Mode, (mode: Mode) => void, StudioSession] {
  const [mode, setMode] = useState<Mode>('sites')
  const [session] = useState(newSession)
  const shown = useRef(mode)

  useLayoutEffect(() => {
    const read = () => {
      const { hash } = window.location
      const next = modeOf(hash)
      session.hashes[next] = hash
      if (next !== shown.current) session.switched = false
      shown.current = next
      setMode(next)
    }
    read()
    window.addEventListener('hashchange', read)
    window.addEventListener('popstate', read)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('popstate', read)
    }
  }, [session])

  const change = useCallback(
    (next: Mode) => {
      window.dispatchEvent(new Event(FLUSH))
      const { pathname, search, hash } = window.location
      session.hashes[modeOf(hash)] = hash
      if (next !== modeOf(hash)) {
        window.history.pushState(null, '', `${pathname}${search}${session.hashes[next]}`)
      }
      session.switched = true
      shown.current = next
      setMode(next)
    },
    [session],
  )

  return [mode, change, session]
}
