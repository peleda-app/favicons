import { useMemo } from 'react'

import { Studio } from '../src/app.tsx'
import { SponsorLink } from '../src/blocks/sponsor-link.tsx'
import { blogUrl, repoLink, sponsorCopy, sponsorLink } from '../src/content/studio.ts'
import type { Fetcher } from '../src/data/probe.ts'
import { iconUrl, listPlate } from '../src/lib/icon-url.ts'
import {
  docsUrl,
  servedCopy,
  servedDomains,
  siteOrigin,
  sponsorFact,
  starsCopy,
} from './content.ts'
import { marqueeDomains } from './marquee.ts'
import { MoreProjects } from './more-projects.tsx'
import { useProjects } from './projects.ts'
import { ServedBanner } from './served-banner.tsx'
import { StarCount } from './star-count.tsx'
import { useStats } from './stats.ts'

const servedIcons = servedDomains.map((domain) => iconUrl(siteOrigin, { domain }, listPlate))

function Served({ count }: { count: number | null | undefined }) {
  if (count === null) return null
  return (
    <div className="border-t border-border bg-bg-subtle/70">
      <ServedBanner
        count={count}
        label={servedCopy.label}
        liveLabel={servedCopy.live}
        icons={servedIcons}
        loadingLabel={servedCopy.loading}
      />
    </div>
  )
}

export function SitePage({ fetch }: { fetch?: Fetcher }) {
  const stats = useStats(fetch)
  const projects = useProjects(fetch)
  const stars = stats === undefined ? undefined : (stats?.stars ?? null)
  const served = stats === undefined ? undefined : (stats?.served ?? null)
  const links = useMemo(
    () => [
      { href: docsUrl, label: 'Docs' },
      { href: blogUrl, label: 'Blog' },
      {
        href: repoLink('favicons-page'),
        label: 'GitHub',
        aside: <StarCount stars={stars} label={starsCopy.label} loadingLabel={starsCopy.loading} />,
      },
    ],
    [stars],
  )
  const sponsor = (
    <SponsorLink
      href={sponsorLink('favicons-page')}
      fact={sponsorFact}
      action={sponsorCopy.action}
    />
  )
  return (
    <Studio
      origin={siteOrigin}
      fetch={fetch}
      homeHref="/"
      links={links}
      marquee={marqueeDomains}
      panelEnd={<MoreProjects projects={projects} />}
      boardEnd={<MoreProjects projects={projects} board />}
      sponsor={sponsor}
      footer={
        <>
          <Served count={served} />
          {sponsor}
        </>
      }
    />
  )
}
