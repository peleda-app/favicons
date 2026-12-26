import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const docsDir = join(import.meta.dirname, '../../docs')

export interface NavItem {
  readonly text: string
  readonly page: string
}

export interface NavGroup {
  readonly text: string
  readonly items: readonly NavItem[]
}

export function navOf(readme: string): NavGroup[] {
  return readme
    .split(/^## /m)
    .slice(1)
    .map((section) => ({
      text: section.slice(0, section.indexOf('\n')).trim(),
      items: [...section.matchAll(/\[([^\]]+)\]\(([\w/-]+)\.md\)/g)].map(([, text, page]) => ({
        text: text!,
        page: page!,
      })),
    }))
}

export function readNav(): NavGroup[] {
  return navOf(readFileSync(join(docsDir, 'README.md'), 'utf8'))
}
