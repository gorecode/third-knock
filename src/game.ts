export type Point = { x: number; z: number }
export const point = (x: number, z: number) => ({ x, z })
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))
export const mix = (a: number, b: number, w: number) => a + (b - a) * w
export const grid = (p: Point) => point(Math.floor((p.x + 4) / 8), Math.floor((p.z + 4) / 8))
export const key = (p: Point) => p.x + ',' + p.z
export const cells = new Map<string, Point>()
function row(z: number, ...xs: number[]) {
  for (const x of xs) cells.set(key(point(x, z)), point(x * 8, z * 8))
}
const across = [-4, -3, -2, -1, 0, 1, 2]
row(0, ...across, 4)
row(1, -4, -1, 0, 1, 2, 4)
row(2, -4, 2, 4)
row(3, -4, 0, 1, 2, 3, 4, 5)
row(4, -4, 2, 5)
row(5, ...across, 5)
row(6, 0)
export const directions = [point(0, -1), point(1, 0), point(0, 1), point(-1, 0)]
export const occupied = (x: number, z: number) => cells.has(key(grid(point(x, z))))
const obstacles = [
  [32.68, 34.48, 21.1, 23.27],
  [32.68, 33.35, 27.63, 28],
  [26.75, 27.56, 27.16, 27.95],
]
export const arch = point(33, 25.45)
export const strikeTime = 1.08
export const releaseTime = 2.26
export const fits = (x: number, z: number, r = 0.41) =>
  occupied(x - r, z - r) &&
  occupied(x + r, z - r) &&
  occupied(x - r, z + r) &&
  occupied(x + r, z + r) &&
  !(
    x > 25 &&
    x < 36 &&
    z > 20 &&
    z < 29 &&
    obstacles.some(([x0, x1, z0, z1]) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1)
  )
export function clear(a: Point, b: Point, r = 0.06) {
  const n = Math.ceil(distance(a, b) / 0.19)
  for (let i = 1; i <= n; i++) if (!fits(mix(a.x, b.x, i / n), mix(a.z, b.z, i / n), r)) return false
  return true
}
function waypoint(a: Point, b: Point) {
  if (clear(a, b, 0.36)) return b
  const start = cells.get(key(grid(a))) ?? a
  const paths = [[start]],
    seen = new Set([key(start)])
  for (const path of paths) {
    const c = path[path.length - 1]
    if (c === cells.get(key(grid(b)))) return [...path].reverse().find((p) => clear(a, p, 0.36)) || start
    for (const d of directions) {
      const next = cells.get(key(grid(point(c.x + d.x * 8, c.z + d.z * 8))))
      if (next && !seen.has(key(next))) {
        paths.push([...path, next])
        seen.add(key(next))
      }
    }
  }
  return start
}
export const sites = {
  hatch: point(-1.65, -3.35),
  lock: point(1, -3.34),
  glass: point(3.4, -3.6),
  fuse: point(-32, -3.38),
  generator: point(0, 51.25),
  switch: point(3.42, 47),
  console: point(27, 27.42),
  valve: point(32, -3.24),
  pipe: point(32, 19.92),
  pump: point(40, 42),
  pit: point(0, 24),
  launch: point(-1.65, -10),
  exit: point(-1.65, -4.8),
}
export function terrain(x: number, z: number) {
  if (z >= 20 && z <= 28 && x >= -4 && x < 12) return -2.35 * clamp((12 - x) / 8)
  return 0
}
export function forkDrain(x: number, z: number) {
  return clamp((x - 18) / 6) * clamp((40 - x) / 5) * clamp((z - 16) / 6) * clamp((32 - z) / 5)
}
export function level(x: number, z: number, cycle: number) {
  const bridge = clamp((-x - 12) / 8) * clamp(z / 12) * clamp((40 - z) / 8)
  const lower = clamp((x - 10) / 2) * clamp((z - 6) / 8) * clamp((40 - z) / 8)
  const pocket = z >= 20 && z <= 28 && x >= -4 && x < 12
  const base = 0.21 * clamp((x + 22) / 10) * clamp((16 - z) / 5) - 0.04
  const lip = clamp(1 - Math.abs(x - 12) / 4) * clamp(1 - Math.abs(z - 24) / 4)
  const lowerCycle = cycle + forkDrain(x, z) * cycle * (1 - cycle)
  return mix(
    mix(base, 1.34 * cycle - 0.04, bridge),
    mix(1.95 - 0.9 * lip, 0.11, lowerCycle),
    pocket ? 1 : lower,
  )
}
export const depth = (p: Point, c: number) => level(p.x, p.z, c) - terrain(p.x, p.z)
export const deep = (p: Point) => p.x < 12 && p.x >= -4 && p.z >= 20 && p.z <= 28
export const safe = (p: Point) => (Math.abs(p.x) < 11.95 && p.z < 11.95) || p.z > 44
export const rhythm = [0, 0.58, 1.52]
export type Phase = 'ready' | 'live' | 'dead' | 'end' | 'ascent'
export type Event = { time: number; kind: string; text: string; at?: Point }
type Mode = 'dormant' | 'listen' | 'chase' | 'search' | 'pump' | 'patrol'
const home = () => point(16, 8)
export function noise(run: boolean, d: number) {
  return (run ? 16 : 2) + (d > 0 ? (run ? 10 : 4) : 0)
}
export const bearing = (p: Point, source: Point, yaw: number) =>
  Math.atan2(source.x - p.x, p.z - source.z) - yaw
export function direction(p: Point, source: Point, yaw: number) {
  const a = bearing(p, source, yaw)
  return ['↑ впереди', '↗ справа', '→ справа', '↘ сзади', '↓ сзади', '↙ сзади', '← слева', '↖ слева'][
    ((Math.round((a * 4) / Math.PI) % 8) + 8) % 8
  ]
}
export class Game {
  phase: Phase = 'ready'
  paused = false
  time = 0
  age = 0
  p = point(-0.4, 5.1)
  yaw = 0.105
  pitch = 0.085
  air = 100
  wet = false
  walking = false
  running = false
  stride = 0
  heading = 0
  fuse = false
  power = false
  pump = false
  pumpToggleTime = -100
  brace = 0
  braced = false
  cycle = 0
  primed = false
  pressure = 0
  gate = false
  crossing = 0
  inside = false
  launch = 0
  hold = 0
  action = ''
  cause = ''
  mode: Mode = 'dormant'
  beast = home()
  goal = home()
  search = 0
  patrol = 0
  lastWarning = -100
  alert = 0
  bite = 0
  gait = 0
  route = 0
  waypoint = home()
  soundTimer = 0
  knockTimer = 0
  tongue = 0
  arm = 0
  hint = ''
  hintUntil = 0
  heard: { at: Point; text: string; until: number }[] = []
  emit: (e: Event) => void = () => {}
  get rescued() {
    return this.crossing >= 1
  }
  get water() {
    return this.inside ? 0 : depth(this.p, this.cycle)
  }
  get switching() {
    return this.power && this.time - this.pumpToggleTime < 0.43
  }
  get motorOn() {
    return this.switching ? !this.pump : this.masked
  }
  get masked() {
    return this.pump && this.power
  }
  get danger() {
    return this.mode === 'chase' || this.mode === 'search'
  }
  get live() {
    return !this.paused && this.phase === 'live'
  }
  event(kind: string, text = '', at?: Point) {
    this.emit({
      kind,
      text,
      time: +this.time.toFixed(3),
      at: at && point(+at.x.toFixed(2), +at.z.toFixed(2)),
    })
  }
  note(text: string) {
    this.hint = text
    this.hintUntil = this.time + 4
    this.event('note', text)
  }
  signal(kind: string, text: string, at: Point, duration = 1.85) {
    this.heard.push({ at: { ...at }, text, until: this.time + duration })
    this.event(kind, text, at)
  }
  start(checkpoint = false) {
    const emit = this.emit
    Object.assign(this, new Game(), { emit, phase: 'live' })
    if (checkpoint) {
      this.p = point(0, 47)
      this.yaw = 0
      this.power = this.pump = this.primed = true
      this.cycle = 1
      this.beast = { ...sites.pump }
      this.setMode('pump', sites.pump)
      this.note('У генератора • Питание восстановлено')
    }
    this.event('start', checkpoint ? 'generator' : 'hatch', this.p)
  }
  pause(value: boolean) {
    if (this.phase === 'end' || this.phase === 'ready') return
    this.paused = value
    this.event(value ? 'pause' : 'resume')
  }
  look(dx: number, dy: number) {
    if (!this.live || this.action === 'valve') return
    this.yaw += dx * 0.0026
    this.pitch = clamp(this.pitch + dy * 0.0023, -0.48, 0.65)
  }
  setMode(m: Mode, target: Point) {
    if (this.mode !== m) {
      this.event('hunter', m, this.beast)
      if (m === 'chase' && this.time - this.lastWarning > 1.7) {
        this.lastWarning = this.time
        this.alert = 0.95
        this.signal('shriek', 'Резкий скрежет', this.beast)
      }
      if (m === 'search') this.search = 5
      this.route = 0
    }
    this.mode = m
    this.goal = { ...target }
  }
  hear(origin: Point, radius: number) {
    if (!this.power || this.mode === 'chase' || safe(origin) || this.pump) return
    if (distance(this.beast, origin) <= radius) this.setMode('listen', origin)
  }
  hunt(dt: number) {
    const b = this.beast,
      d = distance(this.p, b)
    if (this.mode === 'search') this.search -= dt
    const sees = !this.inside && !safe(this.p) && d < (this.mode === 'chase' ? 24 : 15) && clear(b, this.p)
    if (sees) this.setMode('chase', this.p)
    else if (this.mode === 'chase') {
      this.setMode('search', this.goal)
    } else if (this.pump) this.setMode('pump', sites.pump)
    else if (
      this.mode === 'pump' ||
      this.mode === 'dormant' ||
      (this.mode === 'search' && this.search <= 0)
    ) {
      this.setMode('patrol', point(40, 24))
      this.patrol = 0
    }
    if (distance(b, this.goal) < 0.46) {
      if (this.mode === 'listen') this.setMode('search', this.goal)
      if (this.mode === 'patrol') {
        const tour = [
          point(40, 24),
          point(16, 24),
          point(16, 40),
          point(-32, 40),
          point(-32, 0),
          point(-32, 40),
          point(16, 40),
          point(16, 24),
        ]
        this.patrol = (this.patrol + 1) % tour.length
        this.goal = tour[this.patrol]
        this.route = 0
      }
    }
    if (b.x > 36) this.braced = false
    const throughArch =
      !this.braced &&
      this.mode === 'chase' &&
      this.p.x < 31.8 &&
      b.x > 32.8 &&
      b.z > 23.6 &&
      b.z < 28 &&
      clear(b, arch, 0.34)
    if (throughArch && distance(b, arch) < 0.12) {
      this.brace = dt
      this.braced = true
      this.event('grip', '', b)
    }
    if (this.brace > 0) {
      if (this.brace < strikeTime && this.brace + dt >= strikeTime)
        this.signal('strike', 'Всплеск', point(31.3, 24.34), 1.2)
      this.brace += dt
      this.waypoint = point(30, arch.z)
      this.route = 0
      if (this.brace < releaseTime) return
      this.brace = 0
    }
    this.route -= dt
    if (this.route <= 0 || distance(b, this.waypoint) < 0.18) {
      this.waypoint = throughArch ? arch : waypoint(b, this.goal)
      this.route = 0.24
    }
    this.alert = Math.max(0, this.alert - dt)
    const speed =
      this.alert > 0
        ? 0.14
        : this.mode === 'chase'
          ? 2.63
          : this.mode === 'pump'
            ? 2.95
            : this.mode === 'patrol'
              ? 1.54
              : 2.16
    const to = distance(b, this.waypoint)
    if (to > 0.02 && distance(b, this.goal) > 0.21) {
      const step = Math.min(to, speed * dt)
      const x = mix(b.x, this.waypoint.x, step / to),
        z = mix(b.z, this.waypoint.z, step / to)
      if (fits(x, z, 0.32)) {
        b.x = x
        b.z = z
        this.gait += step
      } else this.route = 0
    }
    if (d < 1.53 && sees && this.alert <= 0) this.bite += dt
    else this.bite = 0
    if (this.bite > 0.57) this.die('Хищник настиг вас')
  }
  near(q: Point, r = 2.65) {
    return distance(this.p, q) < r
  }
  interaction(): [string, string, number] {
    if (this.inside) {
      if (this.near(sites.launch, 2.4)) return ['launch', 'Задраить люк и всплыть', 2.4]
      return ['exit', 'Выйти из капсулы', 0.25]
    }
    if (!this.power) {
      if (this.near(sites.fuse) && !this.fuse) return ['fuse', 'Взять предохранитель', 0.22]
      if (this.near(sites.generator))
        return this.fuse
          ? ['generator', 'Вставить предохранитель', 1.25]
          : ['missing', 'Осмотреть гнездо', 0.12]
      if (this.near(sites.hatch)) return ['dark', 'Проверить люк', 0.12]
    } else {
      if (this.near(sites.switch) || this.near(sites.console, 3))
        return this.primed
          ? ['pump', this.pump ? 'Заглушить насос' : 'Включить насос', 0.32]
          : ['wait', 'Первый цикл • подождите', 0.15]
      if (this.near(sites.valve) && this.pressure < 1) return ['valve', 'Выровнять давление', 12]
      if (
        this.near(sites.lock, 2.25) &&
        !this.gate &&
        (!this.near(sites.hatch, 2) || (this.pressure >= 1 && this.p.x > -0.35))
      )
        return this.pressure >= 1
          ? ['lock', 'Открыть боковой шлюз', 1.4]
          : ['sealed', 'Связаться с медиком', 0.12]
      if (this.near(sites.hatch) && (!this.gate || this.rescued)) return ['hatch', 'Войти в капсулу', 0.3]
    }
    if (this.near(sites.glass, 3) && !this.gate) return ['glass', 'Слушать трубу', 0.15]
    return ['', '', 1]
  }
  use(id: string) {
    this.event('use', id, this.p)
    switch (id) {
      case 'fuse':
        this.fuse = true
        this.note('Предохранитель взят • По мостику к генератору')
        break
      case 'dark':
      case 'missing':
        this.note('Нет питания • Запасной в щите у мостика')
        break
      case 'glass':
      case 'sealed':
        this.note('Медик   «Слушай клапан. За ним мой вентиль»')
        this.knockTimer = 0
        break
      case 'generator':
        this.fuse = false
        this.pump = this.power = true
        this.setMode('pump', sites.pump)
        this.note('Питание есть • Насос запущен • Сохранено')
        break
      case 'wait':
        this.note('Перекачка воды • Дождитесь сигнала')
        break
      case 'pump':
        this.pump = !this.pump
        this.pumpToggleTime = this.time
        this.knockTimer = 0
        this.note(
          this.pump ? 'Насос работает • Вода уходит вниз по стокам' : 'Насос замолк • Нижний ход наполняется',
        )
        break
      case 'valve':
        this.pressure = 1
        this.note('Давление в норме • Откройте шлюз у стекла')
        break
      case 'lock':
        this.gate = true
        this.note('Медик   «Вижу второе кресло. Иду»')
        break
      case 'hatch':
        this.inside = true
        this.p = point(-1.65, -6)
        this.yaw = 0
        this.pitch = 0.12
        this.heard = []
        break
      case 'exit':
        this.inside = false
        this.p = point(-1.65, -1.7)
        this.yaw = Math.PI
        break
      case 'launch':
        this.phase = 'ascent'
        this.age = 0
        this.yaw = 0
        this.pitch = 0.1
        this.heard = []
        break
    }
  }
  die(text: string) {
    this.cause = text
    this.phase = 'dead'
    this.age = 0
    this.event('death', text, this.p)
  }
  knocks(before: number) {
    const t = this.time
    const hit = (n: number) => before < n && t >= n
    const knock = (i: number, q: Point, real: boolean) => {
      this.signal('knock', ['Тук', 'Тук  •  тук', 'Тук  •  тук    •    тук'][i], q)
      if (real) this.arm = 0.28
    }
    const rattle = (at: Point) => {
      this.tongue = 0.86
      if (!this.masked) this.signal('rattle', 'Др-р-р…  металл', at, 2.6)
    }
    if (!this.power && t < 12) {
      rhythm.forEach((v, i) => {
        if (hit(1.1 + v)) knock(i, sites.glass, true)
        if (hit(5.3 + v)) knock(i, this.beast, false)
      })
      if (hit(2.62)) this.event('blackout')
      if (hit(2.85)) rattle(sites.glass)
      if (hit(8.5)) this.note('Медик   «Слышишь? У меня звенит клапан…»')
      return
    }
    if (this.inside || this.gate) return
    const hub = this.near(sites.glass, 9)
    if (!hub && !this.near(sites.pipe, 15) && !this.near(this.beast, 16)) return
    const q = hub ? sites.glass : sites.pipe
    const a = this.knockTimer,
      b = a + t - before
    this.knockTimer = b > 10 ? 0 : b
    const crosses = (v: number) => a < v && b >= v
    rhythm.forEach((v, i) => {
      if (crosses(0.5 + v) && this.near(q, 16)) knock(i, q, true)
      if (crosses(4.2 + v) && this.power && this.near(this.beast, 23)) knock(i, this.beast, false)
    })
    if (crosses(2.32) && this.near(q, 16)) rattle(q)
  }
  move(dt: number, keys: Set<string>) {
    const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
    const forward = axis('KeyW', 'KeyS'),
      side = axis('KeyD', 'KeyA'),
      length = Math.hypot(forward, side)
    this.walking = false
    this.running = false
    if (!length || this.action === 'valve' || this.action === 'launch') return
    const h = this.yaw + Math.atan2(side, forward)
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const d = this.water
    const speed = (run ? 3.36 : 0.82) * (1 - 0.54 * clamp(d / 1.82))
    const x = this.p.x,
      z = this.p.z
    const can = (x: number, z: number) =>
      this.inside ? Math.abs(x + 1.65) < 1.86 && z < -5.42 && z > -8.9 : fits(x, z)
    const nx = x + Math.sin(h) * speed * dt,
      nz = z - Math.cos(h) * speed * dt
    if (can(nx, z)) this.p.x = nx
    if (can(this.p.x, nz)) this.p.z = nz
    const amount = distance(this.p, { x, z })
    this.walking = amount > 0.0001
    this.running = run && this.walking
    this.heading = h
    const old = this.stride
    this.stride += amount / (run ? 1.18 : 0.68)
    if (
      !this.inside &&
      this.walking &&
      (Math.floor(this.stride) !== Math.floor(old) || this.soundTimer <= 0)
    ) {
      this.soundTimer = 1.55
      this.event('step', d > 0 ? 'splash' : 'steel', this.p)
      this.hear(this.p, noise(run, d))
    }
  }
  step(dt: number, keys = new Set<string>()) {
    if (this.paused || this.phase === 'end' || this.phase === 'ready') return
    const before = this.time
    this.time += dt
    this.age += dt
    this.heard = this.heard.filter((s) => s.until > this.time)
    if (this.phase === 'dead') {
      if (this.age >= 2.4) this.start(this.power)
      return
    }
    if (this.phase === 'ascent') {
      rhythm.forEach((v, i) => {
        const at = v + 2.6
        if (this.age >= at && this.age - dt < at) {
          const inner = this.rescued && i < 2
          this.signal(
            'knock',
            (inner ? 'Из кресла' : this.rescued ? 'Из-под пола' : 'Снаружи') + '   •   Тук',
            inner ? point(-0.35, -9.6) : point(-1.6, -4),
          )
          this.arm = 0.33
        }
      })
      if (this.age > 7.5) {
        this.phase = 'end'
        this.event('ending', this.rescued ? 'pair' : 'solo')
      }
      return
    }
    this.tongue = Math.max(0, this.tongue - dt)
    this.arm = Math.max(0, this.arm - dt)
    this.soundTimer -= dt
    this.move(dt, keys)
    const [id, , duration] = this.interaction()
    if (!keys.has('KeyE')) {
      this.hold = 0
      this.action = ''
    } else if (this.action !== 'done' && id) {
      if (this.action !== id) {
        this.action = id
        this.hold = 0
      }
      this.hold += dt
      if (id === 'valve') {
        this.yaw = 0
        this.pitch = 0.17
        this.p.x = mix(this.p.x, 31.53, clamp(dt * 6))
        this.p.z = mix(this.p.z, -2.36, clamp(dt * 6))
        this.pressure += dt / duration
        if (Math.floor(this.pressure * 6) !== Math.floor((this.pressure - dt / duration) * 6)) {
          this.signal('ring', 'Гул трубы', sites.valve)
          this.hear(this.p, 38)
        }
      }
      if (id === 'valve' ? this.pressure >= 1 : duration < 0.55 || this.hold >= duration) {
        this.action = 'done'
        this.hold = 0
        this.use(id)
        if (this.phase !== 'live') return
      }
    } else if (!id && this.action !== 'done') {
      this.hold = 0
      this.action = ''
    }
    if (this.power) {
      this.cycle = clamp(this.cycle + (this.pump ? 1 / 13 : -1 / 26) * dt)
      if (!this.primed && this.cycle === 1) {
        this.primed = true
        this.note('Нижний ход осушен • Мостик затоплен')
      }
      if (this.gate) this.crossing = clamp(this.crossing + dt / 7)
      this.hunt(dt)
      if (!this.live) return
    }
    this.knocks(before)
    if (this.wet !== this.water > 1.72) {
      this.wet = !this.wet
      this.event(this.wet ? 'dive' : 'surface', '', this.p)
    }
    const prev = this.air
    this.air = clamp(prev + dt * (this.wet ? (this.running ? -7 : -5) : 16), 0, 100)
    if (this.air < 35 && prev >= 35) this.note('Мало воздуха • К жёлтым стрелкам!')
    if (!this.air) this.die('Закончился воздух')
  }
}
