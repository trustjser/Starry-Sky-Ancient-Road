import { readFile, writeFile } from 'node:fs/promises'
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
for(const [,path] of html.matchAll(/src="(\.\/art\/[^"]+\.png)"/g)){
  const png=await readFile(resolve(dir,path))
  bundle=bundle.replace('src="'+path+'"',()=> 'src="data:image/png;base64,'+png.toString('base64')+'"')
}
await writeFile(resolve(dir,'星空古路.html'),bundle)
console.log('Offline game: dist/星空古路.html')
