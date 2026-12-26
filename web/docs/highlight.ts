import {
  type CodeLanguage,
  type Rule,
  type Token,
  tokenizeCode,
  tokenizeWith,
} from '../src/lib/code-tokens.ts'

const extra: Record<string, readonly Rule[]> = {
  toml: [
    ['comment', /^#.*/],
    ['tag', /^\[\[?[\w.-]+\]\]?/],
    ['string', /^"[^"]*"/],
    ['attr', /^[\w-]+(?=\s*=)/],
    ['keyword', /^(?:true|false)\b/],
    ['number', /^\d+(?:\.\d+)?/],
    ['punct', /^[[\]{}=,]/],
  ],
  json: [
    ['attr', /^"[^"]*"(?=\s*:)/],
    ['string', /^"[^"]*"/],
    ['number', /^-?\d+(?:\.\d+)?/],
    ['keyword', /^(?:true|false|null)\b/],
    ['punct', /^[[\]{}:,]/],
  ],
  diff: [
    ['string', /^\+.*/],
    ['tag', /^-.*/],
  ],
  bash: [
    ['comment', /^#.*/],
    ['string', /^"[^"]*"|^'[^']*'/],
    ['attr', /^[A-Z][A-Z0-9_]*(?==)|^--?[A-Za-z][\w-]*/],
    ['keyword', /^(?:cargo|cd|curl|docker|favicons|mise|npm|wrk)(?![\w./:=-])/],
    ['punct', /^(?:\\$|&&|\|)/],
  ],
}

const shared: Record<string, CodeLanguage> = {
  css: 'css',
  html: 'html',
  js: 'jsx',
  jsx: 'jsx',
  svg: 'html',
  ts: 'jsx',
  tsx: 'jsx',
  xml: 'html',
}

function tokenize(code: string, language: string): Token[][] {
  const rules = extra[language]
  if (rules) return tokenizeWith(code, rules)
  const known = shared[language]
  if (known) return tokenizeCode(code, known)
  return code.split('\n').map((text) => [{ kind: 'plain', text }])
}

function withScripts(code: string): Token[][] {
  return code.split(/(?<=<script[^>]*>\n)|(?=^<\/script>)/m).flatMap((part, i) => {
    const lines = tokenize(part, i === 1 ? 'jsx' : 'html')
    return part.endsWith('\n') ? lines.slice(0, -1) : lines
  })
}

export function highlight(code: string, language: string): string {
  const mixed = language === 'vue' || language === 'svelte' || language === 'html'
  const lines =
    mixed && code.includes('<script')
      ? withScripts(code)
      : tokenize(code, mixed ? 'html' : language)
  return lines
    .map((tokens) =>
      tokens
        .map(({ kind, text }) => {
          const safe = Bun.escapeHTML(text)
          return kind === 'plain' ? safe : `<span class="t-${kind}">${safe}</span>`
        })
        .join(''),
    )
    .join('\n')
}
