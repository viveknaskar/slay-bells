import * as THREE from 'three';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {mulberry} from './chars.js';
import {Q, UT, camera, renderer, scene} from './core.js';

// ===== PBR: atmosphere, detail normal + roughness maps, image-based lighting =====
export const MOON_DIR = new THREE.Vector3(-75, 120, -88).normalize();
const v3 = v => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;

// ---- atmosphere: every fogged material gets height falloff, moon in-scatter and city glow
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
 varying vec3 vFogPos;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
 vFogPos = mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying vec3 vFogPos;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear, fogFar;
 #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#if defined(USE_FOG) && defined(FOG_EXP2)
{
 float fd = length(vFogPos);
 vec3 dir = (vFogPos / max(fd, 1e-4)) * mat3(viewMatrix);
 // the mirrored reflection camera sits below the street, so fold it back above
 float y0 = abs(cameraPosition.y), dy = dir.y * fd * (cameraPosition.y < 0. ? -1. : 1.);
 float k = .032, t = k * dy;
 // mean density along the ray for a layer that thins out with height
 float layer = exp(-k * y0) * (abs(t) > 1e-3 ? (1. - exp(-t)) / t : 1.);
 layer = clamp(layer, 0., 2.);
 float od = fogDensity * fd;
 od = od * od * mix(.55, 1.1, min(layer, 1.)) + fogDensity * fd * .22 * layer;
 float a = 1. - exp(-od);
 float mu = max(dot(dir, ${v3(MOON_DIR)}), 0.);
 vec3 air = fogColor * (1. + 1.8 * pow(mu, 8.));
 air += vec3(.058, .042, .040) * exp(-6. * abs(dir.y)) * min(layer, 1.);
 gl_FragColor.rgb = mix(gl_FragColor.rgb, air, a);
}
#endif`;

// ---- tileable surface detail: rg = normal, b = roughness, a = cavity
const N = 256;
function tileNoise(seed, px, py = px) {
  const r = mulberry(seed), g = Float32Array.from({length: px * py}, r), o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const X = x / N * px, Y = y / N * py, i = Math.floor(X), j = Math.floor(Y);
    let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = g[j * px + i], b = g[j * px + (i + 1) % px], J = (j + 1) % py, c = g[J * px + i], d = g[J * px + (i + 1) % px];
    o[y * N + x] = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  return o;
}
function mix(...layers) {
  const o = new Float32Array(N * N);
  for (const [n, w, f] of layers) for (let i = 0; i < o.length; i++) o[i] += w * (f ? f(n[i]) : n[i]);
  return o;
}
function scratches(seed, n) {
  const r = mulberry(seed), o = new Float32Array(N * N);
  for (let k = 0; k < n; k++) {
    let x = r() * N, y = r() * N; const a = r() * 6.28, l = 20 + r() * 90, w = .3 + r() * .7;
    for (let s = 0; s < l; s++) { x += Math.cos(a); y += Math.sin(a); o[((y | 0) % N + N) % N * N + ((x | 0) % N + N) % N] = -w }
  }
  return o;
}
const ridge = v => 1 - Math.abs(v * 2 - 1);
const HEIGHTS = {
  stone: () => [mix([tileNoise(1, 8), .35], [tileNoise(2, 24), .3], [tileNoise(3, 64), .22], [tileNoise(4, 128), .16, v => v > .8 ? -1 : v * .4]), 3.2],
  metal: () => [mix([tileNoise(5, 6), .5], [tileNoise(6, 96), .1], [scratches(7, 90), .16]), 2.2],
  snow: () => [mix([tileNoise(8, 6), .8], [tileNoise(9, 16), .38], [tileNoise(10, 48), .16], [tileNoise(11, 128), .12]), 3.4],
  bark: () => [mix([tileNoise(12, 28, 5), .7, ridge], [tileNoise(13, 64, 14), .3, ridge], [tileNoise(14, 128), .1]), 3],
  asphalt: () => [mix([tileNoise(15, 128), .4, v => v * v], [tileNoise(16, 72), .35, ridge], [tileNoise(17, 10), .2]), 2.4]
};
export const DETAIL = {};
export function buildDetail() {
  for (const k in HEIGHTS) {
    const [h, s] = HEIGHTS[k](), d = new Uint8Array(N * N * 4); let lo = 1e9, hi = -1e9;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    const at = (x, y) => h[((y + N) % N) * N + (x + N) % N], b8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, c = (at(x, y) - lo) / (hi - lo);
      d[i] = b8(.5 - (at(x + 1, y) - at(x - 1, y)) * s * .5);
      d[i + 1] = b8(.5 - (at(x, y + 1) - at(x, y - 1)) * s * .5);
      d[i + 2] = b8(k == 'metal' ? .25 + .6 * c : 1 - .6 * c); d[i + 3] = b8(c);
    }
    const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    DETAIL[k] = {value: t};
  }
}
// samples detail on the dominant axis of a box projection. `dT`/`dB` are the matching tangent axes
export const DETAIL_GLSL = `
uniform sampler2D tDet, tSno; vec4 gDet = vec4(.5); vec3 gT = vec3(1,0,0), gB = vec3(0,0,1);
void boxUv(vec3 p, vec3 n, out vec2 q, out vec2 gx, out vec2 gy) {
 vec3 a = abs(n), dx = dFdx(p), dy = dFdy(p);
 if (a.y > max(a.x, a.z)) { q = p.xz; gx = dx.xz; gy = dy.xz; gT = vec3(1,0,0); gB = vec3(0,0,1); }
 else if (a.x > a.z) { q = p.zy; gx = dx.zy; gy = dy.zy; gT = vec3(0,0,1); gB = vec3(0,1,0); }
 else { q = p.xy; gx = dx.xy; gy = dy.xy; gT = vec3(1,0,0); gB = vec3(0,1,0); }
}
// two scales of the same map hide the tiling
vec4 det2(sampler2D t, vec2 q, vec2 gx, vec2 gy, float s) {
 return .6 * textureGrad(t, q * s, gx * s, gy * s) + .4 * textureGrad(t, q.yx * s * .27 + .37, gx.yx * s * .27, gy.yx * s * .27);
}`;

// adds detail maps to a plain MeshStandardMaterial that has no snow. Object space, so it sticks to things that move
export function detailed(m, kind = 'stone', scale = 1, amt = .5) {
  const f = x => x.toFixed(3);
  m.onBeforeCompile = s => {
    s.uniforms.tDet = DETAIL[kind]; s.uniforms.tSno = DETAIL.snow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDP, vDN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDP = position; vDN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDP, vDN; uniform mat3 normalMatrix;' + DETAIL_GLSL)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
 { vec2 q, gx, gy; boxUv(vDP, vDN, q, gx, gy); gDet = det2(tDet, q, gx, gy, ${f(scale)}); }
 roughnessFactor = clamp(roughnessFactor + (gDet.b - .5) * .45, .05, 1.); diffuseColor.rgb *= .82 + .3 * gDet.a;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 normal = normalize(normal + normalMatrix * (gT * (gDet.r - .5) + gB * (gDet.g - .5)) * ${f(amt * 2)});`);
  };
  m.customProgramCacheKey = () => 'det' + kind + scale + amt; return m;
}

// ---- bakes a height canvas into a tangent-space normal map, and optionally a roughness map, on the GPU
const quad = new FullScreenQuad();
const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
function bake(w, h, tH, frag, k) {
  const rt = new THREE.WebGLRenderTarget(w, h, {depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8});
  const m = new THREE.ShaderMaterial({depthTest: false, depthWrite: false, uniforms: {t: {value: tH}, p: {value: new THREE.Vector2(1 / tH.image.width, 1 / tH.image.height)}, k: {value: k}}, vertexShader: VS, fragmentShader: 'uniform sampler2D t; uniform vec2 p; uniform float k; varying vec2 u; float H(float x, float y) { return texture2D(t, u + p * vec2(x, y)).r; }\n' + frag});
  quad.material = m; renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(null); m.dispose(); return rt.texture;
}
export function bakeNormal(tH, k = 3) {
  return bake(tH.image.width, tH.image.height, tH, `void main() {
 float x = H(1.,1.) + 2. * H(1.,0.) + H(1.,-1.) - H(-1.,1.) - 2. * H(-1.,0.) - H(-1.,-1.);
 float y = H(1.,1.) + 2. * H(0.,1.) + H(-1.,1.) - H(1.,-1.) - 2. * H(0.,-1.) - H(-1.,-1.);
 gl_FragColor = vec4(normalize(vec3(-vec2(x, y) * k * .25, 1.)) * .5 + .5, 1.); }`, k);
}
// height canvases draw glass almost black, which is how the roughness map finds it
export function bakeRough(tH) {
  return bake(tH.image.width / 2, tH.image.height / 2, tH, `void main() { float h = H(0.,0.); float wall = smoothstep(.15, .22, h);
 gl_FragColor = vec4(0., mix(.06, 1. - .22 * h, wall), 0., 1.); }`, 0);
}

// ---- image-based lighting. The HDRI lights every quality level. High adds a live HDR probe of the street around you
const FACE = 256; // both sources share a size, so swapping them never recompiles a shader
export const waterEnv = {value: null}; // open water always mirrors the HDRI: the street probe cannot see the lights across the river
let pmrem, cube, cubeCam, next, shown, base, hdrScene, hdrU, blend = 0, copyM;
let lastDawn = 0, lastStorm = 0, face = -1, probeAge = 1e9; const probeAt = new THREE.Vector3(1e9, 0, 0);
export async function buildEnv(skyU) {
  const hdr = await new RGBELoader().loadAsync(new URL('../data/env.hdr', import.meta.url).href);
  hdr.wrapS = THREE.RepeatWrapping;
  hdrU = {t: {value: hdr}, dawn: skyU.dawn, storm: UT.storm};
  hdrScene = new THREE.Scene();
  hdrScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({side: THREE.BackSide, depthWrite: false, uniforms: hdrU,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D t; uniform float dawn, storm; varying vec3 d;
 void main() { vec3 v = normalize(d); vec2 q = vec2(atan(v.z, v.x) * .15915494 + .5, asin(clamp(v.y, -1., 1.)) * .31830989 + .5);
 vec3 c = min(textureLod(t, q, 0.).rgb, vec3(40.)) * .17;
 float up = smoothstep(-.05, .3, v.y); c += vec3(.012, .020, .048) * up; // the photo's sky is black, ours is not
 c = mix(c, mix(vec3(.30, .24, .26), mix(vec3(1., .52, .32), vec3(.16, .22, .42), smoothstep(0., .5, v.y)), up), dawn * .6);
 c = mix(c, vec3(dot(c, vec3(.3, .59, .11))) * vec3(.9, 1., 1.15) + .03, storm * .5);
 gl_FragColor = vec4(c, 1.); }`})));
  pmrem = new THREE.PMREMGenerator(renderer);
  cube = new THREE.WebGLCubeRenderTarget(FACE, {type: THREE.HalfFloatType});
  cubeCam = new THREE.CubeCamera(.3, 600, cube); cubeCam.coordinateSystem = renderer.coordinateSystem; cubeCam.updateCoordinateSystem();
  copyM = new THREE.ShaderMaterial({depthTest: false, depthWrite: false, transparent: true, uniforms: {t: {value: null}, a: {value: 1}}, vertexShader: VS, fragmentShader: 'uniform sampler2D t; uniform float a; varying vec2 u; void main() { gl_FragColor = vec4(texture2D(t, u).rgb, a); }'});
  shootHdri(); shown = pmrem.fromCubemap(cube.texture); scene.environment = shown.texture; waterEnv.value = base.texture;
}
function withCube(f) {
  const a = renderer.shadowMap.autoUpdate, n = renderer.shadowMap.needsUpdate; renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  f(); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = a; renderer.shadowMap.needsUpdate = n;
}
function shootFace(s, i) { renderer.setRenderTarget(cube, i); renderer.clear(); renderer.render(s, cubeCam.children[i]) }
function shootHdri() {
  cubeCam.position.set(0, 0, 0); cubeCam.children.forEach(c => c.layers.set(0)); cubeCam.updateMatrixWorld(true);
  withCube(() => { for (let i = 0; i < 6; i++) shootFace(hdrScene, i) }); lastDawn = hdrU.dawn.value; lastStorm = hdrU.storm.value;
  base = pmrem.fromCubemap(cube.texture, base || null);
}
const skyMoved = () => Math.abs(hdrU.dawn.value - lastDawn) > .05 || Math.abs(hdrU.storm.value - lastStorm) > .2;
function filterCube() { next = pmrem.fromCubemap(cube.texture, next || null); copyM.uniforms.t.value = next.texture; blend = 1 }
// spreads the work out: one cube face per frame, then the filter, then a cross-fade so reflections never pop
export function envUpdate(dt, reflOn) {
  if (!shown) return;
  if (Q.probe) {
    probeAge += dt; if (face < 0 && blend <= 0 && skyMoved()) shootHdri();
    if (face < 0 && blend <= 0 && (probeAt.distanceToSquared(camera.position) > 300 || probeAge > 6)) {
      face = 0; probeAge = 0; probeAt.copy(camera.position); cubeCam.position.copy(camera.position); cubeCam.position.y = Math.max(2.6, camera.position.y);
      cubeCam.children.forEach(c => c.layers.set(1)); cubeCam.updateMatrixWorld(true);
    } else if (face >= 0 && face < 6) {
      const r = reflOn.value, sky = scene.userData.sky; reflOn.value = 0; sky.position.copy(cubeCam.position); sky.updateMatrixWorld();
      withCube(() => shootFace(scene, face)); reflOn.value = r; face++;
    } else if (face == 6) { face = -1; filterCube() }
  } else {
    face = -1; probeAt.x = 1e9;
    if (blend <= 0 && skyMoved()) { shootHdri(); filterCube() }
  }
  if (blend > 0) {
    blend -= dt * 1.6; copyM.uniforms.a.value = blend <= 0 ? 1 : Math.min(1, dt * 5);
    const ac = renderer.autoClear; renderer.autoClear = false; quad.material = copyM; renderer.setRenderTarget(shown); quad.render(renderer); renderer.setRenderTarget(null); renderer.autoClear = ac;
  }
}
// quality changed: drop the live probe and light from the HDRI again, or the other way round
export function envReset() { if (!shown) return; if (!Q.probe) { shootHdri(); filterCube() } else probeAge = 1e9 }
