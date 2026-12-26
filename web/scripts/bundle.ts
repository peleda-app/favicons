import { brotliCompressSync, constants } from 'node:zlib'

import tailwind from 'bun-plugin-tailwind'

export const root = new URL('..', import.meta.url).pathname

export function digest(data: Uint8Array | string, encoding: 'hex' | 'base64'): string {
  return new Bun.CryptoHasher('sha256').update(data).digest(encoding)
}

async function build(path: string, target: 'browser' | 'bun'): Promise<string> {
  const { outputs } = await Bun.build({
    entrypoints: [`${root}${path}`],
    target,
    format: 'esm',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [tailwind],
  })
  if (outputs.length !== 1) throw new Error(`expected one file from ${path}`)
  return (await outputs[0]!.text()).trim()
}

export function withoutLegacyProperties(css: string): string {
  const start = css.indexOf('@layer properties{')
  if (start < 0) throw new Error('Tailwind no longer emits its fallback for @property')
  let depth = 0
  let end = css.indexOf('{', start)
  do {
    if (css[end] === '{') depth++
    else if (css[end] === '}') depth--
    end++
  } while (depth > 0 && end < css.length)
  return css.slice(0, start) + css.slice(end)
}

export async function bundle(
  folder: 'src' | 'site' | 'docs' | 'blog',
): Promise<{ js: string; css: string }> {
  // For 'browser' Bun adds CSS fallbacks for browsers from 2020 and has no option to turn them off.
  const css = withoutLegacyProperties(await build(`${folder}/styles.css`, 'bun'))
  const js = await build(
    `${folder}/main.${folder === 'docs' || folder === 'blog' ? 'ts' : 'tsx'}`,
    'browser',
  )
  return {
    js: js.replace(/<(\/script|!--)/gi, '<\\$1'),
    css,
  }
}

export async function fill(
  page: string,
  values: Readonly<Record<string, string>>,
): Promise<string> {
  const template = (await Bun.file(`${root}${page}`).text()).replace(/>\n+</g, '><').trim()
  const unused = new Set(Object.keys(values))
  const filled = template.replace(/{{(\w+)}}/g, (_, key: string) => {
    unused.delete(key)
    const value = values[key]
    if (value === undefined) throw new Error(`${page} asks for an unknown {{${key}}}`)
    return value
  })
  if (unused.size > 0) throw new Error(`${page} never uses ${[...unused].join(', ')}`)
  return filled
}

export function brotli(data: string | Uint8Array): Buffer {
  const bytes = Buffer.from(data)
  return brotliCompressSync(bytes, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_LGWIN]: 22,
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
    },
  })
}

export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
