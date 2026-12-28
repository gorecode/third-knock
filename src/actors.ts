import * as T from 'three'
import { clamp, mix, terrain, fits, type Game } from './game.ts'
import { V, ball, box, batch, group, halo, join, ring, rod, tube, rand } from './material.ts'
const rubber = 0x152128,
  grey = 0x657879,
  orange = 0xe75819,
  bright = 0xffac37,
  trim = 0xb9c7bc,
  teal = 0x388b8c
const sides = [-1, 1]
export function diver(scene: T.Scene) {
  const root = group(scene),
    body = group(root, 0, 0.92, 0),
    coat = group(body)
  ball(coat, 0, 0.29, 0, 0.317, 0.424, 0.235, orange)
  ball(coat, 0, 0.035, 0, 0.286, 0.196, 0.223, rubber)
  tube(coat, 0, 0.65, 0, 0.254, 0.123, rubber)
  tube(coat, 0, 0.68, 0, 0.26, 0.061, grey)
  ball(coat, 0, 0.833, -0.027, 0.239, 0.253, 0.25, 0xad461d)
  ball(coat, 0, 0.841, -0.077, 0.255, 0.226, 0.255, rubber)
  ball(coat, 0, 0.872, -0.018, 0.247, 0.233, 0.234, orange)
  for (const s of sides) {
    box(coat, s * 0.194, 0.32, 0.13, 0.076, 0.57, 0.17, rubber).rotation.z = s * 0.16
    box(coat, s * 0.19, 0.39, 0.218, 0.062, 0.1, 0.036, trim, 0.17)
    ball(coat, s * 0.232, 0.798, -0.037, 0.051, 0.114, 0.118, grey)
    ball(coat, s * 0.286, 0.49, 0, 0.154, 0.167, 0.168, orange)
    tube(coat, s * 0.212, 0.94, -0.148, 0.057, 0.22, rubber).rotation.x = Math.PI / 2
    tube(coat, s * 0.212, 0.94, -0.264, 0.047, 0.03, trim, 2).rotation.x = Math.PI / 2
    box(coat, s * 0.218, 0.075, 0.16, 0.14, 0.164, 0.16, grey)
  }
  box(coat, 0, 0.32, 0.24, 0.32, 0.59, 0.117, rubber)
  tube(coat, 0, 0.286, 0.333, 0.164, 0.711, 0xafbbb0)
  for (const s of sides) {
    ball(coat, 0, 0.286 + s * 0.352, 0.333, 0.164, 0.126, 0.164, 0x82989a)
    tube(coat, 0, 0.286 + s * 0.234, 0.333, 0.18, 0.081, rubber)
    tube(coat, 0, 0.286 + s * 0.23, 0.333, 0.184, 0.023, grey)
  }
  tube(coat, 0, 0.293, 0.333, 0.166, 0.142, 0xef9f2d)
  tube(coat, 0, 0.756, 0.333, 0.058, 0.132, grey)
  tube(coat, 0, 0.827, 0.333, 0.092, 0.043, orange)
  for (let i = 0; i < 3; i++) box(coat, 0, 0.264 + i * 0.037, 0.5, 0.119, 0.017, 0.007, rubber)
  batch(coat)
  const limbs = sides.map((s) => {
    const shoe = group(root)
    box(shoe, 0, 0.065, -0.034, 0.215, 0.106, 0.347, rubber)
    ball(shoe, 0, 0.158, -0.013, 0.111, 0.138, 0.169, rubber)
    box(shoe, 0, 0.162, 0.13, 0.116, 0.043, 0.045, trim)
    batch(shoe)
    return {
      s,
      shoe,
      thigh: rod(root, 0.137, orange),
      shin: rod(root, 0.116, 0x9a3b16),
      pad: ball(root, 0, 0, 0, 0.135, 0.13, 0.153, rubber),
      stripe: rod(root, 0.125, bright, 0.34),
      shoulder: rod(root, 0.129, orange),
      forearm: rod(root, 0.105, orange),
      cuff: rod(root, 0.11, rubber),
      elbow: ball(root, 0, 0, 0, 0.115, 0.114, 0.116, rubber),
      hand: ball(root, 0, 0, 0, 0.094, 0.12, 0.099, rubber),
    }
  })
  const hose = Array.from({ length: 16 }, (_, i) => rod(body, 0.031, i % 2 ? rubber : grey))
  let lag = 0,
    previous = 0,
    blend = 0
  return (g: Game, dt: number) => {
    root.visible = !g.inside
    if (!root.visible) return
    const p = g.p,
      adjust = g.action === 'valve',
      stride = g.stride * Math.PI,
      wet = clamp(g.water / 1.76)
    blend = mix(blend, g.walking ? 1 : 0, clamp(dt * 10))
    const sway = Math.cos(stride) * blend
    const yaw = g.yaw + Math.sin(g.heading - g.yaw) * blend * 0.33
    lag = mix(lag, clamp((yaw - previous) * 9, -1, 1) + sway * 0.46, clamp(dt * 4))
    previous = yaw
    root.position.set(p.x, terrain(p.x, p.z), p.z)
    root.rotation.y = -yaw
    body.position.set(
      0.048 * sway,
      0.91 + Math.abs(Math.sin(stride)) * 0.04 * blend + Math.sin(g.time * 2.35) * 0.009,
      adjust ? -0.12 : 0,
    )
    body.rotation.set(
      -0.04 - (g.running ? 0.19 : 0.04) * blend - 0.092 * wet - (adjust ? 0.2 : 0),
      sway * 0.068,
      -sway * 0.053,
    )
    const curve = new T.CatmullRomCurve3([
      new V(0.03, 0.78, 0.335),
      new V(0.305 + 0.08 * lag, 0.764, 0.397),
      new V(0.412 + 0.06 * lag, 0.44, 0.183),
      new V(0.343, 0.53, -0.196),
      new V(0.169, 0.734, -0.224),
    ])
    hose.forEach((m, i) => {
      join(m, curve.getPoint(i / 16), curve.getPoint((i + 1) / 16))
    })
    for (const a of limbs) {
      const s = a.s,
        phase = (g.stride + (s < 0 ? 1 : 0)) % 2,
        swing = (Math.abs(phase - 1) * 2 - 1) * blend
      const rise = Math.max(0, -Math.sin(Math.PI * phase)) * blend
      const span = (g.running ? 0.59 : 0.34) * swing
      const hip = new V(0.158 * s + body.position.x, 0.9, 0.005)
      const ankle = new V(
        0.163 * s + Math.sin(g.heading - yaw) * span,
        0.158 + rise * (0.145 + 0.11 * wet),
        -Math.cos(g.heading - yaw) * span,
      )
      const knee = hip.clone().lerp(ankle, 0.5)
      knee.z -= 0.1 + 0.2 * rise
      knee.y += 0.05
      a.shoe.position.copy(ankle)
      a.shoe.position.y -= 0.158
      a.shoe.rotation.x = -rise * 0.25
      join(a.thigh, hip, knee)
      join(a.shin, knee, ankle)
      a.pad.position.copy(knee)
      join(a.stripe, knee.clone().lerp(ankle, 0.42), knee.clone().lerp(ankle, 0.59))
      const sh = new V(s * 0.312 + body.position.x, 1.42, adjust ? -0.25 : 0)
      const hand = new V(s * 0.37 + 0.03 * sway, 0.851 + 0.13 * blend + 0.09 * wet, -0.093 + 0.35 * swing)
      const elbow = new V(s * 0.41, 1.12, 0.121 + 0.174 * swing)
      if (adjust && s > 0) {
        const t = g.pressure * Math.PI * 6
        hand.set(0.47 + 0.51 * Math.sin(t), 1.33 + 0.51 * Math.cos(t), -0.586)
        elbow.copy(sh).lerp(hand, 0.52)
        elbow.x += 0.125
        elbow.y -= 0.12
      }
      a.hand.position.copy(hand)
      a.elbow.position.copy(elbow)
      join(a.shoulder, sh, elbow)
      join(a.forearm, elbow, hand)
      join(a.cuff, elbow.clone().lerp(hand, 0.67), hand)
    }
  }
}
export function medic(scene: T.Scene) {
  const root = group(scene),
    chest = group(root, 0, 1.32, 0)
  const skin = 0xd79872,
    hair = 0x442d28
  ball(chest, 0, -0.076, 0, 0.35, 0.45, 0.215, teal, 0.29)
  ball(chest, 0, 0.33, 0, 0.197, 0.263, 0.203, skin, 0.39)
  ball(chest, 0, 0.45, -0.03, 0.22, 0.186, 0.209, hair, 0.08)
  ball(chest, 0, 0.335, -0.163, 0.223, 0.254, 0.13, hair)
  ball(chest, 0, 0.26, 0.152, 0.181, 0.113, 0.091, trim, 0.37)
  box(chest, 0, -0.09, 0.22, 0.24, 0.076, 0.04, trim, 1)
  box(chest, 0, -0.09, 0.222, 0.076, 0.24, 0.04, trim, 1)
  for (const s of sides) {
    ball(chest, s * 0.078, 0.364, 0.194, 0.022, 0.021, 0.015, rubber)
    box(chest, s * 0.079, 0.403, 0.19, 0.09, 0.019, 0.02, hair).rotation.z = -0.21 * s
  }
  batch(chest)
  const wrench = group(root)
  box(wrench, 0, 0.082, 0, 0.056, 0.39, 0.06, grey, 0.8)
  ring(wrench, 0, 0.274, 0, 0.079, 0.03, trim, 0.72)
  batch(wrench)
  const arms = sides.map((s) => ({
    s,
    hand: ball(root, 0, 0, 0, 0.095, 0.134, 0.072, 0xe3d2ad, 0.47),
    a: rod(root, 0.113, teal, 0.32),
    b: rod(root, 0.08, trim, 0.34),
    leg: rod(root, 0.126, rubber),
    calf: rod(root, 0.108, rubber),
    boot: ball(root, 0, 0, 0, 0.119, 0.099, 0.18, rubber),
  }))
  return (g: Game) => {
    const t = g.crossing,
      walk = Math.sin(t * Math.PI * 16),
      sit = clamp((t - 0.85) / 0.15)
    const hit = clamp(g.arm / 0.28),
      tap = g.rescued && g.phase === 'ascent' && g.age < 4
    root.position.set(mix(3.9, -0.54, clamp((t - 0.28) / 0.6)), 0, mix(-4.83, -9.18, clamp(t / 0.54)))
    root.rotation.y = t > 0 && t < 0.84 ? (-Math.PI / 2) * (1 + clamp(1 - t / 0.38)) : 0
    chest.position.y = 1.36 - sit * 0.11 + 0.017 * Math.sin(g.time * 2.2) + Math.abs(walk) * 0.044
    wrench.visible = t === 0 && g.time < 3.86
    for (const a of arms) {
      const s = a.s
      const q = new V(0.322 * s, 1.59 + 0.1 * s, 0.57)
      if (t > 0) q.set(0.32 * s, 1.02 + walk * s * 0.08, 0.14 + walk * 0.16 * s)
      if (wrench.visible && s < 0) q.set(-0.316, 1.58, 0.26 + hit * 0.34)
      if (tap && s === 1) q.set(0.37, 0.99 + hit * 0.28, 0.32)
      const e = new V(s * 0.48, 1.25, 0.211)
      join(a.a, new V(0.264 * s, 1.48 - 0.12 * sit, 0), e)
      join(a.b, e, q)
      a.hand.position.copy(q)
      if (s < 0) {
        wrench.position.copy(q)
        wrench.rotation.x = hit * 0.69
      }
      const knee = new V(s * 0.155, 0.53 + sit * 0.29, s * walk * 0.19 + sit * 0.49)
      const ankle = new V(s * 0.158, 0.127, s * walk * 0.29 + sit * 0.51)
      join(a.leg, new V(s * 0.155, 1 - 0.16 * sit, 0), knee)
      join(a.calf, knee, ankle)
      a.boot.position.copy(ankle)
      a.boot.position.z += 0.065
    }
  }
}
export function predator(scene: T.Scene) {
  const root = group(scene),
    body = group(root),
    black = 0x11151c,
    bone = 0x889885
  ball(body, 0, 0, 0.05, 0.403, 0.547, 0.836, black)
  ball(body, 0, -0.18, 0.87, 0.274, 0.424, 0.324, black)
  for (let i = 0; i < 7; i++) {
    const w = 0.41 - 0.028 * i
    const rib = ring(body, 0, 0.055, 0.55 - i * 0.161, w, 0.037, 0x526158)
    rib.scale.y *= 1.24
    rib.rotation.x = 0.45
    ball(body, 0, w * 1.35, 0.53 - i * 0.153, 0.062, 0.16, 0.109, bone)
  }
  for (const s of sides) {
    ball(body, s * 0.132, -0.13, 1.153, 0.063, 0.029, 0.03, 0xffdb94, 2)
    for (let i = 0; i < 4; i++)
      ball(body, s * (0.082 + i * 0.03), -0.4, 1.14, 0.02, 0.165, 0.025, bone, 0.18).rotation.z = s * 0.21
  }
  batch(body)
  halo(body, 0, -0.14, 1.22, 0.69, 0xff8c4a, 0.76)
  const legs = Array.from({ length: 6 }, (_, i) => ({
    s: i % 2 ? 1 : -1,
    k: Math.floor(i / 2) - 1,
    a: rod(root, 0.093, black),
    b: rod(root, 0.064, 0x303f40),
    c: rod(root, 0.045, bone),
    joint: ball(root, 0, 0, 0, 0.144, 0.146, 0.146, black),
    claw: ball(root, 0, 0, 0, 0.102, 0.072, 0.237, black),
  }))
  const drops = Array.from({ length: 22 }, () => ({
    m: box(scene, 0, 0, 0, 0.034, 0.146, 0.032, 0x99deea, 0.67),
    r: rand(),
  }))
  return (g: Game) => {
    const p = g.beast,
      t = g.gait * 2.32
    root.position.set(p.x, terrain(p.x, p.z), p.z)
    const goal = g.waypoint
    if (Math.hypot(goal.x - p.x, goal.z - p.z) > 0.1) root.rotation.y = Math.atan2(goal.x - p.x, goal.z - p.z)
    body.position.y = g.power ? 1.64 + 0.12 * Math.sin(t) + 0.072 * Math.sin(g.time * 3) : 0.64
    body.rotation.set(0.16 + 0.12 * Math.cos(t), 0.1 * Math.sin(t), 0.15 * Math.sin(t))
    const yaw = root.rotation.y
    for (const limb of legs) {
      const { s, k } = limb,
        phase = t + (k + s * 0.5) * Math.PI
      const hip = new V(s * 0.24, body.position.y, k * 0.51)
      let reach = 1.5,
        high = 0
      if (k === 1)
        for (let i = 1.1; i < 3.28; i += 0.12) {
          if (!fits(p.x + s * i * Math.cos(yaw), p.z - s * i * Math.sin(yaw), 0.4)) {
            reach = i - 0.12
            high = 1.86
            break
          }
        }
      const foot = new V(
        s * reach,
        0.095 + high + 0.52 * Math.max(0, Math.cos(phase)),
        k * 1.29 + 0.54 * Math.sin(phase),
      )
      const joint = new V(s * (reach * 0.72 + 0.3), body.position.y + 0.89 + 0.39 * Math.cos(phase), k * 0.94)
      const wrist = joint.clone().lerp(foot, 0.65)
      wrist.x += 0.33 * s
      wrist.z -= 0.22
      limb.joint.position.copy(joint)
      limb.claw.position.copy(foot)
      join(limb.a, hip, joint)
      join(limb.b, joint, wrist)
      join(limb.c, wrist, foot)
    }
    for (const { m, r } of drops) {
      m.visible = g.power && Math.hypot(p.x - g.p.x, p.z - g.p.z) < 18
      m.position.set(
        p.x + Math.sin(7 * r) * 1.78,
        3.55 - 3.54 * ((r + g.time * 0.83) % 1) ** 2,
        p.z + Math.cos(23 * r) * 1.62,
      )
    }
  }
}
