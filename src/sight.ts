import { Box3, Frustum, Matrix4, Mesh, type Object3D, type PerspectiveCamera } from 'three'
import { cells, directions, occupied } from './game.ts'

const walls = [...cells.values()].flatMap(({ x, z }) =>
  directions.flatMap((d) => {
    if (occupied(x + d.x * 8, z + d.z * 8) || (z === 0 && (x === 0 || x === 8) && d.z === -1)) return []
    const axis = d.x ? ('x' as const) : ('z' as const)
    const side = d.x ? ('z' as const) : ('x' as const)
    const sign = d.x || d.z
    const center = d.x ? z : x
    return [{ axis, side, sign, plane: (d.x ? x : z) + 4 * sign, lo: center - 4, hi: center + 4 }]
  }),
)

export function stationVisibility(groups: Object3D[]) {
  const batches: { mesh: Mesh; box: Box3 }[] = []
  for (const group of groups) {
    group.updateWorldMatrix(true, true)
    group.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return
      const box = new Box3().setFromObject(mesh)
      // Water and the mirrored eye share the same horizontal footprint.
      box.min.y = -7
      box.max.y = 10
      batches.push({ mesh, box })
    })
  }
  const clip = new Matrix4(),
    frustum = new Frustum()
  return (camera: PerspectiveCamera) => {
    camera.updateMatrixWorld()
    const eye = camera.position
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const barriers = walls.filter((w) => (w.plane - eye[w.axis]) * w.sign > 0.04)
    for (const { mesh, box } of batches) {
      mesh.visible = frustum.intersectsBox(box)
      if (!mesh.visible) continue
      for (const { axis, side, sign, plane, lo, hi } of barriers) {
        const a = (sign === 1 ? box.min : box.max)[axis]
        if ((a - plane) * sign < 0.03) continue
        const b = (sign === 1 ? box.max : box.min)[axis]
        const near = (plane - eye[axis]) / (a - eye[axis])
        const far = (plane - eye[axis]) / (b - eye[axis])
        const left = box.min[side] - eye[side],
          right = box.max[side] - eye[side]
        if (
          eye[side] + Math.min(left * near, left * far) > lo &&
          eye[side] + Math.max(right * near, right * far) < hi
        ) {
          mesh.visible = false
          break
        }
      }
    }
  }
}
