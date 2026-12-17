import * as T from 'three'
import { basaltMap } from './dais.js'
import { buildFlora } from './summitFlora.js'

const {cos,sin,PI,min,max,floor,abs,hypot}=Math
const {lerp,smoothstep}=T.MathUtils
const tau=PI*2

// A top-down raster of the actual rock faces. Use the same surface to
// anchor plants, seat loose scree and bake soft occlusion inside the joints.
function survey(positions,indices) {
  const n=384, scale=n/14
  const map=new Float32Array(n*n).fill(-12)
  const axis=x=>n/2+x*scale
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
    const ax=axis(positions[a]),az=axis(positions[a+2])
    const bx=axis(positions[b]),bz=axis(positions[b+2])
    const cx=axis(positions[c]),cz=axis(positions[c+2])
    const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az
    const det=ux*vz-uz*vx
    if(abs(det)<.00001)continue
    const x1=min(n-1,max(ax,bx,cx)),z1=min(n-1,max(az,bz,cz))
    for(let z=max(0,Math.ceil(min(az,bz,cz)));z<=z1;z++){
      for(let x=max(0,Math.ceil(min(ax,bx,cx)));x<=x1;x++){
        const u=((x-ax)*vz-(z-az)*vx)/det,v=((z-az)*ux-(x-ax)*uz)/det
        if(u<0||v<0||u+v>1)continue
        const y=(1-u-v)*positions[a+1]+u*positions[b+1]+v*positions[c+1]
        const k=z*n+x
        if(y>map[k])map[k]=y
      }
    }
  }
  return (x,z)=>{
    const u=Math.round(axis(x)),v=Math.round(axis(z))
    return u>=0&&u<n&&v>=0&&v<n?map[u+n*v]:-12
  }
}

// World-space grain stays continuous across neighbouring pieces. The two
// strata share a tilt, with weathering and moss strongest on sheltered ledges.
function granite(){
  const map=basaltMap()
  const mat=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:.77})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 bed,face;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      bed=position;
      face=normal;
    `)
    shader.fragmentShader='varying vec3 bed,face;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 w=abs(face); w*=w; w*=w;
      w/=max(.001,w.x+w.y+w.z);
      vec3 p=bed*vec3(.64,1.23,.64);
      p.y+=.33*p.x+.06*sin(p.z*6.2+p.x*2.2);
      float grain=dot(w,vec3(texture2D(map,p.zy).g,texture2D(map,p.xz).g,texture2D(map,p.xy).g));
      float wash=texture2D(map,bed.xz*.22+bed.y*vec2(.09,.39)).g;
      float detail=texture2D(map,vec2(p.x+p.z*.44,p.y-p.z*.81)*3.35).r;
      float ridge=abs(sin(34.*p.y+wash*3.5+grain*2.2));
      float seam=1.-smoothstep(.02,.17+min(.35,fwidth(ridge)),ridge);
      vec3 mineral=mix(vec3(.52,.74,.86),vec3(1.21,1.10,.98),smoothstep(.23,.81,wash));
      float moss=smoothstep(.25,.7,face.y)*smoothstep(.56,.92,wash+.44*grain+.33*detail-.33);
      diffuseColor.rgb*=mix(mineral,vec3(.63,.95,.43),moss)*
        (.14+.86*grain+.48*detail)*(1.-.36*seam*(1.-w.y));
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
      float h=.005*grain+.0034*detail-.0025*seam;
      vec3 u=cross(dy,normal),v=cross(normal,dx);
      float det=dot(dx,u);
      vec3 slope=(u*dFdx(h)+v*dFdy(h))*sign(det)/max(abs(det),1.e-6);
      normal=normalize(normal+clamp(slope,vec3(-.34),vec3(.34)));
    `).replace('#include <opaque_fragment>',`
      float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float light=smoothstep(-.26,.86,dot(face,normalize(vec3(.2,.5,-1.))));
      outgoingLight+=vec3(.54,.31,.11)*edge*edge*edge*light*(.39+.55*grain);
      outgoingLight+=diffuseColor.rgb*vec3(.045,.072,.087);
      float haze=(1.-smoothstep(-4.1,-.91,bed.y+.51*wash+.25*grain));
      outgoingLight=mix(outgoingLight,vec3(.26,.37,.46),haze);
      #include <opaque_fragment>
    `)
  }
  return mat
}

export function buildCliff(parent,random,time,gust){
  const pos=[],idx=[],colors=[],uv=[]
  const col=new T.Color()
  const shades=[0x6b7983,0x526574,0x777269,0x656d75,0x4b5b65]
  // Form a broken polygon, split each edge into several chips, then erode
  // the lip and recede under it. Vertical joints continue through the strata.
  function ledge(x,y,z,rx,rz,h,yaw,tilt,step=false) {
    const size=min(rx,rz,h)
    const sides=step?4:5+floor(random()*4)
    const cuts=step?7:rx>.75?4:rx>.28?2:1
    const phase=step?PI/4:random()*tau
    const rim=[]
    col.setHex(step?0x626873:shades[floor(random()*shades.length)])
    const level=.73+.54*random()
    for(let i=0;i<sides;i++){
      const a=phase+(i+(step?0:.45*random()))*tau/sides
      const r=step?Math.SQRT2:.82+.32*random()
      rim.push([cos(a)*r,sin(a)*r,random()])
    }
    const edge=[]
    for(let i=0;i<sides;i++){
      const p=rim[i],q=rim[(i+1)%sides]
      for(let j=0;j<cuts;j++){
        const t=j===0?0:(j-.3+.6*random())/cuts
        const wear=(random()-.5)*(step?.04:.095)
        const u=lerp(p[0],q[0],t),v=lerp(p[1],q[1],t)
        const dx=u*rx,dz=v*rz
        edge.push([dx*cos(yaw)+dz*sin(yaw),dz*cos(yaw)-dx*sin(yaw),
          lerp(p[2],q[2],t)*.13+wear,wear*size,random()])
      }
    }
    const n=edge.length
    const band=step?.035:min(.11,size*.26)
    const strata=cuts===1?[[0,0,1],[.74,0,1],[1,-.16,.92],[.93,-1,.46]]:
      [[0,0,1],[.49,0,1],[.84,0,1],[.96,-.013,1.2],[1,-band/h,1.07],
      [.992,-.38,.85],[.94,-.56,.6],[.99,-.59,.8],[.91,-1,.38]]
    // The upper face fans out from one shared vertex.
    const base=pos.length/3
    const roll=(random()-.5)*(step?.018:.32)
    for(let j=0;j<strata.length;j++){
      const [s,f,gain]=strata[j]
      const top=j<=3
      for(let i=0;i<(j===0?1:n);i++){
        const [dx,dz,chip,w,crack]=edge[i]
        const a=s*(1+(top?-chip*.47:w*.63))
        const xx=x+dx*a+.13*f*h, zz=z+dz*a-.06*f*h
        const slope=(xx-x)*tilt+(zz-z)*roll
        const broken=step?.09:1
        const cut=broken*size*(top?chip*.23:chip*.5+.05*random())
        const yy=y+f*h+slope-cut*s+(top?w*.47*s:0)
        const r=hypot(xx,zz)
        const limit=lerp(-.52,1.75,smoothstep(r,2.79,3.64))
        pos.push(xx,min(yy,limit),zz)
        uv.push(xx,zz)
        const v=level*gain*(.8+.2*crack)*(.88+.2*random())
        colors.push(col.r*v,col.g*v,col.b*v)
        if(j===0)continue
        const b=base+1+(j-1)*n+i,c=b+(i+1===n?1-n:1)
        if(j===1)idx.push(base,c,b)
        else idx.push(b-n,c-n,b,b,c-n,c)
      }
    }
  }
  // Continuous bedrock below the carved dais and intermittent ridges.
  ledge(0,-.62,0,5.31,5.2,13,0,0)
  for(let i=0;i<24;i++){
    const a=i*tau/24,front=cos(a)>.69,back=cos(a)<-.49
    const r=4+random()*.52
    const x=sin(a)*r*1.2,z=cos(a)*r
    const y=back?-.82:front?-.63:-.21
    ledge(x,y-.48-random(),z,1.1+random(),1.6,11,a,.38*(random()-.5))
    if(abs(x)<1.7&&front)continue
    for(let j=0;j<3;j++){
      ledge(x*.9+.35*random(),y-.24*j+.2*random(),z,.76+random()*.86,
        .78+random()*.75,.41+.29*random(),a,.43*(random()-.5))
    }
  }
  // Distinct outcrops for the tree, armillary and two sides of the stair.
  for(const [x,y,z,rx,rz,yaw,tilt] of [
    [-4.14,.39,-.54,1.41,1.33,.18,-.15],[-4.84,.18,.63,1.62,.79,-.26,-.21],
    [-3.54,.1,.98,1.27,.81,.72,-.14],[-3.69,.01,-1.75,1.03,.84,.52,-.18],
    [3.58,.085,-1.26,1.34,1.06,.11,.03],[4.39,.18,-.16,1.36,.95,-.28,.29],
    [3.66,.004,1.16,1.19,1.15,-.76,.2],[-3.72,.03,2.42,1.37,.86,.89,-.21],
    [3.35,-.12,2.46,1.42,1.16,-.39,.19],[-2.56,-.15,3.47,1.26,.83,.42,-.17],
    [2.31,-.08,3.47,1.11,1.16,-.65,.28],[-1.64,-.28,4.05,.74,1.1,.58,-.21],
    [1.34,-.39,4.35,.69,1.17,-.75,.14]
  ]){
    for(let j=0;j<3;j++)ledge(x+.11*j,y-.29*j,z+.13*j,rx+.13*j,rz+.08*j,.5+j*.16,yaw+.07*j,tilt)
  }
  for(let i=0;i<4;i++){
    ledge(.04*sin(i*4),-.19-i*.15,3.43+.4*i,1.3+.08*random(),.245,.32,.016*sin(i*3),.017*(random()-.5),true)
  }
  // Break up the cliff lip in profile. Thin shelves angle out into the
  // light above the deep joints exposed by the descending stairs.
  for(const side of [-1,1]){
    for(let i=0;i<17;i++){
      const a=.29+1.43*random()
      const radius=3.92+random()*.76
      const x=side*radius*sin(a),z=radius*cos(a)
      const cap=.1+.28*random()-.49*cos(a)
      const size=.32+.55*random()
      ledge(x,cap,z,size,.26+size*.54,.86,-side*a,.5*side*random())
      ledge(x,cap-.19,z+.18,size*1.18,size*.86,.65,-side*a,.31*side)
    }
  }
  const floorAt=survey(pos,idx)
  const sites=[]
  for(let i=0;i<205;i++){
    const a=(random()-.5)*4.87
    const r=3.26+random()**1.5*1.78
    const x=sin(a)*r,z=cos(a)*r
    if((abs(x)<1.07&&z>0)||hypot(x-3.55,z+1.2)<.75)continue
    const y=floorAt(x,z)
    if(y<-.88)continue
    const s=(.03+.19*random()**2)*(r>3.47?1:.61)
    ledge(x,y+s*.53,z,s*1.45,s,s*1.24,a,random()*.66-.33)
    for(let j=0;j<4;j++){
      const xx=x+.58*(random()-.5),zz=z+.53*(random()-.5)
      const yy=floorAt(xx,zz)
      if(yy<-.85||hypot(xx,zz)<3.16)continue
      if(j===0||j===1&&random()<.54){
        const size=(.165+.38*random()**1.52)*(z>2.8?.79:1)
        sites.push({x:xx,y:yy-.015,z:zz,size})
      }else{
        const h=.013+random()**1.7*.097
        ledge(xx,yy+h*.52,zz,h*1.48,h*.92,h*1.16,a+random(),.34)
      }
    }
  }
  for(let i=0;i<pos.length;i+=3){
    const x=pos[i],y=pos[i+1],z=pos[i+2]
    let shelter=0
    for(const d of [.16,.45]){
      for(const [dx,dz] of [[d,0],[-d,0],[0,d],[0,-d]]){
        shelter+=smoothstep(floorAt(x+dx,z+dz)-y,.04,.72*d)
      }
    }
    const ao=(1-shelter*.076)*(.66+.34*smoothstep(y,-.85,-.04))
    for(let k=i;k<i+3;k++)colors[k]*=ao
  }
  const geo=new T.BufferGeometry()
  geo.setIndex(idx)
  for(const [key,v,n] of [['position',pos,3],['uv',uv,2],['color',colors,3]])
    geo.setAttribute(key,new T.Float32BufferAttribute(v,n))
  geo.computeVertexNormals()
  const ridge=new T.Mesh(geo,granite())
  ridge.name='苍岩叠嶂'
  parent.add(ridge)
  buildFlora(parent,random,time,gust,sites)
}
