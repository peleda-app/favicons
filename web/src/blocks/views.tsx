import type { ReactNode } from 'react'

export function Views({
  shown,
  views,
}: {
  shown: string
  views: Readonly<Record<string, ReactNode>>
}) {
  return (
    <div className="grid min-w-0">
      {Object.entries(views).map(([key, view]) => (
        <div
          key={key}
          inert={key !== shown}
          className="flex min-w-0 flex-col gap-3 [grid-area:1/1] inert:[visibility:hidden]"
        >
          {view}
        </div>
      ))}
    </div>
  )
}
