import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Mesh, Group, BoxGeometry } from 'three'
import { stationVisibility } from '../src/sight.ts'

test('solid corridor walls hide entire batches but leave partial openings in view', () => {
  const group = new Group()
  const camera = new PerspectiveCamera(65, 16 / 9, 0.045, 41)
  function panel(x, z, size = 1) {
    const mesh = new Mesh(new BoxGeometry(size, 2, size))
    mesh.position.set(x, 1, z)
    group.add(mesh)
    return mesh
  }
  const corner = panel(24, 23)
  const passage = panel(16, 25)
  const edge = panel(20, 19, 3)
  const behind = panel(16, 6)
  const update = stationVisibility([group])
  const move = (x, z, tx, tz) => {
    camera.position.set(x, 1.5, z)
    camera.lookAt(tx, 1.5, tz)
    update(camera)
  }
  move(18, 13, 22, 22)
  assert.equal(corner.visible, false)
  assert.equal(passage.visible, true)
  assert.equal(edge.visible, true)
  assert.equal(behind.visible, false)
  move(24, 25, 24, 23)
  assert.equal(corner.visible, true)
  move(16, 21, 16, 6)
  assert.equal(behind.visible, true)
  move(19.77, 21, 16, 6)
  assert.equal(behind.visible, true)
  assert.equal(corner.visible, false)
})

test('the glass and hatch are not occluders, clearing the view restores a prior cull', () => {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.045, 41)
  const cabin = new Mesh(new BoxGeometry(2, 2, 2))
  cabin.position.set(1, 1, -7)
  const update = stationVisibility([cabin])
  camera.position.set(1, 1.5, 2)
  camera.lookAt(1, 1, 6)
  update(camera)
  assert.equal(cabin.visible, false)
  camera.lookAt(1, 1, -7)
  update(camera)
  assert.equal(cabin.visible, true)
})
