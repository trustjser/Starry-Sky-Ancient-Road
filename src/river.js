import * as T from 'three'
import { glow, texture } from './scenery.js'

// A continuously advected field. Curvature is a function of world distance,
// so filaments, dust and distant constellation lights drift together.
const stream = `
uniform float time, distanceFlown;
vec3 flow(float z, float thread, float deviation) {
  float d = distanceFlown - z;
  float far = clamp(-z/158.,0.,1.);
  float angle = d*.016+thread*1.32+.36*sin(d*.042+time*.21);
  float radius = (9.+far*23.)*(1.+.23*sin(d*.055+thread));
  angle += deviation*.135;
  radius += deviation*(.85+.43*sin(d*.21+time));
  return vec3(cos(angle)*radius, .71*sin(angle)*radius - 3.8 + 1.3*cos(d*.03+time*.36), z);
}
`
function stardust() {
  const n=8400
  const g=new T.BufferGeometry()
  const p = new Float32Array(n*3)
  for(let i=0;i<n;i++) {
    p[i*3]=Math.random()*198
    p[i*3+1]=Math.floor(Math.random()*4)
    p[i*3+2]=(Math.random()-.5)*(Math.random()**2*6+.26)
  }
  g.setAttribute('position',new T.BufferAttribute(p,3))
  return g
}
function aurora() {
  const g=new T.BufferGeometry()
  const p=[], indices=[]
  const count=176
  for(let s=0;s<4;s++){
    for(let j=0;j<6;j++){
      const base=p.length/3
      for(let i=0;i<=count;i++){
        const z=14-197*i/count
        for(const side of [-1,1]) p.push(z,s+j*.01,side*(j===0?1.5:j===1?.19:.035))
        const k=base+2*i
        if(i<count)indices.push(k,k+1,k+2,k+1,k+2,k+3)
      }
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setIndex(indices)
  return g
}
const flowVertex = stream+`
varying float across, intensity, phase;
uniform float pixel;
void main(){
  float thread=floor(position.y+.001);
  float n=fract(position.y)*100.;
  float z=position.x;
  #ifdef DUST
    z=14.-mod(position.x-distanceFlown+198.*42.,198.);
    float noise=sin(position.x+time*.64);
    vec3 p=flow(z,thread,position.z+noise*.19);
    float s=.5+.5*sin(position.x*31.+time*2.);
    float s2=s*s;
    intensity=(.28+(s2*s2*s2)*2.6);
    across=0.;
  #else
    float detail=n<1.5?0.:sin(n*76.+(distanceFlown-z)*.15+time*.8)*.35+(n-4.)*.23;
    vec3 p=flow(z,thread,detail+position.z);
    across=sign(position.z);
    intensity=n<.5?.11:n<1.5?.46:.83;
  #endif
  phase=(z-distanceFlown)*.39+n*55.+time*3.;
  intensity*=(1.-smoothstep(88.,177.,-z))*smoothstep(-8.,4.,-z);
  vec4 eye=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*eye;
  gl_PointSize=clamp(pixel*(.65+.31*intensity)/max(.1,-eye.z),1.,7.);
}`
const flowFragment=`
uniform vec3 tint;
varying float across,intensity,phase;
void main(){
  #ifdef DUST
    float w=max(0.,1.-length(gl_PointCoord-.5)*2.);
    float weight=w*w;
  #else
    float e=max(0.,1.-abs(across));
    float weight=(e>1e-4?pow(e,1.9):0.)*(.71+.28*sin(phase));
  #endif
  gl_FragColor=vec4(tint,max(0.,intensity*weight));
}`

function clouds(scene) {
  // Several octaves of noise are baked once, then flown through at different depths.
  const mist=texture(384,(ctx,w)=>{
    const a=document.createElement('canvas'), b=a.getContext('2d')
    for(let scale=4;scale<=256;scale*=2) {
      a.width=a.height=scale
      const noise=b.createImageData(scale,scale)
      for(let i=0;i<noise.data.length;i+=4) {
        const v=Math.random()*255
        noise.data.set([v,v,v,255],i)
      }
      b.putImageData(noise,0,0)
      ctx.globalAlpha=scale===4?1:1/Math.sqrt(scale)
      ctx.drawImage(a,0,0,w,w)
    }
    const im=ctx.getImageData(0,0,w,w)
    for(let y=0;y<w;y++)for(let x=0;x<w;x++) {
      const k=(y*w+x)*4
      const r=Math.hypot(x/w-.5,y/w-.5)*2
      const density=Math.max(0,(im.data[k]-61)/132)
      im.data.set([255,255,255,Math.min(255,255*density*density*Math.max(0,1-r*r)**2)],k)
    }
    ctx.putImageData(im,0,0)
  })
  const layers=[]
  for(let i=0;i<17;i++){
    const item=glow(scene,0x5bccff,1)
    item.material.map=mist
    item.material.fog=false
    item.scale.set(45+(i%3)*9,16+(i%5)*5,1)
    item.material.rotation=Math.sin(i*8)*.8
    layers.push(item)
  }
  return (t,d,stage)=>{
    layers.forEach((l,i)=>{
      const z=(d*.68+i*73)%135-122
      l.position.set(Math.cos(i*37)*28,(i%4===0?1:-1)*(12+Math.sin(i*9+t*.27)*5),z)
      l.material.color.setHex([0x5bbde6,0xea5538,0xffce95][stage])
      l.material.opacity=.24*T.MathUtils.smoothstep(z,-120,-65)*(1-T.MathUtils.smoothstep(z,-25,5))
    })
  }
}

export function createSkyRiver(scene) {
  const uniforms={
    time:{value:0},distanceFlown:{value:0},pixel:{value:70},tint:{value:new T.Color(2.1,.95,.22)}
  }
  for(const dust of [true,false]) {
    const mat=new T.ShaderMaterial({
      uniforms,defines:dust?{DUST:1}:{},vertexShader:flowVertex,fragmentShader:flowFragment,
      transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending
    })
    mat.forceSinglePass=true
    const object=dust?new T.Points(stardust(),mat):new T.Mesh(aurora(),mat)
    object.frustumCulled=false
    scene.add(object)
  }
  // The seven guide stars mark the destination in the sky.
  const stars=new T.Group(), coords=[[-27,8],[-14,10],[-4,7],[5,0],[16,2],[21,-7],[9,-10]]
  const path=[]
  coords.forEach(([x,y],i)=>{
    path.push(new T.Vector3(x,y,0))
    glow(stars,0xffd694,7,.85,x,y,0)
    glow(stars,0xfff5c9,i===1?3:1.8,2,x,y,0)
  })
  path.push(path[3])
  stars.add(new T.Line(new T.BufferGeometry().setFromPoints(path),new T.LineBasicMaterial({
    color:0xffe2a1,transparent:true,opacity:.26,fog:false,blending:T.AdditiveBlending
  })))
  scene.add(stars)
  const fog=clouds(scene)
  return (time,d,stage)=>{
    uniforms.time.value=time
    uniforms.distanceFlown.value=d
    stars.position.set(27+Math.sin(time*.04)*18,25+Math.cos(time*.09)*4,-122)
    stars.rotation.z=.23+Math.sin(time*.16)*.07
    fog(time,d,stage)
  }
}
