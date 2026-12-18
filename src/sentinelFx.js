import * as T from 'three'
import { MELEE_CONTACT, MELEE_REACH, MELEE_WIDTH } from './sentinel.js'

const smooth = T.MathUtils.smoothstep
const quad = new T.PlaneGeometry()
const blade = new T.PlaneGeometry(1, 1, 24, 12)
const vertex = (uv='2.*uv-1.') => `
  varying vec2 p;
  void main(){
    p=${uv};
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

// HDR, in linear light. Keep the hot white core narrow and let Optics diffuse it.
function light(parent, geometry, uniforms, fragmentShader, vertexShader = vertex()) {
  const material = new T.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}])),
    vertexShader, fragmentShader, side:T.DoubleSide, depthWrite:false,
    transparent:true, blending:T.AdditiveBlending
  })
  material.forceSinglePass = true
  const obj = new T.Mesh(geometry, material)
  obj.frustumCulled = false
  obj.visible = false
  parent.add(obj)
  return obj
}

const colors = `
  uniform float rage;
  vec3 heat(float a) {
    vec3 copper=mix(vec3(1.,.28,.028),vec3(1.,.046,.009),rage);
    vec3 hot=mix(vec3(1.,.88,.53),vec3(1.,.46,.12),rage);
    return a*mix(copper,hot,smoothstep(.75,3.,a));
  }
  float thread(float d, float thickness){
    float aa=max(.0001,fwidth(d)*.65);
    return 1.-smoothstep(thickness-aa,thickness+aa,abs(d));
  }`

// A blade is a crescent in the plane of impact. Its wake stretches back along
// the actual velocity, so the blade edge, not the plume, reaches the rider at z=0.
export function bladeWave() {
  const root = new T.Group()
  const sheet = light(root, blade, {rage:0,ring:0,age:0,seed:0,drift:new T.Vector2()}, `
    varying vec2 p;
    uniform float age, seed, ring;
    ${colors}
    void main(){
      float u=p.x, y=p.y;
      float falloff=1.-smoothstep(.64,1.,abs(u));
      float phase=age*11.+seed;
      float flow=phase-y*8.+sin(7.*u);
      float curl=sin(u*15.+flow)*.11+sin(u*26.-flow*.7)*.065;
      float strands=.5+.5*sin(u*65.+flow*2.+4.*curl);
      float lengthY=(.76+curl+.1*strands)*(1.-.55*abs(u));
      float tail=(1.-smoothstep(.02,lengthY,y))*smoothstep(-.02,.08,y);
      float core=thread(y,.019)+.49*thread(y-.055*(1.-u*u),.008);
      float ember=.4+.6*strands*strands;
      float flame=falloff*(1.75*exp(-abs(y)*13.)+tail*ember*.76);
      float stria=thread(y-.21-.04*sin(u*5.+phase),.009)*tail;
      float sparks=pow(max(0.,sin(44.*u+1.6*flow)),14.)*tail*strands;
      float rim=falloff*(2.45*core+.5*stria+.95*sparks);
      float spine=thread(abs(u)+abs(y)*.57-.12,.019)*exp(-abs(y)*2.);
      vec3 slash=heat(flame+rim+spine*1.8);
      vec3 jade=(flame+rim)*vec3(.15,.72,.68)+spine*vec3(1.95,1.58,.73);
      gl_FragColor=vec4(mix(slash,jade,ring*(1.-rage)),1.);
    }`, `
    varying vec2 p;
    uniform float ring;
    uniform vec2 drift;
    void main(){
      float u=uv.x*2.-1.;
      float v=uv.y*1.35-.35;
      p=vec2(u,v);
      float wake=max(v,0.);
      float curve=(1.-u*u)*mix(.17,-.26,ring);
      vec3 xyz=vec3(u,curve+v*(1.-ring*1.78),-.34*u*u);
      xyz.xy-=wake*drift;
      xyz.z-=wake*3.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(xyz,1.);
    }`)
  sheet.visible = true
  const u = sheet.material.uniforms
  return {root,update(o) {
    const angle = o.angle || 0
    const ring = o.move === 1
    const size = .3 + .7*smooth(o.age / (o.flight || 1),0,.52)
    root.rotation.z = angle
    root.scale.set((ring ? .86 : 1.21)*size, (ring ? .85 : 1.26)*size, 1)
    u.age.value = o.age
    u.rage.value = +o.rage
    u.ring.value = +ring
    u.seed.value = ((o.id || 0) % 47)*1.79
    const c=Math.cos(angle), s=Math.sin(angle)
    u.drift.value.set((o.vx*c+o.vy*s)/root.scale.x,(-o.vx*s+o.vy*c)/root.scale.y)
      .multiplyScalar(3/o.vz)
  }}
}

// Store two points on the actual weapon per sample, in arena space. The ribbon
// continues to decay in place while a lunging sentinel pulls back to recover.
function swordTrail(arena) {
  const count = 24
  const shape = new T.PlaneGeometry(1,1,1,count-1)
  const pos = shape.attributes.position.setUsage(T.DynamicDrawUsage)
  const uv = shape.attributes.uv.setUsage(T.DynamicDrawUsage)
  const strip = light(arena,shape,{rage:0},`
    varying vec2 p;
    ${colors}
    void main(){
      float u=p.x, age=p.y;
      float outer=thread(u-.962,.008)+.34*thread(u-.89,.006);
      float brush=pow(max(0.,sin(93.*u+4.*age+sin(u*27.))),5.);
      float edge=1.-smoothstep(.955,1.,u);
      float haze=pow(u,3.)*edge*(.33+brush*.47);
      float cuts=thread(u-.59,.003)+.66*thread(u-.64,.003);
      gl_FragColor=vec4(heat((2.6*outer+haze+cuts*.47)*pow(1.-age,1.5)),1.);
    }`,vertex('uv'))
  const samples = Array.from({length:count},()=>({time:0,a:new T.Vector3(),b:new T.Vector3()}))
  const end = new T.Vector3()
  let used=0, head=0, last=-1
  return (tip, base, time, active, rage, reset) => {
    if(reset || time-last>.23) used=0
    if(active && (reset || time>last)){
      head = (head+1)%count
      const sample = samples[head]
      sample.time=last=time
      sample.a.lerpVectors(base,tip,.34)
      sample.b.lerpVectors(base,tip,1.06)
      used=Math.min(used+1,count)
    }
    let rows=0
    for(let j=0;j<used;j++){
      const sample=samples[(head-j+count)%count]
      const v=(time-sample.time)/.22
      if(v>=1)break
      const i=j*2
      pos.setXYZ(i,sample.a.x,sample.a.y,sample.a.z)
      end.lerpVectors(sample.b,sample.a,.24*v)
      pos.setXYZ(i+1,end.x,end.y,end.z)
      uv.setXY(i,0,v)
      uv.setXY(i+1,1,v)
      rows++
    }
    strip.visible = rows>1
    if(!strip.visible)return
    shape.setDrawRange(0,6*(rows-1))
    strip.material.uniforms.rage.value=+rage
    pos.needsUpdate=uv.needsUpdate=true
  }
}

// Read the most distant vertex of the physical edge once, without assuming a
// specific blade length or the orientation of a particular GLB revision.
function weapon(arena, name) {
  const point = new T.Vector3(), tip = new T.Vector3(), base = new T.Vector3()
  const sweep = swordTrail(arena)
  const gleam = light(arena,quad,{rage:0,gain:0},`
    varying vec2 p;
    uniform float gain;
    ${colors}
    void main(){
      float r=length(p);
      float spike=exp(-80.*abs(p.y)-3.5*abs(p.x))+exp(-115.*abs(p.x)-7.*abs(p.y));
      float flare=1.2*exp(-6.*r)+3.6*exp(-32.*r)+1.8*spike;
      gl_FragColor=vec4(heat(flare*gain),1.);
    }`)
  let edge
  return (b,model,active,reset) => {
    const mesh=model?.nodes[name]
    if(!mesh?.geometry || !active) {
      gleam.visible=false
      sweep(tip,base,b.age,false,b.rage,reset || !mesh?.geometry)
      return
    }
    if(mesh!==edge){
      edge=mesh
      const pos=mesh.geometry.attributes.position
      point.set(0,0,0)
      for(let i=0;i<pos.count;i++){
        tip.fromBufferAttribute(pos,i)
        if(tip.lengthSq()>point.lengthSq())point.copy(tip)
      }
    }
    arena.worldToLocal(mesh.localToWorld(tip.copy(point)))
    arena.worldToLocal(mesh.parent.getWorldPosition(base))
    const gain=smooth(b.charge,.36,1)+smooth(b.strike,.1,1)
    gleam.visible=gain>0
    gleam.position.copy(tip)
    gleam.position.z+=.12
    gleam.scale.setScalar(3+gain*4)
    gleam.material.uniforms.gain.value=gain
    gleam.material.uniforms.rage.value=+b.rage
    sweep(tip,base,b.age,b.strike>.29 || b.charge>.88,b.rage,reset)
  }
}

// Hollow, radial telegraph on the seal. The iris breaks into the same number
// of teeth as the incoming star-burial wave.
function iris(arena) {
  const disc=light(arena,quad,{rage:0,gain:0},`
    varying vec2 p;
    uniform float gain;
    ${colors}
    void main(){
      float r=length(p);
      float a=atan(p.y,p.x);
      float tooth=abs(fract(a*mix(10.,16.,rage)/6.283185+.5)-.5);
      float d=abs(r-.62)+.36*tooth;
      float fins=thread(d-.147,.009)+.48*thread(d-.091,.006);
      float needles=(1.-smoothstep(.0,.045,tooth))*smoothstep(.48,.58,r)*(1.-smoothstep(.71,.96,r));
      float rings=thread(r-.43,.003)+.8*thread(r-.81,.004);
      float c=gain*(rings+.7*fins+1.85*needles+.26*exp(-abs(r-.62)*14.));
      gl_FragColor=vec4(mix(vec3(.18,.96,.77)*c,heat(c),rage),1.);
    }`)
  return (b,model,group) => {
    const gain=Math.max(b.charge,b.strike)
    disc.visible=b.state==='fight' && b.move===1 && gain>.02
    if(!disc.visible)return
    const seal=model?.nodes.StarSeal || group
    arena.worldToLocal(seal.getWorldPosition(disc.position))
    disc.position.z+=.5
    disc.rotation.z=b.age*.57+b.charge*1.72
    disc.scale.setScalar((6+7*b.charge+13*b.strike)*group.scale.x)
    disc.material.uniforms.gain.value=gain
    disc.material.uniforms.rage.value=+b.rage
  }
}

// In arena space, the cutting edge is tangent to z=0 at the committed aim.
// The sides of the arc recede towards the sentinel and the hot edge sweeps
// through its centre at the instant the simulation samples the rider.
function cuttingWind(arena) {
  const wind=light(arena,new T.PlaneGeometry(1,1,72,12),
    {rage:0,time:0,reach:0,front:0,warning:0,power:0},`
    varying vec2 p;
    uniform float time,front,warning,power;
    ${colors}
    void main(){
      float u=p.x, v=p.y;
      float ends=1.-smoothstep(.80,1.,abs(u));
      // Thin, converging filaments leave the centre of the sightline clear.
      float seam=abs(v)-(.05+.34*(1.-warning))*(.82+.18*sin(9.*u+time*8.));
      float glints=pow(.5+.5*sin(18.*abs(u)+time*15.),5.);
      float tell=(.35+1.05*glints)*thread(seam,.022)+.19*exp(-7.*abs(seam));
      float lag=front-u;
      float wake=smoothstep(-.05,.03,lag)*(1.-smoothstep(.05,1.36,lag));
      float flare=exp(-14.*abs(lag));
      float curl=sin(11.*u-time*9.+sin(5.*v));
      float d=v+.055*curl*lag;
      float grain=.5+.5*sin(94.*d+sin(7.*u+time)*3.+8.*lag);
      float silk=thread(d-.24*lag,.012)+.67*thread(d+.47*lag,.008);
      float edge=thread(d,.025)+.44*thread(d+.095,.008);
      float plume=(.46+.54*grain*grain)*exp(-4.8*abs(d));
      float blade=wake*(edge*2.4+.80*silk+plume)+flare*exp(-9.*abs(v))*4.;
      gl_FragColor=vec4(heat(ends*(warning*tell+power*blade)),1.);
    }`,`
    varying vec2 p;
    uniform float reach;
    void main(){
      p=uv*2.-1.;
      float u=p.x, v=p.y;
      float depth=sqrt(1.44-u*u)-1.2;
      vec3 point=vec3(u*reach,v*.68,reach*depth-1.88*abs(v));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
    }`)
  const uniforms=wind.material.uniforms
  return (b,m)=>{
    wind.visible=!!m && m.phase!=='recover' && (m.phase!=='windup' || m.u>.39)
    if(!wind.visible)return
    const cleave=m.move===2, swing=m.phase==='swing'
    wind.position.set(m.aimX,m.aimY,0)
    wind.rotation.z=cleave ? -Math.PI/2 : 0
    wind.scale.x=cleave ? 1 : m.side
    wind.scale.y=MELEE_WIDTH[m.move]
    uniforms.time.value=b.age
    uniforms.reach.value=MELEE_REACH[m.move]
    uniforms.rage.value=+b.rage
    uniforms.warning.value=m.phase==='windup' ? smooth(m.u,.39,1)
      : swing ? 1-smooth(m.u,.16,MELEE_CONTACT) : 1
    uniforms.front.value=swing ? 2*smooth(m.u,MELEE_CONTACT-.36,MELEE_CONTACT+.36)-1 : -1
    const parried=m.contact==='parry'
    uniforms.power.value=swing ? (1-smooth(m.u,.75,1))*(parried ? 1-smooth(m.contactAge,0,.08) : 1) : 0
  }
}

// Draw short travelling shards, not fixed lines pointing back to the origin.
// Each quad follows a decelerating ballistic path, elongated by its projected speed.
function sparkCloud(arena) {
  const shape=new T.InstancedBufferGeometry()
  shape.setAttribute('position',quad.attributes.position)
  shape.setAttribute('uv',quad.attributes.uv)
  shape.setIndex(quad.index)
  const seeds=[]
  for(let i=0;i<128;i++){
    seeds.push(i*2.39996,(i*.56984)%1,(i*.323606)%1,(i*.83737)%1)
  }
  shape.setAttribute('seeds',new T.InstancedBufferAttribute(new Float32Array(seeds),4))
  const shards=light(arena,shape,{time:0,force:1,guard:0},`
    uniform float guard;
    varying vec2 p;
    varying float life;
    void main(){
      float width=(1.-abs(p.y))*(1.-p.x*p.x);
      vec3 hot=mix(vec3(1.7,.2,.018),vec3(5.,3.2,1.14),life);
      vec3 jade=mix(vec3(.05,1.,.7),vec3(2.5,5.,4.),life);
      gl_FragColor=vec4(mix(hot,jade,guard)*width*life,1.);
    }`, `
    attribute vec4 seeds;
    uniform float time,force;
    varying vec2 p;
    varying float life;
    void main(){
      p=uv*2.-1.;
      life=max(0.,1.-time/(.16+.42*seeds.w));
      vec3 velocity=vec3(cos(seeds.x),sin(seeds.x),seeds.z*.83)*force*(6.+seeds.y*18.);
      // The first rendered contact may last several frames during hit-stop.
      // Have the leading sparks clear the rider's silhouette on that frame.
      float travel=time+.042;
      float drag=exp(-2.9*travel);
      vec3 gravity=vec3(0.,-10.,0.);
      vec3 head=velocity*(1.-drag)/2.9+gravity*travel*travel;
      vec4 eye=modelViewMatrix*vec4(head,1.);
      vec2 motion=(modelViewMatrix*vec4(velocity*drag+2.*gravity*travel,0.)).xy;
      vec2 tangent=motion/max(.001,length(motion));
      eye.xy+=motion*.045*(uv.x-1.)+vec2(-tangent.y,tangent.x)*p.y*(.016+.045*seeds.z);
      gl_Position=projectionMatrix*eye;
    }`)
  const flare=light(arena,quad,{strength:0,guard:0},`
    varying vec2 p;
    uniform float strength,guard;
    void main(){
      float r=length(p);
      float hot=exp(-18.*r)*3.;
      float cut=exp(-97.*abs(p.y)-3.7*abs(p.x));
      float ray=exp(-110.*abs(p.x)-9.*abs(p.y));
      vec3 c=vec3(1.,.36,.03)*exp(-7.*r)+vec3(1.,.9,.64)*(hot+cut*3.+ray);
      gl_FragColor=vec4(mix(c,c.bgr,guard)*strength,1.);
    }`)
  return {shards,flare,draw(elapsed){
    shards.visible=elapsed>=0 && elapsed<.59
    shards.material.uniforms.time.value=elapsed
    flare.visible=shards.visible && elapsed<.14
    flare.material.uniforms.strength.value=1-smooth(elapsed,.002,.14)
  }}
}

function sparks(arena) {
  const {shards,flare,draw}=sparkCloud(arena)
  let start=-1
  return (b,model,group,hit,reset) => {
    if(reset)start=-1
    if(hit){
      start=b.age
      const heart=model?.nodes.FurnaceHeart || group
      arena.worldToLocal(heart.getWorldPosition(shards.position))
      shards.position.z+=1.95*group.scale.x
      shards.rotation.z=b.hp*2.4
      shards.geometry.instanceCount=b.heavy?128:53
      shards.material.uniforms.force.value=b.heavy?1.6:1
      flare.position.copy(shards.position)
      flare.rotation.z=b.hp%2 ? .55 : -.55
      flare.scale.setScalar((b.heavy?16:9)*group.scale.x)
    }
    draw(start>=0 ? b.age-start : -1)
  }
}

// Anchor the detonation to the saved point of contact. The rider can be
// knocked out of the sparks, and a missed strike never produces a hit flash.
function riderImpact(arena) {
  const {shards,flare,draw}=sparkCloud(arena)
  const shock=light(arena,quad,{rage:0,guard:0,age:0},`
    varying vec2 p;
    uniform float guard,age;
    ${colors}
    void main(){
      float a=atan(p.y,p.x);
      float scallop=sin(9.*a+age*4.)+.64*sin(17.*a-age*8.);
      float d=length(p)-.80-.012*scallop;
      float crest=thread(d,.009)+.37*thread(d+.07+.025*scallop,.004);
      float mist=.55*exp(-20.*abs(d))*smoothstep(-1.,.8,scallop);
      float energy=(crest+mist)*(.7+.31*scallop)*(1.-age);
      gl_FragColor=vec4(mix(heat(energy),vec3(.54,1.9,1.63)*energy,guard),1.);
    }`)
  return (b,m)=>{
    const guard=m?.contact==='parry' || m?.contact==='block'
    const age=guard || m?.contact==='hit' ? m.contactAge : -1
    draw(age)
    shock.visible=false
    if(!shards.visible)return
    const parry=m.contact==='parry', heavy=m.move===2
    const angle=heavy ? -Math.PI/2 : m.side>0 ? 0 : Math.PI
    shards.position.set(m.hitX,m.hitY,0)
    shards.rotation.z=angle
    shards.geometry.instanceCount=parry ? 96 : heavy ? 66 : 36
    shards.material.uniforms.force.value=parry ? 1.2 : heavy ? .92 : .72
    shards.material.uniforms.guard.value=+guard
    flare.position.copy(shards.position)
    flare.rotation.z=angle+.15*m.side
    flare.position.z+=.84
    flare.scale.setScalar(parry ? 6 : heavy ? 5.4 : 4.6)
    flare.material.uniforms.guard.value=+guard
    shock.visible=(heavy || guard) && age<.38
    if(!shock.visible)return
    shock.position.copy(shards.position)
    shock.rotation.set(guard ? -.08 : -1.24,guard ? m.side*.46 : 0,0)
    const u=age/.38
    shock.scale.setScalar(1+(parry ? 10 : guard ? 5 : 12)*u*(2-u))
    shock.material.uniforms.age.value=u
    shock.material.uniforms.guard.value=+guard
    shock.material.uniforms.rage.value=+b.rage
  }
}

export function createSentinelFx(arena) {
  const left=weapon(arena,'GeMoltenEdge')
  const right=weapon(arena,'HalberdMoltenEdge')
  const seal=iris(arena)
  const wind=cuttingWind(arena)
  const contact=riderImpact(arena)
  const bursts=[sparks(arena),sparks(arena),sparks(arena)]
  let previous, hp, hit, tick, cursor=0
  return (b,model,group) => {
    const reset=previous!==b || tick>b.age
    const impact=b.hit>0 && (reset || hp!==b.hp || b.hit>hit)
    if(impact)cursor=(cursor+1)%bursts.length
    for(let i=0;i<bursts.length;i++)bursts[i](b,model,group,impact&&i===cursor,reset)
    const active=b.state==='fight'
    const melee=active ? b.melee : null
    wind(b,melee)
    contact(b,melee)
    const backhand=melee?.move===0 && melee.side===-1
    left(b,model,active && ((b.move===0 && !backhand) || (b.move===2 && b.rage && !melee)),reset)
    right(b,model,active && (b.move===2 || backhand),reset)
    seal(b,model,group)
    previous=b
    hp=b.hp
    hit=b.hit
    tick=b.age
  }
}
