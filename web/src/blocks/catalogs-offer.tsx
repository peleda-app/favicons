import type { CSSProperties } from 'react'

import icons from '../catalog-icons.svg' with { type: 'text' }
import { catalogsOffer } from '../content/catalogs-offer.ts'
import { cn, focusRing } from '../ui/kit.tsx'

const art: CSSProperties = {
  backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(icons.trim())}")`,
}

export function CatalogsOffer() {
  return (
    <a
      data-slot="catalogs-offer"
      href={catalogsOffer.href}
      className={cn(
        'flex shrink-0 flex-col border-t border-border bg-bg pt-4 pb-3.5 transition-colors duration-fast-02 ease-productive hover:bg-bg-soft',
        focusRing,
      )}
    >
      <span
        aria-hidden="true"
        className="h-20 bg-[length:16.5rem_5rem] bg-center bg-repeat-x [mask-image:linear-gradient(90deg,transparent,#000_16%,#000_84%,transparent)]"
        style={art}
      />
      <span className="flex flex-col px-3.5 pt-3">
        <span className="text-sm font-semibold text-fg">{catalogsOffer.title}</span>
        <span className="text-xs text-fg-subtle">{catalogsOffer.text}</span>
        <span className="mt-2.5 flex flex-col overflow-hidden rounded-md border border-border py-1 font-mono text-xs">
          <del className="bg-rose-soft-fg/12 px-2.5 py-0.5 text-rose-soft-fg no-underline">
            {`- ${catalogsOffer.from}`}
          </del>
          <ins className="bg-green-soft-fg/12 px-2.5 py-0.5 text-green-soft-fg no-underline">
            {`+ ${catalogsOffer.to}`}
          </ins>
        </span>
      </span>
    </a>
  )
}
