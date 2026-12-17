import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'

const SRC = resolve('public/art/star-sea.png')
const OUT_DIR = resolve('public/icons')

// Subtle gilded celestial ring + deep vignette frame to give the square icon
// crisp App-Store readability on both iOS and Android launchers.
function frameSvg(size, maskable = false) {
  const cx = size / 2
  const rOuter = maskable ? size * 0.38 : size * 0.46
  const rInner = maskable ? size * 0.35 : size * 0.43
  const sw = Math.max(1.5, size * 0.006)
  const vigStop = maskable ? '70%' : '56%'
  const vigEnd = maskable ? '85%' : '100%'
  const vigOpacity = maskable ? '1' : '0.72'
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <radialGradient id="vig" cx="50%" cy="50%" r="${maskable ? '50%' : '64%'}">
        <stop offset="${vigStop}" stop-color="#040f1d" stop-opacity="0"/>
        <stop offset="${vigEnd}" stop-color="#040f1d" stop-opacity="${vigOpacity}"/>
      </radialGradient>
      <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffeab6" stop-opacity="0.92"/>
        <stop offset="50%" stop-color="#d7a65c" stop-opacity="0.62"/>
        <stop offset="100%" stop-color="#ffe7aa" stop-opacity="0.88"/>
      </linearGradient>
    </defs>
    <rect width="${size}" height="${size}" fill="url(#vig)"/>
    <circle cx="${cx}" cy="${cx}" r="${rOuter}" fill="none" stroke="url(#gold)" stroke-width="${sw}" stroke-dasharray="${size * 0.06} ${size * 0.025} ${size * 0.01} ${size * 0.025}"/>
    <circle cx="${cx}" cy="${cx}" r="${rInner}" fill="none" stroke="#f0cf91" stroke-opacity="0.34" stroke-width="${sw * 0.6}"/>
  </svg>`)
}

async function renderIcon(size, outPath, { maskable = false } = {}) {
  const meta = await sharp(SRC).metadata()
  // Crop around the cultivator and Wanwu Muqi Ding focal point (x≈65%, y≈50%).
  const cropSize = maskable ? meta.height : Math.round(meta.height * 0.90)
  const left = Math.max(0, Math.min(meta.width - cropSize, Math.round(meta.width * 0.65 - cropSize * 0.5)))
  const top = Math.max(0, Math.min(meta.height - cropSize, Math.round((meta.height - cropSize) * 0.52)))

  let pipeline = sharp(SRC).extract({ left, top, width: cropSize, height: cropSize })
  if (maskable) {
    // Keep subject comfortably inside Android's 80% safe zone and feather edges seamlessly.
    const inner = Math.round(size * 0.86)
    const pad = Math.floor((size - inner) / 2)
    const innerBuf = await pipeline.resize(inner, inner, { fit: 'cover' }).png().toBuffer()
    pipeline = sharp({
      create: { width: size, height: size, channels: 4, background: { r: 4, g: 15, b: 29, alpha: 1 } }
    }).composite([
      { input: innerBuf, left: pad, top: pad },
      { input: frameSvg(size, true) }
    ])
  } else {
    pipeline = pipeline
      .resize(size, size, { fit: 'cover' })
      .composite([{ input: frameSvg(size, false) }])
  }

  const out = await pipeline.flatten({ background: '#040f1d' }).png({ palette: true, quality: 95, compressionLevel: 9 }).toBuffer()
  await writeFile(outPath, out)
  return out.length
}

await mkdir(OUT_DIR, { recursive: true })
const targets = [
  ['icon-512.png', 512, { maskable: false }],
  ['icon-192.png', 192, { maskable: false }],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { maskable: false }]
]

for (const [name, size, opts] of targets) {
  const bytes = await renderIcon(size, resolve(OUT_DIR, name), opts)
  console.log(`Generated public/icons/${name} (${size}x${size}, ${(bytes / 1024).toFixed(1)} KB)`)
}
