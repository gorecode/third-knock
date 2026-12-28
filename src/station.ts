import * as T from 'three'
import { cells, directions, occupied, terrain, type Game } from './game.ts'
import {
  box,
  ball,
  batch,
  partition,
  group,
  halo,
  ring,
  sign,
  tube,
  water,
  gold,
  mint,
  rand,
} from './material.ts'
const iron = 0x364950,
  slate = 0x132730,
  brass = 0xc79349,
  ivory = 0xc1dbce,
  orange = 0xe4551e,
  ice = 0x80f6fc
const tau = Math.PI * 2
const wall = (g: T.Group, x: number, z: number, r: number) => group(g, x, 0, z, r)
function round(g: T.Group, x: number, y: number, z: number, r: number, d: number, c: number, l = 0) {
  const m = tube(g, x, y, z, r, d, c, l)
  m.rotation.x = Math.PI / 2
  return m
}
function rim(g: T.Group, x: number, y: number, z: number, r: number) {
  ring(g, x, y, z, r, 0.145, slate)
  ring(g, x, y, z + 0.09, r, 0.092, 0x829397)
  ring(g, x, y, z + 0.1, r - 0.13, 0.026, brass, 0.3)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * tau
    round(g, x + Math.sin(a) * r, y + Math.cos(a) * r, z + 0.19, 0.04, 0.055, slate)
  }
}
function port(g: T.Group) {
  round(g, 0, 2.38, 0.1, 1.04, 0.08, 0x297589, 0.72)
  rim(g, 0, 2.38, 0.18, 1.03)
  for (let i = -1; i <= 1; i++) box(g, i * 0.42, 2.38, 0.17, 0.036, 1.9, 0.05, iron)
  halo(g, 0, 2.38, 0.48, 5, 0x44eaff)
}
function pipes(g: T.Group) {
  for (const [j, y] of [2.95, 3.38, 3.66].entries()) {
    const r = j === 0 ? 0.178 : 0.092
    tube(g, 0, y, 0.27, r, 8, [0x658383, brass, iron][j]).rotation.z = Math.PI / 2
    for (const x of [-3.6, 0.15, 3.6]) tube(g, x, y, 0.27, r + 0.045, 0.14, slate).rotation.z = Math.PI / 2
  }
}
function wheel(g: T.Group, x: number, y: number, z: number, r: number) {
  const w = group(g, x, y, z)
  ring(w, 0, 0, 0, r, 0.051, orange, 0.48)
  round(w, 0, 0, 0, 0.117, 0.18, brass)
  for (let i = 0; i < 3; i++) box(w, 0, 0, 0, 0.05, r * 2, 0.05, orange, 0.3).rotation.z = (i * Math.PI) / 3
  round(w, 0, r, 0.11, 0.053, 0.23, ivory)
  batch(w)
  return w
}
function relay(g: T.Group, x: number, y: number, z: number) {
  tube(g, x, y + 0.74, z, 0.113, 2.02, brass)
  for (const h of [-0.25, 0.25, 1.08]) tube(g, x, y + h, z, 0.17, 0.08, iron)
  round(g, x, y, z + 0.12, 0.2, 0.34, brass, 0.24)
  round(g, x, y, z + 0.31, 0.155, 0.05, slate)
  ring(g, x, y, z + 0.35, 0.165, 0.027, ivory, 0.6)
  const tongue = group(g, x, y + 0.13, z + 0.4)
  box(tongue, 0, -0.17, 0, 0.068, 0.36, 0.06, 0xffcf5a, 0.92)
  ball(tongue, 0, -0.33, 0, 0.07, 0.07, 0.07, brass, 0.55)
  batch(tongue)
  return tongue
}
function panel(g: T.Group, label: string, x: number, z: number, r = 0) {
  const m = group(g, x, 0, z, r)
  box(m, 0, 1.32, 0, 1.34, 1.36, 0.3, iron)
  box(m, 0, 1.32, 0.16, 1.19, 1.22, 0.04, slate)
  for (let i = 0; i < 6; i++)
    box(m, -0.42 + i * 0.165, 1.74, 0.22, 0.11, 0.052, 0.04, i % 3 === 0 ? orange : ice, 0.8)
  sign(m, label, 0, 2.29, 0.19, 2.1, 0.42, gold)
  for (const s of [-1, 1]) tube(m, s * 0.32, 0.38, 0.04, 0.08, 0.8, iron)
  return m
}
function chair(g: T.Group, x: number) {
  const c = group(g, x, 0, -9.6)
  box(c, 0, 0.34, 0, 0.7, 0.67, 0.62, iron)
  box(c, 0, 0.63, 0.18, 0.97, 0.22, 1, slate)
  box(c, 0, 1.16, -0.21, 0.97, 1.14, 0.28, iron)
  box(c, 0, 1.87, -0.22, 0.69, 0.4, 0.32, slate)
  for (const s of [-1, 1]) {
    box(c, s * 0.485, 0.91, 0.26, 0.115, 0.16, 0.89, brass)
    box(c, s * 0.24, 1.23, -0.035, 0.089, 1, 0.04, orange).rotation.z = 0.15 * s
  }
}
function arrow(g: T.Group, x: number, z: number, angle: number, c: number) {
  const m = group(g, x, 0.019, z, angle)
  for (const sign of [-1, 1]) box(m, sign * 0.34, 0, 0, 0.96, 0.012, 0.16, c, 0.35).rotation.y = -sign * 0.78
}
export function station(scene: T.Scene) {
  const fixed = group(scene),
    moving = group(scene),
    tiles: T.Group[] = [],
    bulbs: T.Sprite[] = []
  const add = (x: number, y: number, z: number, text: string, r = 0, w = 3.65, color = mint) => {
    const s = sign(fixed, text, x, y, z, w, 0.58, color)
    s.rotation.y = r
    return s
  }
  for (const { x, z } of cells.values()) {
    const root = group(scene, x, 0, z),
      g = group(root)
    tiles.push(root)
    const pit = z === 24 && x < 16 && x >= 0
    const bottom = terrain(x, z)
    box(g, 0, 5.19, 0, 8, 0.35, 8, iron)
    const floor = box(g, 0, bottom - 0.116, 0, 8, 0.22, 8, 0x4f6162)
    if (x === 8 && pit) {
      floor.scale.x = 8.34
      floor.rotation.z = Math.atan(2.35 / 8)
    }
    if (!pit) {
      for (const a of [-1, 1]) {
        box(g, a * 2.85, 0.004, 0, 0.1, 0.012, 8, brass)
        box(g, a * 3.25, 0.006, 0, 0.4, 0.02, 8, slate)
        for (let i = 0; i < 10; i++) box(g, a * 3.25, 0.02, i * 0.8 - 3.7, 0.39, 0.015, 0.11, iron)
      }
    }
    const warm = (Math.abs(x) <= 8 && z <= 8) || z === 48
    const bulb = warm ? 0xffbe71 : 0x9bfeff
    box(g, 0, 4.77, 0, 2.38, 0.27, 0.68, slate)
    for (const s of [-1, 1]) {
      box(g, 0, 4.6, 0.15 * s, 2.13, 0.073, 0.105, bulb, 1.38)
      box(g, 2.5 * s, 4.86, 0, 0.14, 0.24, 8, slate)
      tube(g, 2.15 * s, 4.72, 0, 0.106, 8, iron).rotation.x = Math.PI / 2
    }
    bulbs.push(halo(g, 0, 4.42, 0, 5, bulb))
    directions.forEach(({ x: dx, z: dz }, j) => {
      if (occupied(x + dx * 8, z + dz * 8)) return
      if (z === 0 && (x === 0 || x === 8) && j === 0) return
      const m = wall(g, dx * 4, dz * 4, (-j * Math.PI) / 2)
      box(m, 0, pit ? 1 : 2.5, -0.17, 8, pit ? 8 : 5, 0.35, 0x526266)
      box(m, 0, 0.59, 0.023, 8, 1.12, 0.07, 0x23404a)
      box(m, 0, 1.2, 0.061, 8, 0.081, 0.04, brass)
      const hasPort =
        (Math.abs(x) === 32 && z % 16 === 0 && j === (x < 0 ? 3 : 1)) ||
        (z === 40 && j === 2 && x !== 40) ||
        (z === 8 && j === 2) ||
        (x === 16 && j === 1)
      if (hasPort) port(m)
      else pipes(m)
      for (const a of [-1, 1]) {
        box(m, 3.7 * a, 1.35, 0.17, 0.32, 7.3, 0.32, slate)
        box(m, 3.7 * a, 4.2, 0.71, 0.3, 2, 0.29, iron).rotation.x = 0.86
        box(m, 3.7 * a, 1.79, 0.344, 0.19, 0.56, 0.05, bulb, 0.65)
        for (let i = 0; i < 3; i++)
          box(m, 3.7 * a, 0.48 + i * 0.22, 0.349, 0.32, 0.11, 0.032, brass).rotation.z = 0.26
      }
      if (!hasPort && rand() < 0.48) {
        for (let k = 0; k < 8; k++) box(m, -2.14, k * 0.095 + 1.55, 0.105, 1.1, 0.05, 0.083, slate)
      }
    })
    batch(g)
    const sea = group(root, -x, 0, -z)
    water(sea, x, z)
  }
  box(fixed, 4, 4.36, -4.13, 16, 1.43, 0.34, iron)
  const shutter = group(moving)
  box(shutter, -1, 1.84, -4.13, 6, 3.69, 0.34, iron)
  box(fixed, 9.1, 1.84, -4.13, 5.8, 3.69, 0.34, iron)
  const glass = new T.Mesh(
    new T.PlaneGeometry(10.2, 3.58),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.08, color: 0x96edff, depthWrite: false }),
  )
  glass.position.set(1.1, 1.83, -3.96)
  fixed.add(glass)
  box(shutter, 4.1, 0.37, -4.13, 4.2, 0.74, 0.34, slate)
  box(shutter, 4.1, 3.32, -4.13, 4.2, 0.7, 0.34, iron)
  for (const x of [2.27, 5.55]) box(shutter, x, 1.85, -4.13, 0.89, 2.3, 0.34, iron)
  rim(shutter, 3.9, 1.84, -3.9, 1.35)
  ring(shutter, 3.9, 1.84, -3.96, 1.34, 0.235, iron)
  halo(fixed, 3.9, 2, -3.48, 4.1, ice, 0.17)
  add(3.9, 3.7, -3.84, '✚   МЕДБЛОК', 0, 3.18)
  const tongue = relay(moving, 2.19, 1.51, -3.5)
  const hatch = group(shutter, -1.65, 0, -3.89)
  box(hatch, 0, 1.54, 0.02, 3.06, 3.15, 0.22, slate)
  box(hatch, 0, 1.47, 0.15, 2.45, 2.94, 0.18, 0x63767b)
  rim(hatch, 0, 1.57, 0.28, 1.07)
  round(hatch, 0, 1.57, 0.25, 0.99, 0.14, iron)
  wheel(hatch, 0, 1.57, 0.5, 0.5)
  add(-1.65, 3.69, -3.81, 'КАПСУЛА  ↑', 0, 3.8, gold)
  const dark = add(-1.65, 2.94, -3.51, 'НЕТ ПИТАНИЯ', 0, 2.55, '#ff815e')
  const ready = add(-1.65, 2.94, -3.5, 'ГОТОВА', 0, 2.55)
  add(-6.9, 2.14, -3.5, '← ЩИТ   /   МОСТИК', 0, 5, gold)
  add(8.82, 2.1, -3.72, 'НИЖНИЙ ХОД  →', 0, 4.85)
  const lock = panel(shutter, 'ШЛЮЗ', 1, -3.64)
  round(lock, 0, 1.24, 0.25, 0.18, 0.13, orange, 0.85)
  box(fixed, 1.8, -0.16, -7.65, 14, 0.32, 7.4, iron)
  box(fixed, 1.8, 4.76, -7.65, 14, 0.34, 7.4, iron)
  box(fixed, 1.8, 2.37, -11.33, 14, 4.74, 0.28, iron)
  for (const x of [-5, 7.5]) box(fixed, x, 2.37, -7.6, 0.26, 4.74, 7.36, iron)
  for (const x of [-2.7, -0.54]) chair(fixed, x)
  for (let x = -4; x < 7; x += 1.35) box(fixed, x, 2.6, -11.13, 0.085, 4.27, 0.1, slate)
  round(fixed, 3.9, 1.9, -11, 1.8, 0.26, 0x328096, 1.3)
  rim(fixed, 3.9, 1.9, -10.88, 1.8)
  halo(fixed, 3.9, 2, -8, 6, ice, 0.55)
  add(-1.65, 2.7, -10.9, 'АВАРИЙНОЕ ВСПЛЫТИЕ', 0, 4.5, gold)
  add(4, 2.8, -10.85, '03   /   БАРОКАМЕРА', 0, 4)
  const fuse = panel(fixed, 'ЗАПАСНОЙ', -32, -3.63)
  const spare = group(moving, -32, 1.24, -3.27)
  tube(spare, 0, 0, 0, 0.104, 0.68, 0xffed96, 1.4)
  for (const s of [-1, 1]) tube(spare, 0, s * 0.29, 0, 0.127, 0.13, brass)
  box(fuse, 0, 1.25, 0.205, 0.44, 0.87, 0.084, iron)
  add(-35.6, 2.3, 1.5, '←  ГЕНЕРАТОР', Math.PI / 2, 4.3, gold)
  add(-35.61, 2.15, 31, '←  МАШИННЫЙ', Math.PI / 2, 4, gold)
  add(-32, 2.2, 43.6, 'ГЕНЕРАТОР  ←', Math.PI, 4, gold)
  add(-1, 2.55, 36.4, 'МОСТИК  ←     /     →  НИЖНИЙ', 0, 5.8)
  const gauges = [-1, 1].map((s) => {
    const x = s * 2.03
    box(fixed, x, 1.54, 50.77, 0.41, 2.52, 0.1, slate)
    add(x, 3.21, 50.7, s > 0 ? 'МОСТИК' : 'НИЖНИЙ', Math.PI, 1.73, gold)
    return box(moving, x, 1, 50.66, 0.25, 1, 0.084, ice, 1.04)
  })
  const gen = panel(fixed, 'ГЕНЕРАТОР', 0, 51.58, Math.PI)
  for (const s of [-1, 1]) {
    const c = group(gen, 2.03 * s, 0, 0)
    tube(c, 0, 1.49, 0, 0.67, 3, iron)
    for (let i = 0; i < 9; i++) tube(c, 0, 0.3 + i * 0.3, 0, 0.73, 0.11, i === 4 ? brass : slate)
    tube(c, 0, 3.84, 0, 0.34, 2, brass)
    box(gen, s * 0.14, 1.25, 0.23, 0.075, 0.53, 0.06, brass)
  }
  add(0, 3.94, 51.46, '03    /    МАШИННЫЙ ЗАЛ', Math.PI, 5.82)
  add(16, 2.43, 43.47, '→  МАШИННЫЙ ЗАЛ', Math.PI, 5, gold)
  add(19.6, 2.23, 39, 'КАПСУЛА  →', -Math.PI / 2, 3.76)
  add(15.96, 2.36, -3.5, '←  КАПСУЛА', 0, 4)
  add(19.55, 2.34, 5, '←  НИЖНИЙ ХОД', -Math.PI / 2, 4.33)
  add(12.44, 2.13, 17, '↑  К ВОЗДУХУ', Math.PI / 2, 3.4, gold)
  add(12.38, 2.26, 31, 'К ВОЗДУХУ  →', Math.PI / 2, 3.6, gold)
  add(7.6, 2.43, 20.45, 'ГЛУБИНА   /   ВЫХОД  →', 0, 5.2, gold)
  add(7.6, 1.25, 27.56, '←  ВЫХОД   /   ВВЕРХ', Math.PI, 5.2, gold)
  for (const z of [20.46, 27.54]) {
    for (let i = 0; i < 5; i++) {
      const x = i * 2
      const a = group(fixed, x, terrain(x, 24) + 1.2, z)
      for (const s of [-1, 1])
        box(a, 0, s * 0.148, 0, 0.46, 0.085, 0.09, 0xffc04b, 1.42).rotation.z = -s * 0.78
    }
  }
  add(-3.48, 1.07, 24, 'ГЛУБИНА  •  4 М', Math.PI / 2, 4.28, '#ff8059')
  add(19.6, 2.14, 16, 'КАПСУЛА →', -Math.PI / 2, 4.2)
  add(22.8, 2.55, 20.38, '✚  БОКОВОЙ ШЛЮЗ', 0, 4.45)
  const forkTongue = relay(moving, 35.65, 1.91, 19.86)
  for (let z = 0; z < 20; z += 4)
    tube(fixed, 35.64, 1.83, z - 2, 0.135, 4, brass, 0.32).rotation.x = Math.PI / 2
  const valve = group(moving, 32, 1.33, -3.23)
  tube(fixed, 32, 2.5, -3.59, 0.34, 5, iron)
  for (const h of [0.4, 2.18, 3.56]) tube(fixed, 32, h, -3.59, 0.428, 0.14, brass)
  const turn = wheel(valve, 0, 0, 0.18, 0.51)
  add(32, 2.85, -3.16, '✚  ДАВЛЕНИЕ', 0, 3.75)
  const levers = [
    panel(fixed, 'НАСОС', 3.65, 47, -Math.PI / 2),
    panel(fixed, 'НАСОС', 27, 27.6, Math.PI),
  ].map((m) => {
    round(m, 0, 1.23, 0.265, 0.26, 0.15, slate)
    m.updateWorldMatrix(true, false)
    const lever = group(moving)
    lever.position.set(0, 1.22, 0.33).applyMatrix4(m.matrixWorld)
    lever.rotation.y = m.rotation.y
    box(lever, 0, 0, 0, 0.15, 0.61, 0.16, orange, 0.52)
    box(lever, 0, 0.25, 0, 0.41, 0.13, 0.2, brass, 0.34)
    return lever
  })
  for (let i = 0; i < 3; i++) {
    const m = group(fixed, 38 + i * 2, 0, 43.12)
    tube(m, 0, 2.4, 0, 0.73, 5, slate)
    for (let j = 0; j < 6; j++) tube(m, 0, j * 0.72, 0, 0.81, 0.19, brass)
  }
  const pilot = group(moving, -2.7, 0.79, -9.17)
  ball(pilot, 0, 0.36, 0, 0.327, 0.43, 0.225, orange)
  ball(pilot, 0, 0.815, 0, 0.255, 0.282, 0.243, orange)
  ball(pilot, 0, 0.824, 0.088, 0.241, 0.218, 0.221, slate)
  ball(pilot, 0, 0.845, 0.152, 0.206, 0.15, 0.187, 0x376275)
  for (const s of [-1, 1]) {
    box(pilot, s * 0.169, 0.379, 0.19, 0.09, 0.63, 0.1, slate).rotation.z = s * 0.19
    ball(pilot, s * 0.33, 0.379, 0, 0.139, 0.24, 0.14, orange)
    ball(pilot, s * 0.398, 0.218, 0.19, 0.122, 0.111, 0.285, orange)
    ball(pilot, s * 0.36, 0.22, 0.46, 0.104, 0.112, 0.129, slate)
    ball(pilot, s * 0.174, 0.08, 0.23, 0.139, 0.143, 0.38, orange)
    tube(pilot, s * 0.174, -0.27, 0.49, 0.134, 0.65, orange)
    ball(pilot, s * 0.174, -0.602, 0.557, 0.131, 0.137, 0.233, slate)
  }
  batch(pilot)
  const lit = group(moving)
  for (const [x, z, r] of [
    [-18, 0, Math.PI / 2],
    [-32, 11, 0],
    [-32, 28, 0],
    [-21, 40, Math.PI / 2],
    [9, 40, Math.PI / 2],
    [16, 34, 0],
    [16, 14, 0],
    [12, 0, Math.PI / 2],
  ]) {
    arrow(lit, x, z, r, ice)
  }
  partition(fixed)
  batch(shutter)
  return (g: Game) => {
    gauges.forEach((gauge, i) => {
      const h = 0.11 + 2.25 * (i === 0 ? 1 - g.cycle : g.cycle)
      gauge.position.y = 0.36 + h / 2
      gauge.scale.y = h
    })
    shutter.position.y = 3.72 * Math.min(1, g.crossing * 5)
    pilot.visible = g.phase === 'ascent' || g.phase === 'end'
    dark.visible = !g.power
    ready.visible = g.power && !g.gate
    lit.visible = g.power
    spare.visible = !g.power && !g.fuse
    for (const lever of levers) lever.rotation.z = g.pump ? -0.77 : 0.77
    tongue.rotation.z = forkTongue.rotation.z = Math.sin(g.time * 52) * g.tongue * 0.98
    turn.rotation.z = -g.pressure * tau * 3
    for (const tile of tiles) tile.visible = Math.hypot(tile.position.x - g.p.x, tile.position.z - g.p.z) < 31
    for (const bulb of bulbs)
      bulb.material.opacity = !g.power && g.time >= 2.62 && g.time < 5 ? 0.02 : g.power ? 0.46 : 0.28
  }
}
