import { afterAll, beforeAll } from 'bun:test'

import { GlobalWindow } from 'happy-dom'

const names = [
  'window',
  'document',
  'navigator',
  'location',
  'localStorage',
  'HTMLElement',
  'HTMLImageElement',
  'Element',
  'Node',
  'Event',
  'KeyboardEvent',
  'MouseEvent',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'CSS',
] as const

export function installWindow(url: string): GlobalWindow {
  const saved = new Map<string, PropertyDescriptor | undefined>()
  const view = new GlobalWindow({ url, width: 1440, height: 900 })
  beforeAll(() => {
    for (const name of names) {
      saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
      Object.defineProperty(globalThis, name, {
        configurable: true,
        writable: true,
        value: name === 'window' ? view : Reflect.get(view, name),
      })
    }
  })

  afterAll(async () => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
    await view.happyDOM.close()
  })
  return view
}
