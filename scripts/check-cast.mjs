import { ok, strictEqual } from 'node:assert'
import { castNames } from '../src/cast.ts'

export function checkCast(file) {
  strictEqual(file.toString('ascii', 0, 4), 'glTF', 'Invalid cast header')
  strictEqual(file.readUInt32LE(4), 2)
  strictEqual(file.readUInt32LE(8), file.length)
  strictEqual(file.toString('ascii', 16, 20), 'JSON')
  const end = 20 + file.readUInt32LE(12)
  const data = JSON.parse(file.toString('utf8', 20, end))
  strictEqual(file.toString('ascii', end + 4, end + 8), 'BIN\0')
  strictEqual(end + 8 + file.readUInt32LE(end), file.length)
  strictEqual(data.buffers.length, 1)
  ok(data.images?.length >= 3, 'Missing packed textures')
  for (const entry of [...data.buffers, ...data.images]) ok(!('uri' in entry), 'External asset')
  for (const image of data.images)
    ok(
      data.bufferViews[image.bufferView] && ['image/jpeg', 'image/png'].includes(image.mimeType),
      'Unpacked texture',
    )
  for (const name of castNames) {
    const node = data.nodes.find((n) => n.name === name)
    for (const key of ['translation', 'rotation', 'scale', 'matrix'])
      ok(node && !(key in node), 'Unexpected rest transform ' + name)
    const primitives = data.meshes[node?.mesh]?.primitives
    ok(primitives?.length === 1, 'Missing mesh ' + name)
    const primitive = primitives[0]
    for (const key of ['NORMAL', 'POSITION', 'TEXCOORD_0', 'COLOR_0'])
      ok(data.accessors[primitive.attributes[key]]?.count > 0, 'Missing attribute ' + key)
    const material = data.materials[primitive.material]
    ok(
      material.normalTexture &&
        material.pbrMetallicRoughness.baseColorTexture &&
        material.pbrMetallicRoughness.metallicRoughnessTexture,
      'Incomplete surface',
    )
  }
}
