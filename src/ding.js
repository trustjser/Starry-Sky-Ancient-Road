import * as T from 'three'

// Keep the lip at the traveller's soles and the forward mask on the +Z axis.
const {sin,cos,PI,abs}=Math
const tau=2*PI
const coal=0x262634, bronze=0x5a5451, verdigris=0x425752, brass=0xbe8748
const worn=0xf4c679, amber=0xffb73f, hot=0xfff2b3
const polar=(a,r,y)=>[r*sin(a),y,r*cos(a)]
const rand=n=>T.MathUtils.euclideanModulo(sin(n*93.17+12.3)*23561.37,1)

class Casting {
  p=[]; c=[]; uv=[]; idx=[]
  color=new T.Color()

  grid(cols,rows,sample,wrap=false){
    const start=this.p.length/3,stride=wrap?cols:cols+1
    for(let j=0;j<=rows;j++)for(let i=0;i<stride;i++){
      const [x,y,z,tint,value=1]=sample(i/cols,j/rows,i,j)
      const col=this.color.setHex(tint)
      this.p.push(x,y,z)
      this.c.push(col.r*value,col.g*value,col.b*value)
      this.uv.push(x*.86+z*.44+y*.1,y*.95+z*.72)
      if(j===rows||i===cols)continue
      const a=start+j*stride+i,b=start+j*stride+(i+1)%stride
      this.idx.push(a,b,a+stride,b,b+stride,a+stride)
    }
  }

  // Sweep a profile through a local coordinate frame.
  turn(n,profile,fn){
    this.grid(n,profile.length-1,(u,t,i,j)=>fn(tau*u,...profile[j]),true)
  }

  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }
}

// A tileable field of oxidised metal, dark foundry pits and fine hammer marks.
// The same grain runs under the raised ornaments and over the cast bronze.
function forgeMaps(){
  const n=256,field=new Float32Array(n*n)
  for(let step=1;step<=64;step*=2){
    const width=n/step
    const cell=Float32Array.from({length:width*width},(_,i)=>rand(i+987*step))
    for(let y=0;y<n;y++){
      const row=(y/step|0)*width,next=(row+width)%cell.length
      const v=T.MathUtils.smoothstep(y%step,0,step)
      for(let x=0;x<n;x++){
        const a=x/step|0,b=(a+1)%width
        const u=T.MathUtils.smoothstep(x%step,0,step)
        const f=cell[row+a]*(1-u)+cell[row+b]*u
        const g=cell[next+a]*(1-u)+cell[next+b]*u
        field[x+y*n]+=(f*(1-v)+g*v-.5)*(.83+step*.011)
      }
    }
  }
  const pixels=new Uint8ClampedArray(n*n*4)
  for(let i=0;i<field.length;i++){
    const f=field[i],oxide=T.MathUtils.smoothstep(f,.24,1.08)
    const v=(202+39*f+rand(i+777)*46)*(rand(i*3)<.035?.46:1)
    pixels.set([v*(1-.52*oxide),v*(1-.14*oxide),v*(1-.05*oxide),255],4*i)
  }
  const map=new T.DataTexture(new Uint8Array(pixels.buffer),n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  map.anisotropy=4
  return map
}

// A raised, bevelled stripe mapped onto the vessel, socket or handle.
// Input control points carry local width, allowing the curls to taper.
function chase(batch,frame,points,width,height,color,smooth=2){
  let path=points
  if(smooth>1){
    const spline=new T.CatmullRomCurve3(points.map(([x,y,w=1])=>new T.Vector3(x,y,w*.012)),false,'catmullrom',.47)
    path=spline.getPoints((points.length-1)*smooth).map(p=>[p.x,p.y,p.z/.012])
  }
  const n=path.length-1
  const ridge=typeof color==='number'?null:color
  const profile=ridge?[-1,-.79,-.51,.21,.68,.83,1]:[-1,1]
  const relief=[-.16,.55,.95,1,.8,.45,-.16]
  const tangents=path.map(([x,y],i)=>{
    const p=path[Math.max(0,i-1)],q=path[Math.min(n,i+1)]
    return Math.atan2(q[1]-p[1],q[0]-p[0])
  })
  batch.grid(profile.length-1,n,(_,t,i,j)=>{
    const [x,y,w=1]=path[j],a=tangents[j]
    const off=.5*width*w*profile[i]
    const depth=ridge?height*relief[i]*Math.min(1,w+.27):height
    return [...frame(x-off*sin(a),y+off*cos(a),depth),ridge?ridge[i]:color]
  })
}

const cast=[coal,0x392d29,0x726456,0x625445,brass,worn,coal]
const polished=[coal,0x775130,brass,0xa46d38,0xd7a158,worn,0x614329]
const dark=[coal,coal,0x493f3b,0x3b3838,0x805f41,0xc39b68,coal]
const body=[
  [-.835,.003],[-.827,.217],[-.809,.328],[-.772,.449],[-.727,.578],
  [-.683,.674],[-.605,.771],[-.515,.836],[-.435,.856],[-.337,.858],
  [-.26,.843],[-.185,.812],[-.151,.802],[-.12,.795],[-.076,.803]
]
function radius(y,points=body){
  for(let i=1;i<points.length;i++){
    const [u,a]=points[i-1],[v,b]=points[i]
    if(y<=v)return T.MathUtils.lerp(a,b,T.MathUtils.clamp((y-u)/(v-u),0,1))
  }
  return points[points.length-1][1]
}

function vessel(base,trim,fire){
  base.turn(132,body,(a,y,r)=>{
    const wear=.85+.087*cos(14*a+y*7)+.09*sin(41*a-y*33)
    const flute=y<-.6?.012*sin(24*a)*sin((-y-.6)*13):0
    return [...polar(a,r+flute,y),y<-.73?0x71503a:0x535052,wear]
  })
  function band(batch,rows,n=112){
    batch.turn(n,rows,(a,y,r,c)=>[...polar(a,r,y),c])
  }
  // Broad rolled edge, black recess for the key fret, and a thin burnished fillet.
  const lip=[
    [-.171,.807,coal],[-.16,.83,brass],[-.148,.828,bronze],[-.14,.81,coal],
    [-.079,.814,0x36323a],[-.071,.876,coal],[-.063,.888,brass],[-.049,.89,0x4e4641],
    [-.003,.89,0x777064],[.01,.883,0xd1b07c],[.012,.858,0x736456],
    [.009,.758,0x454342],[.004,.74,brass],[-.072,.712,0x37220e],[-.1,0,coal]
  ]
  base.turn(196,lip,(a,y,r,c)=>{
    const pit=Math.max(0,sin(a*73+8*y)*.26+.52*cos(a*28)+.28*sin(a*17)-.38)
    const chip=pit*T.MathUtils.smoothstep(y,-.056,.006)
    return [...polar(a,r-.015*chip,y-.031*chip),c,1-.91*chip]
  })
  band(trim,[[-.06,.889,brass],[-.054,.893,worn],[-.05,.889,0x926b38]])
  band(trim,[[-.16,.828,brass],[-.153,.833,worn],[-.149,.828,0x644725]])
  band(trim,[[-.6,.784,0x7e522b],[-.585,.8,brass],[-.581,.797,0x6b5432]])
  band(fire,[[-.592,.8,0xc05310],[-.585,.801,amber]])
  band(trim,[[-.808,.33,coal],[-.793,.4,brass],[-.786,.403,0x574136]])
  for(let i=0;i<40;i++){
    const a=i*tau/40
    const frame=(x,y,d)=>polar(a+x,.812+d,y)
    chase(trim,frame,[[-.065,-.085],[-.065,-.133],[.054,-.133],[.054,-.087],[-.023,-.087],[-.023,-.114],[.019,-.114]],.012,.009,dark,1)
  }
  // A recessed bronze cover, inlaid with seven sweeping clouds.
  band(base,[[-.053,.726,0x9e6233],[-.045,.68,verdigris],[-.038,.34,bronze],[-.02,0,coal]])
  for(const r of [.348,.374,.663,.704]){
    band(trim,[[-.043,r+.007,bronze],[-.033,r,worn],[-.041,r-.007,coal]])
  }
  for(let i=0;i<42;i++){
    const a=i*tau/42
    trim.grid(1,1,(u,t)=>[...polar(a+u*.015,.644-.027*t,-.034),brass])
  }
  for(let i=0;i<7;i++){
    const a=i*tau/7
    const frame=(x,y,d)=>polar(a+x,y,-.038+d)
    chase(base,frame,[[.07,.627,.23],[.13,.561],[.27,.494],[.53,.483],[.64,.539],[.56,.588],[.442,.575],[.432,.541,.22]],.032,.013,cast,4)
    fire.grid(1,34,(u,t)=>[...polar(a+t*1.19,.704-.32*t+.008*u,-.035),amber,Math.min(.75,(1-t)*3)])
  }
}

function mask(base,trim,fire){
  // The eyes are one pair across the entire front of the belly. Repeating
  // only the scrolls around the sides keeps this face legible from far away.
  const frame=(x,y,d)=>polar(x/.847,radius(y)+d,y)
  for(const s of [-1,1]){
    const half=(x,y,d)=>frame(s*x,y,d)
    const face=(p,w,h=.032,c=cast)=>chase(base,half,p,w,h,c,4)
    const line=(p,w=.01,h=.04)=>chase(fire,half,p,w,h,amber,3)
    face([[.056,-.365,.33],[.073,-.272],[.13,-.234],[.275,-.224],[.301,-.176,.36]],.056)
    face([[.087,-.423,.24],[.092,-.325],[.152,-.284],[.33,-.271],[.38,-.202],[.509,-.194],[.57,-.164,.23]],.068,.043)
    face([[.145,-.349,.13],[.227,-.327],[.358,-.316],[.41,-.266],[.44,-.221],[.54,-.221],[.59,-.263,.28]],.041,.033,dark)
    line([[.096,-.336,.1],[.141,-.3],[.326,-.287],[.375,-.256],[.398,-.218],[.476,-.21,.19]],.007,.049)
    // Recessed eye socket, warm metal lid and small white-hot pupil.
    const eye=(x,y,d)=>half(.196+x,-.38+y+.18*x,d)
    base.turn(32,[[0,.004],[.011,.069],[.029,.097],[.042,.076],[.052,.049],[.046,.033]],(a,d,r)=>
      [...eye(r*sin(a),.67*r*cos(a),d),d<.041?coal:brass])
    fire.turn(32,[[.042,.04],[.061,.033],[.072,.018],[.073,0]],(a,d,r)=>
      [...eye(r*sin(a),r*.78*cos(a),d),d>.058?hot:amber,d>.06?2:1])
    face([[.174,-.434,.27],[.289,-.416],[.35,-.362],[.447,-.352],[.487,-.286],[.537,-.276],[.572,-.326,.13]],.054,.042)
    face([[.103,-.505,.22],[.153,-.473],[.305,-.477],[.374,-.418],[.471,-.408],[.55,-.34,.15]],.046,.032)
    face([[.218,-.52,.3],[.299,-.52],[.367,-.496],[.425,-.431,.28]],.039,.025,dark)
    face([[.098,-.329,.19],[.139,-.393],[.137,-.438],[.09,-.484],[.108,-.525],[.17,-.523],[.172,-.5,.14]],.043,.049)
    line([[.128,-.441,.14],[.101,-.472],[.092,-.5,.35]],.008,.055)
    face([[.002,-.207,.1],[.019,-.327],[.033,-.467],[.055,-.526],[.111,-.529],[.127,-.496],[.098,-.491],[.081,-.507,.25]],.051,.061)
    face([[.003,-.566],[.108,-.566],[.201,-.578],[.263,-.528,.31]],.049,.044,polished)
    face([[.27,-.658,.1],[.195,-.647],[.166,-.59],[.091,-.589],[.072,-.648],[.025,-.636,.27]],.032,.033,cast)
    face([[.066,-.654,.1],[.043,-.683],[.014,-.749,.45],[.018,-.799,.14]],.031,.029,polished)
    face([[.293,-.542,.11],[.335,-.567],[.322,-.6],[.373,-.616],[.409,-.58,.11]],.019,.015,polished)
    face([[.474,-.422,.18],[.418,-.472],[.47,-.52],[.524,-.5],[.486,-.465,.12]],.026,.022,cast)
    face([[.512,-.554,.13],[.575,-.517],[.56,-.468],[.595,-.418,.06]],.028,.025,dark)
    face([[.23,-.661,.12],[.343,-.673],[.47,-.649,.14],[.523,-.607,.11]],.017,.013,polished)
    line([[0,-.559],[.067,-.558],[.149,-.56,.05]],.012,.055)
    // Incisors descend over the curved underside.
    face([[.109,-.603],[.112,-.636,.9],[.089,-.691,.09]],.034,.054,polished)
    line([[.005,-.239],[.043,-.206],[.038,-.189],[0,-.16]],.012,.052)
    for(let j=0;j<5;j++){
      const a=.804+j*.485
      const side=(x,y,d)=>polar(s*(a+x/.84),radius(y)+d,y)
      chase(base,side,[[.003,-.553,.21],[.116,-.476],[.145,-.337],[.094,-.228],[-.047,-.211],[-.148,-.266],[-.114,-.376],[.006,-.404],[.075,-.34],[.023,-.297],[-.045,-.32,.19]],.06,.042,dark,3)
      chase(trim,side,[[-.097,-.349,.21],[-.068,-.266],[.035,-.245],[.102,-.334],[.087,-.405,.26]],.014,.018,cast,3)
      chase(trim,side,[[-.178,-.374,.24],[-.119,-.413],[-.031,-.421],[.025,-.461],[-.008,-.53],[-.102,-.544],[-.116,-.497],[-.082,-.488,.16]],.022,.025,cast,3)
    }
  }
  chase(fire,frame,[[0,-.156,.09],[0,-.205],[0,-.247,.69],[0,-.49,.12],[0,-.551],[.006,-.62],[0,-.72,.7],[0,-.83,.06]],.015,.079,hot,4)
  for(const y of [-.199,-.566,-.625]){
    fire.turn(12,[[0,.008],[.013,.024],[.027,0]],(a,z,r)=>[...frame(r*sin(a),y+r*cos(a),.064+z),hot,2])
  }
}

function ears(base,trim){
  for(const side of [-1,1]){
    // The ear is a single hollow frame with chamfered inner and outer edges.
    // Cant the outer inscriptions toward the camera like the cover illustration.
    const frame=(x,y,z)=>[side*(.795+.255*y+.76*x-.65*z),y,.123+.65*x+.76*z]
    const corner=(w,h)=>[[-w,-.07],[-w,h-.018],[-w+.02,h],[w-.012,h],[w,h-.012],[w,-.07]]
    const rings=[
      [.131,.381,-.053],[.142,.394,-.042],[.142,.394,.042],[.13,.382,.055],
      [.071,.288,.055],[.06,.277,.044],[.06,.277,-.043],[.071,.288,-.053],[.131,.381,-.053]
    ].map(([w,h,z])=>corner(w,h).map(([x,y])=>[x,y,z]))
    base.grid(5,8,(_,v,i,j)=>[...frame(...rings[j][i]),[bronze,brass,bronze,0xe4b772,bronze,coal,coal,brass,bronze][j]])
    for(const k of [-1,1]){
      const sidewall=(x,y,d)=>frame(k*(.142+d),y,x)
      chase(trim,sidewall,[[-.03,.008],[-.03,.349],[.028,.349],[.028,.291],[-.009,.291],[-.009,.329]],.011,.003,brass,1)
      for(let j=0;j<3;j++){
        const h=.07+j*.075
        chase(trim,sidewall,[[-.017,h],[.021,h],[.021,h+.052],[-.01,h+.052],[-.01,h+.028],[.007,h+.028]],.009,.004,brass,1)
      }
      const face=(x,y,d)=>frame(k*x,y,.056+d)
      chase(trim,face,[[.074,.013],[.074,.291],[.007,.291],[.007,.364],[.118,.364],[.118,.305],[.049,.305],[.049,.34],[.092,.34]],.011,.003,brass,1)
      chase(trim,face,[[.123,.017],[.123,.263],[.097,.263],[.097,.083],[.108,.083]],.009,.003,worn,1)
    }
  }
}

function legs(base,trim,fire){
  const leg=[
    [-1.22,.001,.65],[-1.22,.131,.65],[-1.201,.14,.65],[-1.179,.136,.651],
    [-1.151,.117,.646],[-1.036,.115,.628],[-.97,.127,.614],[-.949,.134,.612],
    [-.93,.165,.611],[-.89,.176,.607],[-.82,.19,.596],[-.777,.192,.584],
    [-.724,.167,.564],[-.685,.143,.542],[-.641,.117,.513],[-.598,.052,.496]
  ]
  const centers=leg.map(([y,w,r])=>[y,r])
  for(const angle of [-1.04,1.04,PI]){
    const local=(x,y,z)=>[x*cos(angle)+z*sin(angle),y,z*cos(angle)-x*sin(angle)]
    const foot=(a,y,w,r,c)=>[...local(w*sin(a),y,r+w*cos(a)),c]
    base.turn(36,leg,(a,y,w,r)=>{
      const fluting=y<-.965?.005*sin(a*8):.001
      return foot(a,y,w+fluting,r,y<-.97?0x625045:0x4c4742)
    })
    for(const y of [-1.195,-.951,-.925,-.763]){
      trim.turn(32,[[-.008,0],[-.003,.008],[.004,.009],[.01,.002]],(a,dy,dr)=>
        foot(a,y+dy,radius(y+dy,leg)+dr,radius(y+dy,centers),dy<0?bronze:brass))
    }
    for(let j=0;j<5;j++){
      const center=j*tau/5
      const knee=(x,y,d)=>{
        const a=center+x/.179, r=radius(y,leg)+d
        return local(r*sin(a),y,r*cos(a)+radius(y,centers))
      }
      chase(base,knee,[[-.099,-.896,.23],[-.045,-.909],[.037,-.901],[.088,-.859],[.089,-.804],[.036,-.777],[-.039,-.789],[-.056,-.835],[.007,-.865],[.038,-.835],[.006,-.818,.29]],.032,.021,cast,3)
      chase(trim,knee,[[-.099,-.783,.32],[-.094,-.849],[-.061,-.882],[.011,-.883,.12]],.016,.015,cast)
      chase(trim,knee,[[-.086,-.765,.14],[-.06,-.722],[.009,-.71],[.066,-.733,.15]],.024,.016,cast)
      chase(trim,knee,[[.038,-.77,.24],[.072,-.749],[.103,-.796],[.091,-.863,.19]],.013,.019,polished)
      chase(trim,knee,[[.102,-.875,.21],[.068,-.915],[.007,-.935],[-.081,-.93,.19]],.016,.017,cast)
      chase(trim,knee,[[.021,-.943,.17],[.031,-.989],[.038,-1.16],[.024,-1.181,.16]],.018,.009,cast)
    }
    const cracks=(x,y,d)=>local(x,y,radius(y,leg)+radius(y,centers)+d)
    chase(fire,cracks,[[.006,-.915,.2],[.009,-.95],[-.004,-.98],[.003,-.999],[-.004,-1.095,.11]],.008,.012,amber,1)
  }
}

function fissures(fire){
  // Branches climb across the shoulder and break over the rim.
  const profile=body.concat([[-.071,.878],[-.063,.888],[.01,.891]])
  for(let i=0;i<8;i++){
    const angle=(i+.5)*tau/8+.067*sin(151*i)
    const face=(x,y,d)=>polar(angle+x,radius(y,profile)+d,y)
    const main=[]
    let x=0
    for(let j=0;j<=24;j++){
      const y=.009-.018*j
      x+=.078*(rand(i*25+j)-.5)
      main.push([x,y,(1-j/25)*(.47+rand(i*98+j))])
      if(j===8||j===13){
        const sign=j===8?1:-1
        chase(fire,face,[[x,y],[x+sign*.036,y-.028],[x+sign*.079,y-.031],[x+sign*.121,y-.067,.07]],.007,.02,hot,1)
      }
    }
    chase(fire,face,main,.011,.016,amber,1)
    const a=i*tau/8
    const seam=(x,y,d)=>polar(a+x,radius(y)+d,y)
    chase(fire,seam,[[0,-.583],[.082,-.598],[.105,-.615],[.182,-.61],[.215,-.657],[.267,-.669,.07]],.008,.024,amber,1)
  }
}

let shared
function castVessel(){
  const base=new Casting(), trim=new Casting(), fire=new Casting()
  vessel(base,trim,fire)
  mask(base,trim,fire)
  ears(base,trim)
  legs(base,trim,fire)
  fissures(fire)
  const map=forgeMaps()
  const alloy=(metalness,roughness,bumpScale)=>new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,map,bumpMap:map,metalness,roughness,bumpScale
  })
  return {
    shell:base.geometry(),accent:trim.geometry(),veins:fire.geometry(),
    bronze:alloy(.54,.43,.028),gold:alloy(.56,.33,.009)
  }
}

// Both cutscenes and flight share the same static casting. Only the emissive
// inserts need a private material to follow the current qi pulse.
export function makeDing(root){
  const {shell,accent,veins,bronze,gold}=shared??=castVessel()
  const fire=new T.MeshStandardMaterial({
    color:0xffcf7e,vertexColors:true,side:T.DoubleSide,
    emissive:0xff9b26,emissiveIntensity:.87,roughness:.36
  })
  root.add(new T.Mesh(shell,bronze),new T.Mesh(accent,gold),new T.Mesh(veins,fire))
  return fire
}
