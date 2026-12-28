import { Group, Vector3 } from 'three'
import { clamp, type Game } from './game.ts'

type PumpState = Pick<Game, 'time' | 'pump' | 'pumpToggleTime'>

const pumpMounts = {
  console: { x: 27.038, z: 27.408, yaw: Math.PI + 0.41 },
  switch: { x: 3.537, z: 47.018, yaw: -Math.PI / 2 },
}
export type PumpSite = keyof typeof pumpMounts
const scale = 0.8
const height = 0.4
export const hinge = new Vector3(0.09, 1.21, 0.32)
export const armLength = 0.315

export function pumpBase(site: PumpSite) {
  const { x, z, yaw } = pumpMounts[site]
  const frame = new Group()
  frame.scale.setScalar(scale)
  frame.position.set(x, height, z)
  frame.rotation.y = yaw
  return frame
}

export function pumpTilt(g: PumpState) {
  const phase = clamp((g.time - g.pumpToggleTime - 0.26) / 0.41)
  const travel = phase * phase * (3 - 2 * phase)
  return (g.pump ? -1 : 1) * (travel - 0.5) * 1.35
}

export function pumpGrip(g: PumpState, site: PumpSite) {
  const { x, z, yaw } = pumpMounts[site]
  const angle = pumpTilt(g)
  const reach = hinge.z + armLength * Math.cos(angle)
  return new Vector3(
    x + scale * (Math.sin(yaw) * reach + Math.cos(yaw) * hinge.x),
    height + scale * (hinge.y - Math.sin(angle) * armLength),
    z + scale * (Math.cos(yaw) * reach - Math.sin(yaw) * hinge.x),
  )
}
