import * as T from 'three'
import { createDais, basaltMap } from './dais.js'
import { LANDING } from './voyage.js'

const tau=Math.PI*2
const {sin,cos}=Math
const {smoothstep}=T.MathUtils

// Five cabochons set into the broad band between the two engraved calendars.
// A stepped lip with scalloped petals cradles the polished stone on each side.
function settings(parent,time,awaken){
  const palette=[0x36ede0,0xfa6049,0xffb536,0xfff3d5,0x428bfd]
  const profile=[[.105,.018],[.117,.032],[.124,.031],[.131,.017],[.142,.023],
    [.153,.019],[.157,.012],[.178,.009],[.22,.005],[.222,-.005],[.104,-.005],[.105,.018]]
  const bezel=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),96)
  const {position}=bezel.attributes
  const tint=new T.Color()
  const color=new T.BufferAttribute(new Float32Array(position.count*3),3)
  for(let i=0;i<position.count;i++){
    const j=i%profile.length,a=tau*Math.floor(i/profile.length)/96
    const petals=.5+.5*cos(a*12)
    const r=profile[j][0]+(j===8||j===9?.039*petals:0)
    position.setXYZ(i,r*sin(a),profile[j][1]+(j===7?.011*petals:0),r*cos(a))
    tint.setHex([1,2,4,7].includes(j)?0xe5b462:0x775032)
    tint.multiplyScalar(j===7?.42+.82*petals:1)
    color.setXYZ(i,tint.r,tint.g,tint.b)
  }
  bezel.setAttribute('color',color)
  bezel.computeVertexNormals()
  const mount=new T.InstancedMesh(bezel,new T.MeshStandardMaterial({
    map:basaltMap(),vertexColors:true,metalness:.55,roughness:.38,side:T.DoubleSide
  }),5)
  mount.name='莲瓣金托'
  const stone=new T.MeshStandardMaterial({metalness:.14,roughness:.21})
  stone.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{awaken,time})
    shader.vertexShader='varying vec3 jade;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      jade=position;
    `)
    shader.fragmentShader='varying vec3 jade; uniform float awaken,time;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      float r=length(jade.xz), vein=sin(jade.z*16.+sin(jade.x*8.)*3.);
      float core=exp(-r*r*6.);
      float glow=.31+awaken*(.84+.21*sin(time*2.3+vein));
      totalEmissiveRadiance+=diffuseColor.rgb*(.8+core*2.+vein*.16)*glow+core*vec3(.37,.28,.17);
    `)
  }
  const gems=new T.InstancedMesh(new T.SphereGeometry(1,32,16),stone,5)
  gems.name='五色玉髓'
  const pivot=new T.Object3D()
  for(const [i,hex] of palette.entries()){
    const a=(i-2)*tau/5
    pivot.position.set(sin(a)*1.586,.003,cos(a)*1.586)
    pivot.scale.set(1,1,1)
    pivot.updateMatrix()
    mount.setMatrixAt(i,pivot.matrix)
    pivot.scale.set(.113,.059,.113)
    pivot.updateMatrix()
    gems.setMatrixAt(i,pivot.matrix)
    gems.setColorAt(i,tint.setHex(hex))
  }
  parent.add(mount,gems)
}

export function buildSummitAltar(parent,time,awaken) {
  const terrace=new T.Group()
  terrace.name='仙台断阶'
  const plinth=new T.Group()
  plinth.scale.set(.554,.66,.554)
  const heat=createDais(plinth)
  terrace.add(plinth)
  parent.add(terrace)
  settings(terrace,time,awaken)
  return seconds=>{
    const t=seconds-LANDING
    const wave=smoothstep(t,0,2.12)
    heat(seconds,wave,.045+.33*wave+.44*sin(wave*Math.PI))
  }
}
