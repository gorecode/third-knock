import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, point, fits, distance, clear, sites } from '../src/game.ts'

const key = new Set(['KeyE'])
const dt = 1 / 60
function atConsole() {
  const g = new Game()
  g.start(true)
  g.p = point(26.29, 25.92)
  return g
}
test('real console and arch block sight and movement, both escape corridors stay open', () => {
  assert.equal(fits(27, 27.4), false)
  assert.equal(fits(33, 22), false)
  assert.equal(fits(33, 27.82), false)
  assert.equal(clear(point(32, 22), point(36, 22)), false)
  assert.equal(clear(point(26, 24), point(40, 24), 0.4), true)
  assert.equal(clear(point(32, 25), point(32, 0), 0.41), true)
})
test('motor switch changes light time only once, hunter physically reaches the jamb and strikes once', () => {
  const g = atConsole(),
    events = []
  g.emit = (e) => events.push(e)
  assert.ok(g.pumpToggleTime < 0)
  g.step(dt, key)
  assert.equal(g.pumpToggleTime, dt)
  assert.ok(!g.pump)
  for (let i = 0; i < 5 * 60; i++) g.step(dt, key)
  assert.equal(g.pumpToggleTime, dt)
  assert.ok(distance(g.beast, sites.pump) > 6)
  for (let i = 0; i < 12 * 60 && !g.brace; i++) {
    const prev = { ...g.beast }
    g.step(dt)
    assert.ok(distance(prev, g.beast) < 0.05)
    assert.ok(fits(g.beast.x, g.beast.z, 0.32))
  }
  assert.ok(g.brace > 0)
  assert.ok(distance(g.beast, point(33, 25.45)) < 0.25)
  assert.equal(g.mode, 'chase')
  const from = { ...g.beast }
  g.pause(true)
  const frozen = JSON.stringify(g)
  g.step(1, key)
  assert.equal(JSON.stringify(g), frozen)
  g.pause(false)
  for (let i = 0; i < 85; i++) g.step(dt)
  assert.ok(distance(g.beast, from) < 0.12)
  assert.equal(events.filter((e) => e.kind === 'strike').length, 1)
  for (let i = 0; i < 115; i++) g.step(dt)
  assert.ok(g.beast.x < 31)
  assert.equal(g.brace, 0)
  assert.equal(events.filter((e) => e.kind === 'strike').length, 1)
  g.start(true)
  assert.ok(g.pumpToggleTime < 0 && !g.brace)
})
test('frame response depends on a pursuit from the tunnel, never freezes ordinary movement', () => {
  const g = atConsole()
  g.beast = point(33.1, 25.45)
  g.p = point(0, 47)
  for (let i = 0; i < 60; i++) g.step(dt)
  assert.ok(g.beast.x > 34)
  assert.equal(g.brace, 0)
  g.p = point(30, 25)
  const before = { ...g.p }
  g.step(dt, new Set(['KeyW']))
  assert.ok(distance(before, g.p) > 0)
})
test('the sump delays flooding at the arch but never changes the endpoints or pit', () => {
  const g = atConsole()
  g.step(dt, key)
  const first = g.water
  assert.ok(first > 0 && first < 0.13)
  for (let i = 0; i < 13 * 60; i++) g.step(dt)
  assert.ok(g.water > 0.4 && g.water < 0.65)
  const before = g.water
  g.step(dt, key)
  g.step(dt)
  assert.ok(g.water < before)
  g.cycle = 0
  assert.ok(g.water > 1.72)
  g.p = point(0, 24)
  g.cycle = 1
  assert.ok(g.water > 1.72)
})
test('a short loss of sight at the corner cannot duplicate the warning or grace period', () => {
  const g = atConsole(),
    events = []
  g.p = point(26.15, 25.6)
  g.emit = (e) => events.push(e)
  g.step(dt, key)
  for (let i = 0; i < 11 * 60; i++) g.step(dt)
  assert.equal(g.mode, 'chase')
  assert.equal(events.filter((e) => e.kind === 'shriek').length, 1)
  assert.equal(g.alert, 0)
})
