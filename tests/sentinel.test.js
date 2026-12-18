import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage, ROUTE } from '../src/voyage.js'

function arena() {
  const g = new Voyage()
  g.launch()
  g.distance = ROUTE-91
  g.board()
  g.tick(.1)
  return g
}
function run(g,seconds,shot=false) {
  for(let i=0;i<seconds*60;i++) g.tick(1/60,{shot})
}

function until(g,done,steer=()=>({})) {
  for(let i=0;i<25*60 && g.phase==='flight' && !done();i++) g.tick(1/60,steer(g.boss))
  assert.ok(done(),`Timed out at ${g.phase}, ${g.boss?.state}, ${g.boss?.melee?.phase}, ${g.hp} HP`)
}

function dodge(b) {
  const input={}
  if(b?.skill && b.move!==1) {
    if(b.move===0 || (b.rage && !b.melee))input.y=b.aimY>0?-1:1
    if(b.move===2)input.x=b.aimX>0?-1:1
  }
  return input
}

// Reach the actual ranged portion of the sequence without spending cooldowns.
function volley(move) {
  const g=arena()
  until(g,()=>g.objects.some(o=>o.vz && o.move===move),b=>b.melee?dodge(b):{})
  assert.equal(g.hp,100)
  return g
}

function guardWindow(g) {
  until(g,()=>g.boss.incoming>0 && g.boss.incoming<.16)
}

test('the gate stops dragon travel, locks both phases and opens exactly once',()=>{
  const g=arena()
  assert.equal(g.dragon,0)
  const b=g.boss
  run(g,2,true)
  assert.equal(b.hp,b.max)
  until(g,()=>b.melee?.phase==='rush')
  b.hp=b.max/2+1
  g.cast('nova')
  assert.equal(b.hp,b.max/2)
  assert.equal(b.state,'ignite')
  assert.equal(b.melee,null)
  assert.equal(b.incoming,0)
  assert.equal(b.skill,'')
  assert.equal(g.objects.length,0)
  run(g,1,true)
  assert.equal(b.hp,b.max/2)
  assert.equal(g.hp,100)
  assert.ok(!g.events.some(e=>e.name==='melee'))
  run(g,15,true)
  assert.equal(g.phase,'win')
  assert.equal(g.stats.kills,1)
  assert.equal(g.boss,null)
  for(const name of ['summon','ignite','shatter','win'])
    assert.equal(g.events.filter(e=>e.name===name).length,1)
})

test('telegraphed bolts hit a stationary rider, respect shield and allow vertical evasion',()=>{
  for(const action of ['shield','move','none','nova']){
    const g=volley(0)
    assert.equal(g.objects.filter(o=>o.vz).length,7)
    if(action==='move') for(let i=0;i<30;i++)g.tick(1/60,{y:g.boss.aimY>0?-1:1})
    else if(action!=='none')g.cast(action)
    run(g,1.5)
    assert.equal(g.hp,action==='none'?88:100)
    assert.equal(g.distance,ROUTE-90)
    assert.equal(g.objects.length,0)
  }
})

test('the sentinel closes in, hits once per swing and drives the rider along the blade',()=>{
  const g=arena(),b=g.boss
  for(const move of [0,2]) {
    until(g,()=>b.melee?.phase==='windup' && b.move===move)
    const m=b.melee, hp=g.hp
    assert.equal(b.follow,move===2)
    if(!b.follow)assert.ok(b.z < -20)
    else assert.ok(b.z > -13)
    until(g,()=>m.phase==='rush')
    const launch=b.z
    until(g,()=>m.phase==='swing')
    assert.ok(b.z>launch && b.z < -6)
    assert.equal(g.hp,hp)
    until(g,()=>m.contact)
    assert.equal(m.contact,'hit')
    assert.equal(m.phase,'swing')
    assert.ok(b.z >= -6 && b.z < 0)
    assert.equal(g.hp,hp-(move===0?18:24))
    assert.equal(g.objects.length,0)
    assert.ok(b.stop>0)
    const {x,y}=g, time=b.time
    g.tick(1/60)
    assert.equal(b.time,time)
    until(g,()=>m.phase==='recover')
    assert.ok(move===0 ? g.x>x+.8 : g.y<y-.8)
    until(g,()=>!b.melee)
  }
  assert.ok(b.z < -20)
  for(const name of ['rush','melee','meleeHit','damage']) {
    assert.equal(g.events.filter(e=>e.name===name).length,2)
  }
  assert.ok(!g.events.some(e=>e.name==='volley'))
})

test('nova can wound the charging sentinel but does not erase a committed melee warning',()=>{
  const g=arena(),b=g.boss
  until(g,()=>b.melee?.phase==='rush')
  const {incoming,melee}=b
  assert.ok(incoming>0)
  g.cast('nova')
  assert.equal(b.hp,b.max-6)
  assert.equal(b.incoming,incoming)
  until(g,()=>melee.contact)
  assert.equal(melee.contact,'hit')
  assert.equal(g.hp,82)
})

test('moving along the edge still takes the sweep and the overhead at the rails',()=>{
  const g=arena(),b=g.boss
  until(g,()=>b.melee?.phase==='windup')
  until(g,()=>b.melee.contact,()=>({x:1}))
  assert.ok(g.x-b.aimX>5)
  assert.equal(b.melee.contact,'hit')
  until(g,()=>b.melee?.move===2)
  until(g,()=>b.melee.contact,()=>({y:1}))
  assert.ok(g.y-b.aimY>2)
  assert.equal(b.melee.contact,'hit')
})

test('an idle rider cannot drift through the sentinel',()=>{
  const g=arena()
  run(g,60)
  assert.equal(g.phase,'loss')
  assert.equal(g.events.filter(e=>e.name==='loss').length,1)
})

test('boss test starts at the gate with the selected difficulty and uses the normal ending',()=>{
  const g=new Voyage(Math.random,{difficulty:'hard'})
  g.startBossTest()
  assert.equal(g.stage,2)
  assert.equal(g.boss.state,'rise')
  assert.equal(g.boss.hp,76)
  assert.equal(g.hp,100)
  assert.deepEqual(g.events.map(e=>e.name),['summon'])
  for(let i=0;i<35*60;i++){
    // Read each blade. A shield held from the start misses the second beat.
    const b=g.boss
    if(b?.incoming>0 && b.incoming<.17 && b.move!==1 && !g.invincible) {
      g.cast(g.cd.shield>0?'dash':'shield')
    }
    g.tick(1/60,{shot:true})
  }
  assert.equal(g.phase,'win')
  assert.equal(g.events.filter(e=>e.name==='summon').length,1)
  assert.ok(g.events.some(e=>e.name==='parry'))
  assert.ok(g.events.some(e=>e.name==='evade'))
})

test('a last-moment guard knocks the sentinel down and doubles counter damage',()=>{
  for(const g of [arena(),volley(0)]){
    guardWindow(g)
    g.cast('shield')
    run(g,.26)
    assert.ok(g.boss.stagger>1.6)
    assert.equal(g.events.filter(e=>e.name==='parry').length,1)
    assert.equal(g.hp,100)
    assert.equal(g.objects.length,0)
    const hp=g.boss.hp
    g.cast('nova')
    assert.equal(g.boss.hp,hp-12)
    run(g,2.5)
    assert.equal(g.boss.stagger,0)
  }
  const early=arena()
  until(early,()=>early.boss.melee?.phase==='rush')
  early.cast('shield')
  until(early,()=>early.boss.melee.contact)
  assert.equal(early.boss.melee.contact,'block')
  assert.equal(early.events.filter(e=>e.name==='meleeBlock').length,1)
  assert.equal(early.hp,100)
  assert.equal(early.boss.stagger,0)
  until(early,()=>early.boss.melee?.move===2)
  assert.ok(early.boss.follow)
})

test('the opening cannot waste a cooldown or launch stray shots',()=>{
  const g=arena()
  for(const skill of Object.keys(g.cd)) g.cast(skill)
  g.tick(.1,{shot:true,x:1,y:-1})
  assert.ok(Object.values(g.cd).every(v=>v===0))
  assert.equal(g.objects.length,0)
  assert.equal(g.x,0)
  assert.equal(g.y,0)
})

test('a last-moment dash refunds recovery, doubles damage and then expires',()=>{
  for(const g of [arena(),volley(0)]){
    guardWindow(g)
    g.cast('dash')
    run(g,.26)
    assert.equal(g.events.filter(e=>e.name==='evade').length,1)
    assert.equal(g.hp,100)
    assert.ok(g.cd.dash<=2 && g.cd.dash>1.7)
    const hp=g.boss.hp
    g.cast('shot')
    run(g,.45)
    assert.equal(g.boss.hp,hp-2)
    run(g,.5)
    g.cast('shot')
    run(g,.45)
    assert.equal(g.boss.hp,hp-3)
  }
})

test('a blade edge hits between segments, blocking the seam counts once',()=>{
  for(const shield of [false,true]){
    const g=volley(0)
    const {dodges}=g.stats
    g.x+=g.x>0?-.925:.925
    g.y+=g.y>0?-.52:.52
    if(shield)g.cast('shield')
    run(g,1.5)
    assert.equal(g.hp,shield?100:88)
    assert.equal(g.events.filter(e=>e.name===(shield?'block':'damage')).length,1)
    assert.equal(g.stats.dodges,dodges)
  }
})

test('the corona has a genuine safe eye and counts once as a dodge',()=>{
  for(const offset of [0,3]){
    const g=volley(1)
    assert.equal(g.boss.move,1)
    const hp=g.hp,{dodges}=g.stats
    g.x+=g.x>0?-offset:offset
    run(g,1.35)
    assert.equal(g.hp,offset?hp-13:hp)
    assert.equal(g.stats.dodges,dodges+(offset?0:1))
  }
})

function enraged() {
  const g=arena()
  until(g,()=>g.boss.state==='fight')
  g.boss.hp=g.boss.max/2+1
  g.cast('nova')
  until(g,()=>g.boss.rage && g.boss.melee)
  return g
}

test('wrath locks once per beat, re-aims the overhead and finishes with a reverse sweep',()=>{
  const g=enraged(),b=g.boss
  const first=b.melee
  until(g,()=>first.contact,()=>({x:1,y:1}))
  assert.deepEqual([first.move,first.aimX,first.aimY,first.contact],[0,0,0,'miss'])
  until(g,()=>b.melee && b.melee!==first)
  const second=b.melee
  assert.ok(b.follow && second.move===2)
  assert.ok(second.aimX>5 && second.aimY>2)
  until(g,()=>second.contact,()=>({x:-1,y:-1}))
  assert.equal(second.contact,'miss')
  until(g,()=>b.melee && b.melee!==second)
  const third=b.melee
  assert.ok(b.follow && third.move===0 && third.side===-first.side)
  assert.ok(third.aimX < -5 && third.aimY < -2)
  assert.equal(g.hp,100)
  until(g,()=>third.contact)
  assert.equal(third.contact,'hit')
  assert.ok(g.vx<0)
})

test('a parry on either of the first two wrath strikes cancels all remaining pursuit',()=>{
  for(const beat of [1,2]){
    const g=enraged(),b=g.boss
    if(beat===2)until(g,()=>b.melee?.move===2,dodge)
    guardWindow(g)
    g.cast('shield')
    until(g,()=>b.melee.contact)
    assert.equal(b.melee.contact,'parry')
    assert.ok(b.stagger>0)
    until(g,()=>b.skill)
    assert.equal(b.move,1)
    assert.ok(!b.follow)
    assert.equal(g.events.filter(e=>e.name==='melee').length,beat)
    assert.equal(g.hp,100)
  }
})

test('both phases are avoidable with movement alone across frame rates',()=>{
  for(const fps of [30,75,120]){
    for(const moving of [false,true]){
      const g=new Voyage()
      g.startBossTest()
      for(let i=0;i<30*fps && g.phase==='flight';i++){
        g.tick(1/fps,{shot:true,...(moving?dodge(g.boss):{})})
      }
      assert.equal(g.phase,moving?'win':'loss')
      assert.equal(g.hp,moving?100:0)
    }
  }
})
