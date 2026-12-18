import { mkdir, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { AUDIO_MANIFEST } from '../../src/audio/assets.js'
import { ensureSwiftRenderer, writeWav, encodeM4a, masterAndNormalize, measureAudio } from './dsp.mjs'
import { buildBgmTrack } from './scores.mjs'
import { buildSfxSample } from './sfx-recipes.mjs'

const outDir = resolve('public/audio')
await mkdir(outDir, { recursive: true })
await ensureSwiftRenderer()

const onlyArg = process.argv.find(a => a.startsWith('--only='))
const onlyPrefix = onlyArg ? onlyArg.slice('--only='.length) : null
const targets = onlyPrefix
  ? AUDIO_MANIFEST.filter(e => e.key.startsWith(onlyPrefix) || e.key === onlyPrefix)
  : AUDIO_MANIFEST
assert.ok(targets.length > 0, `No AUDIO_MANIFEST entries matched --only=${onlyPrefix}`)

let totalBytes = 0
for (const entry of targets) {
  const result = entry.kind === 'bgm'
    ? await buildBgmTrack(entry.key)
    : await buildSfxSample(entry.key)

  const mastered = masterAndNormalize(result.L, result.R, {
    targetRmsDb: result.targetRmsDb ?? (entry.kind === 'bgm' ? -13.5 : -12.0),
    peakDb: result.peakDb ?? -1.0,
    softDrive: result.softDrive ?? (entry.kind === 'bgm' ? 1.12 : 1.3),
    loop: Boolean(result.loop),
  })
  const stats = measureAudio(mastered.L, mastered.R, Boolean(result.loop))
  assert.ok(stats.peakDb <= -0.5, `${entry.file} clipped: ${stats.peakDb.toFixed(2)} dBFS`)
  assert.ok(stats.rmsDb > -32, `${entry.file} too quiet: ${stats.rmsDb.toFixed(2)} dBFS`)
  if (entry.kind === 'bgm') {
    assert.ok(
      stats.rmsDb >= -15.0 && stats.rmsDb <= -12.0,
      `${entry.file} BGM RMS out of target range [-15, -12]: ${stats.rmsDb.toFixed(2)} dBFS`
    )
  }
  if (result.expectedSec) {
    assert.ok(
      Math.abs(stats.duration - result.expectedSec) < 0.05,
      `${entry.file} duration ${stats.duration.toFixed(2)}s != ${result.expectedSec}s`
    )
  }
  if (result.loop) {
    assert.ok(stats.seamDelta < 0.12, `${entry.file} loop seam jump ${stats.seamDelta.toFixed(4)}`)
  }

  const wavPath = `/tmp/star-road-final-${entry.key}.wav`
  const m4aPath = resolve(outDir, entry.file)
  let size
  try {
    await writeWav(wavPath, mastered.L, mastered.R)
    size = await encodeM4a(wavPath, m4aPath, result.bitrate ?? (entry.kind === 'bgm' ? 96000 : 80000))
  } finally {
    await unlink(wavPath).catch(() => {})
  }
  totalBytes += size
  const seamInfo = result.loop ? `  seam ${stats.seamDelta.toFixed(4)}` : ''
  console.log(
    `${entry.file.padEnd(24)} ${stats.duration.toFixed(2).padStart(6)}s  ` +
    `RMS ${stats.rmsDb.toFixed(1).padStart(5)} dB  Peak ${stats.peakDb.toFixed(1).padStart(5)} dB  ` +
    `${(size / 1024).toFixed(1).padStart(6)} KB${seamInfo}`
  )
}

const totalMb = totalBytes / (1024 * 1024)
console.log(`\nBuilt ${targets.length} audio assets: ${totalMb.toFixed(2)} MB total`)
if (!onlyPrefix) {
  assert.ok(totalMb < 5.5, `Audio assets exceeded budget: ${totalMb.toFixed(2)} MB`)
}
