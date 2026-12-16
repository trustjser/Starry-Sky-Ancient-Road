import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mesh, glow, lightMat, texture } from './scenery.js'

const {sin,cos,PI} = Math
const tau = 2*PI
const smooth = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp
const angles = [-1.18,-2.025,-2.91,2.27,1.22]
const elements = [
  {ink:0xcadfff, name:'金', height:2.78},
  {ink:0x49ffb7, name:'木', height:3.95},
  {ink:0x499aff, name:'水', height:2.52},
  {ink:0xff5431, name:'火', height:3.82},
  {ink:0xffbf46, name:'土', height:2.98}
]
const R=6.67
const basalt=0x637286, slate=0x374659, bronze=0xac7743, gilt=0xffcd79, jade=0x267063
const polar=(a,r,h)=>[sin(a)*r,h,cos(a)*r]
const rand=i=>T.MathUtils.euclideanModulo(sin(i*531.08+5.54)*25364.4375,1)

// A seamless, multiscale mineral field. Coarse veins follow the cast, fine
// pores break up highlights, and oxidised recesses stay cold under the gold.
function mineralMaps(){
  const n=384, l=n*n
  const field=new Float32Array(l)
  for(let octave=0;octave<7;octave++){
    const cells=3<<octave, step=n/cells
    const random=Float32Array.from({length:cells*cells},(_,i)=>rand(i+827*octave))
    const blend=Float32Array.from({length:step},(_,i)=>smooth(i/step,0,1))
    for(let y=0;y<n;y++){
      const a=Math.floor(y/step)*cells,b=(a+cells)%(cells*cells)
      for(let x=0;x<n;x++){
        const u=Math.floor(x/step),v=(u+1)%cells
        const m=mix(random[a+u],random[a+v],blend[x%step])
        const k=mix(random[b+u],random[b+v],blend[x%step])
        field[x+n*y]+=mix(m,k,blend[y%step])/(3.76+octave*1.24)
      }
    }
  }
  const stone=new Uint8ClampedArray(4*l),metal=new Uint8ClampedArray(4*l)
  const relief=new Uint8ClampedArray(l)
  for(let i=0;i<l;i++){
    const f=field[i],noise=rand(34+i)
    const fissure=Math.exp(-Math.abs(f-.423)*211)
    const light=20+(f*262+noise*55)*(1-.78*fissure)*(noise<.047?.39:1)
    const rust=smooth(f,.51,.655)
    stone.set([light*.96,light,light*.995,255],4*i)
    metal.set([light*(1.31-rust),light*1.18,light*(1.06+.36*rust),255],4*i)
    relief[i]=light
  }
  const map=(data,gray=false)=>{
    const t=new T.DataTexture(new Uint8Array(data.buffer),n,n,gray?T.RedFormat:T.RGBAFormat)
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.generateMipmaps=true
    t.magFilter=T.LinearFilter
    t.minFilter=T.LinearMipmapLinearFilter
    if(!gray)t.colorSpace=T.SRGBColorSpace
    t.anisotropy=4
    t.needsUpdate=true
    return t
  }
  return [map(stone),map(metal),map(relief,true)]
}

// Batch all static castings by surface. Each ornament is authored in local
// space facing +Z and placed in the radial frame of its parent stele.
function foundry(root){
  const [stone,metal,bumpMap]=mineralMaps()
  const surfaces=[
    new T.MeshStandardMaterial({map:stone,bumpMap,bumpScale:.039,metalness:.18,roughness:.81}),
    new T.MeshStandardMaterial({map:metal,bumpMap,bumpScale:.011,metalness:.58,roughness:.42}),
    new T.MeshBasicMaterial()
  ].map(material=>({material,p:[],c:[],u:[],n:[],indices:[]}))
  const frame=new T.Matrix4(),matrix=new T.Matrix4(),normalMatrix=new T.Matrix3()
  const vertex=new T.Vector3(), normal=new T.Vector3(), color=new T.Color()
  function setFrame(a=0,r=0,h=0){
    frame.makeRotationY(r?a+PI:a).setPosition(...polar(a,r,h))
  }
  function place(g,tint,x=0,y=0,z=0,rx=0,ry=0,rz=0,surface=1,gain=1){
    matrix.makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)
    matrix.premultiply(frame)
    normalMatrix.getNormalMatrix(matrix)
    const group=surfaces[surface]
    const start=group.p.length/3
    const {position,normal:n,color:variation}=g.attributes
    color.setHex(tint).multiplyScalar(gain)
    for(let i=0;i<position.count;i++){
      vertex.fromBufferAttribute(position,i).applyMatrix4(matrix)
      normal.fromBufferAttribute(n,i).applyMatrix3(normalMatrix).normalize()
      group.p.push(vertex.x,vertex.y,vertex.z)
      group.n.push(normal.x,normal.y,normal.z)
      if(variation)group.c.push(color.r*variation.getX(i),color.g*variation.getY(i),color.b*variation.getZ(i))
      else group.c.push(color.r,color.g,color.b)
      const {x,y,z}=vertex
      // World grain lines run continuously across the bevels of large blocks.
      const scale=surface===1?1.1:.48
      group.u.push((x+.37*z+.11*y)*scale,(z-.16*x+.87*y)*scale)
    }
    if(g.index)for(const j of g.index.array)group.indices.push(j+start)
    else for(let i=0;i<position.count;i++)group.indices.push(start+i)
  }
  function finish(){
    for(const {material,p,c,u,n,indices} of surfaces){
      const geometry=new T.BufferGeometry()
      for(const [name,array,stride] of [['position',p,3],['color',c,3],['uv',u,2],['normal',n,3]]){
        geometry.setAttribute(name,new T.Float32BufferAttribute(array,stride))
      }
      geometry.setIndex(indices)
      material.vertexColors=true
      material.side=T.DoubleSide
      mesh(root,geometry,material)
    }
  }
  return {setFrame,place,finish}
}

function masonry(cast){
  const {place}=cast
  // Separate dressed voussoirs, with bevels, chipped corners and deep joints.
  function course(r0,r1,h,thick,blocks,seed,tint){
    const offset=seed*.31
    const positions=[],colors=[]
    const point=(a,r,y)=>polar(a,r,y)
    const face=(p,q,r,s)=>positions.push(...p,...q,...r,...p,...r,...s)
    for(let i=0;i<blocks;i++){
      const start=i*tau/blocks+offset,span=tau/blocks
      const bevel=.033+rand(i+seed)*.043
      const segments=Math.ceil(72/blocks)
      const low=.015+rand(i*1.47+seed)*.021
      const shape=(t,inset,y,inner)=>{
        const gap=(low+inset+((t===0||t===1)?bevel*.42:0))/r1
        const a=start+gap+t*(span-2*gap)
        const r=inner?r0+inset:r1-inset
        const chip=(t===0||t===1)?bevel*.58:rand((i+1)*(t+.58))*.009
        return point(a,inner?r+chip:r-chip,y)
      }
      for(let j=0;j<segments;j++){
        const t=j/segments, u=(j+1)/segments
        const cross=v=>[
          shape(v,0,h-thick,true),shape(v,0,h-bevel,true),
          shape(v,bevel,h,true),shape(v,bevel,h,false),
          shape(v,0,h-bevel,false),shape(v,0,h-thick,false)]
        const a=cross(t), b=cross(u)
        for(let k=0;k<5;k++)face(a[k],b[k],b[k+1],a[k+1])
        if(!j)face(a[0],a[5],a[4],a[1])
        if(j===segments-1)face(b[0],b[1],b[4],b[5])
      }
      const shade=.72+rand(i+79*seed)*.55
      const color=new T.Color(tint).multiplyScalar(shade)
      while(colors.length<positions.length)colors.push(color.r,color.g,color.b)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.computeVertexNormals()
    place(g,0xffffff,0,0,0,0,0,0,0)
  }
  for(const [r,y,h] of [[9.4,-1.34,1.12],[8.57,-.75,.56],[7.1,-.48,.56],[5.2,-.26,.38]]){
    place(new T.CylinderGeometry(r,r+.05,h,80),slate,0,y,0,0,0,0,0,.43)
  }
  place(new T.CylinderGeometry(1.76,1.79,.48,72),basalt,0,-.24,0,0,0,0,0,.87)
  course(1.8,3.05,-.008,.37,12,1,basalt)
  course(3.12,4.58,-.014,.4,20,2,basalt)
  course(4.66,5.23,-.028,.43,25,3,slate)
  course(5.26,7.18,-.15,.68,30,4,basalt)
  course(7.24,8.6,-.36,.74,36,7,slate)
  course(8.68,9.49,-.69,.69,40,11,basalt)
  for(const [r,y,width] of [[1.78,-.025,.037],[3.08,-.039,.04],[4.62,-.04,.04],[5.2,-.057,.042],[7.2,-.21,.053],[8.62,-.44,.055]]){
    place(new T.TorusGeometry(r,width,6,128),bronze,0,y,0,PI/2)
    place(new T.TorusGeometry(r,.009,4,128),0xffb447,0,y+width,0,PI/2,0,0,2,.73)
  }
  const inlay=new T.BoxGeometry(.11,.037,.11)
  for(let i=0;i<80;i++){
    const a=i*tau/80
    place(inlay,i%4?bronze:gilt,...polar(a,4.88,-.032),0,a+PI/4)
    if(i%4===0){
      place(new T.BoxGeometry(.16,.027,.16),bronze,...polar(a,4.88,-.022),0,a+PI/4)
      place(inlay,jade,...polar(a,4.88,-.01),0,a+PI/4)
    }
  }
}

function tablet(cast,h,ink){
  const {place}=cast
  const box=(c,x,y,z,w,b,d,r=.012,s=1)=>place(new RoundedBoxGeometry(w,b,d,1,r),c,x,y,z,0,0,0,s)
  const band=(c,y,w,b,d)=>box(c,0,y,0,w,b,d,.024)
  function relief(c,outline,z,depth=.04,glow=false){
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)))
    const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:1,bevelSize:.012,bevelThickness:.008})
    place(g,c,0,0,z,0,0,0,glow?2:1,glow?1.68:1)
  }
  // A ritual axe-shaped tablet cut from deep blue stone.
  box(slate,0,.16,0,1.83,.43,1.47,.105,0)
  band(bronze,.39,1.6,.118,1.28)
  box(basalt,0,.64,0,1.42,.43,1.06,.068,0)
  band(jade,.88,1.33,.095,.99)
  box(basalt,0,h*.5+.23,0,1.02,h-.48,.78,.115,0)
  band(bronze,.97,1.21,.112,.94)
  box(slate,0,h*.5+.19,.392,.7,h-1.55,.06,.025,0)
  for(const s of [-1,1]){
    box(bronze,s*.388,h*.5+.19,.386,.055,h-1.45,.073)
    box(gilt,s*.317,h*.5+.19,.425,.017,h-1.62,.018,.006)
    box(jade,s*.5,h*.5+.14,.01,.083,h-1.23,.26)
    for(let i=0;i<3;i++){
      box(bronze,s*.521,1.13+i*(h-1.8)*.4,0,.084,.091,.55)
    }
    // Ruyi spiral returning into the stepped roof.
    const arc=new T.CatmullRomCurve3([[.22,.02],[.39,.03],[.58,.15],[.84,.29],[.96,.49],[.955,.62],[.874,.69],[.764,.65],[.742,.55],[.805,.505],[.857,.53]]
      .map(([x,y])=>new T.Vector3(s*x,h-.42+y,0)))
    place(new T.TubeGeometry(arc,24,.062,7,false),bronze)
    relief(bronze,[[.3,-.37],[.68,-.22],[.97,.06],[.91,.003],[.68,.005],[.59,.088],[.58,.31],[.42,.18],[.38,.06]].map(([x,y])=>[s*x,h+y]),-.21,.37)
    for(const y of [.57,h-.54]){
      place(new T.TorusGeometry(.141,.024,6,18),gilt,s*.715,y,.091,0,PI/2)
    }
  }
  band(gilt,h-.58,1.28,.088,.99)
  band(bronze,h-.31,1.44,.48,1.02)
  band(jade,h-.034,1.22,.068,.94)
  band(gilt,h+.015,1.12,.06,.88)
  // Symmetric taotie mask. Gilt brows and fangs are separate castings, the
  // eyes carry the same elemental colour as the inscription and rising plume.
  for(const s of [-1,1]){
    const face=(c,xy,z,d,lit)=>relief(c,xy.map(([x,y])=>[s*x,h-.31+y]),z,d,lit)
    face(slate,[[.06,.06],[.29,.16],[.54,.14],[.5,-.085],[.32,-.195],[.119,-.165]],.507,.024)
    face(gilt,[[.025,.075],[.18,.18],[.36,.135],[.646,.23],[.56,.077],[.321,.051],[.12,.12]],.555,.056)
    face(bronze,[[.1,.032],[.35,-.014],[.54,.042],[.46,-.135],[.33,-.197],[.145,-.156]],.543,.045)
    face(ink,[[.121,.035],[.224,.058],[.366,.04],[.235,-.048],[.167,-.03]],.588,.022,true)
    face(gilt,[[.16,-.12],[.27,-.137],[.248,-.24]],.577,.034)
    box(jade,s*.48,.633,.537,.246,.218,.056)
    place(new T.BoxGeometry(.13,.13,.032),gilt,s*.48,.633,.574,0,0,PI/4)
  }
  box(bronze,0,h-.31,.61,.137,.374,.184,.028)
  place(new T.BoxGeometry(.115,.115,.061),gilt,0,h-.182,.711,0,0,PI/4)
  place(new T.TorusGeometry(.127,.025,7,26),gilt,0,h-.558,.668)
  place(new T.TorusGeometry(.34,.066,7,34),bronze,0,h+.075,0,PI/2)
  place(new T.TorusGeometry(.34,.02,5,34),ink,0,h+.11,0,PI/2,0,0,2,1.2)
}

function chains(cast){
  const loop=new T.TorusGeometry(.081,.022,5,12).scale(1,.69,1)
  const {setFrame,place}=cast
  setFrame()
  const order=[0,1,2,3,4]
  for(let j=0;j<order.length-1;j++){
    const a=order[j],b=order[j+1]
    const from=new T.Vector3(...polar(angles[a],R,elements[a].height-.66))
    const to=new T.Vector3(...polar(angles[b],R,elements[b].height-.66))
    const length=from.distanceTo(to)
    const point=t=>from.clone().lerp(to,t).addScaledVector(new T.Vector3(0,-1,0),1.15*4*t*(1-t))
    const count=Math.ceil((length-1.06)/.135)
    const yaw=-Math.atan2(to.z-from.z,to.x-from.x)
    for(let i=0;i<=count;i++){
      const u=.54/length+(i/count)*(1-1.08/length)
      const p=point(u),q=point(u+.001)
      const tilt=Math.asin((q.y-p.y)/p.distanceTo(q))
      place(loop,i%6?bronze:gilt,p.x,p.y,p.z,(i%2)*1.33,yaw,tilt)
    }
  }
}

const script='乾坤玄黄宇宙洪荒日月盈昃辰宿列张天枢天璇天玑天权玉衡开阳摇光星河万古'
const brush='"STKaiti","KaiTi","Kaiti SC",serif'
function etching(ctx){
  ctx.strokeStyle=ctx.fillStyle='#fff'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.lineJoin='round'
  return {
    ring(x,y,r,width=2){
      ctx.lineWidth=width
      ctx.beginPath()
      ctx.arc(x,y,r,0,tau)
      ctx.stroke()
    },
    line(width,...pts){
      ctx.lineWidth=width
      ctx.beginPath()
      ctx.moveTo(pts[0],pts[1])
      for(let i=2;i<pts.length;i+=2)ctx.lineTo(pts[i],pts[i+1])
      ctx.stroke()
    }
  }
}
function diagram(){
  return texture(1536,c=>{
    const {ring,line}=etching(c)
    c.scale(1.5,1.5)
    c.translate(512,512)
    const orbit=(n,draw)=>{
      c.save()
      for(let i=0;i<n;i++){
        draw(i)
        c.rotate(tau/n)
      }
      c.restore()
    }
    for(const r of [48,54,124,131,164,188,200,276,282,292,321,343,355,414,424,439,447])
      ring(0,0,r,r%2?4:1.72)
    orbit(16,i=>{
      line(2,-10,-57,0,-114,10,-57)
      line(1,0,-63,0,-89)
      ring(0,-144,4)
      if(i%2)line(2,0,-149,0,-178)
    })
    // Three engraved lines to each gate: split yin, continuous yang.
    orbit(8,i=>{
      for(let j=0;j<3;j++){
        const y=-219-j*16
        if(i>>j&1)c.fillRect(-49,y,98,9)
        else for(const x of [-49,8])c.fillRect(x,y,41,9)
      }
      line(2,-112,-263,-74,-180,-37,-162)
      line(1,112,-263,74,-180,37,-162)
      ring(0,-192,6)
      line(4,-7,-330,0,-340,7,-330,0,-320,-7,-330)
    })
    orbit(128,i=>c.fillRect(-1,-319,i%4===0?3:1.5,i%4===0?24:12))
    c.font='40px '+brush
    orbit(script.length,i=>c.fillText(script[i],0,-384))
    orbit(96,i=>{
      line(2,-10,-431,0,-424,10,-431,10,-444,-10,-444,-10,-435,4,-435)
      if(!(i%4)){
        line(2,-33,-449,0,-474,33,-449)
        ring(0,-456,4)
      }
    })
  })
}
function seal(name){
  return texture(192,c=>{
    const {ring,line}=etching(c)
    c.translate(96,192)
    c.font='bold 151px '+brush
    c.fillText(name,0,0)
    for(let i=0;i<2;i++){
      line(4,-88,72,-88,128,-56,128,-56,105,-72,105,-72,114)
      line(4,88,72,88,128,56,128,56,105,72,105,72,114)
      line(5,-42,100,0,145,42,100,0,118,-42,100)
      ring(0,142,27,3)
      line(4,0,130,0,187)
      c.rotate(PI)
    }
  },384)
}
function runeStrip(){
  return texture(2048,c=>{
    const {line,ring}=etching(c)
    c.font='55px '+brush
    for(let i=0;i<32;i++){
      const x=i*64
      c.fillText(script[i],x+32,64)
      line(2,x+5,24,x+32,14,x+59,24)
      line(2,x+5,104,x+32,114,x+59,104)
      ring(x+32,10,5)
      ring(x+32,118,5)
    }
    for(const y of [8,25,103,120])line(y===8||y===120?3:1,0,y,2048,y)
  },128)
}

function ground(root){
  const map=diagram()
  const horizontal=(mat,w,y,x=0,z=0)=>{
    const object=mesh(root,new T.PlaneGeometry(w,w),mat,x,y,z)
    object.rotation.x=-PI/2
    return object
  }
  const shadowMap=texture(128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#000')
    g.addColorStop(.5,'rgba(0,0,0,.7)')
    g.addColorStop(1,'rgba(0,0,0,0)')
    c.fillStyle=g
    c.fillRect(0,0,128,128)
  })
  const shadow=new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,opacity:.78})
  horizontal(shadow,3.6,.004)
  for(const a of angles)horizontal(shadow,3.45,-.133,R*sin(a),R*cos(a))
  const dark=horizontal(new T.MeshBasicMaterial({map,color:0x130d0a,transparent:true,depthWrite:false}),10.24,.008)
  dark.rotation.z=.006
  const plate=horizontal(lightMat(map,0xffbc52),10.24,.012)
  plate.renderOrder=1
  const strip=runeStrip()
  const bands=Array.from({length:3},(_,i)=>{
    const r=2.05+i*1.1
    const mat=lightMat(strip,i===1?0xb1eeff:0xffc268)
    mat.forceSinglePass=true
    return mesh(root,new T.CylinderGeometry(r,r,r*.31,96,1,true),mat)
  })
  const wheel=horizontal(lightMat(map,0xffd68a),7.15,.025)
  return (t,p)=>{
    const lift=smooth(p,.54,.92)
    plate.material.opacity=.29+.065*sin(3*t)+1.6*smooth(p,.25,.8)
    wheel.visible=p>.36
    wheel.rotation.z=.09*t+p*p*6
    wheel.position.y=.025+lift*lift*6
    wheel.material.opacity=smooth(p,.36,.62)*.53
    bands.forEach((band,i)=>{
      const q=smooth(p,.32+i*.075,.96+i*.035)
      band.visible=q>.001
      band.position.y=.24+q*q*(9.1-i*1.36)
      band.rotation.y=(i%2?-1:1)*(.22*t+q*6.5)
      band.scale.y=smooth(q,0,.21)
      band.material.opacity=.52*smooth(q,0,.16)
    })
  }
}

// The filaments lie on a live 3-D ribbon. Only the fine strands and diffracted
// light within it use UV space, so a camera move reveals the full depth.
function ether(ink,fragment){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{clock:{value:0},amount:{value:0},dye:{value:new T.Color(ink)}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=vec2(uv.x,1.-uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float clock, amount;
      uniform vec3 dye;
    `+fragment
  })
}

const silk=`
  void main(){
    float u=st.y;
    float x=st.x*2.-1.;
    float front=1.-smoothstep(amount*1.12-.12,amount*1.12,u);
    float wave=sin(u*14.-clock*3.1)*.24;
    float knot=cos(u*19.-clock*4.)*.15;
    float d=abs(x-wave);
    float core=exp(-d*70.)+.38*exp(-d*18.);
    float thread=exp(-abs(x+knot+wave)*88.);
    float foam=sin(x*82.+u*23.+sin(19.*u-clock*2.)*14.);
    float mist=exp(-x*x*5.)*(.14+.07*foam);
    float pulse=pow(.5+.5*cos(u*41.-clock*12.),6.);
    vec3 light=dye*(core+thread*.71+mist)+vec3(.74,.54,.3)*core*pulse;
    gl_FragColor=vec4(light*1.62,front*(.55+.45*amount));
  }`

const pillar=`
  void main(){
    float y=1.-st.y;
    float u=st.x*6.2831853;
    float flow=clock*1.3-y*10.;
    float phase=u+sin(3.*u+flow)*.038+sin(flow*1.62)*.018;
    float smoke=.5+.5*cos(phase*7.+flow*.61+cos(phase*5.-y*4.-clock));
    float fine=pow(.5+.5*cos(phase*49.+sin(u*40.+clock)*1.7),10.);
    float flare=pow(.5+.5*cos(phase*13.-clock),18.);
    float strands=fine*.27+flare*.78;
    float density=.055+smoke*.19+strands;
    float fade=exp(-y*3.6)*(1.-smoothstep(.7,1.,y));
    gl_FragColor=vec4(dye*density+.15*flare*flare,amount*fade);
  }`

function awaken(root,i){
  const {height:h,name,ink}=elements[i],a=angles[i]
  const glyph=mesh(root,new T.PlaneGeometry(.605,h-1.61),lightMat(seal(name),ink),...polar(a,R-.431,h*.5+.04))
  glyph.rotation.y=a+PI
  const orb=mesh(root,new T.OctahedronGeometry(.157),new T.MeshBasicMaterial({color:new T.Color(ink).multiplyScalar(2.45)}),...polar(a,R,h+.23))
  orb.scale.y=1.55
  const fire=glow(root,ink,2.2,1,...polar(a,R,h+.23))
  const column=mesh(root,new T.CylinderGeometry(.29,.39,5,48,1,true),ether(ink,pillar),...polar(a,R,h+2.48))
  const divisions=64
  const ribbon=mesh(root,new T.PlaneGeometry(1,1,1,divisions),ether(ink,silk))
  ribbon.frustumCulled=false
  const vertices=ribbon.geometry.attributes.position
  vertices.setUsage(T.DynamicDrawUsage)
  return (t,p)=>{
    const phase=t*2.55+i
    const on=smooth(p,.06+.035*i,.25+.035*i)
    const flow=smooth(p,.17+.044*i,.47+.044*i)
    const lift=smooth(p,.6,.93)
    const flicker=.8+.2*sin(phase)
    glyph.material.opacity=.47+.18*flicker+on*1.56
    orb.rotation.y=t*1.4
    orb.position.y=fire.position.y=h+.25+on*.32+.081*sin(phase)
    fire.scale.setScalar(1.5+on*2.4)
    fire.material.opacity=.45+flicker*on
    column.material.uniforms.clock.value=t+i
    column.material.uniforms.amount.value=.17+on*1.24
    ribbon.visible=flow>.001
    if(!ribbon.visible)return
    ribbon.material.uniforms.clock.value=t+i*2
    ribbon.material.uniforms.amount.value=flow
    for(let j=0;j<=divisions;j++){
      const u=j/divisions, arch=sin(PI*u)
      const theta=a+u*u*(1.1+p*1.9)+.076*arch*sin(phase+u*7)
      const r=mix(R,.94,u)
      const y=mix(orb.position.y,.097+lift*9,u)+arch*(1.32+.25*sin(phase+u*7))
      const width=.28+.58*arch
      const twist=u*7-t*.94
      const side=width*cos(twist),up=width*sin(twist)
      for(let k=0;k<=1;k++){
        const dir=k*2-1
        vertices.setXYZ(j*2+k,sin(theta)*r+dir*side*cos(theta),y+dir*up,cos(theta)*r-dir*side*sin(theta))
      }
    }
    vertices.needsUpdate=true
  }
}

function ignition(root){
  const column=mesh(root,new T.CylinderGeometry(1.51,1.92,29,96,1,true),ether(0xffcb6b,pillar),0,14.49,0)
  const flame=glow(root,0xffae45,9,0,0,.54,0)
  const flash=glow(root,0xffe3b4,17,0,0,2.1,0)
  const lamp=new T.PointLight(0xffb957,0,9,1.6)
  lamp.position.set(.74,1.5,1)
  root.add(lamp)
  const sparks=1500
  const g=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(3*sparks),3).setUsage(T.DynamicDrawUsage)
  const hues=new T.BufferAttribute(new Float32Array(3*sparks),3)
  const motes=Array.from({length:sparks},(_,i)=>{
    const element=i%5
    const color=new T.Color(i%3===1?0xffce78:elements[element].ink)
    hues.setXYZ(i,color.r,color.g,color.b)
    return {element,a:rand(i+800)*tau,r:rand(i+321)*3.72,v:.18+rand(i+511)*.37,start:rand(4*i)}
  })
  g.setAttribute('position',positions)
  g.setAttribute('color',hues)
  const points=new T.Points(g,new T.PointsMaterial({
    vertexColors:true,size:.048,map:flame.material.map,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  points.frustumCulled=false
  root.add(points)
  return (t,p)=>{
    const gather=smooth(p,.12,.62),lift=smooth(p,.57,.9)
    const final=smooth(p,.78,.98)
    lamp.intensity=.71+gather*4+lift*7
    lamp.position.y=1.5+lift*2
    flame.material.opacity=.12+gather*.41+lift*.47
    flash.material.opacity=final*2.57
    flash.position.y=2.1+lift*3
    column.visible=lift>.001
    column.scale.y=.01+lift*.99
    column.position.y=14.49*column.scale.y
    column.rotation.y=.17*t
    column.material.uniforms.clock.value=t
    column.material.uniforms.amount.value=lift*.72+final*2.5
    points.material.opacity=.44+gather*.62
    for(let i=0;i<sparks;i++){
      const {a,r,v,start,element}=motes[i]
      const u=(start+t*v*.47+lift*.72)%1
      const angle=a+t*v+u*2.56+lift*2
      if(i%3){
        const radius=(r+.47)*(1-u*.45)
        positions.setXYZ(i,sin(angle)*radius,u*(.52+gather*1.15+lift*11),cos(angle)*radius)
      }else{
        const b=angles[element],d=u*.11*(1+r)
        positions.setXYZ(i,R*sin(b)+d*cos(angle),elements[element].height+u*(1+gather*3.8),R*cos(b)+d*sin(angle))
      }
    }
    positions.needsUpdate=true
  }
}

// Small paper lanterns over the pass trace the wind across the valley.
// The lowest row starts below the rim, then clears it during the camera push.
function lanterns(root) {
  const count=63
  const profile=[[.26,-.58],[.31,-.53],[.43,-.13],[.46,.38],[.36,.55],[.001,.57]]
  const shell=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),12)
  const shade=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying vec2 v;
      void main(){
        v=vec2(uv.x,position.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      void main(){
        float ribs=.79+.21*smoothstep(0.,.17,abs(fract(12.*v.x)-.5));
        float flame=exp(-6.*abs(v.y+.35));
        vec3 paper=mix(vec3(.49,.036,.005),vec3(6.4,2.82,.42),flame);
        float rim=1.-.68*smoothstep(.52,.56,abs(v.y));
        gl_FragColor=vec4(paper*ribs*rim,1.);
      }`
  })
  const objects=new T.InstancedMesh(shell,shade,count)
  const halo=texture(64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'#ffe198')
    g.addColorStop(.18,'#ff943885')
    g.addColorStop(.52,'#fd6d1517')
    g.addColorStop(1,'#ff5e0000')
    c.fillStyle=g
    c.fillRect(0,0,64,64)
  })
  const light=new T.InstancedMesh(new T.PlaneGeometry(5,5),lightMat(halo,0xffb052,.96),count)
  objects.frustumCulled=light.frustumCulled=false
  root.add(objects,light)
  const pivot=new T.Object3D()
  const seeds=Array.from({length:count},(_,i)=>{
    const r=rand(i+123)
    const a=(i%2?-1:1)*(.22+.99*rand(i+245))
    return {x:sin(a)*(22+53*r),y:rand(i+447)*(6+r*14)-6,z:-cos(a)*(22+53*r),
      size:.19+.33*rand(i+87)**2,rate:.46+.72*rand(i+71)}
  })
  return t=>{
    seeds.forEach(({x,y,z,size,rate},i)=>{
      pivot.position.set(x+.59*t+sin(t*.48+i),y+t*rate,z+.72*sin(t*.61+i))
      pivot.rotation.set(.09*cos(i+t),i+t*.19,.13*sin(i+t*.84)-.14)
      pivot.scale.setScalar(size)
      pivot.updateMatrix()
      objects.setMatrixAt(i,pivot.matrix)
      pivot.position.y-=.33*size
      pivot.rotation.set(0,0,0)
      pivot.updateMatrix()
      light.setMatrixAt(i,pivot.matrix)
    })
    objects.instanceMatrix.needsUpdate=light.instanceMatrix.needsUpdate=true
  }
}

export function createAltar(parentGroup){
  const root=new T.Group()
  root.name='五色祭坛'
  parentGroup.add(root)
  const cast=foundry(root)
  masonry(cast)
  elements.forEach(({height,ink},i)=>{
    cast.setFrame(angles[i],R,-.15)
    tablet(cast,height,ink)
  })
  chains(cast)
  cast.finish()
  const animate=[ground(root),...elements.map((_,i)=>awaken(root,i)),ignition(root),lanterns(root)]
  const update=(t,p=Math.min(t/10,1))=>{for(const tick of animate)tick(t,p)}
  update(0,0)
  return update
}
