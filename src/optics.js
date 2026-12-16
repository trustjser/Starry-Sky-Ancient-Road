// Render in linear light. Glowing objects can exceed display white, so blur the
// excess at several physical scales before the final exposure and film curve.
import * as T from 'three'
import { clamp, INTRO } from './voyage.js'

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv=uv;
  gl_Position=vec4(position.xy,1.,1.);
}`
const shader = (uniforms,fragmentShader)=>new T.ShaderMaterial({
  uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}])),
  vertexShader,fragmentShader:'varying vec2 vUv;\n'+fragmentShader,
  depthWrite:false,depthTest:false
})

const skyFragment = `
uniform sampler2D skyA, skyB;
uniform float mixStage, ratio, roll, speed, ritual, dawn, clockTime, scale;
uniform vec2 drift;
void main() {
  vec2 p=vUv-.5;
  p.x*=ratio;
  p=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p;
  p /= vec2(1.7778,1.)*max(1.,ratio/1.7778);
  vec2 uv=p*scale+.5+drift;
  vec3 c=mix(texture2D(skyA,uv).rgb,texture2D(skyB,uv).rgb,mixStage);
  if(ritual>0.){
    // Shafts and a diffraction spike originate at the actual star in the vista.
    vec2 delta=(uv-vec2(.779,.702))*vec2(1.7778,1.);
    float r=length(delta);
    float a=atan(delta.y,delta.x);
    float rays=pow(.5+.5*sin(30.*a+2.*sin(17.*a+.41*clockTime)),6.);
    rays+=pow(.5+.5*sin(11.*a+sin(2.*a-.26*clockTime)),8.);
    float gleam=exp(-r*9.)*(.6+.45*rays)+exp(-abs(delta.y)*240.-r*5.);
    c *= (1.-ritual*.12);
    c += ritual*vec3(1.,.55,.21)*gleam*.63;
  }
  if(dawn>0.){
    // Restrained atmospheric solar breath & subtle anamorphic horizon streak
    // preserving heaven.png's painted clouds, sun disc, and golden palace detail.
    vec2 delta=(uv-vec2(.514,.556))*vec2(1.7778,1.);
    float r=length(delta);
    float a=atan(delta.y,delta.x);
    float shimmer=pow(.5+.5*sin(9.*a+sin(3.*a-.22*clockTime)),5.);
    float corona=exp(-r*7.2)*(.22+.11*shimmer);
    float anamorphic=exp(-abs(delta.y)*250.-r*5.4)*.28;
    float headroom=1.-.62*smoothstep(.62,.98,max(c.r,c.g));
    c += dawn*vec3(1.,.64,.24)*(corona+anamorphic)*headroom;
  }
  vec3 grade=mix(vec3(.92,.98,1.07),vec3(1.01,.99,.97),clamp(dawn,0.,1.));
  gl_FragColor=vec4(c*grade,1.);
}`
const blurFragment = `
uniform vec2 direction;
uniform float cutoff;
uniform sampler2D source;
vec3 safe(vec3 v){
  return vec3(v.r>=0.?min(v.r,16.):0.,v.g>=0.?min(v.g,16.):0.,v.b>=0.?min(v.b,16.):0.);
}
void main() {
  vec3 c=safe(texture2D(source,vUv).rgb)*.227027;
  vec2 d=direction*1.384615;
  c+=(safe(texture2D(source,vUv+d).rgb)+safe(texture2D(source,vUv-d).rgb))*.316216;
  d=direction*3.230769;
  c+=(safe(texture2D(source,vUv+d).rgb)+safe(texture2D(source,vUv-d).rgb))*.07027;
  float l=max(c.r,max(c.g,c.b));
  c*=mix(1.,smoothstep(.55,1.55,l),cutoff);
  gl_FragColor=vec4(min(c,vec3(6.)),1.);
}`
const finalFragment = `
uniform sampler2D source, closeGlow, midGlow, diffusion;
uniform float speed, t, surge, edge, chroma;
uniform vec2 px;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 safe(vec3 v){
  return vec3(v.r>=0.?min(v.r,32.):0.,v.g>=0.?min(v.g,32.):0.,v.b>=0.?min(v.b,32.):0.);
}
vec3 film(vec3 v){
  v=safe(v);
  return clamp((v*(2.51*v+.03))/(v*(2.43*v+.59)+.14),0.,1.);
}
void main(){
  vec2 q=vUv-vec2(.5,.56);
  float r=length(q);
  float wave=sin(36.*r+t*9.)*surge*.009;
  vec2 uv=vUv+q*wave;
  vec2 offset=q*(r*r)*(.003+speed*.019+surge*.022)*chroma;
  vec3 c=safe(vec3(texture2D(source,uv+offset).r,texture2D(source,uv).g,texture2D(source,uv-offset).b));
  if(speed>.02){
    vec2 d=q*r*.037*speed;
    vec3 m=vec3(0.);
    for(int i=1;i<=5;i++)m+=safe(texture2D(source,uv-d*float(i)).rgb);
    c=mix(c,m*.2,smoothstep(.12,.62,r)*speed*.84);
  }
  vec3 g=safe(texture2D(closeGlow,uv).rgb)*.29+safe(texture2D(midGlow,uv).rgb)*.25+safe(texture2D(diffusion,uv).rgb)*.34;
  vec3 horizontal=vec3(0.);
  for(int i=1;i<5;i++) {
    vec2 stepX=vec2(float(i)*.019,0.);
    horizontal+=(safe(texture2D(midGlow,uv+stepX).rgb)+safe(texture2D(midGlow,uv-stepX).rgb))*(.045-float(i)*.008);
  }
  c += (g+horizontal)*(.9+surge*.68);
  c *= 1.-edge*smoothstep(.26,.79,length(vUv-.5));
  c = film(c*.92);
  float y=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(y),c,1.06);
  c=mix(c,c*vec3(.96,1.02,1.03)+vec3(.001,.003,.008),1.-smoothstep(0.,.42,y));
  c+=(hash(gl_FragCoord.xy+floor(t*24.))-.5)*.002;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`

export class Optics {
  constructor(renderer,scene) {
    this.renderer=renderer
    const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
    const target=depthBuffer=>new T.WebGLRenderTarget(1,1,{
      type:hdr?T.HalfFloatType:T.UnsignedByteType,depthBuffer
    })
    this.color=target(true)
    this.pyramid=Array.from({length:3},()=>[target(false),target(false)])
    this.blur=shader({source:null,cutoff:0,direction:new T.Vector2()},blurFragment)
    this.composite=shader({
      source:this.color.texture,closeGlow:this.pyramid[0][1].texture,
      midGlow:this.pyramid[1][1].texture,diffusion:this.pyramid[2][1].texture,
      t:0,speed:0,surge:0,edge:0.48,chroma:1
    },finalFragment)
    this.skies=Array.from(document.querySelectorAll('#sky img'),img=>{
      const tex=new T.Texture(img)
      tex.colorSpace=T.SRGBColorSpace
      if(img.complete)tex.needsUpdate=true
      else img.addEventListener('load',()=>{tex.needsUpdate=true},{once:true})
      return tex
    })
    const plane=new T.PlaneGeometry(2,2)
    this.sky=shader({skyA:null,skyB:null,mixStage:0,ratio:1,roll:0,speed:0,
      ritual:0,dawn:0,scale:.9,clockTime:0,drift:new T.Vector2()},skyFragment)
    const stars=new T.Mesh(plane,this.sky)
    stars.frustumCulled=false
    stars.renderOrder=-10000
    scene.add(stars)
    this.screen=new T.Mesh(plane,this.composite)
    this.screen.frustumCulled=false
    this.lens=new T.OrthographicCamera()
  }
  resize(quality) {
    const {width,height}=this.renderer.domElement
    const samples=quality==='high'?Math.min(this.renderer.capabilities.maxSamples,4):0
    if(this.color.samples!==samples){
      this.color.dispose()
      this.color.samples=samples
    }
    this.color.setSize(width,height)
    this.pyramid.forEach((pair,i)=>{
      const scale=(quality==='low'?4:2)*2**i
      pair.forEach(rt=>rt.setSize(Math.ceil(width/scale),Math.ceil(height/scale)))
    })
  }
  draw(scene,camera,sim,speed,surge,roll,yaw) {
    const sky=this.sky.uniforms
    const {distance:d,t,x,y}=sim
    const i=d<1700?0:1
    sky.skyA.value=this.skies[i]
    sky.skyB.value=this.skies[i+1]
    sky.mixStage.value=T.MathUtils.smoothstep(d,900+1000*i,1010+1000*i)
    sky.drift.value.set(x*.002+Math.sin(yaw)*.039+Math.sin(t*.12)*.01,-y*.003+Math.sin(t*.18)*.008)
    sky.ratio.value=camera.aspect
    sky.roll.value=roll*.52
    sky.speed.value=clamp(speed,0,1)
    sky.scale.value=.9+.07*sky.speed.value
    sky.ritual.value=sky.dawn.value=0
    if(sim.phase==='intro'||sim.phase==='win'){
      const start=sim.phase==='intro'
      const time=start?t:sim.arrival
      const smooth=T.MathUtils.smoothstep
      const blend=start?smooth(t,INTRO-1.1,INTRO):smooth(time,0,1.35)
      sky.skyA.value=this.skies[start?3:2]
      sky.skyB.value=this.skies[start?0:4]
      sky.mixStage.value=blend
      sky.ritual.value=start?1-blend:0
      sky.dawn.value=start?0:blend*(.37+.7*smooth(time,4.8,9))
      sky.clockTime.value=time
      sky.scale.value=.82+.1*clamp((camera.fov-42)/17,0,1)
      const margin=(1-sky.scale.value)*.44
      sky.drift.value.x=-camera.position.x*.008
      camera.updateMatrix()
      sky.drift.value.y=clamp(camera.matrix.elements[9]*-.25,-margin,margin)
    }
    const r=this.renderer
    r.setRenderTarget(this.color)
    r.render(scene,camera)
    const screen=this.screen
    screen.material=this.blur
    let src=this.color
    for(const [a,b] of this.pyramid){
      const u=this.blur.uniforms
      u.source.value=src.texture
      u.direction.value.set(1/a.width,0)
      u.cutoff.value=src===this.color?1:0
      r.setRenderTarget(a)
      r.render(screen,this.lens)
      u.source.value=a.texture
      u.direction.value.set(0,1/b.height)
      u.cutoff.value=0
      r.setRenderTarget(b)
      r.render(screen,this.lens)
      src=b
    }
    screen.material=this.composite
    const lens=this.composite.uniforms
    lens.speed.value=speed
    lens.surge.value=surge
    lens.t.value=t
    r.setRenderTarget(null)
    r.render(screen,this.lens)
  }
}
