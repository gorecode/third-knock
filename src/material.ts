import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, mix } from './game.ts'

export { water } from './water.ts'
export const V = T.Vector3
export const group = (parent: T.Object3D, x = 0, y = 0, z = 0, rotation = 0) => {
  const g = new T.Group()
  g.position.set(x, y, z)
  g.rotation.y = rotation
  parent.add(g)
  return g
}
export function texture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  paint(a.getContext('2d') as CanvasRenderingContext2D)
  const t = new T.CanvasTexture(a)
  t.colorSpace = T.SRGBColorSpace
  return t
}
let seed = 2601
export const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
function wornEnamel() {
  const size = 512,
    count = size * size,
    mask = size - 1
  const patina = new Float32Array(count),
    scratches = new Float32Array(count)
  let state = 72
  const noise = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const layer = (w: number, h: number, amount: number, destination: Float32Array) => {
    const map = Float32Array.from({ length: w * h }, noise)
    const at = (x: number, y: number) => map[(x % w) + (y % h) * w]
    for (let i = 0; i < count; i++) {
      const x = ((i & mask) * w) / size,
        y = ((i >> 9) * h) / size
      const x0 = Math.floor(x),
        y0 = Math.floor(y),
        fx = x - x0,
        fy = y - y0
      destination[i] +=
        amount *
        (mix(mix(at(x0, y0), at(x0 + 1, y0), fx), mix(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy) - 0.5)
    }
  }
  for (let n = 4; n <= size; n *= 2) layer(n, n, 0.28 / (n / 4) ** 0.23, patina)
  layer(128, 4, 0.24, scratches)
  layer(256, 8, 0.14, scratches)
  layer(512, 512, 0.18, scratches)
  for (let i = 0; i < 1300; i++) {
    const x = Math.floor(noise() * size),
      y = Math.floor(noise() * size),
      l = 2 + noise() ** 5 * 81
    for (let j = 0; j < l; j++) scratches[x + ((y - j) & mask) * size] += (0.2 - noise()) * (1 - j / l) * 0.5
  }
  const corrosion = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const c = clamp((patina[i] - scratches[i] * 0.32 - 0.12) * 22)
    corrosion[i] = c
    patina[i] += scratches[i] * 0.78 - c * 0.2
  }
  const data = new Uint8ClampedArray(count * 4)
  for (let i = 0; i < count; i++) {
    const x = i & mask,
      r = i - x
    data[i * 4] = (patina[i] + 0.5) * 255
    data[i * 4 + 1] = corrosion[i] * 255
    data[i * 4 + 2] = 128 + 310 * (patina[r + ((x - 1) & mask)] - patina[r + ((x + 1) & mask)])
    data[i * 4 + 3] = 128 + 310 * (patina[(i - size + count) % count] - patina[(i + size) % count])
  }
  const texture = new T.DataTexture(new Uint8Array(data.buffer), size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export const edgeLight = `uniform vec3 rimLight;
uniform float rimFlux;
#ifdef CHITIN
vec3 shellFinish(vec3 light, vec3 normalView, vec3 eye, vec3 pigment) {
  float d=length(eye);
  #ifndef SOLID
  float mask=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(mask>smoothstep(.72,1.21,d)) discard;
  #endif
  float grazing=1.-abs(dot(normalView,eye/max(.001,d)));
  float sheen=mix(.42,.93,smoothstep(.48,.97,grazing));
  float peak=max(light.r,max(light.g,light.b));
  float veil=smoothstep(.04,.27,pigment.r-pigment.b);
  vec3 membranes=rimFlux*veil*(.258+.75*grazing)*vec3(.188,.143,.112);
  return membranes+light*(1.21*sheen/(1.+(2.88-1.55*sheen)*peak));
}
#endif
vec3 backScatter(vec3 p, vec3 N, vec3 eye, float rough){
  vec3 l=rimLight-p;
  float r=dot(l,l);
  vec3 wi=l*inversesqrt(max(r,.01));
  float facing=max(.0,dot(N,eye));
  float back=smoothstep(.03,.78,dot(wi,-eye));
  float edge=pow(1.-facing,3.8)*smoothstep(-.4,.48,dot(N,wi));
  float coat=(1.34-rough)*edge;
  #ifdef CHITIN
  coat*=1.54-.68*smoothstep(.42,.91,N.y);
  #endif
  float glancing=smoothstep(.22,.88,1.-facing);
  return vec3(.68,1.,.89)*rimFlux*back*coat*mix(1.05,2.77,glancing)/(1.+.204*r);
}
`

export const u = {
  rimLight: { value: new V() },
  rimFlux: { value: 0 },
  time: { value: 0 },
  cycle: { value: 0 },
  power: { value: 0 },
  light: { value: 1 },
  under: { value: 0 },
  enamel: { value: wornEnamel() },
  focus: { value: new V() },
  diver: { value: new V() },
  enemy: { value: new V() },
}

const surface = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.48, roughness: 0.36 })
surface.onBeforeCompile = (program) => {
  Object.assign(program.uniforms, u)
  program.vertexShader =
    `
    attribute float lit;
    varying float lamp;
    varying vec3 panelPosition;
    varying vec2 panelUV;
    ` +
    program.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    panelPosition=(modelMatrix*vec4(transformed,1.)).xyz;
    panelUV=uv;
    lamp=lit;
    `,
    )
  program.fragmentShader =
    `
    uniform sampler2D enamel;
    uniform vec3 diver,enemy;
    uniform float time,light,under;
    varying float lamp;
    varying vec3 panelPosition;
    varying vec2 panelUV;
    ` +
    program.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `
    vec3 wp=panelPosition;
    vec3 wn=inverseTransformDirection(normal,viewMatrix);
    vec3 axis=abs(wn);
    bool top=axis.y>max(axis.x,axis.z);
    bool across=axis.x>axis.z;
    vec2 grid=top ? wp.xz : vec2(across ? wp.z:wp.x, wp.y);
    vec4 chip=texture2D(enamel,grid*0.49);
    vec4 micro=texture2D(enamel,grid*1.63+vec2(.13,.25));
    vec4 stains=texture2D(enamel,grid*vec2(.16,.091));
    vec4 trail=texture2D(enamel,grid*vec2(.82,.046)+vec2(.04*stains.r,0.));
    float streak=top?0.:smoothstep(.48,.81,trail.r*trail.r+.37*stains.r)*smoothstep(.73,1.,1.-abs(wn.y));
    vec2 edge=min(panelUV,1.-panelUV)/max(vec2(.0001),fwidth(panelUV));
    float seam=(1.-smoothstep(0.,2.8,min(edge.x,edge.y)))*step(.79,micro.r+chip.r*.61);
    float rust=clamp(chip.g*(.5+stains.r)+.35*micro.g+.4*seam+.64*streak,0.,1.);
    vec2 pits=(chip.ba-.5)*.51+(micro.ba-.5)*.28;
    vec3 bump=top ? vec3(pits.x,0.,pits.y) : (across ? vec3(0.,pits.y,pits.x):vec3(pits,0.));
    normal=normalize(normal+mat3(viewMatrix)*bump);
    vec3 paint=diffuseColor.rgb;
    float steel=1.-smoothstep(.06,.31,max(abs(paint.r-paint.g),abs(paint.r-paint.b)));
    float bare=smoothstep(.04,.52,max(paint.r,paint.b))*steel;
    float tide=1.-smoothstep(.15,.55,wp.y);
    roughnessFactor=clamp(.19+.26*chip.r+.28*rust-.13*stains.r-.13*streak-.093*tide+.1*(1.-steel),.13,.77);
    metalnessFactor=mix(.18+bare*.53,.055,rust);
    float dirt=.32+.63*chip.r+.48*stains.r+.17*micro.r;
    vec3 worn=mix(paint,vec3(.29,.295,.25),seam*.47);
    diffuseColor.rgb=mix(worn,vec3(.17,.043,.009),rust*.85)*dirt*(1.-tide*.32);
    totalEmissiveRadiance=paint*lamp*mix(.08,1.,light);
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
    vec2 causticUV=wp.xz*.08+wp.y*.07;
    float crest=texture2D(enamel,causticUV+vec2(time*.013,0.)).r
               -texture2D(enamel,causticUV.yx-vec2(time*.026,0.)).r;
    float band=1.-smoothstep(.008,.11,abs(crest));
    outgoingLight+=band*vec3(.011,.026,.021)*light*(under+.68*smoothstep(3.,4.7,wp.y));
    if(wn.y>.5 && wp.y<.08){
      vec2 s=wp.xz-diver.xz,e=wp.xz-enemy.xz;
      outgoingLight*=1.-max(.8*exp(-dot(s,s)*5.),.75*exp(-dot(e,e)*.9));
    }
    #include <opaque_fragment>
    `,
      )
}

function paint(g: T.BufferGeometry, color: number, glow: number) {
  const rgb = new Float32Array(g.attributes.position.count * 3)
  const c = new T.Color(color)
  for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
  g.setAttribute('color', new T.BufferAttribute(rgb, 3))
  g.setAttribute('lit', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(glow), 1))
  return g
}
function panel(g: T.Object3D, geometry: T.BufferGeometry) {
  const m = new T.Mesh(geometry, surface)
  m.castShadow = m.receiveShadow = true
  g.add(m)
  return m
}
export function panelMesh(parent: T.Object3D, geometry: T.BufferGeometry, color: number, glow = 0) {
  return panel(parent, paint(geometry, color, glow))
}
const cache = new Map<string, T.BufferGeometry>()
function mesh(
  parent: T.Object3D,
  kind: string,
  base: () => T.BufferGeometry,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  glow = 0,
) {
  const k = [kind, color, glow].join(':')
  if (!cache.has(k)) cache.set(k, paint(base(), color, glow))
  const m = panel(parent, cache.get(k) as T.BufferGeometry)
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  return m
}
type Parent = T.Object3D
export const box = (
  g: Parent,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: number,
  l = 0,
) => mesh(g, 'b', () => new T.BoxGeometry(), x, y, z, w, h, d, c, l)
export const ball = (
  g: Parent,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  c: number,
  l = 0,
) => mesh(g, 's', () => new T.SphereGeometry(1, 12, 8), x, y, z, w, h, d, c, l)
export const tube = (g: Parent, x: number, y: number, z: number, r: number, h: number, c: number, l = 0) =>
  mesh(g, 'c', () => new T.CylinderGeometry(1, 1, 1, 12), x, y, z, r, h, r, c, l)
export const ring = (g: Parent, x: number, y: number, z: number, r: number, t: number, c: number, l = 0) =>
  mesh(g, `r${t / r}`, () => new T.TorusGeometry(1, t / r, 6, 32), x, y, z, r, r, r, c, l)
export const rod = (g: Parent, r: number, c: number, l = 0) => tube(g, 0, 0, 0, r, 1, c, l)
const up = new V(0, 1, 0)
export function join(obj: T.Mesh, a: T.Vector3, b: T.Vector3) {
  obj.position.copy(a).lerp(b, 0.5)
  obj.scale.y = Math.max(0.001, a.distanceTo(b))
  obj.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
  return obj
}
export function batch(g: T.Group) {
  const parts: T.BufferGeometry[] = []
  g.updateWorldMatrix(true, true)
  const inv = g.matrixWorld.clone().invert(),
    meshes: T.Mesh[] = []
  g.traverse((o) => {
    if (o instanceof T.Mesh && o.material === surface) {
      parts.push(o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)))
      meshes.push(o)
    }
  })
  if (parts.length < 2) return
  for (const m of meshes) m.removeFromParent()
  panel(g, mergeGeometries(parts))
}
export function partition(g: T.Group, size = 8) {
  const buckets = new Map<string, T.Group>()
  const meshes: T.Mesh[] = []
  g.updateWorldMatrix(true, true)
  g.traverse((o) => {
    if (o instanceof T.Mesh && o.material === surface) meshes.push(o)
  })
  for (const m of meshes) {
    const pos = m.getWorldPosition(new V())
    const id = [Math.round(pos.x / size), Math.round(pos.z / size)].join(',')
    if (!buckets.has(id)) buckets.set(id, group(g))
    buckets.get(id)?.attach(m)
  }
  for (const b of buckets.values()) batch(b)
}
export const mint = '#c9ded4',
  gold = '#ffcb82'
export function sign(
  g: Parent,
  label: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color = mint,
) {
  const map = texture(768, 144, (c) => {
    c.fillStyle = '#192222'
    c.fillRect(0, 0, 768, 144)
    c.fillStyle = '#0a100f'
    c.fillRect(6, 7, 756, 131)
    c.fillStyle = color
    c.font = 'bold 84px DejaVu Sans'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(label, 384, 76, 687)
    for (const x of [19, 749])
      for (const y of [20, 124]) {
        c.fillStyle = '#948b73'
        c.beginPath()
        c.arc(x, y, 6, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = '#131818'
        c.fillRect(x - 5, y - 2, 10, 4)
      }
    for (let i = 0; i < 10000; i++) {
      c.fillStyle = i % 2 ? '#15120d70' : '#b5916124'
      c.fillRect(rand() * 768, rand() * 144, rand() * 3, rand() ** 3 * 5)
    }
  })
  map.anisotropy = 4
  const s = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, color: 0xaaaaaa }))
  s.position.set(x, y, z)
  g.add(s)
  return s
}

let bloom: T.CanvasTexture | undefined
function softDisk() {
  return texture(128, 128, (c) => {
    const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, '#ffffffff')
    grad.addColorStop(0.18, '#ffffff68')
    grad.addColorStop(0.52, '#ffffff23')
    grad.addColorStop(1, '#ffffff00')
    c.fillStyle = grad
    c.fillRect(0, 0, 128, 128)
  })
}
export function halo(g: Parent, x: number, y: number, z: number, w: number, color: number, opacity = 0.45) {
  bloom ??= softDisk()
  const m = new T.SpriteMaterial({
    map: bloom,
    transparent: true,
    color,
    opacity,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const s = new T.Sprite(m)
  s.position.set(x, y, z)
  s.scale.set(w, w, 1)
  g.add(s)
  return s
}
