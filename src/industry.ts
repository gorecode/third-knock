import * as T from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Game } from './game.ts'
import { armLength, hinge, pumpBase, pumpTilt, type PumpSite } from './lever.ts'
import { ball, batch, box, gold, group, halo, panelMesh, ring, sign, texture, tube } from './material.ts'

const black = 0x141719
const oxide = 0x654230
const gunmetal = 0x323d40
const iron = 0x586165
const edge = 0x85867c
const bronze = 0xbb9161
const turbine = 0x435f5a
const paint = 0x8e2513
const scarlet = 0xc2341b
const safety = 0xbe873e
const amber = 0xff8829
const ice = 0xbbffe9
const sides = [-1, 1]
const half = Math.PI / 2

export function shutterPlate() {
  const panel = new T.Shape()
  panel.moveTo(-4, 0)
  panel.lineTo(6.2, 0)
  panel.lineTo(6.2, 3.645)
  panel.lineTo(-4, 3.645)
  panel.closePath()
  const hole = new T.Path()
  hole.absarc(3.9, 1.84, 1.225, 0, Math.PI * 2, true)
  panel.holes.push(hole)
  const plate = mergeVertices(
    new T.ExtrudeGeometry(panel, {
      depth: 0.34,
      bevelEnabled: false,
      curveSegments: 32,
    }).translate(0, 0, -4.3),
  )
  const { position, uv } = plate.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, (position.getX(i) + 4) / 10.2, position.getY(i) / 3.645)
  return plate
}

export function casing(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: number,
  bevel = 0.02,
) {
  const shape = new T.BoxGeometry(w, h, d, 3, 3, 3)
  const { position: p, normal: n } = shape.attributes
  const limit = new T.Vector3(w / 2 - bevel, h / 2 - bevel, d / 2 - bevel)
  const v = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const b = v.clone().clamp(limit.clone().negate(), limit)
    v.sub(b).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    b.addScaledVector(v, bevel)
    p.setXYZ(i, b.x, b.y, b.z)
  }
  const m = panelMesh(parent, shape, c)
  m.position.set(x, y, z)
  return m
}

export function cable(g: T.Group, r: number, color: number, points: number[][], segments = 16) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)))
  return panelMesh(g, new T.TubeGeometry(curve, segments, r, r > 0.08 ? 12 : 7), color)
}

function face(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  r: number,
  d: number,
  c: number,
  glow = 0,
  n = 16,
) {
  const m = panelMesh(g, new T.CylinderGeometry(r, r, d, n), c, glow)
  m.position.set(x, y, z)
  m.rotation.x = half
  return m
}

export function bolt(g: T.Group, x: number, y: number, z: number, r: number) {
  face(g, x, y, z, r * 1.35, r * 0.26, oxide, 0, 10)
  face(g, x, y, z + r * 0.39, r, r * 0.75, edge, 0, 6)
}

function dial(g: T.Group, x: number, y: number, z: number) {
  face(g, x, y, z, 0.135, 0.081, black, 0, 32)
  ring(g, x, y, z + 0.041, 0.124, 0.015, iron)
  ring(g, x, y, z + 0.054, 0.115, 0.004, edge)
  const map = texture(256, 256, (c) => {
    const shade = c.createRadialGradient(127, 157, 22, 128, 128, 126)
    shade.addColorStop(0, '#e1ddc2')
    shade.addColorStop(0.83, '#b3b19c')
    shade.addColorStop(1, '#655749')
    c.fillStyle = shade
    c.fillRect(0, 0, 256, 256)
    c.translate(128, 128)
    c.textAlign = 'center'
    c.font = 'bold 17px DejaVu Sans'
    c.fillStyle = '#25231f'
    c.fillText('БАР', 0, 73)
    for (let i = 0; i <= 50; i++) {
      const t = (i / 50 - 0.5) * Math.PI * 1.43
      c.fillStyle = i > 41 ? '#9b2516' : '#231f18'
      c.save()
      c.rotate(t)
      c.fillRect(-1, -114, i % 5 === 0 ? 4 : 2, i % 5 === 0 ? 20 : 9)
      c.restore()
      if (i % 10 === 0) c.fillText(String(i / 5), Math.sin(t) * 74, -Math.cos(t) * 74 + 6)
    }
  })
  const panel = new T.Mesh(
    new T.CircleGeometry(0.113, 32),
    new T.MeshStandardMaterial({
      map,
      roughness: 0.46,
      metalness: 0.08,
      emissive: 0xffe6bc,
      emissiveMap: map,
      emissiveIntensity: 0.31,
    }),
  )
  panel.receiveShadow = true
  panel.position.set(x, y, z + 0.042)
  g.add(panel)
  face(g, x, y, z + 0.049, 0.014, 0.014, black)
}
function makeSwitch(fixed: T.Group, moving: T.Group, site: PumpSite) {
  const g = pumpBase(site)
  const parts = pumpBase(site)
  const { x, z } = parts.position
  fixed.add(g)
  moving.add(parts)
  const mount = group(g, 0, 0, -0.17)
  for (const s of sides) {
    box(mount, 0.21 * s, 2.4, 0, 0.065, 6.39, 0.11, gunmetal)
    for (const h of [0.48, 2.16, 3.8]) {
      casing(mount, 0.21 * s, h, 0, 0.09, 0.062, 0.146, edge, 0.008)
      bolt(mount, 0.21 * s, h, 0.077, 0.015)
    }
    const r = s < 0 ? 0.037 : 0.022
    cable(
      mount,
      r,
      black,
      [
        [0.085 * s, 1.44, 0.115],
        [s * 0.085, 2.29, 0.115],
        [s * 0.138, 2.7, 0.067],
        [s * 0.107, 5.79, 0.067],
      ],
      11,
    )
    tube(mount, 0.085 * s, 1.992, 0.115, r + 0.021, 0.148, bronze)
    tube(mount, 0.085 * s, 2.061, 0.115, r + 0.027, 0.04, gunmetal)
  }
  casing(g, 0, 1.405, 0, 0.61, 1.141, 0.344, gunmetal, 0.034)
  casing(g, 0, 1.405, 0.167, 0.616, 1.133, 0.054, black, 0.012)
  casing(g, 0, 1.405, 0.198, 0.617, 1.138, 0.044, iron, 0.012)
  for (const s of sides) {
    for (const h of [0.88, 1.43, 1.927]) bolt(g, s * 0.262, h, 0.227, 0.018)
    for (let i = 0; i < 5; i++) {
      box(g, s * 0.309, 1.034 + i * 0.058, 0.023, 0.009, 0.025, 0.173, black)
      box(g, s * 0.317, 1.05 + i * 0.058, 0.023, 0.018, 0.013, 0.182, edge)
    }
  }
  for (const y of [0.96, 1.82]) tube(g, -0.316, y, 0.139, 0.028, 0.14, bronze)
  face(g, 0.137, 1.855, 0.246, 0.064, 0.044, black)
  ring(g, 0.137, 1.855, 0.271, 0.048, 0.009, bronze)
  ball(g, 0.137, 1.855, 0.273, 0.045, 0.045, 0.027, amber, 3.7)
  halo(g, 0.137, 1.855, 0.308, 0.32, amber, 0.44)
  const label = sign(g, 'НАСОС', -0.093, 1.853, 0.225, 0.298, 0.092, gold)
  label.material.color.setHex(0xfde5c6)
  dial(g, 0.034, 1.617, 0.251)
  const needle = group(parts, 0.034, 1.617, 0.297)
  box(needle, 0, 0.028, 0, 0.006, 0.136, 0.004, black)
  casing(g, 0.09, 1.2, 0.244, 0.25, 0.484, 0.038, gunmetal, 0.009)
  casing(g, 0.09, 1.21, 0.268, 0.095, 0.379, 0.014, black, 0.005)
  for (const s of sides) {
    for (const j of sides) bolt(g, 0.09 + s * 0.095, 1.2 + j * 0.206, 0.267, 0.015)
    const lug = group(g, hinge.x + s * 0.065, hinge.y, hinge.z)
    lug.rotation.y = half
    face(lug, 0, 0, 0, 0.078, 0.038, iron, 0, 24)
    bolt(lug, 0, 0, 0.025 * s, 0.024)
  }
  for (let i = 0; i < 5; i++)
    box(g, -0.149, 1.077 + i * 0.061, 0.223, 0.118, 0.021, 0.005, safety).rotation.z = 0.34
  const arm = group(parts)
  arm.position.copy(hinge)
  tube(arm, 0, 0, 0, 0.064, 0.1, paint).rotation.z = half
  // Split the stem below the fist so the fingers can wrap under the bar.
  const split = armLength - 0.18
  casing(arm, 0, 0, split * 0.5, 0.065, 0.044, split, scarlet, 0.009)
  casing(arm, 0, 0, split, 0.31, 0.044, 0.032, gunmetal, 0.007)
  tube(arm, 0, 0, armLength, 0.042, 0.28, scarlet).rotation.z = half
  for (const s of sides) {
    casing(arm, s * 0.14, 0, split + 0.09, 0.03, 0.038, 0.18, gunmetal, 0.006)
    ball(arm, s * 0.14, 0, armLength, 0.017, 0.041, 0.041, scarlet)
  }
  batch(arm)
  return (g: Game) => {
    arm.rotation.x = pumpTilt(g)
    needle.rotation.z = 1.79 * (1 - 2 * g.cycle) + 0.027 * Math.sin(29 * g.time) * Number(g.pump)
    parts.visible = Math.hypot(g.p.x - x, g.p.z - z) < 22
  }
}

export function cage(g: T.Group, x: number, y: number, z: number, c = amber) {
  const lamp = group(g, x, y, z)
  for (const s of sides) {
    tube(lamp, 0, s * 0.188, 0, 0.141, 0.04, gunmetal)
    tube(lamp, 0, s * 0.214, 0, 0.097, 0.034, bronze)
    tube(lamp, 0, s * 0.103, 0, 0.119, 0.012, black)
    tube(lamp, 0, s * 0.103, 0, 0.113, 0.016, c, 2)
  }
  tube(lamp, 0, 0, 0, 0.098, 0.337, c, 4.6)
  for (let i = 0; i < 6; i++)
    tube(lamp, 0.118 * Math.cos(i * 1.047), 0, 0.118 * Math.sin(i * 1.047), 0.008, 0.374, gunmetal)
  halo(lamp, 0, 0, 0, 2.44, c, 0.67)
  return lamp
}

function portal(
  g: T.Group,
  halfWidth: number,
  y: number,
  offset: number,
  width: number,
  depth: number,
  coating: number,
) {
  const r = 0.368
  const h = y - r
  box(g, 0, y, offset, 2 * (halfWidth - r) + width * 0.4, width, depth, coating)
  for (const s of sides) {
    box(g, halfWidth * s, (h - 0.1) / 2, offset, width, h + 0.1 + width * 0.4, depth, coating)
    box(
      g,
      (halfWidth - r / 2) * s,
      y - r / 2,
      offset,
      r * Math.SQRT2 + width * 0.4,
      width,
      depth,
      coating,
    ).rotation.z = (-s * Math.PI) / 4
  }
}

export function rail(g: T.Group, x: number, y: number, z: number, yaw: number, length: number, lit = true) {
  const a = group(g, x, y, z, yaw)
  const n = Math.ceil(length / 0.98)
  for (let i = 0; i <= n; i++) {
    const u = (i / n - 0.5) * length
    tube(a, u, 0.53, 0, 0.022, 1.06, safety)
    tube(a, u, 0.109, 0, 0.04, 0.235, iron)
    if (lit) {
      tube(a, u, 1.05, 0, 0.043, 0.124, gunmetal)
      tube(a, u, 1.158, 0, 0.036, 0.092, 0xffb357, 1.7)
      tube(a, u, 1.216, 0, 0.042, 0.028, bronze)
    }
  }
  for (const h of [0.61, 1.05]) tube(a, 0, h, 0, h > 1 ? 0.026 : 0.014, length, safety).rotation.z = half
  box(a, 0, 0.051, 0, length, 0.11, 0.053, gunmetal)
}

export function compression(g: T.Group, x: number, y: number, z: number, r: number, bolts: boolean) {
  const sleeve = group(g, x, y, z)
  face(sleeve, 0, 0, 0, r * 1.22, r * 0.81, turbine)
  face(sleeve, 0, 0, 0, r * 1.41, r * 0.13, black)
  for (const s of sides) face(sleeve, 0, 0, s * r * 0.15, r * 1.49, r * 0.219, iron)
  if (bolts)
    for (let i = 0; i < 8; i++) {
      bolt(
        sleeve,
        r * 1.29 * Math.sin((i * Math.PI) / 4),
        r * 1.29 * Math.cos((i * Math.PI) / 4),
        r * 0.27,
        r * 0.115,
      )
    }
  return sleeve
}

function turbineWheel(g: T.Group) {
  const unit = group(g, 33.78, 0, 21.87, -1.29)
  box(unit, 0, 0.29, 0, 1.65, 0.676, 1.31, gunmetal)
  for (const s of sides) box(unit, s * 0.402, 0.837, 0, 0.15, 0.476, 0.58, turbine)
  face(unit, 0, 1.376, 0, 0.629, 0.746, turbine, 0, 32)
  face(unit, 0, 1.376, 0.444, 0.575, 0.104, turbine, 0, 32)
  face(unit, 0, 1.376, 0.529, 0.298, 0.146, turbine)
  face(unit, 0, 1.376, 0.664, 0.215, 0.126, gunmetal)
  ring(unit, 0, 1.376, 0.419, 0.62, 0.045, iron)
  for (let i = 0; i < 12; i++) {
    bolt(unit, 0.593 * Math.sin((i * Math.PI) / 6), 1.376 + 0.593 * Math.cos((i * Math.PI) / 6), 0.454, 0.029)
  }
  const stopcock = group(unit, 0.837, 1.425, 0.24, 0.84)
  face(stopcock, 0, 0, -0.111, 0.111, 0.304, iron)
  ring(stopcock, 0, 0, 0, 0.282, 0.021, paint)
  for (let i = 0; i < 3; i++) box(stopcock, 0, 0, 0, 0.024, 0.57, 0.031, paint).rotation.z = (i * Math.PI) / 3
  bolt(stopcock, 0, 0, 0.023, 0.055)
  tube(unit, 0, 2.02, 0.08, 0.19, 0.68, iron)
  compression(unit, 0, 2.192, 0.08, 0.183, true).rotation.x = -half
  tube(unit, 0, 2.562, 0.08, 0.064, 0.48, bronze)
  cable(unit, 0.124, turbine, [
    [-0.38, 1.3, -0.2],
    [-0.54, 2.05, -0.2],
    [-0.49, 2.42, -0.19],
    [0.03, 2.56, -0.11],
    [0.35, 2.5, -0.35],
    [0.35, 0.24, -0.36],
  ])
  rail(g, 32.86, 0.52, 22.19, -half, 1.495)
}

function guide(g: T.Group, x: number, y: number, z: number, yaw: number) {
  const marker = group(g, x, y, z, yaw)
  casing(marker, 0, 0, 0, 0.706, 0.373, 0.046, gunmetal, 0.012)
  for (const a of sides) {
    bolt(marker, 0.302 * a, 0, 0.031, 0.023)
    for (const n of [0, 1]) {
      box(marker, n * 0.205 - 0.11, a * 0.068, 0.031, 0.197, 0.052, 0.022, 0xffb543, 0.62).rotation.z =
        a * 0.79
    }
  }
}

function escapeLights(g: T.Group) {
  const diagonal = group(g, 30.573, 0, 20.915, -0.565)
  portal(diagonal, 2.52, 3.368, 0, 0.308, 0.39, gunmetal)
  portal(diagonal, 2.392, 3.246, 0.226, 0.061, 0.08, iron)
  box(diagonal, 0, 3.934, 0, 5.08, 0.479, 0.125, gunmetal)
  for (const s of sides) {
    box(diagonal, 2.54 * s, 4.117, 0, 0.16, 2, 0.21, iron)
    for (let i = 0; i < 4; i++) bolt(diagonal, 2.514 * s, 1.42 + 0.445 * i, 0.146, 0.039)
    tube(diagonal, 2.39 * s, 2.704, 0.209, 0.021, 0.874, amber, 1.7)
    for (const y of [2.236, 3.168]) tube(diagonal, 2.39 * s, y, 0.209, 0.042, 0.087, gunmetal)
  }
  for (const z of [16.9, 14.4]) {
    const rib = group(g, 32, 0, z)
    portal(rib, 3.713, 3.45, 0, 0.275, 0.397, gunmetal)
    portal(rib, 3.62, 3.337, 0.203, 0.07, 0.092, iron)
    for (const side of sides) {
      box(rib, 3.63 * side, 2.185, 0.0, 0.24, 0.816, 0.467, black)
      bolt(rib, 3.635 * side, 1.948, 0.247, 0.043)
    }
  }
  cage(g, 35.13, 2.39, 13.87)
  guide(g, 32.587, 2.586, 22.742, -0.98)
  for (const z of [16.674, 12.76, 8.85]) {
    guide(g, 35.42, 2.256, z, -half)
    box(g, 35.723, 2.256, z, 0.456, 0.081, 0.27, gunmetal)
  }
  rail(g, 23.889, 0.042, 20.497, 0, 7.23)
  rail(g, 19.556, 0.042, 15.92, half, 7.126)
  const corner = group(g, 19.714, 0, 20.832, 0.817)
  box(corner, 0, 2.37, 0, 0.315, 4.891, 0.267, gunmetal)
  sign(corner, 'КАПСУЛА →', 0, 2.48, 0.162, 1.976, 0.327, gold)
  cage(corner, 0, 3.03, 0.22)
  guide(g, 22.57, 1.459, 20.143, 0)
  for (const z of [13, 17.92]) {
    guide(g, 19.673, 1.49, z, -half)
    box(g, 19.853, 1.49, z, 0.31, 0.05, 0.22, gunmetal)
  }
}

export function riser(g: T.Group) {
  const branch = group(g, 28.42, 3.207, 21.21)
  const bend = [
    [0, 0, -1.34],
    [0, 0, -0.55],
    [0, 0, 0.39],
  ]
  for (let i = 0; i <= 6; i++) {
    const a = (half * i) / 6
    bend.push([0, 0.42 * (1 - Math.cos(a)), 0.52 + 0.42 * Math.sin(a)])
  }
  bend.push([0, 1.06, 0.94], [0, 2.1, 0.94])
  cable(branch, 0.255, 0x5c6664, bend, 32)
  compression(branch, 0, 0, 0.19, 0.246, true)
  compression(branch, 0, 0.785, 0.94, 0.246, true).rotation.x = half
  for (const z of [-0.67, 0.43]) face(branch, 0, 0, z, 0.255, 0.036, oxide)
  box(branch, -0.164, -0.112, 0.764, 0.31, 0.079, 0.156, gunmetal)
  guide(branch, -0.322, -0.112, 0.808, -1.05)
  return branch
}
function sluice(g: T.Group) {
  riser(g)
  escapeLights(g)
  const frame = group(g, 33, 0, 25.45, -half)
  portal(frame, 2.367, 3.87, 0, 0.373, 0.513, gunmetal)
  portal(frame, 2.289, 3.8, 0.246, 0.218, 0.088, turbine)
  portal(frame, 2.208, 3.707, 0.288, 0.053, 0.093, iron)
  portal(frame, 2.412, 3.918, 0.264, 0.05, 0.106, black)
  portal(frame, 2.26, 3.76, -0.28, 0.129, 0.054, iron)
  for (const s of sides) {
    for (let i = 0; i < 7; i++) bolt(frame, s * 2.316, 0.381 + i * 0.479, 0.29, 0.041)
    for (let i = 0; i < 3; i++) {
      casing(frame, s * 2.45, 0.62 + i * 1.33, 0.293, 0.18, 0.361, 0.088, iron)
      bolt(frame, s * 2.45, 0.62 + i * 1.33, 0.342, 0.032)
    }
    for (let i = 1; i <= 4; i++) bolt(frame, s * 0.42 * i, 3.81, 0.294, 0.033)
  }
  for (const y of [4.08, 4.51, 4.89]) box(frame, 0, y, 0, 5.1, 0.089, 0.568, iron)
  box(frame, 0, 4.42, -0.08, 5.1, 1.155, 0.162, turbine)
  for (let i = 0; i < 12; i++) face(frame, i * 0.38 - 2.09, 4.29, 0.02, 0.108, 0.028, black)
  for (let i = 0; i < 5; i++) {
    box(frame, i * 1.174 - 2.348, 4.5, 0.11, 0.072, 0.894, 0.314, gunmetal)
  }
  for (let i = 0; i < 4; i++) {
    const a = 3.362 + 0.086 * i
    cable(
      g,
      0.025 + i * 0.006,
      i === 0 ? gunmetal : black,
      [
        [23, 4.46, 20.5 + i * 0.09],
        [26.5, 4.21, 21.08 + i * 0.13],
        [29.24, a, 21.26 + i * 0.145],
        [31.82, 3.36, 22.78 + i * 0.093],
        [32.5, 3.48, 22.91 + i * 0.078],
        [32.72, 4.35, 22.95 + i * 0.074],
      ],
      23,
    )
  }
  cable(g, 0.173, iron, [
    [24, 3.478, 20.351],
    [27.49, 3.478, 20.351],
    [27.856, 3.757, 20.388],
    [27.928, 4.229, 20.463],
    [28, 4.351, 20.66],
    [29.94, 4.361, 21.45],
    [30.39, 4.525, 21.88],
    [30.5, 5.112, 21.93],
  ])
  compression(g, 27.17, 3.478, 20.351, 0.174, true).rotation.y = -half
  const arch = group(g, 32, 0, 19.372)
  portal(arch, 3.636, 3.855, 0, 0.285, 0.368, gunmetal)
  portal(arch, 3.574, 3.79, 0.187, 0.134, 0.091, iron)
  cable(g, 0.044, gunmetal, [
    [34.68, 2.52, 19.92],
    [34.68, 2.97, 19.92],
    [34.76, 3.04, 19.92],
    [35.6, 3.04, 19.92],
  ])
  cage(g, 34.68, 2.52, 19.92)
  halo(g, 34.53, 2.52, 20.05, 1.4, 0xff8822, 0.65)
  const pier = group(g, 35.592, 0, 19.85)
  box(pier, 0, 2.36, 0, 0.224, 5, 0.34, gunmetal)
  box(pier, -0.103, 2.36, 0, 0.072, 5, 0.42, iron)
  for (const s of sides) {
    box(pier, 0, 2.3, 0.22 * s, 0.26, 5, 0.054, gunmetal)
    for (let i = 0; i < 5; i++) bolt(pier, 0.0, 0.79 + i * 0.827, 0.258 * s, 0.027)
  }
  for (const x of [30.59, 29.03]) {
    const gate = group(g, x, 0, 0, -half)
    box(gate, 25.39, 4.35, 0, 5.16, 0.226, 0.194, gunmetal)
    box(gate, 25.39, 4.472, 0, 5.16, 0.054, 0.226, iron)
    box(gate, 27.61, 3.927, 0, 1.36, 0.158, 0.146, iron).rotation.z = -0.785
    box(gate, 27.77, 2.349, 0, 0.182, 5.24, 0.146, gunmetal)
  }
  const corner = group(g, 32.9, 0, 22.941, -0.872)
  for (const s of sides) {
    tube(corner, 0.213 * s, 3.376, -0.025, 0.071, 3.6, gunmetal)
    for (const h of [2.623, 3.147, 3.861]) tube(corner, 0.213 * s, h, -0.025, 0.098, 0.095, iron)
  }
  box(corner, 0, 3.625, -0.046, 0.641, 3, 0.233, turbine)
  box(corner, 0, 3.625, 0.084, 0.257, 3, 0.092, gunmetal)
  for (let i = 0; i < 5; i++) bolt(corner, 0.002, 2.748 + i * 0.321, 0.138, 0.032)
  const exit = group(g, 32, 0, 11.9)
  portal(exit, 3.739, 3.718, 0.012, 0.189, 0.184, iron)
  portal(exit, 3.821, 3.794, 0.139, 0.076, 0.064, gunmetal)
  for (let i = 0; i < 4; i++) {
    const housing = group(g, 35.64, 0, 4.902 + i * 3.301, -half)
    box(housing, 0, 2.49, 0.064, 0.148, 5, 0.198, iron)
    box(housing, 0, 3.968, 0.518, 0.141, 1.541, 0.182, gunmetal).rotation.x = 0.776
    box(housing, 0, 2.108, 0.158, 0.226, 4.212, 0.047, turbine)
  }
  for (const d of [1, 3.45]) {
    const pipes = group(g, 43.72, d, 24, -half)
    for (const s of sides) {
      const h = group(pipes, s * 2.568, 0, 0)
      tube(h, 0, 0, 0, 0.148, 2.741, turbine)
      tube(h, 0, -0.789, 0, 0.197, 0.109, iron)
      tube(h, 0, 0.558, 0, 0.197, 0.093, black)
    }
    for (let i = 0; i < 12; i++)
      box(pipes, 0, -0.997 + 0.178 * i, 0, 4.34, 0.103, 0.188, gunmetal).rotation.x = 0.53
  }
  rail(g, 35.592, 0.102, 15.791, half, 6.69)
  const lamp = group(g, 34.15, 4.35, 25.45)
  for (const s of sides) {
    tube(lamp, s * 0.416, 0.45, 0, 0.046, 0.64, black)
    box(lamp, 0, 0.022, s * 0.27, 1.38, 0.127, 0.072, gunmetal)
  }
  box(lamp, 0, 0.172, 0, 1.426, 0.235, 0.62, iron)
  box(lamp, 0, 0, 0, 1.286, 0.046, 0.416, ice, 7.3)
  halo(lamp, 0, -0.39, 0, 4, ice, 0.65)
  turbineWheel(g)
  const elbow = group(g, 35.64, 1.83, 18.55)
  cable(g, 0.098, bronze, [
    [35.63, 2.44, 19.53],
    [35.398, 2.44, 19.942],
    [34.923, 2.44, 20.21],
    [34.745, 2.44, 20.21],
  ])
  compression(g, 35.236, 2.442, 20.048, 0.096, false).rotation.y = -1.05
  cable(elbow, 0.135, bronze, [
    [0, 0, -2.57],
    [0, 0, 0.663],
    [-0.012, 0.037, 0.877],
    [-0.02, 0.246, 1],
    [-0.02, 1.156, 1],
  ])
  compression(elbow, 0, 0, 0.216, 0.135, true)
  for (const y of [0.489, 0.966]) tube(elbow, -0.02, y, 1, 0.173, 0.089, iron)
}

export function controls(fixed: T.Group, moving: T.Group) {
  sluice(fixed)
  const levers = [makeSwitch(fixed, moving, 'console'), makeSwitch(fixed, moving, 'switch')]
  tube(fixed, 26, 4.42, 26, 0.046, 1.178, black)
  tube(fixed, 26, 3.8, 26, 0.086, 0.338, gunmetal)
  const local = cage(moving, 26, 3.8, 26, amber)
  local.name = 'Pump light'
  batch(local)
  return (g: Game) => {
    local.visible = g.time - g.pumpToggleTime < 0.24 ? !g.pump : g.pump
    for (const update of levers) update(g)
  }
}
