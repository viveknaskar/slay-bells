import {clamp, lerp, sstep} from './chars.js';

// ===== FACES: a sculpted head plus fine features painted per pixel =====
// Everything is placed in "canonical" head space: metres from the head centre, before a character's own
// proportions are applied. The mesh carries those coordinates along, so painted lips, brows and creases
// always sit exactly on the sculpted ones, whatever shape the face is.
export const HC = [0, 1.672, -.012];
const EYE = [.0325, .006, .0608], ER = .0128;
const g1 = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s));
const g2 = (x, y, cx, cy, sx, sy = sx) => g1(x, cx, sx) * g1(y, cy, sy);

export function makeFace(o) {
  const fem = !!o.fem, ch = o.chub || 0;
  // jaw: squareness, cheek: cheekbones, nw/np/nl: nose width, projection and length, lip: fullness, eye: openness,
  // brow: thickness, tilt: + is a frown, smile: + lifts the corners, age: creases
  const F = {jaw: fem ? .1 : .6, cheek: .6, nw: fem ? .88 : 1, np: fem ? .9 : 1, nl: 0, lip: fem ? 1.2 : .9, eye: fem ? 1.1 : .95, brow: fem ? .4 : .75, tilt: 0, smile: .25, age: 0, ...o.f};

  // undeformed skull point -> canonical point (jaw taper)
  const canon = p => {
    const y = p[1] - HC[1], z = p[2] - HC[2], j = sstep(y, 0, -.115);
    return [p[0] * (1 - j * (.3 - ch * .2 + (fem ? .07 : 0) - F.jaw * .05)), y, z * (1 - j * .08) + j * .01 * sstep(z, -.01, .05)];
  };
  const relief = (x, y) => {
    const ax = Math.abs(x);
    // nose: a straight bridge that widens and rises to the tip, then turns under
    const t = clamp((.016 - y) / .043), nw = lerp(.0052, .0078, t) * F.nw;
    let h = lerp(.0055, .0205, t ** 1.2) * F.np * sstep(y, .036, .012) * sstep(y - 34 * x * x, -.0425, -.0275) * g1(x, 0, nw);
    h += .0045 * F.np * g2(x, y, 0, -.0255, .0062, .0058) + .0105 * g2(ax, y, .0122 * F.nw, -.0315, .0036, .0044) - .0035 * g2(ax, y, .0178 * F.nw, -.030, .0026, .006) - .0015 * g2(ax, y, .0085 * F.nw, -.0235, .002, .004);
    // brow ridge, eye sockets, cheekbones and the hollows below them
    h += (fem ? .004 : .0085) * g2(ax, y, .029, .0275, .022, .0065) - .0135 * g2(ax, y, .0325, .006, .0165, .0125) - .004 * g2(ax, y, .017, .010, .005, .008);
    h += (.0055 * F.cheek + ch * .011) * g2(ax, y, .046, -.02, .014, .012) - .0055 * F.cheek * (1 - ch) * g2(ax, y, .046, -.052, .012, .014);
    // fold from the nostril to the corner of the mouth
    h -= (.0012 + .0022 * F.age + .001 * ch) * Math.exp(-((ax - (.0185 + (-.032 - y) * .42)) ** 2) / (2 * .0022 ** 2)) * sstep(y, -.026, -.036) * sstep(y, -.068, -.056);
    // mouth: philtrum, two lips, the line between them, the fold above the chin
    const w = clamp(1 - (ax / .0245) ** 2);
    h += .0045 * g2(x, y, 0, -.061, .026, .013) - .0014 * g2(x, y, 0, -.0475, .0026, .0055);
    h += F.lip * w * (.0042 * g1(y, -.0592, .0026) + .0052 * g1(y, -.0688, .0034)) - .0042 * Math.sqrt(w) * g1(y, -.0634, .0011) - .0022 * g2(ax, y, .0255, -.0635, .0028, .003);
    h += -.0045 * g2(x, y, 0, -.0795, .018, .0045) + (fem ? .0075 : .0105) * g2(x, y, 0, -.099, .017 + F.jaw * .005, .011);
    return h;
  };
  // canonical point -> this character's head
  const shape = q => {
    let [x, y, z] = q; const ax = Math.abs(x), f = sstep(z, -.01, .05);
    z += f * relief(x, y);
    x += Math.sign(x) * sstep(z, -.05, .02) * (ch * .016 * g1(y, -.045, .03) + F.jaw * .0075 * g1(y, -.066, .017) * sstep(ax, .025, .05) + F.cheek * .002 * g1(y, -.014, .012) * sstep(ax, .03, .06));
    y += f * (F.smile * .0055 * g2(ax, y, .024, -.063, .009, .008) - F.nl * .004 * g2(x, y, 0, -.028, .012, .012));
    y += f * F.tilt * .006 * (g2(ax, y, .05, .028, .012, .008) - g2(ax, y, .013, .028, .010, .008));
    return [x, HC[1] + y, HC[2] + z];
  };
  return {F, canon, shape, face: p => shape(canon(p))};
}

const mul = (c, k) => c.map((v, i) => v * (k[i] ?? k));
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], clamp(t)));

export function addHead(B, o, fc, {skin, hair, lip, brow, eye}, SKIN, EYEM) {
  const fem = !!o.fem, {F} = fc, W = [[5, 1]], kind = 1 + .9 * clamp(F.brow);
  // men's lips stay close to their skin tone
  B.lip = [...mix3(mul(skin, [.82, .55, .5]), lip, fem ? .8 : .3), o.stubble || 0]; B.brow = [...brow, F.age];
  const tone = q => {
    const [x, y, z] = q, ax = Math.abs(x); if (z < .012) return o.hat ? mix3(skin, hair, .92 * sstep(y + .5 * z, -.03, -.008) * sstep(z, .012, .002)) : skin; // cropped hair below a hat
    const flush = .3 * g2(ax, y, .046, -.024, .015, .013) * (1 + (o.redNose ? .8 : 0)) + (o.redNose ? .7 : .28) * g2(x, y, 0, -.027, .012, .009);
    return mix3(skin, mul(skin, [1.04, .6, .52]), flush);
  };
  // rows bunch up around the eyes, nose and mouth; columns bunch up at the front
  const N = 96, M = 78, T = [0]; let acc = 0; const cum = [0], K = 400;
  for (let i = 1; i <= K; i++) { const y = -Math.cos((i - .5) / K * Math.PI) * .118; acc += 1 + 2.4 * sstep(y, -.112, -.09) * sstep(y, .05, .03) + 1.8 * g1(y, -.063, .012) + g1(y, -.032, .008); cum.push(acc) }
  for (let i = 1, k = 0; i <= M; i++) { const want = acc * i / M; while (k < K && cum[k + 1] < want) k++; T.push(Math.min(1, (k + (want - cum[k]) / ((cum[k + 1] - cum[k]) || 1)) / K)) }
  const S = B.p.length / 3;
  for (const u of T) {
    const t = u * Math.PI, s = Math.max(.02, Math.sin(t)) ** .8;
    for (let j = 0; j < N; j++) {
      const a0 = j / N * Math.PI * 2, a = a0 + .62 * Math.cos(a0), c = Math.cos(a), d = Math.sin(a);
      const q = fc.canon([HC[0] + c * .074 * s, HC[1] - Math.cos(t) * .118, HC[2] + d * (d > 0 ? .088 : .1) * s]);
      B.v(fc.shape(q), tone(q), SKIN, W, [q[0], q[1], q[2] > .004 ? kind : 0]);
    }
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const a = S + i * N + j, b = S + i * N + (j + 1) % N; B.i.push(a, a + N, b, b, a + N, b + N) }

  for (const s of [1, -1]) {
    const E = [EYE[0] * s, HC[1] + EYE[1], HC[2] + EYE[2]];
    // eyeball: the iris is painted by the shader, in units of the eye's radius
    const e0 = B.p.length / 3; B.ball(E, [ER, ER, ER], eye, EYEM, () => W, 20);
    for (let i = e0; i < B.p.length / 3; i++) { const x = (B.p[i * 3] - E[0]) / ER, y = (B.p[i * 3 + 1] - E[1]) / ER, front = B.p[i * 3 + 2] > E[2]; B.f[i * 3] = front ? x * s : 3 * s; B.f[i * 3 + 1] = y; B.f[i * 3 + 2] = 3 }
    // eyelids: two shells around the eyeball that leave an almond opening
    const lidc = fem ? mix3(mul(skin, .8), lip, .16) : mul(skin, [.86, .79, .76]), lash = [.012, .008, .007], nu = 22;
    for (const up of [1, -1]) {
      const rows = up > 0 ? [0, fem ? .13 : .075, fem ? .17 : .11, .3, .46, .56, .8, 1.1] : [0, .05, .1, .3, .55, .9], b0 = B.p.length / 3;
      rows.forEach((d, v) => { for (let i = 0; i <= nu; i++) {
        const ph = (i / nu * 2 - 1) * 1.5, out = ph * s, k = clamp(1 - Math.abs((ph - .06 * s) / 1.17) ** 2.1);
        const edge = .1 * out + (up > 0 ? .43 * F.eye * k ** .8 : -.36 * F.eye * k) - F.tilt * .1 * (up > 0 ? 1 - out * .5 : 0);
        const th = clamp(edge + up * d, -1.5, 1.5), r = ER * (v == 0 ? 1.012 : up > 0 && v == 4 ? 1.075 : v == 1 ? 1.085 : 1.12);
        const dark = up > 0 ? v < 2 : v == 0 && fem && out > .1;
        B.v([E[0] + r * Math.sin(ph) * Math.cos(th), E[1] + r * Math.sin(th), E[2] + r * Math.cos(ph) * Math.cos(th)],
          dark && k > .02 ? lash : up > 0 && v == 4 ? mul(lidc, .62) : up < 0 && v == 0 ? mul(skin, [.95, .62, .58]) : up > 0 ? lidc : mul(skin, [.93, .86, .84]), SKIN, W);
      } });
      const n = nu + 1; for (let v = 0; v < rows.length - 1; v++) for (let i = 0; i < nu; i++) { const a = b0 + v * n + i; up > 0 ? B.i.push(a, a + 1, a + n, a + 1, a + n + 1, a + n) : B.i.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) }
    }
    if (o.hairS == 'long') continue;
    // ear: rolled rim around a hollow, with a lobe
    const ear = [.0745 * s, HC[1] - .004, HC[2] - .012];
    B.ball(ear, [.0085, .031, .0185], p => { const y = (p[1] - ear[1]) / .031, z = (p[2] - ear[2]) / .0185; return mul(skin, 1 - .5 * g2(z, y, .15, .05, .38, .42)).map((v, i) => i ? v * .86 : v) }, SKIN, () => W, 22, p => {
      const y = (p[1] - ear[1]) / .031, z = (p[2] - ear[2]) / .0185, outer = (p[0] - ear[0]) * s > 0, r = Math.hypot(y, z);
      const x = p[0] + s * (outer ? .0045 * g1(r, .82, .16) - .0075 * g2(z, y, .15, .05, .36, .42) : 0) + s * .006 * sstep(z, .4, -1);
      return [x, p[1], p[2] - y * .006 + (y < -.5 ? .003 : 0)];
    });
  }
}

// glasses: rims follow the eye line and the arms run back to the ears
export function addGlasses(B, o, METAL) {
  const X = [1, 0, 0], Y = [0, 1, 0], W = () => [[5, 1]], at = (x, y, z) => [x, HC[1] + y, HC[2] + z];
  const dark = [.012, .012, .015], gold = [.56, .33, .08], c = o.shades ? dark : gold;
  const tube = (pts, r, closed) => { // round tube through points that lie roughly in a plane facing z
    const n = pts.length, b0 = B.p.length / 3, m = 7;
    pts.forEach((p, i) => { const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = [0, 1, 2].map(k => b[k] - a[k]), L = Math.hypot(...d) || 1; d.forEach((_, k) => d[k] /= L);
      const up = Math.abs(d[2]) > .8 ? Y : [0, 0, 1], u = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]], q = Math.hypot(...u) || 1; u.forEach((_, k) => u[k] /= q); const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      for (let j = 0; j < m; j++) { const t = j / m * 6.2832, C = Math.cos(t) * r, S = Math.sin(t) * r; B.v([0, 1, 2].map(k => p[k] + u[k] * C + v[k] * S), c, METAL, [[5, 1]]) } });
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < m; j++) { const a = b0 + i * m + j, b = b0 + i * m + (j + 1) % m, e = (i + 1) % n * m + b0; B.i.push(a, b, e + j, b, e + (j + 1) % m, e + j) }
  };
  const w = o.shades ? .0245 : .0205, h = o.shades ? .0175 : .0165, e = o.shades ? 3 : 2.2, cy = o.shades ? .003 : .001, bow = x => .0985 - Math.max(0, Math.abs(x) - .02) * .32;
  for (const s of [1, -1]) {
    const rim = []; for (let i = 0; i < 30; i++) { const t = i / 30 * 6.2832, C = Math.cos(t), S = Math.sin(t), x = .0335 * s + Math.sign(C) * Math.abs(C) ** (2 / e) * w, y = Math.sign(S) * Math.abs(S) ** (2 / e) * h * (o.shades && S < 0 ? 1.08 : 1); rim.push(at(x, cy + y, bow(x))) }
    tube(rim, o.shades ? .0019 : .0011, true);
    if (o.shades) B.loft([[-.0012, .98], [.0008, .9], [.0016, .6], [.0019, .3], [.002, .02]].map(([z, k]) => ({c: at(.0335 * s, cy, z), a: w * k, b: h * k, e})), X, Y, {n: 26, col: dark, mat: [.06, 0, 0], wt: W, cap0: false, cap1: false, disp: p => [p[0], p[1], p[2] + bow(p[0])]});
    const ox = .0335 + w; tube([at(ox * s, cy + .005, bow(ox)), at((ox + .006) * s, cy + .006, bow(ox) - .004), at(.0735 * s, .008, .045), at(.0785 * s, .008, .0), at(.0785 * s, .002, -.022)], o.shades ? .0019 : .0012);
  }
  tube([-.0145, -.007, 0, .007, .0145].map(x => at(x, cy + .005 + (1 - (x / .0145) ** 2) * .003, .1 + (1 - (x / .0145) ** 2) * .003)), o.shades ? .0018 : .0012);
}

// ---- shader half: vFace.xy = canonical position, vFace.z = 0 nothing, 1..2 skin (the fraction is brow thickness), 3 eyeball
export const FACE_VARY = `varying vec3 vFace;varying vec4 vLip,vBrow;`;
export const FACE_GLSL = `
float faceH=0.,faceR=0.;
float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));}
float line(float d,float r,float w){r+=w*.5;return exp(-d*d/(r*r))*min(1.,(r-w*.5)/r+.25);}
void paintFace(inout vec3 c,float w){
 vec2 p=vFace.xy;float a=abs(p.x);
 if(vFace.z>2.5){
  float r=length(p),an=atan(p.y,p.x),st=.5+.5*sin(an*23.+3.*sin(an*7.));
  vec3 iris=c*mix(1.5,3.2,smoothstep(.2,.42,r))*(.65+.6*st)+c.brg*.12;
  iris*=1.-.75*smoothstep(.40,.50,r);
  vec3 white=mix(vec3(.72,.69,.66),vec3(.62,.34,.30),smoothstep(.62,1.,r)*.7);
  c=mix(iris,white,smoothstep(.485-w,.515+w,r));c*=smoothstep(.17-w,.20+w,r)*.97+.01;
  c*=1.-.62*smoothstep(.05,.55,p.y);return;}
 if(vFace.z<.95)return;
 float thick=(vFace.z-1.)/.9,age=vBrow.a,y=p.y;vec3 lipc=vLip.rgb*vLip.rgb,browc=vBrow.rgb*vBrow.rgb;
 float rel=a/(.074*pow(max(.05,1.-pow(y/.118,2.)),.4)*(1.-.27*smoothstep(0.,-.115,y))),front=smoothstep(1.,.82,rel);
 float grain=n3(vec3(p*1500.,1.)),near=(1.-smoothstep(.0006,.0022,w))*front;
 // soft occlusion where the form turns in: eye sockets, beside the bridge, under nose, lip and cheekbones
 float ao=.38*exp(-pow((a-.018)/.007,2.)-pow((y-.011)/.010,2.))+.22*exp(-pow((a-.034)/.019,2.)-pow((y-.004)/.017,2.))
  +.26*exp(-pow(p.x/.012,2.)-pow((y+.0415)/.0040,2.))+.34*exp(-pow(p.x/.017,2.)-pow((y+.0785)/.0042,2.))+.16*exp(-pow((a-.05)/.012,2.)-pow((y+.05)/.016,2.));
 // creases
 float fold=line(seg(vec2(a,y),vec2(.0178,-.027),vec2(.0305,-.056)),.0013,w)*(.16+.4*age);
 float ala=line(seg(vec2(a,y),vec2(.0165,-.024),vec2(.0155,-.0345)),.0011,w)*.4;
 float bag=line(y+.0125+.004*pow((a-.031)/.014,2.)*-1.,.0011,w)*smoothstep(.017,.022,a)*smoothstep(.047,.040,a)*(.12+.4*age);
 float fore=0.;for(int i=0;i<3;i++)fore+=line(y-.048-.0085*float(i)-.0012*sin(p.x*90.+float(i)*2.),.0009,w);fore*=smoothstep(.045,.025,a)*age*.38;
 float crow=0.;for(int i=-1;i<2;i++)crow+=line(seg(vec2(a,y),vec2(.0505,.004+.0025*float(i)),vec2(.0585,.003+.0065*float(i))),.0007,w);crow*=age*.4;
 float cr=fold+ala+bag+fore+crow;
 c*=mix(vec3(1.),vec3(.50,.32,.28),clamp(ao+cr,0.,.85));
 float nost=length((vec2(a,y)-vec2(.0064,-.0362))/vec2(.0032,.0017));c=mix(c,c*vec3(.10,.05,.045),1.-smoothstep(.55,1.15+w*300.,nost));
 // stubble
 float sb=vLip.a*front*smoothstep(-.030,-.052,y+.35*(.062-a)*step(.03,a))*(1.-.6*exp(-pow((a-.034)/.010,2.)-pow((y+.040)/.012,2.)));
 sb=max(sb,vLip.a*.9*exp(-pow(p.x/.022,2.)-pow((y+.049)/.0055,2.)));c=mix(c,mix(c,browc,.8),sb*mix(.45,.25+.6*smoothstep(.4,.75,grain),near));
 // lips: cupid's bow above, fuller below, a dark parting line
 float k=clamp(1.-pow(a/.0250,2.),0.,1.),mid=-.0634-.0009*exp(-pow(p.x/.0045,2.))+.0006*exp(-pow((a-.010)/.005,2.));
 float top=mid+.0074*pow(k,.75)-.0017*exp(-pow(p.x/.0032,2.)),bot=mid-.0092*pow(k,.6),so=.0005+w;
 float lm=smoothstep(-so,so,top-y)*smoothstep(-so,so,y-bot)*smoothstep(0.,.12,k);
 float cre=n3(vec3(p.x*1700.,y*220.,4.));
 c=mix(c,lipc*(y>mid?.78:1.08)*(.88+.2*cre),lm*.92);
 c*=1.-.86*line(y-mid,.00085,w)*smoothstep(0.,.10,k);c*=1.-.45*exp(-pow((a-.0255)/.0024,2.)-pow((y+.0632)/.0022,2.));
 // brows: tapered arch, combed hairs
 float t=(a-.0105)/.0435,arch=.0252+.0048*(1.-pow((t-.62)/.62,2.)),hw=(.0021+.0026*thick)*(1.-.62*clamp(t,0.,1.))*smoothstep(-.06,.22,t);
 float comb=n3(vec3((a-(y-arch)*.9)*1150.,(y+a*.25)*260.,2.));
 float bm=smoothstep(hw+.0009+w,hw*.45,abs(y-arch))*smoothstep(-.05,.05,t)*smoothstep(1.02,.86,t);bm*=mix(.86,smoothstep(.16,.62,comb+bm*.32),near);
 c=mix(c,browc,clamp(bm*(.8+.2*thick),0.,1.));
 c*=1.-.07*near*grain;
 // matching micro relief and gloss
 faceH=near*(.00035*lm*cre+.00045*bm*comb-.0010*cr-.00016*grain*(1.-lm));
 faceR=-.20*lm-.10*exp(-pow(p.x/.012,2.)-pow((y+.018)/.018,2.))-.07*smoothstep(.03,.05,y)*exp(-pow(p.x/.03,2.))+.2*bm+.12*sb;
}`;
