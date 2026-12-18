import * as T from 'three'
import { NOVA_DURATION, HEAL_DURATION, NOVA_RADIUS } from './arts.js'
import { mesh, lightMat } from './scenery.js'

const { sin, cos, PI } = Math
const { smoothstep } = T.MathUtils
const colours = { elixir: 0x29ffd1, magnet: 0xbc67ff, power: 0xff491b }
const gold=0xffb340, gilt=0xffefaa, antique=0xa34514

// Collapse all facets, fillets and inlays into one draw per talisman.
// The fourth channel holds the internal light of the jade or hot metal.
function carve(type) {
  const vertices=[], normals=[], tints=[]
  const tint = new T.Color()
  function add(g,hex,light=.15) {
    const {position:p,normal:n}=g.attributes
    tint.setHex(hex)
    for(let j=0;j<(g.index?.count??p.count);j++) {
      const i=g.index?g.index.getX(j):j
      vertices.push(p.getX(i),p.getY(i),p.getZ(i))
      normals.push(n.getX(i),n.getY(i),n.getZ(i))
      tints.push(tint.r,tint.g,tint.b,light)
    }
  }
  const lathe=(profile,col,light)=>add(new T.LatheGeometry(profile.map(xy=>new T.Vector2(...xy)),40),col,light)
  function strand(path,r,col,light) {
    const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)))
    add(new T.TubeGeometry(curve,18,r,6),col,light)
  }
  function gem(x,y,z,w,h,col,light) {
    add(new T.OctahedronGeometry().scale(w,h,w).translate(x,y,z),col,light)
  }

  if(type==='elixir') {
    // A fluted kingfisher-glaze flask, foot ring, stopper and petal cage.
    lathe([[0,-.4],[.19,-.39],[.287,-.28],[.33,-.13],[.32,-.01],
      [.285,.07],[.145,.19],[.106,.25],[.12,.38],[0,.38]],0x00bc89,.53)
    lathe([[0,-.46],[.208,-.46],[.233,-.42],[.19,-.37],[0,-.37]],gold)
    lathe([[.11,.221],[.161,.234],[.16,.267],[.114,.29],[.123,.34],[.177,.35],
      [.18,.394],[.135,.407],[0,.409]],gold,.31)
    lathe([[0,.4],[.117,.4],[.084,.473],[0,.49]],antique)
    gem(0,.493,0,.091,.12,0x9bffdc,1.6)
    for(let i=0;i<10;i++) {
      const a=PI*i/5
      for(const side of [-1,1]) {
        const pts=[[.199,-.394,0],[.303,-.263,.23],[.328,-.18,.156],[.342,-.065,0]]
        strand(pts.map(([r,h,k])=>[r*sin(a+k*side),h,r*cos(a+k*side)]),.009,gold,.38)
      }
      gem(.342*sin(a),-.066,.342*cos(a),.019,.046,gilt,1.5)
    }
    for(const side of [-1,1])strand([[side*.11,.32,0],[side*.235,.258,0],[side*.25,.16,0],[side*.176,.17,0]],.025,gold)
  } else if(type==='magnet') {
    // Two opposing comma-shaped jade pieces encircle a levitating star.
    for(const side of [-1,1]) {
      const pos=[],indices=[],rim=[]
      for(let i=0;i<=36;i++) {
        const u=i/36, a=3.67*u
        const w=.17*(1-.92*u)*Math.min(1,Math.sqrt(u*6))
        const x=side*.366*sin(a), y=side*.366*cos(a)
        rim.push([x,y,w*.81])
        for(let j=0;j<=12;j++) {
          const b=PI*j/6, r=.366+w*cos(b)
          pos.push(side*r*sin(a),side*r*cos(a),.79*w*sin(b))
          if(i&&j) {
            const k=pos.length/3-1
            indices.push(k-14,k-1,k,k,k-13,k-14)
          }
        }
      }
      const jade=new T.BufferGeometry()
      jade.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      jade.setIndex(indices)
      jade.computeVertexNormals()
      add(jade,side>0?0xb428ff:0x5631fd,.68)
      strand(rim,.011,gold,.86)
      gem(.217*side,.307*side,.111,.057,.079,gilt,1.45)
    }
    gem(0,0,0,.11,.236,0xffcbff,2.4)
    gem(0,0,0,.18,.058,gilt,1.65)
  } else {
    // Diamond ground blade, heated fuller, paired raised quillons.
    gem(0,.14,0,.119,.57,0xff3213,1.06)
    gem(0,.14,0,.049,.526,gilt,1.7)
    lathe([[0,-.626],[.043,-.61],[.048,-.32],[.08,-.257],[0,-.25]],antique)
    for(let i=0;i<6;i++){
      const y=-.586+.042*i
      lathe([[.045,y],[.055,y+.009],[.045,y+.021]],gold)
    }
    for(const side of [-1,1]) {
      add(new T.OctahedronGeometry().scale(.031,.378,.04).rotateZ(side*.23)
        .translate(side*.109,.229,0),gold,.92)
      strand([[0,-.26,0],[.157*side,-.195,0],[.298*side,-.23,0],[.36*side,-.134,0],
        [.291*side,-.074,0],[.235*side,-.12,0]],.035,gold,.49)
      strand([[.137*side,-.19,0],[.258*side,-.096,0],[.265*side,.105,0],[.208*side,.224,0]],
        .016,0xff5618,1.35)
    }
    gem(0,-.242,0,.153,.159,gold,.6)
    gem(0,-.242,.107,.074,.094,0xff1809,1.57)
    gem(0,-.611,0,.083,.092,gold,.7)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('inlay',new T.Float32BufferAttribute(tints,4))
  return g
}

const radiant = { transparent:true, depthWrite:false, blending:T.AdditiveBlending }
const pieces = new Map()
function piece(type){
  if(!pieces.has(type)) pieces.set(type,carve(type))
  return pieces.get(type)
}

export function createRelic(type) {
  const root=new T.Group()
  const time={value:0}
  const cast=mesh(root,piece(type),new T.ShaderMaterial({
    side:T.DoubleSide, uniforms:{time},
    vertexShader:`
      attribute vec4 inlay;
      varying vec4 enamel;
      varying vec3 n;
      varying float h;
      void main(){
        n=normalMatrix*normal;
        enamel=inlay;
        h=position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 enamel;
      varying vec3 n;
      varying float h;
      uniform float time;
      void main(){
        vec3 N=n/max(length(n),.0001);
        float edge=1.-min(1.,abs(N.z));
        float key=max(0.,dot(N,vec3(-.48,.73,.48)));
        float shine=max(.0001,dot(N,vec3(-.32,.42,.85)));
        float flow=sin(7.*h-time*3.);
        vec3 c=enamel.rgb*(.16+enamel.a*(.88+.22*flow)+key*.94+edge*edge*1.28);
        gl_FragColor=vec4(c+pow(shine,24.)*vec3(1.76,1.59,1.32),1.);
      }`
  }))
  const mist=mesh(root,new T.PlaneGeometry(3.5,3.5),new T.ShaderMaterial({
    ...radiant,uniforms:{time,tint:{value:new T.Color(colours[type])}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform vec3 tint;
      uniform float time;
      void main(){
        float r=length(st);
        float a=atan(st.y,st.x+.00001);
        float thread=abs(r-.302-.049*sin(3.*a+time*2.));
        float core=exp(-r*5.4);
        float spike=exp(-abs(st.y)*65.-abs(st.x)*3.);
        float halo=.42*exp(-thread*124.)*(.57+.43*sin(a*5.-time*4.));
        float star=abs(sin(7.*a+time+r*3.));
        float glints=exp(-88.*star-24.*abs(r-.387));
        gl_FragColor=vec4(tint*(core*2.4+spike+halo)+glints*1.92,1.-smoothstep(.62,1.,r));
      }`
  }),0,0,-.33)
  root.name={elixir:'神泉',magnet:'聚星玉',power:'斗字诀'}[type]
  return {root,update(t){
    time.value=t
    cast.position.y=mist.position.y=.081*sin(t*2.8)
    cast.rotation.set(.15+.08*cos(t*2),.43*sin(t*2),type==='magnet'?t*2.6:(type==='power'?.41:0)+.12*sin(t*3))
  }}
}

function repeat(g,count){
  const batch=new T.InstancedBufferGeometry()
  for(const [name,attr] of Object.entries(g.attributes))batch.setAttribute(name,attr)
  batch.setIndex(g.index)
  batch.instanceCount=count
  return batch
}

// Two staggered ranks rise clear of the traveller before arcing downrange.
// Both the steel and the long silk trails sample the same flight curve.
const flight=`
  uniform float age,reach;
  vec3 course(float id,float t) {
    float rank=step(16.,id);
    float a=(mod(id,16.)/15.-.5)*3.92 + rank*.102;
    float lift=smoothstep(-.06,.26,t);
    float away=clamp((t-.17)/.65,0.,1.);
    float r=.97+(2.42+rank*1.25)*lift + sin(away*3.14159)*3.8;
    a+=.22*sin(4.*t+rank*3.)+.15*cos(id*3.4)*away;
    vec2 xy=vec2(sin(a),cos(a))*r*vec2(1.18,.91);
    xy.y+=.29*lift-.8*(1.-lift);
    return vec3(xy,-.4-t*2.1-reach*away*away);
  }
  float clock(float id){
    return age-.218*step(16.,id)-.09*abs(sin(id*8.));
  }
  vec3 safeUnit(vec3 v){return v/max(length(v),.00001);}
  vec3 tangent(float id,float t){
    return safeUnit(course(id,t+.004)-course(id,t-.004));
  }
`

function swords(craft,runes){
  const root=new T.Group()
  root.name='万剑归宗'
  craft.add(root)
  const uniforms={age:{value:0},reach:{value:NOVA_RADIUS}}
  const blades=mesh(root,repeat(piece('power'),32),new T.ShaderMaterial({
    ...radiant,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:flight+`
      attribute vec4 inlay;
      varying vec3 hue;
      varying float gain;
      void main(){
        float id=float(gl_InstanceID),t=clock(id);
        vec3 loc=course(id,t),axis=tangent(id,t);
        vec3 b=safeUnit(cross(axis,vec3(0.,.09,1.)));
        vec3 c=cross(axis,b);
        float turn=t*6.+id;
        vec3 wing=b*cos(turn)+c*sin(turn);
        float stretch=smoothstep(.14,.68,t);
        float size=smoothstep(-.04,.13,t);
        loc+=size*(position.y*axis*(1.55+4.3*stretch)+
          .59*(position.x*wing+position.z*cross(wing,axis)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(loc,1.);
        hue=mix(vec3(.94,.41,.042),vec3(1.8,1.45,.77),inlay.g);
        gain=size*(1.-smoothstep(.61,.82,t));
      }`,
    fragmentShader:`
      varying vec3 hue;
      varying float gain;
      void main(){gl_FragColor=vec4(hue,gain);}
    `
  }))
  const silk=mesh(root,repeat(new T.PlaneGeometry(1,1,1,32),32),new T.ShaderMaterial({
    ...radiant,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:flight+`
      centroid varying vec3 stroke;
      void main(){
        float id=float(gl_InstanceID),t=clock(id);
        float v=uv.y, u=uv.x*2.-1.;
        float sampleT=t-v*.31;
        vec3 p=course(id,sampleT);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        vec3 axis=mat3(modelViewMatrix)*tangent(id,sampleT);
        vec2 wing=safeUnit(cross(axis,eye.xyz)).xy;
        float s=smoothstep(-.02,.13,sampleT)*(1.-smoothstep(.61,.82,t));
        eye.xy+=wing*u*(.24+.39*v);
        gl_Position=projectionMatrix*eye;
        stroke=vec3(u,v,s);
      }`,
    fragmentShader:`
      centroid varying vec3 stroke;
      void main(){
        float a=abs(stroke.x),v=clamp(stroke.y,0.,1.);
        float line=exp(-a*29.)+.23*exp(-a*4.);
        float wing=exp(-abs(a-.36-.21*sin(v*9.))*74.)*.35;
        vec3 tint=mix(vec3(1.9,.96,.26),vec3(1.,.16,.021),v);
        gl_FragColor=vec4(tint*(line+wing),stroke.z*(1.-v)*(1.-v));
      }`
  }))
  blades.frustumCulled=silk.frustumCulled=false
  const seal=mesh(root,new T.PlaneGeometry(1,1),lightMat(runes,0xffbc4d),0,.21,-1.9)
  return sim=>{
    root.visible=sim.nova>0
    if(!root.visible)return
    const t=uniforms.age.value=NOVA_DURATION-sim.nova
    seal.visible=!!runes&&!sim.shield
    seal.scale.setScalar(3+7*smoothstep(t,0,.66))
    seal.rotation.z=t*1.84
    seal.material.opacity=.72*smoothstep(t,0,.12)*(1-smoothstep(t,.22,.81))
  }
}

// Two whorls of individually folded petals unfurl from under the tripod.
function lotus(craft) {
  const uniforms={time:{value:0},open:{value:0},fade:{value:0}}
  const flower=mesh(craft,repeat(new T.PlaneGeometry(1,1,14,20),20),new T.ShaderMaterial({
    ...radiant,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float time,open;
      centroid varying vec3 st;
      void main(){
        float id=float(gl_InstanceID);
        float outer=step(10.,id);
        float a=(id+outer*.5)*.62831853+.41*time;
        float u=uv.x*2.-1., v=uv.y;
        float blade=sin(v*3.14159);
        float width=(.36+.24*outer)*blade*(1.31-.68*v);
        float wave=.064*sin(time*3.2+id)*v;
        float r=.28+v*(.54+open*(.34+.58*outer))-.12*blade*u*u;
        float h=-1.32+v*(1.4-.68*outer-open*.47)-.183*blade+.14*blade*u*u+wave;
        vec2 p=vec2(cos(a),sin(a))*r+vec2(-sin(a),cos(a))*u*width;
        st=vec3(u,v,outer);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,h,p.y,1.);
      }`,
    fragmentShader:`
      uniform float fade;
      centroid varying vec3 st;
      void main(){
        float x=abs(st.x),h=clamp(st.y,0.,1.);
        float edge=exp(-abs(x-1.)*26.)+.47*exp(-x*34.);
        float ribs=abs(sin(19.*x+5.*h));
        float silk=.16+.13*x+.22*h+.16*exp(-ribs*5.);
        vec3 tint=mix(vec3(.027,.51,.24),vec3(.089,1.14,.79),h);
        vec3 gold=vec3(1.63,1.28,.54)*smoothstep(.68,1.,h);
        gl_FragColor=vec4(tint*silk+(tint+gold)*edge,fade*(.31+.46*st.z));
      }`
  }))
  flower.name='者字秘 · 青莲'
  flower.frustumCulled=false
  return sim=>{
    flower.visible=sim.heal>0
    if(!flower.visible)return
    const t=uniforms.time.value=HEAL_DURATION-sim.heal
    uniforms.open.value=smoothstep(t,0,.72)
    uniforms.fade.value=smoothstep(t,0,.28)*smoothstep(sim.heal,0,.8)
  }
}

// Each active art leaves its own wake. Violet cords draw inward from space,
// vermilion sparks trail the ears of the vessel and green fireflies ascend.
function currents(craft){
  const uniforms={ time:{value:0}, gains:{value:new T.Vector3()} }
  const ribbons=mesh(craft,repeat(new T.PlaneGeometry(1,1,1,12),144),new T.ShaderMaterial({
    ...radiant,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float time;
      uniform vec3 gains;
      centroid varying vec3 energy;
      centroid varying vec2 st;
      void main(){
        float id=float(gl_InstanceID);
        float seed=fract(id*.754877);
        float progress=fract(time*(.66+.32*seed)+fract(id*3.32472));
        float u=progress-uv.y*(.025+.122*seed);
        float side=mod(id,2.)*2.-1.;
        float a=6.283*seed+u*1.89+time*.48;
        vec3 p;
        if(id<48.){
          p=vec3(cos(a),0.,sin(a))*(1.28+u*.72);
          p.y=-1.19+3.67*u;
          energy=vec3(.094,1.67,.95)*gains.x;
        }else if(id<96.){
          p=vec3(side*(.91+.22*sin(a*2.5)),.2+.32*cos(a)-u*.27,3.*u);
          energy=vec3(1.88,.25,.026)*gains.y;
        }else{
          p=vec3(cos(a),sin(a)*.63,0.)*(.56+4.8*(1.-u));
          p.z=-4.6*(1.-u);
          energy=vec3(.69,.21,1.99)*gains.z;
        }
        energy*=sin(progress*3.14159)*(.34+.65*seed);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        st=vec2(uv.x*2.-1.,uv.y);
        eye.xy+=vec2(cos(a),sin(a))*st.x*(.036+.04*seed);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      centroid varying vec3 energy;
      centroid varying vec2 st;
      void main(){
        float x=abs(st.x);
        float glint=exp(-x*x*9.-abs(st.y-.09)*18.);
        float ray=exp(-x*6.)*(1.-clamp(st.y,0.,1.));
        gl_FragColor=vec4(energy,glint+ray*.48);
      }`
  }))
  ribbons.name='流萤灵息'
  ribbons.frustumCulled=false
  return sim=>{
    ribbons.visible=sim.heal>0 || sim.power>0 || sim.magnet>0
    if(!ribbons.visible)return
    uniforms.time.value=sim.t
    uniforms.gains.value.set(smoothstep(sim.heal||0,0,.52),smoothstep(sim.power||0,0,.52),
      smoothstep(sim.magnet||0,0,.52))
  }
}

export function createArts(craft,runes) {
  const volley=swords(craft,runes), bloom=lotus(craft), wisps=currents(craft)
  return sim=>{
    volley(sim)
    bloom(sim)
    wisps(sim)
  }
}
