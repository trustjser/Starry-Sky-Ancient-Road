import * as T from 'three'

const {sin,cos,abs,PI}=Math, tau=2*PI
const {lerp,smoothstep,clamp}=T.MathUtils
const basalt=0x455064, slab=0x313a4d, slate=0x677080, brass=0xb78b53
const polar=(a,r,h)=>[sin(a)*r,h,cos(a)*r]

// Ring sections and carved detail are assembled in just three batches:
// fractured basalt, antique bronze, and the light leaking through the joints.
class Batch {
  p=[]; c=[]; uv=[]; index=[]
  color=new T.Color()
  grid(nx,ny,point){
    const first=this.p.length/3
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const [x,y,z,tint,shade=1,u=(x+y*.54)*.61,v=(z+y*.67)*.61]=point(i/nx,j/ny,i,j)
      const col=this.color.setHex(tint)
      this.p.push(x,y,z)
      this.c.push(col.r*shade,col.g*shade,col.b*shade)
      this.uv.push(u,v)
      if(i===nx||j===ny)continue
      const k=first+j*(nx+1)+i,l=k+nx+1
      this.index.push(k,l,k+1,l,l+1,k+1)
    }
  }
  turn(profile,segments=192){
    this.grid(segments,profile.length-1,(u,v,i,j)=>{
      const [r,h,color,value]=profile[j]
      return [...polar(u*tau,r,h),color,value]
    })
  }
  bake(parent,name,material){
    const g=new T.BufferGeometry()
    for(const [key,values,n] of [['position',this.p,3],['uv',this.uv,2],['color',this.c,3]])
      g.setAttribute(key,new T.Float32BufferAttribute(values,n))
    g.setIndex(this.index)
    g.computeVertexNormals()
    const obj=new T.Mesh(g,material)
    obj.name=name
    parent.add(obj)
    return obj
  }
}

// Periodic ridged noise: the same chips and inclusions affect albedo,
// specular highlights and fine relief. UVs stay continuous across the bevels.
let mineral
export function basaltMap(){
  if(mineral)return mineral
  let seed=1743
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const n=384
  const mass=new Float32Array(n*n)
  for(let s=96;s>=1;s=Math.floor(s/2)){
    const size=n/s
    const layer=Float32Array.from({length:size*size},()=>random()-.5)
    const weight=.17+s**.43*.18
    const ease=Float32Array.from({length:s},(_,i)=>smoothstep(i,0,s))
    for(let y=0;y<n;y++){
      const a=Math.floor(y/s)*size, b=(a+size)%layer.length
      const v=ease[y%s]
      for(let x=0;x<n;x++){
        const i=Math.floor(x/s), j=(i+1)%size,u=ease[x%s]
        mass[y*n+x]+=weight*lerp(lerp(layer[a+i],layer[a+j],u),lerp(layer[b+i],layer[b+j],u),v)
      }
    }
  }
  const pixels=new Uint8ClampedArray(n*n*4)
  for(let i=0;i<mass.length;i++){
    const f=mass[i],rift=Math.exp(-abs(f+.19)*74)
    const pit=random()<.034?.42:1
    const value=(116+85*f+96*random()-rift*119)*pit
    const stain=smoothstep(f,.24,.68)
    pixels.set([value*(1-.12*stain),value,value*(.96+.07*stain),255],4*i)
  }
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.anisotropy=4
  map.generateMipmaps=map.needsUpdate=true
  mineral=map
  return mineral
}

// Angular and radial edges retain matching fracture outlines on adjacent
// stones. Inner dressed blocks are level for the moving celestial chart.
function course(rock,random,r0,r1,h,depth,count,tint,offset,wear=0){
  const width=r1-r0,mid=(r0+r1)*.5
  const arc=tau/count
  const length=arc*mid
  const gap=.009+wear*.027
  const bevel=Math.min(.062,.012+wear*.047,width*.15)
  function axis(span){
    const b=bevel/span
    const segments=Math.ceil(span*(wear?4:2))+1
    const scale=[0,b*.18,b*.73]
    for(let i=0;i<=segments;i++)scale.push(lerp(b,1-b,i/segments))
    return scale.concat(1-b*.73,1-b*.18,1)
  }
  const aSteps=axis(length),rSteps=axis(width)
  const seams=Array.from({length:count},()=>rSteps.map(v=>wear*(random()-.5)*.094*sin(PI*v)))
  for(let k=0;k<count;k++){
    const level=h+wear*(random()-.5)*.126
    const shade=.71+random()*.57
    const tilt=wear*(random()-.5)*.097
    const chips=Array.from({length:4},()=>random()**2*bevel*(1+wear*2))
    const spall=.54+random()**4*1.61
    rock.grid(aSteps.length-1,rSteps.length-1,(_,__,i,j)=>{
      const u=aSteps[i],v=rSteps[j]
      const x=Math.min(u,1-u)*length,z=Math.min(v,1-v)*width
      const d=Math.min(x,z)
      const edge=clamp(d/bevel,0,1)
      const cut=chips[(u>.5?1:0)+(v>.5?2:0)]*Math.exp(-(x+z)*5)
      const fault=wear*(random()-.5)*.057*(1-edge)*spall
      const slit=lerp(seams[k][j],seams[(k+1)%count][j],u)
      const corner=gap+cut
      const a=offset+arc*(k+u)+((1-u*2)*corner+slit+fault)/mid
      const r=r0+width*v+(1-v*2)*(corner+fault)
      const uneven=(1-edge)*bevel+(.006+wear*.037)*(random()-.5)
      const y=level+(v-.5)*tilt-uneven-cut-(d===0?depth:0)
      const polish=.83+random()*.24
      const gain=shade*polish*(d===0?.19:edge<1?1.31:1)
      return [...polar(a,r,y),tint,gain]
    })
  }
}

function bronzeRim(metal,r,y,s=.014){
  metal.turn([[r-s,y-.01,0x3d3028],[r-.69*s,y+.002,brass],[r-.37*s,y+.004,0xffda97],
    [r+.46*s,y+.004,brass],[r+.75*s,y+.002,0x966937],[r+s,y-.01,0x35271d]])
}

// Sweep a faceted ridge along a curve on the ring. Alternating pale ridges
// and dark grooves keep the relief legible even when the light is grazing it.
function carve(batch,a,r,y,path,profile){
  const last=path.length-1
  const tangents=path.map((_,i)=>{
    const p=path[Math.max(0,i-1)],q=path[Math.min(last,i+1)]
    return Math.atan2(q[1]-p[1],q[0]-p[0])
  })
  batch.grid(last,profile.length-1,(u,v,i,j)=>{
    const [x,z,w]=path[i], [offset,h,tint]=profile[j]
    const angle=tangents[i]
    const s=offset*w
    return [...polar(a+(x-s*sin(angle))/r,r+z+s*cos(angle),y+h*w),tint,.9+.16*sin(x*33+z*21)]
  })
}

function scrollwork(metal,random){
  const ridge=[[-1,-.23,0x191c26],[-.91,.31,0x3b3736],[-.72,.64,0x9e845d],
    [-.53,.65,0x524941],[-.26,.43,0x312c2b],[.41,.67,0x675a49],
    [.68,.62,0xb5a27f],[.79,.46,0x725c40],[1,-.23,0x171822]]
  const curl=[[-.019,.21,.004],[-.098,.168,.046],[-.218,.036,.08],[-.349,-.115,.093],
    [-.5,-.162,.085],[-.614,-.062,.077],[-.592,.092,.069],[-.469,.14,.067],[-.39,.059,.056],
    [-.419,-.018,.043],[-.478,-.014,.031],[-.474,.028,.007]]
  const leaf=[[-.561,.228,.007],[-.36,.227,.044],[-.189,.23,.051],[-.024,.269,.005]]
  const crest=[[-.276,.017,.005],[-.227,-.124,.05],[-.138,-.222,.056],[-.044,-.163,.057],
    [-.068,-.064,.053],[-.13,-.072,.037],[-.117,-.121,.005]]
  const curves=[]
  for(const path of [curl,leaf,crest])for(const side of [-1,1]){
    const spline=new T.CatmullRomCurve3(path.map(([x,y,w])=>new T.Vector3(side*x,y,w)),false,'catmullrom',.46)
    curves.push(spline.getPoints((path.length-1)*2).map(p=>p.toArray()))
  }
  for(let i=0;i<19;i++){
    const angle=(i+.5)*tau/19+.075
    for(const path of curves)carve(metal,angle,4.669,.044+.006*random(),path,ridge)
  }
  // Continuous key-fret frieze, set into the lower step.
  const key=[[-.167,.092],[-.167,-.092],[.112,-.092],[.112,.03],[-.059,.03],
    [-.059,-.02],[.034,-.02]]
  const gold=[[-1,-.32,0x292423],[-.72,.62,brass],[.26,.57,0x997b4f],[.7,.63,0xe6ba7f],[1,-.36,0x342922]]
  for(let i=0;i<88;i++){
    const a=i*tau/88
    carve(metal,a,5.385,-.05,key.map(([x,y])=>[x,y,.021]),gold)
  }
}

function rubble(rock,random){
  for(let k=0;k<440;k++){
    const a=random()*tau
    const outer=k<265
    const r=outer?5.69+.58*random():4.16+.105*random()
    const y=outer?-.19:-.024
    const s=outer?.031+random()**3*.39:.018+.117*random()**2
    const base=y+s*.41
    const tilt=random()-.5
    const n=5+Math.floor(random()*3)
    const points=Array.from({length:n},(_,i)=>{
      const angle=tau*(i+random()*.45)/n
      return [cos(angle)*s*(.7+random()*.8),sin(angle)*s*(.47+random()*.34)]
    })
    const profile=[[.77,-1],[1,-.22],[.79,.23],[.36,.32],[0,.36]]
    rock.grid(n,4,(u,v,i,j)=>{
      const [x,z]=points[i%n], [scale,h]=profile[j]
      return [...polar(a+x*scale/r,r+z*scale,base+s*h+x*tilt*scale),k%3?basalt:slate,.45+.54*v]
    })
  }
}

function daisStone(rock,metal,random){
  // Continuous dark core below the separating blocks.
  rock.turn([[0,-.052,slab],[4.14,-.052,slab],[4.17,-.157,slab],[5.61,-.157,basalt],
    [5.62,-.4,basalt],[6.16,-.48,basalt],[6.23,-.61,slab],[6.01,-.97,basalt],
    [5.27,-1.6,slab],[4.51,-2.7,slab],[0,-3.1,slab]])
  rock.turn([[0,0,basalt],[.975,0,basalt],[.991,-.021,slab],[.991,-.16,slab]])
  // Place each joint between two motifs of the chart: twelve asterisms
  // surrounded by a 36-glyph inner band and a 64-glyph outer band.
  course(rock,random,1,1.65,0,.15,16,basalt,PI/16)
  course(rock,random,1.65,2.15,0,.16,12,slab,PI/36)
  course(rock,random,2.15,3.55,0,.16,12,slab,PI/12)
  course(rock,random,3.55,4.1,0,.16,16,basalt,PI/64)
  for(const r of [.19,.64,.85,.99,1.65,2.15,3.55,4.1])bronzeRim(metal,r,0)
  for(const r of [1.13,1.54,2.21,3.48])bronzeRim(metal,r,-.002,.007)
  course(rock,random,4.19,5.145,.043,.39,19,basalt,.075,.68)
  course(rock,random,5.16,5.6,-.053,.41,22,slab,.31,.26)
  for(const r of [5.21,5.553])bronzeRim(metal,r,-.038,.018)
  course(rock,random,5.63,6.25,-.211,.61,31,basalt,.44,1)
  course(rock,random,5.79,6.38,-.682,.86,24,slab,.17,1.37)
  scrollwork(metal,random)
  const dressed=rock.index.length
  rubble(rock,random)
  return dressed
}

// Incandescent joints below the stone and branching hairline fissures above.
// Both use the same radial wave, running out from the tripod to the last step.
function underfire(parent,random){
  const heat=new Batch()
  function bed(r0,r1,height,gain){
    heat.grid(176,1,(u,v)=>[...polar(u*tau,lerp(r0,r1,v),height),0xffbb46,gain,0,0])
  }
  bed(.21,4.14,-.019,.43)
  bed(4.14,5.15,-.024,.73)
  bed(5.15,5.62,-.104,.83)
  bed(5.62,6.211,-.3,.9)
  function split(a,r,h,len,drift,width,amp,branch=false){
    const n=Math.ceil(abs(len)*27)
    const nodes=[]
    let x=0
    for(let i=0;i<=n;i++){
      const u=i/n
      x=x*.86+(random()-.5)*.064
      const radius=r+len*u
      const angle=a+(drift*u+x)/radius
      const b=.54+.73*random()
      const strength=smoothstep(1-u,0,.28)*(branch?1:smoothstep(u,0,.14))
      nodes.push([angle,radius,b,strength])
    }
    heat.grid(1,n,(u,v,i,j)=>{
      const [angle,radius,b,strength]=nodes[j]
      const s=2*u-1
      return [...polar(angle+s*width*b/radius,radius,h),0xffbb46,amp*strength*b,s,1]
    })
    if(!branch && n>7){
      const [angle,radius]=nodes[Math.floor(n*.53)]
      split(angle,radius,h+.001,len*.31,(random()>.5?1:-1)*.22,width*.61,amp*.7,true)
    }
  }
  for(let i=0;i<19;i++){
    const a=i*tau/19+.075
    split(a,4.09,.007,-(.27+random()**2*1.44),.34*(random()-.5),.071,1.39)
    split(a,4.15,.079,1.04,.013,.123,1.83)
    if(i%2===0)split(a,.39,.007,.67+random()*.63,(random()-.5)*.24,.059,1.56)
  }
  for(let i=0;i<31;i++)if(i%4){
    split(i*tau/31+.44,5.55,-.134,.67,.034,.093,1.81)
  }
  // A few arcs reflecting the heat onto the underside of the broken rim.
  for(const [r,y,w,b] of [[.84,.012,.053,.64],[1.65,.011,.056,.32],[4.131,.016,.16,.8],[5.61,-.056,.133,.79]]){
    heat.grid(256,1,(u,v)=>{
      const a=u*tau,s=2*v-1
      const irregular=sin(19*a+.4*sin(40*a))+sin(37*a+.32)
      return [...polar(a,r+.013*irregular+s*w,y),0xffbe59,b*(.74+.32*irregular),s,1]
    })
  }
  const clock={value:0},charge={value:0},intensity={value:1}
  const material=new T.ShaderMaterial({
    uniforms:{clock,charge,intensity},vertexColors:true,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      centroid varying vec2 edge;
      varying vec3 radiance;
      varying vec2 plane;
      void main(){
        edge=uv;
        plane=position.xz;
        radiance=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float clock,charge,intensity;
      centroid varying vec2 edge;
      varying vec3 radiance;
      varying vec2 plane;
      void main(){
        float d=abs(edge.x);
        float aa=min(1.,fwidth(edge.x));
        float radius=length(plane);
        float width=.057+.28*aa;
        float filament=exp(-d*d/(width*width))*.057/width;
        float spill=exp(-d*4.6)*(1.-smoothstep(.61,1.,d));
        float flicker=.83+.12*cos(plane.x*42.+clock*6.5)+.09*sin(plane.y*38.-clock*3.4);
        float fire=.71+.32*cos(plane.y*4.1+plane.x*3.2+clock*1.8);
        float surge=exp(-abs(radius-charge*8.)*2.5);
        vec3 c=vec3(2.8,.72,.053)*spill+vec3(4.5,3.2,1.12)*filament;
        c=mix(vec3(5.,2.3,.32),c,edge.y);
        gl_FragColor=vec4(c*radiance*flicker*fire*(.61+.53*charge+.88*surge)*intensity,1.);
      }`
  })
  const veins=heat.bake(parent,'熔金地脉',material)
  veins.renderOrder=1
  return veins
}

function carveDais(map){
  let seed=7611
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const rock=new Batch(),metal=new Batch()
  const dressed=daisStone(rock,metal,random)
  const params={map,bumpMap:map,vertexColors:true,side:T.DoubleSide}
  const cast=new T.Group()
  const stone=rock.bake(cast,'玄武岩祭台',new T.MeshStandardMaterial({...params,bumpScale:.73,metalness:.09,roughness:.84}))
  const relief=metal.bake(cast,'卷云铸纹',new T.MeshStandardMaterial({...params,bumpScale:.24,metalness:.48,roughness:.53}))
  return {stone,relief,veins:underfire(cast,random),dressed}
}

// The two ends of the journey share the same carving, each with its own
// ignition time. Replay must never leave the departure altar illuminated.
const carvings=new WeakMap()
export function createDais(parent,map=basaltMap(),{rubble=true}={}){
  if(!carvings.has(map))carvings.set(map,carveDais(map))
  const {stone,relief,veins,dressed}=carvings.get(map)
  const blocks=stone.clone()
  if(!rubble){
    // Keep the final stair clear without allocating a second set of buffers.
    const g=blocks.geometry=new T.BufferGeometry()
    for(const [name,attr] of Object.entries(stone.geometry.attributes))g.setAttribute(name,attr)
    g.setIndex(stone.geometry.index)
    g.setDrawRange(0,dressed)
  }
  const fire=veins.clone()
  fire.material=veins.material.clone()
  parent.add(blocks,relief.clone(),fire)
  const {clock,charge,intensity}=fire.material.uniforms
  return (t,p,gain=1)=>{
    clock.value=t
    charge.value=smoothstep(p,.1,.85)
    intensity.value=gain
  }
}
