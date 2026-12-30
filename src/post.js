import * as THREE from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {Q, UT, camera, renderer, scene} from './core.js';
import {NOISE_GLSL} from './materials.js';
import {MOON_DIR} from './pbr.js';
import {velocityUpdate} from './real.js';

// ===== POST: scene -> AO + contact shadows -> velocity -> TAA -> motion blur or DOF -> particles -> bloom -> exposure -> film =====
export const NB_ = 8; // how many moving objects get their own velocity
const quad = new FullScreenQuad(), HF = THREE.HalfFloatType;
const VS = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const target = o => new THREE.WebGLRenderTarget(4, 4, {type: HF, depthBuffer: false, ...o});
const mats = () => ({value: Array.from({length: NB_}, () => new THREE.Matrix4())}), vecs = n => ({value: Array.from({length: n}, () => new THREE.Vector3())});

// uniforms shared by every pass
export const U = {
  tZ: {value: null}, px: {value: new THREE.Vector2()}, iP: {value: new THREE.Matrix4()}, P0: {value: new THREE.Matrix4()},
  iVP: {value: new THREE.Matrix4()}, cVP: {value: new THREE.Matrix4()}, pVP: {value: new THREE.Matrix4()},
  bI: mats(), bP: mats(), bH: vecs(NB_), bC: vecs(NB_), nB: {value: 0},
  moonV: {value: new THREE.Vector3()}, lampV: vecs(6), fr: {value: 0}, sh: {value: .5}, reset: {value: 1}
};
const HEAD = `uniform highp sampler2D tZ; uniform mat4 iP, P0; uniform vec2 px; uniform float fr; varying vec2 u;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
// always reads from texel centres: rounding on an edge would shift depth and position apart
vec3 vpos(vec2 q) { q = (floor(q * px) + .5) / px; vec4 p = iP * vec4(vec3(q, texture2D(tZ, q).r) * 2. - 1., 1.); return p.xyz / p.w; }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
`;
const pass = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({uniforms: {...U, ...uniforms}, defines, vertexShader: VS, fragmentShader: HEAD + fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending});

let sceneRT, aoRT, aoRT2, velRT, hist, workRT, expo, flip = 0, bloomP, fxScene;
export let film, ready = false;
const M = {};
export function buildPost(particles) {
  sceneRT = new THREE.WebGLRenderTarget(4, 4, {type: HF}); sceneRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); U.tZ.value = sceneRT.depthTexture;
  aoRT = target(); aoRT2 = target(); velRT = target({format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
  hist = [target(), target()]; workRT = target(); expo = [target(), target()]; for (const e of expo) e.setSize(1, 1);
  fxScene = new THREE.Scene(); fxScene.add(...particles);
  bloomP = new UnrealBloomPass(new THREE.Vector2(256, 256), .26, .8, 1.1);

  // ground-truth AO plus two short ray marches: towards the moon and towards the closest street light
  M.ao = pass({}, `uniform vec3 moonV, lampV[6];
 float march(vec3 P, vec3 L, float len, float j) {
  float D = -P.z; for (int i = 0; i < 9; i++) { vec3 s = P + L * len * (float(i) + j) / 9.; vec4 c = P0 * vec4(s, 1.); vec2 q = c.xy / c.w * .5 + .5;
   if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) break; float d = vpos(q).z - s.z;
   if (d > .012 + D * .0025 && d < .3 + D * .02) return 1. - float(i) / 13.; } return 0.; }
 void main() {
  vec2 uc = (floor(gl_FragCoord.xy) * 2. + .5) / px; float z = texture2D(tZ, uc).r; vec3 P = vpos(uc); float D = -P.z; if (z >= 1. || D > 120.) { gl_FragColor = vec4(1., 0., 0., 999.); return; }
  vec2 e = 1. / px; vec3 r = vpos(uc + vec2(e.x, 0.)) - P, l = P - vpos(uc - vec2(e.x, 0.)), t = vpos(uc + vec2(0., e.y)) - P, b = P - vpos(uc - vec2(0., e.y));
  vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)), V = normalize(-P);
  float n1 = fract(ign(gl_FragCoord.xy) + fr * .61803399), n2 = fract(ign(gl_FragCoord.yx + 17.) + fr * .75487767), R = 1.1, vis = 0.;
  float rad = min(R * P0[1][1] * .5 / D, .22);
  for (int i = 0; i < SLICES; i++) {
   float ph = (float(i) + n1) * 3.14159265 / float(SLICES); vec2 w = vec2(cos(ph), sin(ph)); vec3 dv = vec3(w, 0.);
   vec3 ax = normalize(cross(dv, V)), pn = N - ax * dot(N, ax); float ln = length(pn) + 1e-5, cn = clamp(dot(pn, V) / ln, 0., 1.);
   float n = sign(dot(dv - dot(dv, V) * V, pn)) * acos(cn);
   for (int s = 0; s < 2; s++) { float sg = s == 0 ? -1. : 1., ch = -1.;
    for (int k = 0; k < 4; k++) { float f = (float(k) + n2) / 4.; f *= f; vec2 o = sg * w * (f * rad * vec2(px.y / px.x, 1.) + e * 1.5);
     vec3 S = vpos(uc + o) - P; float d2 = dot(S, S), d = sqrt(d2) + 1e-5; ch = max(ch, mix(-1., dot(S / d, V), clamp(1.25 - d2 / (R * R), 0., 1.))); }
    float h = n + clamp(sg * acos(clamp(ch, -1., 1.)) - n, -1.5707963, 1.5707963); vis += ln * (cn + 2. * h * sin(n) - cos(2. * h - n)) * .25; } }
  vis /= float(SLICES); vis = mix(pow(clamp(vis, 0., 1.), 1.25), 1., smoothstep(70., 120., D));
  float cs = 0., cl = 0.; if (D < 45.) { float fade = 1. - smoothstep(30., 45., D); vec3 O = P + N * (.008 + D * .0015);
   if (dot(N, moonV) > .02) cs = march(O, moonV, .4 + D * .025, n1) * fade;
   vec3 best = vec3(0.); float bw = 0.; for (int i = 0; i < 6; i++) { vec3 L = lampV[i] - P; float w = max(dot(N, normalize(L)), 0.) / (4. + dot(L, L)); if (w > bw) { bw = w; best = L; } }
   if (bw > .002) cl = march(O, normalize(best), .55 + D * .02, n2) * fade * smoothstep(.002, .02, bw); }
  gl_FragColor = vec4(vis, cs, cl, D); }`, {SLICES: 2});
  M.blur = pass({t: {value: null}}, `uniform sampler2D t; void main() { vec2 e = 2. / px; vec4 c = texture2D(t, u); vec3 a = vec3(0.); float n = 1e-4;
  // 4x4 covers one full period of the noise
  for (int i = -1; i <= 2; i++) for (int j = -1; j <= 2; j++) { vec4 s = texture2D(t, u + vec2(i, j) * e); float w = exp(-abs(s.a - c.a) * 14. / (.4 + c.a * .12)); a += s.rgb * w; n += w; }
  gl_FragColor = vec4(a / n, c.a); }`);

  // screen motion of every pixel: camera motion from depth, plus the rigid motion of nearby cars, people and the sleigh
  M.vel = pass({}, `uniform mat4 iVP, cVP, pVP, bI[${NB_}], bP[${NB_}]; uniform vec3 bH[${NB_}], bC[${NB_}]; uniform int nB;
 void main() { vec4 w = iVP * vec4(vec3(u, texture2D(tZ, u).r) * 2. - 1., 1.); w /= w.w; vec4 o = w;
  for (int i = 0; i < ${NB_}; i++) { if (i >= nB) break; vec3 l = (bI[i] * w).xyz, d = abs(l - bC[i]) - bH[i]; if (max(d.x, max(d.y, d.z)) < 0.) { o = bP[i] * vec4(l, 1.); break; } }
  vec4 a = cVP * w, b = pVP * vec4(o.xyz, 1.); vec2 v = b.w > 0. ? (a.xy / a.w - b.xy / b.w) * .5 : vec2(0.); gl_FragColor = vec4(v, 0., 1.); }`);

  M.taa = pass({t: {value: null}, tH: {value: null}, tV: {value: null}, tA: {value: null}}, `uniform sampler2D t, tH, tV, tA; uniform float reset;
 vec3 enc(vec3 c) { c = clamp(c, 0., 60.); c /= 1. + lum(c); return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
 vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0.); return c / max(1. - lum(c), .012); }
 vec3 occl() { // depth-aware upsample of the half-size AO
  float D = -vpos(u).z; vec2 h = px * .5, f = fract(u * h - .5), b = (floor(u * h - .5) + .5) / h; vec3 a = vec3(0.); float n = 1e-4;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1); vec4 s = texture2D(tA, b + o / h); vec2 q = mix(1. - f, f, o); float w = (q.x * q.y + .01) * exp(-abs(s.a - D) * 6. / (.3 + D * .06)) + 1e-5; a += s.rgb * w; n += w; } return a / n; }
 // 5-tap Catmull-Rom keeps history sharp while it is resampled
 vec3 history(vec2 q) { vec2 p = q * px, c = floor(p - .5) + .5, f = p - c, f2 = f * f, f3 = f2 * f;
  vec2 w0 = f2 - .5 * (f3 + f), w1 = 1.5 * f3 - 2.5 * f2 + 1., w3 = .5 * (f3 - f2), w2 = 1. - w0 - w1 - w3, w = w1 + w2, m = (c + w2 / w) / px, a = (c - 1.) / px, b = (c + 2.) / px;
  vec4 s = vec4(texture2D(tH, vec2(m.x, a.y)).rgb, 1.) * w.x * w0.y + vec4(texture2D(tH, vec2(a.x, m.y)).rgb, 1.) * w0.x * w.y + vec4(texture2D(tH, m).rgb, 1.) * w.x * w.y + vec4(texture2D(tH, vec2(b.x, m.y)).rgb, 1.) * w3.x * w.y + vec4(texture2D(tH, vec2(m.x, b.y)).rgb, 1.) * w.x * w3.y; return max(s.rgb / s.a, 0.); }
 void main() { vec2 e = 1. / px; vec3 o = occl(), raw = texture2D(t, u).rgb;
  // light sources are not darkened by occlusion
  float k = 1. - smoothstep(.7, 2.5, lum(raw)); float occ = mix(1., mix(o.r, 1., .08) * (1. - .34 * o.g) * (1. - .48 * o.b), k);
  vec3 c = enc(raw * occ), m1 = c, m2 = c * c; vec2 near = u; float nz = texture2D(tZ, u).r;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { if (i == 0 && j == 0) continue; vec2 q = u + vec2(i, j) * e; vec3 s = enc(texture2D(t, q).rgb * occ); m1 += s; m2 += s * s; if (i * j != 0) { float z = texture2D(tZ, q).r; if (z < nz) { nz = z; near = q; } } }
  m1 /= 9.; vec3 sd = sqrt(max(m2 / 9. - m1 * m1, 0.)) * 1.15 + 1e-4; sd = max(sd, vec3(.07, .02, .02) * m1.x); // leaves room for AO noise to average out
 
  vec2 v = texture2D(tV, near).rg, q = u - v; if (reset > .5 || q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) { gl_FragColor = vec4(dec(c), 1.); return; }
  vec3 h = enc(history(q)), d = (h - m1) / sd; float x = max(abs(d.x), max(abs(d.y), abs(d.z))); if (x > 1.) h = m1 + (h - m1) / x;
  float a = mix(.07, .18, smoothstep(2., 30., length(v * px))); gl_FragColor = vec4(dec(mix(h, c, a)), 1.); }`);

  // reconstruction filter: blurs along the strongest nearby motion, and depth decides what may smear over what
  M.motion = pass({t: {value: null}, tV: {value: null}}, `uniform sampler2D t, tV; uniform float sh;
 void main() { vec2 as = vec2(px.y / px.x, 1.), vc = texture2D(tV, u).rg * sh, v = vc; float j = ign(gl_FragCoord.xy + fr * 7.13) - .5;
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854 + j; vec2 s = texture2D(tV, clamp(u + vec2(cos(a), sin(a)) * as * (i % 2 == 0 ? .022 : .010), 0., 1.)).rg * sh; if (dot(s, s) > dot(v, v) * 1.3) v = s; }
  float l = length(v / as); vec3 c = texture2D(t, u).rgb; if (l < .0012) { gl_FragColor = vec4(c, 1.); return; } if (l > .055) v *= .055 / l; l = min(l, .055);
  float zc = -vpos(u).z, lc = min(length(vc / as), .055); vec3 sum = c; float n = 1.;
  for (int i = 0; i < 11; i++) { float k = (float(i) + .5 + j) / 11. - .5; vec2 q = clamp(u + v * k, .001, .999); float zs = -vpos(q).z, ls = min(length(texture2D(tV, q).rg * sh / as), .055), d = abs(k) * l, so = .15 + .02 * min(zc, zs);
   float front = clamp(1. - (zs - zc) / so, 0., 1.), back = clamp(1. - (zc - zs) / so, 0., 1.);
   float w = front * clamp(1.5 - d * 2. / (ls + 1e-5), 0., 1.) + back * clamp(1.5 - d * 2. / (lc + 1e-5), 0., 1.); w = min(w, 1.); sum += min(texture2D(t, q).rgb, vec3(24.)) * w; n += w; }
  gl_FragColor = vec4(sum / n, 1.); }`);
  M.dof = pass({t: {value: null}, focus: {value: 3}}, `uniform sampler2D t; uniform float focus; float coc(float d) { return clamp((abs(d - focus) - .7) / d * 1.1, 0., 1.) * .011; }
 void main() { float D = -vpos(u).z, r = coc(D), a = ign(gl_FragCoord.xy + fr * 7.13) * 6.283; vec3 c = texture2D(t, u).rgb; float n = 1.; vec2 as = vec2(px.y / px.x, 1.);
  for (int i = 0; i < 28; i++) { float f = sqrt((float(i) + .5) / 28.) * .011, g = a + float(i) * 2.39996; vec2 q = u + vec2(cos(g), sin(g)) * f * as; float d = -vpos(q).z, s = coc(d); if (d > D) s = min(s, r); float w = smoothstep(f * .8, f * 1.1 + 1e-4, s); c += min(texture2D(t, q).rgb, vec3(24.)) * w; n += w; }
  gl_FragColor = vec4(c / n, 1.); }`);
  M.copy = pass({t: {value: null}}, 'uniform sampler2D t; void main() { gl_FragColor = vec4(clamp(texture2D(t, u).rgb, 0., 60.), 1.); }');
  // the eye adapts slowly, within a narrow range so night stays night
  M.expo = pass({t: {value: null}, tP: {value: null}, k: {value: 1}}, `uniform sampler2D t, tP; uniform float k; void main() { float s = 0., n = 0.;
  for (int i = 0; i < 12; i++) for (int j = 0; j < 8; j++) { vec2 q = (vec2(i, j) + .5) / vec2(12., 8.); float w = 1.2 - length(q - .5); s += log(clamp(lum(texture2D(t, q).rgb), .004, 4.)) * w; n += w; }
  float e = clamp(pow(.095 / exp(s / n), .35), .82, 1.35); gl_FragColor = vec4(mix(texture2D(tP, vec2(.5)).r, e, k)); }`);

  film = pass({t: {value: null}, tE: {value: null}, time: UT.time, cold: {value: 0}, hurt: {value: 0}, boost: {value: 0}, sharp: {value: .5}, ex: {value: 1.42}}, `uniform sampler2D t, tE; uniform float time, cold, hurt, boost, sharp, ex; ${NOISE_GLSL}
 vec3 fit(vec3 v) { return (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); }
 vec3 aces(vec3 c) { c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = fit(c); return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
 vec3 sq(vec3 c) { return c / (1. + lum(c)); }
 void main() { vec2 d = u - .5, e = 1. / px; float r = dot(d * vec2(1., .85), d * vec2(1., .85)); vec2 o = d * r * (.002 + .034 * boost);
  vec3 c = texture2D(t, u).rgb; c.r = texture2D(t, u - o).r; c.b = texture2D(t, u + o).b;
  // contrast-adaptive sharpening gives back the crispness TAA takes
  if (sharp > 0.) { vec3 m = sq(texture2D(t, u).rgb), a = sq(texture2D(t, u + vec2(e.x, 0.)).rgb), b = sq(texture2D(t, u - vec2(e.x, 0.)).rgb), f = sq(texture2D(t, u + vec2(0., e.y)).rgb), g = sq(texture2D(t, u - vec2(0., e.y)).rgb);
   float lo = lum(min(m, min(min(a, b), min(f, g)))), hi = lum(max(m, max(max(a, b), max(f, g)))), w = -sharp * .2 * sqrt(clamp(min(lo, 1. - hi) / max(hi, .001), 0., 1.));
   float lm = lum(m), ls = (lm + w * (lum(a) + lum(b) + lum(f) + lum(g))) / (1. + 4. * w); c *= clamp(ls / max(lm, .0005), .6, 1.6); }
  c = aces(c * ex / .6 * texture2D(tE, vec2(.5)).r); c = mix(c * 12.92, 1.055 * pow(c, vec3(.41666)) - .055, step(.0031308, c));
  float l = dot(c, vec3(.3, .59, .11)); c = mix(c, c * vec3(.90, .99, 1.12), smoothstep(.45, .0, l) * .6); c = mix(c, c * vec3(1.08, 1., .90), smoothstep(.35, .9, l) * .7); c = mix(vec3(l), c, 1.1); c = mix(c, c * c * (3. - 2. * c), .22); c *= 1. - r * .85;
  float f = smoothstep(.62, 1.05, length(d * vec2(1.7, 1.9)) + .45 * fb(u * vec2(px.x / px.y, 1.) * 9.) - .25) * cold; c = mix(c, vec3(.80, .9, 1.), f * .75); c = mix(c, vec3(.6, .03, .02), hurt * smoothstep(.12, .5, r));
  c += (hh(u * 917. + fract(time) * 7.) - .5) * .022; gl_FragColor = vec4(c, 1.); }`);
  ready = true;
}
export function sizePost() {
  const s = renderer.getDrawingBufferSize(U.px.value), w = s.x, h = s.y, hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
  for (const t of [sceneRT, workRT]) t.setSize(w, h);
  // the low setting never touches these, so do not hold memory for them
  const f = Q.taa ? [w, h] : [4, 4], g = Q.taa ? [hw, hh] : [4, 4]; for (const t of [velRT, ...hist]) t.setSize(...f); for (const t of [aoRT, aoRT2]) t.setSize(...g);
  bloomP.setSize(w, h); if (M.ao.defines.SLICES !== Q.ao && Q.ao) { M.ao.defines.SLICES = Q.ao; M.ao.needsUpdate = true }
  film.uniforms.sharp.value = Q.taa ? .55 : 0; U.reset.value = 1;
}
const draw = (m, rt, o = {}) => { for (const k in o) m.uniforms[k].value = o[k]; quad.material = m; renderer.setRenderTarget(rt); quad.render(renderer) };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r };
const _v = new THREE.Vector3();
export function renderPost(dt, lamps, focus) {
  const px = U.px.value, fr = U.fr.value = (U.fr.value + 1) % 64; camera.updateMatrixWorld();
  if (velocityUpdate(U, dt)) U.reset.value = 1;
  const e = camera.projectionMatrix.elements, e8 = e[8], e9 = e[9];
  if (Q.taa) { // sub-pixel camera jitter that TAA integrates
    e[8] += (halton(fr % 8 + 1, 2) - .5) * 2 / px.x; e[9] += (halton(fr % 8 + 1, 3) - .5) * 2 / px.y; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  U.P0.value.copy(camera.projectionMatrix); U.iP.value.copy(camera.projectionMatrixInverse); U.iVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
  U.moonV.value.copy(MOON_DIR).transformDirection(camera.matrixWorldInverse); lamps.forEach((l, i) => U.lampV.value[i].copy(l.position).applyMatrix4(camera.matrixWorldInverse));
  renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera);
  let img = sceneRT;
  if (Q.taa) {
    draw(M.ao, aoRT); draw(M.blur, aoRT2, {t: aoRT.texture}); draw(M.vel, velRT);
    flip ^= 1; draw(M.taa, hist[flip], {t: sceneRT.texture, tH: hist[flip ^ 1].texture, tV: velRT.texture, tA: aoRT2.texture}); img = hist[flip];
    if (focus) draw(M.dof, workRT, {t: img.texture, focus: _v.copy(focus).applyMatrix4(camera.matrixWorldInverse).z * -1}); else draw(M.motion, workRT, {t: img.texture, tV: velRT.texture});
  } else draw(M.copy, workRT, {t: img.texture});
  e[8] = e8; e[9] = e9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(workRT); renderer.render(fxScene, camera);
  draw(M.expo, expo[fr & 1], {t: workRT.texture, tP: expo[fr & 1 ^ 1].texture, k: U.reset.value ? 1 : 1 - Math.exp(-dt * 1.3)});
  renderer.autoClear = ac; bloomP.render(renderer, null, workRT, dt, false);
  draw(film, null, {t: workRT.texture, tE: expo[fr & 1].texture}); U.reset.value = 0;
}
// particles skip the depth test and fade out softly where they meet a surface instead
export const softU = () => ({tZ: U.tZ, px2: U.px, iP: U.iP});
export const SOFT_GLSL = 'uniform highp sampler2D tZ; uniform vec2 px2; uniform mat4 iP; float soft(float z, float w) { vec2 q = gl_FragCoord.xy / px2; vec4 p = iP * vec4(vec3(q, texture2D(tZ, q).r) * 2. - 1., 1.); return clamp((-p.z / p.w - z) / w, 0., 1.); }\n';
