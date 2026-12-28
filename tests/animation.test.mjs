import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, Scene, Vector3 as V } from 'three'
import { actors } from '../src/actors.ts'
import { castNames, parts } from '../src/cast.ts'
import { Game, arch, point, strikeTime, level } from '../src/game.ts'
import { pumpGrip } from '../src/lever.ts'

function stage() {
  const rig = new Group(),
    scene = new Scene(),
    hits = []
  for (const name of castNames) {
    const bone = new Mesh()
    bone.name = name
    rig.add(bone)
  }
  const animate = actors(scene, parts(rig), (...args) => hits.push(args))
  const g = new Game()
  g.start(true)
  const node = (name) => scene.getObjectByName(name)
  const world = (name, p = new V()) => node(name).localToWorld(p)
  const draw = () => animate(g, 1 / 60)
  return { g, hits, node, world, draw }
}

test('forearm bends and wrist follows the moving handle, then releases', () => {
  const { g, node, world, draw } = stage()
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  draw()
  g.step(1 / 60, new Set(['KeyE']))
  const gap = () => world('DHandR', new V(-0.036, -0.138, -0.008)).distanceTo(pumpGrip(g, 'console'))
  for (let i = 0; i < 74; i++) {
    g.step(1 / 60)
    draw()
    if (i >= 16 && i <= 39) {
      assert.ok(gap() < 0.01)
      assert.ok(node('DArmR').scale.y < 0.34)
    }
  }
  assert.ok(gap() > 0.5)
})

test('upper hooks hold both jambs through recoil, lower claw enters water exactly once', () => {
  const { g, hits, world, draw } = stage()
  g.beast = { ...arch }
  g.p = point(26.29, 25.92)
  g.cycle = 0.6
  const tip = (name) => world(name, new V(0, -0.254, 0.328))
  for (const t of [0.5, 0.86, strikeTime, 1.31, 1.41]) {
    g.brace = t
    draw()
    assert.ok(tip('HookL2').distanceTo(new V(32.703, 3.12, 23.27)) < 1e-5)
    assert.ok(tip('HookR2').distanceTo(new V(32.703, 3.12, 27.63)) < 1e-5)
    if (t === strikeTime)
      assert.ok(tip('HookL1').distanceTo(new V(31.3, level(31.3, 24.34, g.cycle), 24.34)) < 1e-5)
  }
  assert.deepEqual(hits, [[31.3, 24.34, 1.8, 0]])
  g.start(true)
  draw()
  assert.ok(tip('HookL2').x > 36)
})
test('plant holds while the other boot lifts, paused input cannot move it', () => {
  const { g, world, draw } = stage()
  const advance = () => {
    g.step(1 / 60, new Set(['KeyW']))
    draw()
  }
  advance()
  const start = world('DBootR')
  for (let i = 0; i < 21; i++) advance()
  assert.ok(start.distanceTo(world('DBootR')) < 1e-6)
  const swing = world('DBootL')
  assert.ok(swing.y > start.y + 0.1)
  g.pause(true)
  advance()
  assert.deepEqual(swing, world('DBootL'))
})
test('medic crosses to second seat and pilot appears only after launch', () => {
  const { g, node, world, draw } = stage()
  g.start()
  draw()
  assert.ok(node('Wrench').visible)
  g.crossing = 1
  g.inside = true
  draw()
  assert.ok(!node('Diver').visible && !node('Wrench').visible)
  assert.ok(Math.abs(world('MBody').x + 0.54) < 1e-6)
  g.phase = 'ascent'
  draw()
  assert.ok(node('Diver').visible)
  assert.ok(Math.abs(world('DBody').x + 2.7) < 1e-6)
})

test('lever waits for hand, the pose eases in and a reversal has angular inertia', () => {
  const { g, node, draw, world } = stage()
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  g.waypoint = point(39, 42)
  draw()
  const initial = world('DHandR'),
    start = pumpGrip(g, 'console')
  g.step(1 / 60, new Set(['KeyE']))
  g.waypoint = point(42, 42)
  const angle = node('Hunter').rotation.y
  draw()
  assert.ok(Math.abs(node('Hunter').rotation.y - angle) < 0.072)
  for (let i = 0; i < 8; i++) {
    g.step(1 / 60)
    draw()
  }
  assert.ok(world('DHandR').distanceTo(initial) < 0.68)
  assert.ok(pumpGrip(g, 'console').distanceTo(start) < 0.001)
})
test('the passengers look toward each other, distant actors stay simulated beyond the view', () => {
  const { g, node, draw } = stage()
  g.start()
  draw()
  assert.equal(node('Medic').visible, true)
  const before = g.gait
  g.start(true)
  g.beast = point(16, 24)
  for (let i = 0; i < 70; i++) g.step(1 / 60)
  draw()
  assert.equal(node('Medic').visible, false)
  assert.ok(g.gait > before)
  assert.equal(node('Hunter').visible, false)
  g.inside = true
  g.crossing = 1
  g.phase = 'ascent'
  draw()
  assert.ok(node('Medic').visible)
  assert.ok(node('MHead').rotation.y < 0 && node('DHead').rotation.y < 0)
})
test('the cylinder lags a turn while the helmet leads and the body settles', () => {
  const { g, node, draw } = stage()
  draw()
  const tank = node('DBody'),
    head = node('DHead')
  const initial = tank.rotation.y,
    initialHead = head.rotation.y
  g.look(240, 0)
  draw()
  const lag = tank.rotation.y - initial
  assert.ok(lag > 0.13 && lag < 0.5)
  assert.ok(head.rotation.y < initialHead - 0.1)
  for (let i = 0; i < 60; i++) {
    g.step(1 / 60)
    draw()
  }
  assert.ok(Math.abs(tank.rotation.y - initial) < 0.003)
})
test('right hand follows a whole valve revolution without overextending on approach', () => {
  const { g, node, world, draw } = stage()
  g.p = point(32, -0.8)
  const keys = new Set(['KeyE'])
  for (let i = 0; i < 300; i++) {
    g.step(1 / 60, keys)
    draw()
    assert.ok(node('DArmR').scale.y < 0.353)
    assert.ok(node('DForeR').scale.y < 0.353)
    if (i < 58) continue
    const c = g.pressure * Math.PI * 6
    const handle = new V(32 + 0.51 * Math.sin(c), 1.33 + 0.51 * Math.cos(c), -2.94)
    assert.ok(world('DHandR', new V(-0.036, -0.138, -0.008)).distanceTo(handle) < 0.02)
  }
})
test('the hunter staggers all six impacts and keeps the central talon anchored through a turn', () => {
  const { g, node, draw, hits, world } = stage()
  g.p = point(16, 6)
  g.beast = point(16, 22)
  g.waypoint = point(16, 8)
  const claws = ['HookL0', 'HookL1', 'HookL2', 'HookR0', 'HookR1', 'HookR2']
  const tip = (id) => world(id, new V(0, -0.254, 0.328))
  const planted = new Set()
  let peak = 0,
    trough = 10,
    rotated = false
  draw()
  for (let i = 0; i < 118; i++) {
    g.time += 1 / 60
    g.gait += 2.63 / 60
    g.beast.z -= 2.63 / 60
    hits.length = 0
    draw()
    if (i < 20) continue
    const height = node('BBody').position.y
    peak = Math.max(peak, height)
    trough = Math.min(trough, height)
    assert.ok(hits.length <= 1)
    if (hits.length === 0) continue
    const [x, z] = hits[0]
    const id = claws.find((name) => tip(name).distanceTo(new V(x, 0, z)) < 0.001)
    assert.ok(id)
    planted.add(id)
    if (!rotated && id === 'HookL1') {
      const anchor = tip(id),
        hinge = world(id)
      g.waypoint = point(18, 18)
      for (let j = 0; j < 10; j++) {
        g.gait += 0.04
        g.beast.z -= 0.04
        draw()
        assert.ok(tip(id).distanceTo(anchor) < 0.001)
        assert.ok(world(id).distanceTo(hinge) < 0.001)
      }
      rotated = true
    }
  }
  assert.ok(rotated)
  assert.equal(planted.size, 6)
  assert.ok(peak - trough > 0.28)
})
test('a moving hunter cannot snap a claw from the floor to a wall on the next frame', () => {
  const { g, draw, world } = stage()
  g.p = point(26.29, 25.92)
  const claws = ['HookL0', 'HookL1', 'HookL2', 'HookR0', 'HookR1', 'HookR2']
  const tips = () => claws.flatMap((name) => [world(name, new V(0, -0.254, 0.328)), world(name)])
  draw()
  let prior = tips(),
    peak = 0
  for (let i = 0; i < 60 * 16; i++) {
    g.step(1 / 60, i === 0 ? new Set(['KeyE']) : undefined)
    draw()
    const next = tips()
    for (let j = 0; j < next.length; j++) peak = Math.max(peak, next[j].distanceTo(prior[j]))
    prior = next
  }
  assert.ok(g.braced)
  assert.ok(peak < 0.25, `peak claw movement in meters ${peak}`)
})
test('a late display frame carries forward time since the claw met water', () => {
  const { g, draw, hits } = stage()
  g.beast = { ...arch }
  g.p = point(26.29, 25.92)
  g.brace = strikeTime - 0.07
  draw()
  g.brace += 0.22
  draw()
  const hitsAtClaw = hits.filter((a) => a[2] === 1.8)
  assert.equal(hitsAtClaw.length, 1)
  assert.ok(Math.abs(hitsAtClaw[0][3] - 0.15) < 1e-6)
})
test('a visible pursuit lowers the diver into a braced stance, then releases it without moving his feet', () => {
  const { g, node, world, draw } = stage()
  g.p = point(26.29, 25.92)
  draw()
  const tank = node('DBody')
  const up = tank.position.y,
    lean = tank.rotation.x
  const boot = world('DBootR')
  g.mode = 'chase'
  for (let i = 0; i < 36; i++) draw()
  assert.ok(up - tank.position.y > 0.041)
  assert.ok(lean - tank.rotation.x > 0.095)
  assert.ok(boot.distanceTo(world('DBootR')) < 0.01)
  g.mode = 'pump'
  for (let i = 0; i < 76; i++) draw()
  assert.ok(Math.abs(up - tank.position.y) < 0.003)
})
