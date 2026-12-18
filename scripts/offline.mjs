import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// Keep Vite's regular build intact. Also make a self-contained copy for file://
// so that local play never needs a server or a network request.
const dir = resolve('dist')
const html = await readFile(resolve(dir,'index.html'),'utf8')
const jsTag = html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/)
const cssTag = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/)
if (!jsTag || !cssTag) throw Error('Missing built entry point')
const contents = tag=>readFile(resolve(dir,tag[1]),'utf8')
const js = await contents(jsTag)
const css = await contents(cssTag)
let bundle=html.replace(jsTag[0],()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
  .replace(cssTag[0],()=>'<style>'+css+'</style>')
  .replace(/<link rel="manifest"[^>]*>\s*/g, '')
const touchIcon = bundle.match(/<link rel="apple-touch-icon"[^>]*href="(\.\/icons\/[^"]+\.png)"[^>]*>/)
if (touchIcon) {
  const icon = await readFile(resolve(dir, touchIcon[1]))
  bundle = bundle.replace('href="' + touchIcon[1] + '"', () => 'href="data:image/png;base64,' + icon.toString('base64') + '"')
}
const mime = { '.png': 'image/png', '.webp': 'image/webp' }
for(const [,path,ext] of html.matchAll(/src="(\.\/art\/[^"]+(\.(?:png|webp)))"/g)){
  const img=await readFile(resolve(dir,path))
  bundle=bundle.replace('src="'+path+'"',()=> 'src="data:'+mime[ext]+';base64,'+img.toString('base64')+'"')
}
const audioDir = resolve(dir, 'audio')
const audioFiles = (await readdir(audioDir)).filter(f => f.endsWith('.m4a')).sort()
const audioMap = {}
for (const file of audioFiles) {
  const data = await readFile(resolve(audioDir, file))
  audioMap[file] = data.toString('base64')
}
const audioTag = '<script id="offline-audio" type="application/json">' + JSON.stringify(audioMap) + '</script>'
const modelsDir = resolve(dir, 'models')
let modelTag = ''
let modelCount = 0
try {
  const modelFiles = (await readdir(modelsDir)).filter(f => f.endsWith('.glb')).sort()
  modelCount = modelFiles.length
  if (modelFiles.length) {
    const modelMap = {}
    for (const file of modelFiles) {
      const data = await readFile(resolve(modelsDir, file))
      modelMap[file] = data.toString('base64')
    }
    modelTag = '<script id="offline-models" type="application/json">' + JSON.stringify(modelMap) + '</script>'
  }
} catch {}
bundle = bundle.replace('</body>', () => audioTag + modelTag + '</body>')
await writeFile(resolve(dir,'星空古路.html'),bundle)
console.log('Offline game: dist/星空古路.html (' + audioFiles.length + ' audio files, ' + modelCount + ' model files embedded)')
