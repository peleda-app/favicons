import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp@0.35.6'
import config from './banners.json'

const usage = `Draw banners with the model, style and scenes of banners.json.

  OPENROUTER_API_KEY=... bun banners/generate.ts favicon-sizes favicon-hash

Writes images/<address>.jpg (1200x630) and images/<address>.webp (480x252), compressed.
With RAW=<folder> the answers of the model are kept there and used again.`

const scenes: Record<string, string> = config.scenes

async function draw(slug: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content: `${config.style} The main object: ${scenes[slug]}.` }],
        modalities: ['image', 'text'],
        max_tokens: 4096,
        image_config: { aspect_ratio: config.aspect_ratio },
        usage: { include: true },
      }),
    })
    if (!response.ok) throw new Error(`${slug}: OpenRouter answered ${response.status}`)
    const answer = await response.json()
    const image = answer.choices?.[0]?.message.images?.[0]?.image_url.url
    if (image) {
      console.log(`${slug}: $${(answer.usage?.cost ?? 0).toFixed(3)}`)
      return Buffer.from(image.split(',')[1], 'base64')
    }
  }
  throw new Error(`${slug}: the model returned no picture`)
}

async function banner(slug: string) {
  if (!scenes[slug]) throw new Error(`${slug}: no scene in banners.json`)
  const kept = process.env.RAW && join(process.env.RAW, slug)
  const picture = kept && existsSync(kept) ? await Bun.file(kept).bytes() : await draw(slug)
  if (kept) await Bun.write(kept, picture)
  const large = await sharp(picture).resize(1200, 630).removeAlpha().png().toBuffer()
  const out = join(import.meta.dir, '../images', slug)
  await sharp(large).jpeg({ quality: 65, mozjpeg: true }).toFile(`${out}.jpg`)
  await sharp(large)
    .resize(480, 252)
    .webp({ quality: 66, effort: 6, smartSubsample: true })
    .toFile(`${out}.webp`)
}

const slugs = process.argv.slice(2)
if (!slugs.length) {
  console.error(usage)
  process.exit(1)
}
for (const slug of slugs) await banner(slug)
