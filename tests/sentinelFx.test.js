import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readFile } from 'node:fs/promises'
import { parseBossGlb } from '../src/bossModel.js'
import { createSentinelFx, bladeWave } from '../src/sentinelFx.js'
import { MELEE_CONTACT, MELEE_REACH, MELEE_WIDTH } from '../src/sentinel.js'
import { Voyage } from '../src/voyage.js'

test('a recycled blade takes the new wave orientation and keeps its collision centre', () => {
  const game = new Voyage()
  game.startBossTest()
  const {root,update} = bladeWave()
  const seen = new Set()
  // Let the complete pattern play, including the opening two melee beats.
  for(let i=0;i<22*60 && seen.size<3;i++) {
    game.tick(1/60)
    const o=game.objects.find(o=>o.vz)
    if(!o)continue
    root.position.set(o.x,o.y,o.z)
    update(o)
    assert.equal(root.rotation.z,o.angle)
    assert.deepEqual(root.position.toArray(),[o.x,o.y,o.z])
    assert.equal(root.children[0].material.uniforms.ring.value,+(o.move===1))
    assert.ok(root.scale.toArray().every(n=>n>0 && Number.isFinite(n)))
    assert.ok(root.children[0].material.uniforms.drift.value.toArray().every(Number.isFinite))
    seen.add(o.move)
  }
  assert.equal(seen.size,3)
})

test('sweep trails follow the GLB, freeze on pause and clear with sparks on retry', async () => {
  const bytes=await readFile(new URL('../public/models/boss-sentinel.glb',import.meta.url))
  const model=await parseBossGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  const arena=new T.Group(), group=new T.Group()
  arena.add(group)
  group.add(model.root)
  const draw=createSentinelFx(arena)
  const visible=()=>arena.children.filter(o=>o.isMesh && o.visible)
  const b={state:'fight',move:0,age:4,hit:0,hp:54,charge:.95,strike:0,rage:false}
  model.update(3,b.charge,0,b)
  draw(b,model,group)
  group.position.z+=4
  b.age+=.05
  b.charge=0
  b.strike=.7
  model.update(3.05,0,.7,b)
  draw(b,model,group)
  const trail=visible().find(o=>o.geometry.drawRange.count===6)
  assert.ok(trail)
  const pos=trail.geometry.attributes.position
  assert.ok(Math.abs(pos.getZ(1)-pos.getZ(3))>1)
  draw(b,model,group)
  assert.equal(trail.geometry.drawRange.count,6)
  b.hit=.14
  b.heavy=true
  draw(b,model,group)
  assert.ok(visible().some(o=>o.geometry.isInstancedBufferGeometry))
  draw({...b,state:'rise',age:0,hit:0,strike:0},model,group)
  assert.deepEqual(visible(),[])
})

test('the warning and strike share the committed plane, direction and contact time', () => {
  const arena=new T.Group(), group=new T.Group()
  arena.add(group)
  const draw=createSentinelFx(arena)
  for(const [move,side] of [[0,1],[0,-1],[2,-1]]){
    const melee={phase:'rush',u:.7,move,side,aimX:2,aimY:-1}
    const b={state:'fight',age:5,hit:0,charge:1,strike:0,move,rage:false,melee}
    draw(b,null,group)
    const wind=arena.children.find(o=>o.visible && o.isMesh)
    const uniforms=wind.material.uniforms
    assert.ok(uniforms.warning.value>0)
    assert.equal(uniforms.power.value,0)
    group.position.set(-7,4,-12)
    melee.phase='swing'
    melee.u=MELEE_CONTACT
    draw(b,null,group)
    assert.deepEqual(wind.position.toArray(),[2,-1,0])
    assert.ok(uniforms.power.value>0 && Math.abs(uniforms.front.value)<1e-6)
    assert.equal(uniforms.reach.value,MELEE_REACH[move])
    assert.equal(wind.scale.y,MELEE_WIDTH[move])
    const end=wind.localToWorld(new T.Vector3(1,0,0)).sub(wind.position)
    assert.ok(end.distanceTo(move===0 ? new T.Vector3(side,0,0) : new T.Vector3(0,-1,0))<1e-6)
    melee.phase='recover'
    draw(b,null,group)
    assert.equal(wind.visible,false)
  }
})

test('the return sweep lights and trails the right halberd', () => {
  const arena=new T.Group(), group=new T.Group()
  arena.add(group)
  const edge=new T.PlaneGeometry()
  const nodes={GeMoltenEdge:new T.Mesh(edge),HalberdMoltenEdge:new T.Mesh(edge)}
  nodes.GeMoltenEdge.position.x=-5
  nodes.HalberdMoltenEdge.position.x=5
  group.add(...Object.values(nodes))
  const draw=createSentinelFx(arena)
  const melee={phase:'rush',u:.8,move:0,side:-1,aimX:0,aimY:0}
  const b={state:'fight',age:4,hit:0,charge:1,strike:0,move:0,rage:true,melee}
  draw(b,{nodes},group)
  b.age+=.05
  nodes.HalberdMoltenEdge.position.x-=1
  draw(b,{nodes},group)
  const visible=arena.children.filter(o=>o.visible && o.isMesh)
  const glint=visible.find(o=>o.material.uniforms.gain)
  const trail=visible.find(o=>o.geometry.drawRange.count===6)
  assert.ok(glint.position.x>3)
  assert.ok(trail.geometry.attributes.position.getX(1)>3)
})

test('only physical contact produces a burst at the rider, frozen during hit-stop', () => {
  const arena=new T.Group(), group=new T.Group()
  arena.add(group)
  const draw=createSentinelFx(arena)
  const melee={phase:'recover',move:2,side:1,hitX:-3,hitY:2,contactAge:.05}
  const b={state:'fight',age:7,hit:0,charge:0,strike:0,move:2,rage:true,melee}
  const visible=()=>arena.children.filter(o=>o.visible && o.isMesh)
  for(const contact of ['hit','block','parry','miss','evade']){
    melee.contact=contact
    draw(b,null,group)
    if(contact==='miss'||contact==='evade'){
      assert.deepEqual(visible(),[])
      continue
    }
    const spray=visible().find(o=>o.geometry.isInstancedBufferGeometry)
    assert.equal(spray.material.uniforms.guard.value,+(contact!=='hit'))
    assert.deepEqual(spray.position.toArray(),[-3,2,0])
    const shock=visible().find(o=>o.material.uniforms.age)
    const scale=shock.scale.x
    draw(b,null,group)
    assert.equal(shock.scale.x,scale)
    assert.equal(spray.material.uniforms.time.value,.05)
    melee.contactAge=.2
    draw(b,null,group)
    assert.ok(shock.scale.x>scale)
    melee.contactAge=.05
  }
  melee.contact='hit'
  draw(b,null,group)
  draw({...b,state:'rise',age:0},null,group)
  assert.deepEqual(visible(),[])
})
