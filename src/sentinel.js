// The target is the furnace, in rider-relative coordinates.
export function summon(g) {
  const max = {easy:40, normal:56, hard:76}[g.difficulty]
  g.boss = {type:'sentinel',x:0,y:2.6,z:-22,max,hp:max,time:0,state:'rise',rage:false,
    charge:0,strike:0,round:0,hit:0,stagger:0,stop:0,move:0,age:0,lag:max}
  g.objects.length = g.rays.length = 0
  g.dragon = g.dash = 0
  g.hazard = null
  g.emit('summon',g.boss)
}

function transition(g,state,event) {
  const b = g.boss
  b.state = state
  b.stagger = b.time = b.charge = b.strike = b.round = 0
  b.skill = ''
  g.objects.length = g.rays.length = 0
  g.emit(event,b)
}

export function wound(g,damage) {
  const b = g.boss
  if (b.state !== 'fight') return
  const heavy = damage >= 6 || b.stagger > 0
  if (b.stagger > 0) damage *= 2
  b.hp = Math.max(b.rage ? 0 : b.max/2,b.hp-damage)
  b.hit = .14
  b.stop = heavy ? .065 : .018
  b.heavy = heavy
  g.emit(heavy ? 'crush' : 'hit',b)
  if (!b.hp) {
    g.stats.kills++
    transition(g,'fall','shatter')
  } else if (!b.rage && b.hp <= b.max/2) {
    b.rage = true
    transition(g,'ignite','ignite')
  }
}

// A timed guard repels the entire wave. Holding an older shield still blocks damage.
export function guardSentinel(g,shieldDuration) {
  const b = g.boss
  if (!b || b.state !== 'fight' || g.shield < shieldDuration-.26 || b.stagger) return
  for (const o of g.objects) if (o.vz) o.dead = true
  b.stagger = 1.75
  b.stop = .105
  b.hit = .14
  b.heavy = true
  b.strike = b.charge = 0
  b.wait = .45
  b.skill = ''
  g.emit('parry',b)
}

function volley(g,b) {
  const {x,y,aimX,aimY,rage} = b
  const z = -12.5
  const duration = (rage ? 1.02 : 1.32) + g.rules.warning*.45
  // The flanks trail the centre in depth, meeting the rider along a curved edge.
  function bolt(tx,ty,angle=0,offset=0) {
    const flight = duration+offset*.026
    g.add('fire',x,y,z,{angle,vx:(tx-x)/flight,vy:(ty-y)/flight,vz:-z/flight,rage})
  }
  if (b.round%3 === 0) {
    // A horizontal fan, dodged vertically.
    const count = rage ? 5 : 3
    for(let i=-count;i<=count;i++) bolt(aimX+i*1.85,aimY,0,Math.abs(i))
  } else if (b.round%3 === 1) {
    // Hollow corona with a safe eye. In rage the inner spokes close in.
    const count = rage ? 16 : 10
    for(let i=0;i<count;i++) {
      const a = i*Math.PI*2/count
      const radius = rage && i%2 ? 1.85 : 3
      bolt(aimX+radius*Math.cos(a),aimY+radius*Math.sin(a),a+Math.PI/2)
    }
  } else {
    for(let i=-3;i<=3;i++) bolt(aimX,aimY+i*1.65,Math.PI/2,Math.abs(i))
    if(rage) for(let i=-4;i<=4;i++) if(i) bolt(aimX+i*1.8,aimY,0,Math.abs(i))
  }
  g.emit('volley',b)
}

export function stepSentinel(g,dt) {
  const b = g.boss
  b.time += dt
  b.age += dt
  b.lag = Math.max(b.hp,b.lag-dt*b.max*.32)
  b.hit = Math.max(0,b.hit-dt)
  if (b.state === 'fall') {
    if (b.time >= 2) {
      g.boss = null
      g.bossDefeated = true
    }
    return
  }
  if (b.state !== 'fight') {
    const duration = b.rage ? 1.75 : 3
    b.charge = Math.min(1,b.time/duration)
    if (b.time < duration) return
    transition(g,'fight','awaken')
    b.wait = 0
    return
  }
  if (b.stagger > 0) {
    b.stagger = Math.max(0,b.stagger-dt)
    b.y += (1-b.y)*dt*6
    return
  }
  // Commit to the bearing at wind-up. Close distance on release, then recover.
  const drift = Math.sin(b.time*.72)*(b.rage ? 3 : 2)
  b.x += ((b.skill ? b.aimX*.52 : drift)-b.x)*dt*2
  b.y += (2.6+.45*Math.sin(b.time*1.6)-b.y)*dt*4
  b.z += ((b.strike > .35 ? -13 : -22-b.charge*2)-b.z)*Math.min(1,dt*(b.strike>.35 ? 13 : 2.8))
  b.strike = Math.max(0,b.strike-dt*3)
  b.wait -= dt
  if (b.wait > 0) return
  const windup = [1.25,1.5,1.82][b.round%3]*(b.rage ? .79 : 1)+g.rules.warning*.6
  if (!b.skill) {
    b.move = b.round%3
    b.aimX = g.x
    b.aimY = g.y
    b.skill = ['横斩　上下避开','星葬　留在阵心',b.rage?'十字断　斜向避开':'落戈　左右避开'][b.round%3]
    g.emit('windup',b)
  }
  b.charge = -b.wait/windup
  if (b.charge >= 1) {
    volley(g,b)
    b.round++
    b.skill = ''
    b.charge = 0
    b.strike = 1
    b.wait = b.rage ? 1.34 : 1.96
  }
}
