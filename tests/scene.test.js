import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { createDragons } from '../src/dragons.js'
import { createRider } from '../src/rider.js'
import { createBeast } from '../src/beasts.js'

test('the procession has nine independent moving skeletons and finite chain transforms', () => {
  const {root,heads,update}=createDragons()
  assert.equal(new Set(heads).size,9)
  const chains=root.children.find(o=>o.isInstancedMesh)
  assert.ok(chains.count>9)
  const start=heads.map(h=>h.position.clone())
  for(let frame=0;frame<=120;frame++){
    update(frame/15+23.3)
    root.updateMatrixWorld()
    for(const head of heads){
      const eye=head.localToWorld(new Vector3(0,.16,-.18))
      assert.ok(eye.toArray().every(Number.isFinite))
      assert.ok(eye.z<-9)
    }
    assert.ok(chains.instanceMatrix.array.every(Number.isFinite))
  }
  assert.ok(heads.every((h,i)=>h.position.distanceTo(start[i])>.1))
})

test('rider and both beasts animate without invalid vertices or pose transforms',()=>{
  for(const model of [createRider(),createBeast('wyvern'),createBeast('eye')]){
    for(const args of [[.1,0,0],[3.1,1,.25],[6.2,0,1]]){
      model.update(...args)
      model.root.updateMatrixWorld()
      model.root.traverse(node=>{
        assert.ok(node.matrixWorld.elements.every(Number.isFinite))
        if(!node.geometry)return
        const {position}=node.geometry.attributes
        assert.ok(position.array.every(Number.isFinite))
        if(node.geometry.index)assert.ok(node.geometry.index.array.every(i=>i<position.count))
      })
    }
  }
})
