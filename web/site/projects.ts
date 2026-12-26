import { useEffect, useState } from 'react'

import type { Fetcher } from '../src/data/probe.ts'
import { shuffled } from '../src/lib/studio.ts'
import { count } from './counts.ts'
import { readJson } from './stats.ts'

export const PROJECTS_URL = 'https://stats.favicons.page/projects.json'

const VERSION = 1
const SELF = 'favicons'

export interface Project {
  readonly name: string
  readonly title: string
  readonly description: string
  readonly url: string
  readonly icon: string | null
  readonly accent: string
  readonly glow: readonly string[]
  readonly stars: number
}

const get = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined

const isText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= limit

const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)

function urlOf(value: string, base?: string): URL | null {
  try {
    return new URL(value, base)
  } catch {
    return null
  }
}

function isPage(value: unknown): value is string {
  return typeof value === 'string' && urlOf(value)?.protocol === 'https:'
}

function iconAddress(path: unknown): string | null {
  if (typeof path !== 'string') return null
  const url = urlOf(path, PROJECTS_URL)
  return url?.origin === new URL(PROJECTS_URL).origin ? url.href : null
}

function parseProject(value: unknown): Project | null {
  const name = get(value, 'name')
  const title = get(value, 'title')
  const description = get(value, 'description')
  const url = get(value, 'url')
  const accent = get(get(value, 'accent'), 'dark')
  const glow = get(value, 'glow') ?? []
  const icons = get(value, 'icon') ?? null
  const icon = icons === null ? null : iconAddress(get(icons, 'dark'))
  if (!isText(name, 100) || !isText(title, 60) || !isText(description, 200)) return null
  if (!isPage(url) || !isColor(accent)) return null
  if (!Array.isArray(glow) || glow.length > 3 || !glow.every(isColor)) return null
  if (icons !== null && icon === null) return null
  const stars = count(get(get(value, 'numbers'), 'stars')) ?? 0
  return { name, title, description, url, icon, accent, glow, stars }
}

export function parseProjects(value: unknown): Project[] {
  const list = get(value, 'projects')
  if (get(value, 'version') !== VERSION || !Array.isArray(list)) return []
  const found = new Map<string, Project>()
  for (const entry of list) {
    const project = parseProject(entry)
    if (project && project.name !== SELF && !found.has(project.name)) {
      found.set(project.name, project)
    }
  }
  return [...found.values()]
}

export function useProjects(fetcher?: Fetcher): readonly Project[] | undefined {
  const [projects, setProjects] = useState<readonly Project[] | undefined>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    const run = fetcher ?? globalThis.fetch.bind(globalThis)
    void readJson(run, PROJECTS_URL, controller.signal)
      .then((value) => shuffled(parseProjects(value)))
      .catch(() => [])
      .then((next) => {
        if (!controller.signal.aborted) setProjects(next)
      })
    return () => controller.abort()
  }, [fetcher])

  return projects
}
