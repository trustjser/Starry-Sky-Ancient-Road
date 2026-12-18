// Check the distributable itself. No browser, network or WebGL context is needed.
import { strict as assert } from 'node:assert'
import { readdir, readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { AUDIO_FILES } from '../src/audio/assets.js'

const dir=resolve('dist')
const read=path=>readFile(resolve(dir,path),'utf8')
const html=await read('星空古路.html')
const entry=await read('index.html')
const [script]=html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)
assert.ok(script,'Offline script is missing')
const syntax=spawnSync(process.execPath,['--input-type=module','--check'],{input:script[1],encoding:'utf8'})
assert.equal(syntax.status,0,syntax.stderr)
const scriptPath=entry.match(/<script[^>]*src="([^"]+)"/)[1]
assert.equal(script[1],(await read(scriptPath)).replace(/<\/script/gi,'<\\/script'))
const [style]=html.matchAll(/<style>([\s\S]*?)<\/style>/g)
const stylePath=entry.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)[1]
assert.ok(style && style[1]===await read(stylePath),'Built stylesheet did not round-trip')
for(const [,url] of style[1].matchAll(/url\(["']?([^"')]+)/g))assert.ok(url.startsWith('data:'),url)

const audioMatch = html.match(/<script id="offline-audio" type="application\/json">([\s\S]*?)<\/script>/)
assert.ok(audioMatch, 'Embedded offline audio bundle is missing')
const embeddedAudio = JSON.parse(audioMatch[1])
const diskAudio = (await readdir(resolve(dir, 'audio'))).filter(f => f.endsWith('.m4a')).sort()
const expectedAudio = [...AUDIO_FILES].sort()
assert.deepEqual(diskAudio, expectedAudio, 'Built dist/audio files do not match AUDIO_MANIFEST')
assert.deepEqual(Object.keys(embeddedAudio).sort(), expectedAudio, 'Embedded audio keys do not match AUDIO_MANIFEST')
for (const file of expectedAudio) {
  const expectedBytes = await readFile(resolve(dir, 'audio', file))
  const actualBytes = Buffer.from(embeddedAudio[file], 'base64')
  assert.ok(actualBytes.equals(expectedBytes), 'Embedded audio mismatch for ' + file)
}

const modelMatch = html.match(/<script id="offline-models" type="application\/json">([\s\S]*?)<\/script>/)
assert.ok(modelMatch, 'Embedded offline models bundle is missing')
const embeddedModels = JSON.parse(modelMatch[1])
const diskModels = (await readdir(resolve(dir, 'models'))).filter(f => f.endsWith('.glb')).sort()
assert.ok(diskModels.includes('boss-sentinel.glb'), 'Missing boss-sentinel.glb in dist/models')
assert.deepEqual(Object.keys(embeddedModels).sort(), diskModels, 'Embedded models keys do not match dist/models')
for (const file of diskModels) {
  const expectedBytes = await readFile(resolve(dir, 'models', file))
  const actualBytes = Buffer.from(embeddedModels[file], 'base64')
  assert.ok(actualBytes.equals(expectedBytes), 'Embedded model mismatch for ' + file)
}

const documentOnly=html.replace(script[0],'').replace(style[0],'').replace(audioMatch[0],'').replace(modelMatch[0],'')
for(const [,url] of documentOnly.matchAll(/(?:src|href)="([^"]+)"/g)){
  assert.ok(url.startsWith('data:')||url.startsWith('#'),'External reference '+url.slice(0,90))
}
const imgSources=text=>[...text.matchAll(/<img\s[^>]*src="([^"]+)"/g)].map(m=>m[1])
const expected=imgSources(entry)
const actual=imgSources(documentOnly)
assert.equal(expected.length,8)
assert.ok(expected.includes('./art/eclipsed-gate.webp'))
assert.equal(actual.length,expected.length)
const diskArt = (await readdir(resolve(dir, 'art'))).sort()
const expectedArt = expected.map(p => p.replace(/^\.\/art\//, '')).sort()
assert.deepEqual(diskArt, expectedArt, 'dist/art files must match referenced WebP images only')
for(const [i,src] of actual.entries()){
  assert.ok(expected[i].endsWith('.webp'), 'Expected WebP art asset: '+expected[i])
  const file=await readFile(resolve(dir,expected[i]))
  assert.ok(src==='data:image/webp;base64,'+file.toString('base64'),'Missing image '+expected[i])
}

// Verify PWA manifest, icons, and generated Service Worker in dist/.
assert.ok(/<link rel="manifest" href="\.\/manifest\.webmanifest">/.test(entry), 'Missing PWA manifest link in dist/index.html')
const manifest = JSON.parse(await read('manifest.webmanifest'))
assert.ok(manifest.name && manifest.short_name && manifest.start_url === './')
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3)
for (const icon of manifest.icons) {
  const bytes = await readFile(resolve(dir, icon.src))
  assert.ok(bytes.length > 0, 'Empty PWA icon ' + icon.src)
}
const appleIcon = await readFile(resolve(dir, 'icons/apple-touch-icon.png'))
assert.ok(appleIcon.length > 0, 'Missing apple-touch-icon.png')
const swSource = await read('sw.js')
const swSyntax = spawnSync(process.execPath, ['--check'], { input: swSource, encoding: 'utf8' })
assert.equal(swSyntax.status, 0, swSyntax.stderr)
for (const art of expectedArt) {
  assert.ok(swSource.includes('./art/' + art), 'Service Worker missing precached art: ' + art)
}
for (const file of diskModels) {
  assert.ok(swSource.includes('./models/' + file), 'Service Worker missing precached model: ' + file)
}
console.log('Verified embedded game module, styles, '+actual.length+' images, '+expectedAudio.length+' audio files, '+diskModels.length+' model files, PWA manifest/SW, and local-only asset references.')
