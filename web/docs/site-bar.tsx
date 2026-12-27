import { ArrowLeftIcon } from 'lucide-react'

import { starsCopy } from '../site/content.ts'
import { StarCount } from '../site/star-count.tsx'
import { BarLinks, StudioBar, StudioBrand } from '../src/blocks/studio-bar.tsx'
import { blogUrl, docsUrl, repoLink } from '../src/content/studio.ts'
import { cn, focusRing } from '../src/ui/kit.tsx'

export function SiteBar({ current }: { current: 'docs' | 'blog' }) {
  const links = [
    { href: new URL(docsUrl).pathname, label: 'Docs', current: current === 'docs' },
    { href: new URL(blogUrl).pathname, label: 'Blog', current: current === 'blog' },
    {
      href: repoLink('favicons-docs'),
      label: 'GitHub',
      aside: (
        <StarCount
          stars={undefined}
          loadingLabel={starsCopy.loading}
          data-label={starsCopy.label}
          className="[@media(scripting:none)]:hidden"
        />
      ),
    },
  ]
  return (
    <StudioBar className="sticky top-0 z-10">
      <div className="flex min-w-0 items-center gap-3">
        <StudioBrand homeHref="/" compact />
        <a
          data-slot="studio-return"
          href="/"
          className={cn(
            'group/return inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-accent-subtle ps-2 pe-3 max-[24.3rem]:pe-2 text-xs font-semibold whitespace-nowrap text-accent-subtle-fg ring-1 ring-accent/25 transition-shadow duration-fast-02 ease-productive ring-inset hover:ring-accent',
            focusRing,
          )}
        >
          <ArrowLeftIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 transition-[translate] duration-fast-02 ease-productive motion-safe:group-hover/return:-translate-x-0.5"
          />
          <span className="max-[24.3rem]:sr-only">
            <span className="max-sm:hidden">Back to </span>Studio
          </span>
        </a>
      </div>
      <BarLinks className="md:ms-auto" links={links} />
    </StudioBar>
  )
}
