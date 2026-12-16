import * as T from 'three'
import { mesh, texture } from './scenery.js'
import { ARRIVAL, LANDING } from './voyage.js'

const { sin, cos, PI, pow } = Math
const TAU = PI * 2
const { lerp, smoothstep } = T.MathUtils

// Static pieces are baked in local space. Each island can lift independently
// without issuing a draw for every pine branch, rafter and gilded roof tile.
class Sculpt {
  p=[]; c=[]; uv=[]; idx=[]
  tint=new T.Color()

  vertex(x,y,z,color,value=1,u=x,v=z) {
    const t=this.tint.setHex(color)
    this.c.push(t.r*value,t.g*value,t.b*value)
    this.uv.push(u,v)
    this.p.push(x,y,z)
    return this.p.length/3-1
  }

  grid(cols,rows,sample) {
    const start=this.p.length/3
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      this.vertex(...sample(i/cols,j/rows,i,j))
      if(i===cols||j===rows)continue
      const a=start+j*(cols+1)+i, b=a+cols+1
      this.idx.push(a,a+1,b,a+1,b+1,b)
    }
  }

  tube(points,color,n=6,steps=points.length*2,grooves=0) {
    const line=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)))
    const frames=line.computeFrenetFrames(steps,false)
    const centers=line.getSpacedPoints(steps)
    this.grid(n,steps,(u,v,i,j)=>{
      const a=u*TAU, f=v*(points.length-1), k=Math.min(points.length-2,Math.floor(f))
      const g=sin(a*5+v*4)*cos(a*3+v)
      const r=lerp(points[k][3],points[k+1][3],f-k)*(1+g*grooves)
      const p=centers[j].clone().addScaledVector(frames.normals[j],r*cos(a)).addScaledVector(frames.binormals[j],r*sin(a))
      return [p.x,p.y,p.z,color,.87+g*grooves*1.5,u,v*1.5]
    })
  }

  geometry() {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }
  bake(parent,material) {return mesh(parent,this.geometry(),material)}
}

// Tileable mineral noise provides fine granite veins and flaking bark.
// No source files or external texture requests are required.
function mineral(random) {
  const n=256
  const field=Float32Array.from({length:n*n},random)
  function noise(x,y,period) {
    const u=x/period, v=y/period
    const i=Math.floor(u), j=Math.floor(v), m=n/period-1
    const k=u-i, l=v-j
    const a=lerp(field[j*n+i],field[j*n+((i+1)&m)],k)
    const b=lerp(field[((j+1)&m)*n+i],field[((j+1)&m)*n+((i+1)&m)],k)
    return lerp(a,b,l)
  }
  const pixels=new Uint8ClampedArray(n*n*4)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const coarse=noise(x,y,64)*.38+noise(x,y,32)*.29+noise(x,y,16)*.22+noise(x,y,8)*.11
    const d=coarse*.52+noise(x,y,4)*.23+noise(x,y,2)*.12+random()*.13
    const r=(d-.5)*425+164+Math.exp(-Math.abs(d-.644)*145)*59
    pixels.set([r,r*1.04,r*1.05,255],4*(y*n+x))
  }
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

function palette(random,time) {
  const opts={vertexColors:true,side:T.DoubleSide}
  const stone=mineral(random)
  const rocky=new T.MeshStandardMaterial({...opts,map:stone,bumpMap:stone,bumpScale:.19,roughness:.85})
  const wood=new T.MeshStandardMaterial({...opts,map:stone,bumpMap:stone,bumpScale:.035,roughness:.82})
  const distant=new T.MeshLambertMaterial({...opts,map:stone})
  const gilding=new T.MeshStandardMaterial({...opts,metalness:.28,roughness:.53})
  const wind=new T.MeshLambertMaterial(opts)
  wind.onBeforeCompile=shader=>{
    shader.uniforms.summitTime=time
    shader.vertexShader='uniform float summitTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float phase = 2.1*summitTime + 1.17*position.x - position.z;
      transformed.x += uv.y*(.068*sin(phase) + .039*sin(2.1*phase+.55*position.z));
      transformed.z += uv.y*.034*cos(phase*1.88);
    `)
  }
  return {rocky,wood,distant,gilding,wind}
}

// Cross sections run from the cap down to the tapering lower face.
function crag(batch,x,y,z,w,h,d,color,seed,n=10,rough=.14) {
  const profile=[[.001,.99],[.68,1],[.91,.82],[1,.48],[.78,.12],[.42,0],[.001,0]]
  batch.grid(n,6,(u,v,i,j)=>{
    const a=u*TAU
    const jag=rough*(sin(a*3+seed)+.65*cos(a*5+seed*2-v*2)+.48*sin(a*7+seed-v))
    const [r,k]=profile[j]
    const X=x+w*(cos(a)*r*(1+jag)+v*sin(seed)*.28)
    const Z=z+d*(sin(a)*r*(1+jag)+v*cos(seed)*.2)
    const Y=y+h*(k-1)+Math.min(h,w*1.85)*jag*r*(.17+.39*v)
    return [X,Y,Z,color,1.12-.77*v+.43*jag,X*.39+Y*.08,Z*.42+Y*.36]
  })
}

function granite(parent,m,random) {
  const b=new Sculpt()
  // The smooth central patch is kept at y=0 for the traveller's foot plants.
  b.grid(108,25,(u,v,i,j)=>{
    const a=TAU*u, r=Math.min(1,v*1.2)
    const shoulder=smoothstep(v,.26,.85), lip=smoothstep(v,.78,1)
    const fluting=sin(a*5+.61)*.32+sin(a*13)*.11+cos(a*24)*.09
    const radius=(5.3+fluting*shoulder)*r*(1-lip*.3)
    const x=cos(a)*radius,z=sin(a)*radius*.9
    const y=shoulder*(fluting*.19+sin(x*4+z*2)*.041-.14)-lip*6
    const grain=.95+.22*sin(x*2.4+z*1.13)+.1*cos(z*17.21+x*5.48)+.22*fluting
    return [x,y,z,0x647587,grain*(1-lip*.78)*(1-.26*shoulder),x*1.23+y*.16,z*1.21-y*.24]
  })
  for(let i=0;i<32;i++){
    const a=i*TAU/32
    crag(b,cos(a)*4.45,-.31+random()*.33,sin(a)*3.97,.69+random()*.86,5+random()*4,1.03,0x576777,i,10,.18)
  }
  for(let i=0;i<148;i++){
    const a=random()*TAU,r=2.1+random()*2.53
    const s=.09+random()**2*.49
    const x=cos(a)*r, z=sin(a)*r*.92
    if(Math.abs(x)<1.75 || z>1.8 && x>0)continue
    crag(b,x,(r>3?-.06:0)+s*.49,z,s*1.4,s*1.1+.19,s,i%6?0x646d70:0x6f7955,a*5,7)
  }
  for(let i=0;i<280;i++){
    const a=random()*TAU,r=1.42+random()*2.26
    const s=.013+.085*random()**2
    crag(b,r*cos(a),s*.41-(r-1.42)*.029,r*sin(a),1.3*s,s*1.36,s,0x707579,i,5)
  }
  b.bake(parent,m.rocky)
}

// The stone is a damaged cliff marker, with an unbroken face for the inscription.
function stele(parent,m) {
  const marker=new T.Group()
  marker.position.set(3.68,-.11,-1.17)
  marker.rotation.set(-.04,-.41,-.085)
  parent.add(marker)
  const b=new Sculpt()
  const rings=[
    [[-.09,.03],[-.08,.09],[.03,.12],[.19,.11],[.21,-.04],[.08,-.16],[-.04,-.11]],
    [[-.46,.22],[-.32,.36],[.19,.36],[.43,.22],[.39,-.27],[.03,-.31],[-.36,-.29]],
    [[-.55,.21],[-.33,.36],[.32,.36],[.47,.19],[.44,-.28],[.25,-.37],[-.4,-.35]],
    [[-.49,.23],[-.34,.36],[.32,.36],[.58,.14],[.54,-.33],[.22,-.41],[-.43,-.29]],
    [[-.6,.21],[-.31,.36],[.35,.36],[.64,.27],[.65,-.41],[.06,-.49],[-.54,-.32]],
  ]
  b.grid(7,4,(u,v,i,j)=>{
    const [x,z]=rings[j][i%7],y=[2.61,2.36,1.93,.8,-.2][j]+(j<2?x*.36:0)
    return [x,y,z,0x475460,1.2-.69*v+.17*sin(u*42),u*1.8,y*.62]
  })
  for(let i=0;i<9;i++)crag(b,sin(i*1.12)*.61,.12+(i%3)*.09,cos(i*1.12)*.42,.39,.6,.32,0x5c6867,i,7)
  b.bake(marker,m.rocky)
  if(typeof document==='undefined')return
  const ink=texture(256,(c,w)=>{
    c.font='194px STKaiti, KaiTi, STSong, serif'
    c.textAlign='center'
    c.fillStyle='#FFE096'
    c.shadowColor='#E9962B'
    c.shadowBlur=7
    c.fillText('北',w/2,235)
    c.fillText('斗',w/2,458)
    c.strokeStyle='#ca3823'
    c.lineWidth=6
    c.strokeRect(33,488,57,57)
    c.font='48px STKaiti, KaiTi, serif'
    c.fillStyle='#ef6b3c'
    c.fillText('山',62,533)
  },604)
  const mark=mesh(marker,new T.PlaneGeometry(.66,1.61),new T.MeshBasicMaterial({
    map:ink,transparent:true,depthWrite:false,color:new T.Color(1.4,1.06,.72)
  }),0,1.37,.365)
  mark.renderOrder=1
}

function meadow(parent,m,random) {
  const b=new Sculpt()
  for(let i=0;i<540;i++){
    const a=random()*TAU, r=1.48+pow(random(),.7)*3.2
    const x=r*cos(a), z=r*sin(a)*.88
    if(Math.abs(x)<1.53||x>0&&z>2.2)continue
    const h=.085+random()**2*.39
    for(let j=0;j<11;j++){
      const ox=x+(random()-.5)*.4,oz=z+(random()-.5)*.4
      const y=r<2.3?-.035:-.137
      const length=h*(.66+.8*random())+.083, thickness=.008+random()*.017
      const dx=(random()-.86)*length, dz=(random()-.5)*length
      const golden=i%4===1
      b.grid(1,3,(u,t)=>{
        const w=(u-.5)*thickness*(j===0&&h>.34?1.19-.42*t:1-t*t)
        return [ox+w+dx*t*t,y+length*t,oz+dz*t*t+w*.46,golden?0xd2a451:0x93a353,.18+1.47*t,t,t*t*length*2]
      })
      if(j===0&&h>.34){
        const from=b.uv.length+1
        b.tube([[ox+dx,y+length,oz+dz,.009],[ox+dx*1.43,y+length+.07,oz+dz*1.4,.024],
          [ox+dx*1.84,y+length+.14,oz+dz*1.72,.001]],0xffdb97,4,3)
        for(let k=from;k<b.uv.length;k+=2)b.uv[k]=length*2+b.uv[k]*.13
      }
    }
  }
  b.bake(parent,m.wind)
}

function pine(parent,m,random) {
  const wood=new Sculpt(), needles=new Sculpt()
  const bark=0x654836
  const start=[-3.55,.02,.12]
  function limb(path,sides=8){
    wood.tube(path,bark,sides,path.length*3,.24)
  }
  // Trunk and spreading roots follow the rock, then turn towards the valley.
  for(let i=0;i<9;i++){
    const a=TAU*i/9, x=cos(a),z=sin(a),r=.75+random()*.86
    limb([[-3.48,.44,.1,.182],[-3.55+x*.42,.21,.12+z*.36,.151],
      [-3.55+x*r*.75,.104,.12+z*r*.72,.076],[-3.42+x*r,-.095,.1+z*r,.015]])
  }
  limb([[...start,.53],[-3.64,.55,.28,.341],[-3.93,1.12,.088,.28],[-3.92,1.62,-.085,.264],
    [-3.5,1.98,-.33,.208],[-3.08,2.67,-.45,.144],[-3.28,3.23,-.47,.115],
    [-2.93,3.65,-.63,.08],[-2.49,4.04,-.78,.032]],16)
  const branches=[
    [[-3.96,1.29,0,.174],[-4.69,1.4,.17,.13],[-5.25,1.89,.18,.097],[-6.26,1.84,.28,.05],[-6.96,2.18,.45,.013]],
    [[-3.71,1.79,-.16,.134],[-3.1,2.1,.035,.1],[-2.39,2.05,.16,.075],[-2.02,2.32,.14,.035],[-1.61,2.36,.06,.009]],
    [[-3.19,2.43,-.39,.144],[-3.78,2.8,-.29,.106],[-4.27,2.57,-.18,.083],[-5.2,2.92,-.31,.03],[-5.86,3.07,-.48,.012]],
    [[-3.19,2.65,-.44,.092],[-2.76,2.89,-.58,.092],[-2.29,2.92,-.85,.048],[-1.89,3.3,-.85,.028],[-1.34,3.37,-.97,.007]],
    [[-3.24,3.21,-.47,.085],[-3.85,3.43,-.77,.07],[-4.34,3.61,-.72,.041],[-4.97,3.82,-.96,.024]],
    [[-2.96,3.66,-.6,.065],[-2.64,4.01,-.76,.062],[-1.94,4.24,-.57,.039],[-1.48,4.44,-.34,.012]],
    [[-3.48,1.99,-.33,.105],[-4.24,2.32,-.88,.065],[-4.29,2.61,-1.7,.054],[-4.82,2.8,-2.31,.028]],
  ]

  for(const branch of branches){
    limb(branch)
    for(let i=1;i<branch.length;i++){
      const [x,y,z]=branch[i]
      for(let j=0;j<4;j++){
        const dx=(random()-.6)*1.1, dz=(random()-.5)*.85
        const X=x+dx, Y=y+.14+random()*.28, Z=z+dz
        wood.tube([[x,y,z,.034],[x+dx*.51,y+.082,z+dz*.31,.021],[X,Y,Z,.003]],bark,5,5,.11)
        const r=.32+random()*.39
        // Sprays grow out of the twigs, then split into fine, uneven fans.
        for(let k=0;k<11;k++){
          const a=k*2.4, d=r*(.21+.62*random())
          const x0=X+cos(a)*d,y0=Y+(.25-.31*random())*r,z0=Z+sin(a)*d
          const color=k%4?0x234734:0x41653c
          const tuft=.085+.099*random()
          wood.tube([[X,Y,Z,.012],[x0,y0,z0,.002]],bark,3,1)
          crag(needles,x0,y0+.06,z0,tuft,tuft*.7,tuft*.83,color,k+Y,6,.36)
          for(let l=0;l<32;l++){
            const dir=l*2.4+random()*.5
            const u=cos(dir), v=sin(dir), length=tuft*(.7+random())
            const h=(.095+random()*.11)*(1-.4*length/tuft)
            const tint=l%7===0?0xadb764:color
            const p=needles.vertex(x0-u*.04,y0-.05,z0-v*.04,tint,.29)
            needles.vertex(x0+u*length,y0+h,z0+v*length,tint,1.55)
            needles.vertex(x0+u*length*.51-v*.044,y0+h*.71,z0+v*length*.51+u*.044,tint,.7)
            needles.idx.push(p,p+1,p+2)
          }
        }
      }
    }
  }
  for(let i=0;i<needles.p.length/3;i++)needles.uv[2*i+1]=needles.p[3*i+1]*.19
  // The inner boughs frame a gap above the cliff for the rising island.
  for (const b of [wood,needles]) {
    for (let i=0;i<b.p.length;i+=3) {
      b.p[i]-=.42+.34*Math.max(0,b.p[i]+3.55)
      b.p[i+1]-=.104
    }
  }
  wood.bake(parent,m.wood)
  needles.bake(parent,m.wind)
}

export function createSummit(parent) {
  let seed=0x79bd84c
  const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const time={value:0}
  const m=palette(random,time)
  granite(parent,m,random)
  stele(parent,m)
  meadow(parent,m,random)
  pine(parent,m,random)
  const touchDown=landing(parent,random)
  const valley=archipelago(parent,m,random,time)
  const birds=cranes(parent,time)

  return (seconds,progress=Math.min(1,seconds/ARRIVAL))=>{
    time.value=seconds
    touchDown(seconds)
    valley(seconds,progress)
    birds(seconds)
  }
}

// The globe light is just off-axis behind the player. These two ellipses
// give a stable foot contact even when the renderer has shadows disabled.
function landing(parent,random) {
  const shadow=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{strength:{value:0}},
    vertexShader:`
      varying vec2 q;
      void main(){
        q=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      uniform float strength;
      void main(){
        vec2 p=vec2(q.x,-q.y+.8);
        vec2 v=vec2(p.x+.21*p.y, p.y-.78);
        float feet=exp(-dot(p,p*vec2(6.5,16.)));
        float projectionShadow=exp(-dot(v,v*vec2(14.,1.95))) * smoothstep(-.2,.26,p.y);
        gl_FragColor=vec4(.006,.009,.025,strength*(.89*feet+.47*projectionShadow));
      }`
  })
  mesh(parent,new T.PlaneGeometry(3.2,3.5),shadow,0,.009,.8).rotation.x=-PI/2
  const flash=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{age:{value:0}},
    vertexShader:`
      varying vec2 q;
      void main(){
        q=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      uniform float age;
      void main(){
        float a=atan(q.y,q.x), r=length(q);
        float d=r-2.43*(1.-pow(1.-age,2.))+.049*sin(8.*a+age*9.)+.025*cos(19.*a+age*23.);
        float x=exp(-abs(d)*6.)+.87*exp(-abs(d)*56.);
        x+=.6*exp(-abs(d+.16+.04*cos(7.*a))*47.);
        gl_FragColor=vec4(4.8,2.45,.66,1.)*vec4(1.,1.,1.,x*(1.-age));
      }`
  })
  const ripple=mesh(parent,new T.PlaneGeometry(5.5,5.5),flash,0,.021,0)
  ripple.rotation.x=-PI/2
  ripple.renderOrder=2
  const rays=new Sculpt()
  // Fine splinters of gold recoil up the wind as the traveller touches down.
  for(let i=0;i<155;i++){
    const a=TAU*random(), r=.13+.87*random(), h=random()**2, phase=random()
    rays.grid(1,4,(u,v)=>[r*cos(a),h,r*sin(a),0xffb152,.82+1.56*phase,u,v])
  }
  const sparks=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexColors:true,side:T.DoubleSide,
    uniforms:{age:{value:0}},
    vertexShader:`
      uniform float age;
      varying vec3 tint;
      void main(){
        float t=clamp(age*1.42-(1.-position.y)*.27-uv.y*.06,0.,1.);
        float radius=.24+3.1*t*(2.-t);
        float a=atan(position.z,position.x)+1.05*t;
        vec3 pos=vec3(cos(a),0.,sin(a))*length(position.xz)*radius;
        pos.y=.03+(.9+3.4*position.y)*t*(1.7-t);
        vec4 eye=modelViewMatrix*vec4(pos,1.);
        eye.x+=(uv.x-.5)*.019;
        tint=color*1.7*(1.-uv.y)*sin(3.1415926*t);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){ gl_FragColor=vec4(tint,1.); }`
  })
  const wake=rays.bake(parent,sparks)
  wake.frustumCulled=false
  return seconds=>{
    shadow.uniforms.strength.value=.23+.77*smoothstep(seconds,LANDING-1.3,LANDING)
    const t=T.MathUtils.clamp((seconds-LANDING)/2.76,0,1)
    sparks.uniforms.age.value=t
    flash.uniforms.age.value=Math.min(1,t*2)
    wake.visible=t>0&&t<1
    ripple.visible=t>0&&t<.5
  }
}

// Walled octagonal storeys with open balustrades. The corners sweep upwards
// more steeply towards the ends of the eaves, preserving the silhouette at distance.
function pagoda(b,x,y,z,scale,levels) {
  const point=(a,r,h,color,light=1)=>[x+cos(a)*r*scale,y+h*scale,z+sin(a)*r*scale,color,light]
  const brass=0xe29742
  let h=0
  for(let i=0;i<levels;i++){
    const s=1-.54*i/levels, floor=h
    b.grid(8,3,(u,v,k,j)=>point((u+.0625)*TAU,[.29,.28,.232,.236][j]*s,
      floor+[0,.046,.052,.287][j]*s,[0x493938,brass,0x703d2f,0x4a1d14][j]))
    for(let j=0;j<8;j++){
      const a=TAU*(j+.5)/8
      b.grid(1,1,(u,v)=>point(a+TAU*(.25+u*.5)/8,.235*s,floor+(.082+.143*v)*s,0xffbb67,2.7))
      b.grid(3,1,(u,v)=>{
        const p=point(a,.273*s,floor+(.043+.261*v)*s,0x9b4331)
        p[0]+=.015*cos(TAU*u)*scale*s
        p[2]+=.015*sin(TAU*u)*scale*s
        return p
      })
    }
    b.grid(32,5,(u,v,k,j)=>{
      const lift=pow(Math.abs(cos(u*TAU*4)),5)
      const r=[.233,.43,.49,.488,.335,i===levels-1?.012:.126][j]
      const h=[.207,.245,.25,.27,.294,i===levels-1?.69:.46][j]
      const c=[0x58392e,0x4e3525,brass,brass,0x38585a,0x263946][j]
      const curl=lift*r*r
      return point((u+.0625)*TAU,(r+.25*curl)*s,floor+(h+.42*curl)*s,c,1+lift*.9)
    })
    h+=s*(i===levels-1?.69:.399)
  }
  const apex=y+scale*h
  b.tube([[x,apex-.052*scale,z,.04*scale],[x,apex+.083*scale,z,.01*scale],
    [x,apex+.13*scale,z,.029*scale],[x,apex+.33*scale,z,.0001]],brass,6,6)
  return apex
}

function cascadeMaterial(time) {
  return new T.ShaderMaterial({
    uniforms:{time},transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 coord;
      varying float veil;
      uniform float time;
      void main(){
        coord=uv;
        vec3 p=position;
        p.x+=uv.y*.061*sin(4.9*uv.y+position.y*.66+time*.62);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        veil=1.-smoothstep(32.,158.,-eye.z);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float veil;
      uniform float time;
      float noise(vec2 x){
        vec2 i=floor(x), t=fract(x);
        t=t*t*(3.-2.*t);
        vec4 seed=dot(i,vec2(1.,71.))+vec4(0.,1.,71.,72.);
        vec4 h=fract(sin(seed)*2187.9);
        return mix(mix(h.x,h.y,t.x),mix(h.z,h.w,t.x),t.y);
      }
      void main(){
        float y=coord.y;
        float x=coord.x+y*.05*sin(24.*y+time*1.51);
        vec2 p=vec2(x*15.,y*8.-time*3.);
        float n=noise(p)*.46+noise(p*2.7)*.27+noise(p*.35)*.27;
        float w=1.-smoothstep(.11,.52,abs(x-.5));
        float opacity=veil*(.21+.89*n)*w*(1.-smoothstep(.26,1.,y));
        gl_FragColor=vec4(mix(vec3(.29,.68,.83),vec3(1.65,1.49,1.25),n),opacity);
      }`
  })
}

function island(group,m,water,random,levels) {
  const stone=new Sculpt()
  crag(stone,0,0,0,.83,1.97,.81,0x415465,levels,15,.27)
  for(let i=0;i<19;i++){
    const a=TAU*i/19,r=.5+random()*.38,w=.13+random()*.26
    const x=cos(a)*r,z=sin(a)*r,h=random()*.268
    crag(stone,x,h,z,w,.39+random()*1.46,w*.91,0x465d63,a,9,.29)
    crag(stone,x,h+.024,z,w*.94,.21,w*.81,0x507462,a,7,.16)
    if(i%3!==0){
      const height=.16+.3*random()
      stone.tube([[x,h-.031,z,.02],[x-.045,h+height*.62,z,.015],
        [x+.056,h+height,z,.005]],0x3a2c2b,4,3)
      for(let k=0;k<3;k++){
        const s=k*TAU/3
        crag(stone,x+cos(s)*.083,h+height*(1-.19*k),z+.074*sin(s),.148,.095,.108,0x27564d,k,6,.25)
      }
    }
  }
  // Break up the lower silhouette with hanging rock columns and mossy ledges.
  for (let i=0;i<61;i++){
    const a=i*2.4
    const y=-.13-random()*1.42
    const r=.81+random()*.28
    const x=r*cos(a),z=r*sin(a)
    const w=.067+random()*.19
    const length=.22+random()*.91
    crag(stone,x,y,z,w,length,w,0x354b5b,i,8,.32)
    if(i%3===0)crag(stone,x,y+.035,z,w*1.14,.12,w,0x39644e,i,7,.35)
  }
  for(let i=0;i<stone.p.length;i+=3){
    const depth=Math.max(0,-stone.p[i+1])
    const w=1-.67*smoothstep(depth,0,2.3)
    stone.p[i]=stone.p[i]*w+depth*.09
    stone.p[i+2]*=w
    stone.p[i+1]-=depth*.158*sin(stone.p[i]*19+stone.p[i+2]*8)
    stone.uv[i/3*2]*=4
    stone.uv[i/3*2+1]*=2
  }
  stone.bake(group,m.distant)
  const temple=new Sculpt()
  const apex=pagoda(temple,0,.069,-.063,.78,levels)
  pagoda(temple,-.51,.132,.22,.421,2)
  pagoda(temple,.52,.151,.05,.395,2)
  temple.bake(group,m.gilding)
  const waterMesh=new Sculpt()
  for(const [center,span,drop] of [[-.19,.21,3.5],[-.341,.089,3.2],[.49,.125,2.67]]){
    waterMesh.grid(4,24,(u,v)=>{
      const x=center+(u-.5)*span*(1+v*v*1.39)
      return [x,.11-v**1.55*drop,.72+.46*(1-Math.exp(-17*v))+.41*v-.48*x*x,0xffffff,1,u,v]
    })
  }
  waterMesh.bake(group,water)
  return apex
}

function archipelago(parent,m,random,time) {
  const water=cascadeMaterial(time)
  const rayMaterial=new T.ShaderMaterial({
    uniforms:{power:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      varying vec2 q;
      void main(){
        q=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      uniform float power;
      void main(){
        float x=abs(q.x-.5);
        float energy=exp(-x*123.)+exp(-x*13.)*.39+exp(-x*6.)*.14;
        gl_FragColor=vec4(3.94,1.903,.47,power*energy*(1.-q.y));
      }`
  })
  const peaks=[
    [16,4.6,-78,3.8,4], [29,.8,-53,5.4,7], [-9.9,-.3,-42,3.95,5]
  ].map(([x,y,z,r,n],i)=>{
    const group=new T.Group()
    parent.add(group)
    group.position.set(x,y,z)
    group.scale.setScalar(r)
    const apex=island(group,m,water,random,n)
    const light=mesh(group,new T.PlaneGeometry(.41,5),rayMaterial,0,apex+2.5,-.063)
    return {group,light,y,i}
  })
  return (elapsed,p)=>{
    const light=smoothstep(p,.401,.607)*(1-smoothstep(p,.682,.96))
    rayMaterial.uniforms.power.value=light
    for(const item of peaks){
      const {group,i,y}=item
      const rise=smoothstep(p,.12+i*.084,.694+i*.078)
      group.position.y=y-17*(1-rise)+.23*sin(elapsed*.54+i*3)
      group.rotation.y=.25*sin(i*1.06+elapsed*.112)+.27*(1-rise)
      item.light.visible=light>0
    }
  }
}

// The crane's local X axis follows its flight direction. Keep its neck
// extended, both feet trailing, and the dark secondary feathers separate.
function craneGeometry() {
  const b=new Sculpt()
  const white=0xfff6e6, black=0x192638
  b.tube([[-.56,.035,0,.005],[-.31,.014,0,.09],[-.11,0,0,.126],
    [.048,0,0,.141],[.21,.021,0,.108],[.29,.039,0,.056]],white,8,9)
  b.tube([[.21,.025,0,.084],[.34,.066,0,.049],[.63,.136,0,.03],
    [.82,.126,0,.041],[.9,.129,0,.062],[.97,.12,0,.032]],black,6,10)
  b.tube([[.32,.094,0,.023],[.6,.157,0,.017],[.796,.151,0,.025],
    [.86,.159,0,.032],[.93,.158,0,.018]],white,5,8)
  b.tube([[.855,.176,0,.014],[.9,.17,0,.033],[.955,.154,0,.009]],0xd62c20,6,4)
  b.tube([[.933,.122,0,.031],[1.15,.102,0,.001]],0xc4934d,5,1)
  for(const s of [-1,1]){
    b.tube([[-.21,-.04,s*.043,.017],[-.53,-.06,s*.059,.012],[-1.08,-.106,s*.069,.004]],black,4,3)
  }
  const body=b.p.length/3
  for(const s of [-1,1]){
    // The wing sweeps back after the wrist. The cambered front edge and
    // each primary share their base, with a gap only at the feather tips.
    const edge=f=>.21+.092*sin(f*PI)-.265*f**3
    b.grid(4,14,(u,f)=>{
      const width=.44-.284*f**3
      return [edge(f)-width*u,.045+.046*sin(u*PI)-.02*u,s*(.064+f*1.03),
        white,1-.21*u-.22*f]
    })
    for(let i=0;i<15;i++){
      const f=i/15
      const width=.44-.284*f**3
      const length=(.36-.20*f**2)*(1+.065*cos(i*3))
      b.grid(2,4,(u,v)=>{
        const w=(u-.5)*(.057-.032*v*v)
        const x=edge(f)-width*.58-length*v
        const z=.097+1.03*f+w*2.1+v*(.024+.108*f**5)
        return [x,.043-.068*v*v+.012*sin(u*PI),s*z,i>8?0x34435a:black,.74+u*.35]
      })
    }
  }
  const geometry=b.geometry()
  const span=new Float32Array(b.p.length/3)
  for(let i=body;i<span.length;i++)span[i]=b.p[i*3+2]
  geometry.setAttribute('span',new T.BufferAttribute(span,1))
  return geometry
}

// One draw for all the cranes. Two angular joints give the wrist a delayed
// response on the upstroke, and move the normals with the feather surfaces.
function cranes(parent,time) {
  const geometry=craneGeometry()
  const formation=[0,1,-1,2,-2]
  const flock=[...formation,...formation,...formation.slice(0,3)].map((rank,i)=>({
    rank,group:Math.floor(i/5),phase:i*1.46+.4*sin(i*2.18)
  }))
  geometry.setAttribute('wingPhase',new T.InstancedBufferAttribute(
    Float32Array.from(flock,member=>member.phase),1))
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.flightTime=time
    shader.vertexShader='uniform float flightTime; attribute float wingPhase; attribute float span;\n'+
      shader.vertexShader.replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        float phase=flightTime*5.4+wingPhase;
        float glide=smoothstep(-.5,.55,sin(flightTime*1.37+wingPhase*.21));
        float reach=max(0.,abs(span)-.065);
        float shoulder=.135+(.16+.53*glide)*sin(phase);
        float wrist=-.09+(.18+.87*glide)*sin(phase-.8);
        float angle=sign(span)*mix(shoulder,wrist,smoothstep(.34,.60,reach));
        objectNormal.yz=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*objectNormal.yz;
      `).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float inner=min(reach,.49), outer=reach-inner;
        transformed.y+=inner*sin(shoulder)+outer*sin(wrist);
        transformed.z+=sign(span)*(inner*cos(shoulder)+outer*cos(wrist)-reach);
      `)
  }
  const birds=new T.InstancedMesh(geometry,material,flock.length)
  birds.frustumCulled=false
  birds.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(birds)
  const pose=new T.Object3D()
  return t=>{
    // The lead birds crest the cliff after touchdown. Closing their path
    // behind the towers keeps the distant flocks circling in the idle view.
    for(let i=0;i<flock.length;i++){
      const {rank,group,phase}=flock[i]
      const speed=[.218,-.18,.163][group]
      const a=(t-8.54)*speed+group*2.1-.106*Math.abs(rank)*Math.sign(speed)
      const rx=26+rank*2.42,rz=20+rank*2.42
      const x=rx*sin(a),z=-29-group*13+rz*cos(a)
      const y=4.55+1.38*sin(a*2)+group*1.89+.26*rank+.113*sin(t*5.4+phase-PI)
      const dx=rx*cos(a)*speed,dz=-rz*sin(a)*speed,dy=2.76*cos(a*2)*speed
      pose.position.set(x,y,z)
      pose.rotation.set(.16*cos(a)+.06*sin(phase+t),Math.atan2(-dz,dx),Math.atan2(dy,Math.hypot(dx,dz)),'YZX')
      pose.scale.setScalar(1.03+.107*sin(phase))
      pose.updateMatrix()
      birds.setMatrixAt(i,pose.matrix)
    }
    birds.instanceMatrix.needsUpdate=true
  }
}
