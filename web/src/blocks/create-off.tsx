import { ArrowLeftIcon, CoffeeIcon, LeafIcon, RocketIcon, ShieldCheckIcon } from 'lucide-react'
import { useState } from 'react'

import { offCopy as copy, offRecipes } from '../content/create.ts'
import { fillCss } from '../lib/custom-colors.ts'
import { Button, cn, CopyButton, focusRing } from '../ui/kit.tsx'
import { ChoiceRow } from './inspector.tsx'

const fan = [
  {
    Icon: LeafIcon,
    fill: { from: '#10b981', to: '#0f766e', angle: 135 },
    place: 'size-20 -rotate-12 translate-x-5 translate-y-3 [&_svg]:size-10',
  },
  {
    Icon: RocketIcon,
    fill: { from: '#6366f1', to: '#ec4899', angle: 135 },
    place: 'z-1 size-26 [&_svg]:size-13',
  },
  {
    Icon: CoffeeIcon,
    fill: { from: '#f97316', to: '#e11d48', angle: 135 },
    place: 'size-20 rotate-12 -translate-x-5 translate-y-3 [&_svg]:size-10',
  },
]

export function CreateOff({ onBack }: { onBack: () => void }) {
  const [picked, setPicked] = useState<(typeof offRecipes)[number]['value']>('compose')
  const recipe = offRecipes.find(({ value }) => value === picked) ?? offRecipes[0]
  return (
    <section
      data-slot="create-off"
      aria-labelledby="create-off-title"
      className="m-auto flex w-full max-w-120 flex-col items-center px-4 py-10 text-center"
    >
      <span aria-hidden="true" className="flex items-center justify-center pb-7">
        {fan.map(({ Icon, fill, place }) => (
          <span
            key={fill.from}
            className={cn(
              'inline-flex shrink-0 items-center justify-center rounded-[27%] text-[#ffffff] shadow-overlay',
              place,
            )}
            style={{ background: fillCss(fill) }}
          >
            <Icon />
          </span>
        ))}
      </span>
      <h1 id="create-off-title" className="text-2xl font-bold tracking-tight text-fg">
        {copy.title}
      </h1>
      <p className="mt-2 max-w-104 text-base text-fg-muted">{copy.text}</p>
      <div className="mt-6 flex w-full flex-col gap-3 rounded-dialog border border-border bg-bg-subtle p-3 text-start">
        <ChoiceRow
          aria-label={copy.how}
          options={offRecipes.map(({ value, label }) => ({ value, label }))}
          value={recipe.value}
          onValueChange={setPicked}
        />
        <div className="relative rounded-md bg-bg py-2.5">
          <pre
            dir="ltr"
            tabIndex={0}
            className={cn('overflow-x-auto rounded-xs font-mono text-xs leading-5', focusRing)}
          >
            {recipe.before.map((line) => (
              <span key={line} className="block px-3 text-fg-subtle">
                {`  ${line}`}
              </span>
            ))}
            {recipe.added.map((line) => (
              <ins
                key={line}
                className="block bg-green-soft-fg/12 px-3 text-green-soft-fg no-underline"
              >
                {`+ ${line}`}
              </ins>
            ))}
          </pre>
          <span className="absolute end-2 top-2">
            <CopyButton
              text={recipe.added.map((line) => line.trim()).join('\n')}
              label={copy.copy}
              copiedLabel={copy.copied}
            />
          </span>
        </div>
        <p className="px-1 text-xs text-fg-subtle">{copy.restart}</p>
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-fg-subtle">
        <ShieldCheckIcon aria-hidden="true" className="size-4 shrink-0 text-green-soft-fg" />
        {copy.safe}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Button onClick={onBack}>
          <ArrowLeftIcon aria-hidden="true" />
          {copy.back}
        </Button>
        <a
          href={copy.docsHref}
          className={cn(
            'inline-flex min-h-7.5 items-center rounded-control bg-accent px-3 text-sm font-semibold text-accent-fg hover:bg-accent-hover',
            focusRing,
          )}
        >
          {copy.docs}
        </a>
      </div>
    </section>
  )
}
