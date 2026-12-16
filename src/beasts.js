import * as THREE from 'three'

const { PI, cos, sin, abs } = Math
const TAU = 2 * PI
const lerp = THREE.MathUtils.lerp
const V = ([x,y,z]) => new THREE.Vector3(x,y,z)
const arc = (a,r,z,w) => [r*cos(a), r*sin(a), z, w]
const curve = path => new THREE.CatmullRomCurve3(path.map(V))

// Tileable noise at five scales. Red is smooth smoke, green and blue add
// smaller eddies and hammered metal grain. One texture shared by the pool.
function cloudMap() {
  let state = 314159
  const rand = () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const map = new Uint8Array(256 * 256 * 4)
  const data = new Float32Array(256 * 256)
  const smooth = x => x*x*(3-2*x)
  for (let n = 8; n <= 128; n *= 2) {
    const grid = Float32Array.from({ length:n*n }, rand)
    const at = (x,y) => grid[(x % n) + (y % n)*n]
    for (let i = 0; i < data.length; i++) {
      const x = (i%256)*n/256, y = (i>>8)*n/256, u = x|0, v = y|0
      const a = smooth(x-u), b = smooth(y-v)
      const value = lerp(lerp(at(u,v),at(u+1,v),a),lerp(at(u,v+1),at(u+1,v+1),a),b)
      data[i] += value * 4.1/n
      map[i*4] = data[i]*255
      if (n === 32) map[i*4+1] = value*255
      map[i*4+2] = value*255
      map[i*4+3] = 255
    }
  }
  const texture = new THREE.DataTexture(map,256,256)
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

// All appendages receive the same pose on the GPU. The longitudinal
// coordinate lets strokes propagate from shoulder to tip with a phase lag.
const vertexShader = /* glsl */`
  uniform vec3 pose;
  uniform float flap;
  attribute vec3 color;
  attribute vec2 rig;
  varying vec3 tint, eye, norm, local;
  varying vec2 st;
  varying float phase;
  mat2 rotate(float a) { float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
  void main() {
    float t=pose.x, charge=pose.y, strike=pose.z;
    vec3 p=position;
    st=uv;
    phase=rig.y;
    tint=color;
    float u=uv.x, seed=rig.y;
    if (rig.x==1.) { // pinions lagging behind a downstroke
      float w=max(0.,p.x*.32);
      float f=flap-1.24*w-.14*u;
      p.y+=w*w*(1.08*sin(f)+.28*sin(f*2.+1.1)+.21*cos(seed+u*5.+t*5.));
      p.z+=w*w*(.62*cos(f)+.09*sin(seed+u*5.+t*7.))-w*strike*.84;
      p.x-=w*w*(.27*cos(f)+strike*.7);
    } else if (rig.x==2.) { // beard and whiskers
      p.y+=u*u*(.16+.09*charge)*sin(5.1*t-u*6.6+seed);
      p.z+=u*(.22*cos(t*4.-u*6.8+seed)-strike*.76);
      p.x+=u*u*.13*sin(t*3.5-u*6.5+seed*.4);
    } else if (rig.x==3.) { // tapering spine and tail
      float a=clamp((-p.z-.37)*.23,0.,1.);
      p.x+=a*(1.65+.58*charge)*sin(t*3.4-5.7*a);
      p.y+=a*(.82*cos(t*3.1-a*5.)-strike*.63);
    } else if (rig.x==4.) { // coiling tendrils contracting before the attack
      float a=seed+u*5.;
      float r=length(p.xy), weight=smoothstep(.52,2.34,r);
      p.xy=rotate(weight*(.42*sin(t*3.9-a)+.12*cos(t*5.1-a*2.)+charge*.94-strike*1.15))*p.xy;
      p.xy*=1.+weight*(.098*cos(t*3.+seed*5.)-.32*charge+.2*strike);
      p.z+=weight*(.61*cos(a-t*3.3)+1.92*strike-.8*charge);
    } else if (rig.x==5.) { // overlapping lotus blades
      float r=smoothstep(.64,1.55,length(p.xy));
      p.xy*=1.+r*(.068*sin(t*3.4+seed)+.19*charge-.14*strike);
      p.z+=r*(.17*cos(t*3.+seed)-.36*charge+.46*strike);
    } else if (rig.x==6.) { // sparks
      float age=fract(t*(.6+seed*.012)+seed);
      p.xy=rotate(age*(.55+charge)+.12*sin(seed+t*4.))*p.xy*(.53+age*.76);
      p.z+=.39-age*(1.72+strike);
      tint*=sin(age*3.14159);
    }
    local=p;
    norm=normalMatrix*normal;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    eye=-mv.xyz;
    gl_Position=projectionMatrix*mv;
  }
`

const fragmentShader = /* glsl */`
  uniform sampler2D clouds;
  uniform vec3 pose;
  varying vec3 tint, eye, norm, local;
  varying vec2 st;
  varying float phase;
  void main() {
    float t=pose.x, charge=pose.y, strike=pose.z;
    vec3 col;
    float alpha=1.;
    #ifdef ARMOUR
      // Worn lacquer, hot reflected light under the jaw, and a cold grazing rim.
      vec2 grainUV=local.xy*.47+local.zz*vec2(-.25,.39)+st*.14;
      vec3 grit=texture2D(clouds,grainUV).rgb-.5;
      vec3 V=normalize(eye);
      vec3 N=normalize(norm)*(gl_FrontFacing?1.:-1.);
      vec3 face=normalize(cross(dFdx(eye),dFdy(eye)));
      N=normalize(mix(N,face,.22)+grit*.24);
      float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
      vec3 R=reflect(-V,N);
      float sky=max(0.,N.y*.8+N.x*.29+N.z*.38);
      float gold=pow(max(0.,dot(R,normalize(vec3(.74,1.,.68)))),19.);
      float blue=pow(max(0.,dot(R,normalize(vec3(-.9,.55,-.24)))),10.);
      vec3 fire=vec3(1.,.211,.051);
      #ifdef NIGHT
        fire=vec3(.69,.11,1.);
      #endif
      col=tint*(.25+sky*.86+grit.r*.51+grit.g*.34+grit.b*.21);
      col+=vec3(.18,.43,.62)*(.61*blue+fresnel*(.47+.35*N.y));
      col+=vec3(1.,.75,.44)*(tint+.11)*(gold*1.6+.05);
      col+=fire*(.19+.24*charge+.33*strike)*pow(max(0.,-N.y+.21),3.);
    #elif defined(FEATHER)
      float u=st.x, v=st.y;
      vec2 p=vec2(u-phase*.055,t*.035+v*.23);
      vec3 noise=texture2D(clouds,p).rgb;
      float barb=sin(144.*u-17.*abs(v)+5.*noise.r);
      float spine=exp(-27.*abs(v));
      float edge=pow(abs(v),6.);
      vec3 hot=vec3(1.,.19,.027);
      col=tint*(.39+barb*.16+.38*noise.g+.37*noise.r);
      col+=vec3(.25,.47,.69)*.33*max(0.,v)*(.3+noise.g);
      col+=hot*(.16+.38*noise.g+.61*charge+.45*strike)*(edge*.56+spine*1.4);
    #elif defined(PLUME)
      float u=st.x,v=st.y;
      vec2 p=vec2(.56*u+.12*phase-.49*t,.215*v+.17*phase+.035*t);
      vec3 ripple=texture2D(clouds,p*.72).rgb;
      vec3 smoke=texture2D(clouds,p+vec2(.14*ripple.r,.14*ripple.g)).rgb;
      float edge=abs(v+.81*(ripple.r-.5)+.21*(smoke.g-.5));
      float tail=clamp(smoke.r*1.53+.34*smoke.g+.06-u*.79-edge*.34,.0,1.);
      float heart=max(0.,1.-edge);
      alpha=smoothstep(.0,.14,u)*(1.-smoothstep(.77,1.,u))*heart*tail;
      col=(tint*2.28+vec3(.69,.34,.079)*pow(heart,9.))*(.89+charge*.85+strike*.86);
    #elif defined(IRIS)
      vec2 p=st;
      p.x+=.09*sin(t*1.93)+.057*sin(t*5.2);
      float radius=length(p), a=atan(p.y,p.x)*.159155;
      vec3 fibres=texture2D(clouds,vec2(a*7.,radius*.15+.065*t)).rgb;
      float streak=sin(488.*a+fibres.r*9.+radius*7.5);
      p.x*=1.+abs(p.y)*.74;
      float slit=length(p*vec2(5.1+2.*charge,.986));
      float corona=exp(-abs(slit-1.)*3.);
      float gold=exp(-abs(slit-1.)*10.);
      float flicker=fibres.r*1.62+fibres.g*.4+.25*streak;
      col=mix(vec3(.21,.018,.51),vec3(1.6,.039,.23),smoothstep(.3,.88,fibres.r))*flicker;
      col+=vec3(1.8,.155,.028)*corona+vec3(3.,1.6,.51)*gold;
      col*=1.-smoothstep(.59,1.01,radius);
      col*=smoothstep(.91,1.,slit)*(.63+charge*1.21+strike);
      col+=vec3(.65,.094,.28)*exp(-abs(radius-.945)*60.);
      col+=vec3(1.6,.92,.72)*exp(-length((p-vec2(-.31,.48))*vec2(.73,1.))*15.);
    #elif defined(AURA)
      float r=length(st);
      vec2 flow=st*.48+vec2(.06*t,.047*t);
      vec3 wisp=texture2D(clouds,flow).rgb;
      float haze=texture2D(clouds,st*.42+wisp.rg*.08-.087*t).r;
      col=tint*(.65+charge*.82+strike*1.21);
      alpha=pow(max(0.,1.-r),2.)*(.68+haze*haze*2.);
    #else
      col=tint*(1.86+charge*1.9+strike*2.1);
    #endif
    gl_FragColor=vec4(col,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// One draw per surface type on each articulated body part. The per-pool
// template keeps geometry immutable while uniforms belong to each creature.
class Surface {
  positions = []
  colors = []
  rig = []
  uv = []
  indices = []
  vertex(p,c,u,v,motion,phase) {
    this.positions.push(p.x,p.y,p.z)
    this.colors.push(c.r,c.g,c.b)
    this.rig.push(motion,phase)
    this.uv.push(u,v)
    return this.positions.length/3-1
  }
  quad(a,b,c,d) {
    this.indices.push(a,b,d,b,c,d)
  }
  // Each knot has x, y, z and local radius.
  spine(path,palette,sides=8,steps=(path.length-1)*4,motion=0,phase=0) {
    const line=curve(path)
    const colors=palette.map(c=>new THREE.Color(c))
    const side=new THREE.Vector3(0,0,1), up=new THREE.Vector3(), v=new THREE.Vector3()
    for (let i=0;i<=steps;i++) {
      const u=i/steps, pos=line.getPoint(u), tangent=line.getTangent(u)
      if (abs(tangent.dot(side))>.995) side.set(1,1,0)
      up.crossVectors(tangent,side).normalize()
      side.crossVectors(up,tangent)
      const s=u*(path.length-1), k=Math.min(s|0,path.length-2)
      const r=lerp(path[k][3],path[k+1][3],s-k)
      const f=u*(colors.length-1), j=f|0
      const color=colors[j].clone().lerp(colors[j+1]||colors[j],f-j)
      const base=this.positions.length/3
      for (let h=0;h<sides;h++) {
        const a=TAU*h/sides
        v.copy(pos).addScaledVector(side,r*cos(a)).addScaledVector(up,r*sin(a))
        const b=this.vertex(v,color,u,h/sides,motion,phase), c=base+(h+1)%sides
        if(i) this.quad(b-sides,c-sides,c,b)
      }
      if (!i||i===steps) for(let h=1;h<sides-1;h++) {
        if(i) this.indices.push(base,base+h,base+h+1)
        else this.indices.push(base,base+h+1,base+h)
      }
    }
  }
  blade(path,width,palette,motion=0,phase=0,steps=12) {
    const line=curve(path)
    const colors=palette.map(c=>new THREE.Color(c))
    for(let i=0;i<=steps;i++) {
      const u=i/steps, p=line.getPoint(u), dir=line.getTangent(u)
      const side=new THREE.Vector3(-dir.y,dir.x,0).normalize()
      const w=width*(.04*(1-u)+sin(u*PI)**.77)
      const f=u*(colors.length-1),j=f|0
      const c=colors[j].clone().lerp(colors[j+1]||colors[j],f-j)
      for (let h=0;h<=4;h++) {
        const v=h*.5-1, point=p.clone().addScaledVector(side,v*w)
        point.z+=w*(1-abs(v))*.39
        const b=this.vertex(point,c,u,v,motion,phase)
        if (h&&i) this.quad(b-6,b-1,b,b-5)
      }
    }
  }
  disc(x,y,z,rx,ry,depth,color,segments=32,rings=6) {
    const c=new THREE.Color(color)
    for(let i=0;i<=rings;i++) {
      const r=i/rings
      for(let j=0;j<segments;j++) {
        const a=TAU*j/segments, u=r*cos(a), v=r*sin(a)
        const p=new THREE.Vector3(x+u*rx,y+v*ry,z+depth*(1-r*r))
        const b=this.vertex(p,c,u,v,0,0)
        const d=j===segments-1?b+1-segments:b+1
        if(i) this.quad(b-segments,b,d,d-segments)
      }
    }
  }
  geometry() {
    const g=new THREE.BufferGeometry()
    const attrib=(name,array,size)=>g.setAttribute(name,new THREE.Float32BufferAttribute(array,size))
    attrib('position',this.positions,3)
    attrib('color',this.colors,3)
    attrib('uv',this.uv,2)
    attrib('rig',this.rig,2)
    g.setIndex(this.indices)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    g.boundingSphere.radius+=1.2
    return g
  }
}

const surfaces=['armour','feather','plume','iris','aura','fire']
function sculpt(draw) {
  const part=Object.fromEntries(surfaces.map(key=>[key,new Surface()]))
  draw(part)
  return surfaces.filter(key=>part[key].indices.length).map(key=>[key,part[key].geometry()])
}

function sparks({fire},night) {
  const tint=new THREE.Color(night?0xff7ddf:0xff8b28)
  for(let i=0;i<134;i++) {
    const r=.52+2.38*((i*.618)%1), a=2.6543*i
    const size=.0033+.011*((i*.5327)%1)
    const z=.78+1.46*sin(i*5.1)
    const point=(angle,radius)=>fire.vertex(V(arc(angle,radius,z)),tint,0,0,6,i*.731)
    fire.indices.push(point(a,r),point(a+size/r,r),point(a+.058,r+size*1.81))
  }
}

const ebony=[0x110f17,0x51404a,0x171523]
const gilt=[0x251420,0x6e4226,0xebb76a,0x935229,0xffdc94]
const ember=[0xffcb67,0xff6216,0xda2004,0x74100a]
const ivory=[0x915938,0xf4c88d,0xffeed1]

function wing({armour,feather,plume,fire}) {
  // Long sickle-shaped primaries, then two offset rows of shorter coverts.
  for(let i=0;i<15;i++) {
    const k=i/14, x=3.22-k*1.99+.26*sin(k*PI*1.31), y=1.62-k*3.16
    const z=-1.09-.43*k+.14*sin(i*1.98)
    const path=[[.16,.08,-.07],[.99-.62*k,.61-.97*k,-.14],
      [x*.73,y*.68+.14,-.56],[x,y+.11*cos(2.4*i),z]]
    const palette=i%3?[0x080e20,0x2b1e2b,0x742321,0xaf3d18,0xffaf42]:[0x141421,0x553832,0x240f1b,0xff9e26]
    feather.blade(path,.238-k*.129,palette,1,i,18)
    const wisp=[[x*.32,y*.31+.17,-.12],path[2],[x,y,z],[x+.28,y+.29*cos(i*1.66),z-.48]]
    plume.blade(wisp,.223,ember,1,i,13)
    fire.blade([path[2],[x*.884,y*.8+.025,z*.78],[x,y,z]],.009,[0x541908,0xff9624,0xf54806],1,i,8)
  }
  for(let row=0;row<2;row++) for(let i=0;i<13;i++) {
    const k=i/12, d=1-row*.31
    const end=[(2.13-k*.96+.14*cos(i*1.64))*d,(1.14-1.83*k)*d,-.21+.31*row]
    const mid=[end[0]*.64,.3+end[1]*.59,.14+row*.102]
    armour.blade([[.02,-.15*k,0],mid,end],.182-.04*row,
      [0x312234,0x100f1b,i%3?0x654530:0x8a5331,0xe5b365],1,i*.71,11)
  }
  armour.spine([[0,0,0,.152],[.7,.42,.16,.132],[1.23,.89,-.03,.129],
    [1.84,1.12,-.28,.062],[2.45,1.57,-.41,0]],gilt,10,20,1)
  for(let i=0;i<7;i++){
    const x=.55+.171*i,y=.32+.132*i
    armour.blade([[x-.21,y-.19,.24],[x+.06,y,.21],[x+.36,y+.42,-.23]],.106,gilt,1,.14*i,9)
  }
}

function head({armour,plume,fire,aura}) {
  armour.spine([[0,.184,-.35,.381],[0,.203,.106,.516],[0,.196,.41,.394],[0,.093,.76,.215]],ebony,20,16)
  armour.spine([[0,.196,.226,.352],[0,.101,.542,.267],[0,.126,.799,.187],[0,.061,.91,.168]],ebony,16,12)
  for (const s of [-1,1]) {
    // Antler branches and worn gold bands.
    armour.spine([[s*.29,.483,.101,.186],[s*.631,.828,-.05,.121],[s*.93,1.151,-.36,.08],
      [s*.904,1.398,-.6,.056],[s*1.147,1.788,-.83,0]],gilt,12,26)
    for(let i=0;i<3;i++) {
      const x=s*(.519+i*.156),y=.722+i*.185,z=.02-i*.163
      armour.spine([[x,y,z,.107-.013*i],[x+s*.038,y+.288,z-.177,.06],[x-s*.071,y+.61,z-.284,0]],gilt,8,9)
      armour.spine([[x,y,z,.135-i*.021],[x+s*.049,y+.04,z-.037,.144-i*.023],[x+s*.102,y+.09,z-.08,.119-i*.022]],gilt,12,5)
    }
    plume.blade([[s*.58,.74,.06],[s*.83,1.08,-.21],[s*.856,1.42,-.49],[s*1.31,1.97,-.91]],.172,ember,2,s)
    // Swept mane with alternating roots of lacquer, dark bronze and fire.
    for(let i=0;i<13;i++) {
      const k=i/12, y=1.363-2.41*k, x=s*(.812+.52*sin(k*PI)+.09*cos(i*4.5))
      const locks=[[s*.305,.386-.52*k,.237],[s*.631,.593-.853*k,.21],
        [x*.83,.69*y+.115*sin(i*1.25),-.18],[x,y,-.704]]
      armour.blade(locks,.116+.022*cos(i),[0x070915,0x3c2631,0x20101a,i%2?0xbb4211:0xc18c49],2,i,12)
      plume.blade([locks[0],locks[1],[x*.9,y*.713,-.026],[x*1.39,y+.19*cos(i*2.48),-1.233]],.134,ember,2,i)
    }
    // Eye sockets, brows and hooked cheek blades.
    armour.spine([[s*.084,.334,.717,.082],[s*.311,.442,.59,.129],
      [s*.585,.593,.334,.09],[s*.871,.946,.086,0]],gilt,10,16)
    armour.blade([[s*.089,.397,.716],[s*.353,.556,.551],[s*.736,.974,.179]],.106,ebony)
    fire.spine([[s*.091,.253,.747,.013],[s*.247,.297,.682,.081],
      [s*.386,.349,.579,.047],[s*.552,.443,.477,0]], [0xe64b02,0xfffeb1,0xffac14,0xf23b04],10,12)
    aura.disc(s*.26,.304,.757,.407,.271,.04,0xfe660e)
    for(let i=0;i<4;i++) {
      const y=.147-.079*i
      armour.blade([[s*.124,y,.735],[s*.436,y+.067,.552],[s*.692,y+.181,.266],
        [s*(1.01+.076*i),y+.4-.14*i,-.136]],.071+i*.012,[0x241626,0x8f5832,0x47201b,0xf8ba67],2,.38)
    }
    // Broad nostrils, tusks and serrated upper teeth.
    armour.spine([[s*.042,.063,.885,.11],[s*.151,.072,.904,.133],[s*.225,.039,.771,.077]],ebony,10,10)
    armour.spine([[s*.091,.103,1.002,.014],[s*.132,.142,1.018,.037],[s*.21,.118,.985,0]],[0x140f16],7,5)
    fire.spine([[s*.136,.125,1.017,.007],[s*.166,.145,1.015,.015],[s*.206,.131,.981,0]],ember,6,4)
    for (let i=0;i<6;i++) {
      const x=s*(.067+.043*i),z=.931-.085*i,h=i===2?.279:.092+.022*cos(i*4)
      armour.spine([[x,.011,z,.044],[x*1.11,-h*.56,z+.036,.033],[x*.88,-h,z+.019,.001]],ivory,7,6)
    }
    // Twin long dragon moustaches. The root stays fixed to the muzzle.
    for(let i=0;i<2;i++) {
      const d=i?-.81:1
      const path=[[s*.171,.072,.888,.031],[s*.48,.126,.932,.025],[s*.99,.088+d*.147,.805,.019],
        [s*1.47,.06-d*.225,.473,.014],[s*1.927,.09-d*.311,-.018,.009],
        [s*2.12,.148+d*.205,-.842,.001]]
      armour.spine(path,ivory,6,25,2,d*s)
      fire.blade(path,.013,[0x965024,0xffba4e,0xff5713,0xa3230d],2,d*s,25)
      plume.blade(path,.062,ember,2,d*s,24)
    }
  }
  for(let i=0;i<4;i++) {
    const y=.215+i*.13,z=.816-.126*i
    armour.blade([[0,y,z],[0,y+.167,z-.043],[0,y+.351,z-.263]],.064+.029*i,gilt)
  }
  fire.blade([[0,.394,.721],[0,.521,.62],[0,.709,.346]],.044,[0xcc2701,0xffec7a,0xff4101])
}

function jaw({armour,plume}) {
  armour.spine([[0,-.031,.044,.291],[0,-.123,.358,.161],[0,-.136,.61,.18]],ebony,12,14)
  for (const s of [-1,1]) for(let i=0;i<5;i++) {
    const x=s*(.141+.019*i),z=.61-.073*i
    armour.spine([[x,-.17,z,.045],[x*1.2,-.071,z+.077,.038],[x*1.08,i===1?.101:.016,z+.055,0]],ivory,6,6)
  }
  for(let i=-9;i<=9;i++) {
    const d=i/9
    const beard=[[.091*d,-.178,.65],[d*.237,-.39,.56],[.264*d,-.627,.238],
      [.54*d,-1.075+.49*abs(d),-.46-.23*cos(i)]]
    armour.blade(beard,.068,[0x442624,0xe2ae67,0x823719,0x3a1010],2,i)
    if(i%2) plume.blade(beard,.136,ember,2,i)
  }
}

function claw({armour,fire}) {
  armour.spine([[0,0,0,.196],[.232,-.282,-.144,.148],[.254,-.483,.217,.124],[.323,-.696,.734,.14]],ebony,12,16)
  for(let i=0;i<4;i++) {
    const y=-.178-i*.113
    armour.blade([[.169,y,.117*i-.059],[.324,y-.064,.176*i],[.55,y+.106,.146*i-.235]],.126,gilt)
    const x=.179+.094*i
    armour.spine([[.297,-.673,.668,.084],[x,-.781,.84,.072],[x+.064,-.936,.973,.053],[x-.061,-1.07,1.101,0]],ivory,8,13)
    fire.blade([[x,-.776,.878],[x+.079,-.93,1.021],[x-.061,-1.075,1.103]],.011,ember)
  }
}

function trunk({armour,plume,aura,fire}) {
  armour.spine([[0,.089,.62,.39],[0,.004,.028,.648],[0,-.065,-.802,.465],[0,-.33,-1.69,.336],
    [0,-.21,-2.633,.203],[0,.06,-3.52,.142],[0,.42,-4.452,.068],[0,.31,-5.097,0]],ebony,18,49,3)
  for(let i=0;i<21;i++) {
    const u=i/20,z=.12-u*4.81,y=.534-u*.349+.299*cos(u*6.)
    armour.spine([[0,y-.34,z,.133-u*.094],[0,y,z-.158,.094-u*.063],[0,y+.351-.16*u,z-.671,0]],gilt,7,7,3)
    plume.blade([[0,y-.164,z],[.162,y+.082,z-.32],[.09,y+.768,z-1.011]],.133,ember,3,i)
  }
  aura.disc(0,.09,-1.31,3.6,2.98,0,0x983505)
  sparks({fire},false)
}

const amethyst=[0x1a173c,0x54417b,0x151021,0xd89559]
const violet=[0xffc957,0xff2d84,0x9318f2,0x2508c6]

function mantle({armour,plume,fire,aura}) {
  armour.spine([[0,0,.52,.41],[0,0,.18,.867],[0,0,-.186,.851],[0,0,-.642,.624],[0,0,-1.47,.021]],amethyst,36,18)
  for (let i=0;i<12;i++) {
    const a=TAU*i/12,r=i%2?2.46:2.02
    const path=[arc(a,.51,-.19,.163),arc(a-.246,.941,.098,.161),
      arc(a-.076,1.341,-.56,.109),arc(a+.231,r*.833,-.802,.081),
      arc(a+.212,r*.951,-.661,.032),arc(a+.11,r,-.49,.002)]
    armour.spine(path,amethyst,10,32,4,a*3.)
    const light=path.map(([x,y,z,w])=>[x,y,z+w,w*.116+.004])
    fire.spine(light,violet,5,32,4,a*3.)
    for (let j=0;j<4;j++) {
      const d=j*.072
      const trail=light.map(([x,y,z],k)=>[
        x+k*d*cos(a+j*2.5),y+k*d*sin(a+j*2.5),z-.048*j-.035*k])
      plume.blade(trail,.21-.028*j,violet,4,a*3.,26)
    }
    for (let j=0;j<3;j++) {
      const b=a-.207+.018*j
      const lip=[arc(b,.883+.12*j,.158-.181*j),arc(b-.09,1.091+.12*j,.032-.173*j),
        arc(b-.24,1.213+.12*j,-.056-.16*j)]
      armour.blade(lip,.075,gilt,4,a*3.-1.74,8)
    }
  }
  aura.disc(0,0,-1.36,3.28,3.28,0,0x8411bf)
  sparks({fire},true)
}

function lotus({armour,fire,plume}) {
  for(let row=0;row<2;row++) for(let i=0;i<16;i++) {
    const a=TAU*(i+.44*row)/16
    const r=row?1.05:i%2?1.34:1.55
    const first=arc(a-.168,.546,.44)
    const middle=arc(a+.16,.805,.668+.08*row)
    const end=arc(a+.05,r,.052+.41*row)
    armour.blade([first,middle,end],row?.124:.185,row?gilt:amethyst,5,a*4,16)
    armour.blade([first,arc(a+.23,.841,.717+.086*row),arc(a+.065,r-.053,.238+.421*row)],.039,gilt,5,a*4,14)
    fire.blade([first,arc(a+.16,.797,.761+.083*row),end],.016,violet,5,a*4)
    if (!row) plume.blade([middle,end,arc(a-.278,r+.33,-.124)],.119,violet,5,a*4)
  }
}

function wheel({fire,armour}) {
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    for (const r of [1.224,1.383]) {
      const rail=Array.from({length:13},(_,j)=>arc(a+j*.0387,r,.301,.012))
      armour.spine(rail,gilt,5,12)
      fire.spine(rail.map(([x,y])=>[x,y,.315,.006]),[0x852358,0xffb545,0xfd3d80],4,12)
    }
    // Paired diamonds floating between the tracks of a celestial dial.
    fire.spine([arc(a,.997,.303,0),arc(a,1.301,.337,.03),arc(a,1.559,.226,0)],violet,5,5)
    for(let j=1;j<7;j++){
      const d=a+j*.071
      const span=j%2?.032:.056
      fire.spine([arc(d,1.295-span,.318,.006),arc(d,1.295+span,.318,.006)], [0xff9d59],4,1)
    }
  }
}

function pupil({iris,armour,aura}) {
  iris.disc(0,0,.612,.779,.734,.388,0xffffff,88,20)
  for (const s of [-1,1]){
    const edge=Array.from({length:17},(_,i)=>{
      const a=PI*i/16
      return [.802*cos(a),s*.749*sin(a),.57+.02*sin(a),.052+.047*sin(a)]
    })
    armour.spine(edge,gilt,10,36)
  }
  aura.disc(0,0,.738,1.707,1.49,0,0xb62e96)
}

function furnace({fire,aura}) {
  fire.disc(0,0,0,.153,.145,.172,0xffc245)
  aura.disc(0,0,.31,.667,.581,.01,0xfa5110)
}

const templates=new Map()
let clouds

export function createBeast(type) {
  clouds??=cloudMap()
  const night=type==='eye'
  const pose=new THREE.Vector3(), flap={value:0}
  const uniforms={pose:{value:pose},flap,clouds:{value:clouds}}
  const root=new THREE.Group()
  const materials=new Map()
  function material(key) {
    if(!materials.has(key)) {
      const light=key==='aura'||key==='plume'
      const defines={ [key.toUpperCase()]:1 }
      if(night) defines.NIGHT=1
      materials.set(key,new THREE.ShaderMaterial({
        vertexShader,fragmentShader,defines,uniforms,side:THREE.DoubleSide,
        transparent:light,depthWrite:!light,forceSinglePass:true,
        blending:light?THREE.AdditiveBlending:THREE.NormalBlending,
      }))
    }
    return materials.get(key)
  }
  function part(draw,parent=root) {
    if(!templates.has(draw)) templates.set(draw,sculpt(draw))
    const pivot=new THREE.Group()
    for(const [key,geometry] of templates.get(draw)) pivot.add(new THREE.Mesh(geometry,material(key)))
    parent.add(pivot)
    return pivot
  }
  if(night) {
    const core=part(mantle)
    const petals=part(lotus,core), rim=part(wheel,core), lens=part(pupil,core)
    return {
      root,
      update(t,charge=0,strike=0) {
        pose.set(t,charge,strike)
        core.position.set(.047*sin(t*3.5),.095*sin(t*4.17),.124*sin(t*3.1)-.19*charge+.31*strike)
        core.rotation.set(-.11+.117*cos(t*3.14),.193*sin(t*2.86),.176*sin(t*1.147))
        petals.rotation.z=-.516*t-.51*charge+.72*strike
        rim.rotation.z=.983*t+1.09*charge-.77*strike
        const blink=1-.861*Math.max(0,cos(1.84*t))**192*(1-charge)
        lens.scale.set(1+.108*charge,(1+.153*charge)*blink,1)
        lens.rotation.z=-core.rotation.z
        lens.position.z=.071*sin(t*4.24)+.177*charge+.041*strike
      },
    }
  }
  const body=part(trunk)
  const face=part(head,body), chin=part(jaw,face), breath=part(furnace,face)
  const sides=[-1,1].map(s=>{
    const arm=part(claw,body), pinions=part(wing,body)
    pinions.scale.x=arm.scale.x=s
    pinions.position.set(s*.303,.034,-.143)
    arm.position.set(s*.329,-.086,.139)
    return {s,arm,pinions}
  })
  return {
    root,
    update(t,charge=0,strike=0) {
      pose.set(t,charge,strike)
      const f=flap.value=t*5.69+.338*sin(t*2.98)
      const lift=sin(f)-.12*cos(2*f)
      body.position.set(.079*sin(2.55*t),.163*cos(f+.87)+.05*sin(t*3.18),.081*cos(f)-.18*charge+.22*strike)
      body.rotation.set(-.068+.092*sin(f-.76)+.144*charge-.163*strike,.151*sin(t*1.97),.092*sin(t*3.09))
      face.position.set(.074*sin(t*2.15),.161+.073*cos(f+.37),.394-.071*charge+.15*strike)
      face.rotation.set(-.046+.101*sin(f-.633)-.223*charge+.076*strike,-.07*sin(t*2.1),-.082*sin(t*2.48))
      chin.position.set(0,-.026,.245)
      chin.rotation.x=.062+.087*sin(1.22*f)+.46*charge+.271*strike
      breath.position.set(0,-.111-.205*charge-.091*strike,.818+.22*charge+.39*strike)
      breath.scale.setScalar(.73+.095*sin(15*t)+1.27*charge+.64*strike)
      for(const {s,pinions,arm} of sides) {
        pinions.rotation.set(.31*cos(f+.48),s*(.139+.19*cos(f)+.69*strike),s*(.344*lift-.034+.26*charge-.25*strike))
        arm.rotation.set(.132*cos(f+s*.83)+.483*charge-.815*strike,s*(.166*sin(t*2.57)-.17*strike),s*(.143*lift+.17*charge))
      }
    },
  }
}
