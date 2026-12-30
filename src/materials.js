import * as THREE from 'three';
import {mulberry} from './chars.js';
import {PI, UT, cv, loadImg, scene, tex} from './core.js';
import {LZ} from './map.js';
import {DETAIL, DETAIL_GLSL, MOON_DIR, bakeNormal, bakeRough, buildDetail, buildEnv, waterEnv} from './pbr.js';

// ===== MATERIALS + PROCEDURAL TEXTURES =====
export const NOISE_GLSL=`
float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return .5*vn(p)+.25*vn(p*2.03+7.)+.125*vn(p*4.1+3.)+.0625*vn(p*8.3);}`;
// snow settles on every up-facing surface
function snowify(m,amt=1,par=null,det=['stone',.6,.5]){m.onBeforeCompile=s=>{s.uniforms.tDet=DETAIL[det[0]];s.uniforms.tSno=DETAIL.snow;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWN;varying vec3 vWP;').replace('#include <begin_vertex>',`#include <begin_vertex>
 {mat4 mm=modelMatrix;
 #ifdef USE_INSTANCING
 mm=modelMatrix*instanceMatrix;
 #endif
 vWN=normalize(mat3(mm)*objectNormal);vWP=(mm*vec4(transformed,1.)).xyz;}`);
 s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWN;varying vec3 vWP;float gSnw;'+NOISE_GLSL+DETAIL_GLSL).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 {vec2 nq=abs(vWN.y)>.6?vWP.xz:vec2(vWP.x+vWP.z,vWP.y);diffuseColor.rgb*=.74+.5*fb(nq*1.1)+.12*(vn(nq*14.)-.5);}
 float snw=smoothstep(.45,.75,vWN.y+.25*(fb(vWP.xz*1.7)-.45))*${amt.toFixed(2)};
 snw=max(snw,.35*smoothstep(.62,.8,fb(vWP.xz*.9+vWP.y*1.3))*step(.0,vWN.y)*step(vWP.y,60.)*${amt.toFixed(2)});
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.92)*(.86+.2*fb(vWP.xz*3.)),snw);gSnw=snw;
 {vec2 q,gx,gy;boxUv(vWP,vWN,q,gx,gy);vec4 sd=snw>.01?det2(tSno,q,gx,gy,.55):vec4(.5);gDet=mix(det2(tDet,q,gx,gy,${det[1].toFixed(3)}),sd,snw);}
 #ifdef USE_ROUGHNESSMAP
 float wall=smoothstep(.12,.3,roughnessFactor);
 #else
 float wall=1.;
 #endif
 gDet.rg=mix(vec2(.5),gDet.rg,max(wall,snw)); // window glass stays smooth
 diffuseColor.rgb*=mix(1.,.80+.34*gDet.a,max(wall,snw));roughnessFactor=clamp(mix(roughnessFactor+(gDet.b-.5)*.4*wall,.62+.36*gDet.b,snw),.05,1.);`)
 .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 normal=normalize(normal+mat3(viewMatrix)*(gT*(gDet.r-.5)+gB*(gDet.g-.5))*2.*mix(${det[2].toFixed(3)},.75,gSnw));`)
 .replace('#include <emissivemap_fragment>',par?`{vec3 T=normalize(cross(vec3(0.,1.,0.),vWN)+1e-5),Vw=normalize(vWP-cameraPosition);float dn=max(.28,-dot(Vw,vWN));vec2 uvs=vEmissiveMapUv;vec2 of=vec2(dot(Vw,T),Vw.y)/dn*vec2(${par[0].toFixed(5)},${par[1].toFixed(5)});vec3 e0=texture2D(emissiveMap,uvs).rgb;float mk=smoothstep(.02,.10,max(e0.r,max(e0.g,e0.b)))*step(fract(uvs.y),${par[2].toFixed(2)});vec3 e1=texture2D(emissiveMap,uvs+of).rgb;float in1=smoothstep(.02,.12,max(e1.r,max(e1.g,e1.b)));vec3 room=mix(e0*vec3(.50,.40,.34),e1,in1);totalEmissiveRadiance*=mix(e0,room,mk)*(1.-snw);}`:'#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-snw;')};m.customProgramCacheKey=()=>'snow'+amt+(par||'')+det;return m}
function grit(g,w,h,n,a,dark='0,0,0',light='255,255,255'){for(let i=0;i<n;i++){g.fillStyle=`rgba(${Math.random()<.5?dark:light},${Math.random()*a})`;const s=Math.random()*3+1;g.fillRect(Math.random()*w,Math.random()*h,s,s)}}
function litWindow(g,e,x,y,w,h,kind,r){// interior seen through glass
 const pal=[['#ffd08a','#c9803a'],['#ffc070','#9a5426'],['#ffe2ae','#d29a58'],['#ffb45e','#a04f20'],['#e8efff','#8fa9d8'],['#7fb4ff','#2a4f9c']];const p=pal[kind=='tv'?5:Math.floor(r()*5)];
 for(const q of[g,e]){const gr=q.createLinearGradient(x,y,x,y+h);gr.addColorStop(0,p[0]);gr.addColorStop(1,p[1]);q.globalAlpha=q===e?.95:1;q.fillStyle=gr;q.fillRect(x,y,w,h);
  const rg=q.createRadialGradient(x+w*.5,y+h*.25,2,x+w*.5,y+h*.25,w*.8);rg.addColorStop(0,'rgba(255,245,215,.85)');rg.addColorStop(1,'rgba(60,20,0,.28)');q.fillStyle=rg;q.fillRect(x,y,w,h);
  q.fillStyle='rgba(40,18,8,.55)';const t=r.t;if(t<.3){q.fillRect(x+w*.08,y+h*.7,w*.4,h*.3);q.fillRect(x+w*.62,y+h*.5,w*.24,h*.5)}else if(t<.55){// tree
   for(let k=0;k<3;k++){q.fillStyle='rgba(12,46,24,.95)';q.beginPath();q.moveTo(x+w*.5,y+h*(.3+k*.12));q.lineTo(x+w*(.28-k*.05),y+h*(.58+k*.17));q.lineTo(x+w*(.72+k*.05),y+h*(.58+k*.17));q.fill()}for(let k=0;k<16;k++){q.fillStyle=['#ff4030','#ffe060','#50ff80','#60a0ff'][k%4];q.fillRect(x+w*(.34+.32*((k*37%17)/17)),y+h*(.45+.5*((k*23%19)/19)),3,3)}}
  else if(t<.75){q.fillRect(x+w*.38,y+h*.42,w*.2,h*.58);q.beginPath();q.arc(x+w*.48,y+h*.36,w*.09,0,7);q.fill()}
  // curtains
  q.fillStyle=t<.5?'rgba(120,50,30,.55)':'rgba(255,240,215,.35)';q.fillRect(x,y,w*.16,h);q.fillRect(x+w*.84,y,w*.16,h);if(t>.8){q.fillStyle='rgba(90,60,40,.6)';for(let k=0;k<h*.45;k+=6)q.fillRect(x,y+k,w,3)}q.globalAlpha=1}}
function facade(style,brickImg,seed){const r=mulberry(seed);r.t=0;const S=1024,[c,g]=cv(S),[ec,e]=cv(S),[bc,b]=cv(S);e.fillStyle='#000';e.fillRect(0,0,S,S);b.fillStyle='#808080';b.fillRect(0,0,S,S);
 const base={brown:'#5d3d31',red:'#8a4a3c',lime:'#8d8473',pale:'#9d9486',dark:'#3f4247'}[style];g.fillStyle=base;g.fillRect(0,0,S,S);
 if(brickImg&&(style=='red'||style=='pale'||style=='dark')){const n=5,z=S/n;for(let i=0;i<n;i++)for(let j=0;j<n+1;j++){g.drawImage(brickImg,i*z,j*z,z,z);b.globalAlpha=.55;b.drawImage(brickImg,i*z,j*z,z,z);b.globalAlpha=1}g.globalCompositeOperation='multiply';g.fillStyle={red:'#b98a80',pale:'#d8cfc0',dark:'#6b7078'}[style];g.fillRect(0,0,S,S);if(style=='pale'){g.globalCompositeOperation='source-over';g.globalAlpha=.45;g.fillStyle='#a79c8a';g.fillRect(0,0,S,S);g.globalAlpha=1}g.globalCompositeOperation='source-over'}
 else{const ch=S/24;for(let y=0;y<24;y++){g.fillStyle=`rgba(0,0,0,${.1+r()*.05})`;g.fillRect(0,y*ch,S,2);b.fillStyle='#606060';b.fillRect(0,y*ch,S,3);const off=(y%2)*S/16;for(let k=0;k<8;k++){g.fillStyle=`rgba(${r()<.5?'0,0,0':'255,230,200'},${r()*.09})`;g.fillRect(off+k*S/8,y*ch,S/8,ch);g.fillStyle='rgba(0,0,0,.14)';g.fillRect((off+k*S/8)%S,y*ch,2,ch);b.fillRect((off+k*S/8)%S,y*ch,3,ch)}}}
 for(let i=0;i<26;i++){const x=r()*S,w=20+r()*70;const gr=g.createLinearGradient(0,0,0,S);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.5,`rgba(10,8,8,${r()*.16})`);gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(x,0,w,S)}
 grit(g,S,S,5000,.07);
 const cw=S/4,rh=S/4;const st={brown:'#74503f',red:'#a89d8c',lime:'#aaa08c',pale:'#c3bba9',dark:'#7d8187'}[style];
 for(let i=0;i<4;i++)for(let j=0;j<4;j++){const w=cw*.44,h=rh*.6,x=i*cw+(cw-w)/2,y=j*rh+rh*.2;
  g.fillStyle='rgba(0,0,0,.35)';g.fillRect(x-14,y-22,w+28,h+44);
  g.fillStyle=st;g.fillRect(x-16,y-28,w+32,22);g.fillRect(x-18,y+h+2,w+36,14);if(style=='brown'||style=='lime'){g.fillRect(x-12,y-8,12,h+12);g.fillRect(x+w,y-8,12,h+12);g.fillRect(x-22,y-36,w+44,10)}
  g.fillStyle='rgba(225,235,250,.92)';g.beginPath();g.moveTo(x-18,y+h+4);for(let k=0;k<=8;k++)g.lineTo(x-18+(w+36)*k/8,y+h-4-r()*6);g.lineTo(x+w+18,y+h+6);g.fill();g.fillRect(x-16,y-31,w+32,4);
  b.fillStyle='#d8d8d8';b.fillRect(x-18,y-34,w+36,26);b.fillRect(x-20,y+h,w+40,17);b.fillStyle='#b0b0b0';b.fillRect(x-12,y-6,w+24,h+8);b.fillStyle='#202020';b.fillRect(x,y,w,h);
  g.fillStyle='#17130f';g.fillRect(x-5,y-5,w+10,h+10);const lit=r()<.5;r.t=r();
  if(lit)litWindow(g,e,x,y,w,h,r()<.13?'tv':'',r);else{const gr=g.createLinearGradient(x,y,x+w,y+h);gr.addColorStop(0,'#1c2636');gr.addColorStop(.5,'#0b0f17');gr.addColorStop(1,'#222f42');g.fillStyle=gr;g.fillRect(x,y,w,h);g.fillStyle='rgba(150,150,140,.16)';if(r()<.5)g.fillRect(x,y,w,h*.4)}
  for(const q of[g,e]){q.fillStyle=q===g?(style=='brown'?'#201612':'#d9d5cb'):'#000';q.fillRect(x+w/2-3,y,6,h);q.fillRect(x,y+h/2-5,w,10);q.fillRect(x,y,w,5);q.fillRect(x,y,5,h);q.fillRect(x+w-5,y,5,h);q.fillRect(x,y+h-6,w,6)}
  if(j%4==1&&r()<.35){for(let k=0;k<=10;k++){const lx=x-8+(w+16)*k/10,ly=y-10+Math.sin(k/10*PI)*10;e.fillStyle=g.fillStyle=['#ff3b30','#34ff6a','#ffd23c','#4a8bff'][k%4];e.beginPath();e.arc(lx,ly,4.5,0,7);e.fill();g.beginPath();g.arc(lx,ly,4,0,7);g.fill()}}}
 return{map:tex(c),emissiveMap:tex(ec),...relief(bc,3)}}
// a height canvas becomes a normal map and a roughness map
function relief(c,k){const h=tex(c,false),o={normalMap:bakeNormal(h,k),roughnessMap:bakeRough(h)};h.dispose();return o}
export function towerTex(style,seed){const r=mulberry(seed),S=1024,[c,g]=cv(S),[ec,e]=cv(S),[rc,rg]=cv(S);const N=8,cw=S/N;const pal={glass:['#26333f','#121a24'],stone:['#7e776a','#141a22'],bronze:['#4e3d2c','#1a1712']}[style];g.fillStyle=pal[0];g.fillRect(0,0,S,S);e.fillStyle='#000';e.fillRect(0,0,S,S);rg.fillStyle='#b0b0b0';rg.fillRect(0,0,S,S);
 for(let j=0;j<N;j++){const rowLit=r()<.18;for(let i=0;i<N;i++){const px=style=='stone'?cw*.2:4,x=i*cw+px,w=cw-px*2,y=j*cw+(style=='stone'?cw*.18:cw*.1),h=cw*(style=='stone'?.62:.74);const lit=rowLit||r()<.36;
  const gr=g.createLinearGradient(x,y,x+w,y+h);gr.addColorStop(0,pal[1]);gr.addColorStop(1,'#31465c');g.fillStyle=gr;g.fillRect(x,y,w,h);rg.fillStyle='#1c1c1c';rg.fillRect(x,y,w,h);
  if(lit){const cool=r()<.45,a=.35+r()*.65;for(const q of[g,e]){q.globalAlpha=a;q.fillStyle=cool?'#cfe0ff':'#ffd9a0';q.fillRect(x,y,w,h);q.fillStyle='rgba(20,15,10,.6)';q.fillRect(x,y+h*.62,w,h*.38);for(let k=0;k<3;k++)if(r()<.7)q.fillRect(x+w*r()*.8,y+h*.42,w*.12,h*.4);q.globalAlpha=1;q.fillStyle='rgba(255,255,255,.7)';q.fillRect(x+w*.1,y+3,w*.32,4);q.fillRect(x+w*.58,y+3,w*.32,4)}}
  if(style=='stone'){g.fillStyle='rgba(230,238,250,.8)';g.fillRect(x-4,y+h,w+8,5);g.fillStyle='rgba(0,0,0,.2)';g.fillRect(i*cw,0,5,S)}else{g.fillStyle='#0c1118';g.fillRect(x+w/2-2,y,3,h);e.fillStyle='#000';e.fillRect(x+w/2-2,y,3,h)}}
  if(style!='stone'){g.fillStyle='rgba(255,255,255,.07)';g.fillRect(0,j*cw,S,4)}}
 grit(g,S,S,2500,.05);return{map:tex(c),emissiveMap:tex(ec),...relief(rc,style=='stone'?2.6:1.2)}}
const SHOPS=[['BLEECKER BAGELS','#7a1d14','#ffe9b8'],['CORNER DELI','#0d4a2c','#fff2a8'],['LUCKY LAUNDROMAT','#174a7c','#ffffff'],['SAL\'S PIZZA','#a31515','#ffffff'],['NIGHT OWL BOOKS','#2b2148','#ffd98a'],['VINYL & CO','#111111','#ff5fa8'],['HOT COCOA BAR','#5b2f17','#ffe0b0'],['DUMPLING HOUSE','#8c1c22','#ffe26a'],['CITY FLOWERS','#1f5a40','#ffd2e2'],['UPTOWN BARBER','#1a2a4a','#ff6a5a'],['HARDWARE','#6b4a12','#fff0c0'],['TOY WORKSHOP','#7d1020','#ffe48a']];
function shopTex(k){const r=mulberry(77+k);r.t=.2;const W=2048,H=512,[c,g]=cv(W,H),[ec,e]=cv(W,H),[bc,b]=cv(W,H);b.fillStyle='#909090';b.fillRect(0,0,W,H);e.fillStyle='#000';e.fillRect(0,0,W,H);g.fillStyle='#24211f';g.fillRect(0,0,W,H);
 for(let i=0;i<4;i++){const s=SHOPS[(k*4+i)%SHOPS.length],x=i*512;g.fillStyle=s[1];g.fillRect(x+6,20,500,484);g.fillStyle='rgba(0,0,0,.35)';g.fillRect(x+6,130,500,374);
  const glass=(X,Y,w,h)=>{for(const q of[g,e]){const gr=q.createLinearGradient(0,Y,0,Y+h);gr.addColorStop(0,'#ffe7bd');gr.addColorStop(.6,'#e6a35a');gr.addColorStop(1,'#7a4a22');q.globalAlpha=q===e?.85:1;q.fillStyle=gr;q.fillRect(X,Y,w,h);q.globalAlpha=1;for(let k=0;k<Math.floor(w/22);k++){const sh=20+r()*70;q.fillStyle=`rgba(${60+r()*120|0},${20+r()*70|0},${10+r()*50|0},.75)`;q.fillRect(X+4+k*22,Y+h-sh-(k%3?0:60),16,sh)}q.fillStyle='rgba(50,25,10,.7)';q.fillRect(X,Y+h*.62,w,5);for(let k=0;k<w/18;k++){q.fillStyle=['#ff4b3a','#5dff86','#ffe25c','#64a0ff'][k%4];q.beginPath();q.arc(X+9+k*18,Y+8+Math.abs(Math.sin(k*.5))*12,4,0,7);q.fill()}}
   b.fillStyle='#202020';b.fillRect(X,Y,w,h);b.strokeStyle='#d0d0d0';b.lineWidth=8;b.strokeRect(X,Y,w,h);g.strokeStyle='#141110';g.lineWidth=7;g.strokeRect(X,Y,w,h);g.fillStyle='rgba(255,255,255,.75)';g.beginPath();g.moveTo(X+3,Y+h-3);g.lineTo(X+3,Y+h-26);g.quadraticCurveTo(X+w*.3,Y+h-8,X+w*.6,Y+h-5);g.lineTo(X+w*.6,Y+h-3);g.fill()};
  glass(x+24,150,190,300);glass(x+312,150,176,300);glass(x+234,170,60,315);
  for(const q of[g,e,b]){q.font='700 54px Oswald,Impact,sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillStyle=q===b?'#e8e8e8':s[2];q.fillText(s[0],x+256,78,460)}}
 grit(g,W,H,3000,.06);return{map:tex(c),emissiveMap:tex(ec),...relief(bc,2.4)}}
export const MAT={};export let waterMat,roadMat,walkMat,reflRT,reflCam;export const reflMatrix={value:new THREE.Matrix4()},reflTex={value:null},reflOn={value:0};
export async function buildMaterials(){buildDetail();const bi=await loadImg(new URL('../data/brick.jpg',import.meta.url).href),wi=await loadImg(new URL('../data/water.jpg',import.meta.url).href);
 const std=(o,sn=1,par=null,det)=>snowify(new THREE.MeshStandardMaterial({vertexColors:true,...o}),sn,par,det);const E=new THREE.Color(1,1,1);
 for(const[k,s]of[['brown',11],['red',22],['lime',33],['pale',44],['dark',55]]){const t=facade(k,bi,s);MAT[k]=std({...t,emissive:E,emissiveIntensity:1.25,roughness:1,envMapIntensity:1},1,[.55/10,.55/13.6,2])}
 for(const[k,s]of[['glass',61],['stone',62],['bronze',63]]){const t=towerTex(k,s);MAT[k]=std({...t,emissive:E,emissiveIntensity:1.15,roughness:1,metalness:k=='stone'?0:.25,envMapIntensity:1.1},1,[.5/12.4,.5/26.4,2],k=='stone'?undefined:['metal',.4,.12])}
 for(let k=0;k<3;k++)MAT['shop'+k]=std({...shopTex(k),emissive:E,emissiveIntensity:1.25,roughness:.8},.6,[.75/20.8,.75/4.3,.72],['metal',.7,.2]);
 MAT.plain=std({roughness:.85});MAT.metal=std({roughness:.45,metalness:.55},1,null,['metal',1.6,.3]);MAT.snow=new THREE.MeshStandardMaterial({color:0xc9d6ea,roughness:.95});snowify(MAT.snow,1,null,['snow',.55,.75]);
 MAT.glow=new THREE.MeshBasicMaterial({vertexColors:true,fog:true});
 MAT.bark=std({roughness:.95},1,null,['bark',1.4,.9]);MAT.pine=std({roughness:.95},.34,null,['bark',2.2,.7]);
 // ---- road: one world-space shader for asphalt, markings, slush, wet reflections
 roadMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,metalness:0,envMapIntensity:.9});
 roadMat.onBeforeCompile=s=>{Object.assign(s.uniforms,{rM:reflMatrix,rT:reflTex,rOn:reflOn,uT:UT.time,tDet:DETAIL.asphalt,tSno:DETAIL.snow});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;varying vec4 vRf;uniform mat4 rM;').replace('#include <begin_vertex>','#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;vRf=rM*vec4(vWP,1.);');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vWP;varying vec4 vRf;uniform sampler2D rT;uniform float rOn;${NOISE_GLSL}${DETAIL_GLSL}
const float LZ[9]=float[9](${LZ.map(v=>v.toFixed(1)).join(',')});float wet,snowA;
float band(float d,float c,float w){return 1.-smoothstep(w,w+.05,abs(d-c));}`)
 .replace('#include <map_fragment>',`
 vec2 P=vWP.xz;float dx=P.x-84.*floor(P.x/84.+.5);float dz=1e3;for(int i=0;i<9;i++){float d=P.y-LZ[i];if(abs(d)<abs(dz))dz=d;}
 float ax=abs(dx),az=abs(dz);bool V=ax<7.&&(az>7.),H=az<7.&&(ax>7.);float n1=fb(P*.35),n2=fb(P*2.2),n3_=vn(P*38.);
 vec3 asp=mix(vec3(.030,.032,.037),vec3(.062,.064,.07),n1)*(.75+.5*n3_);float lat=V?dx:dz,lon=V?az:ax;float al=abs(lat);
 float crack=smoothstep(.018,.0,abs(fb(P*.8+11.)-.42))*.5;asp*=1.-crack;
 float worn=smoothstep(.2,.55,fb(P*1.3+5.)+.12);
 if(V||H){float y=max(band(al,.16,.05),0.);asp=mix(asp,vec3(.62,.38,.05),y*worn);float cyc=fract((V?P.y:P.x)/6.);
  asp=mix(asp,vec3(.62),band(al,3.4,.06)*step(cyc,.45)*step(16.,lon)*worn*0.);
  float cw=step(8.,lon)*step(lon,11.)*step(.5,fract(lat/1.1));asp=mix(asp,vec3(.66),cw*worn);asp=mix(asp,vec3(.66),step(11.9,lon)*step(lon,12.4)*step(lat*(V?dz:-dx),0.)*worn);}
 // snow: clear tire tracks, slush between and at curbs
 float tr=min(abs(al-2.5),abs(al-4.3));float edge=(V||H)?smoothstep(4.9,6.7,al):0.;float mid=(V||H)?smoothstep(.45,1.15,tr):.55*smoothstep(.35,.6,n1);
 snowA=clamp(edge+mid*smoothstep(.22,.62,n1*.7+n2*.5)*.75,0.,1.);snowA=smoothstep(.25,.85,snowA+.35*(n2-.45));
 wet=(1.-snowA)*smoothstep(.28,.5,fb(P*.22+3.)+.16);
 vec3 sn=mix(vec3(.42,.45,.5),vec3(.74,.79,.88),smoothstep(.4,1.,snowA+.3*n2));{vec2 q,gx,gy;boxUv(vWP,vec3(0.,1.,0.),q,gx,gy);vec4 da=det2(tDet,q,gx,gy,1.1),ds=det2(tSno,q,gx,gy,.55);da.rg=mix(da.rg,vec2(.5),wet*.9);asp*=.7+.6*da.a;sn*=.82+.3*ds.a;gDet=mix(da,ds,snowA);}
 diffuseColor.rgb=mix(asp*(1.-.45*wet),sn,snowA);`)
 .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(mix(.55+.4*gDet.b,.07,wet),.6+.38*gDet.b,snowA);')
 .replace('#include <normal_fragment_maps>',`{float h=(fb(vWP.xz*3.)*.05*snowA+.0016*vn(vWP.xz*22.))*(1.-wet*.8);vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition);vec3 R1=cross(b,normal),R2=cross(normal,a);float dt=dot(a,R1);vec3 gr=sign(dt)*(dFdx(h)*R1+dFdy(h)*R2);normal=normalize(abs(dt)*normal-gr*(1.-smoothstep(5.,32.,vViewPosition.z)));normal=normalize(normal+mat3(viewMatrix)*vec3(gDet.r-.5,0.,gDet.g-.5)*mix(1.1,1.5,snowA));}`)
 .replace('#include <emissivemap_fragment>',`{// thin water film over asphalt: Schlick Fresnel with F0 = .02, blurred by roughness through the mip chain
 vec3 Vw=normalize(vViewPosition);float nv=saturate(dot(Vw,normal)),film=wet*(1.-snowA);float F=.02+.98*pow(1.-nv,5.);
 if(rOn>.5&&film>.01){vec2 uv=vRf.xy/vRf.w;vec3 nw=(vec4(normal,0.)*viewMatrix).xyz;uv+=nw.xz*vec2(.05,.09);float lod=1.2+roughnessFactor*7.+2.*(1.-wet);
  vec3 rf=textureLod(rT,uv,lod).rgb*.4+textureLod(rT,uv+vec2(0.,.014),lod+.6).rgb*.3+textureLod(rT,uv-vec2(0.,.014),lod+.6).rgb*.3;totalEmissiveRadiance+=min(rf,vec3(12.))*film*F;}}`)
 // the mirrored render replaces the environment's own reflection where the film is wet
 .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectSpecular*=1.-rOn*wet*(1.-snowA);')};
 walkMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95});walkMat.onBeforeCompile=s=>{s.uniforms.tDet=DETAIL.stone;s.uniforms.tSno=DETAIL.snow;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP,vWN;varying float vPk;').replace('#include <begin_vertex>','#include <begin_vertex>\nvWP=position;vWN=normal;vPk=uv.x;');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 vWP,vWN;varying float vPk;${NOISE_GLSL}${DETAIL_GLSL} float sA;`).replace('#include <map_fragment>',`
 vec2 P=vWP.xz;float n1=fb(P*.6),n2=fb(P*3.);vec2 q=fract(P/1.5);float j=step(.985,max(q.x,q.y));vec3 con=vec3(.2,.2,.205)*(.7+.5*n2)*(1.-.5*j);
 float path=vPk<.5?smoothstep(.30,.55,n1+.18*n2):vPk<1.5?1.:smoothstep(.36,.6,n1+.1);sA=path;vec3 sn=vec3(.72,.78,.89)*(.84+.28*n2);{vec2 q,gx,gy;boxUv(vWP,vWN,q,gx,gy);vec4 a=det2(tDet,q,gx,gy,.8),b=det2(tSno,q,gx,gy,.55);con*=.78+.4*a.a;sn*=.82+.3*b.a;gDet=mix(a,b,path);}diffuseColor.rgb=mix(con,sn,sA);`)
 .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(.45+.4*gDet.b,.6+.38*gDet.b,sA);')
 .replace('#include <normal_fragment_maps>',`{float h=(fb(vWP.xz*1.6)*.16+fb(vWP.xz*9.)*.02)*sA;vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition);vec3 R1=cross(b,normal),R2=cross(normal,a);float dt=dot(a,R1);vec3 gr=sign(dt)*(dFdx(h)*R1+dFdy(h)*R2);normal=normalize(abs(dt)*normal-gr*(1.-smoothstep(8.,60.,vViewPosition.z)));normal=normalize(normal+mat3(viewMatrix)*(gT*(gDet.r-.5)+gB*(gDet.g-.5))*mix(.8,1.5,sA));}`)};
 const wt=new THREE.Texture(wi);wt.needsUpdate=true;wt.wrapS=wt.wrapT=THREE.RepeatWrapping;wt.repeat.set(60,60);waterMat=new THREE.MeshStandardMaterial({color:0x07121d,roughness:.14,metalness:.3,normalMap:wt,normalScale:new THREE.Vector2(.8,.8),envMapIntensity:2.2});
 // two wave trains that drift across each other
 waterMat.onBeforeCompile=s=>{s.uniforms.uT=UT.time;s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float uT;').replace('#include <normal_fragment_maps>',`{vec3 mN=texture2D(normalMap,vNormalMapUv+uT*vec2(.006,.004)).xyz+texture2D(normalMap,vNormalMapUv*3.7-uT*vec2(.011,.017)).xyz-1.;mN.xy*=normalScale;normal=normalize(tbn*mN);}`)};
 buildSky();await buildEnv(skyU);waterMat.envMap=waterEnv.value}
export let skyU;
function buildSky(){skyU={dawn:{value:0},uT:UT.time,storm:UT.storm};const sm=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 d;uniform float dawn,uT,storm;${NOISE_GLSL}
 void main(){vec3 v=normalize(d);float h=clamp(v.y,-.05,1.);vec3 top=mix(vec3(.010,.018,.045),vec3(.10,.17,.38),dawn),mid=mix(vec3(.035,.05,.10),vec3(.50,.33,.42),dawn),hor=mix(vec3(.17,.12,.13),vec3(1.05,.52,.30),dawn*smoothstep(-.4,.9,v.x));vec3 c=mix(hor,mid,smoothstep(0.,.22,h));c=mix(c,top,smoothstep(.15,.75,h));
 vec2 p=v.xz/(h+.16);float cl=smoothstep(.38,.75,fb(p*.9+uT*.006)+.12);c=mix(c,mix(vec3(.075,.075,.10),vec3(.75,.45,.45),dawn),cl*.75*smoothstep(.0,.18,h));
 vec3 m=vec3(${MOON_DIR.toArray().map(v=>v.toFixed(4)).join(',')});float md=dot(v,m);c+=(1.-cl*.8)*(vec3(1.6,1.6,1.45)*smoothstep(.99925,.9995,md)*(.75+.3*vn(v.xy*90.))+vec3(.16,.19,.28)*pow(max(md,0.),60.))*(1.-dawn*.7);
 c+=(1.-cl)*step(.9985,hh(floor(v.xz/(h+.3)*160.)))*.5*(1.-dawn)*step(.12,h);c=mix(c,vec3(.10,.12,.16),storm*.75);gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});sm.toneMapped=true;const sky=new THREE.Mesh(new THREE.SphereGeometry(1300,40,24),sm);sky.name='sky';sky.frustumCulled=false;sky.renderOrder=-10;scene.add(sky);scene.userData.sky=sky;sky.layers.enable(1)}
// other modules cannot assign to an imported binding, so they use these
export function setReflCam(v){reflCam=v}
export function setReflRT(v){reflRT=v}
