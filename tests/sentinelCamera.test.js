import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { lockCamera, sequence } from '../src/sentinelCamera.js'
import { SENTINEL_DURATION } from '../src/sentinel.js'
import { Voyage, X_LIMIT, Y_LIMIT } from '../src/voyage.js'

function project(aspect,sim) {
  const camera=new PerspectiveCamera(54,aspect,.1,300)
  camera.position.set(sim.x*.47,3.31+sim.y*.56,10)
  lockCamera(camera,sim,()=>0,false)
  camera.updateMatrixWorld()
  const b=sim.boss
  return {
    camera,
    rider:new Vector3(sim.x,sim.y,0).project(camera),
    furnace:new Vector3(b.x,b.y,b.z).project(camera)
  }
}

test('lock-on keeps both targets inside the frame at the travel limits and every attack depth',()=>{
  const sim=new Voyage()
  sim.startBossTest()
  sim.boss.state='fight'
  for(const a of [.42,.72,1,1.78,2.37]){
    for(const x of [-X_LIMIT,0,X_LIMIT])for(const y of [-Y_LIMIT,0,Y_LIMIT]){
      sim.x=x
      sim.y=y
      for(const z of [-26,-22,-13])for(const bx of [-4,4])for(const by of [1,4]){
        Object.assign(sim.boss,{x:bx,y:by,z})
        const {rider,furnace}=project(a,sim)
        for(const p of [rider,furnace]){
          assert.ok(Math.abs(p.x)<.8 && Math.abs(p.y)<.73 && Math.abs(p.z)<1)
        }
        assert.ok(furnace.y>rider.y)
      }
    }
  }
})

test('the lens and lighting depend on simulation time, and settle at the same combat framing after cuts',()=>{
  const sim=new Voyage()
  sim.startBossTest()
  const b=sim.boss
  for(const a of [.46,1.78]){
    for(const [state,duration] of Object.entries(SENTINEL_DURATION)){
      b.state=state
      b.rage=state!=='rise'
      for(let i=0;i<=60;i++){
        b.time=duration*i/60
        const {camera}=project(a,sim)
        const values=Object.values(sequence(b))
        assert.ok(values.every(x=>x>=0 && x<=1))
        assert.ok(camera.matrixWorld.elements.every(Number.isFinite))
        assert.ok(camera.matrixWorld.equals(project(a,sim).camera.matrixWorld))
      }
      b.time=duration
      const {camera}=project(a,sim)
      if(state==='fall'){
        assert.ok(camera.position.distanceTo(new Vector3(0,3.31,10))<1e-6)
        assert.equal(camera.fov,54)
      }else{
        b.state='fight'
        assert.ok(camera.matrixWorld.equals(project(a,sim).camera.matrixWorld))
      }
    }
  }
})

test('the pursuit keeps the rider and furnace framed through the shoulder change at both rails',()=>{
  for(const aspect of [.42,.78,1.78])for(const rail of [-1,1]){
    const sim=new Voyage()
    sim.startBossTest()
    sim.boss.rage=true
    const beats=new Set()
    let previous
    for(let i=0;i<60*9;i++){
      const b=sim.boss
      const direction=b.melee?.move===2?-rail:rail
      sim.tick(1/60,{x:direction,y:direction})
      if(b.state!=='fight')continue
      const {rider,furnace,camera}=project(aspect,sim)
      for(const p of [rider,furnace]){
        assert.ok(Math.abs(p.x)<.79 && Math.abs(p.y)<.71 && Math.abs(p.z)<1)
      }
      if(previous)assert.ok(rider.distanceTo(previous)<.13)
      previous=rider
      if(b.melee?.contact && b.melee.contactAge===0){
        beats.add(b.round)
        assert.ok(camera.fov>54)
      }
    }
    assert.equal(beats.size,3)
  }
})
