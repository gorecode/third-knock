import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, point, fits, clear, terrain } from '../src/game.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { shoulderView } from '../src/camera.ts'
import { pumpGrip } from '../src/lever.ts'
const camera = new PerspectiveCamera(49, 16 / 9, 0.045, 40)

test('at the real pump a free shoulder view frames the diver, escape route, arch and lever in order', () => {
  const g = new Game()
  g.start(true)
  g.p = point(26.16, 25.63)
  g.yaw = 1.09
  g.pitch = 0.025
  shoulderView(g, camera)
  camera.updateMatrixWorld()
  const x = (v) => v.project(camera).x * 0.5 + 0.5
  const actor = x(new Vector3(g.p.x, 1.52, g.p.z))
  const exit = x(new Vector3(34.68, 2.52, 19.92))
  const arch = x(new Vector3(33, 1.9, 25.45))
  const grip = x(pumpGrip(g, 'console'))
  assert.ok(actor > 0.11 && actor < 0.26 && exit > actor && exit < 0.42, JSON.stringify({ actor, exit }))
  assert.ok(arch > 0.6 && arch < 0.77 && grip > arch + 0.12 && grip < 0.99, JSON.stringify({ arch, grip }))
  g.look(900, 40)
  shoulderView(g, camera)
  camera.updateMatrixWorld()
  assert.ok(x(new Vector3(33, 1.9, 25.45)) < 0 || camera.getWorldDirection(new Vector3()).x < 0)
})
test('close turns avoid wall, console and frame, including retry and underwater', () => {
  const g = new Game()
  g.start()
  for (const p of [
    point(26.21, 26.89),
    point(32.22, 22.95),
    point(16, -3.56),
    point(3.2, 24),
    point(-35.55, 43.56),
  ]) {
    assert.ok(fits(p.x, p.z))
    g.p = p
    g.wet = g.water > 1.72
    for (let i = 0; i < 36; i++) {
      g.yaw = (i * Math.PI) / 18
      shoulderView(g, camera)
      const q = camera.position
      assert.ok(fits(q.x, q.z, 0.2) && clear(p, q, 0.18))
      if (g.wet) assert.ok(q.y < g.water + terrain(p.x, p.z))
    }
  }
})
test('both seats in view during ascent, camera stops at bulkhead when backing up inside', () => {
  const g = new Game()
  g.start(true)
  g.use('hatch')
  g.p.z = -5.45
  shoulderView(g, camera)
  assert.ok(camera.position.z < -4.25)
  g.use('launch')
  shoulderView(g, camera)
  camera.updateMatrixWorld()
  for (const x of [-2.7, -0.54]) assert.ok(Math.abs(new Vector3(x, 1.45, -9.6).project(camera).x) < 0.83)
})
test('the helmet stays in shot when turning away from the pump and from a blind corner', () => {
  const g = new Game()
  g.start(true)
  for (const p of [point(26.65, 26.67), point(26.21, 26.89), point(16, -3.56), point(-35.55, 43.56)]) {
    g.p = p
    for (let i = 0; i < 36; i++) {
      g.yaw = (i * Math.PI) / 18
      g.pitch = 0.12
      shoulderView(g, camera)
      camera.updateMatrixWorld()
      const helmet = new Vector3(p.x, 1.72, p.z).project(camera)
      assert.ok(
        Math.abs(helmet.y) < 0.96 && Math.abs(helmet.x) < 0.95 && Math.abs(helmet.z) < 1,
        JSON.stringify({ p, yaw: g.yaw, helmet }),
      )
      assert.ok(camera.position.distanceTo(new Vector3(p.x, 1.72, p.z)) > 0.54)
      if (p.x === 26.65 && i === 1) assert.ok(camera.position.z > 27.65, 'slide behind left shoulder')
    }
  }
})
test('a closing hunter shortens the boom behind the diver without moving it through a wall or on a frontal approach', () => {
  const g = new Game()
  g.start(true)
  g.mode = 'chase'
  g.p = point(17.33, 19.59)
  g.yaw = -0.155
  g.pitch = 0.085
  const pose = (x, z) => {
    g.beast = point(x, z)
    shoulderView(g, camera)
    assert.ok(clear(g.p, camera.position, 0.18))
    return camera.position.clone()
  }
  const free = pose(17.33, 12.59)
  assert.ok(pose(17.33, 18.05).equals(free))
  const near = pose(free.x + 0.45, free.z + 1.55)
  assert.ok(near.distanceTo(free) > 0.56 && near.y > free.y + 0.11)
  const middle = pose(free.x + 0.45, free.z + 2.1)
  assert.ok(middle.distanceTo(free) > 0 && middle.distanceTo(free) < near.distanceTo(free))
  assert.ok(pose(17.33, 27).equals(free))
  g.p = point(19.25, 18.25)
  const corner = pose(16, 12)
  assert.ok(pose(20.8, 20.8).equals(corner))
})
test('the free shoulder puts the crown in the upper third, clear of the service lamp', () => {
  const g = new Game()
  g.start(true)
  g.p = point(26.29, 25.56)
  g.yaw = 1.09
  g.pitch = 0.025
  shoulderView(g, camera)
  camera.updateMatrixWorld()
  const crown = new Vector3(g.p.x, 1.81, g.p.z).project(camera)
  assert.ok(crown.x < -0.68 && crown.x > -0.78 && crown.y > 0.39 && crown.y < 0.56, JSON.stringify(crown))
})

test('pivoting into the lower passage with a hunter at the camera keeps the running shoulder in view', () => {
  const g = new Game()
  g.start(true)
  g.mode = 'chase'
  g.p = point(17.6, 22.3)
  g.pitch = 0.085
  g.running = g.walking = true
  for (const z of [23.9, 24.3, 25.1, 26.2]) {
    g.beast = point(18.9, z)
    for (let i = 0; i < 21; i++) {
      g.yaw = 1.86 - i * 0.1
      shoulderView(g, camera)
      camera.updateMatrixWorld()
      const shoulder = new Vector3(
        g.p.x + 0.23 * Math.cos(g.yaw),
        1.405,
        g.p.z + 0.23 * Math.sin(g.yaw),
      ).project(camera)
      assert.ok(Math.abs(shoulder.y) < 0.64 && Math.abs(shoulder.x) < 0.8, JSON.stringify({ z, i, shoulder }))
      assert.ok(clear(g.p, camera.position, 0.18))
    }
  }
})
