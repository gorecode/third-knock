import * as T from 'three'
import { clamp, level, forkDrain, terrain, type Game } from './game.ts'

const layer = 11
const count = 8

function ruffles() {
  const n = 256,
    pixels = n * n,
    heights = new Float32Array(pixels),
    data = new Uint8ClampedArray(pixels * 4)
  for (let j = 1; j <= 23; j++) {
    const sx = ((j * 31) % 25) - 12,
      sy = ((j * 7) % 25) - 12
    const phase = Math.PI * 2 * j * 0.618
    const amplitude = 1 / (0.4 + Math.hypot(sx, sy))
    for (let i = 0; i < pixels; i++)
      heights[i] +=
        amplitude * Math.sin(phase + ((2 * Math.PI) / n) * (sx * (i % n) + sy * Math.floor(i / n)))
  }
  for (let i = 0; i < pixels; i++) {
    const base = i - (i % n)
    data[4 * i] = 128 + 332 * (heights[base + ((i + 1) % n)] - heights[base + ((i + n - 1) % n)])
    data[4 * i + 1] = 128 + 332 * (heights[(i + n) % pixels] - heights[(i + pixels - n) % pixels])
    data[4 * i + 2] = 128 + 92 * heights[i]
    data[4 * i + 3] = 255
  }
  const waves = new T.DataTexture(new Uint8Array(data.buffer), n, n)
  waves.wrapS = waves.wrapT = T.RepeatWrapping
  waves.minFilter = T.LinearMipmapLinearFilter
  waves.magFilter = T.LinearFilter
  waves.generateMipmaps = true
  waves.needsUpdate = true
  return waves
}

const params = {
  cycle: { value: 0 },
  time: { value: 0 },
  blackout: { value: 1 },
  key: { value: new T.Vector3() },
  keyTint: { value: new T.Color() },
  warm: { value: new T.Vector3(34.68, 2.52, 19.92) },
  diver: { value: new T.Vector3() },
  hunter: { value: new T.Vector3() },
  wake: { value: Array.from({ length: count }, () => new T.Vector4(0, 0, -10, 0)) },
  ruffles: { value: ruffles() },
  enabled: { value: 0 },
  mirror: { value: new T.Matrix4() },
  worldFromMirror: { value: new T.Matrix4() },
  reflectedEye: { value: new T.Vector3() },
  reflectedDepth: { value: null as T.DepthTexture | null },
  image: { value: null as T.Texture | null },
}

const surface = new T.ShaderMaterial({
  uniforms: params,
  transparent: true,
  side: T.DoubleSide,
  forceSinglePass: true,
  vertexShader: `
    uniform float cycle,time;
    attribute float change,bottom,sump;
    varying float depth;
    varying vec3 surface;
    void main(){
      surface=position;
      surface.y+=(cycle+sump*cycle*(1.-cycle))*change;
      depth=surface.y-bottom;
      surface.y+=.008*sin(time*1.6+dot(surface.xz,vec2(4.,1.)))+.006*sin(time+dot(surface.xz,vec2(-2.,5.)));
      gl_Position=projectionMatrix*viewMatrix*vec4(surface,1.);
    }`,
  fragmentShader: `
    varying float depth;
    varying vec3 surface;
    uniform mat4 mirror,worldFromMirror;
    uniform sampler2D reflectedDepth;
    uniform vec3 reflectedEye;
    uniform sampler2D image,ruffles;
    uniform vec3 diver,hunter,key,keyTint,warm;
    uniform float enabled,time,blackout;
    uniform vec4 wake[${count}];

    float glitter(vec3 lamp, vec3 N,vec3 V){
      vec3 l=lamp-surface;
      vec3 H=normalize(normalize(l)+V);
      float r=max(dot(N,H),0.);
      float intensity=clamp(54./(3.+dot(l,l)),.24,2.3);
      return intensity*(3.25*pow(r,2450.)+.375*pow(r,285.));
    }
    void main(){
      vec2 p=surface.xz;
      vec3 delta=cameraPosition-surface;
      float d=length(delta);
      vec3 V=delta/d;
      vec3 a=texture2D(ruffles,p*.28+vec2(.042,-.059)*time).rgb-.5;
      vec3 b=texture2D(ruffles,p.yx*vec2(.47,.72)-vec2(.065,.024)*time).rgb-.5;
      vec3 c=texture2D(ruffles,p*vec2(2.8,1.96)+vec2(.15,.14)*time+.026*b.xy).rgb-.5;
      vec2 slope=.061*a.xy+.065*b.yx+.092*c.xy;
      float fetch=smoothstep(18.,26.,p.x)*smoothstep(15.,20.,p.y);
      vec2 wind=texture2D(ruffles,p*vec2(.83,3.8)+vec2(.051,-.23)*time+.036*b.yx).xy-.5;
      slope+=vec2(.126,.047)*wind*fetch;
      float foam=0.;
      #ifdef ECONOMY
        const int activeWaves=${count / 2};
      #else
        const int activeWaves=${count};
      #endif
      for(int i=0;i<activeWaves;i++){
        vec4 source=wake[i];
        float age=time-source.z;
        if(age>2.25 || age<0.) continue;
        vec2 delta=p-source.xy;
        float r=length(delta);
        float crest=r-.084+.251*b.y*age+.19*c.z*age+.067*a.z-age*(1.12+.72*source.w);
        float envelope=source.w*(1.-smoothstep(.0,2.25,age));
        if(crest<.33){
          float t=crest+.069*b.y+.095*a.z;
          float amp=envelope*exp(-abs(t)*5.5)*(.82+.6*a.z+.49*c.y);
          float k=sin(t*34.)+.52*sin(t*64.);
          if(source.w>1.5){
            float trailing=t+.28+.68*age;
            float echo=exp(-abs(trailing)*7.)*smoothstep(.06,.3,age);
            float lip=sin(trailing*31.)*echo;
            slope+=delta/max(.01,r)*.106*envelope*lip;
            foam+=max(0.,lip-.29+b.z)*.137*envelope;
          }
          slope+=delta/max(.01,r)*.18*amp*k;
          float froth=.14+.70*smoothstep(.93,1.78,source.w)*(.61+1.23*b.z+.28*c.x);
          foam+=froth*amp*max(0.,k+1.04*c.z-.74)*.33;
          foam+=froth*amp*max(0.,.39+.65*a.z+1.6*b.z)*.38;
          foam+=froth*envelope*max(.0,.98-r*2.7)*clamp(.24+c.x+c.y,0.,1.)*(1.-smoothstep(0.,.5,age));
        }
      }
      vec3 N=normalize(vec3(slope.x,1.,slope.y));
      float fresnel=pow(1.-clamp(abs(dot(N,V)),0.,1.),4.);
      vec4 projected=mirror*vec4(surface,1.);
      vec2 uv=projected.xy/max(.02,projected.w)*.5+.5;
      vec3 bend=mat3(viewMatrix)*vec3(slope.x,0.,slope.y);
      uv+=vec2(.18*bend.x,.74*bend.z)*clamp(4.6/d,.16,1.);
      vec2 border=min(uv,1.-uv);
      float visibility=enabled*smoothstep(-.003,.064,min(border.x,border.y));
      vec3 reflection=texture2D(image,clamp(uv,.001,.999)).rgb;
      vec3 water=vec3(.002,.006,.006)*blackout;
      if(visibility>.01 && p.x>18. && p.y>13.){
        float depthZ=texture2D(reflectedDepth,uv).r;
        vec4 endPoint=worldFromMirror*vec4(vec3(uv,depthZ)*2.-1.,1.);
        vec3 ray=endPoint.xyz/max(.00001,endPoint.w)-reflectedEye;
        float len=max(.001,length(ray));
        ray/=len;
        vec3 relative=vec3(34.15,2.38,25.45)-reflectedEye;
        float along=dot(relative,ray);
        vec3 off=relative-ray*along;
        float shaft=exp2(-dot(off,off)*.79)*smoothstep(-2.,1.4,len-along);
        reflection+=vec3(.048,.092,.078)*shaft*smoothstep(0.,2.,along)*(.95+1.5*b.z);
      }
      vec3 radiance=mix(water*1.55,reflection,visibility);
      radiance*=vec3(.77,.92,.86)*(.35+.67*fresnel);
      float keySpot=glitter(key,N,V);
      vec3 halfRay=normalize(normalize(key-surface)+V);
      vec2 streak=(halfRay.xz-N.xz)*vec2(4.5,13.);
      float stripe=exp2(-dot(streak,streak)*3.1);
      keySpot+=fetch*stripe*max(.0,.13+.84*wind.x+.64*c.z);
      radiance+=blackout*(keyTint*keySpot+vec3(1.,.345,.075)*glitter(warm,N,V)*smoothstep(18.,26.,p.x));
      vec2 h=p-hunter.xz,q=p-diver.xz;
      float ao=max(.8*exp(-dot(q,q)*4.),.64*exp(-dot(h,h)*.82));
      vec3 col=(radiance+water)*(1.-ao)*(1.-fetch*.12);
      col+=foam*vec3(.67,.86,.81)*blackout;
      col=mix(col,vec3(.008,.025,.026)*blackout,smoothstep(12.,29.,d));
      float opacity=.751+.239*smoothstep(.04,.77,depth)+.07*fresnel;
      if(!gl_FrontFacing){
        col=vec3(.09,.24,.21)*(.74+1.6*a.z+.4*b.z)*blackout;
        opacity=.33;
      }
      gl_FragColor=vec4(col,clamp(opacity,0.,1.));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

export function water(parent: T.Object3D, x: number, z: number) {
  const geo = new T.PlaneGeometry(8, 8, 16, 16)
  geo.rotateX(-Math.PI / 2)
  geo.translate(x, 0, z)
  const pos = geo.attributes.position,
    change = [],
    sump = [],
    bottom = []
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i),
      pz = pos.getZ(i),
      h = level(px, pz, 0)
    pos.setY(i, h)
    sump.push(forkDrain(px, pz))
    change.push(level(px, pz, 1) - h)
    bottom.push(terrain(px, pz))
  }
  geo.setAttribute('sump', new T.Float32BufferAttribute(sump, 1))
  geo.setAttribute('change', new T.Float32BufferAttribute(change, 1))
  geo.setAttribute('bottom', new T.Float32BufferAttribute(bottom, 1))
  geo.computeBoundingSphere()
  if (geo.boundingSphere) geo.boundingSphere.radius += 2
  const mesh = new T.Mesh(geo, surface)
  mesh.layers.set(layer)
  mesh.renderOrder = -2
  parent.add(mesh)
}

function condensate(low: boolean) {
  const positions = [],
    speed = [],
    n = low ? 170 : 460
  for (let i = 0; i < n; i++) {
    const k = i % 4
    const x = (i * 0.618033988) % 1,
      z = (i * 0.41421356) % 1
    const height = 3.12 + Math.sin(i * 12.32) * 0.27
    const base =
      k === 0
        ? [33.41 + x * 0.47, 3.54, 23.41 + 4.08 * z]
        : k === 1
          ? [34 + x * 0.68, 4.35, 25.24 + z * 0.48]
          : [0, height, 0]
    positions.push(...base)
    speed.push((i * 0.72847) % 1, 0.3 + 0.6 * ((i * 0.8523) % 1), k < 2 ? 0 : 1, x - 0.5, z - 0.5)
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const stream = new T.InterleavedBuffer(new Float32Array(speed), 5)
  geom.setAttribute('drip', new T.InterleavedBufferAttribute(stream, 3, 0))
  geom.setAttribute('offset', new T.InterleavedBufferAttribute(stream, 2, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: params,
    vertexShader: `
    uniform vec3 hunter;
    uniform float time;
    attribute vec3 drip;
    attribute vec2 offset;
    varying float amount;
    void main(){
      vec3 p=position;
      if(drip.z>.5)p.xz+=hunter.xz+offset*vec2(2.4,2.7);
      float age=fract(time*(.31+.52*drip.y)+drip.x);
      float fall=age*1.76;
      p.y-=4.9*fall*fall;
      p.x+=.12*fall;
      vec4 view=viewMatrix*vec4(p,1.);
      gl_PointSize=clamp(42.*drip.y/max(.1,-view.z),1.,12.);
      gl_Position=projectionMatrix*view;
      amount=drip.y*(.18+.63*fall)*smoothstep(.0,.45,p.y);
    }`,
    fragmentShader: `
    uniform float blackout;
    varying float amount;
    void main(){
     vec2 q=gl_PointCoord*2.-1.;
     float d=dot(q*q,vec2(9.,1.));
     gl_FragColor=vec4(vec3(.82,1.,.91)*blackout,amount*(1.-smoothstep(.16,1.,d)));
    }`,
  })
  const mesh = new T.Points(geom, material)
  mesh.layers.set(layer)
  mesh.frustumCulled = false
  return mesh
}

function splashCrown(low: boolean) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1, low ? 116 : 224, 8),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms: { elapsed: { value: 0 }, ruffles: params.ruffles, blackout: params.blackout },
      vertexShader: `
       uniform float elapsed;
       varying vec3 sheet;
       void main(){
         float t=elapsed, u=uv.y, a=6.2831853*uv.x;
         float rift=sin(9.*a+1.4)+.48*cos(21.*a-.6)+.25*sin(53.*a);
         float speed=2.29+.48*rift+.31*cos(5.*a+.4)-.41*cos(a);
         float h=max(.0,t*(speed-4.9*t));
         float s=u*(1.+.14*sin(11.*a+1.));
         float r=.141+.46*t+(.064+.56*t)*s*s+.016*rift;
         vec3 p=vec3(r*cos(a)-.45*t*s,h*u-.014,r*sin(a));
         sheet=vec3(cos(a),sin(a),h)*vec3(1.,1.,u);
         gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
       }`,
      fragmentShader: `
       uniform float elapsed,blackout;
       uniform sampler2D ruffles;
       varying vec3 sheet;
       void main(){
         vec3 a=texture2D(ruffles,sheet.xy*.33+sheet.z*.4).rgb;
         vec3 b=texture2D(ruffles,sheet.xy*.87+vec2(.45,-1.7)*sheet.z).rgb;
         float breakup=fract(sin(dot(floor(sheet.xy*83.+sheet.z*117.),vec2(23.41,47.129)))*2731.24);
         float tear=a.b*.51+b.b*.49+.22-1.06*sheet.z-.82*elapsed-.49*breakup;
         float thin=smoothstep(.04,.31,tear)*smoothstep(.0,.046,sheet.z);
         float sun=pow(max(0.,1.-1.6*abs(a.x-b.y)),6.);
         vec3 color=mix(vec3(.033,.13,.117),vec3(.77,.94,.88),.014+.17*b.b+sun*.63);
         gl_FragColor=vec4(color*blackout, thin*(.082+sun*.22)*(.1+breakup*2.));
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`,
    }),
  )
  mesh.name = 'SplashCrown'
  mesh.layers.set(layer)
  mesh.visible = false
  return mesh
}

function droplets(low: boolean) {
  const geom = new T.InstancedBufferGeometry()
  const face = new T.PlaneGeometry(1, 1)
  geom.setIndex(face.index)
  geom.setAttribute('position', face.attributes.position)
  const perImpact = low ? 192 : 608
  const data = [],
    flight = []
  let seed = 365
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let id = 0; id < count; id++) {
    for (let i = 0; i < perImpact; i += 8) {
      const theta = random() * Math.PI * 2,
        thrust = 0.16 + 0.72 * random() ** 1.41
      const spread = 0.1 + 0.75 * random(),
        delay = 0.038 * random()
      for (let j = 0; j < 8; j++) {
        const f = j / 7,
          fine = j < 2
        data.push(
          id,
          theta + (random() - 0.5) * (fine ? 0.78 : 0.19),
          fine ? random() : thrust + 0.09 * random() - 0.21 * f,
          fine ? random() : spread + 0.09 * random(),
        )
        flight.push(delay + f * 0.092 + 0.004 * random(), 0.21 + 0.42 * f + 0.32 * random())
      }
    }
  }
  geom.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(data), 4))
  geom.setAttribute('flight', new T.InstancedBufferAttribute(new Float32Array(flight), 2))
  const height = new Float32Array(count)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...params, height: { value: height } },
    vertexShader: `
      attribute vec4 seed;
      attribute vec2 flight;
      uniform vec4 wake[${count}];
      uniform float height[${count}],time;
      varying vec2 offset;
      varying float glint;
      void main(){
        int id=int(seed.x);
        vec4 source=wake[id];
        vec2 direction=vec2(cos(seed.y),sin(seed.y));
        float age=time-source.z-flight.x;
        float surge=smoothstep(1.24,1.76,source.w);
        float speed=sqrt(source.w)*(.66+1.98*seed.z)*(1.+surge*.19);
        vec2 spread=direction*sqrt(source.w)*(.062+age*(.36+1.72*seed.w));
        float rise=speed*age-4.9*age*age;
        vec4 pos=viewMatrix*vec4(source.x+spread.x,height[id]+rise,source.y+spread.y,1.);
        float size=sqrt(source.w)*(.0028+.010*flight.y+.0065*surge*flight.y*flight.y);
        vec2 stretch=vec2(1.,1.+abs(speed-9.8*age)*(.45+.56*surge));
        offset=position.xy*2.;
        vec2 flung=stretch*position.xy;
        flung.x+=direction.y*(speed-9.8*age)*.68*position.y;
        pos.xy+=size*flung;
        glint=.27+.38*seed.z+.21*seed.w;
        gl_Position=(age<0. || rise<0.) ? vec4(2.,2.,2.,1.) : projectionMatrix*pos;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float glint;
      uniform float blackout;
      void main(){
        float r=dot(offset,offset);
        float a=1.-smoothstep(.24,1.,r);
        gl_FragColor=vec4(vec3(.79,1.,.95)*blackout*(.29+1.8*glint),a*glint*.81);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  geom.instanceCount = (low ? count / 2 : count) * perImpact
  const mesh = new T.Mesh(geom, mat)
  mesh.layers.set(layer)
  mesh.frustumCulled = false
  return { mesh, height }
}

function reflect(camera: T.PerspectiveCamera, mirror: T.PerspectiveCamera, height: number) {
  mirror.position.copy(camera.position)
  mirror.position.y = height * 2 - camera.position.y
  const up = new T.Vector3(0, 1, 0)
  const gaze = camera.getWorldDirection(new T.Vector3()).reflect(up)
  mirror.up.copy(camera.up).applyQuaternion(camera.quaternion).reflect(up)
  mirror.lookAt(gaze.add(mirror.position))
  mirror.far = camera.far
  mirror.updateMatrixWorld()
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  const plane = new T.Plane(up, -height + 0.021).applyMatrix4(mirror.matrixWorldInverse)
  const clip = new T.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
  const opposite = new T.Vector4(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(
    camera.projectionMatrixInverse,
  )
  const far = opposite.dot(clip)
  if (far < 0.005) return false
  clip.multiplyScalar(2 / far)
  // Oblique near plane keeps submerged geometry out of the reflection.
  const e = mirror.projectionMatrix.elements
  e[2] = clip.x
  e[6] = clip.y
  e[10] = clip.z + 1
  e[14] = clip.w
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
  return true
}

export function sea(scene: T.Scene, renderer: T.WebGLRenderer, software: boolean) {
  const camera = new T.PerspectiveCamera()
  const target = new T.WebGLRenderTarget(32, 32, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(32, 32),
  })
  const spray = droplets(software)
  const active = software ? count / 2 : count
  if (software) {
    const low = new T.ShaderMaterial({
      uniforms: params,
      vertexShader: surface.vertexShader,
      fragmentShader: surface.fragmentShader,
      side: surface.side,
      transparent: true,
      forceSinglePass: true,
      defines: { ECONOMY: 1 },
    })
    scene.traverse((node) => {
      if (node instanceof T.Mesh && node.material === surface) node.material = low
    })
  }
  const rain = condensate(software)
  const crown = splashCrown(software)
  // Compile both splash programs before input can queue scene draws.
  const prior = renderer.getRenderTarget()
  const eye = new T.PerspectiveCamera()
  eye.position.set(0, 0.15, 1.3)
  eye.layers.set(layer)
  crown.visible = true
  crown.material.uniforms.elapsed.value = 0.12
  try {
    renderer.setRenderTarget(target)
    renderer.render(crown, eye)
    renderer.render(spray.mesh, eye)
  } finally {
    renderer.setRenderTarget(prior)
    spray.mesh.visible = false
    crown.visible = false
    crown.material.uniforms.elapsed.value = 0
  }
  scene.add(spray.mesh, rain, crown)
  const points: T.Vector4[] = []
  const impacts = params.wake.value
  const lastView = new T.Quaternion(),
    lastEye = new T.Vector3()
  let framesSince = 0
  let cursor = 0,
    last = -1,
    reflectionTime = -1
  const impact = (x: number, z: number, strength: number, elapsed = 0) => {
    if (!Number.isFinite(x + z + strength + elapsed) || strength <= 0) return
    points.push(new T.Vector4(x, clamp(strength, 0.08, 2), z, Math.max(0, elapsed)))
  }
  function frame(g: Game, view: T.PerspectiveCamera) {
    view.layers.enable(layer)
    rain.visible = g.power && !g.inside
    params.hunter.value.set(g.beast.x, 0, g.beast.z)
    params.diver.value.set(g.p.x, 0, g.p.z)
    params.cycle.value = g.cycle
    params.time.value = g.time
    params.blackout.value = !g.power && g.time >= 2.62 && g.time < 5 ? 0.055 : 1
    const lamp = scene.getObjectByName('shaft') as T.SpotLight
    if (lamp) {
      params.key.value.copy(lamp.position)
      params.keyTint.value.copy(lamp.color).multiplyScalar(Math.min(1, lamp.intensity / 94))
    }
    if (g.time < last) {
      for (const source of impacts) source.set(0, 0, -10, 0)
      reflectionTime = -1
    }
    last = g.time
    let struck = false
    for (const p of points) {
      if (level(p.x, p.z, g.cycle) <= terrain(p.x, p.z)) continue
      struck ||= p.y > 1.5
      if (p.y <= 1.5 && impacts[cursor].w > 1.5 && g.time - impacts[cursor].z < 1.35)
        cursor = (cursor + 1) % active
      impacts[cursor].set(p.x, p.z, g.time - p.w, p.y)
      cursor = (cursor + 1) % active
    }
    points.length = 0
    impacts.forEach((v, i) => {
      spray.height[i] = level(v.x, v.y, g.cycle)
    })
    spray.mesh.visible = impacts.some((v) => g.time - v.z < 0.87)
    const strong = impacts.find((v) => v.w > 1.5 && g.time - v.z >= 0 && g.time - v.z < 0.59)
    crown.visible = !!strong
    if (strong) {
      crown.position.set(strong.x, level(strong.x, strong.y, g.cycle), strong.y)
      crown.material.uniforms.elapsed.value = g.time - strong.z
    }
    const h = level(g.p.x, g.p.z, g.cycle)
    params.enabled.value = 0
    if (g.inside || g.wet || view.position.y <= h + 0.015) {
      reflectionTime = -1
      return
    }
    framesSince++
    if (
      software &&
      !struck &&
      reflectionTime >= 0 &&
      (strong ? g.time - reflectionTime < 0.066 : framesSince < 3 || g.time - reflectionTime < 0.14) &&
      Math.abs(lastView.dot(view.quaternion)) > 0.988 &&
      lastEye.distanceToSquared(view.position) < 0.86
    ) {
      params.enabled.value = 1
      return
    }
    if (!reflect(view, camera, h)) return
    const scale = software ? 0.31 : 0.73
    const w = renderer.domElement.width,
      ht = renderer.domElement.height
    target.setSize(Math.max(8, Math.floor(w * scale)), Math.max(8, Math.floor(ht * scale)))
    params.mirror.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    params.worldFromMirror.value.copy(params.mirror.value).invert()
    params.reflectedEye.value.copy(camera.position)
    params.reflectedDepth.value = target.depthTexture
    const old = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(old)
    }
    params.enabled.value = 1
    params.image.value = target.texture
    framesSince = 0
    lastView.copy(view.quaternion)
    lastEye.copy(view.position)
    reflectionTime = g.time
  }
  return Object.assign(frame, { impact })
}
