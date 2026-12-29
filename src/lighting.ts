import * as T from 'three'
import { u } from './material.ts'
import { economy } from './economy.ts'
import { clamp, mix, terrain, type Game } from './game.ts'

function reflectionProbes() {
  const w = 512,
    h = w / 2,
    data = new Uint16Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      let r = 0.029 + v * 0.025,
        g = 0.038 + v * 0.046,
        b = 0.042 + v * 0.053
      if (v < 0.48) {
        r *= 0.27
        g *= 0.32
        b *= 0.32
      }
      const strip = (a: number, b: number, c: number, d: number) => u >= a && u <= b && v >= c && v <= d
      if (
        strip(0.23, 0.425, 0.728, 0.741) ||
        strip(0.071, 0.221, 0.64, 0.65) ||
        strip(0.64, 0.699, 0.58, 0.705) ||
        strip(0.862, 0.899, 0.54, 0.641)
      ) {
        r = 3.35
        g = 4.48
        b = 4.27
      }
      if (
        strip(0.518, 0.54, 0.57, 0.789) ||
        strip(0.552, 0.563, 0.57, 0.789) ||
        strip(0.91, 0.964, 0.742, 0.783)
      ) {
        r = 8.5
        g = 9.7
        b = 10
      }
      if (
        strip(0.172, 0.19, 0.543, 0.704) ||
        strip(0.292, 0.355, 0.6, 0.629) ||
        strip(0.749, 0.766, 0.55, 0.698)
      ) {
        r = 7.1
        g = 3.41
        b = 1.03
      }
      const offset = (y * w + x) * 4
      data[offset] = T.DataUtils.toHalfFloat(r)
      data[offset + 1] = T.DataUtils.toHalfFloat(g)
      data[offset + 2] = T.DataUtils.toHalfFloat(b)
      data[offset + 3] = T.DataUtils.toHalfFloat(1)
    }
  const image = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType)
  image.mapping = T.EquirectangularReflectionMapping
  image.minFilter = image.magFilter = T.LinearFilter
  image.needsUpdate = true
  return image
}

const cold = 0xc6ffeb,
  amber = 0xff9f49
type Lamp = {
  x: number
  y: number
  z: number
  color: number
  intensity: number
  range: number
  pump?: boolean
}
const fixtures: Lamp[] = [
  { x: 34.68, y: 2.52, z: 19.92, color: amber, intensity: 24, range: 10 },
  { x: 26, y: 3.58, z: 26, color: 0xffdfad, intensity: 31, range: 7, pump: true },
  { x: 35.5, y: 2.72, z: 25.48, color: cold, intensity: 28, range: 9 },
  { x: 4, y: 2.48, z: -6.5, color: 0x90eeff, intensity: 37, range: 9 },
  { x: -1.6, y: 3, z: -8.7, color: 0xffcd85, intensity: 17, range: 8 },
  { x: -1.68, y: 3.85, z: -3.22, color: amber, intensity: 22, range: 7 },
  { x: 32, y: 3.3, z: -2, color: 0xffc073, intensity: 32, range: 9 },
  { x: 19.87, y: 3.03, z: 20.98, color: 0xffab59, intensity: 22, range: 8 },
  { x: -32, y: 3.42, z: -2.2, color: 0xffc073, intensity: 28, range: 8 },
  { x: 0, y: 3.5, z: 49.3, color: 0xffc073, intensity: 28, range: 9 },
  { x: -32, y: 3.6, z: 38, color: amber, intensity: 29, range: 10 },
  { x: 16, y: 3.6, z: 38, color: cold, intensity: 28, range: 10 },
]
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export function lighting(scene: T.Scene, renderer: T.WebGLRenderer, software: boolean) {
  scene.environment = software ? null : reflectionProbes()
  const fog = new T.FogExp2(0x102024, 0.046)
  scene.fog = fog
  scene.background = fog.color
  const sky = new T.HemisphereLight(0xddedf2, 0x405655, 0.27)
  const shaft = new T.SpotLight(cold, 105, 14, 1.02, 0.58, 2)
  shaft.name = 'shaft'
  shaft.castShadow = !software
  shaft.shadow.mapSize.setScalar(1024)
  shaft.shadow.camera.near = 0.23
  shaft.shadow.normalBias = 0.021
  shaft.shadow.bias = -0.00036
  shaft.shadow.radius = 1.85
  shaft.shadow.intensity = 0.82
  const harness = new T.PointLight(0xffdfb8, 2.4, 5)
  harness.name = 'harness'
  const lamps = Array.from({ length: software ? 3 : 5 }, () => new T.PointLight())
  scene.add(sky, shaft, shaft.target, harness, ...lamps)
  renderer.shadowMap.enabled = !software
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const shadow = renderer.shadowMap
  const cheap = software ? economy(scene, shaft, [harness, ...lamps], fog) : null
  const tint = new T.Color(),
    direction = new T.Vector3(),
    hand = new T.Vector3()
  return (g: Game, camera: T.PerspectiveCamera) => {
    const { x, z } = g.p,
      t = g.time
    const blackout = !g.power && t >= 2.62 && t < 5 ? 0.032 : !g.power && t >= 5 && t < 5.4 ? 0.45 : 1
    const fork = 1 - smooth(8, 13, Math.hypot(x - 30, z - 24))
    const hub = 1 - smooth(10, 15, Math.hypot(x - 1, z))
    const cabin = g.inside ? 1 : 0
    const powered = g.pump ? 1 : 0
    const pumpLamp = mix(1 - powered, powered, smooth(0.34, 0.445, t - g.pumpToggleTime))
    fog.color.setHex(g.wet ? 0x114543 : 0x101c1c).multiplyScalar(blackout)
    fog.density = g.wet ? 0.176 : 0.055
    sky.intensity = blackout * (g.wet ? 0.4 : 0.23)
    scene.environmentIntensity = blackout * (g.wet ? 0.27 : 0.64 - 0.13 * fork)
    camera.getWorldDirection(direction)
    const base = terrain(x, z)
    const top = g.inside ? 3.62 : 4.04
    shaft.position.set(
      mix(mix(x + 1.9, 4.35, hub), 34.0, fork),
      top,
      mix(mix(z - 2.1, -2.36, hub), 25.5, fork),
    )
    shaft.target.position.set(mix(mix(x, 2, hub), 31.9, fork), base, mix(mix(z, 0, hub), 25.4, fork))
    if (g.inside) {
      shaft.position.set(-0.65, 3.8, -7.75)
      shaft.target.position.set(-1.6, 0.6, -9.6)
    }
    shaft.color.setHex(z > 44 ? 0xffdcab : 0xc2e3e5).lerp(tint.setHex(cold), fork)
    shaft.intensity = blackout * mix(mix(58, 38, hub), 177, fork) * (1 - 0.64 * cabin)
    u.rimLight.value.copy(shaft.position)
    u.rimFlux.value = shaft.intensity / 177
    hand.set(x, base + 2.55, z).addScaledVector(direction, -0.93)
    hand.x += Math.cos(g.yaw) * 1.13
    hand.z += Math.sin(g.yaw) * 1.13
    const age = t - g.pumpToggleTime
    const reach =
      (1 - smooth(1.7, 2.8, Math.hypot(x - 26.8, z - 27))) *
      smooth(0, 0.26, age) *
      (1 - smooth(0.71, 1.43, age))
    hand.addScaledVector(direction, 0.38 * reach)
    hand.y -= 0.21 * reach
    harness.position.copy(hand)
    harness.color.setHex(g.wet ? 0xa4ffff : 0xffead2)
    harness.intensity = blackout * mix(4.1, 2.9, cabin) * (1 - 0.37 * fork * (1 - pumpLamp))
    const weighted = fixtures
      .map((fixture) => {
        const distance = Math.hypot(x - fixture.x, z - fixture.z)
        const score = fixture.intensity * (1 - smooth(fixture.range - 0.5, fixture.range + 3, distance))
        return { fixture, score }
      })
      .sort((a, b) => b.score - a.score)
    lamps.forEach((lamp, i) => {
      const { fixture: f, score } = weighted[i]
      lamp.position.set(f.x, f.y, f.z)
      lamp.color.setHex(f.color)
      lamp.intensity = blackout * score * (f.pump ? pumpLamp : 1)
      lamp.distance = f.range
      lamp.name = f.pump ? 'switchLamp' : 'fixture'
    })
    if (cheap) cheap(camera)
    else shadow.needsUpdate = true
  }
}
