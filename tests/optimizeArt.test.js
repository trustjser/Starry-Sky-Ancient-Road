import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { optimizeArt } from '../scripts/optimize-art.mjs'

test('optimizeArt converts referenced PNGs to WebP with lossless alpha and prunes unreferenced files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'star-road-art-'))
  try {
    const artDir = join(dir, 'art')
    await mkdir(artDir, { recursive: true })

    // Create an opaque RGB PNG and a transparent RGBA PNG with varying alpha.
    const bgPng = await sharp({
      create: { width: 32, height: 18, channels: 3, background: { r: 18, g: 54, b: 92 } }
    }).png().toBuffer()

    const titleRaw = Buffer.alloc(16 * 16 * 4)
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const i = (y * 16 + x) * 4
        const visible = x >= 4 && x < 12 && y >= 4 && y < 12
        titleRaw[i] = 248
        titleRaw[i + 1] = 232
        titleRaw[i + 2] = 190
        titleRaw[i + 3] = visible ? (x === 4 ? 128 : 255) : 0
      }
    }
    const titlePng = await sharp(titleRaw, { raw: { width: 16, height: 16, channels: 4 } }).png().toBuffer()

    await writeFile(join(artDir, 'sky.png'), bgPng)
    await writeFile(join(artDir, 'title.png'), titlePng)
    await writeFile(join(artDir, 'pass.png'), bgPng) // unreferenced legacy asset

    await writeFile(
      join(dir, 'index.html'),
      '<!doctype html><img src="./art/sky.png"><img src="./art/title.png">'
    )

    const result = await optimizeArt(dir)
    assert.equal(result.converted.length, 2)
    assert.deepEqual(result.pruned, ['pass.png'])

    const files = (await readdir(artDir)).sort()
    assert.deepEqual(files, ['sky.webp', 'title.webp'])

    const html = await readFile(join(dir, 'index.html'), 'utf8')
    assert.equal(html, '<!doctype html><img src="./art/sky.webp"><img src="./art/title.webp">')

    // Verify dimensions and exact alpha preservation on title.webp.
    const skyMeta = await sharp(join(artDir, 'sky.webp')).metadata()
    assert.equal(skyMeta.format, 'webp')
    assert.equal(skyMeta.width, 32)
    assert.equal(skyMeta.height, 18)

    const decodedTitle = await sharp(join(artDir, 'title.webp')).ensureAlpha().raw().toBuffer()
    for (let i = 3; i < titleRaw.length; i += 4) {
      assert.equal(decodedTitle[i], titleRaw[i], `alpha channel mismatch at byte ${i}`)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
