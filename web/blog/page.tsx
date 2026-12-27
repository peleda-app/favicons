import type { ReactNode } from 'react'

import type { Doc } from '../docs/markdown.ts'
import { SiteBar } from '../docs/site-bar.tsx'
import { EnergyCan } from '../src/blocks/sponsor-link.tsx'
import { sponsorLink } from '../src/content/studio.ts'
import { cn, focusRing } from '../src/ui/kit.tsx'
import { BANNER, licenseUrl, type Post, readableDate, related, THUMBNAIL } from './posts.ts'

function Shell({ base, children }: { base: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg font-sans text-base text-fg">
      <a
        href="#content"
        className="sr-only rounded-md bg-accent px-3 py-2 text-accent-fg focus:not-sr-only focus:fixed focus:start-3 focus:top-2 focus:z-20"
      >
        Skip to content
      </a>
      <SiteBar current="blog" />
      {children}
    </div>
  )
}

function Card({ base, post, level }: { base: string; post: Post; level: 'h2' | 'h3' }) {
  const Title = level
  return (
    <li>
      <a
        href={`${base}${post.slug}`}
        className={cn(
          'group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-bg-subtle transition-colors duration-fast-02 ease-productive hover:border-border-control',
          focusRing,
        )}
      >
        <img
          src={post.thumbnail}
          width={THUMBNAIL.width}
          height={THUMBNAIL.height}
          loading="lazy"
          alt=""
          className="w-full border-b border-border"
        />
        <span className="flex flex-col gap-1.5 p-4">
          <Title className="text-md font-semibold text-fg group-hover:text-accent">
            {post.doc.title}
          </Title>
          <span className="text-sm text-fg-muted">{post.doc.description}</span>
        </span>
      </a>
    </li>
  )
}

function SupportNote() {
  return (
    <aside
      data-slot="support-note"
      aria-label="Support the project"
      className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-bg-subtle p-4"
    >
      <EnergyCan className="size-8 shrink-0 text-amber-soft-fg" />
      <p className="min-w-48 flex-1 text-sm text-fg-muted">
        <span className="block font-semibold text-fg">Did this article help?</span>
        favicons.page is free and open source. An energy drink keeps it going.
      </p>
      <a
        href={sponsorLink('favicons-docs')}
        className={cn(
          'inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-xs font-semibold text-amber-soft-fg ring-1 ring-amber-soft-fg/40 transition-colors duration-fast-02 ease-productive ring-inset hover:bg-amber-soft-fg/10',
          focusRing,
        )}
      >
        Buy me one
      </a>
    </aside>
  )
}

const grid = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'

export function BlogIndex({
  base,
  doc,
  posts,
}: {
  base: string
  doc: Doc
  posts: readonly Post[]
}) {
  const groups = [...new Set(posts.map((post) => post.group))]
  return (
    <Shell base={base}>
      <main id="content" className="mx-auto w-full max-w-280 min-w-0 px-4 py-8 md:px-8 lg:py-10">
        <h1 className="text-3xl font-bold tracking-tight">{doc.title}</h1>
        <p className="mt-1.5 max-w-160 text-md text-fg-subtle">{doc.description}</p>
        {groups.map((group) => (
          <section key={group} className="mt-9">
            <h2 className="pb-3 text-lg font-semibold">{group}</h2>
            <ul className={grid}>
              {posts
                .filter((post) => post.group === group)
                .map((post) => (
                  <Card key={post.slug} base={base} post={post} level="h3" />
                ))}
            </ul>
          </section>
        ))}
      </main>
    </Shell>
  )
}

export function BlogPost({
  base,
  post,
  posts,
}: {
  base: string
  post: Post
  posts: readonly Post[]
}) {
  const { doc } = post
  const outline = doc.headings.filter((heading) => heading.level === 2)
  return (
    <Shell base={base}>
      <div className="mx-auto flex w-full max-w-280 flex-1 justify-center">
        <main id="content" className="w-full max-w-184 min-w-0 px-4 py-8 md:px-8 lg:py-10">
          <nav aria-label="Breadcrumb" className="text-sm text-fg-subtle">
            <a href={base} className={cn('hover:text-fg', focusRing)}>
              Blog
            </a>
            <span aria-hidden="true"> / </span>
            {post.group}
          </nav>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight">{doc.title}</h1>
          <p className="mt-2 text-md text-fg-subtle">{doc.description}</p>
          <p className="mt-2 text-sm text-fg-subtle">
            <time dateTime={post.updated}>
              {post.updated === post.date ? '' : 'Updated '}
              {readableDate(post.updated)}
            </time>
            {` · ${post.minutes} min read`}
          </p>
          <img
            src={post.banner}
            width={BANNER.width}
            height={BANNER.height}
            alt={post.bannerAlt}
            fetchPriority="high"
            className="mt-6 w-full rounded-xl border border-border"
          />
          <article className="prose mt-7" dangerouslySetInnerHTML={{ __html: doc.html }} />
          <p className="mt-9 text-sm text-fg-subtle">
            Reuse this article and its pictures under{' '}
            <a
              href={licenseUrl}
              rel="license"
              className={cn('text-accent underline underline-offset-2', focusRing)}
            >
              CC BY 4.0
            </a>
            : name favicons.page and link here.
          </p>
          <SupportNote />
          <section aria-labelledby="related" className="mt-7 border-t border-border pt-7">
            <h2 id="related" className="pb-3 text-lg font-semibold">
              Read next
            </h2>
            <ul className={grid}>
              {related(post, posts).map((other) => (
                <Card key={other.slug} base={base} post={other} level="h3" />
              ))}
            </ul>
          </section>
        </main>
        {outline.length > 1 && (
          <nav
            aria-label="On this page"
            className="docs-side hidden w-60 shrink-0 px-4 py-10 lg:block"
          >
            <p className="pb-1.5 text-2xs text-fg-subtle">On this page</p>
            <ul className="flex flex-col gap-1.5">
              {outline.map((heading) => (
                <li key={heading.id}>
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
    </Shell>
  )
}

export function BlogMissing({ base }: { base: string }) {
  return (
    <Shell base={base}>
      <main id="content" className="mx-auto w-full max-w-184 px-4 py-8 md:px-8 lg:py-10">
        <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
        <p className="mt-2 text-md text-fg-subtle">
          This address has no article.{' '}
          <a href={base} className={cn('text-accent underline', focusRing)}>
            See all articles
          </a>
        </p>
      </main>
    </Shell>
  )
}
