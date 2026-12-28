import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { parts, castNames } from '../src/cast.ts'
import { checkCast } from '../scripts/check-cast.mjs'

test('rig requires a complete mesh set and clones allow independent articulated limbs', () => {
  const source = new Group()
  assert.throws(() => parts(source), /DBody/)
  for (const name of castNames) {
    const mesh = new Mesh()
    mesh.name = name
    source.add(mesh)
  }
  const instantiate = parts(source)
  const body = new Group()
  const a = instantiate('BClawR', body),
    b = instantiate('BClawR', body)
  a.scale.y = 0.25
  assert.equal(b.scale.y, 1)
  assert.equal(a.geometry, b.geometry)
  assert.ok(a.receiveShadow && a.castShadow && body.children.length === 2)
  assert.throws(() => instantiate('Unknown', body), /Unknown/)
})

test('model ships with local PBR maps, normals, UVs and identity rest pose, external resources rejected', () => {
  const file = readFileSync('art/cast.glb')
  checkCast(file)
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length))
  assert.equal(json.nodes.length, 37)
  function alter(edit) {
    const changed = structuredClone(json)
    edit(changed)
    const raw = Buffer.from(JSON.stringify(changed))
    const padded = Buffer.alloc(Math.ceil(raw.length / 4) * 4, 32)
    raw.copy(padded)
    const f = Buffer.concat([file.subarray(0, 20), padded, file.subarray(20 + length)])
    f.writeUInt32LE(f.length, 8)
    f.writeUInt32LE(padded.length, 12)
    return f
  }
  assert.throws(
    () =>
      checkCast(
        alter((data) => {
          data.images[0].uri = 'file.png'
        }),
      ),
    /External asset/,
  )
  assert.throws(
    () =>
      checkCast(
        alter((data) => {
          data.nodes[0].scale = [2, 2, 2]
        }),
      ),
    /rest transform/,
  )
  assert.throws(
    () =>
      checkCast(
        alter((data) => {
          delete data.meshes[0].primitives[0].attributes.NORMAL
        }),
      ),
    /Missing attribute/,
  )
  assert.throws(
    () =>
      checkCast(
        alter((data) => {
          delete data.materials[0].normalTexture
        }),
      ),
    /Incomplete surface/,
  )
})
test('the near-camera fade and shell response are confined to the hunter even with one shared atlas', () => {
  const source = new Group()
  const common = new MeshStandardMaterial()
  for (const name of castNames) {
    const part = new Mesh(undefined, common)
    part.name = name
    source.add(part)
  }
  const spawn = parts(source)
  const host = new Group()
  const shell = spawn('BBody', host).material
  const tank = spawn('DBody', host).material
  assert.notEqual(shell, tank)
  assert.equal(shell.defines.CHITIN, 1)
  assert.equal(spawn('BClawR', host).material, shell)
  assert.equal(tank.defines.CHITIN, undefined)
  assert.equal(spawn('MHead', host).material.defines.CHITIN, undefined)
})
