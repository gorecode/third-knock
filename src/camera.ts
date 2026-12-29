import { Vector3, type PerspectiveCamera } from 'three'
import { type Game, terrain, fits, clamp, clear } from './game.ts'

export function shoulderView(g: Game, camera: PerspectiveCamera) {
  const { p, yaw, pitch, time } = g
  const forward = new Vector3(Math.sin(yaw), 0, -Math.cos(yaw))
  const side = new Vector3(-forward.z, 0, forward.x)
  const y = g.inside ? 0 : terrain(p.x, p.z)
  const anchor = new Vector3(p.x, y + 1.63, p.z)
  const length = g.inside ? 1.2 : 1.49
  const roll = Math.cos(g.stride * Math.PI)
  const wave = g.walking ? 0.012 * roll * (g.running ? 1 : 0.4) : 0
  const shoulder = g.inside ? 0 : 0.842 + wave
  const pos = camera.position
  pos.copy(anchor)
  function travel(offset: number) {
    const dx = (side.x * offset - forward.x * length) / 48
    const dz = (side.z * offset - forward.z * length) / 48
    for (let i = 1; i <= 48; i++) {
      const x = p.x + dx * i,
        z = p.z + dz * i
      if (!(g.inside ? z < -4.28 && z > -10.73 && x > -4.52 && x < 5 : fits(x, z, 0.245))) return (i - 1) / 48
    }
    return 1
  }
  let offset = shoulder
  let amount = travel(offset)
  if (!g.inside && amount < 0.73) {
    const other = travel(-shoulder)
    if (other > amount + 0.16) {
      const blend = clamp((other - amount - 0.16) / 0.38)
      const shift = shoulder * (1 - 2 * blend)
      const moved = travel(shift)
      if (moved >= amount) {
        offset = shift
        amount = moved
      }
    }
  }
  const wallDistance = amount
  if (!g.inside && g.power && amount > 0.48) {
    const dx = g.beast.x - p.x,
      dz = g.beast.z - p.z
    const behind = -(forward.x * dx + forward.z * dz)
    if (behind > 0 && clear(p, g.beast)) {
      const range = Math.hypot(
        dx + forward.x * length * amount - side.x * offset * amount,
        dz + forward.z * length * amount - side.z * offset * amount,
      )
      const threat = clamp((3.16 - range) / 2.1) * clamp(behind / 1.75)
      amount *= 1 - 0.5 * threat
    }
  }
  pos.addScaledVector(side, offset * amount).addScaledVector(forward, -length * amount)
  const close = g.inside
    ? 0
    : Math.max(1 - clamp((wallDistance - 0.36) / 0.39), Math.min(0.214, (wallDistance - amount) * 0.597))
  const pulse = g.brace > 1.06 ? Math.exp(-(g.brace - 1.06) * 11) * Math.sin((g.brace - 1.06) * 52) : 0
  pos.y +=
    Math.sin(pitch) * length * amount +
    Math.sin(time * 2.35) * 0.008 +
    Math.abs(wave) +
    close * 0.66 -
    (g.inside || g.wet ? 0 : 0.146 * (1 - close)) +
    0.018 * pulse
  if (g.wet) pos.y = Math.min(pos.y, y + g.water - 0.14)
  const down = Math.atan2(pos.y - anchor.y - 0.09, Math.max(0.01, length * amount))
  const tilt = g.inside ? pitch : clamp(pitch + (wallDistance - amount) * 0.346, down - 0.317, down + 0.315)
  camera.rotation.set(-tilt + 0.009 * pulse, -yaw, wave * 0.32, 'YXZ')
  if (g.phase === 'ascent' || g.phase === 'end') {
    pos.set(-1.65, 1.56 + Math.sin(g.age * 22) * 0.023, -5.61 - 0.09 * g.age)
    camera.lookAt(-1.62, 1.24, -9.6)
  }
  return anchor
}
