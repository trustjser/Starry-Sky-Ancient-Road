import { advanceBlade, summon, stepSentinel, wound } from './sentinel.js'
import { initHazards, stepHazards } from './hazards.js'
import {
  DIFFICULTIES, HEAL_DURATION, NOVA_DURATION, NOVA_RADIUS, RELIC_DURATION,
  isPickup, spawnRelics
} from './arts.js'

// The origin follows the rider. Objects approach along +Z.
export const ROUTE = 3000
const BOSS_GATE = ROUTE - 90
export const INTRO = 10
export const ARRIVAL = 12
export const LANDING = 5
export const RIDE = 15
export const REVEAL = 4.5
export const X_LIMIT = 6
export const Y_LIMIT = 2.5
export const SHIELD_DURATION = 3
const DASH_DURATION = 1.25
const RAY_RADIUS = 1.07
export const cooldown = { shot: 0.26, shield: 9, dash: 5, nova: 12, heal: 16 }
export const stages = ['星空古路', '葬星渊', '北斗天门']
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
const chase = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt))

function impactDirection(rider, source) {
  const x = source.x - rider.x, y = source.y - rider.y, z = source.z ?? 0
  const length = Math.hypot(x, y, z)
  // A centred hit with no bearing comes from ahead along the flight path.
  if (length < 1e-6 || !Number.isFinite(length)) return { x: 0, y: 0, z: -1 }
  return { x: x / length, y: y / length, z: z / length }
}

export class Voyage {
  constructor(random = Math.random, { difficulty = 'normal' } = {}) {
    this.random = random
    this.difficulty = Object.hasOwn(DIFFICULTIES, difficulty) ? difficulty : 'normal'
    this.rules = DIFFICULTIES[this.difficulty]
    this.phase = 'intro'
    this.t = this.elapsed = this.distance = this.stage = 0
    this.hp = 100
    this.x = this.y = this.vx = this.vy = this.speed = 0
    this.shield = this.dash = this.dragon = this.grace = 0
    this.nova = this.heal = this.magnet = this.power = 0
    this.cd = Object.fromEntries(Object.keys(cooldown).map(skill => [skill, 0]))
    this.stats = { kills: 0, orbs: 0, rides: 0, dodges: 0, relics: 0 }
    this.objects = []
    this.rays = []
    this.events = []
    this.nextEnemy = 42
    this.nextOrb = 104
    this.nextCache = 0
    this.nextRay = 248
    this.nextDragon = 552
    this.serial = 0
    this.arrival = 0
    initHazards(this)
  }

  emit(name, obj = this) {
    const event = { name, x: obj.x, y: obj.y, z: obj.z || 0, type: obj.type }
    this.events.push(event)
    return event
  }

  add(type, x, y, z, extra = {}) {
    this.objects.push({ id: ++this.serial, type, x, y, z, age: 0, ...extra })
  }

  get invincible() { return Math.max(this.shield, this.dragon, this.dash, this.grace) > 0 }
  get revealing() { return this.dragon > RIDE - REVEAL }

  hurt(amount, source = this) {
    if (this.invincible) {
      if (this.grace <= 0) {
        const event = this.emit('block')
        if (this.shield > 0) event.direction = impactDirection(this, source)
      }
      return
    }
    this.hp = Math.max(0, this.hp - Math.round(amount * this.rules.damage))
    this.grace = 1.2
    this.emit('damage')
    if (this.hp === 0) {
      this.phase = 'loss'
      this.emit('loss')
    }
  }

  cast(skill) {
    if (this.phase !== 'flight' || this.revealing || this.cd[skill] !== 0) return
    if (this.boss && this.boss.state !== 'fight') return
    if (skill === 'shot') {
      const from = (this.serial % 2 ? -1 : 1) * 0.84
      // Lock on to the closest approaching enemy; firing in open space is allowed.
      let target = this.boss?.state === 'fight' ? this.boss : null
      for (const o of this.objects) {
        if (o.hp > 0 && o.z >= -32 && o.z < 0 && (!target || o.z > target.z)) target = o
      }
      this.add('shot', this.x + from, this.y + 0.4, -0.25, {
        target, side:Math.sign(from), dx:0, dy:0, damage:this.power > 0 ? 2 : 1
      })
    } else if (skill === 'shield') {
      this.shield = SHIELD_DURATION
    } else if (skill === 'dash') {
      this.dash = DASH_DURATION
    } else if (skill === 'nova') {
      this.nova = NOVA_DURATION
      if (this.boss) wound(this, 6)
      for (const o of this.objects) {
        if (o.dead || !(o.hp > 0 || o.type === 'fire')) continue
        if (Math.hypot(o.x - this.x, o.y - this.y, o.z) > NOVA_RADIUS) continue
        if (o.type === 'fire') o.dead = true
        else this.destroy(o)
      }
      this.objects = this.objects.filter(o => !o.dead)
      if (this.boss && !this.boss.melee && !this.objects.some(o => o.type==='fire' && o.vz)) this.boss.incoming = 0
    } else if (skill === 'heal') {
      this.heal = HEAL_DURATION
      this.restore(12)
    }
    this.cd[skill] = cooldown[skill]
    this.emit(skill)
  }

  restore(amount) {
    this.hp = Math.min(100, this.hp + Math.round(amount * this.rules.recovery))
  }

  collect(type, item = this) {
    if (this.phase !== 'flight' || !isPickup(type)) return
    if (type === 'orb') {
      this.stats.orbs++
      this.restore(5)
      for (const s in this.cd) this.cd[s] = Math.max(0, this.cd[s] - .5)
    } else {
      this.stats.relics++
      if (type === 'elixir') this.restore(20)
      else this[type] = RELIC_DURATION
    }
    this.emit(type, item).type = type
  }

  stepTimers(dt) {
    const before = this.heal
    for (const s of ['shield','dash','dragon','grace','nova','heal','magnet','power']) {
      this[s] = Math.max(0, this[s] - dt)
    }
    if (before > 0) {
      // Difference of remaining points gives the same integer healing at any frame rate.
      const rate = 4 * this.rules.recovery
      this.hp = Math.min(100, this.hp + Math.round(rate * before) - Math.round(rate * this.heal))
    }
    for (const s in this.cd) this.cd[s] = Math.max(0, this.cd[s] - dt)
  }

  launch() {
    this.t = INTRO
    this.phase = 'flight'
    this.emit('launch')
  }

  startBossTest() {
    this.bossTest = true
    this.phase = 'flight'
    this.t = INTRO
    this.stage = stages.length - 1
    this.distance = BOSS_GATE
    summon(this)
  }

  replayArrival() {
    if (this.phase !== 'win') return
    this.arrival = 0
    this.emit('win')
  }

  skipArrival() {
    if (this.phase === 'win' && this.arrival < ARRIVAL) this.arrival = ARRIVAL
  }

  board() {
    this.dragon = RIDE
    this.stats.rides++
    this.objects.length = this.rays.length = 0
    this.dash = this.shield = this.nova = 0
    this.emit('dragon')
  }

  populate() {
    const d = this.distance, r = this.random
    if (d > ROUTE - 140) return
    if (!this.hazard && d >= this.nextDragon) {
      this.nextDragon += 880
      if (r() < 0.38) this.board()
    }
    spawnRelics(this)
    // Don't accumulate a backlog of threats while the camera is away.
    if (this.revealing) {
      this.nextEnemy = Math.max(this.nextEnemy,d+15)
      this.nextOrb = Math.max(this.nextOrb,d+32)
      this.nextRay = Math.max(this.nextRay,d+215)
      return
    }
    if (!this.hazard && d >= this.nextEnemy) {
      const eye = d > 300 && r() < 0.45
      const x = (r() - 0.5) * 10, y = (r() - 0.5) * 4
      this.add(eye ? 'eye' : 'wyvern', x, y, -64, { hp: eye ? 4 : 3, homeX:x, homeY:y, side:x<0?-1:1 })
      this.nextEnemy += (102 - 19 * this.stage + r() * 30) * this.rules.enemySpacing
    }
    if (d >= this.nextOrb) {
      const x = (r() - 0.5) * 9, y = (r() - 0.5) * 3.6
      for (let i = 0; i < 3; i++)
        this.add('orb', x + i * 0.34, y + i * 0.16, -55 - i * 6)
      this.nextOrb += 259 + r() * 52
    }
    if (!this.hazard && d >= this.nextRay) {
      const axis = r() < 0.5 ? 'x' : 'y'
      const warn = 2.2 - 0.22 * this.stage + this.rules.warning
      this.rays.push({ axis, pos:this[axis], time:-warn })
      if (this.stage === 2 && r() > 0.5) {
        const other = axis === 'x' ? 'y' : 'x'
        this.rays.push({ axis:other, pos:this[other], time:-warn })
      }
      this.emit('warning')
      this.nextRay += 268 - 25 * this.stage + r() * 50
    }
  }

  updateRays(dt) {
    for (const ray of this.rays) {
      if (this.phase !== 'flight') break
      ray.time += dt
      if (ray.time < 0) continue
      if (!ray.fired) { this.emit('laser'); ray.fired = true }
      const offset = ray.pos - this[ray.axis]
      if (!ray.hit && Math.abs(offset) < RAY_RADIUS) {
        ray.hit = true
        // The fissure shader sends plasma along +X (horizontal) or +Y
        // (vertical). Use the entry point of its spine on the collision circle.
        const reach = Math.sqrt(RAY_RADIUS * RAY_RADIUS - offset * offset)
        this.hurt(24, ray.axis === 'x'
          ? { x: ray.pos, y: this.y - reach, z: .12 }
          : { x: this.x - reach, y: ray.pos, z: .12 })
      }
      if (ray.time >= 0.55 && !ray.hit) this.stats.dodges++
    }
    this.rays = this.rays.filter(ray => ray.time < 0.55)
  }

  updateBodies(dt) {
    for (const o of this.objects) {
      if (this.phase !== 'flight') break
      o.age += dt
      if (o.dead) continue
      if (o.type === 'shot') {
        const target = o.target
        const step = dt * 87
        const prevX=o.x,prevY=o.y
        o.x+=o.side*dt*22*Math.cos(Math.min(3.14,o.age*11))
        o.y+=dt*11*Math.sin(o.age*16+.65)
        // A change of exploration site can dismiss a guard mid-volley.
        if (target && !target.dead && target.z < 1 && (target === this.boss || this.objects.includes(target))) {
          const fraction = Math.min(1, step / Math.max(0.01, o.z - target.z))
          o.x += (target.x - o.x) * fraction
          o.y += (target.y - o.y) * fraction
          if (o.z - step < target.z + 0.95) {
            o.dead = true
            if (target === this.boss) { wound(this,o.damage); continue }
            target.hp -= o.damage ?? 1
            if (target.hp <= 0) this.destroy(target)
            else this.emit('hit', target)
          }
        }
        o.dx=(o.x-prevX)/step
        o.dy=(o.y-prevY)/step
        o.z -= step
        if (o.z < -92) o.dead = true
        continue
      }
      if (isPickup(o.type)) {
        o.z += this.speed * dt
        if (this.magnet > 0 && Math.hypot(o.x-this.x, o.y-this.y, o.z) < 15) {
          o.x = chase(o.x, this.x, 18, dt)
          o.y = chase(o.y, this.y, 18, dt)
          o.z = chase(o.z, 0, 7, dt)
        }
        if (Math.hypot(o.x-this.x, o.y-this.y, o.z) < 1.85) {
          o.dead = true
          this.collect(o.type, o)
        }
      } else if (o.type === 'fire') {
        if (o.vz) {
          advanceBlade(this,o,dt,SHIELD_DURATION,DASH_DURATION)
          continue
        }
        o.z += (22 + this.speed * 0.42) * dt
        if (o.z < -5) {
          o.x += (o.toX - o.x) * dt * 5
          o.y += (o.toY - o.y) * dt * 5
        }
        if (Math.hypot(o.x-this.x, o.y-this.y, o.z) < 1.15) {
          o.dead = true
          this.hurt(13, o)
        }
      } else {
        // A banking entrance, a wind-up, then a dive along the last known bearing.
        const prevX=o.x,prevY=o.y
        const side=o.side??1
        const dive=clamp((o.z+17)/7,0,1)
        const approach=clamp((-o.z-20)/44,0,1)
        o.z+=(10+approach*22+dive*dive*36+this.speed*.29)*dt
        o.charge=clamp((o.z+35)/15,0,1)*(1-dive)
        o.strike=dive
        if(o.z>-29 && o.z<-9){
          o.homeX=chase(o.homeX,this.x,2.75,dt)
          o.homeY=chase(o.homeY,this.y,2.75,dt)
        }
        const a=o.age*3.23+o.id
        o.x=o.homeX+side*(approach*11+Math.sin(a)*(1.8-dive*1.65))
        o.y=o.homeY+approach*3.3+Math.cos(a*1.35)*(1.3-dive*1.16)+o.charge*1.35
        o.bank=chase(o.bank||0,clamp((o.x-prevX)/(dt*9),-1,1),8,dt)
        o.pitch=chase(o.pitch||0,clamp((o.y-prevY)/(dt*8),-1,1),8,dt)
        if (o.type === 'eye' && !o.fired && o.z > -22) {
          o.fired = true
          this.add('fire', o.x, o.y, o.z, { toX:this.x, toY:this.y })
        }
        if (Math.hypot(o.x-this.x, o.y-this.y, o.z) < 1.86) {
          if (this.dash || this.dragon) this.destroy(o)
          else {
            o.dead = true
            this.hurt(18, o)
          }
        }
      }
      if (o.z > 6) o.dead = true
    }
    this.objects = this.objects.filter(o => !o.dead)
  }

  destroy(o) {
    o.dead = true
    this.stats.kills++
    this.emit('kill', o)
  }

  tick(dt, input = {}) {
    if (dt <= 0) return
    if (this.phase === 'win') {
      const before = this.arrival
      this.arrival += dt
      this.t += dt
      if (before < LANDING && this.arrival >= LANDING) this.emit('land')
      if (before < 8 && this.arrival >= 8) this.emit('dawn')
      return
    }
    if (this.phase === 'intro') {
      const before = this.t
      this.t += dt
      if (before < 2.7 && this.t >= 2.7) this.emit('ritual')
      if (before < 6.5 && this.t >= 6.5) this.emit('ascend')
      if (this.t >= INTRO) this.launch()
      return
    }
    if (this.phase !== 'flight') return
    if (this.boss?.stop > 0) {
      const pause = Math.min(dt,this.boss.stop)
      this.boss.stop -= pause
      dt -= pause
      if (dt <= 0) return
    }
    this.t += dt
    this.elapsed += dt
    this.stepTimers(dt)
    if (input.shot) this.cast('shot')
    const locked = this.revealing || (this.boss && this.boss.state !== 'fight')
    const dx = locked ? 0 : input.x || 0, dy = locked ? 0 : input.y || 0
    this.vx = chase(this.vx, dx * 11, 13, dt)
    this.vy = chase(this.vy, dy * 8, 13, dt)
    this.x = clamp(this.x + this.vx * dt, -X_LIMIT, X_LIMIT)
    this.y = clamp(this.y + this.vy * dt, -Y_LIMIT, Y_LIMIT)
    this.speed = (26 + 3 * this.stage) * (this.dash ? 2.4 : this.dragon ? 1.65 : 1)
    if (!this.bossDefeated && this.distance + this.speed * dt >= BOSS_GATE) {
      this.distance = BOSS_GATE
      this.speed = 0
      if (!this.boss) summon(this)
      stepSentinel(this,dt,SHIELD_DURATION,DASH_DURATION)
      this.updateBodies(dt)
      return
    }
    this.distance = Math.min(ROUTE, this.distance + this.speed * dt)
    const stage = Math.min(2, Math.floor(this.distance / (ROUTE / 3)))
    if (stage !== this.stage) { this.stage = stage; this.emit('stage') }
    stepHazards(this, dt)
    if (this.phase !== 'flight') return
    this.populate()
    this.updateBodies(dt)
    if (this.phase !== 'flight') return
    this.updateRays(dt)
    if (this.distance >= ROUTE && this.hp > 0) {
      this.phase = 'win'
      this.objects.length = this.rays.length = 0
      this.speed = this.shield = this.dash = this.dragon = this.vx = this.vy = 0
      this.nova = this.heal = this.magnet = this.power = 0
      this.hazard = null
      this.emit('win')
    }
  }
}
