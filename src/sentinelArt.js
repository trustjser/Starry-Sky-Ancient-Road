import * as T from 'three'
import { mesh, texture, lightMat } from './scenery.js'

// A strip of cold skylight and a warm forge reflected in the bevels.
// The GLB has no UVs. Sample pits and striations in each plate's local space.
export function temper(model) {
  const reflection = texture(512,(ctx,w)=>{
    const g = ctx.createLinearGradient(0,0,0,256)
    for (const [p,c] of [[0,'#354354'],[.23,'#b8cfe5'],[.42,'#253143'],[.49,'#090c12'],[.57,'#99623a'],[.64,'#201916'],[1,'#080707']]) g.addColorStop(p,c)
    ctx.fillStyle=g
    ctx.fillRect(0,0,w,256)
    ctx.fillStyle='#fff3cf'
    ctx.fillRect(84,48,38,86)
    ctx.fillRect(329,12,12,118)
  },256)
  reflection.mapping=T.EquirectangularReflectionMapping
  const grain=texture(256,(c,w)=>{
    const data=c.createImageData(w,w)
    for(let i=0;i<data.data.length;i+=4){
      data.data[i]=Math.random()*255
      data.data[i+3]=255
    }
    c.putImageData(data,0,0)
  })
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.colorSpace=T.NoColorSpace
  for(const [name,color,roughness] of [
    ['BossBronzeDark',0x67584a,.39],['BossBronzeGilt',0xd5a055,.31],['BossStoneRuins',0x373835,.82]
  ]){
    const mat=model.materials[name]
    if(!mat) continue
    mat.color.setHex(color)
    mat.roughness=roughness
    mat.envMap=reflection
    mat.envMapIntensity=1.48
    mat.onBeforeCompile=s=>{
      s.uniforms.patina={value:grain}
      s.vertexShader='varying vec3 plate;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nplate=position;')
      s.fragmentShader='uniform sampler2D patina; varying vec3 plate;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 st=plate.xy+plate.z*vec2(.59,.78);
        float pit=texture2D(patina,st*.44).r;
        float stain=texture2D(patina,st*.036).r;
        float scar=texture2D(patina,st*vec2(.068,1.45)).r;
        float oxide=smoothstep(.58,.94,stain*.74+pit*.26);
        diffuseColor.rgb*=.68+pit*.48+scar*.25;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.065,.055),oxide*.78);
        roughnessFactor=clamp(roughnessFactor+.27*oxide+.28*(scar-.5)+.23*(pit-.5),.19,.94);
      `)
    }
  }
}

// Broken columns recede into the mist. Shared geometry keeps the arena to two draws.
export function ruins(scene) {
  const basalt=texture(256,(c,w)=>{
    c.fillStyle='#544d48'
    c.fillRect(0,0,w,w)
    for(let i=0;i<6500;i++){
      c.fillStyle=i%2?'#16151650':'#9888772a'
      c.fillRect(Math.random()*w,Math.random()*w,1+Math.random()*4,Math.random()*13)
    }
    c.fillStyle='#121216'
    for(let y=0;y<w;y+=32)c.fillRect(0,y,w,1)
    for(let x=0;x<w;x+=32)c.fillRect(x,0,2,w)
  })
  basalt.wrapT=T.RepeatWrapping
  basalt.repeat.y=3
  const stone=new T.MeshStandardMaterial({map:basalt,bumpMap:basalt,bumpScale:.65,roughness:.94,flatShading:true})
  const shafts=new T.InstancedMesh(new T.CylinderGeometry(.84,1,1,8),stone,72)
  const block=new T.Object3D()
  for(let i=0;i<24;i++){
    const side=i%2?1:-1, d=Math.floor(i/2)
    const x=side*(12+d*2.8+Math.sin(i*72)*4),z=-19-d*5.2
    const top=-7+Math.sin(i*45)*8+d*.95
    for(let j=0;j<3;j++){
      block.position.set(x,top+[-21,0,-1.4][j],z)
      block.scale.set(1,1,1).multiplyScalar(j===0?1.8:2.1)
      block.scale.y=j===0?42:.54
      block.rotation.set(0,i,.025*Math.sin(i*7))
      block.updateMatrix()
      shafts.setMatrixAt(3*i+j,block.matrix)
    }
  }
  scene.add(shafts)
  const dust=new T.BufferGeometry()
  const data=Float32Array.from({length:1350*3},()=>Math.random())
  dust.setAttribute('position',new T.BufferAttribute(data,3))
  const embers=new T.Points(dust,new T.ShaderMaterial({
    uniforms:{time:{value:0},rage:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float time;
      varying float brightness;
      void main(){
        vec3 p=position;
        p.y=fract(p.y+time*(.025+.054*p.z));
        p.x+=.035*sin(time+p.z*100.)+.05*p.y;
        vec4 v=modelViewMatrix*vec4((p.x-.5)*80.,p.y*39.-17.,-p.z*52.,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(83./-v.z,1.,5.);
        brightness=sin(p.y*3.14159)*(.54+.46*sin(time*3.+position.x*221.));
      }`,
    fragmentShader:`
      uniform float rage;
      varying float brightness;
      void main(){
        float f=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(mix(vec3(.86,.57,.26),vec3(3.,.48,.06),rage),brightness*f*f);
      }`
  }))
  embers.frustumCulled=false
  scene.add(embers)
  return (t,rage)=>{
    embers.material.uniforms.time.value=t
    embers.material.uniforms.rage.value=+rage
  }
}

// Curved, tapered edge with a fading wake, aligned with the damaging plane.
export function bladeWave(){
  const root=new T.Group()
  const path=new T.PlaneGeometry(1,1,32,8)
  const pos=path.attributes.position
  for(let i=0;i<pos.count;i++){
    const u=2*pos.getX(i),v=pos.getY(i)+.5
    const tongue=.88+.14*Math.sin(u*12)+.08*Math.sin(u*37)
    pos.setXYZ(i,u*(1.1+.25*v),(.15+1.12*v*tongue)*(1-u*u),-u*u*.28-v*3.1)
  }
  const mat=lightMat(null,0xff9131)
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 trail;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntrail=uv;')
    s.fragmentShader='varying vec2 trail;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float edge=exp(-trail.y*22.);
      float filaments=sin(67.*trail.x+sin(trail.y*6.+trail.x*11.)*3.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.06,.008),smoothstep(0.,.65,trail.y));
      diffuseColor.rgb+=vec3(4.,2.,.85)*edge;
      diffuseColor.a*=.76+.24*filaments;
      diffuseColor.a*=pow(max(0.,1.-trail.y),1.3)*(1.-pow(abs(trail.x*2.-1.),6.));
    `)
  }
  mat.forceSinglePass=true
  mesh(root,path,mat)
  const spine=mesh(root,new T.OctahedronGeometry(1),new T.MeshBasicMaterial())
  spine.scale.set(1,.056,.15)
  return {root,update(o){
    root.rotation.set(0,0,o.angle)
    root.scale.setScalar(Math.min(1,.15+o.age*2.6))
    mat.color.setHex(o.rage?0xff2406:0xff8c26).multiplyScalar(2.1)
    spine.material.color.setHex(o.rage?0xff5a22:0xffd07c).multiplyScalar(3)
  }}
}
