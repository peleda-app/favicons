export type CodeLanguage = 'html' | 'css' | 'jsx' | 'json' | 'sh'

export type TokenKind =
  | 'plain'
  | 'tag'
  | 'attr'
  | 'string'
  | 'keyword'
  | 'number'
  | 'punct'
  | 'comment'

export interface Token {
  readonly kind: TokenKind
  readonly text: string
}

export type Rule = readonly [TokenKind, RegExp]

const rules: Record<CodeLanguage, readonly Rule[]> = {
  html: [
    ['comment', /^<!--[\s\S]*?-->/],
    ['tag', /^<\/?[A-Za-z][\w-]*/],
    ['punct', /^\/?>/],
    ['string', /^"[^"]*"|^'[^']*'/],
    ['attr', /^[A-Za-z_:][\w:-]*(?==)/],
    ['punct', /^=/],
  ],
  css: [
    ['comment', /^\/\*[\s\S]*?\*\//],
    ['tag', /^[.#]?[A-Za-z][\w-]*(?=\s*\{)/],
    ['attr', /^[a-z-]+(?=\s*:)/],
    ['string', /^url\([^)]*\)|^"[^"]*"/],
    ['number', /^#[0-9a-f]{3,8}\b|^-?\d+(?:\.\d+)?(?:px|%|em|rem)?/i],
    ['punct', /^[{}:;,/]/],
    ['keyword', /^(?:center|contain|no-repeat|currentColor)\b/],
  ],
  jsx: [
    ['comment', /^\/\/.*/],
    ['string', /^"[^"]*"|^'[^']*'|^`[^`]*`/],
    ['keyword', /^(?:import|from|export|function|return|const|let|await|async)\b/],
    ['tag', /^<\/?[A-Z][\w.]*|^<\/?[a-z][\w-]*/],
    ['attr', /^[A-Za-z_][\w-]*(?==)/],
    ['number', /^\d+(?:\.\d+)?/],
    ['punct', /^\/?>|^[{}()=;,.]/],
  ],
  json: [
    ['attr', /^"(?:\\.|[^"\\])*"(?=\s*:)/],
    ['string', /^"(?:\\.|[^"\\])*"/],
    ['punct', /^[{}[\]:,]/],
  ],
  sh: [
    ['comment', /^#.*/],
    ['keyword', /^(?:curl)\b/],
    ['attr', /^--?[A-Za-z][\w-]*/],
    ['string', /^"[^"]*"|^'[^']*'|^https?:\/\/\S+/],
  ],
}

export function tokenizeCode(code: string, language: CodeLanguage): Token[][] {
  return tokenizeWith(code, rules[language])
}

export function tokenizeWith(code: string, list: readonly Rule[]): Token[][] {
  return code.split('\n').map((line) => {
    const tokens: Token[] = []
    let rest = line
    let plain = ''
    const flush = () => {
      if (plain) tokens.push({ kind: 'plain', text: plain })
      plain = ''
    }
    while (rest) {
      let hit: Token | null = null
      for (const [kind, re] of list) {
        const match = re.exec(rest)
        if (match?.[0]) {
          hit = { kind, text: match[0] }
          break
        }
      }
      if (hit) {
        flush()
        tokens.push(hit)
        rest = rest.slice(hit.text.length)
      } else {
        const word = /^[\w-]+|^\s+|^./.exec(rest)?.[0] ?? rest
        plain += word
        rest = rest.slice(word.length)
      }
    }
    flush()
    return tokens
  })
}
