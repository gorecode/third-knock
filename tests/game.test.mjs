import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, clear, point, sites, depth, noise, distance, fits, terrain, direction } from '../src/game.ts'
function live(checkpoint = false) {
  const game = new Game()
  game.start(checkpoint)
  return game
}
function tick(g, seconds, ...keys) {
  for (let i = 0; i < Math.round(seconds * 60); i++) g.step(1 / 60, new Set(keys))
}
function use(g, x, z, seconds = 0.5) {
  g.p = point(x, z)
  tick(g, seconds, 'KeyE')
  tick(g, 0.05)
}
test('first click, ankle depth, true knocks before the reply, no power bypass', () => {
  const g = new Game(),
    events = []
  g.emit = (e) => events.push(e)
  tick(g, 5, 'KeyW')
  assert.equal(g.time, 0)
  g.start()
  assert.equal(g.air, 100)
  assert.ok(g.water > 0.1 && g.water < 0.3)
  tick(g, 8)
  assert.equal(g.mode, 'dormant')
  assert.deepEqual(
    events.slice(1).map((e) => e.kind),
    ['knock', 'knock', 'knock', 'blackout', 'rattle', 'knock', 'knock', 'knock'],
  )
  use(g, -2, -2)
  assert.equal(g.inside, false)
  use(g, 0, 50, 2)
  assert.equal(g.power, false)
})
test('swap levels gradually, lock first cycle then reverse, pit never drains', () => {
  const g = live(),
    b = point(-32, 20),
    l = point(16, 23)
  assert.ok(depth(b, 0) < 0 && depth(l, 0) > 1.72)
  use(g, -32, -2)
  assert.equal(g.fuse, true)
  use(g, 0, 50, 1.4)
  assert.ok(g.power && g.pump && !g.fuse)
  use(g, 2, 47)
  assert.equal(g.pump, true)
  tick(g, 6)
  assert.ok(g.cycle > 0.45 && g.cycle < 0.6)
  tick(g, 7)
  assert.equal(g.cycle, 1)
  assert.ok(depth(b, 1) > 1 && depth(l, 1) < 0.25)
  use(g, 2, 47)
  assert.ok(!g.pump)
  tick(g, 12)
  assert.ok(g.cycle > 0.47 && g.cycle < 0.55)
  tick(g, 15)
  assert.equal(g.cycle, 0)
  use(g, 2, 47)
  assert.ok(g.pump)
  for (let c = 0; c <= 1; c += 0.125) {
    assert.ok(depth(sites.pit, c) > 1.72)
    assert.ok(depth(b, c) < 1.72 || depth(l, c) < 1.72)
  }
  assert.equal(terrain(16, 24), 0)
})
test('solid corner blocks view, pump and footfalls compete, sight wins, break chase', () => {
  const g = live(true)
  g.beast = point(16, 32)
  g.p = point(24, 24)
  assert.ok(!clear(g.beast, g.p))
  assert.ok(!fits(22, 31))
  g.hear(g.p, 26)
  assert.equal(g.mode, 'pump')
  g.pump = false
  g.hear(g.p, noise(false, 1))
  assert.equal(g.mode, 'pump')
  g.hear(g.p, noise(true, 1))
  assert.equal(g.mode, 'listen')
  g.p = point(16, 23)
  g.pump = true
  tick(g, 0.1)
  assert.equal(g.mode, 'chase')
  g.p = point(25, 24)
  tick(g, 1 / 60)
  assert.equal(g.mode, 'search')
  tick(g, 1)
  assert.equal(g.mode, 'pump')
  assert.equal(direction(point(0, 0), point(1, 0), Math.PI / 2), '↑ впереди')
})
test('hunter follows connected floor to machinery then investigates and leaves', () => {
  const g = live(true)
  g.beast = point(16, 40)
  for (let i = 0; i < 150; i++) {
    tick(g, 0.2)
    assert.ok(fits(g.beast.x, g.beast.z, 0.3))
  }
  assert.ok(distance(g.beast, sites.pump) < 0.5)
  g.pump = false
  g.hear(point(40, 34), 12)
  tick(g, 3.5)
  assert.equal(g.mode, 'search')
  tick(g, 6)
  assert.equal(g.mode, 'patrol')
})
test('silence unmasks the valve, reply follows beast, pump hides rattle', () => {
  const g = live(true),
    events = []
  g.emit = (e) => events.push(e)
  g.p = point(27, 25.9)
  tick(g, 6)
  assert.equal(events.filter((e) => e.kind === 'rattle').length, 0)
  use(g, 27, 26)
  tick(g, 6)
  assert.equal(events.filter((e) => e.kind === 'rattle').length, 1)
  const taps = events.filter((e) => e.kind === 'knock')
  assert.ok(taps.length >= 6 && taps.at(-1).at.x > 35)
})
test('pause freezes input, knocks, level, air and hunter, restore only at surface', () => {
  const g = live(true)
  g.p = point(1, 24)
  g.pump = false
  tick(g, 2)
  assert.ok(g.air < 100)
  g.pause(true)
  const snapshot = JSON.stringify(g)
  tick(g, 20, 'KeyW', 'KeyE')
  g.look(100, 50)
  assert.equal(JSON.stringify(g), snapshot)
  g.pause(false)
  g.p = point(16, 24)
  tick(g, 3)
  assert.equal(g.air, 100)
})
test('drown before and after checkpoint, no inherited rescue or chase', () => {
  for (const powered of [false, true]) {
    const g = live(powered)
    g.p = point(0, 24)
    g.gate = true
    g.fuse = true
    tick(g, 20.2)
    assert.equal(g.phase, 'dead')
    assert.equal(g.air, 0)
    assert.match(g.cause, /воздух/)
    tick(g, 2.4)
    assert.equal(g.phase, 'live')
    assert.equal(g.power, powered)
    assert.equal(g.air, 100)
    assert.ok(!g.gate && !g.rescued && !g.danger && !g.fuse)
    assert.equal(g.p.z, powered ? 47 : 5.1)
  }
})
test('catch has warning and grace period', () => {
  const g = live(true)
  g.p = point(16, 24)
  g.beast = point(17, 24)
  tick(g, 1)
  assert.equal(g.phase, 'live')
  assert.equal(g.mode, 'chase')
  tick(g, 0.6)
  assert.equal(g.phase, 'dead')
  assert.match(g.cause, /Хищник/)
  tick(g, 2.5)
  assert.ok(g.live && g.pump && !g.danger)
})
for (const rescue of [false, true])
  test('reversible hatch, launch and ending ' + rescue, () => {
    const g = live(true),
      events = []
    g.emit = (e) => events.push(e)
    use(g, 1, -2)
    assert.ok(!g.gate)
    if (rescue) {
      use(g, 32, -2, 5)
      assert.ok(g.pressure > 0 && g.pressure < 1)
      use(g, 1, -2, 2)
      assert.ok(!g.gate)
      use(g, 32, -2, 8)
      use(g, 1, -2, 2)
      assert.ok(g.gate && !g.rescued)
      use(g, -2, -2)
      assert.ok(!g.inside)
      tick(g, 7)
      assert.ok(g.rescued)
    }
    use(g, -2, -2)
    assert.ok(g.inside)
    tick(g, 0.5, 'KeyE')
    assert.ok(!g.inside)
    assert.equal(g.rescued, rescue)
    tick(g, 0.1)
    use(g, -2, -2)
    use(g, -2, -8, 2)
    assert.equal(g.phase, 'live')
    use(g, -2, -8, 2.5)
    assert.equal(g.phase, 'ascent')
    g.pause(true)
    tick(g, 10)
    assert.equal(g.phase, 'ascent')
    g.pause(false)
    tick(g, 8)
    assert.equal(g.phase, 'end')
    assert.equal(events.at(-1).text, rescue ? 'pair' : 'solo')
    assert.match(events.at(-2).text, rescue ? /пола/ : /Снаружи/)
    g.start()
    assert.ok(!g.power && !g.inside && !g.rescued)
  })
test('a short tap works at a console, holding never repeats or launches', () => {
  const g = live(true)
  g.p = point(26.65, 24.69)
  g.step(1 / 60, new Set(['KeyE']))
  assert.equal(g.pump, false)
  tick(g, 1, 'KeyE')
  assert.equal(g.pump, false)
  tick(g, 0.1)
  tick(g, 0.1, 'KeyE')
  assert.ok(g.pump)
  tick(g, 0.1)
  use(g, -2, -2)
  assert.ok(g.inside)
  g.p = point(-2, -8)
  tick(g, 0.5, 'KeyE')
  assert.equal(g.phase, 'live')
})
test('initial reply is attached to the dormant hunter', () => {
  const g = live(),
    events = []
  g.emit = (e) => events.push(e)
  tick(g, 7)
  assert.deepEqual(events.at(-1).at, g.beast)
})
test('marked exit above pit gives air throughout flooding and draining', () => {
  for (let i = 0; i <= 100; i++) {
    const c = i / 100
    assert.ok(depth(point(12, 24), c) < 1.55)
    assert.ok(depth(point(4, 24), c) > 1.72)
  }
})
test('losing focus during death cannot silently resume a new attempt', () => {
  const g = live(true)
  g.die('Захват')
  g.pause(true)
  tick(g, 4)
  assert.equal(g.phase, 'dead')
  assert.equal(g.age, 0)
  g.pause(false)
  tick(g, 2.6)
  assert.ok(g.live && g.power)
})
test('a water sprint carries around the bend, a quiet step does not, restoring pump diverts it', () => {
  for (const run of [false, true]) {
    const g = live(true)
    g.p = point(26.65, 25.43)
    g.yaw = Math.PI / 2
    tick(g, 0.1, 'KeyE')
    tick(g, 1)
    assert.equal(g.mode, 'patrol')
    assert.ok(!clear(g.beast, g.p))
    tick(g, 0.15, 'KeyW', ...(run ? ['ShiftLeft'] : []))
    assert.equal(g.mode, run ? 'listen' : 'patrol')
    const before = { ...g.beast }
    tick(g, 0.1, 'KeyE')
    assert.equal(g.mode, 'pump')
    assert.ok(distance(before, g.beast) < 0.31)
  }
})
test('wall collision bounds the player and water slows a sprint', () => {
  const g = live()
  tick(g, 8, 'KeyW', 'ShiftLeft')
  assert.ok(g.p.z > -4 && g.p.z < -3)
  g.yaw = 0
  g.p = point(-32, 24)
  tick(g, 1, 'KeyW', 'ShiftLeft')
  const dry = 24 - g.p.z
  g.p = point(16, 24)
  tick(g, 1, 'KeyW', 'ShiftLeft')
  assert.ok(24 - g.p.z < dry * 0.6 && g.wet && g.air > 90)
})
