import * as T from 'three'
import { glow, lightMat, mesh, texture } from './scenery.js'

const plane = new T.PlaneGeometry()
function additive(fragment,uniforms) {
  return new T.ShaderMaterial({
    uniforms:Object.fromEntries(Object.entries(uniforms).map(([key,value])=>[key,{value}])),
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      float fbm(vec2 p){
        return .5*noise(p)+.26*noise(p*2.04)+.14*noise(p*4.13)+.07*noise(p*8.4);
      }
      `+fragment
  })
}

// Plasma fissures vibrate inside an unchanging warning interval. The bright
// centerline and its two edges match the collision plane, even while banking.
export function fissure(scene){
  const material=additive(`
    uniform float t;
    void main(){
      vec2 uv=clamp(st,0.,1.);
      vec2 p=(uv-.5)*vec2(72.,5.);
      float charge=smoothstep(-2.,0.,t);
      float strike=step(0.,t);
      float arc=fbm(vec2(p.x*2.-t*3.,t*16.))-.46;
      float y=abs(p.y);
      float electric=abs(p.y-arc*(.25+strike*.95));
      float w=.011+charge*.028+strike*.15;
      float line=exp(-y/(w*2.));
      float bolt=exp(-electric/(w+.009));
      float tongues=fbm(vec2(p.x*2.-t*7.,p.y*4.+t*6.));
      float glow=(.12+charge*.18+strike*.9)*exp(-y*1.6)*(.45+tongues);
      float edge=exp(-abs(y-1.07)*95.)*(.24+charge*.33+.21*cos(p.x*6.-t*10.));
      vec3 red=vec3(1.,.015,.055);
      vec3 c=red*(glow+edge+1.6*line+bolt*.7);
      c+=vec3(1.8,.54,.12)*bolt*(.5+strike*2.);
      c+=vec3(1.7,.93,.61)*line*strike;
      float flare=max(0.,tongues*2.-y*.85);
      c+=strike*vec3(2.,.14,.03)*(flare*flare*flare);
      gl_FragColor=vec4(c,clamp(1.-smoothstep(.32,.55,t),0.,1.));
    }`,{t:0})
  const ribbon=mesh(scene,plane,material)
  ribbon.scale.set(72,5,1)
  return ray=>{
    ribbon.visible=!!ray
    if(!ray)return
    const v=ray.axis==='x'
    ribbon.position.set(v?ray.pos:0,v?0:ray.pos,.12)
    ribbon.rotation.z=v?Math.PI/2:0
    material.uniforms.t.value=ray.time
  }
}

export function wake(parent) {
  const group=new T.Group()
  parent.add(group)
  const strips=[]
  for(let i=0;i<14;i++) {
    const g=new T.PlaneGeometry(1,1,1,38)
    const mat=additive(`
      uniform float t, boost, strand;
      void main(){
        vec2 uv=clamp(st,0.,1.);
        float a=1.-uv.y;
        float x=abs(uv.x*2.-1.);
        float edge=max(0.,1.-x);
        float body=(edge>1e-4?pow(edge,2.1):0.)+exp(-x*20.)*.8;
        float noise=fbm(vec2(uv.x*4.+strand,a*12.-t*6.));
        float sp=max(0.,sin(a*20.-t*8.+strand));
        float sp2=sp*sp;
        float shine=.64+noise+sp2*sp2*sp2;
        vec3 amber=vec3(1.3,.56,.09),ice=vec3(.12,1.1,1.8);
        gl_FragColor=vec4(mix(amber,ice,boost),max(0.,body*shine*(1.-a)*(.52+boost*.25)));
      }`,{t:0,boost:0,strand:i})
    const s=mesh(group,g,mat)
    s.frustumCulled=false
    strips.push(s)
  }
  // The robe and tripod leave intertwined silk-like streams rather than rigid exhausts.
  const trace=[]
  return (sim,dt,boost)=>{
    if(!sim.speed)trace.length=0
    group.visible=sim.speed>0&&!sim.dragon
    if(!group.visible)return
    trace.unshift({x:sim.x,y:sim.y,age:0})
    while(trace.length>90)trace.pop()
    for(const point of trace)point.age+=dt
    strips.forEach((s,i)=>{
      const side=i%2?1:-1, k=i>>1
      const pos=s.geometry.attributes.position
      s.material.uniforms.t.value=sim.t
      s.material.uniforms.boost.value=boost
      let sample=0
      for(let j=0;j<=38;j++) {
        const a=j/38
        while(sample<trace.length-1&&trace[sample].age<a*.28) sample++
        const old=trace[sample]
        const angle=sim.t*3.2-a*8.1+i*1.25
        const u=side*(.58+.24*Math.sin(angle)+a*.28)+(old.x-sim.x)*a*.8
        const v=-.7+.21*Math.cos(angle)+a*(.36*Math.sin(angle*.55)-.4)+(old.y-sim.y)*a*.76
        const w=(1-a*.85)*(k===0?.41:.032+.036*(k%3))
        const dx=w*Math.cos(angle+a),dy=w*Math.sin(angle+a)
        const z=a*(6.2+.35*Math.sin(i))+.03
        pos.setXYZ(j*2,u-dx,v-dy,z)
        pos.setXYZ(j*2+1,u+dx,v+dy,z)
      }
      pos.needsUpdate=true
    })
  }
}

export function swordFlight(){
  const root=new T.Group()
  const blade=new T.OctahedronGeometry(1)
  const white=lightMat(null,0x84f7ff)
  white.color.multiplyScalar(4)
  const edge=mesh(root,blade,white)
  edge.scale.set(.092,.086,1.57)
  const hilt=mesh(root,blade,lightMat(null,0xffca7a),0,0,1.17)
  hilt.scale.set(.37,.07,.12)
  glow(root,0x38cfff,2.7,1.8,0,0,.3)
  const plume=additive(`
    uniform float t;
    void main(){
      vec2 uv=clamp(st,0.,1.);
      float x=abs(uv.x-.5)*2.;
      float e=max(0.,1.-x);
      float n=fbm(vec2(uv.x*5.,uv.y*5.-t*5.));
      gl_FragColor=vec4(.1,1.5,2.,max(0.,(.4+n)*(e*e*e)*uv.y*uv.y));
    }`,{t:0})
  for(let i=0;i<2;i++){
    const p=mesh(root,plane,plume,0,0,3.5)
    p.scale.set(1.5,6.8,1)
    p.rotation.order='ZXY'
    p.rotation.set(-Math.PI/2,0,i*1.57)
  }
  return {root,update(t){plume.uniforms.t.value=t}}
}

const bladeAura = (parent,x,y,dir)=>{
  const blade=new T.Group()
  blade.position.set(x,y,-.34)
  parent.add(blade)
  mesh(blade,new T.OctahedronGeometry(1),lightMat(null,0xffeeb1)).scale.set(.035,.035,1.19)
  mesh(blade,new T.OctahedronGeometry(1),lightMat(null,0xffb457),0,0,.64).scale.set(.15,.026,.083)
  glow(blade,0x66edff,.96,.95,0,0,.56)
  blade.rotation.set(-.3,.19*dir,.1)
  return blade
}

export function swordArray(parent,runes){
  const group=new T.Group()
  parent.add(group)
  const swords=[]
  for(let i=0;i<6;i++){
    const side=i%2?1:-1
    swords.push(bladeAura(group,side*(1.35+.31*(i>>1)),1.7-.49*(i>>1),side))
  }
  const formation=mesh(group,new T.PlaneGeometry(5,5),lightMat(runes,0xffc367,.46),0,.63,-1)
  let age=0
  return (sim,dt)=>{
    if(!sim.speed)age=0
    age=sim.cd.shot>0?.7:Math.max(0,age-dt)
    group.visible=age>0 && !sim.dragon
    formation.visible=!sim.shield && !sim.boss
    formation.material.opacity=age*.56
    formation.rotation.z=-sim.t*.48
    swords.forEach((s,i)=>{
      s.position.y=1.65-.48*(i>>1)+Math.sin(sim.t*3+i*.63)*.16
      s.rotation.y=(i%2?1:-1)*(.27+Math.sin(sim.t*3+i)*.09)
      s.scale.setScalar(T.MathUtils.smoothstep(age,0,.46))
    })
  }
}

export function impacts(scene,runes) {
  const circle=additive(`
    uniform float age;
    uniform vec3 tint;
    void main(){
      vec2 uv=clamp(st,0.,1.);
      vec2 p=2.*uv-1.;
      float r=length(p);
      vec2 dir=p/max(r,1e-4);
      float n=fbm(dir*10.+age*3.);
      float wave=abs(r-.69-n*.17);
      float ring=exp(-wave*27.)*(.5+n);
      float core=exp(-r*3.)*(.4+n);
      float rn=max(0.,noise(dir*80.)-.3);
      float rays=(rn*rn*rn)*core*7.;
      gl_FragColor=vec4(tint*(1.6*ring+core*3.+rays),max(0.,(1.-age)*(1.-smoothstep(.83,1.,r))));
    }`,{age:0,tint:new T.Color()})
  const list=Array.from({length:14},()=>{
    const root=new T.Group()
    scene.add(root)
    const vapor=mesh(root,plane,circle.clone())
    const mark=mesh(root,plane,lightMat(runes,0xffda75))
    const slash=glow(root,0xffe89d,1,1)
    slash.scale.set(1.8,.084,1)
    root.visible=false
    return {root,vapor,mark,slash}
  })
  let cursor=0
  return {
    clear(){for(const effect of list)effect.root.visible=false},
    start(e){
      const mode={
        kill:[9,.72,0xff7d28],hit:[3.8,.29,0x66eaff],dash:[6,.62,0x48eaff],
        block:[4,.35,0x84f5ff],orb:[2,.36,0xffc42c],damage:[3.4,.34,0xff3322],
        dragon:[15,.95,0xffc36d],launch:[11,.74,0xffc470]
      }[e.name]
      if(!mode)return
      const v=list[cursor++%list.length]
      const [radius,life,tint]=mode
      v.life=life
      v.radius=radius
      v.age=0
      v.root.position.set(e.x,e.y,e.z)
      v.root.visible=true
      v.slash.material.rotation=(Math.random()-.5)*2.5
      v.mark.visible=radius>=4
      v.vapor.material.uniforms.tint.value.setHex(tint).multiplyScalar(1.45)
      v.mark.material.color.setHex(tint)
    },
    update(dt){
      for(const v of list) {
        if(!v.root.visible)continue
        const a=v.age=Math.min(1,v.age+dt/v.life)
        v.root.visible=a<1
        v.root.scale.setScalar(v.radius*(1-(1-a)**3))
        v.mark.rotation.z=a
        v.mark.material.opacity=(1-a)*1.38
        v.slash.material.opacity=(1-a)**2*4
        v.vapor.material.uniforms.age.value=a
      }
    }
  }
}
