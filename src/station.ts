import * as T from 'three'
import { stationVisibility } from './sight.ts'
import { controls, shutterPlate, casing, cage, rail, cable, bolt, compression } from './industry.ts'
import { cells, directions, occupied, terrain, type Game } from './game.ts'
import {
  box,
  ball,
  batch,
  partition,
  panelMesh,
  group,
  halo,
  ring,
  sign,
  tube,
  water,
  gold,
  mint,
  rand,
} from './material.ts'
const iron = 0x364950,
  slate = 0x132730,
  brass = 0xc79349,
  ivory = 0xc1dbce,
  orange = 0xc13e1d,
  ice = 0x80f6fc
const tau = Math.PI * 2
const wall = (g: T.Group, x: number, z: number, r: number) => group(g, x, 0, z, r)
function round(g: T.Group, x: number, y: number, z: number, r: number, d: number, c: number, l = 0) {
  const m = tube(g, x, y, z, r, d, c, l)
  m.rotation.x = Math.PI / 2
  return m
}
function rim(g: T.Group, x: number, y: number, z: number, r: number) {
  ring(g, x, y, z, r, 0.145, slate)
  ring(g, x, y, z + 0.09, r, 0.092, 0x829397)
  ring(g, x, y, z + 0.1, r - 0.13, 0.026, brass, 0.3)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * tau
    round(g, x + Math.sin(a) * r, y + Math.cos(a) * r, z + 0.19, 0.04, 0.055, slate)
  }
}
function port(g: T.Group) {
  round(g, 0, 2.38, 0.1, 1.04, 0.08, 0x297589, 0.72)
  rim(g, 0, 2.38, 0.18, 1.03)
  for (let i = -1; i <= 1; i++) box(g, i * 0.42, 2.38, 0.17, 0.036, 1.9, 0.05, iron)
  halo(g, 0, 2.38, 0.48, 5, 0x44eaff)
}
function pipes(g: T.Group) {
  for (const [j, y] of [2.95, 3.38, 3.66].entries()) {
    const r = j === 0 ? 0.178 : 0.092
    tube(g, 0, y, 0.27, r, 7.374, [0x658383, brass, iron][j]).rotation.z = Math.PI / 2
    for (const x of [-3.38, 0.15, 3.38]) tube(g, x, y, 0.27, r + 0.045, 0.14, slate).rotation.z = Math.PI / 2
  }
  for (const a of [-1, 1]) box(g, 3.674 * a, 3.321, 0.231, 0.367, 1.264, 0.512, iron)
}
function wheel(g: T.Group, x: number, y: number, z: number, r: number) {
  const w = group(g, x, y, z)
  const enamel = 0xac321c
  ring(w, 0, 0, 0, r, 0.048, enamel, 0.084)
  ring(w, 0, 0, -0.013, r - 0.037, 0.012, 0x732313)
  ring(w, 0, 0, 0, 0.136, 0.021, enamel)
  round(w, 0, 0, -0.143, 0.085, 0.219, slate)
  round(w, 0, 0, 0, 0.114, 0.169, enamel)
  round(w, 0, 0, 0.09, 0.089, 0.04, iron)
  bolt(w, 0, 0, 0.12, 0.064)
  for (let i = 0; i < 3; i++)
    casing(w, 0, 0, -0.003, 0.042, r * 2, 0.041, enamel, 0.011).rotation.z = (i * Math.PI) / 3
  round(w, 0, r, 0.106, 0.039, 0.249, brass)
  round(w, 0, r, 0.13, 0.051, 0.172, 0x283434)
  bolt(w, 0, r, 0.231, 0.034)
  batch(w)
  return w
}
function relay(g: T.Group, x: number, y: number, z: number) {
  tube(g, x, y + 0.74, z, 0.113, 2.02, brass)
  for (const h of [-0.25, 0.25, 1.08]) tube(g, x, y + h, z, 0.17, 0.08, iron)
  round(g, x, y, z + 0.12, 0.2, 0.34, brass, 0.24)
  round(g, x, y, z + 0.31, 0.155, 0.05, slate)
  ring(g, x, y, z + 0.35, 0.165, 0.027, ivory, 0.6)
  const hub = group(g, x, y, z)
  compression(hub, 0, 0.53, 0, 0.099, false).rotation.x = 0.5 * Math.PI
  for (const h of [0.236, 1.081]) box(hub, 0, h, -0.188, 0.192, 0.076, 0.427, iron)
  for (const s of [-1, 1]) bolt(hub, s * 0.179, 0, 0.361, 0.024)
  for (let i = 0; i < 5; i++) box(hub, 0, -0.102 + i * 0.049, 0.343, 0.193, 0.011, 0.014, iron)
  const tongue = group(g, x, y + 0.13, z + 0.4)
  box(tongue, 0, -0.17, 0, 0.068, 0.36, 0.06, 0xffcf5a, 0.92)
  ball(tongue, 0, -0.33, 0, 0.07, 0.07, 0.07, brass, 0.55)
  batch(tongue)
  return tongue
}
function panel(g: T.Group, label: string, x: number, z: number, r = 0) {
  const m = group(g, x, 0, z, r)
  casing(m, 0, 1.32, 0, 1.275, 1.36, 0.3, iron, 0.044)
  casing(m, 0, 1.32, 0.161, 1.167, 1.197, 0.052, 0x293637)
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) bolt(m, a * 0.527, 1.32 + 0.528 * b, 0.192, 0.023)
    for (let i = 0; i < 5; i++) box(m, a * 0.422, 1.039 + i * 0.065, 0.198, 0.157, 0.021, 0.022, 0x161a1b)
    tube(m, a * 0.485, 0.613, 0.015, 0.05, 0.22, iron)
    cable(
      m,
      0.032,
      0x171818,
      [
        [a * 0.485, 0.615, 0.015],
        [a * 0.458, 0.372, 0.011],
        [a * 0.218, 0.254, 0.026],
        [a * 0.206, -0.023, 0.04],
      ],
      10,
    )
    box(m, a * 0.439, 1.983, 0, 0.043, 0.363, 0.061, iron)
  }
  box(m, 0, 1.741, 0.194, 0.993, 0.089, 0.043, 0x101514)

  for (let i = 0; i < 6; i++)
    box(
      m,
      -0.42 + i * 0.165,
      1.74,
      0.22,
      0.11,
      0.052,
      0.04,
      i % 3 === 0 ? orange : i % 2 ? ice : 0x232627,
      0.83,
    )
  sign(m, label, 0, 2.12, 0.19, 1.65, 0.295, gold)
  for (const s of [-1, 1]) tube(m, s * 0.32, 0.38, 0.04, 0.08, 0.8, iron)
  return m
}
function chair(g: T.Group, x: number) {
  const seat = group(g, x, 0, -9.6)
  const pad = 0x32353b,
    webbing = 0x885735,
    trim = 0x68706e
  tube(seat, 0, 0.066, 0.329, 0.461, 0.141, iron)
  tube(seat, 0, 0.329, 0.329, 0.235, 0.537, slate)
  for (const h of [0.135, 0.481]) tube(seat, 0, h, 0.329, 0.294, 0.071, trim)
  casing(seat, 0, 0.545, 0.34, 0.947, 0.13, 0.927, iron, 0.033)
  casing(seat, 0, 0.647, 0.368, 0.865, 0.144, 0.876, pad, 0.066)
  casing(seat, 0, 1.129, -0.134, 0.965, 1.27, 0.184, iron, 0.079)
  for (let i = 0; i < 5; i++) casing(seat, 0, 0.792 + i * 0.186, 0.023, 0.772, 0.181, 0.22, pad, 0.076)
  casing(seat, 0, 1.848, -0.106, 0.738, 0.344, 0.239, iron, 0.045)
  casing(seat, 0, 1.848, 0.027, 0.692, 0.289, 0.147, pad, 0.068)
  for (const s of [-1, 1]) {
    const a = group(seat, s * 0.455, 0, 0)
    tube(a, 0, 0.716, 0.726, 0.043, 0.452, trim)
    tube(a, 0, 0.716, 0.08, 0.043, 0.452, trim)
    casing(a, 0, 0.935, 0.418, 0.153, 0.102, 0.99, slate, 0.041)
    casing(a, 0, 0.989, 0.431, 0.132, 0.066, 0.803, 0x674139, 0.026)
    casing(a, 0, 1.192, 0.04, 0.132, 1.093, 0.326, pad, 0.046).rotation.x = -0.066
    box(a, 0, 0.827, 0.892, 0.112, 0.166, 0.031, iron)
    bolt(a, 0, 0.827, 0.918, 0.032)
    tube(a, 0, 1.827, -0.106, 0.039, 0.342, trim)
    casing(a, 0, 1.827, 0.01, 0.111, 0.256, 0.154, iron, 0.042)
    const belt = group(seat, s * 0.239, 1.198, 0.161)
    belt.rotation.z = s * 0.096
    box(belt, 0, 0, 0, 0.085, 0.968, 0.032, webbing)
    for (const h of [-0.312, 0.345]) {
      casing(belt, 0, h, 0.012, 0.124, 0.147, 0.031, trim, 0.008)
      box(belt, 0, h, 0.03, 0.086, 0.093, 0.017, webbing)
    }
    const foot = group(seat, s * 0.188, 0, 0.889)
    box(foot, 0, 0.141, -0.09, 0.076, 0.117, 0.628, iron)
    casing(foot, 0, 0.208, 0, 0.307, 0.041, 0.417, trim, 0.014)
    for (let j = 0; j < 5; j++) box(foot, 0, 0.236, j * 0.082 - 0.16, 0.273, 0.014, 0.026, pad)
  }
}
function cabin(g: T.Group) {
  for (const x of [-2.7, -0.54]) chair(g, x)
  const c = group(g, -1.62, 0, -11)
  for (const s of [-1, 1]) {
    const rib = group(c, s * 1.95, 0, 0)
    box(rib, 0, 2.4, 0.064, 0.276, 5, 0.216, iron)
    box(rib, 0, 2.214, 0.196, 0.178, 4.52, 0.083, slate)
    for (const h of [0.492, 1.174, 1.935, 2.478, 3.181]) bolt(rib, 0, h, 0.248, 0.041)
    box(rib, 0, 1.673, 0.241, 0.084, 1.245, 0.04, 0xffd18e, 1.247)
    for (let i = 0; i < 3; i++) {
      const t = i * 0.093
      cable(
        c,
        0.037,
        i === 1 ? brass : 0x242729,
        [
          [s * 0.524, 0, 0.303 + t],
          [s * 0.694, 1.619, 0.274 + t],
          [s * 1.202, 1.941, 0.217 + t],
          [s * 1.525, 2.406, 0.173 + t],
          [s * 1.465, 3.134, 0.109 + t],
          [s * 1.203, 4.8, 0.046 + t],
        ],
        14,
      )
    }
    box(c, s * 1.753, 3.509, 1.282, 0.156, 0.148, 2.906, iron)
    tube(c, s * 1.333, 3.218, 1.321, 0.107, 2.77, slate).rotation.x = Math.PI / 2
    for (const z of [0.163, 2.676]) compression(c, s * 1.333, 3.218, z, 0.112, false)
  }
  for (const h of [0.408, 2.239, 3.005]) box(c, 0, h, 0.009, 3.6, 0.096, 0.131, iron)
  box(c, 0, 1.329, 0.046, 0.314, 1.834, 0.154, slate)
  for (let i = 0; i < 12; i++)
    box(c, 0, 0.666 + i * 0.114, 0.154, 0.242, 0.067, 0.067, iron).rotation.x = 0.24
  for (const x of [-0.526, 0.526]) {
    box(c, x, 3.102, 2.32, 0.218, 0.204, 1.515, slate)
    box(c, x, 2.99, 2.32, 0.15, 0.044, 1.422, 0xffcd86, 2.427)
  }
}
function bay(g: T.Group, shutter: T.Group, hatch: T.Group) {
  const frame = group(g, 1.1, 0, -3.872)
  for (const s of [-1, 1]) {
    const x = s * 5.045
    box(frame, x, 2.3, 0.063, 0.323, 5.4, 0.298, iron)
    box(frame, x, 2.3, 0.197, 0.173, 5.4, 0.128, slate)
    for (let i = 0; i < 8; i++) bolt(frame, x, 0.45 + i * 0.605, 0.277, 0.047)
    box(frame, x - s * 0.59, 4.074, 0.243, 1.461, 0.202, 0.162, slate).rotation.z = s * 0.74
    box(hatch, s * 1.421, 1.574, 0.181, 0.176, 3.082, 0.182, iron)
    for (const h of [0.352, 1.378, 2.379]) {
      tube(hatch, s * 1.421, h, 0.306, 0.098, 0.308, 0x665d46)
      box(hatch, s * 1.27, h, 0.234, 0.332, 0.123, 0.092, 0x77756c)
      bolt(hatch, s * 1.209, h, 0.288, 0.042)
    }
    const xPort = 3.9 + s * 1.63
    box(shutter, xPort, 1.856, -3.913, 0.128, 3.512, 0.086, iron)
    for (let i = 0; i < 6; i++) bolt(shutter, xPort, 0.345 + 0.54 * i, -3.861, 0.037)
    for (let i = 0; i < 4; i++) {
      const sideway = group(frame, s * (5.446 + i * 0.305), 0, 0.074)
      tube(sideway, 0, 2.477, 0, 0.107 - i * 0.014, 5.231, i === 3 ? brass : iron)
      for (const h of [0.611, 1.529, 3.281]) tube(sideway, 0, h, 0, 0.133 - i * 0.014, 0.094, slate)
    }
  }
  for (const y of [3.39, 4.024, 4.501]) box(frame, 0, y, 0.041, 10.32, 0.116, 0.209, iron)
  for (let i = 0; i < 7; i++) {
    const x = i * 0.21
    cable(frame, 0.024 + (i % 3) * 0.008, i === 4 ? 0x754a34 : 0x181b1e, [
      [-6.391, 4.985, 0.164 + x * 0.14],
      [-4.34, 4.332 + x * 0.116, 0.244 + x * 0.24],
      [-1.992, 4.156 + x * 0.12, 0.196 + x * 0.28],
      [0.28, 4.449 + x * 0.139, 0.143 + x * 0.199],
      [2.023, 4.203 + x * 0.134, 0.211 + x * 0.14],
      [5.991, 4.853, 0.093 + x * 0.16],
    ])
  }
  for (const x of [-0.052, 0.233]) tube(frame, x, 3.721, 0.012, 0.116, 1.541, slate)
  cage(g, -3.322, 3.244, -3.427)
  box(g, -3.322, 3.679, -3.427, 0.053, 0.492, 0.086, slate)
  box(g, -3.322, 3.987, -3.686, 0.066, 0.139, 0.589, slate)
  cage(g, 5.871, 3.144, -3.509, 0x98e7ec)
  box(g, 5.871, 3.652, -3.509, 0.064, 0.634, 0.061, slate)
  box(g, 5.871, 3.982, -3.739, 0.066, 0.129, 0.464, slate)
  cable(g, 0.106, brass, [
    [2.19, 3.114, -3.5],
    [2.19, 3.778, -3.5],
    [2.038, 3.979, -3.5],
    [1.931, 4.451, -3.559],
    [1.451, 4.503, -3.647],
    [-2.413, 4.503, -3.646],
    [-2.662, 4.633, -3.646],
    [-2.714, 5.1, -3.646],
  ])
  for (const y of [0.329, 3.286]) box(shutter, 3.925, y, -3.881, 3.178, 0.12, 0.126, iron)
  box(shutter, 1.042, 2.322, -3.802, 1.164, 0.077, 0.155, iron)
  for (const x of [0.744, 1.27]) tube(shutter, x, 2.925, -3.812, 0.055, 1.201, iron)
}
function arrow(g: T.Group, x: number, z: number, angle: number, c: number) {
  const m = group(g, x, 0.019, z, angle)
  for (const sign of [-1, 1]) box(m, sign * 0.34, 0, 0, 0.96, 0.012, 0.16, c, 0.35).rotation.y = -sign * 0.78
}
export function station(scene: T.Scene, software = false) {
  const fixed = group(scene),
    moving = group(scene),
    tiles: T.Group[] = [],
    bulbs: T.Sprite[] = []
  const add = (x: number, y: number, z: number, text: string, r = 0, w = 3.65, color = mint) => {
    const s = sign(fixed, text, x, y, z, w * 0.68, 0.345, color)
    const base = group(fixed, x, y, z, r)
    box(base, 0, 0, -0.041, w * 0.68 + 0.023, 0.374, 0.071, slate)
    box(base, 0, 0, -0.205, 0.134, 0.186, 0.351, iron)
    s.rotation.y = r
  }
  for (const { x, z } of cells.values()) {
    const root = group(scene, x, 0, z),
      g = group(root)
    tiles.push(root)
    const pit = z === 24 && x < 16 && x >= 0
    const bottom = terrain(x, z)
    box(g, 0, 5.19, 0, 8, 0.35, 8, iron)
    const floor = box(g, 0, bottom - 0.116, 0, 8, 0.22, 8, 0x4f6162)
    if (x === 8 && pit) {
      floor.scale.x = 8.34
      floor.rotation.z = Math.atan(2.35 / 8)
    }
    if (!pit) {
      for (const a of [-1, 1]) {
        box(g, a * 2.85, 0.004, 0, 0.1, 0.012, 8, brass)
        box(g, a * 3.25, 0.006, 0, 0.4, 0.02, 8, slate)
        for (let i = 0; i < 10; i++) box(g, a * 3.25, 0.02, i * 0.8 - 3.7, 0.39, 0.015, 0.11, iron)
      }
    }
    const bridge = x === -32 && z > 0 && z < 40
    if (bridge) {
      for (const side of [-1, 1]) {
        rail(g, 3.634 * side, 0.021, 0, Math.PI / 2, 7.939, false)
        const bend = side * (2.31 + 0.314 * Math.sin(z * 0.39))
        cable(
          g,
          0.055,
          0x161b1f,
          [
            [3.284 * side, 4.631, -4],
            [bend, 3.686, -2],
            [bend - 0.099, 3.423, 0],
            [3.172 * side, 4.217, 2.891],
            [3.284 * side, 4.631, 4],
          ],
          13,
        )
        box(g, 3.614 * side, 3.443, 0, 0.179, 2.631, 0.208, iron)
        box(g, 3.492 * side, 3.423, 0, 0.076, 2.672, 0.311, slate)
        box(g, 2.868 * side, 3.781, 0.011, 1.862, 0.188, 0.273, iron).rotation.z = -side * 0.821
        if (z % 16 === 0) box(g, side * 3.431, 2.572, 0.019, 0.05, 0.391, 0.136, 0xffbc56, 1.761)
      }
      box(g, 0, 4.439, 0, 7.914, 0.196, 0.188, iron)
      box(g, 0, 4.317, 0, 7.914, 0.066, 0.296, slate)
      for (let i = 0; i < 4; i++) box(g, 0, 0.001, i * 2 - 3, 5.679, 0.019, 0.041, slate)
    }
    const fork = (z === 24 && x >= 24) || (x === 32 && z === 16)
    const warm = (Math.abs(x) <= 8 && z <= 8) || z === 48 || bridge
    const bulb = warm ? 0xffbe71 : 0x9bfeff
    if (!fork) box(g, 0, 4.77, 0, 2.38, 0.27, 0.68, slate)
    for (const s of [-1, 1]) {
      if (!fork) box(g, 0, 4.6, 0.15 * s, 2.13, 0.073, 0.105, bulb, 1.38)
      box(g, 2.5 * s, 4.86, 0, 0.14, 0.24, 8, slate)
      tube(g, 2.15 * s, 4.72, 0, 0.106, 8, iron).rotation.x = Math.PI / 2
    }
    if (!fork) bulbs.push(halo(g, 0, 4.42, 0, 5, bulb))
    directions.forEach(({ x: dx, z: dz }, j) => {
      if (occupied(x + dx * 8, z + dz * 8)) return
      if (z === 0 && (x === 0 || x === 8) && j === 0) return
      const m = wall(g, dx * 4, dz * 4, (-j * Math.PI) / 2)
      box(m, 0, pit ? 1 : 2.5, -0.17, 8, pit ? 8 : 5, 0.35, 0x526266)
      box(m, 0, 0.59, 0.023, 8, 1.12, 0.07, 0x23404a)
      box(m, 0, 1.2, 0.061, 8, 0.081, 0.04, brass)
      const hasPort =
        (Math.abs(x) === 32 && z % 16 === 0 && j === (x < 0 ? 3 : 1)) ||
        (z === 40 && j === 2 && x !== 40) ||
        (z === 8 && j === 2) ||
        (x === 16 && j === 1)
      if (hasPort && !fork) port(m)
      else pipes(m)
      for (const a of [-1, 1]) {
        box(m, 3.7 * a, 1.35, 0.17, 0.32, 7.3, 0.32, slate)
        box(m, 3.7 * a, 4.2, 0.71, 0.3, 2, 0.29, iron).rotation.x = 0.86
        if (!fork) box(m, 3.7 * a, 1.79, 0.344, 0.19, 0.56, 0.05, bulb, 0.65)
        for (let i = 0; i < 3; i++)
          box(m, 3.7 * a, 0.48 + i * 0.22, 0.349, 0.32, 0.11, 0.032, brass).rotation.z = 0.26
      }
      if (!fork && !hasPort && (x + z + j * 8) % 24 === 0) {
        cable(
          m,
          0.042,
          slate,
          [
            [-3.598, 4.733, 0.38],
            [-2.348, 3.921, 0.418],
            [-0.41, 3.821, 0.455],
            [1.943, 4.324, 0.313],
            [3.629, 4.716, 0.301],
          ],
          13,
        )
        for (const y of [0.725, 2.473, 3.943]) tube(m, 2.317, y, 0.124, 0.119, 0.132, slate)
        tube(m, 2.317, 2.49, 0.124, 0.087, 5.131, iron)
      }
      if (!hasPort && rand() < 0.48) {
        for (let k = 0; k < 8; k++) box(m, -2.14, k * 0.095 + 1.55, 0.105, 1.1, 0.05, 0.083, slate)
      }
    })
    batch(g)
    const sea = group(root, -x, 0, -z)
    water(sea, x, z)
  }
  box(fixed, 4, 4.36, -4.13, 16, 1.43, 0.34, iron)
  const shutter = group(moving)
  shutter.name = 'Pressure seal'
  panelMesh(shutter, shutterPlate(), iron)
  box(fixed, 9.1, 1.82, -4.13, 5.8, 3.64, 0.34, iron)
  const glass = new T.Mesh(
    new T.CircleGeometry(1.225, 64),
    new T.MeshStandardMaterial({
      transparent: true,
      opacity: 0.105,
      color: 0x9fe5e6,
      roughness: 0.16,
      metalness: 0.22,
      depthWrite: false,
    }),
  )
  glass.position.set(3.9, 1.84, -4.015)
  shutter.add(glass)
  rim(shutter, 3.9, 1.84, -3.9, 1.35)
  ring(shutter, 3.9, 1.84, -3.96, 1.34, 0.235, iron)
  halo(fixed, 3.9, 2, -3.48, 4.1, ice, 0.17)
  add(3.9, 3.7, -3.84, '✚   МЕДБЛОК', 0, 3.18)
  const tongue = relay(moving, 2.19, 1.51, -3.5)
  const hatch = group(shutter, -1.65, 0, -3.89)
  box(hatch, 0, 1.54, 0.02, 3.06, 3.15, 0.22, slate)
  box(hatch, 0, 1.47, 0.15, 2.45, 2.94, 0.18, 0x63767b)
  rim(hatch, 0, 1.57, 0.28, 1.07)
  round(hatch, 0, 1.57, 0.25, 0.99, 0.14, iron)
  wheel(hatch, 0, 1.57, 0.5, 0.5)
  add(-1.65, 3.69, -3.81, 'КАПСУЛА  ↑', 0, 3.8, gold)
  const dark = sign(shutter, 'НЕТ ПИТАНИЯ', -1.65, 2.94, -3.51, 1.734, 0.345, '#ff815e')
  const ready = sign(shutter, 'ГОТОВА', -1.65, 2.94, -3.5, 1.734, 0.345)
  add(-4.573, 2.833, -3.18, '← ЩИТ / МОСТИК', 0.28, 2.79, gold)
  box(fixed, -4.144, 2.831, -3.417, 0.102, 0.136, 0.172, iron)
  add(8.103, 2.509, -3.446, 'НИЖНИЙ ХОД  →', -0.206, 3.71)
  const lock = panel(shutter, 'ШЛЮЗ', 1, -3.64)
  round(lock, 0, 1.24, 0.23, 0.244, 0.092, 0x171a1a)
  ring(lock, 0, 1.24, 0.276, 0.204, 0.023, brass)
  round(lock, 0, 1.24, 0.29, 0.154, 0.086, orange, 0.616)
  round(lock, 0, 1.24, 0.342, 0.115, 0.023, 0xd66a3a, 0.186)
  bay(fixed, shutter, hatch)
  box(fixed, 1.8, -0.16, -7.65, 14, 0.32, 7.4, iron)
  box(fixed, 1.8, 4.76, -7.65, 14, 0.34, 7.4, iron)
  box(fixed, 1.8, 2.37, -11.33, 14, 4.74, 0.28, iron)
  for (const x of [-5, 7.5]) box(fixed, x, 2.37, -7.6, 0.26, 4.74, 7.36, iron)
  cabin(fixed)
  for (let x = -4; x < 7; x += 1.35) box(fixed, x, 2.6, -11.13, 0.085, 4.27, 0.1, slate)
  round(fixed, 3.9, 1.9, -11, 1.8, 0.26, 0x328096, 1.3)
  rim(fixed, 3.9, 1.9, -10.88, 1.8)
  halo(fixed, 3.9, 2, -8, 6, ice, 0.55)
  add(-1.65, 2.7, -10.9, 'АВАРИЙНОЕ ВСПЛЫТИЕ', 0, 4.5, gold)
  add(4, 4.141, -10.85, '03   /   БАРОКАМЕРА', 0, 4)
  const fuse = panel(fixed, 'ЗАПАСНОЙ', -32, -3.63)
  const spare = group(moving, -32, 1.24, -3.27)
  spare.name = 'Fuse'
  tube(spare, 0, 0, 0, 0.104, 0.68, 0xffed96, 1.4)
  for (const s of [-1, 1]) tube(spare, 0, s * 0.29, 0, 0.127, 0.13, brass)
  for (let i = 0; i < 5; i++) tube(spare, 0, 0.076 * i - 0.15, 0, 0.108, 0.022, 0xd18c26)
  batch(spare)
  add(-35.6, 2.3, 1.5, '←  ГЕНЕРАТОР', Math.PI / 2, 4.3, gold)
  add(-35.61, 2.15, 31, '←  МАШИННЫЙ', Math.PI / 2, 4, gold)
  add(-32, 2.2, 43.6, 'ГЕНЕРАТОР  ←', Math.PI, 4, gold)
  add(-1, 2.55, 36.4, 'МОСТИК  ←     /     →  НИЖНИЙ', 0, 5.8)
  const gauges = [-1, 1].map((s) => {
    const x = s * 2.03
    box(fixed, x, 1.54, 50.77, 0.41, 2.52, 0.1, slate)
    add(x, 3.21, 50.7, s > 0 ? 'МОСТИК' : 'НИЖНИЙ', Math.PI, 1.73, gold)
    for (let i = 0; i < 15; i++) {
      const w = i % 5 === 0 ? 0.077 : 0.039
      box(fixed, x - 0.126, 0.42 + i * 0.151, 50.688, w, 0.022, 0.026, ivory, 0.23)
    }
    for (const side of [-1, 1]) {
      tube(fixed, x + 0.223 * side, 1.571, 50.726, 0.043, 2.58, iron)
      for (const h of [0.31, 1.346, 2.821]) tube(fixed, x + 0.223 * side, h, 50.726, 0.062, 0.059, brass)
    }
    return box(moving, x, 1, 50.66, 0.135, 1, 0.084, ice, 0.76)
  })
  const gen = panel(fixed, 'ГЕНЕРАТОР', 0, 51.58, Math.PI)
  for (const s of [-1, 1]) {
    const c = group(gen, 2.03 * s, 0, 0)
    tube(c, 0, 1.49, 0, 0.67, 3, iron)
    for (let i = 0; i < 9; i++) tube(c, 0, 0.3 + i * 0.3, 0, 0.73, 0.11, i === 4 ? brass : slate)
    tube(c, 0, 3.84, 0, 0.34, 2, brass)
    compression(c, 0, 3.319, 0, 0.302, true).rotation.x = 0.5 * Math.PI
    cable(gen, 0.067, slate, [
      [s * 2.03, 1.137, 0.472],
      [s * 1.221, 0.742, 0.453],
      [s * 1.024, 0.786, 0.391],
      [s * 0.843, 0.965, 0.281],
      [s * 0.58, 1.182, 0.016],
    ])
    for (let i = 0; i < 3; i++) {
      cable(
        gen,
        0.035,
        0x151b1c,
        [
          [s * 2.12, 2.777, 0.238],
          [s * 1.165, 2.113, 0.22 + i * 0.035],
          [s * 0.449, 2.114, 0.033],
          [s * 0.203, 1.99, 0.013],
        ],
        10,
      )
    }
  }
  for (const panel of [fuse, gen]) {
    casing(panel, 0, 1.25, 0.211, 0.452, 0.847, 0.085, 0x252326)
    for (const s of [-1, 1]) {
      box(panel, s * 0.169, 1.25, 0.274, 0.041, 0.687, 0.047, brass)
      for (const h of [1.01, 1.52]) {
        bolt(panel, s * 0.169, h, 0.303, 0.019)
      }
      tube(panel, 0, 1.24 + s * 0.318, 0.34, 0.141, 0.064, iron)
      tube(panel, 0, 1.24 + s * 0.377, 0.34, 0.097, 0.062, brass)
    }
  }
  add(0, 3.924, 51.028, '03    /    МАШИННЫЙ ЗАЛ', Math.PI, 4.311)
  add(16, 2.43, 43.47, '→  МАШИННЫЙ ЗАЛ', Math.PI, 5, gold)
  add(19.6, 2.23, 39, '←  КАПСУЛА', -Math.PI / 2, 3.76)
  add(15.96, 2.36, -3.5, '←  КАПСУЛА', 0, 4)
  add(19.55, 2.34, 5, '←  НИЖНИЙ ХОД', -Math.PI / 2, 4.33)
  add(12.44, 2.13, 17, '↑  К ВОЗДУХУ', Math.PI / 2, 3.4, gold)
  add(12.38, 2.26, 31, 'К ВОЗДУХУ  →', Math.PI / 2, 3.6, gold)
  add(7.6, 2.43, 20.45, 'ГЛУБИНА   /   ВЫХОД  →', 0, 5.2, gold)
  add(7.6, 1.25, 27.56, '←  ВЫХОД   /   ВВЕРХ', Math.PI, 5.2, gold)
  for (const z of [20.46, 27.54]) {
    for (let i = 0; i < 5; i++) {
      const x = i * 2
      const a = group(fixed, x, terrain(x, 24) + 1.2, z)
      for (const s of [-1, 1])
        box(a, 0, s * 0.148, 0, 0.46, 0.085, 0.09, 0xffc04b, 1.42).rotation.z = -s * 0.78
    }
  }
  add(-3.48, 1.07, 24, 'ГЛУБИНА  •  4 М', Math.PI / 2, 4.28, '#ff8059')
  add(19.509, 2.697, 13.892, '← КАПСУЛА', -Math.PI / 2, 3.09)
  add(25.02, 2.382, 20.38, '✚  ВЕНТИЛЬ  →', 0, 3.22)
  const forkTongue = relay(moving, 34.745, 1.91, 20.21)
  for (let z = 0; z < 20; z += 4)
    tube(fixed, 35.64, 1.83, z - 2, 0.135, 4, brass, 0.035).rotation.x = Math.PI / 2
  const valve = group(moving, 32, 1.33, -3.23)
  tube(fixed, 32, 2.5, -3.59, 0.34, 5, iron)
  for (const h of [0.366, 2.173, 3.56])
    compression(fixed, 32, h, -3.59, 0.329, true).rotation.x = h < 1 ? -Math.PI / 2 : Math.PI / 2
  const rig = group(fixed, 32, -0.02, -3.676)
  for (const side of [-1, 1]) {
    tube(rig, side * 0.751, 2.479, 0, 0.059, 5.088, brass)
    cable(rig, 0.126, iron, [
      [0, 1.556, 0.056],
      [0.899 * side, 1.556, 0.029],
      [1.176 * side, 1.701, 0.028],
      [1.226 * side, 2.144, 0.023],
      [1.226 * side, 5.164, 0.02],
    ])
    compression(rig, side * 0.618, 1.554, 0.073, 0.136, true).rotation.y = (-side * Math.PI) / 2
    for (const h of [0.676, 2.081]) {
      box(rig, side * 0.973, h, -0.093, 1.077, 0.156, 0.159, slate)
      bolt(rig, side * 0.843, h, 0.019, 0.035)
      bolt(rig, side * 1.428, h, 0.019, 0.035)
    }
    box(rig, side * 1.63, 2.472, -0.06, 0.21, 5.122, 0.205, iron)
    for (const h of [0.58, 1.844, 2.521]) {
      tube(rig, side * 0.751, h, 0, 0.091, 0.111, slate)
    }
    box(rig, side * 1.633, 1.646, 0.062, 0.107, 0.788, 0.023, 0xffac45, 0.842)
  }
  const turn = wheel(valve, 0, 0, 0.18, 0.51)
  add(32, 2.85, -3.16, '✚  ДАВЛЕНИЕ', 0, 3.75)
  const switches = controls(fixed, moving)
  for (let i = 0; i < 3; i++) {
    const m = group(fixed, 38 + i * 2, 0, 43.12)
    tube(m, 0, 2.4, 0, 0.73, 5, slate)
    for (let j = 0; j < 6; j++) tube(m, 0, j * 0.72, 0, 0.81, 0.19, brass)
  }
  const lit = group(moving)
  for (const [x, z, r] of [
    [-18, 0, Math.PI / 2],
    [-32, 11, 0],
    [-32, 28, 0],
    [-21, 40, Math.PI / 2],
    [9, 40, Math.PI / 2],
    [16, 34, 0],
    [16, 14, 0],
    [12, 0, Math.PI / 2],
  ]) {
    arrow(lit, x, z, r, ice)
  }
  partition(fixed, software ? 2.8 : 8)
  batch(shutter)
  const updateView = software ? stationVisibility([fixed, ...tiles]) : undefined
  return (g: Game, camera: T.PerspectiveCamera) => {
    updateView?.(camera)
    gauges.forEach((gauge, i) => {
      const h = 0.11 + 2.25 * (i === 0 ? 1 - g.cycle : g.cycle)
      gauge.position.y = 0.36 + h / 2
      gauge.scale.y = h
    })
    shutter.position.y = 3.72 * Math.min(1, g.crossing * 5)
    dark.visible = !g.power
    ready.visible = g.power && !g.gate
    lit.visible = g.power
    spare.visible = g.power || !g.fuse
    if (g.power) spare.position.set(0, 1.24, 51.22)
    else spare.position.set(-32, 1.24, -3.27)
    switches(g)
    tongue.rotation.z = forkTongue.rotation.z = Math.sin(g.time * 52) * g.tongue * 0.98
    turn.rotation.z = -g.pressure * tau * 3
    for (const tile of tiles) tile.visible = Math.hypot(tile.position.x - g.p.x, tile.position.z - g.p.z) < 31
    for (const bulb of bulbs)
      bulb.material.opacity = !g.power && g.time >= 2.62 && g.time < 5 ? 0.02 : g.power ? 0.46 : 0.28
  }
}
