import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { generateServiceWorker } from '../scripts/generate-sw.mjs'
import { registerPwa } from '../src/pwa.js'

test('registerPwa registers ./sw.js on https and localhost, and skips dev mode and file://', () => {
  const calls = []
  const nav = {
    serviceWorker: {
      register(url, opts) {
        calls.push([url, opts])
        return Promise.resolve()
      }
    }
  }
  const makeWin = (protocol, hostname, readyState = 'complete') => ({
    location: { protocol, hostname },
    document: { readyState },
    addEventListener(type, fn) { if (type === 'load') fn() }
  })

  // Skips Vite dev mode and file:// standalone bundle.
  assert.equal(registerPwa(makeWin('https:', 'sky-road.classset.app'), nav, true), false)
  assert.equal(registerPwa(makeWin('file:', ''), nav, false), false)
  assert.equal(registerPwa(makeWin('http:', 'example.com'), nav, false), false)
  assert.equal(calls.length, 0)

  // Registers on https and localhost / 127.0.0.1.
  assert.equal(registerPwa(makeWin('https:', 'sky-road.classset.app'), nav, false), true)
  assert.equal(registerPwa(makeWin('http:', '127.0.0.1', 'loading'), nav, false), true)
  assert.deepEqual(calls, [
    ['./sw.js', { scope: './' }],
    ['./sw.js', { scope: './' }]
  ])
})

test('generateServiceWorker produces valid syntax, separates core/audio precache, and rotates cache hash on change', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'star-road-sw-'))
  try {
    await mkdir(join(dir, 'assets'), { recursive: true })
    await mkdir(join(dir, 'art'), { recursive: true })
    await mkdir(join(dir, 'audio'), { recursive: true })
    await writeFile(join(dir, 'index.html'), '<!doctype html>')
    await writeFile(join(dir, 'manifest.webmanifest'), '{}')
    await writeFile(join(dir, 'assets/index-abc.js'), 'console.log(1)')
    await writeFile(join(dir, 'art/sky.webp'), 'webp-data')
    await writeFile(join(dir, 'audio/bgm-01.m4a'), 'm4a-data')
    await writeFile(join(dir, '星空古路.html'), 'offline-copy') // must be excluded from SW precache

    const first = await generateServiceWorker(dir)
    assert.equal(first.coreCount, 5) // ./, index.html, manifest.webmanifest, assets/index-abc.js, art/sky.webp
    assert.equal(first.audioCount, 1)

    const sw = await readFile(join(dir, 'sw.js'), 'utf8')
    const syntax = spawnSync(process.execPath, ['--check'], { input: sw, encoding: 'utf8' })
    assert.equal(syntax.status, 0, syntax.stderr)
    assert.ok(sw.includes('./art/sky.webp'))
    assert.ok(sw.includes('./audio/bgm-01.m4a'))
    assert.equal(sw.includes('星空古路.html'), false)

    // Modifying an asset rotates the cache name so stale caches are cleaned on activate.
    await writeFile(join(dir, 'assets/index-abc.js'), 'console.log(2)')
    const second = await generateServiceWorker(dir)
    assert.notEqual(second.cacheName, first.cacheName)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
