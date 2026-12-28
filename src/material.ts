import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { level } from './game.ts'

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
const steel = texture(512, 512, (c) => {
  c.fillStyle = '#888'
  c.fillRect(0, 0, 512, 512)
  for (let s = 64; s >= 1; s /= 2)
    for (let y = 0; y < 512; y += s)
      for (let x = 0; x < 512; x += s) {
        c.fillStyle = 'rgba(' + (rand() > 0.5 ? '255,255,255' : '0,0,0') + ',' + rand() * 0.16 + ')'
        c.fillRect(x, y, s, s)
      }
  for (let i = 0; i < 3200; i++) {
    c.fillStyle = rand() < 0.4 ? '#faf8da22' : '#16090533'
    c.fillRect(rand() * 512, rand() * 512, rand() * 3, rand() ** 5 * 110 + 1)
  }
  c.strokeStyle = '#141618'
  c.lineWidth = 3
  c.strokeRect(0, 0, 512, 512)
  c.strokeStyle = '#eee'
  c.lineWidth = 1
  c.strokeRect(3, 3, 507, 507)
  for (let i = 12; i < 512; i += 64)
    for (const y of [10, 502]) {
      c.fillStyle = '#333'
      c.fillRect(i, y, 6, 6)
      c.fillStyle = '#ccc'
      c.fillRect(i, y, 5, 3)
    }
})
steel.wrapS = steel.wrapT = T.RepeatWrapping
export const u = {
  time: { value: 0 },
  cycle: { value: 0 },
  power: { value: 0 },
  light: { value: 1 },
  under: { value: 0 },
  metal: { value: steel },
  focus: { value: new V() },
  eye: { value: new V() },
  diver: { value: new V() },
  enemy: { value: new V() },
}
const common = `
uniform float time,cycle,power,light,under;
uniform vec3 focus,eye,diver,enemy;
uniform sampler2D metal;
varying vec3 world,n,tint;
varying float glow;
float sat(float v){return clamp(v,0.,1.);}
float sq(vec2 d){return dot(d,d);}
vec3 mist(vec3 c,float d){
 vec3 fog=mix(vec3(.032,.096,.121),vec3(.025,.215,.247),under);
 return mix(c,fog*light,1.-exp(-d*d*(.0028+.009*under)));
}
`
const surface = new T.ShaderMaterial({
  uniforms: u,
  vertexShader:
    common +
    `
attribute vec3 color;
attribute float lit;
void main(){
 world=(modelMatrix*vec4(position,1.)).xyz;
 n=normalize(mat3(modelMatrix)*(normal/vec3(dot(modelMatrix[0].xyz,modelMatrix[0].xyz),dot(modelMatrix[1].xyz,modelMatrix[1].xyz),dot(modelMatrix[2].xyz,modelMatrix[2].xyz))));
 tint=color;glow=lit;
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`,
  fragmentShader:
    common +
    `
void main(){
 vec3 p=world;
 vec3 v=cameraPosition-p;
 float d=length(v);v/=d;
 vec2 plane=abs(n.y)>.65?p.xz:(abs(n.x)>.65?p.zy:p.xy);
 float gr=texture2D(metal,plane*vec2(.5,.4)).r;
 vec3 N=normalize(n+vec3(.056*(gr-.22),0.,.04*(gr-.22)));
 vec2 local=mod(p.xz+4.,8.)-4.;
 vec3 l=vec3(-local.x,4.52-p.y,-local.y);
 float fade=1./(1.+.21*dot(l,l));
 vec3 L=normalize(l);
 float flash=smoothstep(.86,.99,dot(-v,focus))/(1.+.031*d*d);
 float warm=(1.-smoothstep(10.,12.,abs(p.x)))*max(step(p.z,11.9),step(44.,p.z));
 float dark=step(36.,p.x)*.58;
 vec3 beam=mix(vec3(.42,.88,1.),vec3(1.,.58,.27),warm);
 vec3 ambient=vec3(.24,.39,.45)*(.78+.36*N.y);
 float spec=pow(max(0.,dot(N,normalize(v+L))),32.);
 float rim=pow(1.-sat(dot(v,N)),4.);
 float caustic=sin(p.x*3.+sin(p.z*3.+time)+time)*sin(p.z*2.+time);
 vec3 c=tint*(.81+gr*.78);
 vec3 lit=ambient+beam*fade*(.6+power*.54+sat(dot(N,L))*2.2);
 lit+=max(0.,caustic)*vec3(.11,.29,.26)*step(4.6,p.y);
 vec3 col=(c*lit+beam*(spec*fade*1.6+rim*.135)*(.44+gr))*(1.-dark);
 col+=flash*(c*1.35+.062*vec3(.62,.87,.94))*sat(dot(N,v)+.24);
 col*=light;
 col+=c*glow;
 if(abs(n.y)>.7&&p.y<.03){
  col*=1.-.78*exp(-sq((p.xz-diver.xz)*vec2(2.1,1.8)))-.75*exp(-sq(p.xz-enemy.xz)*.49);
 }
 gl_FragColor=vec4(mist(col,d),1.);
}`,
})
const waterMat = new T.ShaderMaterial({
  uniforms: u,
  transparent: true,
  side: T.DoubleSide,
  depthWrite: false,
  forceSinglePass: true,
  vertexShader:
    common +
    `
attribute float change;
void main(){
 world=position;
 world.y+=cycle*change+.023*sin(time*2.+position.x*2.+position.z);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`,
  fragmentShader:
    common +
    `
void main(){
 vec3 delta=cameraPosition-world;
 float d=length(delta);
 vec3 v=delta/d;
 vec2 p=world.xz;
 float r=distance(p,diver.xz);
 float wave=sin(12.*r-5.*time)*exp(-r*.8);
 float a=sin(p.x*6.+sin(p.y*8.+time)*1.6+time)+wave*2.;
 float b=sin(p.y*9.+cos(p.x*8.-time)+time)+sin(p.x*13.+p.y*16.+time*2.);
 vec3 N=normalize(vec3(a*.074,1.,b*.074));
 float f=pow(1.-abs(dot(N,v)),3.);
 vec3 ref=reflect(-v,N);
 vec2 lightPos=p+ref.xz*4./max(.12,ref.y);
 vec2 off=mod(lightPos+4.,8.)-4.;
 float m=1./(.26+dot(off,off));
 vec3 c=vec3(.026,.19,.218)+vec3(.22,.38,.4)*f;
 c+=m*(abs(p.x)<12.?vec3(.51,.32,.16):vec3(.23,.58,.64));
 c+=.17*max(0.,wave);
 gl_FragColor=vec4(mist(c*light,d),.51+.36*f);
}`,
})
export function water(parent: T.Object3D, x: number, z: number) {
  const geo = new T.PlaneGeometry(8, 8, 8, 8)
  geo.rotateX(-Math.PI / 2)
  geo.translate(x, 0, z)
  const pos = geo.attributes.position,
    change = []
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i),
      pz = pos.getZ(i),
      h = level(px, pz, 0)
    pos.setY(i, h)
    change.push(level(px, pz, 1) - h)
  }
  geo.setAttribute('change', new T.Float32BufferAttribute(change, 1))
  parent.add(new T.Mesh(geo, waterMat))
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
  if (!cache.has(k)) {
    const g = base(),
      len = g.attributes.position.count,
      c = new T.Color().setHex(color, T.SRGBColorSpace).getRGB({ r: 0, g: 0, b: 0 }, T.SRGBColorSpace)
    const rgb = new Float32Array(len * 3)
    for (let i = 0; i < len; i++) rgb.set([c.r, c.g, c.b], 3 * i)
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    g.setAttribute('lit', new T.BufferAttribute(new Float32Array(len).fill(glow), 1))
    cache.set(k, g)
  }
  const m = new T.Mesh(cache.get(k), surface)
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  parent.add(m)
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
  mesh(g, 'r' + t / r, () => new T.TorusGeometry(1, t / r, 6, 32), x, y, z, r, r, r, c, l)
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
  g.add(new T.Mesh(mergeGeometries(parts), surface))
}
export function partition(g: T.Group) {
  const buckets = new Map<string, T.Group>()
  const meshes: T.Mesh[] = []
  g.updateWorldMatrix(true, true)
  g.traverse((o) => {
    if (o instanceof T.Mesh && o.material === surface) meshes.push(o)
  })
  for (const m of meshes) {
    const pos = m.getWorldPosition(new V())
    const id = [Math.round(pos.x / 8), Math.round(pos.z / 8)].join(',')
    if (!buckets.has(id)) buckets.set(id, group(g))
    buckets.get(id)?.attach(m)
  }
  for (const b of buckets.values()) batch(b)
}
export const mint = '#96f9ea',
  gold = '#ffd485'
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
    c.fillStyle = '#061618'
    c.fillRect(0, 0, 768, 144)
    c.strokeStyle = color
    c.lineWidth = 4
    c.strokeRect(6, 6, 756, 132)
    c.fillStyle = color
    c.font = 'bold 92px DejaVu Sans'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(label, 384, 76, 710)
  })
  const s = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
  s.position.set(x, y, z)
  g.add(s)
  return s
}
const bloom = texture(128, 128, (c) => {
  const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, '#ffffffff')
  grad.addColorStop(0.18, '#ffffff68')
  grad.addColorStop(0.52, '#ffffff23')
  grad.addColorStop(1, '#ffffff00')
  c.fillStyle = grad
  c.fillRect(0, 0, 128, 128)
})
export function halo(g: Parent, x: number, y: number, z: number, w: number, color: number, opacity = 0.45) {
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
