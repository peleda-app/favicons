import { SidePanel } from '../src/blocks/layers-panel.tsx'
import { BarLinks, StudioBar, StudioBrand } from '../src/blocks/studio-bar.tsx'
import { blogUrl, machineLinks, repoLink } from '../src/content/studio.ts'
import { cn, focusRing } from '../src/ui/kit.tsx'
import type { Doc } from './markdown.ts'
import type { NavGroup } from './nav.ts'

export interface DocsPageProps {
  readonly page: string
  readonly base: string
  readonly nav: readonly NavGroup[]
  readonly doc: Doc
}

function NavLink({ href, text, current }: { href: string; text: string; current: boolean }) {
  return (
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'block px-3.5 py-1.5 text-sm text-fg-muted transition-colors duration-fast-02 ease-productive hover:bg-bg-hover hover:text-fg aria-[current]:bg-accent-subtle aria-[current]:text-accent-subtle-fg',
        focusRing,
      )}
    >
      {text}
    </a>
  )
}

function Nav({ page, base, nav }: Pick<DocsPageProps, 'page' | 'base' | 'nav'>) {
  return (
    <nav aria-label="Documentation" className="flex flex-col gap-3 py-2.5">
      <NavLink href={base} text="Overview" current={page === ''} />
      {nav.map((group) => (
        <section key={group.text}>
          <h2 className="px-3.5 py-1 text-2xs text-fg-subtle">{group.text}</h2>
          {group.items.map((item) => (
            <NavLink
              key={item.page}
              href={`${base}${item.page}`}
              text={item.text}
              current={item.page === page}
            />
          ))}
        </section>
      ))}
    </nav>
  )
}

export function DocsPage({ page, base, nav, doc }: DocsPageProps) {
  const group = nav.find(({ items }) => items.some((item) => item.page === page))
  const outline = doc.headings.length > 1 ? doc.headings : []
  return (
    <div className="flex min-h-dvh flex-col bg-bg font-sans text-base text-fg">
      <a
        href="#content"
        className="sr-only rounded-md bg-accent px-3 py-2 text-accent-fg focus:not-sr-only focus:fixed focus:start-3 focus:top-2 focus:z-20"
      >
        Skip to content
      </a>
      <StudioBar className="sticky top-0 z-10">
        <StudioBrand homeHref="/" />
        <BarLinks
          className="md:ms-auto"
          links={[
            { href: base, label: 'Docs', current: true },
            { href: `${base}self-hosting/install`, label: 'Self-host' },
            { href: new URL(blogUrl).pathname, label: 'Blog' },
            ...machineLinks,
            { href: repoLink('favicons-docs'), label: 'GitHub' },
          ]}
        />
      </StudioBar>
      <details className="docs-menu border-b border-border bg-bg-subtle lg:hidden">
        <summary className={cn('px-3.5 py-2.5 text-sm font-semibold', focusRing)}>
          {group ? `${group.text}: ${doc.title}` : 'All pages'}
        </summary>
        <Nav page={page} base={base} nav={nav} />
      </details>
      <div className="flex flex-1">
        <SidePanel className="docs-side hidden lg:flex">
          <Nav page={page} base={base} nav={nav} />
        </SidePanel>
        <main id="content" className="mx-auto w-full max-w-184 min-w-0 px-4 py-8 md:px-8 lg:py-10">
          {group && <p className="font-mono text-2xs text-accent">{group.text}</p>}
          <h1 className="text-3xl font-bold tracking-tight">{doc.title}</h1>
          <p className="mt-1.5 text-md text-fg-subtle">{doc.description}</p>
          <article className="prose mt-7" dangerouslySetInnerHTML={{ __html: doc.html }} />
        </main>
        {outline.length > 0 && (
          <nav
            aria-label="On this page"
            className="docs-side hidden w-56 shrink-0 px-4 py-10 xl:block"
          >
            <p className="pb-1.5 text-2xs text-fg-subtle">On this page</p>
            <ul className="flex flex-col gap-1.5">
              {outline.map((heading) => (
                <li key={heading.id} className={heading.level === 3 ? 'ps-3' : undefined}>
                  <a
                    href={`#${heading.id}`}
                    className={cn('text-sm text-fg-muted hover:text-fg', focusRing)}
                    dangerouslySetInnerHTML={{ __html: heading.text }}
                  />
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  )
}
