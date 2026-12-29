import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Scene, Vector3 as V } from 'three'
import { actors } from '../src/actors.ts'
import { castNames, parts } from '../src/cast.ts'
import { Game, arch, point, strikeTime, level } from '../src/game.ts'
import { pumpGrip, pumpBase, pumpTilt } from '../src/lever.ts'

function stage(glove) {
  const rig = new Group(),
    scene = new Scene(),
    hits = []
  for (const name of castNames) {
    const bone = new Mesh(name === 'DHandR' ? glove : undefined)
    bone.name = name
    rig.add(bone)
  }
  const animate = actors(scene, parts(rig), (...args) => hits.push(args))
  const g = new Game()
  g.start(true)
  const node = (name) => scene.getObjectByName(name)
  const world = (name, p = new V()) => node(name).localToWorld(p)
  const draw = (dt = 1 / 60) => animate(g, dt)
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
test('the thorax continues onto the planted claw, loads its shoulder and lifts away without dipping the jaw', () => {
  const { g, draw, node, world } = stage()
  g.beast = { ...arch }
  g.p = point(26.29, 25.92)
  g.cycle = 0.47
  const body = node('BBody')
  const shoulder = (side) => world('BBody', new V(side * 0.436, -0.072, 0))
  const pose = (t) => {
    g.brace = t
    g.time = 3.5 + t
    draw()
    return body.position.clone()
  }
  const rest = pose(0.16)
  const impact = pose(strikeTime)
  const contact = world('HookL1', new V(0, -0.254, 0.328))
  for (let i = 1; i <= 21; i++) {
    pose(strikeTime + i / 60)
    const claw = world('HookL1', new V(0, -0.254, 0.328))
    assert.ok(Math.hypot(contact.x - claw.x, contact.z - claw.z) < 1e-5)
    for (const tooth of [new V(0.059, -0.96, 1.383), new V(-0.059, -0.923, 1.383)]) {
      const jaw = world('BBody', tooth)
      assert.ok(jaw.y > level(jaw.x, jaw.z, g.cycle) + 0.09)
    }
  }
  const load = body.position.clone()
  assert.ok(load.x < impact.x - 0.085 && load.z > impact.z + 0.045)
  assert.ok(shoulder(1).y - shoulder(-1).y > 0.13)
  const recovery = pose(strikeTime + 0.76)
  assert.ok(recovery.x > load.x + 0.1 && recovery.y > load.y + 0.045)
  assert.ok(recovery.x < rest.x - 0.06)
  assert.ok(load.x < -0.07 && load.x > -0.18)
})
test('running hunter brakes and pushes through each tripod with the rear hook trailing the forehook', () => {
  const { g, draw, world, hits } = stage()
  g.p = point(16, 6)
  g.beast = point(16, 22)
  g.waypoint = point(16, 8)
  const step = 2.63 / 60
  const travel = []
  const contacts = {}
  draw()
  for (let i = 0; i < 122; i++) {
    g.time += 1 / 60
    g.gait += step
    g.beast.z -= step
    hits.length = 0
    draw()
    if (i < 40) continue
    travel.push(-world('BBody').z)
    for (const [x, z] of hits) {
      for (const id of ['HookL2', 'HookL0']) {
        const tip = world(id, new V(0, -0.254, 0.328))
        if (tip.distanceTo(new V(x, 0, z)) < 0.001) contacts[id] = i
      }
    }
  }
  const rate = travel.slice(6).map((z, i) => (z - travel[i]) / (6 * step))
  assert.ok(Math.min(...rate) > 0.1 && Math.min(...rate) < 0.48)
  assert.ok(Math.max(...rate) > 1.53 && Math.max(...rate) < 1.9)
  const delay = (contacts.HookL0 - contacts.HookL2) / 60
  assert.ok(delay > 0.21 && delay < 0.37)
})
test('all six claws stay planted after touchdown even when the display updates only six times a second', () => {
  const { g, draw, world, hits } = stage()
  g.p = point(16, 6)
  g.beast = point(16, 22)
  g.waypoint = point(16, 8)
  const claws = ['HookL0', 'HookL1', 'HookL2', 'HookR0', 'HookR1', 'HookR2']
  const tip = (id) => world(id, new V(0, -0.254, 0.328))
  const support = new Map()
  const tested = new Set()
  draw()
  for (let frame = 0; frame < 17; frame++) {
    g.time += 1 / 6
    g.gait += 2.63 / 6
    g.beast.z -= 2.63 / 6
    hits.length = 0
    draw(1 / 6)
    if (frame < 3) continue
    for (const [id, contact] of support) {
      assert.ok(tip(id).distanceTo(contact) < 0.001)
      tested.add(id)
    }
    support.clear()
    for (const [x, z] of hits) {
      const contact = new V(x, 0, z)
      const id = claws.find((name) => tip(name).distanceTo(contact) < 0.001)
      assert.ok(id)
      support.set(id, contact)
    }
  }
  assert.equal(tested.size, 6)
})
test('the wrist releases in an arc over successive frames, never dropping the hand with the switch', () => {
  const { g, draw, world } = stage()
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  draw()
  g.use('pump')
  const grip = () => world('DHandR', new V(-0.036, -0.138, -0.008))
  const samples = []
  for (let i = 0; i < 100; i++) {
    g.step(1 / 60)
    draw()
    if (i > 41) samples.push(grip())
  }
  const motion = samples.slice(1).map((v, i) => v.distanceTo(samples[i]))
  assert.ok(Math.max(...motion) < 0.04, Math.max(...motion).toString())
  const held = samples[0]
  assert.ok(held.distanceTo(samples[25]) > 0.22)
  assert.ok(samples[25].distanceTo(samples.at(-1)) > 0.125)
  assert.ok(samples.at(-1).distanceTo(held) > 0.54)
})
test('in deep water a moving hook splashes on entry, before hitting bottom, never on a submerged step', () => {
  const { g, node, world, hits, draw } = stage()
  const hooks = ['HookL0', 'HookL1', 'HookL2', 'HookR0', 'HookR1', 'HookR2']
  const tips = () => hooks.map((id) => world(id, new V(0, -0.254, 0.328)))
  g.p = point(16, 6)
  g.beast = point(16, 25)
  g.waypoint = point(16, 10)
  g.cycle = 0.68
  draw()
  const reached = new Set()
  for (let i = 0; i < 31; i++) {
    const before = tips()
    g.time += 1 / 12
    g.gait += 2.63 / 12
    g.beast.z -= 2.63 / 12
    hits.length = 0
    draw(1 / 12)
    const after = tips()
    for (const [x, z, strength, age] of hits) {
      assert.ok(age >= 0 && age <= 1 / 12)
      const id = before.findIndex(
        (v, j) =>
          v
            .clone()
            .lerp(after[j], 1 - age * 12)
            .distanceTo(new V(x, level(x, z, g.cycle), z)) < 0.002,
      )
      assert.ok(id >= 0 && before[id].y > after[id].y)
      assert.ok(strength > 0 && strength < 1.8)
      reached.add(id)
    }
  }
  assert.equal(reached.size, 6)
  g.cycle = 0
  for (let i = 0; i < 35; i++) {
    g.gait += 0.05
    g.beast.z -= 0.05
    hits.length = 0
    draw(0.02)
    assert.equal(hits.length, 0)
  }
  assert.ok(node('Hunter').visible)
})
test('right hand rises in anticipation only within reach of the powered switch, then settles near the hip', () => {
  const { g, draw, world } = stage()
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  g.power = false
  draw()
  const idle = world('DHandR')
  g.power = true
  draw()
  assert.ok(world('DHandR').distanceTo(idle) < 0.05)
  for (let i = 0; i < 42; i++) draw()
  assert.ok(world('DHandR').y > idle.y + 0.14)
  g.yaw += Math.PI
  for (let i = 0; i < 60; i++) draw()
  assert.ok(Math.abs(world('DHandR').y - idle.y) < 0.04)
})

test('after bracing for the switch, the glove has a shorter final reach even at ten frames per second', () => {
  const { g, draw, world } = stage()
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  const gap = () => world('DHandR', new V(-0.036, -0.138, -0.008)).distanceTo(pumpGrip(g, 'console'))
  draw()
  for (let i = 0; i < 10; i++) draw(0.1)
  const ready = gap()
  const gaps = [ready]
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 6; j++) g.step(1 / 60, new Set(i + j === 0 ? ['KeyE'] : []))
    draw(0.1)
    gaps.push(gap())
  }
  assert.ok(
    ready < 0.58 &&
      ready > 0.23 &&
      gaps[3] < 0.02 &&
      gaps[1] < ready &&
      gaps[2] < gaps[1] &&
      gaps[1] - gaps[2] < 0.33,
    JSON.stringify(gaps),
  )
})
test('on impact, the planted front shoulder settles past its initial height and supports the chest', () => {
  const { g, draw, world } = stage()
  g.beast = { ...arch }
  g.p = point(26.29, 25.92)
  const height = (t) => {
    g.brace = t
    g.time = 10 + t
    draw()
    return world('BBody', new V(-0.436, -0.072, 0)).y
  }
  const impact = height(strikeTime),
    load = height(strikeTime + 0.28),
    up = height(strikeTime + 0.89)
  assert.ok(impact - load > 0.126 && up - load > 0.14, JSON.stringify({ impact, load, up }))
})

test('both lever throws stay inside the glove over lateral approaches and from the side', () => {
  for (const [x, z, yaw, site] of [
    [26.12, 25.9, 1.12, 'console'],
    [26.28, 25.85, 1.68, 'console'],
    [26.28, 25.87, 2.12, 'console'],
    [26.65, 25.43, 2.94, 'console'],
    [2.5, 47, 1.57, 'switch'],
  ]) {
    const { g, draw, world, node } = stage()
    g.p = point(x, z)
    g.yaw = yaw
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 80; i++) {
        g.time += 1 / 60
        draw()
      }
      const palm = () => world('DHandR', new V(-0.036, -0.138, -0.008))
      let last = palm()
      g.use('pump')
      for (let i = 1; i <= 105; i++) {
        g.time += 1 / 60
        draw()
        const distance = palm().distanceTo(pumpGrip(g, site))
        const speed = palm().distanceTo(last)
        assert.ok(speed < 0.145, `jump ${speed} at ${i} on ${x}`)
        if (i >= 16 && i <= 40) {
          assert.ok(distance < 0.002, `gap ${distance} at ${i} on ${x}`)
          assert.ok(node('DArmR').scale.y < 0.35)
        }
        if (i === 105) assert.ok(distance > 0.32)
        last = palm()
      }
      assert.deepEqual(g.p, point(x, z))
    }
  }
})

test('fingers open, seat around the bar, and return to rest without deforming the shared mesh', () => {
  const shape = new BufferGeometry()
  const rest = new Float32BufferAttribute([-0.02, -0.18, 0, -0.02, -0.115, 0, -0.039, -0.145, -0.053], 3)
  shape.setAttribute('position', rest)
  const { g, node, draw } = stage(shape)
  g.p = point(26.29, 25.92)
  g.yaw = 1.15
  const fingers = () => node('DHandR').geometry.getAttribute('position')
  g.use('pump')
  g.time += 0.16
  draw()
  assert.ok(fingers().getX(0) > rest.getX(0) + 0.017)
  g.time += 0.21
  draw()
  const held = fingers()
  for (const i of [1, 2]) {
    const radius = Math.hypot(held.getX(i) + 0.036, held.getY(i) + 0.138)
    assert.ok(radius >= 0.0336 && radius < 0.038)
  }
  g.time += 1.55
  draw()
  assert.deepEqual(fingers().array, rest.array)
  assert.equal(rest.getX(0), Math.fround(-0.02))
})

test('a stopped hunter turns by stepping around planted feet and brakes before reversing', () => {
  const { g, node, draw, world } = stage()
  g.p = point(16, 11)
  g.beast = point(16, 23)
  g.waypoint = point(16, 15)
  const ids = ['HookL0', 'HookL1', 'HookL2', 'HookR0', 'HookR1', 'HookR2']
  const tips = () => ids.map((name) => world(name, new V(0, -0.254, 0.328)))
  const turn = () => node('Hunter').rotation.y
  draw()
  let prev = tips(),
    yaw = turn(),
    rate = 0,
    lifted = 0
  for (let i = 0; i < 115; i++) {
    g.waypoint = point(i < 34 ? 19 : 13, 23)
    g.time += 1 / 60
    draw()
    const delta = turn() - yaw
    assert.ok(Math.abs(delta - rate) < 0.009, `angular jump at ${i}`)
    const now = tips()
    const fixed = now.filter((p, k) => p.y < 0.001 && p.distanceTo(prev[k]) < 0.001)
    if (i > 10 && Math.abs(delta) > 0.025) {
      assert.ok(fixed.length >= 2, `support at ${i}: ${fixed.length}`)
      if (now.some((p) => p.y > 0.13)) lifted++
    }
    prev = now
    yaw = turn()
    rate = delta
  }
  assert.ok(lifted > 20)
  assert.ok(Math.sin(yaw) < -0.95)
})

test('striking paw accelerates into the surface, then stops with a delayed shoulder recoil', () => {
  const { g, draw, world, hits } = stage()
  g.p = point(26, 26)
  g.beast = { ...arch }
  g.cycle = 0.6
  const samples = []
  for (let i = -36; i <= 30; i++) {
    g.brace = strikeTime + i / 60
    g.time = g.brace
    draw()
    samples.push(world('HookL1', new V(0, -0.254, 0.328)))
  }
  const impact = samples[36]
  assert.equal(hits.filter((e) => e[2] === 1.8).length, 1)
  assert.ok(samples[35].y - impact.y > 0.078)
  assert.ok(samples[35].y - impact.y > samples[27].y - samples[28].y)
  assert.ok(samples[12].y > impact.y + 0.99)
  assert.ok(samples[40].y < impact.y - 0.1)
  assert.ok(Math.abs(samples[50].x - impact.x) < 0.001)
})

test('after silencing the pump the diver clears the line of sight to the striking claw', () => {
  const { g, draw, world } = stage()
  g.p = point(26.12, 25.65)
  g.mode = 'chase'
  g.yaw = 1.09
  g.use('pump')
  for (let i = 0; i < 80; i++) {
    g.time += 1 / 20
    draw(0.05)
  }
  const wrist = world('DHandR')
  assert.ok(wrist.y < 1.04, 'resting arm covers the splash')
  assert.ok(Math.hypot(wrist.x - g.p.x, wrist.z - g.p.z) < 0.64)
  g.p.z = 25.86
  g.use('pump')
  for (let i = 0; i < 43; i++) {
    g.time += 1 / 60
    draw()
    if (i > 15)
      assert.ok(world('DHandR', new V(-0.036, -0.138, -0.008)).distanceTo(pumpGrip(g, 'console')) < 0.002)
  }
})

test('the exported glove clears the metal on the way in, during both throws and on release', () => {
  const file = readFileSync('art/cast.glb')
  const length = file.readUInt32LE(12)
  const glb = JSON.parse(file.toString('utf8', 20, 20 + length))
  const primitive = glb.meshes.find((m) => m.name === 'DHandR').primitives[0]
  const pos = glb.accessors[primitive.attributes.POSITION]
  const view = glb.bufferViews[pos.bufferView]
  assert.equal(pos.componentType, 5126)
  assert.ok(!view.byteStride && pos.count > 500)
  const offset = file.byteOffset + 28 + length + view.byteOffset + (pos.byteOffset || 0)
  const shape = new BufferGeometry()
  shape.setAttribute(
    'position',
    new Float32BufferAttribute(new Float32Array(file.buffer, offset, pos.count * 3), 3),
  )
  const { g, draw, node } = stage(shape)
  g.p = point(26.18, 25.89)
  g.yaw = 1.1
  const hand = node('DHandR')
  const yaw = pumpBase('console').quaternion.invert()
  const p = new V(),
    axis = new V(1, 0, 0)
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 140; i++) {
      g.time += 1 / 60
      draw()
    }
    g.use('pump')
    for (let i = 1; i <= 95; i++) {
      g.time += 1 / 60
      draw()
      hand.updateWorldMatrix(true, false)
      const handle = pumpGrip(g, 'console')
      const points = hand.geometry.attributes.position
      let nearest = Infinity
      for (let j = 0; j < points.count; j++) {
        p.fromBufferAttribute(points, j).applyMatrix4(hand.matrixWorld).sub(handle).applyQuaternion(yaw)
        if (Math.abs(p.x) < 0.112) nearest = Math.min(nearest, Math.hypot(p.y, p.z))
        p.applyAxisAngle(axis, -pumpTilt(g))
        if (Math.abs(p.y) < 0.0176 && p.z < 0 && p.z > -0.252) {
          const outside = p.z < -0.13 ? Math.abs(p.x) > 0.13 : Math.abs(Math.abs(p.x) - 0.112) > 0.012
          assert.ok(outside, 'glove inside yoke')
        }
      }
      assert.ok(nearest >= 0.0336, `penetration at ${i} / ${round} distance ${nearest}`)
      if (i >= 16 && i <= 40) assert.ok(nearest < 0.036)
    }
  }
})

test('during a fast escape turn the hips trail the helmet and recover without changing aim', () => {
  const { g, node, draw } = stage()
  const hips = node('DBody').parent
  g.walking = true
  g.running = true
  draw()
  for (let i = 0; i < 15; i++) {
    g.yaw += 0.127
    g.heading = g.yaw
    draw()
  }
  const lag = hips.rotation.y + g.yaw
  assert.ok(node('DBody').rotation.z > 0.067, 'tank barely rolls in a fast change of heading')
  assert.ok(lag > 0.22 && lag < 0.45)
  assert.ok(node('DHead').rotation.y < -0.32)
  for (let i = 0; i < 60; i++) draw()
  assert.ok(Math.abs(hips.rotation.y + g.yaw) < 0.002)
  assert.ok(Math.abs(g.yaw - 1.905) < 0.00001)
})

test('after releasing reverse sprint the loaded hip still resists the recorded turn', () => {
  const { g, node, draw } = stage()
  const hips = node('Diver')
  g.p = point(17.8, 22.4)
  g.mode = 'chase'
  g.yaw = 1.21
  g.heading = g.yaw + Math.PI
  g.running = g.walking = true
  for (let i = 0; i < 80; i++) draw()
  g.running = g.walking = false
  const offsets = [30, 65, 136, 183, 233, 268, 317, 358, 416]
  let previous = 0
  for (const ms of offsets) {
    g.look(ms === 30 || ms === 233 ? -90 : -91, 0)
    const dt = (ms - previous) / 1000
    g.time += dt
    draw(dt)
    previous = ms
  }
  const lag = () => Math.abs(hips.rotation.y + g.yaw)
  assert.ok(lag() > 0.68 && lag() < 1.06, `hip lag ${lag()}`)
  const tank = node('DBody')
  assert.ok(tank.rotation.z < -0.21)
  g.heading = g.yaw
  g.running = g.walking = true
  for (let i = 0; i < 6; i++) draw()
  assert.ok(lag() > 0.32, 'lost the turn on the first forward step')
  for (let i = 0; i < 65; i++) draw()
  assert.ok(lag() < 0.004)
})

test('backpedalling under load gradually clears the sightline and releases on stopping and retry', () => {
  function retreat(reverse, pursued) {
    const { g, draw, world } = stage()
    g.mode = pursued ? 'chase' : 'patrol'
    g.yaw = 0
    g.heading = reverse ? Math.PI : 0
    g.running = g.walking = true
    g.stride = 2
    g.time = 10
    const helmet = () => world('DHead', new V(0, 0.1, 0))
    const path = []
    for (let i = 0; i < 80; i++) {
      draw()
      path.push(helmet().x)
    }
    const before = helmet()
    g.pause(true)
    draw(1)
    assert.deepEqual(helmet(), before)
    g.pause(false)
    g.running = g.walking = false
    for (let i = 0; i < 60; i++) draw()
    const idle = helmet().x
    g.start(true)
    draw()
    return { path, idle, reset: helmet().x }
  }
  const front = retreat(false, true)
  const back = retreat(true, true)
  const clear = retreat(true, false)
  const shift = back.path.map((x, i) => front.path[i] - x)
  assert.ok(shift[0] < 0.015 && shift.at(-1) > 0.13 && shift.at(-1) < 0.23)
  assert.ok(shift.every((x, i) => !i || Math.abs(x - shift[i - 1]) < 0.025))
  assert.ok(Math.abs(clear.path.at(-1) - front.path.at(-1)) < 0.02)
  assert.ok(Math.abs(back.idle - front.idle) < 0.002)
  assert.equal(back.reset, front.reset)
})
