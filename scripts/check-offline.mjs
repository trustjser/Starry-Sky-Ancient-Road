// Check the distributable itself. No browser, network or WebGL context is needed.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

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

const documentOnly=html.replace(script[0],'').replace(style[0],'')
for(const [,url] of documentOnly.matchAll(/(?:src|href)="([^"]+)"/g)){
  assert.ok(url.startsWith('data:')||url.startsWith('#'),'External reference '+url.slice(0,90))
}
const imgSources=text=>[...text.matchAll(/<img\s[^>]*src="([^"]+)"/g)].map(m=>m[1])
const expected=imgSources(entry)
const actual=imgSources(documentOnly)
assert.equal(expected.length,7)
assert.equal(actual.length,expected.length)
for(const [i,src] of actual.entries()){
  const file=await readFile(resolve(dir,expected[i]))
  assert.ok(src==='data:image/png;base64,'+file.toString('base64'),'Missing image '+expected[i])
}
console.log('Verified embedded game module, styles, '+actual.length+' images and local-only asset references.')
