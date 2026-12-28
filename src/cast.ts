import { u, edgeLight } from './material.ts'
import { Mesh, MeshStandardMaterial, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export type Part = (name: string, parent: Object3D) => Mesh
export const castNames = ['D', 'M', 'B'].flatMap((prefix) => [
  prefix + 'Body',
  ...(prefix === 'B' ? [] : [prefix + 'Head']),
  ...['L', 'R'].flatMap((side) =>
    ['Arm', 'Fore', 'Shin', ...(prefix === 'B' ? ['Claw'] : ['Hand', 'Thigh', 'Boot'])].map(
      (part) => prefix + part + side,
    ),
  ),
])

export function parts(source: Object3D): Part {
  const meshes = new Map<string, Mesh>()
  const shell = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  for (const name of castNames) {
    const original = source.getObjectByName(name)
    if (!(original instanceof Mesh)) throw new Error('В модели нет детали ' + name)
    original.castShadow = original.receiveShadow = true
    for (const map of [original.material.map, original.material.normalMap, original.material.roughnessMap]) {
      if (map) map.anisotropy = 4
    }
    if (original.material instanceof MeshStandardMaterial) {
      if (name.startsWith('B')) {
        const shared = original.material
        let mat = shell.get(shared)
        if (!mat) {
          mat = shared.clone()
          Object.assign((mat as MeshStandardMaterial & { defines: object }).defines, { CHITIN: 1 })
          shell.set(shared, mat)
        }
        original.material = mat
      }
      const surface: MeshStandardMaterial = original.material
      surface.onBeforeCompile = (program) => {
        program.uniforms.rimFlux = u.rimFlux
        program.uniforms.rimLight = u.rimLight
        program.fragmentShader =
          edgeLight +
          program.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          vec3 toEye=vViewPosition*mat3(viewMatrix);
          #ifdef CHITIN
          outgoingLight=shellFinish(outgoingLight,normal,vViewPosition,diffuseColor.rgb);
          #endif
          outgoingLight+=backScatter(cameraPosition-toEye,normal*mat3(viewMatrix),normalize(toEye),roughnessFactor);
          #include <opaque_fragment>
        `,
          )
      }
    }
    meshes.set(name, original)
  }
  return (name, parent) => {
    const mesh = meshes.get(name)?.clone(false)
    if (!mesh) throw new Error('Неизвестная деталь ' + name)
    parent.add(mesh)
    return mesh
  }
}
export async function loadCast() {
  const gltf = await new GLTFLoader().loadAsync('./cast.glb')
  return parts(gltf.scene)
}
