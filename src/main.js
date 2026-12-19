import { sequence } from './sentinelCamera.js'
import { Exploration, stars, trialTime } from './explore.js'
import { showChart } from './starChart.js'
import { Flight } from './flight.js'
import { Soundscape } from './audio.js'
import { Voyage, ARRIVAL, ROUTE, stages, cooldown, clamp } from './voyage.js'
import { hazardMessage } from './hazards.js'
import { drawDial } from './dial.js'
import { setupViewportGuard, viewportSize } from './viewport.js'
import { canStartJoystick, createSkillTouchController } from './skillTouch.js'
import { registerPwa } from './pwa.js'

registerPwa()

const $ = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const explorationEnabled = false
for (const el of all('[data-exploration]')) el.hidden = !explorationEnabled
const skillButtons = all('[data-skill]')
const app = $('app'), home = $('home'), world = $('world'), dialog = $('panel'), sound = new Soundscape()
const defaults = {music:60,effects:75,muted:false,quality:'normal',shake:true}
const prefs = {...defaults}
try { Object.assign(prefs,JSON.parse(localStorage.getItem('star-road-preferences'))) } catch {}
function choose(level){
  prefs.difficulty=['easy','hard'].includes(level)?level:'normal'
  for(const b of all('[data-level]'))b.setAttribute('aria-pressed',String(b.dataset.level===prefs.difficulty))
}
choose(prefs.difficulty)
for(const b of all('[data-level]'))b.onclick=()=>{choose(b.dataset.level);save()}
const touch = matchMedia('(pointer:coarse)').matches
let flight, game, activePanel, busy=false, last=0, noticeEnd=0
let previewEnding=false
let keyboard = new Set(), stick
const skillTouch = createSkillTouchController({
  buttons: skillButtons,
  canCast: () => Boolean(game && game.phase === 'flight' && !activePanel && !game.revealing && !(game.boss && game.boss.state !== 'fight')),
  getCooldown: s => game?.cd?.[s] ?? 0,
  onCast: s => game?.cast(s)
})
drawDial($('astrolabe'))
const motes = $('motes').getContext('2d')
const sparks = Array.from({length:140},()=>({
  x:Math.random(),y:Math.random(),r:0.4+Math.random()**2*1.75,v:Math.random()+0.32,angle:Math.random()*6.28
}))
function menuParticles(t) {
  const {width:w,height:h}=motes.canvas
  motes.clearRect(0,0,w,h)
  motes.fillStyle='#ffcf7e'
  motes.shadowColor='#ff9e35'
  motes.shadowBlur=7
  for(const s of sparks) {
    const y=1-(s.y+t*s.v*0.033)%1
    const x=s.x+Math.sin(t*0.54+s.angle)*0.042
    motes.globalAlpha=(0.38+0.34*Math.sin(t*2+s.angle))*Math.min(1,y*2.8)
    motes.beginPath()
    motes.ellipse(x*w,y*h,s.r*0.6,s.r,-0.32,0,Math.PI*2)
    motes.fill()
  }
}
function resize(size = viewportSize(app)){
  motes.canvas.width=size.width
  motes.canvas.height=size.height
  if(flight){
    flight.resize(prefs.quality,size.width,size.height)
    if(game && activePanel) flight.draw(game,0,false)
  }
}
const viewportGuard = setupViewportGuard(resize, app)

function save(){
  try { localStorage.setItem('star-road-preferences',JSON.stringify(prefs)) } catch {}
}
function icon(id, symbol, label){
  $(id).querySelector('use').setAttribute('href','#'+symbol)
  $(id).setAttribute('aria-label',label)
  $(id).title=label
}
function volume(){
  const gain=prefs.muted?0:0.01
  sound.setVolume(prefs.music*gain,prefs.effects*gain)
  icon('audio',prefs.muted?'mute':'sound',prefs.muted?'开启声音':'静音')
  $('audio').setAttribute('aria-pressed',String(prefs.muted))
  for(const id of ['music','effects']){
    $(id).value = prefs[id]
    $(id).nextElementSibling.value=prefs[id]+'%'
  }
}
for(const id of ['music','effects']){
  $(id).oninput=()=>{
    prefs[id]=Number($(id).value)
    prefs.muted=false
    save()
    volume()
  }
  $(id).onchange=()=>sound.play('click')
}
$('quality').value=prefs.quality
$('quality').onchange=e=>{
  prefs.quality=e.target.value
  save()
  if(flight) {
    const {width,height}=viewportSize(app)
    flight.resize(prefs.quality,width,height)
    if(game)flight.draw(game,0,false)
  }
}
$('shake').checked=prefs.shake
$('shake').onchange=e=>{prefs.shake=e.target.checked;save()}
$('audio').onclick=()=>{
  prefs.muted=!prefs.muted
  volume()
  save()
}
volume()
$('full').hidden=!document.fullscreenEnabled
$('full').onclick=async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { $('full').hidden=true }
}
document.addEventListener('fullscreenchange',()=>icon('full',document.fullscreenElement?'shrink':'expand',document.fullscreenElement?'退出全屏':'全屏'))
document.addEventListener('pointerdown',()=>sound.unlock(),true)
for(const b of all('button:not([data-skill])')){
  b.addEventListener('pointerenter',()=>sound.play('hover'))
  b.addEventListener('click',()=>sound.play('click'))
}
function syncAudio(){
  const paused = !!game && !!activePanel && game.phase!=='loss'
  const current = !game?'menu': paused?'paused':
    game.dragon||game.phase==='preview'?'dragon':game.phase
  const b = game?.boss
  sound.sync({
    mood: current,
    phase: game?game.phase:'menu',
    stage: game?game.stage:0,
    speed: game?game.speed:0,
    dash: game?game.dash:0,
    shield: game?game.shield:0,
    dragon: game?game.dragon:0,
    hp: game?game.hp:100,
    hazard: game?game.hazard:null,
    boss: b ? {
      state: b.state,
      rage: b.rage,
      hp: b.hp,
      max: b.max,
      stagger: b.stagger,
      perfect: b.perfect,
      charge: b.charge,
      z: b.z,
      melee: !!b.melee,
    } : null,
    paused,
    hidden: document.hidden,
    t: game?game.t:0,
    arrival: game?game.arrival:0,
    x: game?game.x:0,
    y: game?game.y:0,
  })
}
const mood = syncAudio
function clearInput(){
  keyboard.clear()
  skillTouch.clear()
  stick=null
  $('joystick').hidden=true
}
function openPanel(id,title) {
  clearInput()
  activePanel=id
  mood()
  $('heading').textContent=title||({paused:'旅程暂停',settings:'游戏设置',guide:'玩法指南',unavailable:'星门未启'})[id]
  for(const section of all('#panel section')) section.hidden=section.id!==id
  $('back').hidden=['result','paused','chart'].includes(id)
  $('visions').hidden=!!game
  $('closePanel').hidden=id==='result'
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
  $(id==='paused'?'resume':id==='result'?'retry':'closePanel').focus({preventScroll:true})
}
function closePanel(){
  activePanel=null
  dialog.close()
  viewportGuard.sync()
  last=performance.now()
  mood()
}
function back(){
  if(activePanel==='chart')return closePanel()
  if(activePanel==='result') return
  if(game && activePanel!=='paused') openPanel('paused')
  else closePanel()
}
function pause(){
  if(!busy && game && !activePanel && (game.phase==='flight'||game.phase==='intro')) openPanel('paused')
}
dialog.oncancel=e=>{e.preventDefault();back()}
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return
  const r=dialog.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)back()
})
$('closePanel').onclick=$('back').onclick=back
$('halt').onclick=pause
$('resume').onclick=closePanel
for (const b of all('[data-open]')) b.onclick=()=>openPanel(b.dataset.open)
function mainMenu(){
  game=null
  closePanel()
  world.hidden=true
  world.classList.remove('reveal','ritual','quiet')
  previewEnding=false
  home.hidden=false
  $('halt').hidden=true
  clearInput()
}
for (const b of all('[data-home]')) b.onclick=mainMenu
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) { clearInput();pause() }
  syncAudio()
})
window.addEventListener('blur',()=>{ clearInput();pause() })

function flash(color,opacity=0.5,duration=520){
  const el=$('flash')
  el.style.background=color
  el.animate([{opacity},{opacity:0}],{duration,easing:'ease-out'})
  el.style.opacity=0
}
function report(message,duration=2.9){
  $('notice').textContent=message
  noticeEnd=game.t+duration
}
function loss(){
  const stats=game.stats
  $('halt').hidden=true
  $('hud').hidden=true
  $('epilogue').textContent='鼎光渐熄，归途未尽。再启五色祭坛，星门仍在彼岸。'
  $('stats').replaceChildren()
  for(const [title,v] of [[game.exploring?'星印':'航程',game.exploring?game.seals.size+'/7':progress()+'%'],['斩敌',stats.kills],['星辉',stats.orbs],['乘棺',stats.rides]]){
    const item=document.createElement('span')
    const value=document.createElement('b')
    value.textContent=v
    item.append(value,title)
    $('stats').append(item)
  }
  openPanel('result','星途未竟')
}
const progress=()=>Math.floor(100*game.distance/ROUTE)
const hints=touch?'左侧滑屏移动　右侧轮盘施法':'WASD 移动　按住空格施放剑气'
function resolveEvents(){
  for(const e of game.events){
    sound.play(({nova:'dash',heal:'orb',magnet:'orb',power:'orb',elixir:'orb',seal:'land'})[e.name]||e.name, { x: e.x, y: e.y, type: e.type, stage: game.stage, move:e.move, follow:e.follow, side:e.side })
    flight.effect(e)
    switch(e.name){
      case 'explore': report('点七星舆图选星　或按 F 引航',5);break
      case 'seal':
        try {localStorage.setItem('star-road-seals-'+game.difficulty,JSON.stringify([...game.seals]))}catch{}
        report(game.seals.size===7?'七印齐聚　打开星图降临北斗':stars[e.site].name+'星印已点亮')
        break
      case 'enter': if(stars[e.site].guards)report('击退守阵异兽　按住剑气');break
      case 'magnet':report('聚星玉 · 吸取星辉与法宝');break
      case 'power':report('斗字诀 · 剑气伤害翻倍');break
      case 'elixir':report('神泉 · 气血回复');break
      case 'launch':
        if(game.exploring)break
        flash('#fff5ce',0.95,850)
        report(hints,5)
        break
      case 'damage':
        if(game.boss?.melee)flash('radial-gradient(transparent 35%, #ae180acc 81%, #600200)',.74,420)
        else flash('radial-gradient(transparent 22%, #ff1b0b)',0.9)
        break
      case 'dragon':
        flash('#ffbf54',0.7,680)
        report('奇遇 · 九龙拉棺　无敌疾行')
        break
      case 'stage':
        flash('#fff2cd',0.75,830)
        report(game.stage===1?'葬星渊 · 提防眼魔放出的魔焰':'北斗天门 · 穿过最后的射线')
        break
      case 'win':
        clearInput()
        $('halt').hidden=true
        $('summary').hidden=$('again').hidden=previewEnding
        $('record').textContent='斩敌 '+game.stats.kills+'　星辉 '+game.stats.orbs+'　乘棺 '+game.stats.rides
        flash('#fff1c9',.98,1450)
        break
      case 'loss':
        flash('#410611',0.92,900)
        loss()
        break
    }
  }
  game.events.length=0
  mood()
}

function drawDuel(b){
  const cut=b && b.state!=='fight'
  $('hud').classList.toggle('duelCut',!!cut)
  $('bossReveal').hidden=!cut
  $('sentinel').hidden=!b || !!cut
  if(!b)return
  if(cut){
    const {u}=sequence(b)
    const rise=b.state==='rise', broken=b.state==='fall'
    $('bossVerse').textContent=rise?'北斗天门':broken?'天门重开':'炉心解封'
    $('bossTitle').textContent=rise?'镇路太古战傀':broken?'古路已通':'焚天怒相'
    const e=clamp((u-(rise ? .57 : .40))*8,0,1)*clamp((1-u)*10,0,1)
    $('bossReveal').style.opacity=e
    $('bossReveal').style.transform='translateY('+(1-e)*12+'px)'
    return
  }
  $('sentinel').classList.toggle('rage',b.rage)
  $('bossHp').style.transform='scaleX('+b.hp/b.max+')'
  $('bossLag').style.transform='scaleX('+b.lag/b.max+')'
  $('bossPercent').textContent=Math.ceil(b.hp/b.max*100)+'%'
  $('bossPhase').textContent=b.rage?'焚天怒相':'天门守将'
  const counter=b.stagger||b.perfect
  $('bossCast').classList.toggle('counter',!!counter)
  $('bossCast').textContent=b.stagger?'破势　双倍伤害':b.perfect?'瞬闪　双倍伤害':
    b.skill || (b.move===1 && b.incoming>0 ? '星葬　留在阵心' : '')
  const beat=$('guardBeat')
  beat.hidden=counter>0||!!b.skill||!b.incoming||b.move===1
  if(!beat.hidden){
    beat.classList.toggle('ready',b.incoming<=.26)
    beat.style.setProperty('--gap',Math.min(1,b.incoming/.94)*46+'%')
  }
}

function drawUI(){
  const intro=game.phase==='intro'
  const win=game.phase==='win'
  $('intro').hidden=!intro
  $('homecoming').hidden=!win
  $('hud').hidden=game.phase!=='flight'
  const d=game.distance
  const preview=game.phase==='preview'
  $('endPreview').hidden=!preview&&!previewEnding
  const showing=win && game.arrival<ARRIVAL
  world.classList.toggle('ritual',intro||showing)
  world.classList.toggle('reveal',game.revealing||preview)
  if(intro||win) {
    const t=win?game.arrival:game.t
    const inscription=$(intro?'intro':'homecoming').firstElementChild
    const f=clamp((t-(win?5.8:.35))/1.35,0,1)
    inscription.style.opacity=f*(intro?clamp((6.5-t)/1.4,0,1):1)
    inscription.style.transform='translateY('+((1-f)*-15)+'px)'
    $('skipArrival').hidden=!showing
    $('endActions').hidden=showing
  }
  if(game.phase!=='flight')return
  const boss=game.boss
  $('route').hidden=!!game.exploring||!!boss
  drawDuel(boss)
  $('compassBar').hidden=!game.exploring
  if(game.exploring){
    const i=game.target, site=stars[i], near=stars[game.active]
    const a=game.bearing()
    const dir=Math.abs(a)<.12?'↑':a<0?'↶':'↷'
    $('count').textContent=game.seals.size+'/7'
    let action=game.pilot?'停航':'引航'
    if(near && !game.seals.has(game.active)){
      if(near.guards)action='守阵 '+game.defeated+'/'+near.guards
      if(near.hazard)action='坚守 '+Math.ceil(trialTime-game.trial)+'s'
    }
    $('navigate').textContent=game.seals.size===7?'降临北斗':dir+' '+site.name+' · '+site.title+'　'+Math.round(game.range())+' 丈　'+action
  }
  $('boons').textContent=[['magnet','聚星玉'],['power','斗字诀'],['heal','者字秘']].filter(([id])=>game[id]>0).map(([id,label])=>label+' '+Math.ceil(game[id])+'s').join('　')
  $('chapter').textContent=stages[game.stage]
  $('passed').style.width=d/ROUTE*100+'%'
  $('percent').textContent=progress()+'%'
  $('kills').textContent=game.stats.kills
  $('orbs').textContent=game.stats.orbs
  $('mount').textContent=game.dragon?'九龙拉棺':'万物母气鼎'
  $('hp').textContent=game.hp+' / 100'
  $('health').style.width=game.hp+'%'
  $('health').style.filter=game.hp<35?'hue-rotate(-35deg) saturate(3)':''
  const ray=game.dragon?null:game.rays[0]
  const direction=game.rays.length===2?'斜向':ray?.axis==='x'?'左右':'上下'
  $('danger').dataset.type=game.hazard?.type||'ray'
  $('danger').textContent=game.hazard?hazardMessage(game):!ray?'':ray.time<0?'宇宙射线　'+direction+'闪避或开盾　'+(-ray.time).toFixed(1):'宇宙射线'
  $('notice').hidden=!!boss||!!game.hazard||!!ray||game.t>noticeEnd
  $('timers').textContent=game.dragon?'九龙护体　'+game.dragon.toFixed(1)+' s':game.shield?'母气护体　'+game.shield.toFixed(1)+' s':game.dash?'行字秘':''
  skillTouch.sync({ cd: game.cd, active: game, cooldownMax: cooldown })
}

const nextFrame=()=>new Promise(r=>requestAnimationFrame(r))
async function start(preview=''){
  if(busy || (preview==='explore' && !explorationEnabled))return
  busy=true
  clearInput()
  closePanel()
  $('preparing').hidden=false
  sound.play('start')
  try {
    await nextFrame()
    await nextFrame()
    flight ??= new Flight($('flight'))
    flight.reset()
    viewportGuard.sync()
    const options={difficulty:prefs.difficulty}
    if(preview==='explore'){
      try{
        const saved=JSON.parse(localStorage.getItem('star-road-seals-'+prefs.difficulty))
        if(Array.isArray(saved))options.stamps=saved
      }catch{}
      game=new Exploration(Math.random,options)
      preview=''
    }else game=new Voyage(Math.random,options)
    previewEnding=preview==='summit'
    const retryLabel=preview==='boss'?'再战战傀':'再踏古路'
    $('retry').firstElementChild.textContent=retryLabel
    $('again').textContent=retryLabel
    if(preview==='boss'){
      await flight.sentinel.ready
      game.startBossTest()
      resolveEvents()
    }else if(previewEnding){
      game.phase='win'
      game.replayArrival()
      resolveEvents()
    }else if(preview){
      game.phase='preview'
      game.t=23.3
      game.distance=552
      game.speed=42.9
      game.board()
    }
    noticeEnd=0
    drawUI()
    world.hidden=false
    home.hidden=true
    $('halt').hidden=!!preview && !game.bossTest
    flight.draw(game,0,false)
    if(!previewEnding)flash('#030913',.96,game.bossTest?360:1080)
    $('moveHint').innerHTML=game.exploring?(touch?'拖动转向与前进':'W S 进退　A D 转向　↑ ↓ 升降<br>M 星图　F 引航'):touch?'左侧拖动移动':innerWidth>620?'<kbd>W A S D</kbd> 移动<br><kbd>空格</kbd> 持续攻击':'方向键移动'
    mood()
  } catch(error) {
    console.error(error)
    mainMenu()
    openPanel('unavailable')
  } finally {
    $('preparing').hidden=true
    busy=false
    last=performance.now()
  }
}
$('play').onclick=()=>start()
if(explorationEnabled)$('explore').onclick=()=>start('explore')
$('bossTest').onclick=()=>start('boss')
$('retry').onclick=$('again').onclick=()=>start(game?.bossTest?'boss':game?.exploring?'explore':'')
function mapOpen(){
  openPanel('chart','七星舆图')
  showChart(game,i=>{game.navigate(i);closePanel()},()=>{game.descend();closePanel()})
}
function navigate(){
  if(game.seals.size===7)return mapOpen()
  if(game.pilot)game.pilot=false
  else game.navigate(game.target)
}
$('navigate').onclick=navigate
$('mapOpen').onclick=mapOpen
$('watch').onclick=()=>start('dragon')
$('watchDawn').onclick=()=>start('summit')
function endPreview(){
  const button=previewEnding?'watchDawn':'watch'
  mainMenu()
  openPanel('guide')
  $(button).focus()
}
$('endPreview').onclick=endPreview
$('skip').onclick=()=>{if(game?.phase==='intro')game.launch()}
$('skipArrival').onclick=()=>{game.skipArrival();syncAudio()}
$('replay').onclick=()=>{game.replayArrival();syncAudio()}
$('scenic').onclick=()=>world.classList.add('quiet')

const held=(...keys)=>keys.some(k=>keyboard.has(k))
function controls(){
  return {
    x:stick?.x??(Number(held('ArrowRight','KeyD'))-Number(held('ArrowLeft','KeyA'))),
    lift:game.exploring?Number(held('ArrowUp'))-Number(held('ArrowDown')):0,
    y:game.exploring?(stick?.y??(Number(held('KeyW'))-Number(held('KeyS')))):stick?.y??(Number(held('ArrowUp','KeyW'))-Number(held('ArrowDown','KeyS'))),
    shot:skillTouch.isFiring()||held('Space','KeyJ')
  }
}
const castKey={KeyQ:'nova',KeyR:'heal',ShiftLeft:'dash',ShiftRight:'dash',KeyE:'shield',Space:'shot',KeyJ:'shot'}
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||busy)return
  if(!e.repeat)sound.unlock()
  if(activePanel==='paused'&&e.code==='KeyP'&&!e.repeat){
    e.preventDefault()
    closePanel()
    return
  }
  if(activePanel)return
  if(!game){
    if(e.code==='Enter'&&document.activeElement===document.body&&!e.repeat)start()
    return
  }
  if(game.phase==='win'){
    if(e.code==='Escape'||e.code==='Space'){
      e.preventDefault()
      if(e.repeat)return
      if(world.classList.contains('quiet'))world.classList.remove('quiet')
      else if(e.code==='Escape'&&previewEnding)endPreview()
      else if(game.arrival<ARRIVAL){game.skipArrival();syncAudio()}
      else if(e.code==='Space')world.classList.add('quiet')
    }
    return
  }
  if(game.phase==='preview'){
    if(e.code==='Escape'){
      e.preventDefault()
      endPreview()
    }
    return
  }
  if(e.code==='Escape'||e.code==='KeyP'){
    if(!e.repeat){e.preventDefault();pause()}
    return
  }
  if(game.exploring && !e.repeat && ['KeyM','KeyF'].includes(e.code)){
    e.preventDefault()
    return e.code==='KeyM'?mapOpen():navigate()
  }
  if(!castKey[e.code]&&!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','KeyW','KeyS','KeyD','KeyA'].includes(e.code))return
  e.preventDefault()
  if(e.repeat)return
  keyboard.add(e.code)
  if(game.phase==='intro'&&e.code==='Space')game.launch()
  else if(castKey[e.code])game.cast(castKey[e.code])
})
window.addEventListener('keyup',e=>keyboard.delete(e.code))

for(const b of skillButtons) {
  b.onpointerdown=e=>{
    if(!game||activePanel||(e.pointerType==='mouse'&&e.button!==0))return
    e.preventDefault()
    skillTouch.pressSkill(b.dataset.skill,e.pointerId)
  }
  b.onclick=e=>{ if(e.detail===0&&game&&!activePanel) skillTouch.pressSkill(b.dataset.skill) }
}
$('flight').onpointerdown=e=>{
  if(e.pointerType!=='mouse')e.preventDefault()
  if(game?.phase==='win')world.classList.remove('quiet')
  if(game?.phase!=='flight'||activePanel||(e.pointerType==='mouse'&&e.button!==0))return
  if(e.pointerType==='mouse')skillTouch.startExternalFire(e.pointerId)
  else if(!stick&&!game.revealing&&canStartJoystick(e,viewportSize(app).width,$('skills').getBoundingClientRect())){
    stick={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:0,y:0}
    const joy=$('joystick')
    joy.hidden=false
    joy.style.left=e.clientX+'px'
    joy.style.top=e.clientY+'px'
    joy.firstElementChild.style.transform=''
  }
}
window.addEventListener('pointermove',e=>{
  if(stick?.id!==e.pointerId)return
  const dx=e.clientX-stick.startX,dy=e.clientY-stick.startY
  const factor=Math.max(37,Math.hypot(dx,dy))
  stick.x=dx/factor
  stick.y=-dy/factor
  $('joystick').firstElementChild.style.transform='translate('+stick.x*36+'px,'+-stick.y*36+'px)'
})
function release(e) {
  skillTouch.releasePointer(e.pointerId)
  if(e.pointerId===stick?.id){stick=null;$('joystick').hidden=true}
}
window.addEventListener('pointerup',release)
window.addEventListener('pointercancel',release)

function loop(now) {
  const dt=clamp((now-last)/1000,0,0.12)
  last=now
  if(!activePanel && !busy && !document.hidden){
    if(!game) menuParticles(now/1000)
    else if(game.phase==='preview'){
      game.dragon=Math.max(0,game.dragon-dt)
      game.t+=dt
      game.distance+=dt*game.speed
      if(game.dragon>0){
        resolveEvents()
        flight.draw(game,dt,prefs.shake)
        syncAudio()
      } else endPreview()
    } else {
      const input=controls()
      const steps=Math.max(1,Math.ceil(dt*75))
      for(let i=0;i<steps;i++)game.tick(dt/steps,input)
      resolveEvents()
      drawUI()
      flight.draw(game,dt,prefs.shake)
      syncAudio()
    }
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
