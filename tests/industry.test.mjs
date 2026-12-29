import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Object3D, Vector3 } from 'three'
import { Game } from '../src/game.ts'
import { armLength, hinge, pumpGrip, pumpBase, pumpTilt } from '../src/lever.ts'

test('both pump grips remain reachable, below the dial and on the rotating handle', () => {
  const anchors = {
    console: new Vector3(26.79, 1.368, 27.02),
    switch: new Vector3(3.084, 1.368, 47.09),
  }
  for (const site of ['console', 'switch']) {
    const base = pumpBase(site)
    const lever = new Object3D()
    lever.position.copy(hinge)
    base.add(lever)
    const game = new Game()
    const off = pumpGrip(game, site)
    assert.ok(off.y > 1.2 && off.y < 1.22)
    game.pump = true
    const on = pumpGrip(game, site)
    assert.ok(on.y > 1.515 && on.y < 1.54)
    assert.ok(on.clone().lerp(off, 0.5).distanceTo(anchors[site]) < 0.01)
    game.pumpToggleTime = 14
    for (const pump of [true, false]) {
      game.pump = pump
      const start = pump ? off : on
      const end = pump ? on : off
      let previous = 0
      for (const elapsed of [-1, 0, 0.06, 0.26, 0.34, 0.465, 0.61, 0.67, 5]) {
        game.time = game.pumpToggleTime + elapsed
        const grip = pumpGrip(game, site)
        lever.rotation.x = pumpTilt(game)
        const model = lever.localToWorld(new Vector3(0, 0, armLength))
        assert.ok(model.distanceTo(grip) < 1e-8)
        if (elapsed <= 0.26) assert.deepEqual(grip, start)
        if (elapsed === 0.465) assert.ok(Math.abs(grip.y - 1.368) < 1e-8)
        if (elapsed >= 0.67) assert.deepEqual(grip, end)
        assert.ok(start.distanceTo(grip) >= previous)
        previous = start.distanceTo(grip)
      }
    }
  }
})

test('medic shutter has one solid face around an open round port, including plate corners', async () => {
  const { Mesh, Raycaster } = await import('three')
  const { shutterPlate } = await import('../src/industry.ts')
  const plate = new Mesh(shutterPlate())
  const look = (x, y) =>
    new Raycaster(new Vector3(x, y, 0), new Vector3(0, 0, -1)).intersectObject(plate).length
  assert.ok(plate.geometry.index)
  assert.equal(look(-1.41, 2.273), 1)
  assert.equal(look(6.103, 1.51), 1)
  for (let i = 0; i < 19; i++) {
    const t = (i * 2 * Math.PI) / 19 + 0.091
    const through = (r) => look(3.9 + Math.cos(t) * r, 1.84 + Math.sin(t) * r)
    assert.equal(through(1.09), 0)
    assert.equal(through(1.35), 1)
  }
})

test('station moves the fuse to the generator, lifts the seal, times the local light and resets props', async (t) => {
  const { Scene } = await import('three')
  const { station } = await import('../src/station.ts')
  const scene = new Scene()
  const labels = []
  const ctx = {
    beginPath() {},
    arc() {},
    fill() {},
    fillText(text) {
      labels.push(text)
    },
    fillRect() {},
    rotate() {},
    save() {},
    restore() {},
    translate() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  const doc = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => {
    if (doc) globalThis.document = doc
    else delete globalThis.document
  })
  const frame = station(scene)
  assert.ok(labels.filter((label) => label.includes('←') && label.includes('КАПСУЛА')).length >= 3)
  const fuse = scene.getObjectByName('Fuse')
  const lamp = scene.getObjectByName('Pump light')
  const shutter = scene.getObjectByName('Pressure seal')
  const game = new Game()
  game.start()
  frame(game)
  assert.ok(fuse.visible && fuse.position.x === -32)
  assert.ok(!lamp.visible)
  game.use('fuse')
  frame(game)
  assert.ok(!fuse.visible)
  game.use('generator')
  frame(game)
  assert.ok(fuse.visible && fuse.position.z > 51)
  assert.ok(lamp.visible)
  game.use('pump')
  frame(game)
  assert.ok(lamp.visible)
  game.time += 0.29
  frame(game)
  assert.ok(!lamp.visible)
  game.crossing = 1
  frame(game)
  assert.ok(shutter.position.y > 3.64)
  game.start(true)
  frame(game)
  assert.ok(shutter.position.y === 0 && lamp.visible && fuse.position.z > 51)
  game.start()
  frame(game)
  assert.ok(fuse.visible && fuse.position.x === -32 && !lamp.visible)
})
test('the high pressure elbow stays clear of the walking lane and camera above the lower junction', async () => {
  const { Group, Box3 } = await import('three')
  const { riser } = await import('../src/industry.ts')
  const elbow = riser(new Group())
  const bounds = new Box3().setFromObject(elbow)
  assert.ok(bounds.min.y > 2.65 && bounds.max.y > 4.65)
  assert.ok(bounds.min.z < 20 && bounds.max.z > 22)
  assert.equal(bounds.intersectsBox(new Box3(new Vector3(20, 0, 20), new Vector3(33, 2.52, 28))), false)
})

test('the lit chevrons above the pump exit face the retreat before the camera turns', async () => {
  const { Group, PerspectiveCamera } = await import('three')
  const { riser } = await import('../src/industry.ts')
  const { shoulderView } = await import('../src/camera.ts')
  const elbow = riser(new Group())
  const bars = []
  elbow.traverse((mesh) => {
    if (mesh.geometry?.attributes.lit?.getX(0) > 0.5) bars.push(mesh)
  })
  assert.equal(bars.length, 4)
  const camera = new PerspectiveCamera(49, 16 / 9, 0.045, 41)
  const g = new Game()
  g.start(true)
  g.yaw = 1.94
  g.pitch = 0.048
  for (const [x, z] of [
    [19.86, 23.24],
    [17.8, 22.4],
  ]) {
    g.p = { x, z }
    shoulderView(g, camera)
    camera.updateMatrixWorld()
    for (const bar of bars) {
      const center = bar.getWorldPosition(new Vector3())
      const projected = center.clone().project(camera)
      assert.ok(projected.x > -0.98 && projected.x < -0.4 && Math.abs(projected.y) < 0.9)
      assert.ok(
        bar.getWorldDirection(new Vector3()).dot(camera.position.clone().sub(center).normalize()) > 0.7,
      )
    }
  }
})
