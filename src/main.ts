import * as T from 'three'
import { Game, clamp, deep, direction, distance, fits, sites, terrain, clear } from './game.ts'
import { diver, medic, predator } from './actors.ts'
import { station } from './station.ts'
import { u, V } from './material.ts'
import { Sound } from './sound.ts'

const el = (s: string) => document.getElementById(s) as HTMLElement
const canvas = document.querySelector('canvas') as HTMLCanvasElement
const button = document.querySelector('button') as HTMLButtonElement
const game = new Game(),
  keys = new Set<string>()
const trace = location.search.includes('trace')
function log(kind: string, values: object) {
  if (trace) console.debug('TK ' + JSON.stringify({ kind, ms: Math.round(performance.now()), ...values }))
}
let sound: Sound | undefined
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(64, 16 / 9, 0.045, 31)
scene.background = new T.Color(0x05181c)
scene.fog = new T.FogExp2(0x03141c, 0.047)
const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
const gl = renderer.getContext()
const info = gl.getExtension('WEBGL_debug_renderer_info')
const driver = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
const software = /swiftshader/i.test(driver)
let scale = software ? 0.64 : 1
function size() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(Math.round(innerWidth * scale), Math.round(innerHeight * scale), false)
}
size()
window.addEventListener('resize', size)
const world = station(scene),
  hero = diver(scene),
  doctor = medic(scene),
  hunter = predator(scene)
game.emit = (e) => {
  sound?.play(e, game)
  log('event', { event: e })
}
const forward = new V(),
  side = new V()
function draw(dt: number) {
  const g = game,
    t = g.time,
    p = g.p
  const yaw = g.yaw,
    pitch = g.pitch
  forward.set(Math.sin(yaw), 0, -Math.cos(yaw))
  side.set(-forward.z, 0, forward.x)
  const y = g.inside ? 0 : terrain(p.x, p.z)
  const anchor = new V(p.x, y + 1.58, p.z)
  const length = g.inside ? 1.22 : 2.24
  let back = length,
    shoulder = g.inside ? 0 : 0.69
  for (let i = 1; i <= 27; i++) {
    const pos = anchor
      .clone()
      .addScaledVector(side, (shoulder * i) / 27)
      .addScaledVector(forward, (-length * i) / 27)
    const valid = g.inside
      ? pos.z < -4.25 && pos.z > -10.73 && pos.x > -4.52 && pos.x < 5
      : fits(pos.x, pos.z, 0.26)
    if (!valid) {
      back *= (i - 1) / 27
      shoulder *= (i - 1) / 27
      break
    }
  }
  camera.position.copy(anchor).addScaledVector(forward, -back).addScaledVector(side, shoulder)
  camera.position.y += Math.sin(pitch) * back + (g.inside ? 0.02 : 0.32) + Math.sin(t * 2.35) * 0.012
  if (g.wet) camera.position.y = Math.min(camera.position.y, y + g.water - 0.14)
  camera.rotation.order = 'YXZ'
  camera.rotation.set(-pitch, -yaw, 0)
  if (g.phase === 'ascent' || g.phase === 'end') {
    camera.position.set(-1.65, 1.56 + Math.sin(g.age * 22) * 0.023, -5.61 - 0.09 * g.age)
    camera.lookAt(-1.62, 1.24, -9.6)
  }
  hero(g, dt)
  hunter(g)
  doctor(g)
  world(g)
  if (back < 1.15 && !g.inside) {
    camera.position.copy(anchor).addScaledVector(forward, -back * 0.65)
    camera.position.y += 0.57 + pitch * 0.31
  }
  camera.getWorldDirection(u.focus.value)
  u.diver.value.copy(anchor)
  u.enemy.value.set(g.beast.x, 0, g.beast.z)
  u.time.value = t
  u.cycle.value = g.cycle
  u.power.value = Number(g.power)
  u.light.value = !g.power && t >= 2.62 && t < 5 ? 0.055 : t >= 5 && t < 5.4 ? 0.58 : 1
  u.under.value = Number(g.wet)
  renderer.render(scene, camera)
}
const html = (id: string, v: string) => {
  if (el(id).textContent !== v) el(id).textContent = v
}
function ui() {
  const g = game,
    { p, time: t } = g
  const menu = g.paused || g.phase === 'ready' || g.phase === 'end' || g.phase === 'dead'
  el('menu').hidden = !menu
  el('hud').hidden = menu
  if (menu) {
    if (g.phase === 'ready') return
    const dead = g.phase === 'dead' && !g.paused
    html(
      'eyebrow',
      g.paused ? 'СТАНЦИЯ 03　/　ПАУЗА' : dead ? 'СВЯЗЬ ПОТЕРЯНА' : 'ГЛУБИНА 000 М　/　ВСПЛЫТИЕ',
    )
    html('title', g.paused ? 'Пауза' : dead ? g.cause : g.rescued ? 'Двое' : 'Один')
    html(
      'story',
      g.paused
        ? 'Время остановлено.'
        : dead
          ? g.power
            ? 'Возврат к генератору…'
            : 'Возврат к люку…'
          : g.rescued
            ? 'Медик   «Я стукнул только два раза».'
            : 'Второе кресло пусто. Кто стучал снаружи?',
    )
    button.hidden = dead
    button.textContent = g.paused ? 'Продолжить' : 'Начать заново'
    el('keys').hidden = !g.paused
    return
  }
  const hub = p.z < 12 && Math.abs(p.x) < 12,
    lower = p.x > 12 && p.z < 36,
    bridge = p.x < -12 && p.z < 36
  const fork = p.x > 20 && p.z > 14 && p.z < 29
  const pit = deep(p) || g.near(sites.pit, 15)
  const place = g.inside
    ? 'КАПСУЛА'
    : hub
      ? 'ЦЕНТРАЛЬНЫЙ ШЛЮЗ'
      : bridge
        ? 'МОСТИК'
        : pit
          ? 'ОТСТОЙНИК'
          : fork
            ? 'РАЗВИЛКА'
            : lower
              ? 'НИЖНИЙ ХОД'
              : 'МАШИННЫЙ ЗАЛ'
  html('area', '03   /   ' + place)
  const task = g.inside
    ? g.phase === 'ascent'
      ? 'Всплытие   /   ' + Math.ceil(418 * clamp(1 - g.age / 7.5)) + ' м'
      : g.rescued
        ? 'Второе кресло занято'
        : 'Второе кресло пусто'
    : !g.power
      ? g.fuse
        ? 'К генератору • по мостику в машинный зал'
        : 'Найдите щит у мостика'
      : !g.primed
        ? 'Насос перекачивает воду • ' + Math.floor(g.cycle * 100) + '%'
        : g.rescued
          ? 'Оба на месте • войдите в капсулу'
          : g.gate
            ? 'Медик идёт ко второму креслу'
            : g.pressure >= 1
              ? 'Откройте шлюз справа от люка'
              : fork
                ? 'Куда ведёт стук? Прислушайтесь у пульта'
                : g.near(sites.valve, 17)
                  ? 'Поверните вентиль в конце трубы'
                  : hub
                    ? 'Уйти одному или вернуться к вентилю внизу'
                    : 'Капсула готова • Вентиль медика в нижнем ходе'
  html('task', task)
  html(
    'depth',
    g.inside ? 'МЕСТА   ' + (g.rescued ? '2' : '1') + ' / 2' : 'ВОЗДУХ   ' + Math.ceil(g.air) + '%',
  )
  el('bar').style.width = g.air + '%'
  el('bar').style.background = g.air < 35 ? '#ff7755' : '#90efe0'
  html(
    'status',
    g.inside
      ? ''
      : (g.power ? (g.masked ? 'НАСОС  ▮▮▮' : 'НАСОС  ВЫКЛ') + '  ·  ' : '') +
          (g.running
            ? g.water > 0
              ? 'ГРОМКИЕ БРЫЗГИ'
              : 'ТОПОТ'
            : g.walking
              ? g.water > 0
                ? 'ВСПЛЕСКИ'
                : 'ТИХИЙ ШАГ'
              : 'ТИХО'),
  )
  const [id, label, duration] = g.interaction()
  el('interaction').hidden = !id || !g.live
  html('use', 'E　' + (duration > 0.55 ? 'держать • ' : '') + label)
  el('progress').style.width = 100 * clamp(id === 'valve' ? g.pressure : g.hold / duration) + '%'
  html(
    'controls',
    g.inside && g.phase === 'live'
      ? 'К креслам — пуск   /   Назад — выход'
      : t < 16
        ? 'WASD   шаг   /   Shift   бег\nE   действие   /   Esc   пауза'
        : '',
  )
  el('controls').style.whiteSpace = 'pre-line'
  const warning =
    g.mode === 'chase'
      ? 'ПОГОНЯ   ' + direction(p, g.beast, g.yaw)
      : g.wet
        ? 'ПОГРУЖЕНИЕ   •   ' +
          (pit ? 'ВЫХОД  ' + direction(p, { x: 12, z: 24 }, g.yaw) : 'НАЙДИТЕ МЕЛКОВОДЬЕ')
        : !g.inside && distance(p, g.beast) < 10 && g.power && clear(p, g.beast)
          ? 'СИЛУЭТ   ' + direction(p, g.beast, g.yaw)
          : g.mode === 'search'
            ? 'ОН ИЩЕТ ВАС'
            : pit
              ? 'ГЛУБИНА   /   К ВОЗДУХУ  ' + direction(p, { x: 12, z: 24 }, g.yaw)
              : ''
  html('warning', warning)
  el('warning').style.display = warning ? 'inline-block' : 'none'
  const signals = g.heard
    .slice(-1)
    .map((s) => s.text + (g.phase === 'ascent' ? '' : '   ' + direction(p, s.at, g.yaw)))
  const caption =
    signals.join('') ||
    (g.inside
      ? ''
      : g.masked
        ? 'Ровный гул   ' + direction(p, sites.pump, g.yaw)
        : g.power && distance(p, g.beast) < 15
          ? 'Капли с труб   ' + direction(p, g.beast, g.yaw)
          : '')
  const hint =
    t < g.hintUntil
      ? g.hint
      : g.inside
        ? ''
        : fork && g.masked
          ? 'Из-за гула не слышно клапана'
          : t > 11 && t < 20 && !g.power
            ? 'В воде бег слышен дальше. Идите шагом.'
            : ''
  for (const [id, v] of [
    ['captions', caption],
    ['message', hint],
  ]) {
    if (el(id).textContent !== v) {
      const span = document.createElement('span')
      span.textContent = v
      el(id).replaceChildren(...(v ? [span] : []))
    }
  }
}
function snapshot() {
  if (!trace) return
  canvas.dataset.stats = JSON.stringify({
    time: game.time,
    p: game.p,
    yaw: game.yaw,
    pitch: game.pitch,
    mode: game.mode,
    beast: game.beast,
    phase: game.phase,
    cycle: game.cycle,
    air: game.air,
    paused: game.paused,
    pressure: game.pressure,
    inside: game.inside,
    gate: game.gate,
    rescued: game.rescued,
    power: game.power,
    fuse: game.fuse,
    pump: game.pump,
    action: game.interaction()[0],
    wet: game.wet,
  })
}
let tapped = false
let last = 0,
  carry = 0,
  active = false
let statsStart = 0,
  frames = 0
function frame(now: number) {
  const dt = Math.max(0, Math.min(0.25, (now - last) / 1000))
  last = now
  if (!active) return
  carry += dt
  while (carry >= 1 / 60) {
    game.step(1 / 60, tapped ? new Set([...keys, 'KeyE']) : keys)
    tapped = false
    carry -= 1 / 60
  }
  draw(dt)
  sound?.update(game)
  ui()
  frames++
  if (now - statsStart >= 1000) {
    log('fps', {
      frames,
      duration: Math.round(now - statsStart),
      scale,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    })
    if (frames < 35 && scale > 0.44) {
      scale = Math.max(0.43, scale - 0.085)
      size()
    }
    frames = 0
    statsStart = now
  }
  if (trace) {
    snapshot()
    log('frame', {
      t: +game.time.toFixed(3),
      x: +game.p.x.toFixed(2),
      z: +game.p.z.toFixed(2),
      mode: game.mode,
      water: +game.water.toFixed(2),
      run: game.running,
    })
  }
  if (game.phase === 'end') {
    active = false
    document.exitPointerLock()
    sound?.ctx.suspend()
    return
  }
  requestAnimationFrame(frame)
}
function pause() {
  if (!active) return
  keys.clear()
  tapped = false
  active = false
  game.pause(true)
  snapshot()
  sound?.ctx.suspend()
  if (document.pointerLockElement) document.exitPointerLock()
  ui()
}
let unlockAt = 0
function lock() {
  unlockAt = performance.now() + 240
  const result = canvas.requestPointerLock()
  result?.catch(() => log('mouse', { lock: false }))
}
button.onclick = () => {
  if (active) return
  sound ??= new Sound()
  sound.ctx.resume()
  lock()
  if (game.paused) game.pause(false)
  else game.start()
  active = true
  last = statsStart = performance.now()
  carry = frames = 0
  keys.clear()
  ui()
  requestAnimationFrame(frame)
}
canvas.onclick = () => {
  if (active && !document.pointerLockElement) lock()
}
window.addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pause()
})
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') pause()
  else if (active && !e.repeat) {
    keys.add(e.code)
    if (e.code === 'KeyE') tapped = true
    log('down', { code: e.code })
  }
})
window.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  log('up', { code: e.code })
})
window.addEventListener('mousemove', (e) => {
  if (!active || performance.now() < unlockAt || (!e.movementX && !e.movementY)) return
  game.look(e.movementX, e.movementY)
  log('look', { x: e.movementX, y: e.movementY })
})
draw(0)
log('ready', { driver, scale })
button.disabled = false
