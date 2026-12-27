import { inspectorCopy } from '../content/studio.ts'
import type { Fetcher } from '../data/probe.ts'
import { useSvgTexts } from '../data/svg-texts.ts'
import {
  type CssMode,
  cssModes,
  hostedUrl,
  ownPlateMove,
  resolveSource,
  type SnippetSource,
  snippetFiles,
  snippetHint,
  snippetSources,
  snippetSvgUrls,
  type SnippetTarget,
  snippetTargets,
  sourcesFor,
} from '../lib/export-snippets.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import { isComposed } from '../lib/studio.ts'
import { ExportDialog, type ExportDialogProps } from './export-dialog.tsx'
import { ExportPanel } from './inspector.tsx'

export interface CodeChoice {
  readonly target: SnippetTarget
  readonly source: SnippetSource
  readonly cssMode: CssMode
}

export const defaultCode: CodeChoice = { target: 'html', source: 'hosted', cssMode: 'icon' }

const plainTargets: ReadonlySet<SnippetTarget> = new Set(['markdown', 'js', 'curl'])

export type SiteExportProps = Omit<ExportDialogProps, 'code' | 'codeText' | 'file'> & {
  origin: string
  fetch?: Fetcher
  domain: string
  palette: IconPalette | null
  codeChoice: CodeChoice
  onCodeChoice: (choice: CodeChoice) => void
}

export function SiteExport({
  origin,
  fetch,
  domain,
  palette,
  codeChoice,
  onCodeChoice,
  ...props
}: SiteExportProps) {
  const { variant } = props
  const { target, cssMode } = codeChoice
  const request = {
    origin,
    domain,
    variant,
    palette,
    target,
    source: resolveSource(target, codeChoice.source),
    cssMode,
  }
  const svgTexts = useSvgTexts(snippetSvgUrls(request), fetch)
  const snippet = snippetFiles({ ...request, svg: (url) => svgTexts.get(url) })
  const files = snippet.kind === 'files' ? snippet.files : null
  const allowed = sourcesFor(target)
  const hint = snippetHint(target, request.source, cssMode, variant)
  const move = ownPlateMove(request)
  const hintText = () => {
    if (variant.shape === 'none' && move && hint !== 'markdownPlain')
      return inspectorCopy.ownPlateHint(move)
    if (hint === 'client') return inspectorCopy.clientHint
    if (hint === 'mask') return inspectorCopy.maskHint
    if (hint === 'markdownPlain') return inspectorCopy.markdownPlainHint
    return hint ? inspectorCopy.sourceHints[hint](new URL(origin).host) : undefined
  }
  return (
    <ExportDialog
      {...props}
      file={domain}
      codeText={files?.length === 1 ? files[0]?.code : undefined}
      code={
        <ExportPanel
          link={hostedUrl(request)}
          linkLabel={inspectorCopy.copyLink}
          linkNote={
            isComposed(variant)
              ? plainTargets.has(target)
                ? inspectorCopy.linkPlain
                : inspectorCopy.linkPlainColored
              : undefined
          }
          targets={snippetTargets}
          target={target}
          onTargetChange={(next) => onCodeChoice({ ...codeChoice, target: next })}
          sources={snippetSources.filter(({ id }) => allowed.includes(id))}
          source={request.source}
          onSourceChange={(source) => onCodeChoice({ ...codeChoice, source })}
          modes={target === 'css' ? cssModes : undefined}
          mode={cssMode}
          onModeChange={(next) => onCodeChoice({ ...codeChoice, cssMode: next })}
          hint={hintText()}
          files={files}
          pendingLabel={inspectorCopy.embedding}
          error={snippet.kind === 'pending' && svgTexts.failed ? inspectorCopy.failed : undefined}
          copyLabel={inspectorCopy.copy}
          copiedLabel={inspectorCopy.copied}
          targetLabel={inspectorCopy.target}
          sourceLabel={inspectorCopy.source}
          modeLabel={inspectorCopy.cssMode}
        />
      }
    />
  )
}
