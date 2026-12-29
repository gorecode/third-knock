import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Game, level } from '../src/game.ts'
import { batch, box, panelMesh } from '../src/material.ts'
import { sea, water } from '../src/water.ts'
import { lighting } from '../src/lighting.ts'

function setup(software = false) {
  const g = new Game(),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(49, 16 / 9, 0.045, 31)
  g.start(true)
  g.p = { x: 26.6, z: 26.05 }
  camera.position.set(25.4, 1.56, 26.8)
  camera.rotation.y = -1.15
  const screen = {},
    warmups = [],
    mirrors = []
  const renderer = {
    shadowMap: {},
    domElement: { width: 1280, height: 720 },
    target: screen,
    getRenderTarget() {
      return this.target
    },
    setRenderTarget(v) {
      this.target = v
    },
    render(_scene, reflection) {
      if (_scene.isMesh) {
        reflection.updateMatrixWorld()
        const center = _scene.position.clone().project(reflection)
        warmups.push({
          mesh: _scene,
          visible: _scene.visible,
          inView: reflection.layers.test(_scene.layers) && center.toArray().every((v) => Math.abs(v) < 1),
          age: _scene.material.uniforms.elapsed?.value,
          target: this.target,
        })
      } else mirrors.push(reflection.clone())
    },
  }
  water(scene, 24, 24)
  const tile = scene.children[0]
  const frame = sea(scene, renderer, software)
  const lights = lighting(scene, renderer, software)
  return { g, scene, camera, renderer, screen, mirrors, tile, frame, lights, warmups }
}

test('reflection clips submerged objects, restores target, skips diving and cabin', () => {
  const { g, camera, renderer, screen, mirrors, frame, tile } = setup()
  frame(g, camera)
  const h = level(g.p.x, g.p.z, g.cycle)
  const [mirror] = mirrors
  assert.ok(Math.abs(mirror.position.y + camera.position.y - h * 2) < 1e-6)
  assert.ok(new T.Vector3(33, h + 0.2, 25).project(mirror).z > -1)
  assert.ok(new T.Vector3(33, h - 0.2, 25).project(mirror).z < -1)
  assert.equal(mirror.layers.test(tile.layers), false)
  assert.equal(camera.layers.test(tile.layers), true)
  assert.equal(renderer.target, screen)
  g.wet = true
  frame(g, camera)
  g.wet = false
  g.inside = true
  frame(g, camera)
  assert.equal(mirrors.length, 1)
  g.inside = false
  renderer.render = () => {
    throw Error('GPU context lost')
  }
  assert.throws(() => frame(g, camera), /context lost/)
  assert.equal(renderer.target, screen)
})

test('only wet contacts start rings, simulation time freezes them and retry clears them', () => {
  const { g, camera, tile, frame, mirrors } = setup(true)
  const u = tile.material.uniforms
  g.time = 1
  frame.impact(-32, -2, 0.7)
  frame.impact(Number.NaN, 22, 1)
  frame.impact(26, 26, -1)
  frame.impact(31.3, 24.45, 1.8)
  frame(g, camera)
  const wakes = () => u.wake.value.filter((v) => v.w > 0)
  assert.deepEqual(
    wakes().map((v) => v.toArray()),
    [[31.3, 24.45, 1, 1.8]],
  )
  g.pause(true)
  g.step(0.1)
  frame(g, camera)
  assert.equal(u.time.value, 1)
  assert.equal(mirrors.length, 1)
  g.start(true)
  frame(g, camera)
  assert.equal(wakes().length, 0)
})

test('local lamp cuts out after throwing the lever, shaft stays lit and startup blackout affects both profiles', () => {
  for (const software of [true, false]) {
    const { g, camera, lights, scene } = setup(software)
    lights(g, camera)
    const lamp = () => scene.getObjectByName('switchLamp').intensity
    const shaft = () => scene.getObjectByName('shaft').intensity
    const key = shaft()
    assert.ok(lamp() > 0 && key > 0)
    g.use('pump')
    lights(g, camera)
    assert.ok(lamp() > 0)
    g.time += 0.45
    lights(g, camera)
    assert.equal(lamp(), 0)
    assert.equal(shaft(), key)
    g.use('pump')
    g.time += 0.45
    lights(g, camera)
    assert.ok(lamp() > 0)
    g.start()
    g.time = 3
    lights(g, camera)
    const dark = shaft()
    g.time = 6
    lights(g, camera)
    assert.ok(shaft() > dark * 10)
  }
})

test('custom castings retain lamp intensity, linear paint and shadow flags after batching', () => {
  const parts = new T.Group()
  panelMesh(parts, new T.CylinderGeometry(0.1, 0.1, 0.4, 6), 0x808080, 2.4)
  box(parts, 3, 0, 0, 1, 1, 1, 0x443311, 0)
  batch(parts)
  assert.equal(parts.children.length, 1)
  const [mesh] = parts.children
  assert.ok(mesh.castShadow && mesh.receiveShadow)
  const { lit, color } = mesh.geometry.attributes
  assert.ok(Math.abs(color.getX(0) - 0.216) < 0.002)
  assert.ok(Math.abs(lit.getX(0) - 2.4) < 0.001)
  assert.equal(lit.getX(lit.count - 1), 0)
})

test('economy reuses reflections briefly, invalidates a turn or a dive and keeps contact bursts', () => {
  const { g, camera, mirrors, tile, frame } = setup(true)
  g.time = 1
  frame(g, camera)
  const u = tile.material.uniforms
  assert.ok(u.image.value?.isTexture)
  assert.equal(tile.material.defines.ECONOMY, 1)
  g.time += 0.06
  frame(g, camera)
  assert.equal(mirrors.length, 1)
  camera.rotation.y += 0.59
  frame(g, camera)
  assert.equal(mirrors.length, 2)
  g.wet = true
  frame(g, camera)
  assert.equal(u.enabled.value, 0)
  g.wet = false
  frame(g, camera)
  assert.equal(mirrors.length, 3)
  for (let i = 0; i < 5; i++) frame.impact(24 + i, 24, 1.3)
  g.time += 0.2
  for (let i = 0; i < 3; i++) frame(g, camera)
  assert.equal(mirrors.length, 4)
  assert.deepEqual(
    u.wake.value
      .filter((v) => v.w > 0)
      .map((v) => v.x)
      .sort(),
    [25, 26, 27, 28],
  )
})

test('economy keeps detailed chest, helmet and medical mask, full profile keeps all PBR meshes', () => {
  for (const software of [true, false]) {
    const { g, camera, lights, scene, renderer } = setup(software)
    const shape = new T.SphereGeometry(0.12, 40, 32)
    const original = shape.index.count
    const atlas = new T.Texture()
    atlas.anisotropy = 4
    const source = new T.MeshStandardMaterial({
      map: atlas,
      normalMap: atlas,
      roughnessMap: atlas,
      vertexColors: true,
    })
    const parts = ['DBody', 'DHead', 'MHead', 'BArmL', 'BArmR'].map((name) => {
      const part = new T.Mesh(shape, source)
      part.name = name
      scene.add(part)
      return part
    })
    const panel = box(scene, 0, 0, 0, 1, 1, 1, 0x483e18, 2)
    const panelPaint = panel.material
    lights(g, camera)
    assert.equal(renderer.shadowMap.enabled, !software)
    assert.equal(source.map.anisotropy, 4)
    assert.equal(shape.index.count, original)
    for (const part of parts.slice(0, 3)) assert.equal(part.geometry, shape)
    if (software) {
      assert.equal(panel.material.defines.PANEL, 1)
      assert.equal(parts[0].material.defines.SUIT, 1)
      assert.equal(parts[0].material.uniforms.paint.value.anisotropy, 1)
      assert.equal(panel.material.uniforms.emit.value.length, 5)
      assert.equal(parts[3].geometry, parts[4].geometry)
      assert.ok(parts[3].geometry.index.count > 0 && parts[3].geometry.index.count < original)
      const energy = panel.material.uniforms.emit.value[0].r
      g.start()
      g.time = 3
      lights(g, camera)
      assert.ok(panel.material.uniforms.emit.value[0].r < energy * 0.1)
    } else {
      assert.equal(panel.material, panelPaint)
      assert.ok(scene.environment?.isTexture)
      for (const part of parts) {
        assert.equal(part.material, source)
        assert.equal(part.geometry, shape)
      }
    }
  }
})
test('geometry and gameplay agree while water fills by the arch, condensation follows the actor', () => {
  const { g, camera, frame, tile, scene } = setup(false)
  const geo = tile.geometry
  const points = geo.attributes.position
  let samples = 0
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      z = points.getZ(i)
    const strength = geo.attributes.sump.getX(i)
    for (const c of [0, 0.25, 0.5, 0.75, 1]) {
      const y = points.getY(i) + (c + strength * c * (1 - c)) * geo.attributes.change.getX(i)
      assert.ok(Math.abs(y - level(x, z, c)) < 1e-5)
      samples++
    }
  }
  assert.ok(samples > 100)
  const rain = scene.children.find((o) => o.isPoints)
  assert.ok(rain.geometry.attributes.drip.count > 100)
  frame(g, camera)
  assert.ok(rain.visible)
  assert.equal(rain.material.uniforms.hunter.value.x, g.beast.x)
  g.inside = true
  frame(g, camera)
  assert.ok(!rain.visible)
})
test('a contact first seen after the simulation step expands from its original timestamp', () => {
  const { g, camera, tile, frame } = setup()
  g.time = 1
  frame(g, camera)
  frame.impact(31.3, 24.34, 1.8, 0.156)
  frame.impact(32, 24, 1, Number.NaN)
  frame(g, camera)
  const splash = tile.material.uniforms.wake.value.filter((v) => v.w === 1.8 && v.y === 24.34)
  assert.equal(splash.length, 1)
  assert.equal(splash[0].z, 0.844)
  assert.ok(!tile.material.uniforms.wake.value.some((v) => !Number.isFinite(v.z)))
})
test('reflected steam can be occluded at the original 3D surface on both sides of the arch', () => {
  for (const cheap of [true, false]) {
    const { g, camera, mirrors, tile, frame } = setup(cheap)
    frame(g, camera)
    const params = tile.material.uniforms
    assert.ok(params.reflectedDepth?.value?.isDepthTexture)
    const mirror = mirrors[0]
    assert.ok(params.reflectedEye.value.distanceTo(mirror.position) < 1e-7)
    for (const x of [31.3, 36.3]) {
      const p = new T.Vector3(x, 1.52, 25.39)
      const clip = p.clone().project(mirror)
      assert.ok(clip.applyMatrix4(params.worldFromMirror.value).distanceTo(p) < 1e-6)
    }
  }
})
test('edge light follows the overhead lamp and fades during a blackout on either renderer', async () => {
  const { u } = await import('../src/material.ts')
  for (const cheap of [true, false]) {
    const { g, camera, scene, lights } = setup(cheap)
    lights(g, camera)
    const spot = scene.getObjectByName('shaft')
    assert.ok(u.rimLight?.value.distanceTo(spot.position) < 1e-6)
    const value = u.rimFlux.value
    assert.ok(value > 0.8)
    g.start()
    g.time = 3
    lights(g, camera)
    assert.ok(u.rimLight.value.distanceTo(spot.position) < 1e-6)
    assert.ok(u.rimFlux.value < value * 0.05)
  }
})
test('spray forms independent jets with a dense base and fine droplets at different launch times', () => {
  for (const eco of [true, false]) {
    const setupSpray = () => {
      const { scene } = setup(eco)
      return scene.children.find((o) => o.geometry?.attributes.seed)?.geometry.attributes
    }
    const { seed, flight } = setupSpray()
    assert.ok(flight && flight.count === seed.count)
    const perHit = seed.count / 8
    for (let i = 0; i < perHit; i++) {
      assert.equal(seed.getX(i), 0)
      assert.ok(flight.getX(i) >= 0 && flight.getX(i) < 0.137)
      assert.ok(flight.getY(i) > 0 && flight.getY(i) <= 1)
      assert.ok(Math.abs(seed.getY(i) - seed.getY(i + perHit)) > 0.001)
    }
    assert.ok(flight.getY(0) < flight.getY(7))
    assert.ok(flight.getX(0) < flight.getX(7))
    assert.deepEqual(setupSpray().flight.array, flight.array)
  }
})

test('only a heavy strike throws up a sheet from its entry point, it follows the flood and collapses', () => {
  for (const eco of [true, false]) {
    const { frame, scene, g, camera, mirrors } = setup(eco)
    const sheet = scene.getObjectByName('SplashCrown')
    assert.ok(sheet?.isMesh && sheet.geometry.index.count > 240)
    g.time = 8
    frame.impact(-32, -2, 1.8)
    frame.impact(26, 26, 1.15)
    frame(g, camera)
    assert.equal(sheet.visible, false)
    frame.impact(31.3, 24.34, 1.8, 0.14)
    frame(g, camera)
    assert.equal(sheet.visible, true)
    assert.equal(camera.layers.test(sheet.layers), true)
    assert.equal(mirrors[0].layers.test(sheet.layers), false)
    assert.deepEqual(sheet.position.toArray(), [31.3, level(31.3, 24.34, g.cycle), 24.34])
    const elapsed = () => sheet.material.uniforms.elapsed.value
    assert.ok(Math.abs(elapsed() - 0.14) < 1e-6)
    g.time += 0.16
    g.cycle = 0.62
    frame(g, camera)
    assert.equal(sheet.position.y, level(31.3, 24.34, g.cycle))
    assert.ok(Math.abs(elapsed() - 0.3) < 1e-6)
    g.time += 0.35
    frame(g, camera)
    assert.equal(sheet.visible, false)
    frame.impact(31.3, 24.34, 1.8)
    frame(g, camera)
    assert.equal(sheet.visible, true)
    g.start(true)
    frame(g, camera)
    assert.equal(sheet.visible, false)
  }
})

test('the impact refreshes its reflection and survives overlapping steps without leaking into a retry', () => {
  for (const eco of [true, false]) {
    const { frame, scene, g, camera, mirrors, tile } = setup(eco)
    const sheet = scene.getObjectByName('SplashCrown')
    g.time = 10
    frame(g, camera)
    g.time += 1 / 60
    frame.impact(31.3, 24.34, 1.8, 0.01)
    frame(g, camera)
    assert.equal(mirrors.length, 2)
    for (let i = 0; i < 8; i++) frame.impact(26 + i * 0.2, 25, 1.15)
    g.time += 0.1
    frame(g, camera)
    assert.ok(sheet.visible)
    const wake = tile.material.uniforms.wake.value
    assert.ok(wake.some((v) => v.w === 1.8 && Math.abs(g.time - v.z - 0.11) < 1e-6))
    g.time += 2.25
    for (let i = 0; i < 8; i++) frame.impact(26 + i * 0.2, 25, 0.45)
    frame(g, camera)
    assert.ok(!wake.some((v) => v.w === 1.8))
    g.time = 0
    frame(g, camera)
    assert.ok(!wake.some((v) => v.w > 0))
  }
})

test('the moving hand catches the work light during the pull, then the lens settles', () => {
  for (const eco of [true, false]) {
    const { lights, scene, g, camera } = setup(eco)
    g.use('pump')
    const lens = scene.getObjectByName('harness')
    const at = (age) => {
      g.time = g.pumpToggleTime + age
      lights(g, camera)
      return lens.position.clone()
    }
    const start = at(0)
    assert.ok(at(0.32).distanceTo(start) > 0.35)
    assert.ok(start.y - at(0.32).y > 0.18)
    assert.ok(at(0.66).distanceTo(start) > 0.12)
    assert.ok(at(1.65).distanceTo(start) < 1e-6)
    g.p.x = 16
    assert.ok(at(0).distanceTo(at(0.32)) < 1e-6)
  }
})

test('only distant chitin can bypass the camera fade, including when a limb stretches close', () => {
  const { scene, camera, lights, g } = setup(true)
  const source = new T.MeshStandardMaterial({ vertexColors: true })
  source.defines.CHITIN = 1
  const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), source)
  mesh.name = 'HookL0'
  scene.add(mesh)
  mesh.position.copy(camera.position)
  mesh.position.x += 4
  lights(g, camera)
  const solid = mesh.material
  assert.equal(solid.defines.SOLID, 1)
  mesh.position.x -= 3
  lights(g, camera)
  assert.equal(mesh.material.defines.SOLID, undefined)
  assert.equal(mesh.material.uniforms, solid.uniforms)
  mesh.position.x += 3
  mesh.scale.setScalar(4)
  lights(g, camera)
  assert.equal(mesh.material.defines.SOLID, undefined)
  mesh.scale.setScalar(1)
  lights(g, camera)
  assert.equal(mesh.material, solid)
})

test('the amber turn light stays over the return rail with the machine off and on', () => {
  for (const eco of [true, false]) {
    const { g, camera, scene, lights } = setup(eco)
    g.p = { x: 20, z: 22 }
    for (const on of [false, true]) {
      g.pump = on
      lights(g, camera)
      const fixture = scene.children.find(
        (o) => o.isPointLight && o.position.distanceTo(new T.Vector3(19.87, 3.03, 20.98)) < 0.24,
      )
      assert.ok(fixture?.intensity > 12)
      assert.ok(fixture.color.r > fixture.color.b * 2 && fixture.distance > 5)
    }
    g.power = false
    g.time = 3
    lights(g, camera)
    assert.ok(scene.children.filter((o) => o.isPointLight).every((o) => o.intensity < 2))
  }
})

test('the first sheet draw is offscreen before play, then hidden until a real impact', () => {
  for (const eco of [true, false]) {
    const { scene, renderer, screen, g, camera, frame, warmups, mirrors } = setup(eco)
    const sheet = scene.getObjectByName('SplashCrown')
    assert.equal(warmups.length, 2)
    const [first, spray] = warmups
    assert.ok(spray.visible && spray.inView && spray.mesh.geometry.isInstancedBufferGeometry)
    assert.equal(spray.target, first.target)
    assert.ok(scene.children.includes(spray.mesh))
    assert.equal(first.mesh, sheet)
    assert.ok(first.visible && first.inView && first.age > 0 && first.age < 0.3)
    assert.ok(first.target.isWebGLRenderTarget && first.target.texture.type === T.HalfFloatType)
    assert.equal(renderer.target, screen)
    assert.equal(sheet.visible, false)
    assert.equal(sheet.material.uniforms.elapsed.value, 0)
    frame(g, camera)
    assert.equal(sheet.visible, false)
    assert.equal(spray.mesh.visible, false)
    assert.equal(mirrors.length, 1)
    assert.equal(mirrors[0].layers.test(sheet.layers), false)
    frame.impact(31.3, 24.34, 1.8)
    g.time += 1 / 60
    frame(g, camera)
    assert.equal(sheet.visible, true)
    assert.equal(spray.mesh.visible, true)
    assert.equal(mirrors.length, 2)
    assert.equal(warmups.length, 2)
    g.time = 0
    frame(g, camera)
    assert.equal(spray.mesh.visible, false)
  }
})

test('a failed splash warmup restores the caller’s render target', () => {
  const prior = {}
  let bound = prior
  const renderer = {
    getRenderTarget: () => bound,
    setRenderTarget: (target) => {
      bound = target
    },
    render() {
      assert.notEqual(bound, prior)
      throw new Error('test draw failed')
    },
  }
  assert.throws(() => sea(new T.Scene(), renderer, true), /test draw failed/)
  assert.equal(bound, prior)
})
