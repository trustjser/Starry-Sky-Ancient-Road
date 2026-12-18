export const SENTINEL_DURATION = Object.freeze({ rise:3, ignite:1.75, fall:2 })

// Spatial anchor: the furnace is the target, z=0 is the rider's plane.
const SWING = .48
const RELEASE = .14
const SWEEP = 0, RING = 1, CLEAVE = 2
export const MELEE_CONTACT = .55
export const MELEE_REACH = Object.freeze({ [SWEEP]:6.8, [CLEAVE]:4.8 })
export const MELEE_WIDTH = Object.freeze({ [SWEEP]:.85, [CLEAVE]:1.1 })

// Melee beats include an approach and a physical recovery. Ranged beats
// count their rest from the instant the wave reaches the rider.
const guardian = [
  { move:SWEEP,  wind:.94, rush:.55, swing:.54, recover:.35, damage:18 },
  { move:CLEAVE, wind:.77, rush:.37, swing:.62, recover:1.05, damage:24, follow:true },
  { move:RING,   wind:1.03, flight:1.25, rest:.28, damage:13 },
  { move:SWEEP,  wind:.76, rush:.5, swing:.5, recover:.86, damage:19, side:-1 },
  { move:SWEEP,  wind:1.08, flight:1.33, rest:.21, damage:12 },
  { move:CLEAVE, wind:1.34, flight:1.02, rest:.29, damage:17 }
]
const wrath = [
  { move:SWEEP,  wind:.66, rush:.44, swing:.46, recover:.28, damage:23 },
  { move:CLEAVE, wind:.57, rush:.33, swing:.5, recover:.27, damage:28, follow:true },
  { move:SWEEP,  wind:.42, rush:.33, swing:.48, recover:.95, damage:24, follow:true, side:-1 },
  { move:RING,   wind:.76,  flight:.92, rest:.12, damage:18 },
  { move:SWEEP,  wind:.49,  flight:.84, rest:.47, damage:24, follow:true },
  { move:CLEAVE, wind:1.08, flight:.94, rest:.21, damage:25 }
]

export function summon(g) {
  const max = {easy:40, normal:56, hard:76}[g.difficulty]
  g.boss = {
    type:'sentinel', x:0, y:2.6, z:-22, max, hp:max, lag:max,
    time:0, state:'rise', rage:false, age:0, stop:0,
    charge:0, strike:0, round:0, hit:0, stagger:0, perfect:0,
    move:SWEEP, side:1, follow:false, skill:'', incoming:0, melee:null
  }
  g.objects.length = g.rays.length = 0
  g.dragon = g.dash = g.vx = g.vy = 0
  g.hazard = null
  g.emit('summon',g.boss)
}

function cue(g,event) {
  const b = g.boss
  const e = g.emit(event,b)
  e.move = b.move
  e.follow = b.follow
  e.side = b.side
}

function transition(g,state,event) {
  const b = g.boss
  b.state = state
  b.time = b.wait = b.round = b.incoming = 0
  b.stagger = b.perfect = b.charge = b.strike = 0
  b.skill = ''
  b.follow = false
  b.melee = null
  g.objects.length = g.rays.length = 0
  g.vx = g.vy = 0
  cue(g,event)
}

export function wound(g,damage) {
  const b = g.boss
  if (b.state !== 'fight') return
  const counter = b.stagger > 0 || b.perfect > 0
  if (counter) damage *= 2
  const floor = b.rage ? 0 : b.max/2
  b.hp = Math.max(floor,b.hp-damage)
  b.hit = .14
  b.heavy = counter || damage >= 6 || b.hp === floor
  // Reserve full hit-stop for the finishing blow or the break itself.
  // Brief ordinary impacts must not keep interrupting the rider's evasions.
  b.stop = Math.max(b.stop,b.hp === floor ? .13 : b.heavy ? .05 : .008)
  cue(g,b.heavy ? 'crush' : 'hit')
  if (!b.hp) {
    g.stats.kills++
    transition(g,'fall','shatter')
  } else if (!b.rage && b.hp === floor) {
    b.rage = true
    transition(g,'ignite','ignite')
  }
}

function defend(g,shieldDuration,dashDuration) {
  const b = g.boss
  if (g.shield >= shieldDuration-.26) {
    b.stagger = 1.75
    b.stop = .11
    b.hit = .14
    b.heavy = true
    b.strike = b.charge = 0
    b.incoming = 0
    b.wait = .38
    b.skill = ''
    const pattern = b.rage ? wrath : guardian
    while (pattern[b.round % pattern.length].follow) b.round++
    for (const o of g.objects) if (o.vz) o.dead = true
    cue(g,'parry')
    return 'parry'
  } else if (g.dash >= dashDuration-.22) {
    b.perfect = .72
    b.stop = .075
    g.cd.dash = Math.min(g.cd.dash,2)
    cue(g,'evade')
    return 'evade'
  }
}

function commitMelee(g,attack,pattern) {
  const b = g.boss
  const wind = attack.wind+g.rules.warning*(b.follow ? .25 : .5)
  // Sample the rider once per beat. A dodge after the tell must stay valid,
  // even if the next beat catches up with the rider at the opposite rail.
  b.round++
  b.melee = {
    move:b.move, side:b.side, aimX:b.aimX, aimY:b.aimY,
    phase:'windup', u:0, elapsed:0, attack, wind,
    originX:b.x, originY:b.y, originZ:b.z,
    impact:wind+attack.rush+MELEE_CONTACT*attack.swing,
    chain:!!pattern[b.round%pattern.length].follow,
    contact:null, contactAge:0
  }
  b.incoming = b.melee.impact
  b.skill = (b.follow?'追击 · ':'')+(b.move===SWEEP?'横扫　上下避开':'重劈　左右避开')
  cue(g,'windup')
}

function resolveMelee(g,m,shieldDuration,dashDuration) {
  const b = g.boss
  const dx = g.x-m.aimX, dy = g.y-m.aimY
  const sweep = m.move === SWEEP
  m.hitX = g.x
  m.hitY = g.y
  if (b.z < -6 || Math.abs(sweep?dy:dx) >= MELEE_WIDTH[m.move] ||
      Math.abs(sweep?dx:dy) >= MELEE_REACH[m.move]) {
    m.contact = 'miss'
    g.stats.dodges++
    return
  }
  const protectedNow = g.invincible
  g.hurt(m.attack.damage,{x:g.x-(sweep?m.side:0),y:g.y+(sweep?0:1),z:-.75})
  m.contact = defend(g,shieldDuration,dashDuration) || (protectedNow?'block':'hit')
  if (m.contact === 'parry') m.chain = false
  if (m.contact === 'hit') {
    // Give the rider an impulse along the edge, then return control through
    // the normal flight damping and limits. No forced input lock.
    if (sweep) g.vx = 17*m.side
    else g.vy = -15
    b.stop = Math.max(b.stop,sweep?.075:.115)
    cue(g,'meleeHit')
  } else if (m.contact === 'block') {
    b.stop = Math.max(b.stop,.045)
    cue(g,'meleeBlock')
  }
}

const ease = t => t*t*(3-2*t)
const mix = (x,y,u) => x+(y-x)*u

function stepMelee(g,dt,shieldDuration,dashDuration) {
  const b = g.boss, m = b.melee
  const {wind,side,move,aimX:x,aimY:y,attack} = m
  const {rush,swing,recover} = attack
  const sweep = move === SWEEP
  const t = m.elapsed += dt
  const cut = t-wind-rush
  b.incoming = Math.max(0,m.impact-t)
  if (b.incoming < .53) b.skill = ''
  if (m.contact) m.contactAge += dt
  // Coil at the flank, close most of the distance, then drive the last
  // few metres with the weapon. Follow-ups stay inside the arena.
  const windX = x*.68-(sweep?side*3.4:1.6)
  const windY = y*.5+(sweep?1.5:5.1)
  const windZ = m.originZ+(b.follow?-1:-1.9)
  const readyX = x-(sweep?side*1.25:2.25)
  const readyY = y+(sweep?1.35:4.2)
  const endX = x+(sweep?side*2.9:-2.45)
  const endY = y+(sweep?1.58:.63)
  if (t < wind) {
    m.u = t/wind
    const a = b.charge = ease(m.u)
    b.x = mix(m.originX,windX,a)
    b.y = mix(m.originY,windY,a)
    b.z = mix(m.originZ,windZ,a)
  } else if (cut < 0) {
    if (m.phase !== 'rush') cue(g,'rush')
    m.phase = 'rush'
    m.u = (t-wind)/rush
    const a = ease(m.u**1.35)
    b.charge = 1
    b.x = mix(windX,readyX,a)
    b.y = mix(windY,readyY,a)+Math.sin(a*Math.PI)*(sweep?-.38:.82)
    b.z = mix(windZ,-7.65,a)
  } else if (cut < swing) {
    if (m.phase !== 'swing') cue(g,'melee')
    m.phase = 'swing'
    // Keep the contact pose on the actual edge during hit-stop, even if
    // the simulation step landed a little beyond the point of impact.
    m.u = !m.contact && t>=m.impact ? MELEE_CONTACT : cut/swing
    const a = ease(Math.min(1,m.u/.75))
    b.charge = 0
    b.strike = m.contact==='parry' ? 0 : 1-.55*m.u
    b.x = mix(readyX,endX,a)
    b.y = mix(readyY,endY,a)
    b.z = mix(-7.65,-4.65,a)
    if (!m.contact && t >= m.impact) resolveMelee(g,m,shieldDuration,dashDuration)
  } else {
    m.phase = 'recover'
    m.u = Math.min(1,(cut-swing)/recover)
    const parried = m.contact === 'parry'
    const a = ease(parried?Math.min(1,m.u*1.55):m.u)
    b.strike = parried ? 0 : .45*(1-a)
    b.x = mix(endX,m.chain?x+side*2.6:x*.38,a)
    b.y = mix(endY,m.chain?y*.55+2.65:parried?1:2.6,a)
    b.z = mix(-4.65,m.chain?-10:parried?-15:-22,a)
    if (m.u === 1) {
      b.melee = null
      if (!parried) b.wait = m.chain?0:.21
    }
  }
  if (m.contact==='parry') {
    const rebound = ease(Math.min(1,m.contactAge/.18))
    b.z -= 3.4*rebound*(m.phase==='recover'?1-ease(m.u):1)
  }
}

// Clip a blade's final step to z=0. Its lit edge is a segment, not a point:
// project the rider onto that segment, then test the radius of the hull.
export function advanceBlade(g,o,dt,shieldDuration,dashDuration) {
  const step = Math.min(dt,Math.max(0,o.flight-(o.age-dt)))
  o.x += o.vx*step
  o.y += o.vy*step
  o.z += o.vz*step
  if (o.age < o.flight) return
  o.dead = true
  if (o.wave.contact) return
  const dx = g.x-o.x, dy = g.y-o.y
  const ux = Math.cos(o.angle), uy = Math.sin(o.angle)
  const half = o.move === RING ? .72 : .95
  const along = Math.max(-half,Math.min(half,dx*ux+dy*uy))
  if (Math.hypot(dx-ux*along,dy-uy*along) < .68) {
    o.wave.contact = true
    // Supply the face of the incoming edge, so shield ripples travel forward.
    g.hurt(o.wave.damage,{x:o.x+ux*along,y:o.y+uy*along,z:-.4})
    defend(g,shieldDuration,dashDuration)
  } else if (--o.wave.remaining === 0) {
    g.stats.dodges++
  }
}

function volley(g,b,attack) {
  const {x,y,aimX,aimY,rage,move,follow} = b
  const duration = attack.flight+g.rules.warning*.35
  const wave = { damage:attack.damage, contact:false, remaining:0 }
  // Keep all fragments of one blade on one damage / deflection budget.
  function bolt(tx,ty,angle=0,offset=0) {
    const z = b.z+3
    const flight = duration+offset*.022
    wave.remaining++
    g.add('fire',x,y,z,{angle,vx:(tx-x)/flight,vy:(ty-y)/flight,vz:-z/flight,
      flight,rage,move,follow,wave})
  }
  if (move === SWEEP) {
    const count = rage ? 5 : 3
    for (let i=-count;i<=count;i++) bolt(aimX+i*1.85,aimY,0,Math.abs(i))
  } else if (move === RING) {
    const count = rage ? 16 : 10
    for (let i=0;i<count;i++) {
      const a = i*Math.PI*2/count
      const radius = rage && i%2 ? 1.85 : 3
      bolt(aimX+radius*Math.cos(a),aimY+radius*Math.sin(a),a+Math.PI/2)
    }
  } else {
    for (let i=-3;i<=3;i++) bolt(aimX,aimY+i*1.65,Math.PI/2,Math.abs(i))
    if (rage) for (let i=-5;i<=5;i++) if(i) bolt(aimX+i*1.8,aimY,0,Math.abs(i))
  }
  b.incoming = duration
  b.wait = duration+attack.rest
  b.round++
  b.skill = ''
  cue(g,'volley')
}

function advanceMotion(b,dt) {
  const lifting = b.move === CLEAVE ? 1.2 : b.move === RING ? .75 : -.52
  const sideStep = b.move === SWEEP ? b.side*1.85 : 0
  const cast = b.charge || b.strike
  const rush = Math.min(1,(1-b.strike)*3.5)
  const depth = b.strike ? -24+(b.move === RING ? 5 : 11)*rush : -22-b.charge*2
  const x = cast ? b.aimX*.36+sideStep*cast : Math.sin(b.time*.82)*(b.rage ? 3 : 2)
  const y = 2.6+.35*Math.sin(b.time*1.65)+lifting*cast
  b.x += (x-b.x)*(1-Math.exp(-dt*3))
  b.y += ((b.stagger ? 1 : y)-b.y)*(1-Math.exp(-dt*5))
  b.z += (depth-b.z)*(1-Math.exp(-dt*(b.strike ? 24 : 4)))
}

export function stepSentinel(g,dt,shieldDuration,dashDuration) {
  const b = g.boss
  b.time += dt
  b.age += dt
  b.lag = Math.max(b.hp,b.lag-dt*b.max*.32)
  b.hit = Math.max(0,b.hit-dt)
  if (b.state === 'fall') {
    if (b.time >= SENTINEL_DURATION.fall) {
      g.boss = null
      g.bossDefeated = true
    }
    return
  }
  if (b.state !== 'fight') {
    const duration = SENTINEL_DURATION[b.state]
    if (b.state === 'ignite') {
      const home = 1-Math.exp(-dt*3)
      b.x -= b.x*home
      b.y += (2.6-b.y)*home
      b.z += (-22-b.z)*home
    }
    b.charge = Math.min(1,b.time/duration)
    if (b.time < duration) return
    transition(g,'fight','awaken')
    return
  }
  b.perfect = Math.max(0,b.perfect-dt)
  b.stagger = Math.max(0,b.stagger-dt)
  if (b.melee) {
    stepMelee(g,dt,shieldDuration,dashDuration)
    return
  }
  b.incoming = Math.max(0,b.incoming-dt)
  b.strike = Math.max(0,b.strike-dt/SWING)
  advanceMotion(b,dt)
  if (b.stagger > 0) return
  b.wait -= dt
  if (b.wait > 0) return
  const pattern = b.rage ? wrath : guardian
  const attack = pattern[b.round%pattern.length]
  if (!b.skill) {
    b.move = attack.move
    b.follow = !!attack.follow
    b.side = attack.side ?? (b.round%2 ? -1 : 1)
    b.aimX = g.x
    b.aimY = g.y
    if (attack.rush) {
      commitMelee(g,attack,pattern)
      return
    }
    b.skill = ['横斩　上下避开','星葬　留在阵心',b.rage?'十字断　斜向避开':'落戈　左右避开'][b.move]
    if (b.follow) b.skill = '追击 · '+b.skill
    cue(g,'windup')
  }
  // Wind, commit, release when the weapon passes through the foreground.
  if (b.strike) {
    if (b.strike <= 1-RELEASE/SWING) volley(g,b,attack)
  } else {
    const wind = attack.wind+g.rules.warning*(b.follow ? .25 : .5)
    b.charge = -b.wait/wind
    if (b.charge >= 1) {
      b.charge = 0
      b.strike = 1
    }
  }
}
