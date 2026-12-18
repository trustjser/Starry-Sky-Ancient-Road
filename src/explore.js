// Fixed east/north coordinates. The same catalogue drives the 3D landmarks,
// navigation, encounter bounds and the interactive star chart.
import { Voyage, clamp } from './voyage.js'
import { advanceEncounter } from './hazards.js'

export const stars = [
  { name:'摇光', title:'望舒台', east:272, north:-78, color:0x76eddb, reward:'magnet', lore:'月华凝成一座玉台。靠近台心，唤醒第一缕星光。' },
  { name:'开阳', title:'赤霄剑冢', east:134, north:20, color:0xff915a, reward:'power', guards:2, lore:'赤霄断剑悬于虚空。在剑冢旁击退两只守阵异兽。' },
  { name:'玉衡', title:'紫微雷泽', east:4, north:36, color:0xc6acff, reward:'elixir', hazard:'pulsar', lore:'雷泽深处有星辰在呼吸。留在阵中抵御两轮脉冲。' },
  { name:'天权', title:'龙门古阙', east:-122, north:5, color:0xffce70, reward:'power', guards:3, lore:'龙门沉寂万年。在古阙旁击退三只守阵异兽。' },
  { name:'天玑', title:'青莲渡', east:-282, north:-52, color:0x61ffd0, reward:'elixir', lore:'虚空生青莲。靠近莲心拾取星印，神泉将补充气血。' },
  { name:'天璇', title:'归墟之眼', east:-363, north:110, color:0xff794e, reward:'magnet', hazard:'blackHole', lore:'万物归于一线。留在阵中抵御引力，行字秘可脱身。' },
  { name:'天枢', title:'太初仙宫', east:-165, north:153, color:0xffe6aa, reward:'power', guards:4, lore:'群星拱卫天枢。在仙宫旁击退四只守阵异兽。' }
]
export const edges = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]]
export const trialTime = 9
const { sin,cos,hypot,atan2,exp } = Math
const delta = a => atan2(sin(a),cos(a))
const ease = (a,b,k,dt) => a+(b-a)*(1-exp(-k*dt))
const distance = (a,b) => hypot(a.east-b.east,a.north-b.north)

function treasures(){
  const items = []
  const put = (east,north,type) => items.push({east,north,type,id:items.length+1,y:0,ready:0})
  for(const [from,to] of [[-1,0],...edges]){
    const a = stars[from] || {east:272,north:-206}, b = stars[to]
    for(let i=1;i<=5;i++){
      const k = .16+.125*i
      put(a.east+(b.east-a.east)*k,a.north+(b.north-a.north)*k,
        i===3 ? stars[to].reward : 'orb')
    }
  }
  return items
}

export class Exploration extends Voyage {
  constructor(random = Math.random, options = {}){
    super(random,options)
    this.exploring = true
    this.east = 272
    this.north = -206
    this.heading = this.thrust = this.turn = 0
    this.skyDistance = 0
    this.target = 0
    this.pilot = false
    this.seals = new Set(stars.map((_,i)=>i).filter(i=>options.stamps?.includes(i)))
    this.active = -1
    this.trial = this.defeated = 0
    this.treasures = treasures()
    this.loot = []
    this.nextPatrol = 20
    this.retarget()
    this.launch()
    this.emit('explore')
  }

  range(i=this.target){ return distance(this,stars[i]) }

  bearing(i=this.target){
    const site=stars[i]
    return delta(atan2(site.east-this.east,site.north-this.north)-this.heading)
  }

  retarget(){
    if(this.seals.size===stars.length)return
    let nearest=Infinity
    stars.forEach((_,i)=>{
      if(!this.seals.has(i) && this.range(i)<nearest){
        nearest=this.range(i)
        this.target=i
      }
    })
  }

  navigate(i){
    if(!stars[i]||this.phase!=='flight')return
    this.target=i
    this.pilot=true
  }

  steer(dt,input){
    if(input.x||input.y)this.pilot=false
    let turn=input.x||0, drive=input.y||0
    if(this.pilot){
      const angle=this.bearing()
      turn=clamp(angle*2.5,-1,1)
      drive=clamp((this.range()-17)/14,0,1)*clamp(1-Math.abs(angle),0,1)
      if(this.range()<18 && Math.abs(angle)<.1)this.pilot=false
    }
    this.turn=ease(this.turn,turn,10,dt)
    if(this.hazard){
      this.x=clamp(this.x+turn*dt*10,-6,6)
    }
    this.thrust=ease(this.thrust,drive,6,dt)
    this.heading=delta(this.heading+this.turn*1.89*dt)
    this.vx=this.turn*10
    this.vy=ease(this.vy,8*(input.lift||0),10,dt)
    this.y=clamp(this.y+this.vy*dt,-3.6,3.6)
    const velocity=this.dash?48:(this.thrust<0?14:23)*this.thrust
    this.speed=Math.abs(velocity)
    this.distance+=this.speed*dt
    this.east=clamp(this.east+sin(this.heading)*velocity*dt,-440,440)
    this.north=clamp(this.north+cos(this.heading)*velocity*dt,-260,260)
    const region=clamp((90-this.east)/350,0,1)+clamp((this.north-50)/100,0,1)
    this.skyDistance=ease(this.skyDistance,region*1000,1.2,dt)
    this.stage=this.skyDistance<956?0:this.skyDistance<1956?1:2
  }

  // Project fixed pickups into the rider's local frame. They remain where
  // they were left when turning around, and respawn after a full minute.
  projectLoot(){
    this.loot.length=0
    const c=cos(this.heading),s=sin(this.heading)
    for(const o of this.treasures){
      if(o.ready>this.t)continue
      const de=o.east-this.east,dn=o.north-this.north
      o.x=c*de-s*dn
      o.z=-s*de-c*dn
      if(hypot(de,dn,this.y)<(this.magnet?15:3.4)){
        o.ready=this.t+60
        this.collect(o.type,o)
      }else if(o.z<3&&o.z>-90&&Math.abs(o.x)<55)this.loot.push(o)
    }
  }

  guard(site){
    const eye=this.random()<.46
    const x=(this.random()-.5)*5
    const y=(this.random()-.5)*1.7
    this.add(eye?'eye':'wyvern',x,y,-47,{homeX:x,homeY:y,side:x<0?-1:1,hp:eye?4:3,site})
  }

  destroy(o){
    super.destroy(o)
    if(this.active>=0 && this.active===o.site)this.defeated++
  }

  awaken(i){
    this.seals.add(i)
    if(this.target===i)this.pilot=false
    this.hazard=null
    this.objects=this.objects.filter(o=>o.type==='shot')
    this.collect(stars[i].reward)
    this.emit('seal').site=i
    if(this.target===i)this.retarget()
  }

  encounter(dt){
    const i=stars.findIndex((_,index)=>this.range(index)<(this.active===index?52:32))
    if(i!==this.active){
      this.active=i
      this.trial=this.defeated=0
      this.hazard=null
      this.nextPatrol=this.t+6
      if(i>=0){
        this.objects=this.objects.filter(o=>o.type==='shot')
        this.nextGuard=this.t
        if(!this.seals.has(i))this.emit('enter').site=i
      }
    }
    if(i<0){
      if(this.t>this.nextPatrol && this.speed>2){
        this.guard(-1)
        this.nextPatrol=this.t+7*this.rules.enemySpacing
      }
      return
    }
    if(this.seals.has(i))return
    const site=stars[i]
    if(site.guards){
      if(this.defeated>=site.guards)this.awaken(i)
      else if(this.t>=this.nextGuard){
        this.guard(i)
        this.nextGuard=this.t+1.9*this.rules.enemySpacing
      }
    }else if(site.hazard){
      if(!this.hazard){
        this.hazard={type:site.hazard,side:1,x:2.75,y:.92,cycle:-1,radius:-1,cooldown:0}
        if(site.hazard==='blackHole')this.emit('warning',this.hazard)
      }
      this.trial+=dt
      if(this.trial>=trialTime)this.awaken(i)
      else advanceEncounter(this,dt,this.trial/trialTime)
    }else if(this.range(i)<21)this.awaken(i)
  }

  descend(){
    if(this.seals.size!==stars.length||this.phase!=='flight')return
    this.phase='win'
    this.hazard=null
    this.objects.length=this.loot.length=0
    this.speed=this.shield=this.dash=this.vx=this.vy=0
    this.nova=this.heal=this.magnet=this.power=0
    this.emit('win')
  }

  tick(dt,input={}){
    if(dt<=0)return
    if(this.phase!=='flight')return super.tick(dt,input)
    this.t+=dt
    this.elapsed+=dt
    this.stepTimers(dt)
    if(!this.hazard)this.x=ease(this.x,0,5,dt)
    this.steer(dt,input)
    if(input.shot)this.cast('shot')
    this.projectLoot()
    this.encounter(dt)
    if(this.phase==='flight')this.updateBodies(dt)
  }
}
