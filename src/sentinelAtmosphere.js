import * as T from 'three'
import { mesh } from './scenery.js'

const {smoothstep:smooth} = T.MathUtils

// Seeded fragments of the gate share one instanced draw. A second population
// stays trapped inside the ring until the death blow ejects it.
function fragments(arena) {
  let seed=901
  const unit=()=> (seed=seed*16807%2147483647)/2147483647
  const pieces=new T.InstancedMesh(new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({metalness:.48,roughness:.48,flatShading:true}),272)
  const m=new T.Object3D()
  const shards=Array.from({length:pieces.count},(_,i)=>{
    const angle=i*2.39996, r=unit(), speed=unit()
    pieces.setColorAt(i,new T.Color(i%7===0?0x966543:i%3?0x393334:0x555250))
    return {x:Math.cos(angle),y:Math.sin(angle),z:unit(),r,speed,size:.055+.52*unit()**4}
  })
  arena.add(pieces)
  pieces.frustumCulled=false
  return (t,b,cue)=>{
    const release=smooth(cue.fall,.24,.96)
    pieces.count=release?shards.length:72
    pieces.material.emissive.setRGB(1,.17,.026).multiplyScalar(cue.blast*.28)
    for(let i=0;i<pieces.count;i++){
      const s=shards[i]
      const debris=i>=72
      const radius=debris?release*(6+23*s.r):14+13*s.r+cue.blast*2
      const size=s.size*(debris?Math.sin(Math.PI*release)*1.52:1-smooth(cue.fall,.41,.85))
      m.scale.set(size*1.6,size*.51,size*.89)
      m.position.set(s.x*radius,s.y*radius*.71+2+Math.sin(t*s.speed+i),
        -11-s.z*42)
      if(debris){
        m.position.x+=b.x
        m.position.y+=b.y-release*release*10
        m.position.z=b.z+(s.z-.43)*22*release
      }
      m.rotation.set(t*s.speed+i,t*.4+s.r*26,i+release*7)
      m.updateMatrix()
      pieces.setMatrixAt(i,m.matrix)
    }
    pieces.instanceMatrix.needsUpdate=true
  }
}

// Soft drifting veils at different depths, and a propagating pressure front.
// Texture coordinates come from the same band-limited noise as the bronze.
export function atmosphere(arena,group,noise) {
  const stones=fragments(arena)
  const uniforms={grain:{value:noise},time:{value:0},heat:{value:0},blast:{value:0},fade:{value:1}}
  const vertexShader=`
    varying vec2 st;
    void main(){
      st=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`
  const mist=new T.ShaderMaterial({
    uniforms,vertexShader,transparent:true,depthWrite:false,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D grain;
      uniform float time,heat,blast,fade;
      void main(){
        vec2 p=st*vec2(1.65,.58);
        float w=texture2D(grain,p*.38+vec2(time*.012,.14)).b;
        float n=texture2D(grain,p+vec2(-time*.016,w*.08)).b;
        float mist=(n*.45+.52*w+.12)*pow(max(0.,1.-abs(2.*st.y-1.)),1.75);
        vec3 tint=mix(vec3(.125,.23,.31),vec3(.38,.105,.032),heat);
        gl_FragColor=vec4(tint*(.55+blast+w),mist*fade*.66);
      }`
  })
  const plane=new T.PlaneGeometry(1,1)
  mesh(arena,plane,mist,0,-5,-39).scale.set(160,32,1)
  mesh(arena,plane,mist,0,-10,-12).scale.set(-108,16,1)
  mist.side=T.DoubleSide
  mist.forceSinglePass=true
  const front=mesh(group,plane,new T.ShaderMaterial({
    uniforms,vertexShader,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D grain;
      uniform float time,heat,blast;
      void main(){
        vec2 p=2.*st-1.;
        float r=length(p);
        vec2 dir=p/max(r,.0001);
        float n=texture2D(grain,dir*.68+time*.042).b;
        float k=texture2D(grain,p*1.3+dir*n*.16).r;
        float d=r-.74-.14*n;
        float v=exp(-abs(d)*86.)+exp(-abs(d+.06)*15.)*k;
        vec3 c=mix(vec3(.42,.82,1.),vec3(1.55,.32,.035),heat);
        gl_FragColor=vec4(c*v*blast*(.32+n),1.);
      }`
  }),0,0,1)
  return (t,b,cue)=>{
    stones(t,b,cue)
    uniforms.time.value=t
    uniforms.heat.value=cue.wrath
    uniforms.blast.value=cue.blast
    uniforms.fade.value=1-smooth(cue.fall,.48,1)
    const start=b.state==='rise'?.5:b.state==='ignite'?.4:.25
    front.visible=cue.blast>0
    front.scale.setScalar(3+62*smooth(cue.u,start,start+.46))
  }
}
