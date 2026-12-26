import { describe, expect, test } from 'bun:test'

import { tokenizeCode } from './code-tokens.ts'

const kinds = (line: { kind: string; text: string }[] | undefined) =>
  (line ?? []).filter((t) => t.kind !== 'plain').map((t) => `${t.kind}:${t.text}`)

describe('tokenizeCode', () => {
  test('html', () => {
    const [line] = tokenizeCode('<img src="https://favicons.page/color/x.com" alt="X">', 'html')
    expect(kinds(line)).toEqual([
      'tag:<img',
      'attr:src',
      'punct:=',
      'string:"https://favicons.page/color/x.com"',
      'attr:alt',
      'punct:=',
      'string:"X"',
      'punct:>',
    ])
  })
  test('css keeps hex colours as numbers', () => {
    const lines = tokenizeCode('.icon {\n  background: #5865f2;\n}', 'css')
    expect(kinds(lines[1])).toContain('number:#5865f2')
    expect(kinds(lines[1])).toContain('attr:background')
  })
  test('curl urls are strings, not comments', () => {
    const [line] = tokenizeCode('curl -sD - -o x.svg https://favicons.page/color/x.com', 'sh')
    expect(kinds(line)).toEqual([
      'keyword:curl',
      'attr:-sD',
      'attr:-o',
      'string:https://favicons.page/color/x.com',
    ])
  })
  test('jsx', () => {
    const [line] = tokenizeCode('import { Favicon } from "favicons.page/react";', 'jsx')
    expect(kinds(line)).toContain('keyword:import')
    expect(kinds(line)).toContain('string:"favicons.page/react"')
  })
  test('round trips the text', () => {
    const code = '<span style="a: b">\n  <img src="x">\n</span>'
    const text = tokenizeCode(code, 'html')
      .map((line) => line.map((t) => t.text).join(''))
      .join('\n')
    expect(text).toBe(code)
  })
})
