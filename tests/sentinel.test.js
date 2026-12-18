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

test('the gate stops dragon travel, locks both phases and opens exactly once',()=>{
  const g=arena()
  assert.equal(g.dragon,0)
  const b=g.boss
  run(g,2,true)
  assert.equal(b.hp,b.max)
  run(g,1)
  b.hp=b.max/2+1
  g.cast('nova')
  assert.equal(b.hp,b.max/2)
  assert.equal(b.state,'ignite')
  assert.equal(g.objects.length,0)
  run(g,1,true)
  assert.equal(b.hp,b.max/2)
  run(g,15,true)
  assert.equal(g.phase,'win')
  assert.equal(g.stats.kills,1)
  assert.equal(g.boss,null)
  for(const name of ['summon','ignite','shatter','win'])
    assert.equal(g.events.filter(e=>e.name===name).length,1)
})

test('telegraphed bolts hit a stationary rider, respect shield and allow vertical evasion',()=>{
  for(const action of ['shield','move','none','nova']){
    const g=arena()
    run(g,4.3)
    assert.equal(g.objects.filter(o=>o.vz).length,7)
    if(action==='move') for(let i=0;i<30;i++)g.tick(1/60,{y:1})
    else if(action!=='none')g.cast(action)
    run(g,1.5)
    assert.equal(g.hp,action==='none'?88:100)
    assert.equal(g.distance,ROUTE-90)
    assert.equal(g.objects.length,0)
  }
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
    if(g.boss?.state==="fight") g.cast("shield")
    g.tick(1/60,{shot:true})
  }
  assert.equal(g.phase,'win')
  assert.equal(g.events.filter(e=>e.name==='summon').length,1)
})

test('a last-moment guard knocks the sentinel down and doubles counter damage',()=>{
  const g=arena()
  run(g,5.32)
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
  const early=arena()
  run(early,4.4)
  early.cast('shield')
  run(early,1.4)
  assert.equal(early.hp,100)
  assert.equal(early.boss.stagger,0)
})
