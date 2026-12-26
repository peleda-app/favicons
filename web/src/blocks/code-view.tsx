import { type ComponentProps, useMemo } from 'react'

import { type CodeLanguage, type TokenKind, tokenizeCode } from '../lib/code-tokens.ts'
import { cn } from '../ui/kit.tsx'

const tokenClass: Record<TokenKind, string> = {
  plain: 'text-fg',
  tag: 'text-rose-soft-fg',
  attr: 'text-amber-soft-fg',
  string: 'text-green-soft-fg',
  keyword: 'font-medium text-accent',
  number: 'text-violet-soft-fg',
  punct: 'text-fg-subtle',
  comment: 'text-fg-subtle italic',
}

export type CodeViewProps = Omit<ComponentProps<'pre'>, 'children'> & {
  code: string
  language: CodeLanguage
  label: string
}

export function CodeView({ code, language, label, className, ...props }: CodeViewProps) {
  const lines = useMemo(() => tokenizeCode(code, language), [code, language])
  return (
    <pre
      data-slot="code-view"
      data-language={language}
      dir="ltr"
      tabIndex={0}
      role="region"
      aria-label={label}
      className={cn(
        'max-h-64 overflow-auto rounded-md bg-bg px-3 py-2.5 text-start font-mono text-2xs leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] outline-none focus-visible:ring-3 focus-visible:ring-focus',
        className,
      )}
      {...props}
    >
      <code>
        {lines.map((tokens, row) => (
          <span key={row} className="block min-h-5">
            {tokens.map((token, i) => (
              <span key={i} className={tokenClass[token.kind]}>
                {token.text}
              </span>
            ))}
          </span>
        ))}
      </code>
    </pre>
  )
}
