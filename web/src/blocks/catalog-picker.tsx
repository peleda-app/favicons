import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'

import { SettledIcon } from '../data/settled-icons.tsx'
import { pluralize, SAMPLE_COUNT } from '../lib/catalog-filter.ts'
import { cn, focusRing } from '../ui/kit.tsx'

export interface CatalogOption {
  readonly id: string
  readonly name: string
  readonly count: number
  readonly icons?: readonly string[]
}

function IconStack({ icons, ring }: { icons?: readonly string[]; ring: string }) {
  if (icons?.length === 0) return null
  const slots = icons ?? Array.from({ length: SAMPLE_COUNT }, () => undefined)
  return (
    <span data-slot="icon-stack" aria-hidden="true" className="flex shrink-0">
      {slots.map((src, i) => (
        <span
          key={src ?? i}
          className={cn(
            'size-6 overflow-hidden rounded-full bg-bg-soft ring-2 not-first:-ms-1',
            ring,
          )}
        >
          {src && <SettledIcon src={src} className="block size-full" />}
        </span>
      ))}
    </span>
  )
}

export type CatalogPickerProps = {
  label: string
  value: string
  options: readonly CatalogOption[]
  onValueChange: (id: string) => void
  onOpen?: () => void
}

const MENU_MAX = 288
const MENU_MIN = 120
const TYPING_PAUSE = 500
const openKeys = new Set(['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Home', 'End'])

export function CatalogPicker({
  label,
  value,
  options,
  onValueChange,
  onOpen,
}: CatalogPickerProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const hovered = useRef(false)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const current = options.find((option) => option.id === value)

  useEffect(() => {
    const box = list.current
    const item = box?.children[active]
    if (!open || !box || !(item instanceof HTMLElement)) return
    const end = item.offsetTop + item.offsetHeight
    if (hovered.current) hovered.current = false
    else if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop
    else if (end > box.scrollTop + box.clientHeight) box.scrollTop = end - box.clientHeight
  }, [open, active])

  useEffect(() => {
    if (!open) return undefined
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const show = (index = options.findIndex((option) => option.id === value)) => {
    onOpen?.()
    const panel = button.current?.closest('[data-slot="panel-scroll"]')
    if (panel && button.current && list.current) {
      const room =
        panel.getBoundingClientRect().bottom - button.current.getBoundingClientRect().bottom
      list.current.style.maxHeight = `${Math.min(MENU_MAX, Math.max(MENU_MIN, room - 12))}px`
    }
    pointer.current = null
    setActive(Math.max(0, index))
    setOpen(true)
    button.current?.focus()
  }

  const choose = (index: number) => {
    setOpen(false)
    const option = options[index]
    if (option && option.id !== value) onValueChange(option.id)
  }

  const isTyping = (now: number) =>
    typed.current.text !== '' && now - typed.current.at <= TYPING_PAUSE

  const find = (key: string, now: number) => {
    const text = (open && isTyping(now) ? typed.current.text : '') + key.toLocaleLowerCase('en')
    typed.current = { text, at: now }
    const prefix = [...text].every((char) => char === text[0]) ? text.slice(0, 1) : text
    const from = open ? active : options.findIndex((option) => option.id === value)
    const start = prefix.length === 1 ? from + 1 : Math.max(0, from)
    for (let i = 0; i < options.length; i++) {
      const at = (start + i) % options.length
      if (options[at]?.name.toLocaleLowerCase('en').startsWith(prefix)) return at
    }
    return -1
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event
    if (event.altKey || event.ctrlKey || event.metaKey) {
      event.stopPropagation()
      if (!event.altKey || (key !== 'ArrowDown' && key !== 'ArrowUp')) return
      event.preventDefault()
      if (!open) show()
      else if (key === 'ArrowUp') choose(active)
      return
    }
    const typing = key.length === 1 && (key !== ' ' || (open && isTyping(event.timeStamp)))
    if (!open && !openKeys.has(key) && !typing) return
    if (key === 'Tab') {
      choose(active)
      return
    }
    const last = options.length - 1
    if (typing) {
      const found = find(key, event.timeStamp)
      if (found >= 0) {
        if (open) setActive(found)
        else show(found)
      }
    } else if (key === 'Home' || key === 'End') {
      const edge = key === 'Home' ? 0 : last
      if (open) setActive(edge)
      else show(edge)
    } else if (!open) show()
    else if (key === 'ArrowDown') setActive(Math.min(last, active + 1))
    else if (key === 'ArrowUp') setActive(Math.max(0, active - 1))
    else if (key === 'Enter' || key === ' ') choose(active)
    else if (key === 'Escape') setOpen(false)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div data-slot="catalog-picker" className="flex flex-col gap-1 px-3.5 pt-3">
      <span id={`${id}-label`} className="text-2xs text-fg-subtle">
        {label}
      </span>
      <div ref={root} className="relative">
        <button
          ref={button}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
          className={cn(
            'flex min-h-9 w-full items-center gap-2 rounded-control border border-border-control bg-bg ps-2.5 pe-2 text-xs text-fg',
            'transition-colors duration-fast-02 ease-productive hover:border-fg-subtle',
            focusRing,
          )}
        >
          <span id={`${id}-value`} className="min-w-0 flex-1 truncate text-start">
            {current?.name}
          </span>
          {current && <IconStack icons={current.icons} ring="ring-bg" />}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              'size-3.5 shrink-0 text-fg-subtle transition-transform duration-fast-02 ease-productive',
              open && 'rotate-180',
            )}
          />
        </button>
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-labelledby={`${id}-label`}
          hidden={!open}
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'absolute inset-x-0 top-full z-2 mt-1 flex-col overflow-y-auto rounded-field border border-border-strong bg-surface p-1 shadow-overlay',
            open && 'flex motion-safe:animate-[rise_150ms_ease-out]',
          )}
        >
          {open &&
            options.map((option, i) => (
              <li
                key={option.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={option.id === value}
                onPointerMove={(event) => {
                  const last = pointer.current
                  pointer.current = { x: event.screenX, y: event.screenY }
                  if (last?.x === event.screenX && last.y === event.screenY) return
                  if (!last || i === active) return
                  hovered.current = true
                  setActive(i)
                }}
                onClick={() => choose(i)}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-xs text-fg select-none',
                  i === active && 'bg-bg-hover',
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-1">
                    <span className="min-w-0 truncate">{option.name}</span>
                    {option.id === value && (
                      <CheckIcon aria-hidden="true" className="size-3 shrink-0 text-accent" />
                    )}
                  </span>
                  <span className="text-2xs text-fg-subtle tabular-nums">
                    {pluralize(option.count, 'icon', 'icons')}
                  </span>
                </span>
                <IconStack
                  icons={option.icons}
                  ring={i === active ? 'ring-bg-hover' : 'ring-surface'}
                />
              </li>
            ))}
        </ul>
      </div>
    </div>
  )
}
