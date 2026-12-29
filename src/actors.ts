import * as T from 'three'
import { Vector3 as V, Quaternion as Q } from 'three'
import {
  arch,
  clamp,
  fits,
  distance,
  clear,
  level,
  mix,
  releaseTime,
  strikeTime,
  terrain,
  type Game,
} from './game.ts'
import { pumpGrip, pumpTilt } from './lever.ts'
import type { Part } from './cast.ts'

type Impact = (x: number, z: number, strength: number, elapsed?: number) => void
const { PI, sin, cos } = Math
const up = new V(0, 1, 0),
  down = new V(0, -1, 0)
const curve = (from: number, to: number, n: number) => {
  const a = clamp((n - from) / (to - from))
  return a * a * (3 - 2 * a)
}
const angle = (d: number) => Math.atan2(sin(d), cos(d))
const suffix = (s: number) => (s < 0 ? 'L' : 'R')
const local = (node: T.Object3D, v: V) =>
  v.sub(node.position).applyQuaternion(node.quaternion.clone().invert())
const parent = (node: T.Object3D, v: V) => v.applyQuaternion(node.quaternion).add(node.position)
function span(mesh: T.Mesh, a: V, b: V) {
  const line = b.clone().sub(a)
  mesh.position.copy(a)
  mesh.scale.y = Math.max(0.001, line.length())
  mesh.quaternion.setFromUnitVectors(down, line.normalize())
}
function bend(upper: T.Mesh, lower: T.Mesh, a: V, b: V, pole: V, r: number) {
  const axis = b.clone().sub(a).normalize()
  const elbow = a.clone().lerp(b, 0.504)
  const h = Math.sqrt(Math.max(0.007, r * r - 0.25 * a.distanceToSquared(b)))
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  elbow.addScaledVector(pole, h)
  span(upper, a, elbow)
  span(lower, elbow, b)
}

function hose(body: T.Mesh, head: T.Mesh) {
  const n = 144,
    sides = 10,
    geo = new T.BufferGeometry()
  const vertices = new T.BufferAttribute(new Float32Array((n + 1) * sides * 3), 3)
  const colors = new T.BufferAttribute(new Float32Array(vertices.count * 3), 3)
  const indices = []
  for (let i = 0; i < n; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides)
      indices.push(a, b, a + sides, b, b + sides, a + sides)
    }
  geo.setAttribute('position', vertices)
  geo.setAttribute('color', colors)
  geo.setIndex(indices)
  const tube = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.27, roughness: 0.375 }),
  )
  tube.name = 'Hose'
  tube.frustumCulled = false
  tube.castShadow = tube.receiveShadow = true
  body.add(tube)
  const path = new T.CatmullRomCurve3([
    new V(-0.03, 0.674, 0.318),
    new V(-0.144, 0.711, 0.312),
    new V(-0.253, 0.68, 0.278),
    new V(-0.292, 0.549, 0.217),
    new V(-0.328, 0.556, 0.12),
    new V(-0.312, 0.682, 0.031),
    new V(),
  ])
  return (lag: number, drop: number) => {
    path.points[2].x = -0.253 + lag * 0.025
    path.points[3].x = -0.292 + lag * 0.062
    path.points[3].y = 0.549 + drop
    path.points[4].x = -0.328 + lag * 0.044
    path.points[6].copy(parent(head, new V(-0.201, 0.129, 0)))
    const points = path.getPoints(n)
    const tangent = new V(),
      x = new V(0, 0, 1),
      y = new V()
    for (let i = 0; i <= n; i++) {
      tangent
        .copy(points[Math.min(n, i + 1)])
        .sub(points[Math.max(0, i - 1)])
        .normalize()
      y.crossVectors(tangent, x).normalize()
      x.crossVectors(y, tangent).normalize()
      const ridge = cos(i * PI * 0.5),
        radius = 0.03 + ridge * 0.003
      const value = 0.012 + 0.005 * ridge
      for (let j = 0; j < sides; j++) {
        const theta = (j * PI * 2) / sides,
          c = cos(theta) * radius,
          s = sin(theta) * radius
        const p = points[i],
          k = i * sides + j
        vertices.setXYZ(k, p.x + c * x.x + s * y.x, p.y + c * x.y + s * y.y, p.z + c * x.z + s * y.z)
        colors.setXYZ(k, value, value * 1.04, value * 1.09)
      }
    }
    vertices.needsUpdate = colors.needsUpdate = true
    geo.computeVertexNormals()
  }
}
function human(scene: T.Scene, part: Part, id: string) {
  const root = new T.Group()
  root.name = id === 'D' ? 'Diver' : 'Medic'
  scene.add(root)
  const body = part(`${id}Body`, root),
    head = part(`${id}Head`, body)
  head.position.y = 0.604
  const sides = [-1, 1].map((s) => {
    const limb = (name: string) => part(id + name + suffix(s), root)
    return {
      s,
      arm: limb('Arm'),
      fore: limb('Fore'),
      hand: limb('Hand'),
      thigh: limb('Thigh'),
      shin: limb('Shin'),
      boot: limb('Boot'),
      anchor: new V(),
      planted: false,
    }
  })
  return { root, body, head, sides, hip: id === 'D' ? 0.142 : 0.128, shoulder: id === 'D' ? 0.269 : 0.24 }
}
type Human = ReturnType<typeof human>
type Limb = Human['sides'][number]
const gripPoint = new V(-0.036, -0.138, -0.008)
function glove(hand: T.Mesh) {
  const rest = hand.geometry.getAttribute('position')
  if (!rest) return () => {}
  hand.geometry = hand.geometry.clone()
  const pose = hand.geometry.getAttribute('position')
  const center = new V(),
    axis = new V(),
    localRotation = new Q(),
    v = new V()
  let previous = 0
  return (reach: number, target = hand.position, grip = hand.quaternion) => {
    if (!reach && !previous) return
    previous = reach
    // Open the thumb first. Fit to the real bar in wrist space, even before
    // the palm is seated or when the elbow is at its reach limit.
    const open = curve(0.08, 0.64, reach) * (1 - curve(0.91, 1, reach))
    localRotation.copy(hand.quaternion).invert()
    center.subVectors(target, hand.position).applyQuaternion(localRotation)
    axis.set(0, 0, 1).applyQuaternion(grip).applyQuaternion(localRotation)
    for (let i = 0; i < rest.count; i++) {
      v.fromBufferAttribute(rest, i)
      const flex = curve(-0.102, -0.184, v.y)
      v.x += open * (v.x < -0.046 ? -0.023 : 0.05 * flex)
      v.y -= 0.01 * open * flex
      if (reach) {
        v.sub(center)
        const along = clamp(v.dot(axis), -0.112, 0.112)
        v.addScaledVector(axis, -along).clampLength(0.035, Infinity).addScaledVector(axis, along).add(center)
      }
      pose.setXYZ(i, v.x, v.y, v.z)
    }
    pose.needsUpdate = true
  }
}

function armAt(h: Human, limb: Limb, wrist: V, front: number) {
  const shoulder = parent(h.body, new V(h.shoulder * limb.s, 0.48, 0))
  wrist.sub(shoulder).clampLength(0, 0.674).add(shoulder)
  const dir = new V(limb.s * 0.39, -0.96, -front * 0.82)
  bend(limb.arm, limb.fore, shoulder, wrist, dir, 0.32)
  limb.hand.position.copy(wrist)
}
function legAt(h: Human, limb: Limb, ankle: V, front: number) {
  const hip = parent(h.body, new V(h.hip * limb.s, 0, 0))
  bend(limb.thigh, limb.shin, hip, ankle, new V(0.15 * limb.s, 0, front), 0.407)
  limb.boot.position.copy(ankle)
}
function seat(h: Human, a: Limb, front: number, tap = 0) {
  const s = a.s
  const hip = parent(h.body, new V(s * h.hip, 0, 0))
  const knee = new V(s * 0.185, 0.811, front * 0.411)
  const ankle = new V(s * 0.182, 0.367, front * 0.49)
  span(a.thigh, hip, knee)
  span(a.shin, knee, ankle)
  a.boot.position.copy(ankle)
  a.boot.rotation.set(0, front * s * 0.13, 0)
  armAt(h, a, new V(s * 0.397, 1.08 + tap * 0.26, front * 0.36), front)
  a.hand.rotation.set(-front * 0.84, 0, s * 0.14)
}
function diver(scene: T.Scene, part: Part, impact: Impact) {
  const h = human(scene, part, 'D'),
    { root, body, head } = h
  const breathingHose = hose(body, head)
  const fingers = glove(h.sides[1].hand)
  let stride = 0,
    run = 0,
    drag = 0,
    crouch = 0,
    retreat = 0,
    ready = 0,
    yaw = 0,
    pivot = 0,
    momentum = 0,
    torsion = 0,
    lag = 0,
    velocity = 0
  return (g: Game, dt: number, reset: boolean) => {
    const seated = g.phase === 'ascent' || g.phase === 'end'
    root.visible = seated || !g.inside
    if (!root.visible) return
    if (seated) fingers(0)
    if (seated) {
      root.position.set(-2.7, 0, -9.17)
      root.rotation.y = PI
      body.position.set(0, 0.873, 0)
      body.rotation.set(0.052, 0, 0)
      head.rotation.set(-0.04 + 0.015 * sin(g.time * 3), g.rescued ? -0.28 : 0, 0)
      for (const limb of h.sides) seat(h, limb, -1)
      breathingHose(0, 0)
      return
    }
    const t = g.time,
      p = g.p
    if (reset || root.position.distanceToSquared(new V(p.x, terrain(p.x, p.z), p.z)) > 4) {
      yaw = g.yaw
      stride = run = drag = crouch = retreat = ready = lag = velocity = torsion = pivot = momentum = 0
      for (const a of h.sides) a.planted = false
    }
    stride = mix(stride, Number(g.walking), 1 - Math.exp(-11 * dt))
    run = mix(run, Number(g.running), 1 - Math.exp(-8 * dt))
    drag = mix(drag, clamp(g.water / 1.76), 1 - Math.exp(-5 * dt))
    const delta = angle(g.yaw - yaw)
    yaw = g.yaw
    torsion = clamp(torsion * Math.exp(-dt * 8.6) + delta * 0.66, -0.41, 0.41)
    for (let i = 0, steps = Math.max(1, Math.ceil(dt * 120)); i < steps; i++) {
      const target = clamp((-delta / Math.max(0.001, dt)) * 0.29, -1, 1)
      velocity += (((target - lag) * 93 - velocity * 10) * dt) / steps
      lag += (velocity * dt) / steps
    }
    const phase = g.stride * PI
    const sway = sin(phase - 0.22) * stride
    const angleToTravel = angle(g.heading - g.yaw)
    const offset = 0.255 * sin(angleToTravel) * stride
    root.position.set(p.x, terrain(p.x, p.z), p.z)
    // The player often releases sprint just before turning. The pack still carries momentum.
    momentum = Math.max(run, momentum - dt * 1.14)
    const brake = momentum - run
    const twist = delta * (0.56 * run + 1.23 * brake)
    const resistance = 0.39 + 0.55 * curve(0.13, 0.42, brake)
    const carry = pivot * Math.exp(-dt * (5.55 - 3.8 * brake))
    const limit = Math.max(resistance, Math.abs(carry))
    pivot = clamp(carry + twist, -limit, limit)
    root.rotation.y = -yaw - offset + pivot
    const consoleSite = g.near({ x: 27, z: 27 }, 4)
    const target = local(root, pumpGrip(g, consoleSite ? 'console' : 'switch'))
    const age = t - g.pumpToggleTime
    const radius = Math.hypot(target.x, target.z)
    const near = curve(1.95, 1.64, radius) * curve(-0.88, -0.33, target.x) * curve(1.23, 0.62, target.z)
    const idle = g.power && g.primed && !g.walking && age > 2
    const standby = g.pump ? 1 : 0.25 * curve(1.02, 1.45, radius)
    const prepare = age <= 0.26 ? ready : idle ? near * standby : 0
    ready = mix(ready, prepare, 1 - Math.exp(-dt * 5))
    const reach = near * (1 - curve(0.747, 1.53, age)) * curve(0, 0.255, age)
    const grip = new Q()
      .setFromAxisAngle(up, (consoleSite ? 0.41 - PI / 2 : 0) - root.rotation.y)
      .multiply(new Q().setFromAxisAngle(new V(0, 0, 1), 1.05 - 0.37 * pumpTilt(g)))
    const grasp = target.clone().sub(gripPoint.clone().applyQuaternion(grip))
    const anticipate = curve(0, 1, ready) * (1 - reach)
    const extend = reach + 0.62 * anticipate
    const valve = g.action === 'valve' ? curve(0, 0.28, g.hold) : 0
    const cir = g.pressure * PI * 6
    const breathe = sin(t * 2.35)
    const turn = torsion * (1 - reach) * (1 - valve)
    const high = valve * cos(cir)
    crouch = mix(crouch, Number(g.mode === 'chase'), 1 - Math.exp(-dt * 5.8))
    const backward = g.running ? clamp(-cos(angleToTravel)) : 0
    retreat = mix(retreat, backward, 1 - Math.exp(-9 * dt))
    const lean = retreat * crouch * (1 - reach) * (1 - valve)
    const lower = crouch * (1 - run) * (1 - reach) * (1 - valve)
    body.position.set(
      0.037 * sway +
        0.166 * reach +
        valve * (0.106 + 0.15 * sin(cir)) -
        0.038 * turn -
        0.096 * pivot -
        0.058 * lean,
      0.906 -
        0.056 * lower +
        0.008 * breathe -
        0.03 * cos(phase * 2 - 0.7) * stride -
        0.047 * run -
        0.036 * lean +
        0.009 * reach -
        0.018 * valve +
        0.071 * high,
      -0.056 * run - 0.023 * drag - 0.14 * valve - 0.044 * reach,
    )
    body.rotation.set(
      -0.117 - 0.138 * lower - 0.19 * run - 0.062 * drag - 0.095 * valve,
      -0.133 + 0.082 * cos(phase - 0.31) * stride - 0.174 * reach + turn + 0.17 * valve,
      -0.016 -
        0.086 * lower -
        0.044 * sway -
        0.27 * reach -
        0.155 * valve +
        0.072 * high +
        0.114 * turn +
        0.21 * pivot +
        0.158 * lean,
    )
    const shift = new V()
    if (extend > 0) {
      const shoulder = parent(body, new V(h.shoulder, 0.48, 0))
      shift.subVectors(grasp, shoulder)
      const length = shift.length()
      shift.multiplyScalar(extend * clamp(1 - 0.628 / length))
      body.position.add(shift)
    }
    head.rotation.set(
      0.058 + 0.103 * lower + g.pitch * 0.51 - 0.023 * breathe,
      0.04 + 0.53 * offset - 0.29 * reach - 0.81 * turn - 0.63 * pivot,
      0.035 * sway + 0.085 * reach - 0.082 * turn,
    )
    breathingHose(lag + 0.157 * sway, 0.018 * breathe + 0.029 * stride * cos(phase * 2 - 0.21) + 0.026 * lag)
    const direction = angleToTravel - offset + pivot
    for (const a of h.sides) {
      const s = a.s,
        f = (g.stride + (s < 0 ? 1 : 0)) % 2
      const progress = curve(0.97, 2, f)
      const lift = sin(progress * PI)
      const swing = f <= 1 ? 1 - 2 * f : 2 * progress - 1
      const reachLength = 0.5 * mix(0.68, 1.18, run) * swing * stride
      const ankle = new V(
        s * 0.177 + sin(direction) * reachLength,
        0.135,
        -cos(direction) * reachLength + s * 0.045 * (1 - stride),
      )
      if (s > 0 && !g.walking && extend > 0) {
        const step = curve(0.17, 0.64, shift.length())
        ankle.x += shift.x * 0.87 * step
        ankle.z += shift.z * 0.87 * step
        ankle.y += 0.12 * sin(step * PI)
      }
      const toe = parent(root, ankle.clone())
      toe.y = terrain(toe.x, toe.z) + ankle.y
      if (f <= 1 && g.walking) {
        if (!a.planted || toe.distanceToSquared(a.anchor) > 0.152) {
          a.anchor.copy(toe)
          if (!a.planted) impact(toe.x, toe.z, g.running ? 0.8 : 0.4)
        }
        toe.copy(a.anchor)
        a.planted = true
      } else {
        a.planted = false
        toe.y += lift * (0.168 + 0.087 * drag + 0.086 * run) * stride
      }
      legAt(h, a, local(root, toe), -1)
      a.boot.rotation.set(-0.37 * lift * stride, -s * 0.104 - 0.31 * sin(direction) * stride, 0)
      const swingArm = cos(phase - 0.52) * s * stride
      const wrist = new V(
        s * (0.381 + 0.059 * lower + 0.055 * drag) + sway * 0.029 + 0.067 * turn,
        0.854 + 0.08 * drag + 0.112 * run + 0.05 * swingArm * swingArm,
        -0.115 -
          0.128 * lower +
          (0.221 - 0.07 * drag) * swingArm -
          0.145 * run -
          0.056 * drag -
          s * 0.157 * turn,
      )
      a.hand.rotation.set(0.37 + 0.29 * run - 0.15 * swing * stride, 0.13 * s, s * 0.08)
      if (s > 0) {
        wrist.y += 0.239 * ready
        wrist.z -= 0.234 * ready
        a.hand.rotation.x += 0.38 * ready
      }
      if (s > 0 && valve > 0) {
        const rotation = new Q().setFromAxisAngle(new V(1, 0, 0), 1.28)
        const aim = local(root, new V(32 + 0.51 * sin(cir), 1.33 + 0.51 * cos(cir), -2.94))
        wrist.lerp(aim.sub(gripPoint.clone().applyQuaternion(rotation)), valve)
        a.hand.quaternion.slerp(rotation, valve)
      } else if (s > 0 && extend > 0) {
        wrist.lerp(grasp, extend)
        const arc = sin(PI * extend)
        wrist.y += 0.132 * arc
        wrist.x -= 0.057 * arc
        wrist.addScaledVector(new V(1, 0, 0).applyQuaternion(grip), 0.139 * arc * extend ** 5)
        a.hand.quaternion.slerp(grip, curve(0, 0.92, extend))
      }
      armAt(h, a, wrist, -1)
      if (s > 0) fingers(extend, target, grip)
    }
  }
}
const clawTip = new V(0, -0.254, 0.328)
const strike = new V(31.3, 0, 24.34)
const stepLength = 1.68
function foothold(root: T.Group, s: number, k: number, lead: number, wall: boolean) {
  const test = (offset: number) => parent(root, new V(s * offset, 0, k * 1.35 + lead))
  let reach = k === 0 ? 1.77 : 1.55
  const edge = test(wall ? 2.54 : reach)
  const obstructed = !fits(edge.x, edge.z, 0.085)
  if (obstructed) {
    let lo = 0.16,
      hi = wall ? 2.54 : reach
    for (let i = 0; i < 6; i++) {
      const radius = 0.5 * (lo + hi),
        p = test(radius)
      if (fits(p.x, p.z, 0.061)) lo = radius
      else hi = radius
    }
    reach = lo
  }
  const foot = test(reach)
  const hooks = wall && obstructed
  foot.y = terrain(foot.x, foot.z) + (hooks ? 1.95 : 0)
  return { foot, hooks }
}
function predator(scene: T.Scene, part: Part, impact: Impact) {
  const root = new T.Group()
  root.name = 'Hunter'
  scene.add(root)
  const body = part('BBody', root)
  const legs = Array.from({ length: 6 }, (_, i) => {
    const s = i % 2 ? 1 : -1,
      k = Math.floor(i / 2) - 1
    const bone = (id: string) => part(`B${id}${suffix(s)}`, root)
    const claw = bone('Claw')
    claw.name = `Hook${suffix(s)}${k + 1}`
    return {
      s,
      k,
      arm: bone('Arm'),
      fore: bone('Fore'),
      shin: bone('Shin'),
      claw,
      anchor: new V(),
      anchorYaw: 0,
      lastTip: new V(),
      lastYaw: 0,
      pending: false,
      planted: false,
      grounded: false,
    }
  })
  let yaw = 0,
    turning = 0,
    pivot = 0,
    previous = 0,
    pace = 0,
    gait = 0
  return (g: Game, dt: number, reset: boolean) => {
    const b = g.beast,
      t = g.brace,
      q = g.waypoint
    const separation = distance(b, g.p)
    root.visible = !g.inside && (separation < 19 || (separation < 41 && clear(b, g.p)))
    const facing = Math.atan2(q.x - b.x, q.z - b.z)
    const approach =
      g.mode === 'chase' && !g.braced && b.x > arch.x && b.z < 28 && g.p.x < 31.8
        ? curve(1.48, 0.08, Math.hypot(b.x - arch.x, b.z - arch.z))
        : 0
    const lock = t > 0 ? 1 - curve(releaseTime - 0.35, releaseTime, t) : approach
    const jumped = reset || distance(b, root.position) > 2.0
    if (jumped) {
      previous = pace = turning = pivot = 0
      yaw = facing
      gait = g.gait
      for (const a of legs) a.pending = a.planted = a.grounded = false
    }
    const speed = clamp((g.gait - gait) / Math.max(dt, 0.001) / 1.86)
    gait = g.gait
    const delta = Math.hypot(q.x - b.x, q.z - b.z) > 0.1 ? angle(facing - yaw) : 0
    const limit = 2.35 + speed * 0.75
    const desired = clamp(delta * 6.4, -limit, limit)
    turning += clamp(desired - turning, -dt * 22, dt * 22)
    turning *= 1 - lock
    yaw += turning * dt
    yaw += angle(-PI / 2 - yaw) * lock
    const twistStep = Math.abs(turning) * (1 - speed)
    pivot += twistStep * dt * 1.32
    pace = mix(pace, Math.max(speed, twistStep / limit), 1 - Math.exp(-dt * 7))
    root.position.set(b.x, terrain(b.x, b.z), b.z)
    root.rotation.y = yaw
    const windup = curve(0.24, 0.81, t) * (1 - curve(0.84, strikeTime, t))
    const slam = curve(0.84, strikeTime, t) * (1 - curve(strikeTime, 1.51, t))
    const surge = curve(0.68, strikeTime, t) * (1 - curve(1.51, releaseTime, t))
    // The paw stops first. The shoulder travels on, then pushes the thorax off the fixed paw.
    const load =
      curve(strikeTime - 0.073, strikeTime + 0.32, t) * (1 - curve(strikeTime + 0.39, releaseTime - 0.04, t))
    const recoil = t > strikeTime ? sin((t - strikeTime) * 18) * Math.exp(-5 * (t - strikeTime)) : 0
    const beat = ((gait + pivot) * PI) / stepLength
    const moving = pace * (1 - lock)
    const bank = (turning * (1 - lock)) / 3.1
    const drop = clamp((t - 0.806) / (strikeTime - 0.806))
    const fall = drop * drop * (1 - curve(1.51, 2.15, t))
    const surface = level(b.x, b.z, g.cycle) - root.position.y
    const height = g.power ? 1.52 + clamp(surface) * 0.31 : 0.555
    body.position.set(
      -0.241 * sin(beat - 0.18) * moving +
        0.235 * lock +
        0.147 * windup -
        0.05 * slam +
        0.129 * bank -
        0.353 * load,
      mix(height, 2.027, lock) -
        0.162 * cos(beat * 2 - 0.65) * moving +
        (0.034 - 0.024 * lock) * sin(g.time * 3.1) +
        0.245 * windup -
        0.043 * slam -
        0.178 * load -
        0.079 * recoil,
      0.07 -
        0.178 * sin(beat * 2 - 0.18) * moving +
        0.29 * surge -
        0.235 * windup +
        0.151 * load -
        0.09 * recoil,
    )
    body.rotation.set(
      0.122 +
        0.113 * cos(beat * 2 - 0.29) * moving -
        0.15 * windup +
        0.036 * slam -
        0.087 * load -
        0.031 * recoil,
      0.093 * sin(beat + 0.31) * moving +
        0.176 * bank +
        0.074 * lock +
        0.08 * windup -
        0.027 * slam -
        0.055 * load,
      0.171 * sin(beat - 0.52) * moving -
        0.188 * bank -
        0.189 * windup +
        0.046 * slam +
        0.234 * load +
        0.075 * recoil,
    )
    const waterAtStrike = level(strike.x, strike.z, g.cycle)
    if (previous < strikeTime && t >= strikeTime) impact(strike.x, strike.z, 1.8, t - strikeTime)
    previous = t
    for (const a of legs) {
      const { s, k } = a,
        phase = (beat / PI + (s > 0 ? 1 : 0) + (k === 0 ? 1 : 0) + 0.216 * k + 2) % 2
      // Fold the loaded joint, lift the claw clear, swing it forward and drop the last few inches.
      const compression = curve(0, 0.18, phase) * (1 - curve(0.19, 0.82, phase)) * moving
      const swing = curve(1.075, 1.92, phase)
      const rise = curve(1, 1.43, phase) * (1 - curve(1.55, 2, phase)) * pace
      const hip = parent(body, new V(0.436 * s, -0.072 + 0.111 * k, 0.552 * k))
      const planting = phase < 1 && (pace > 0.03 || a.planted) && lock < 0.01
      const lead = (phase < 1 ? 0.5 - phase : a.grounded ? 2.5 - phase : swing - 0.5) * stepLength * pace
      const { foot, hooks } = foothold(root, s, k, lead, k === 1 && g.power && lock < 0.01 && speed > 0.1)
      let twist = s * (hooks ? 1.39 : 0.25 + k * 0.11)
      if (planting) {
        if (!a.planted) {
          a.anchor.copy(foot)
          a.anchorYaw = twist + yaw
          a.grounded = true
          a.pending = !hooks
        }
        foot.copy(a.anchor)
        twist = angle(a.anchorYaw - yaw)
      } else if (a.grounded && phase >= 1) {
        const back = (1 - swing) * (1 - lock)
        foot.lerp(a.anchor, back)
        twist += angle(a.anchorYaw - yaw - twist) * back
        foot.y += rise * (0.72 + 0.35 * clamp(surface))
        foot.x += s * 0.214 * rise * cos(yaw)
        foot.z -= s * 0.214 * rise * sin(yaw)
      } else {
        a.grounded = false
        foot.y += rise * 0.72
      }
      const step = local(root, foot.clone())
      const knee = new V(
        s * (1.416 + 0.31 * rise + 0.093 * compression) + 0.127 * (step.x - s * 1.55),
        height +
          0.452 +
          0.16 * k +
          0.316 * rise -
          0.111 * cos(beat * 2 - 0.65) * moving -
          0.146 * compression,
        k * 0.906 + 0.357 * (step.z - k * 1.35) + 0.12 * rise,
      )
      let hooked = false
      if (lock > 0) {
        const letGo = 1 - curve(1.63 + 0.09 * s, 2.15 + 0.09 * s, t)
        if (k === 1) {
          const catchWeight = t > 0 ? letGo : lock
          hooked = true
          foot.lerp(new V(arch.x - 0.297, 3.12, arch.z + s * 2.18), catchWeight)
          twist = mix(twist, s * PI * 0.5, catchWeight)
          knee.lerp(
            new V(s * 1.656 - 0.09 * load, 2.48 + 0.07 * windup - 0.072 * slam + s * 0.103 * load, 0.19),
            catchWeight,
          )
        } else if (k === 0 && s < 0) {
          foot.lerp(
            new V(
              strike.x + 0.71 - 0.71 * surge + 0.53 * windup,
              waterAtStrike +
                0.35 * (1 - fall) +
                0.94 * curve(0.27, 0.806, t) * (1 - drop * drop) -
                0.169 * (1 - Math.exp(-Math.max(0, t - strikeTime) * 38)) * fall,
              strike.z - 0.34 * (1 - surge),
            ),
            lock,
          )
          knee.lerp(
            new V(
              -1.42 - 0.23 * windup - 0.082 * load,
              1.55 + 0.45 * windup - 0.106 * slam - 0.24 * load,
              0.662 + 0.225 * surge + 0.157 * load,
            ),
            lock,
          )
          twist = mix(twist, -0.13, lock)
        } else {
          const rear = k < 0
          const support = t > 0 && rear ? letGo : lock
          foot.lerp(
            new V(
              arch.x + (rear ? 1.32 : -0.76),
              Math.max(0.06, surface - 0.33),
              arch.z + s * (rear ? 1.14 : 1.67),
            ),
            support,
          )
          foot.y += 0.37 * sin(PI * support)
          knee.lerp(
            new V(
              s * (rear ? 1.42 : 1.55),
              (rear ? 1.93 : 1.486) + 0.053 * windup - 0.05 * slam,
              rear ? -0.935 : 0.339,
            ),
            support,
          )
        }
      }
      if (!jumped && lock < 1) {
        const travel = foot.distanceTo(a.lastTip)
        const stride = dt * 12
        if (travel > stride) foot.lerp(a.lastTip, 1 - stride / travel)
        const drift = angle(yaw + twist - a.lastYaw)
        twist += clamp(drift, -dt * 7, dt * 7) - drift
      }
      const surfaceY = level(foot.x, foot.z, g.cycle)
      const deepStep = surfaceY - terrain(foot.x, foot.z) > 0.19
      if (deepStep && !jumped && lock < 0.01 && pace > 0.03) {
        const prev = a.lastTip
        const height = prev.y - level(prev.x, prev.z, g.cycle)
        if (height > 0 && foot.y <= surfaceY && prev.y > foot.y) {
          const f = height / (height + surfaceY - foot.y)
          impact(mix(prev.x, foot.x, f), mix(prev.z, foot.z, f), 1.15, dt * (1 - f))
        }
      }
      a.lastTip.copy(foot)
      a.lastYaw = twist + yaw
      if (planting && !a.planted) a.anchorYaw = a.lastYaw
      a.planted = planting
      if (a.pending && planting && foot.distanceToSquared(a.anchor) < 1e-6) {
        if (!deepStep) impact(foot.x, foot.z, 1.15)
        a.pending = false
      }
      const tip = local(root, foot)
      a.claw.rotation.set(0.22 * rise * (1 - lock), twist, 0, 'YXZ')
      const wrist = tip.sub(clawTip.clone().applyQuaternion(a.claw.quaternion))
      const ankle = knee.clone().lerp(wrist, 0.536)
      ankle.x += s * (0.139 + 0.246 * rise * (1 - lock))
      ankle.z -= 0.18 + 0.29 * rise * (1 - lock)
      if (hooked)
        ankle.lerp(
          new V(s * 1.806, 3.008, 0.141),
          t > 0 ? 1 - curve(1.63 + 0.09 * s, 2.15 + 0.09 * s, t) : lock,
        )
      span(a.arm, hip, knee)
      span(a.fore, knee, ankle)
      span(a.shin, ankle, wrist)
      a.claw.position.copy(wrist)
    }
  }
}
function medic(scene: T.Scene, part: Part) {
  const h = human(scene, part, 'M')
  const { root, body, head } = h
  const wrench = new T.Group()
  wrench.name = 'Wrench'
  const metal = new T.MeshStandardMaterial({ color: 0xbdb6a4, metalness: 0.71, roughness: 0.27 })
  const handle = new T.Mesh(new T.BoxGeometry(0.046, 0.366, 0.032), metal)
  handle.position.y = 0.077
  const ring = new T.Mesh(new T.TorusGeometry(0.065, 0.022, 6, 12), metal)
  ring.position.y = 0.29
  wrench.add(handle, ring)
  root.add(wrench)
  return (g: Game) => {
    root.visible = g.inside || (Math.abs(g.p.x) < 21 && g.p.z < 12)
    const t = g.crossing
    const sit = curve(0.84, 1, t)
    const walk = sin(t * 16 * PI) * (1 - sit)
    root.position.set(mix(3.9, -0.54, clamp((t - 0.28) / 0.56)), 0, mix(-4.676, -9.246, clamp(t / 0.54)))
    root.rotation.y = -PI * curve(0, 0.098, t) + PI * 0.5 * (curve(0.265, 0.528, t) + curve(0.746, 0.881, t))
    body.position.set(
      0.034 * walk,
      0.921 + 0.006 * sin(g.time * 1.85) + 0.041 * Math.abs(walk) - 0.048 * sit,
      0.026 * (1 - sit),
    )
    body.rotation.set(0.106 + 0.04 * walk - 0.164 * sit, 0.088 * walk, 0.051 * walk)
    head.rotation.set(
      0.022 * sin(g.time * 2.09) + 0.14 * sit,
      t === 0 ? -0.21 + 0.064 * cos(g.time) : -0.29 * sit,
      -0.071,
    )
    wrench.visible = t === 0 && g.time < 3.86
    for (const a of h.sides) {
      const s = a.s
      if (sit >= 1) {
        const tap =
          g.phase === 'ascent' && s === 1
            ? Math.max(
                ...[2.6, 3.18].map(
                  (at) => curve(at - 0.24, at - 0.057, g.age) * (1 - curve(at - 0.057, at + 0.015, g.age)),
                ),
              )
            : 0
        seat(h, a, 1, tap)
        continue
      }
      const stride = s * walk
      const reach = curve(0, 0.086, t)
      const hit = Math.max(
        clamp(g.arm / 0.28),
        ...[1.1, 1.68, 2.62].map((at) => (g.time < at ? curve(at - 0.15, at, g.time) : 0)),
      )
      const hand = new V(s * 0.312, 1.544 + 0.085 * s, 0.634)
      if (wrench.visible && s < 0) hand.set(-0.295, 1.48, 0.344 + 0.186 * hit)
      hand.lerp(new V(s * 0.363, 1.019, 0.13 - 0.162 * stride), reach).lerp(new V(s * 0.397, 1.08, 0.36), sit)
      armAt(h, a, hand, 1)
      a.hand.rotation.set(mix(-2.74, -0.59, reach), 0.31 * s, 0.08 * s)
      if (s < 0) {
        wrench.position.copy(hand)
        wrench.rotation.x = 0.066 + 0.51 * hit
      }
      const ankle = new V(s * 0.165, 0.135 + 0.148 * Math.max(0, stride), stride * 0.31)
      ankle.lerp(new V(s * 0.182, 0.367, 0.49), sit)
      legAt(h, a, ankle, 1)
    }
  }
}
export function actors(scene: T.Scene, part: Part, impact: Impact) {
  const hero = diver(scene, part, impact),
    hunter = predator(scene, part, impact),
    doctor = medic(scene, part)
  let previous = Infinity
  return (g: Game, dt: number) => {
    if (g.paused) return
    const reset = g.time < previous
    previous = g.time
    hero(g, dt, reset)
    hunter(g, dt, reset)
    doctor(g)
  }
}
