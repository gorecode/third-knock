import * as T from 'three'
import type { Game } from './game.ts'

function densityMap() {
  let seed = 217
  const side = 256,
    data = new Uint8Array(side * side * 4)
  for (let i = 0; i < side * side; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i * 4] = seed >>> 24
  }
  for (let i = 0; i < side * side; i++) {
    const dx = ((i % side) + 37) % side,
      dy = (Math.floor(i / side) + 17) % side
    data[i * 4 + 1] = data[(dy * side + dx) * 4]
  }
  const map = new T.DataTexture(data, side, side)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
const vertexShader = `
varying vec2 v;
void main(){
 v=uv;
 gl_Position=vec4(position.xy,0.,1.);
}`
const atmosphere = `
uniform sampler2D cloud;
uniform mat4 rayMatrix;
uniform vec3 origin;
uniform float time;
float fb(vec3 p){
 vec3 cell=floor(p);
 vec3 a=fract(p);
 a=a*a*(3.-2.*a);
 vec2 uv=cell.xy+vec2(37.,17.)*cell.z+a.xy;
 vec2 pair=texture2D(cloud,(uv+.5)/256.).rg;
 return mix(pair.x,pair.y,a.z);
}
float plume(vec3 p){
 p*=vec3(2.2,1.3,1.8);
 p.y-=time*.41;
 float a=fb(p);
 p.z-=time*.36;
 return smoothstep(.22,.80,.47*a+.32*fb(p*2.7+a)+.21*fb(p*6.-a));
}
float vapor(vec3 dir,float limit,float jitter){
 vec3 source=vec3(34.15,4.35,25.45);
 vec3 start=origin-source;
 float along=-dot(start,dir);
 float lo=max(0.,along-5.8),hi=min(limit,along+5.8);
 if(hi<=lo || length(start+along*dir)>5.8)return 0.;
 float stepSize=(hi-lo)/float(STEPS);
 vec3 p=start+dir*(lo+jitter*stepSize);
 float sum=0.;
 for(int i=0;i<STEPS;i++){
   float h=clamp(-p.y,0.,5.);
   vec2 axis=p.xz+vec2(.17,-.05)*h;
   float radius=dot(axis,axis);
   float center=.197+.115*h;
   float shaft=3.08*exp2(-radius/(center*center)*1.48)/(1.+h*h*.332);
   float cloudLight=exp2(-radius*.422)*.069;
   float light=(cloudLight+shaft)*smoothstep(-.26,.15,-p.y)*smoothstep(-4.09,-2.38,p.y);
   if(light>.001)sum+=light*(.034+pow(plume(p),2.65)*1.65)+shaft*.097*smoothstep(-.2,.26,-p.y);
   p+=stepSize*dir;
 }
 return sum*stepSize;
}`
const header = `
varying vec2 v;
uniform sampler2D baseTex, zTex, glowTex;
uniform vec2 pixel;
uniform vec2 clipRange;
float eyeDepth(vec2 uv) {
  float z=texture2D(zTex,uv).x;
  return clipRange.x*clipRange.y/(clipRange.y-z*(clipRange.y-clipRange.x));
}
float rand21(vec2 p) {
  return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))));
}
`
const extract =
  header +
  atmosphere +
  `
void main(){
 vec3 c=vec3(0.);
 for(int x=-1;x<=1;x++){
   for(int y=-1;y<=1;y++){
     vec3 tex=texture2D(baseTex,v+vec2(float(x),float(y))*1.56*pixel).rgb;
     c+=clamp(tex-.42,0.,4.);
   }
 }
 float z=eyeDepth(v);
 vec3 ray=(rayMatrix*vec4(v*2.-1.,0.,1.)).xyz;
 float mist=vapor(normalize(ray),z*length(ray),.5+.13*(rand21(gl_FragCoord.xy)-.5));
 gl_FragColor=vec4(c/9.,mist);
}`
const diffusion = `
varying vec2 v;
uniform sampler2D blurInput;
uniform vec2 direction;
void main(){
 vec3 sum=texture2D(blurInput,v).rgb*.14;
 for(int i=1;i<=5;i++){
  vec2 stepDir=(float(i)*1.8-.49)*direction;
  sum+=(texture2D(blurInput,v+stepDir).rgb+texture2D(blurInput,v-stepDir).rgb)
    * exp(-float(i*i)*.145)*.235;
 }
 gl_FragColor=vec4(sum,1.);
}
`

const composite =
  header +
  atmosphere +
  `
uniform float exposure;
float contact(float z,float seed){
 float a=seed*6.283;
 vec2 dir=vec2(cos(a),sin(a));
 float sum=0.;
 for(int i=0;i<AO;i++){
    float span=mix(.012,.205,(float(i)+seed)/float(AO));
    vec2 delta=dir*pixel*clamp(span/(z*pixel.y),1.6,32.);
    float d1=z-eyeDepth(v+delta);
    float d2=z-eyeDepth(v-delta);
    vec2 dz=vec2(d1,d2);
    vec2 slope=dz*inversesqrt(dz*dz+span*span);
    vec2 range=1.-smoothstep(vec2(.08),vec2(.46),abs(dz));
    sum+=max(0.,dot(slope,range)-.105);
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 return clamp(1.-1.16*sum/float(AO),.27,1.);
}
uniform sampler2D bloomTex;
void main(){
 vec3 color=texture2D(baseTex,v).rgb;
 #if FILTER_EDGES
 vec3 N=texture2D(baseTex,v+vec2(.0,pixel.y)).rgb;
 vec3 S=texture2D(baseTex,v-vec2(.0,pixel.y)).rgb;
 vec3 E=texture2D(baseTex,v+vec2(pixel.x,.0)).rgb;
 vec3 W=texture2D(baseTex,v-vec2(pixel.x,.0)).rgb;
 vec3 luma=vec3(.25,.65,.1);
 vec2 slope=vec2(dot(E-W,luma),dot(N-S,luma));
 float weight=smoothstep(.15,.83,length(slope)/(.035+dot(color,luma)));
 vec2 tangent=vec2(-slope.y,slope.x)/max(.0001,length(slope));
 vec3 adjacent=texture2D(baseTex,v+tangent*pixel*.72).rgb+texture2D(baseTex,v-tangent*pixel*.72).rgb;
 color=mix(color, .5*adjacent,weight*.58);
 #endif
 float z=eyeDepth(v);
 vec3 ray=(rayMatrix*vec4(v*2.-1.,0.,1.)).xyz;
 float jitter=rand21(gl_FragCoord.xy);

 vec3 dir=normalize(ray);
 float ao=contact(z,jitter);
 color*=ao;
 float mist=texture2D(glowTex,v).a;
 if(mist>.001) {
   vec3 stop=origin+ray*z;
   float bound=smoothstep(32.4,34.4,stop.x);
   mist*=mix(bound,1.,smoothstep(29.,34.,origin.x));

   mist*=.48+.92*fb(stop*.4+dir*27.+vec3(.0,-time*.33,time*.16));
 }
 color+=vec3(.61,1.,.84)*mist*1.16;
 color+=texture2D(bloomTex,v).rgb*.215;
 vec2 shift=(v-.5)*vec2(1.09,.95);
 float vignette=1.-.63*smoothstep(.04,.58,dot(shift,shift));
 color*=exposure*vignette;
 color=max(vec3(0.),color-.0027);
 vec3 mapped=color*(2.25*color+.16)/(color*(2.15*color+.81)+.145);
 mapped=mix(mapped,vec3(dot(mapped,vec3(.25,.65,.1))),.071);
 gl_FragColor=vec4(mapped,1.);
 #include <colorspace_fragment>
 float grain=rand21(gl_FragCoord.xy+floor(time*13.))-.5;
 gl_FragColor.rgb+=grain*.018+.008;
}`

export function film(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, software: boolean) {
  const depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType)
  const type = renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType
  const sceneTarget = new T.WebGLRenderTarget(1, 1, { depthTexture, type })
  const glowTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type })
  const horizontal = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type })
  const bloom = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type })
  const pixel = new T.Vector2()
  const rayMatrix = new T.Matrix4()
  const uniforms = {
    bloomTex: { value: bloom.texture },
    direction: { value: new T.Vector2() },
    blurInput: { value: glowTarget.texture },
    cloud: { value: densityMap() },
    time: { value: 0 },
    pixel: { value: pixel },
    origin: { value: camera.position },
    rayMatrix: { value: rayMatrix },
    clipRange: { value: new T.Vector2(camera.near, camera.far) },
    exposure: { value: 1 },
    baseTex: { value: sceneTarget.texture },
    zTex: { value: depthTexture },
    glowTex: { value: glowTarget.texture },
  }
  function pass(fragmentShader: string) {
    const quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        defines: { FILTER_EDGES: software ? 0 : 1, STEPS: software ? 17 : 36, AO: software ? 3 : 8 },
        uniforms,
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    )
    quad.frustumCulled = false
    return quad
  }
  const bright = pass(extract)
  const soften = pass(diffusion)
  const final = pass(composite)
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  return (scene: T.Scene, g: Game) => {
    const { width: w, height: h } = renderer.domElement
    sceneTarget.setSize(w, h)
    glowTarget.setSize(Math.ceil(w / (software ? 4 : 2)), Math.ceil(h / (software ? 4 : 2)))
    const tinyW = Math.ceil(w / 5),
      tinyH = Math.ceil(h / 5)
    horizontal.setSize(tinyW, tinyH)
    bloom.setSize(tinyW, tinyH)
    pixel.set(1 / w, 1 / h)
    uniforms.time.value = g.time
    uniforms.exposure.value = g.wet ? 1.18 : 1.04
    renderer.setRenderTarget(sceneTarget)
    renderer.render(scene, camera)
    rayMatrix.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse)
    renderer.setRenderTarget(glowTarget)
    renderer.render(bright, screen)
    uniforms.direction.value.set(1 / tinyW, 0)
    uniforms.blurInput.value = glowTarget.texture
    renderer.setRenderTarget(horizontal)
    renderer.render(soften, screen)
    uniforms.direction.value.set(0, 1 / tinyH)
    uniforms.blurInput.value = horizontal.texture
    renderer.setRenderTarget(bloom)
    renderer.render(soften, screen)
    renderer.setRenderTarget(null)
    renderer.render(final, screen)
  }
}
