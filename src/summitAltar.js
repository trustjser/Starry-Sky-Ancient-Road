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

// Two bronze votives guard the last step. The ribs rise to points around
// the cup. Place the wick inside the rim so the front petals occlude it.
function lamps(parent,time,awaken) {
  const profile=[
    [.23,-.64],[.24,-.08],[.24,-.053],[.218,-.045],[.17,-.021],[.156,.017],
    [.154,.036],[.135,.045],[.099,.053],[.081,.113],[.087,.144],[.122,.163],
    [.153,.175],[.181,.204],[.197,.225],[.16,.22],[.136,.198],[0,.188]
  ]
  const shape=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),80)
  const {position}=shape.attributes
  const colors=new T.BufferAttribute(new Float32Array(position.count*3),3)
  const tint=new T.Color()
  for(let i=0;i<position.count;i++){
    const a=tau*Math.floor(i/profile.length)/80,j=i%profile.length
    const petal=Math.pow(.5+.5*cos(10*a),1.65)
    const [radius,h]=profile[j]
    const leaf=j>=12&&j<=15
    const r=radius+(leaf?.022*petal:j<6?.004*cos(8*a):0)
    position.setXYZ(i,sin(a)*r,h+(leaf?petal*(j>=14?.087:.031):0),cos(a)*r)
    const gilt=[2,5,7,10,14,16].includes(j)
    tint.setHex(gilt?0xf5c36a:j<5?0x4d5960:0x986638)
    tint.multiplyScalar(.82+.42*petal)
    colors.setXYZ(i,tint.r,tint.g,tint.b)
  }
  shape.setAttribute('color',colors)
  shape.computeVertexNormals()
  const cup=new T.InstancedMesh(shape,new T.MeshStandardMaterial({
    vertexColors:true,map:basaltMap(),metalness:.38,roughness:.45,side:T.DoubleSide
  }),2)
  cup.name='长明莲灯'
  const flame=new T.InstancedMesh(new T.PlaneGeometry(1.36,1.36),new T.ShaderMaterial({
    uniforms:{time,awaken},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      varying float seed;
      void main(){
        p=position.xy;
        seed=instanceMatrix[3].x;
        vec4 eye=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        eye.xy+=p;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float seed;
      uniform float time,awaken;
      void main(){
        float a=seed+time*5.1;
        float lift=.86+.09*sin(a)+.05*sin(a*2.27);
        float h=clamp((p.y+.075)/(.27*lift),0.,1.);
        float x=p.x+h*h*(.066+.048*sin(a-6.*h));
        float width=.008+.054*(1.-h*h);
        float fire=exp(-x*x/(width*width))*sin(h*3.14159);
        float halo=exp(-length(p)*8.4)*(1.-smoothstep(.41,.66,length(p)));
        vec3 c=vec3(3.9,1.38,.12)*fire+vec3(4.,3.3,1.5)*fire*fire;
        c+=vec3(1.32,.46,.066)*halo*lift;
        gl_FragColor=vec4(c,.31+.33*awaken);
      }`
  }),2)
  flame.name='莲心灯火'
  const translation=new T.Matrix4()
  for(let i=0;i<2;i++){
    const x=i===0?-1.475:1.475
    cup.setMatrixAt(i,translation.makeTranslation(x,0,3.32))
    flame.setMatrixAt(i,translation.makeTranslation(x,.302,3.32))
  }
  parent.add(cup,flame)
}

export function buildSummitAltar(parent,time,awaken) {
  const terrace=new T.Group()
  terrace.name='仙台断阶'
  const plinth=new T.Group()
  plinth.scale.set(.554,.66,.554)
  const heat=createDais(plinth,basaltMap(),{rubble:false})
  // The radial carving already has darkened grooves baked into the stone.
  // Its tiny relief only needs to receive the traveller's and pine's shadows.
  for(const part of plinth.children)part.userData.receiveOnly=true
  terrace.add(plinth)
  parent.add(terrace)
  settings(terrace,time,awaken)
  lamps(terrace,time,awaken)
  return seconds=>{
    const t=seconds-LANDING
    const wave=smoothstep(t,0,2.12)
    heat(seconds,wave,.032+.23*wave+.41*sin(wave*Math.PI))
  }
}
