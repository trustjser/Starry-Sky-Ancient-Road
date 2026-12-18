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
uniform float eclipse, wrath, storm, mixStage, ratio, roll, speed, ritual, dawn, clockTime, scale;
uniform vec2 drift;
void main() {
  vec2 p=vUv-.5;
  p.x*=ratio;
  p=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p;
  p /= vec2(1.7778,1.)*max(1.,ratio/1.7778);
  vec2 uv=p*scale+.5+drift;
  vec3 c=mix(texture2D(skyA,uv).rgb,texture2D(skyB,uv).rgb,mixStage);
  if(eclipse>0.){
    // Use the storm's luminance to light the lower clouds from the furnace.
    // Moonlight remains cool along the upper ridges even in the second phase.
    float l=dot(c,vec3(.22,.69,.09));
    float heat=wrath*(1.-smoothstep(.12,1.07,vUv.y));
    vec3 dusk=c*vec3(.50,.60,.74);
    vec3 fire=vec3(1.95,.35,.064)*(l+.12)*smoothstep(.05,.41,vUv.y);
    vec3 cloud=mix(dusk,fire,heat)+c*storm*.74;
    // Preserve the sunbeams in the upper-left opening of the gate.
    float shaft=uv.x+.56*uv.y;
    float beam=exp(-abs(shaft-.701)*24.)+.43*exp(-abs(shaft-.81)*38.);
    cloud+=vec3(.11,.15,.17)*beam*vUv.y*(1.-.8*heat);
    c=mix(c,cloud,eclipse);
    c*=mix(1.,.22+.78*smoothstep(.0,.36,vUv.y),eclipse);
  }
  if(ritual>0.){
    // Shafts and a diffraction spike originate at the actual star in the vista.
    vec2 delta=(uv-vec2(.779,.702))*vec2(1.7778,1.);
    float r=length(delta);
    float a=atan(delta.y,delta.x);
    float rays=pow(.5+.5*sin(30.*a+2.*sin(17.*a+.41*clockTime)),6.);
    rays+=pow(.5+.5*sin(11.*a+sin(2.*a-.26*clockTime)),8.);
    float gleam=exp(-r*9.)*(.6+.45*rays)+exp(-abs(delta.y)*240.-r*5.);
    float shadow=1.-smoothstep(.08,.6,uv.x);
    c *= 1.-ritual*(.25+.38*shadow+.15*(1.-smoothstep(.32,.55,uv.y)));
    c += ritual*vec3(1.,.55,.21)*gleam*.34;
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
uniform float speed, t, surge, edge, chroma, combat, blast;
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
  if(combat>0. && px.x>0.){
    vec3 n=safe(texture2D(source,uv+vec2(0.,px.y)).rgb);
    vec3 s=safe(texture2D(source,uv-vec2(0.,px.y)).rgb);
    vec3 w=safe(texture2D(source,uv-vec2(px.x,0.)).rgb);
    vec3 e=safe(texture2D(source,uv+vec2(px.x,0.)).rgb);
    vec3 luma=vec3(.299,.587,.114);
    vec2 edgeDir=vec2(dot(e-w,luma),dot(n-s,luma));
    float contrast=length(edgeDir);
    vec2 stepUV=vec2(-edgeDir.y,edgeDir.x)/max(contrast,.01)*px*.72;
    vec3 pair=safe(texture2D(source,uv-stepUV).rgb)+safe(texture2D(source,uv+stepUV).rgb);
    c=mix(c,pair*.5,combat*.57*smoothstep(.055,.36,contrast));
  }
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
  c += (g+horizontal)*(.9+surge*.68-combat*.34);
  if(combat>0.){
    // Compress gold highlights without desaturating the steel shadows.
    c *= mix(vec3(1.),vec3(1.04,.985,.94)+blast*.33,combat);
    c += horizontal*vec3(.68,.46,.28)*combat;
  }
  c *= 1.-edge*smoothstep(.26,.79,length(vUv-.5));
  c = film(c*.92);
  float y=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(y),c,1.06);
  c=mix(c,c*vec3(.96,1.02,1.03)+vec3(.001,.003,.008),1.-smoothstep(0.,.42,y));
  c+=(hash(gl_FragCoord.xy+floor(t*24.))-.5)*.002;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`

// The far current terminates at the painted star in moonpass. Invert the
// sky projection so it follows the star through camera rolls and cropping.
// Draw directly after the sky, before any of the foreground geometry.
function passCurrent(sky) {
  const geometry=new T.BufferGeometry()
  let seed=71
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const seeds=Float32Array.from({length:11400*3},random)
  geometry.setAttribute('position',new T.BufferAttribute(seeds,3))
  const {ratio,roll,ritual,clockTime,scale,drift}=sky.uniforms
  const material=new T.ShaderMaterial({
    uniforms:{ratio,roll,ritual,clockTime,scale,drift,viewport:{value:1}},
    depthTest:false,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float ratio,roll,ritual,clockTime,scale,viewport;
      uniform vec2 drift;
      varying vec2 spark;
      void main(){
        float seed=position.z;
        float size=fract(seed*177.1);
        float u=fract(position.x+clockTime*(.032+.042*seed));
        float q=1.-u;
        bool core=position.y<.38;
        float strand=core?floor(7.*position.y):floor(18.*position.y);
        float width=sin(strand*23.+u*7.+clockTime*.19);
        float scatter=core?0.:(fract(18.*position.y)-.5)*(.12+pow(seed,4.)*6.);
        float dy=.011*(width+scatter);
        vec2 p;
        bool upper=seed<.29;
        if(upper){
          p=vec2(.352+.33*(u-.29)*(u-.29)*2.3,.57+u*.37+dy);
          p.x+=.016*width+.022*scatter;
        }else{
          float x=.779-.172*q*q+.062*sin(q*13.8)*smoothstep(0.,.1,q);
          p=vec2(x+.014*q*(width+scatter),.702-q*.54+dy*smoothstep(0.,.09,q));
        }
        p=(p-.5-drift)*vec2(1.7778,1.)*max(1.,ratio/1.7778)/scale;
        p=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*p;
        gl_Position=vec4(p.x*2./ratio,p.y*2.,1.,1.);
        float bright=pow(size,46.);
        float twinkle=.63+.37*sin(clockTime*(1.+seed*3.)+seed*372.);
        float gain=smoothstep(0.,.2,u)*(1.-smoothstep(.93,1.,u));
        float d=(1.45+size*2.+bright*(core?7.:19.))*viewport/710.;
        gl_PointSize=clamp(d,1.65,32.);
        spark=vec2(gain*ritual*twinkle*(upper?.31:.66)*min(1.,d/1.65),bright);
      }`,
    fragmentShader:`
      varying vec2 spark;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float r=dot(p,p);
        float rays=exp(-p.x*21.-p.y*2.)+exp(-p.y*28.-p.x*2.);
        float v=exp(-r*6.)+spark.y*(rays+1.5*exp(-r*24.));
        gl_FragColor=vec4(vec3(1.5,.81,.26)*v*spark.x,1.);
      }`
  })
  const current=new T.Points(geometry,material)
  current.renderOrder=-9999
  current.frustumCulled=false
  return current
}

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
      t:0,px:new T.Vector2(),combat:0,blast:0,speed:0,surge:0,edge:0.48,chroma:1
    },finalFragment)
    this.skies=Array.from(document.querySelectorAll('#sky img'),img=>{
      const tex=new T.Texture(img)
      tex.colorSpace=T.SRGBColorSpace
      if(img.complete)tex.needsUpdate=true
      else img.addEventListener('load',()=>{tex.needsUpdate=true},{once:true})
      return tex
    })
    const plane=new T.PlaneGeometry(2,2)
    this.sky=shader({eclipse:0,storm:0,wrath:0,skyA:null,skyB:null,mixStage:0,ratio:1,roll:0,speed:0,
      ritual:0,dawn:0,scale:.9,clockTime:0,drift:new T.Vector2()},skyFragment)
    const stars=new T.Mesh(plane,this.sky)
    stars.frustumCulled=false
    stars.renderOrder=-10000
    this.current=passCurrent(this.sky)
    scene.add(stars,this.current)
    this.screen=new T.Mesh(plane,this.composite)
    this.screen.frustumCulled=false
    this.lens=new T.OrthographicCamera()
  }
  resize(quality) {
    const {width,height}=this.renderer.domElement
    this.composite.uniforms.px.value.set(1/width,1/height)
    this.current.material.uniforms.viewport.value=height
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
  draw(scene,camera,sim,speed,surge,roll,yaw,cue) {
    const sky=this.sky.uniforms
    const {t,x,y}=sim
    const d=sim.skyDistance??sim.distance
    const i=d<1700?0:1
    sky.eclipse.value=cue ? 1-T.MathUtils.smoothstep(cue.fall,.68,1) : 0
    sky.wrath.value=cue?.wrath || 0
    sky.storm.value=cue?.blast || 0
    sky.skyA.value=this.skies[i]
    sky.skyB.value=this.skies[i+1]
    sky.mixStage.value=T.MathUtils.smoothstep(d,900+1000*i,1010+1000*i)
    sky.drift.value.set(x*.002+Math.sin(yaw)*.039+Math.sin(t*.12)*.01,-y*.003+Math.sin(t*.18)*.008)
    sky.ratio.value=camera.aspect
    sky.roll.value=roll*.52
    sky.speed.value=clamp(speed,0,1)
    sky.scale.value=.9+.07*sky.speed.value
    sky.ritual.value=sky.dawn.value=0
    if(cue){
      sky.skyA.value=this.skies[2]
      sky.skyB.value=this.skies[5]
      sky.mixStage.value=sky.eclipse.value
      sky.scale.value=.943-.14*T.MathUtils.smoothstep(50-camera.fov,0,16)
      camera.updateMatrix()
      const drift=(1-sky.scale.value)*.41
      sky.drift.value.set(-drift*camera.matrix.elements[8],-drift*camera.matrix.elements[9])
    }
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
    this.current.visible=sky.ritual.value>0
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
    lens.combat.value=sky.eclipse.value
    lens.blast.value=sky.storm.value
    lens.speed.value=speed
    lens.surge.value=surge
    lens.t.value=t
    r.setRenderTarget(null)
    r.render(screen,this.lens)
  }
}
