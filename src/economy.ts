import * as T from 'three'
import { u, edgeLight } from './material.ts'

const vertexShader = `
varying vec3 world,n,tint;
varying vec2 tex;
varying float lamp;
#ifdef PANEL
attribute float lit;
#endif
void main(){
  world=(modelMatrix*vec4(position,1.)).xyz;
  n=normalize(normalMatrix*normal)*mat3(viewMatrix);
  tex=uv;
  tint=color.rgb;
  lamp=0.;
  #ifdef PANEL
  lamp=lit;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

const fragmentShader =
  edgeLight +
  `
varying vec3 world,n,tint;
varying vec2 tex;
varying float lamp;
uniform sampler2D enamel,relief,paint,metal;
uniform vec3 direction,diver,enemy,fogTint;
uniform float time,light,under,haze;
uniform vec4 lamps[5];
uniform vec3 emit[5];

void main(){
  vec3 v=cameraPosition-world;
  float d=length(v);
  v/=max(d,.001);
  vec3 N=normalize(n);
  vec3 base=tint;
  float shine=.25,rough=.37;
  #ifdef PANEL
    vec3 absN=abs(N);
    bool top=absN.y>max(absN.x,absN.z);
    bool across=absN.x>absN.z;
    vec2 grid=top?world.xz:(across?world.zy:world.xy);
    vec4 chip=texture2D(enamel,grid*.49);
    vec4 micro=texture2D(enamel,grid*1.63+vec2(.13,.25));
    vec2 pits=(chip.ba-.5)*.51+(micro.ba-.5)*.27;
    vec3 bump=top ? vec3(pits.x,0.,pits.y) : (across ? vec3(0.,pits.y,pits.x):vec3(pits,0.));
    N=normalize(N+bump);
    float rust=clamp(chip.g+.27*micro.g,0.,1.);
    rough=.19+.21*chip.r+.26*rust;
    shine=.33-.19*rust;
    base=mix(tint,vec3(.17,.043,.009),rust*.85)*(.36+.77*chip.r+.37*micro.r);
  #endif
  #ifdef SUIT
    base*=texture2D(paint,tex).rgb;
    vec2 weather=texture2D(metal,tex).gb;
    rough=weather.x;
    shine=weather.y;
    vec2 detail=texture2D(relief,tex).xy*2.-1.;
    vec3 tangent=normalize(cross(N,abs(N.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.)));
    N=normalize(N+detail.x*tangent+detail.y*cross(N,tangent));
  #endif
  float nv=max(0.,dot(N,v));
  float rim=(1.-nv)*(1.-nv);
  vec3 F=mix(vec3(.045),base,shine)+rim*rim*.22;
  vec3 environment=vec3(.22,.255,.27)*(.66+.39*N.y);
  vec3 diffuse=base*(1.-shine*.7);
  vec3 col=(diffuse*environment+F*(.048+max(.0,reflect(-v,N).y)*.19))*light;
  #ifdef SUIT
    vec3 ray=reflect(-v,N);
    float slot=max(0.,dot(ray,vec3(-.69,.67,-.27)));
    float strip=max(0.,dot(ray,vec3(.69,.67,-.27)));
    col+=light*F*(vec3(.81,1.,1.)*pow(slot,49.)+vec3(1.,.72,.44)*pow(strip,36.))*1.7;
  #endif
  #ifdef SUIT
    col+=backScatter(world,N,v,rough);
  #endif
  float spread=max(.004,rough*rough*.27);
  for(int i=0;i<5;i++){
    vec3 l=lamps[i].xyz-world;
    float dd=max(.05,dot(l,l));
    l*=inversesqrt(dd);
    float fall=max(0.,1.-dd*lamps[i].w);
    if(i==0) fall*=smoothstep(.52,.9,dot(l,direction));
    float ndl=max(0.,dot(N,l));
    float nh=max(.0,dot(N,normalize(v+l)));
    float denom=1.-nh*nh+spread;
    float gloss=spread/(.78+nv)/(denom*denom);
    col+=emit[i]*(fall*ndl/(dd+.13))*(diffuse+F*gloss);
  }
  #ifdef CHITIN
    col=shellFinish(col,N,v*d,base);
  #endif
  col+=lamp*tint*mix(.08,1.,light);
  #ifdef PANEL
    if(world.y>4.35||under>.1){
      float a=sin(time+3.1*world.x+sin(2.5*world.z-time*2.));
      float b=sin(time*.88+2.*world.z+1.6*world.x);
      col+=vec3(.01,.021,.017)*light*(1.-smoothstep(.02,.2,abs(a-b)));
    }
    if(n.y>.5&&world.y<.08){
      vec2 s=world.xz-diver.xz,e=world.xz-enemy.xz;
      col*=1.-max(.8*exp(-dot(s,s)*5.),.75*exp(-dot(e,e)*.9));
    }
  #endif
  gl_FragColor=vec4(mix(fogTint,col,exp(-haze*haze*d*d)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function reducedMesh(geometry: T.BufferGeometry, resolution: number) {
  const indices = geometry.index
  const p = geometry.getAttribute('position')
  if (!indices || indices.count < 1800) return geometry
  const bins = new Map<number, number>()
  const sums: T.Vector3[] = [],
    counts: number[] = []
  const vertex = new T.Vector3(),
    clusters = new Int32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    vertex.fromBufferAttribute(p, i)
    const key =
      Math.round(vertex.x * resolution) +
      1024 * (Math.round(vertex.y * resolution) + 1024 * Math.round(vertex.z * resolution))
    let cluster = bins.get(key)
    if (cluster === undefined) {
      cluster = sums.length
      bins.set(key, cluster)
      sums.push(new T.Vector3())
      counts.push(0)
    }
    clusters[i] = cluster
    counts[cluster]++
    sums[cluster].add(vertex)
  }
  const compact = []
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i),
      b = indices.getX(i + 1),
      c = indices.getX(i + 2)
    if (clusters[a] !== clusters[b] && clusters[b] !== clusters[c] && clusters[a] !== clusters[c])
      compact.push(a, b, c)
  }
  if (!compact.length || compact.length > indices.count * 0.93) return geometry
  sums.forEach((v, i) => {
    v.divideScalar(counts[i])
  })
  const copy = geometry.clone()
  const q = copy.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const v = sums[clusters[i]]
    q.setXYZ(i, v.x, v.y, v.z)
  }
  copy.setIndex(compact)
  return copy
}

export function economy(scene: T.Scene, shaft: T.SpotLight, points: T.PointLight[], fog: T.FogExp2) {
  const lights = [shaft, ...points]
  const lamps = lights.map(() => new T.Vector4())
  const emit = lights.map(() => new T.Color())
  const axis = new T.Vector3()
  const haze = { value: fog.density }
  const enamel = u.enamel.value.clone()
  enamel.anisotropy = 1
  const solid = new Map<T.ShaderMaterial, T.ShaderMaterial>()
  const shell: { node: T.Mesh; near: T.ShaderMaterial; far: T.ShaderMaterial }[] = []
  const bounds = new T.Sphere()
  let ready = false
  const reducedCast = new Map<T.BufferGeometry, T.BufferGeometry>()
  const materials = new Map<T.MeshStandardMaterial, T.ShaderMaterial>()
  function install(node: T.Object3D) {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return
    const source = node.material
    if (!source.vertexColors) return
    if (!materials.has(source)) {
      const panel = node.geometry.hasAttribute('lit')
      const suit = source.map && source.normalMap && source.roughnessMap
      const defines: Record<string, number> = {}
      if (panel) defines.PANEL = 1
      if (suit) defines.SUIT = 1
      if ((source as T.MeshStandardMaterial & { defines: { CHITIN?: number } }).defines.CHITIN)
        defines.CHITIN = 1
      const reduced = (source: T.Texture | null) => {
        const map = source?.clone()
        if (map) map.anisotropy = 1
        return { value: map }
      }
      materials.set(
        source,
        new T.ShaderMaterial({
          uniforms: {
            ...u,
            enamel: { value: enamel },
            haze,
            fogTint: { value: fog.color },
            direction: { value: axis },
            lamps: { value: lamps },
            emit: { value: emit },
            paint: reduced(source.map),
            relief: reduced(source.normalMap),
            metal: reduced(source.roughnessMap),
          },
          defines,
          vertexColors: true,
          vertexShader,
          fragmentShader,
          side: source.side,
        }),
      )
    }
    if (source.map && source.normalMap) {
      const shape = node.geometry
      const keep = ['DBody', 'DHead', 'DHandR', 'MHead'].includes(node.name)
      node.renderOrder = node.name.startsWith('D') ? -4 : -3
      if (!keep) {
        if (!reducedCast.has(shape)) {
          const resolution = /^D(Arm|Fore|Hand)/.test(node.name) ? 128 : /^[DM]/.test(node.name) ? 64 : 31
          reducedCast.set(shape, reducedMesh(shape, resolution))
        }
        node.geometry = reducedCast.get(shape)
      }
    }
    const near = materials.get(source)
    if (!near) return
    if (near.defines.CHITIN) {
      if (!solid.has(near)) {
        const far = new T.ShaderMaterial({
          uniforms: near.uniforms,
          vertexShader: near.vertexShader,
          fragmentShader: near.fragmentShader,
          vertexColors: true,
          side: near.side,
          defines: { ...near.defines, SOLID: 1 },
        })
        solid.set(near, far)
      }
      const far = solid.get(near)
      if (far) shell.push({ node, near, far })
    }
    node.material = near
  }
  return (camera: T.PerspectiveCamera) => {
    // Actors are attached after the station lights.
    if (!ready) {
      scene.traverse(install)
      ready = true
    }
    // A solid shader allows early depth rejection. Both eyes share x and z.
    for (const { node, near, far } of shell) {
      if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere()
      node.updateWorldMatrix(true, false)
      const sphere = node.geometry.boundingSphere
      if (!sphere) {
        node.material = near
        continue
      }
      bounds.copy(sphere).applyMatrix4(node.matrixWorld)
      const dx = bounds.center.x - camera.position.x,
        dz = bounds.center.z - camera.position.z
      node.material = dx * dx + dz * dz > (1.21 + bounds.radius) ** 2 ? far : near
    }
    axis.copy(shaft.position).sub(shaft.target.position).normalize()
    haze.value = fog.density
    lights.forEach((lamp, i) => {
      const { x, y, z } = lamp.position
      lamps[i].set(x, y, z, 1 / (lamp.distance * lamp.distance))
      emit[i].copy(lamp.color).multiplyScalar(lamp.intensity / Math.PI)
    })
  }
}
