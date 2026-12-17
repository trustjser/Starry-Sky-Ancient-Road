import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'

const ART_SRC_RE = /src="(\.\/art\/([^"]+)\.png)"/g

export const WEBP_OPTIONS = {
  quality: 90,
  alphaQuality: 100,
  smartSubsample: true,
  effort: 6
}

// Convert referenced dist/art PNGs to high-quality WebP (with lossless alpha)
// and prune unreferenced art files from dist/art while leaving public/art untouched.
export async function optimizeArt(distDir = resolve('dist')) {
  const htmlPath = resolve(distDir, 'index.html')
  const artDir = resolve(distDir, 'art')
  let html = await readFile(htmlPath, 'utf8')

  const referenced = new Map()
  for (const [, relPath, stem] of html.matchAll(ART_SRC_RE)) {
    referenced.set(`${stem}.png`, { relPath, stem })
  }

  const diskFiles = (await readdir(artDir)).sort()
  const converted = []
  const pruned = []
  const jobs = []

  for (const file of diskFiles) {
    const filePath = resolve(artDir, file)
    const entry = referenced.get(file)
    if (!entry) {
      pruned.push(file)
      jobs.push(rm(filePath, { force: true }))
      continue
    }
    jobs.push((async () => {
      const input = await readFile(filePath)
      const output = await sharp(input).webp(WEBP_OPTIONS).toBuffer()
      const webpName = `${entry.stem}.webp`
      await writeFile(resolve(artDir, webpName), output)
      await rm(filePath, { force: true })
      return { relPath: entry.relPath, from: file, to: webpName, before: input.length, after: output.length }
    })())
  }

  let beforeBytes = 0
  let afterBytes = 0
  for (const item of await Promise.all(jobs)) {
    if (!item) continue
    html = html.replaceAll(`src="${item.relPath}"`, `src="./art/${item.to}"`)
    beforeBytes += item.before
    afterBytes += item.after
    converted.push(item)
  }

  // Ensure every referenced PNG in HTML actually existed and was converted.
  for (const [pngName] of referenced) {
    if (!converted.some(item => item.from === pngName)) {
      throw new Error(`Referenced art asset missing from dist/art: ${basename(pngName)}`)
    }
  }

  await writeFile(htmlPath, html)
  return { converted, pruned, beforeBytes, afterBytes }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { converted, pruned, beforeBytes, afterBytes } = await optimizeArt()
  const mb = n => (n / 1048576).toFixed(2) + ' MB'
  const saved = beforeBytes ? ((1 - afterBytes / beforeBytes) * 100).toFixed(1) : '0.0'
  const pruneNote = pruned.length ? `; pruned unreferenced: ${pruned.join(', ')}` : ''
  console.log(`Optimized ${converted.length} art assets to WebP: ${mb(beforeBytes)} -> ${mb(afterBytes)} (-${saved}%)${pruneNote}`)
}
