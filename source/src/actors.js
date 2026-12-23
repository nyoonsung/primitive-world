// 플레이어(셰이더 리그)와 야생동물 AI
import * as THREE from 'three';
import { buildGear, applyArmorLook, skinPatch } from './gear.js';
import { H, clamp, lerp, angDiff, rand, pick, smooth } from './util.js';
import { sfx } from './audio.js';
import { EQUIP, OFFHANDS } from './items.js';
import { clone as skelClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

// ---------- 윤곽광(림라이트): 캐릭터·짐승이 배경에서 또렷하게 보이도록
export const RIM = { color: { value: new THREE.Color(0xffe0b0) }, strength: { value: 0.35 } };
function rimPatch(sh) {
  sh.uniforms.rimColor = RIM.color; sh.uniforms.rimStrength = RIM.strength;
  sh.fragmentShader = 'uniform vec3 rimColor; uniform float rimStrength;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0); totalEmissiveRadiance += rimColor * pow(clamp(rim, 0.0, 1.0), 3.0) * rimStrength; }`);
}
export function addRim(mat) {
  if (mat.userData.rim) return; mat.userData.rim = true; mat.userData.rimHook = rimPatch;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.rimColor = RIM.color; sh.uniforms.rimStrength = RIM.strength;
    sh.fragmentShader = 'uniform vec3 rimColor; uniform float rimStrength;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0); totalEmissiveRadiance += rimColor * pow(clamp(rim, 0.0, 1.0), 3.0) * rimStrength; }`);
  };
  mat.customProgramCacheKey = () => (prev ? 'rig1' : '') + 'rim';
  mat.needsUpdate = true;
}

// ---------- 짐승 다리 셰이더: 정적 메시의 다리 정점을 엉덩이·어깨 축으로 회전 (속도에 맞춘 보행)
const LEG_TOP = { deer: 0.3, bear: 0.24, saber: 0.38, boar: 0.36, ashboar: 0.36, wolf: 0.4, snowwolf: 0.4, rabbit: 0.32 };
const LEG_MODE = { rabbit: 0, deer: 0, boar: 0, wolf: 0, snowwolf: 0, ashboar: 0, saber: 0, bear: 1, croc: 2, eagle: 3 };
function legRigFor(src, faceX, mode, type) {
  if (src.userData.legRig && src.userData.legRig.type === type) return src.userData.legRig;
  const fi = faceX ? 0 : 2, li = faceX ? 2 : 0, pts = [];
  src.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) pts.push([p.getX(i), p.getY(i), p.getZ(i)]); } });
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const q of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); }
  const h = mx[1] - mn[1];
  const legTop = mn[1] + h * (LEG_TOP[type] ?? (mode === 1 ? 0.32 : mode === 0 ? 0.42 : 0.3));
  const legs = pts.filter(q => q[1] < legTop);
  const fMid = legs.reduce((a, q) => a + q[fi], 0) / Math.max(1, legs.length);
  const lMid = (mn[li] + mx[li]) / 2;
  const fr = legs.filter(q => q[fi] > fMid), bk = legs.filter(q => q[fi] <= fMid);
  const med = (a) => { const v = a.map(q => q[fi]).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : fMid; };
  const avg = med;
  const r = { minY: mn[1], reach0: (mx[fi] - mn[fi]) * (mode === 1 ? 0.5 : 0.17), fi, li, legTop, blend: h * 0.06, pf: avg(fr), pb: avg(bk), fMid, lMid, py: legTop + h * 0.02, h, lw: (mx[li] - mn[li]), flen: mx[fi] - mn[fi], fmn: mn[fi], fmx: mx[fi], mode };
  r.type = type; src.userData.legRig = r;
  if (mode <= 1) segmentLegs(src, r);
  return r;
}

// 다리 분할: 발 쪽 메시를 연결 요소로 나눠 다리마다 위상을 정확히 배정 (경계에서 찢어지지 않게)
function segmentLegs(src, R) {
  const fi = R.fi, li = R.li, mode = R.mode;
  const cut = R.minY + (R.legTop - R.minY) * 0.75;
  src.traverse(o => {
    if (!o.isMesh || o.geometry.userData.legSeg === R.type) return;
    const g = o.geometry, P = g.attributes.position, n = P.count;
    const idx = g.index ? g.index.array : null, triN = idx ? idx.length / 3 : n / 3;
    // 같은 위치 정점 용접
    const key = new Map(), weld = new Int32Array(n), q = R.h * 0.002;
    for (let i = 0; i < n; i++) {
      const k = Math.round(P.getX(i) / q) + ',' + Math.round(P.getY(i) / q) + ',' + Math.round(P.getZ(i) / q);
      let w = key.get(k); if (w === undefined) { w = i; key.set(k, i); } weld[i] = w;
    }
    const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    for (let t = 0; t < triN; t++) {
      const a = weld[idx ? idx[t * 3] : t * 3], b = weld[idx ? idx[t * 3 + 1] : t * 3 + 1], c = weld[idx ? idx[t * 3 + 2] : t * 3 + 2];
      if (P.getY(a) < cut && P.getY(b) < cut && P.getY(c) < cut) { uni(a, b); uni(b, c); }
    }
    const comp = new Map();
    for (let i = 0; i < n; i++) {
      if (P.getY(i) >= cut) continue;
      const r = find(weld[i]); let c = comp.get(r);
      if (!c) { c = { n: 0, f: 0, l: 0, minY: 1e9 }; comp.set(r, c); }
      const v = [P.getX(i), P.getY(i), P.getZ(i)];
      c.n++; c.f += v[fi]; c.l += v[li]; c.minY = Math.min(c.minY, v[1]);
    }
    let legs = [...comp.entries()].map(([r, c]) => ({ r, n: c.n, f: c.f / c.n, l: c.l / c.n, minY: c.minY }))
      .filter(c => c.minY < R.minY + (cut - R.minY) * 0.3).sort((a, b) => b.n - a.n).slice(0, mode === 1 ? 2 : 4);
    if (legs.length < 2) return;
    const fMid = legs.reduce((a, c) => a + c.f, 0) / legs.length, lMid = legs.reduce((a, c) => a + c.l, 0) / legs.length;
    for (const c of legs) c.s = mode === 1 ? (c.l > lMid ? 1 : -1) : (((c.f > fMid) === (c.l > lMid)) ? 1 : -1);
    const byRoot = new Map(legs.map(c => [c.r, c]));
    const A = new Float32Array(n * 2), reach = R.reach0 * 1.4;
    for (let i = 0; i < n; i++) {
      const y = P.getY(i), f = [P.getX(i), y, P.getZ(i)][fi], l = [P.getX(i), y, P.getZ(i)][li];
      let pp = 0, pn = 0;
      const own = y < cut ? byRoot.get(find(weld[i])) : null;
      if (own) { if (own.s > 0) pp = 1; else pn = 1; }
      else {
        let sw = 0, dmin = 1e9; const ws = [];
        const t = Math.min(1, Math.max(0, (y - cut) / Math.max(0.001, R.legTop + R.h * 0.15 - cut)));
        const pw = 10 - t * 7;
        for (const c of legs) { const d = Math.hypot(f - c.f, l - c.l) + 1e-4; dmin = Math.min(dmin, d); const w = Math.pow(1 / d, pw); ws.push(w); sw += w; }
        const fade = 1 - Math.min(1, Math.max(0, (dmin - reach * 0.5) / (reach * 0.5)));
        legs.forEach((c, k) => { const w = ws[k] / sw * fade; if (c.s > 0) pp += w; else pn += w; });
      }
      A[i * 2] = pp; A[i * 2 + 1] = pn;
    }
    g.setAttribute('aLeg', new THREE.BufferAttribute(A, 2));
    g.userData.legSeg = R.type;
  });
}
const LEG_VS = `
uniform vec4 uLeg; uniform vec4 uR1; uniform vec4 uR2; uniform vec4 uR3; uniform vec4 uR4;
attribute vec2 aLeg;
vec3 legP(vec3 p, inout vec3 n) {
  float f = uR3.x > 0.5 ? p.x : p.z, l = uR3.x > 0.5 ? p.z : p.x, y = p.y;
  float nf = uR3.x > 0.5 ? n.x : n.z, nl = uR3.x > 0.5 ? n.z : n.x, ny = n.y;
  float mode = uR3.y;
  if (mode < 1.5) {
    // 전단(shear) 방식: 엉덩이에서 0, 발끝에서 최대 → 메시가 찢어지지 않는다
    float legLen = max(uR1.x - uR4.y, 0.001);
    float w = smoothstep(uR1.x, uR4.y, y);
    // 다리별 위상은 CPU에서 분할한 aLeg(같은 위상 무게, 반대 위상 무게)로 받는다
    float A = uLeg.x;
    float dF = (aLeg.x - aLeg.y) * sin(A);
    float lF = aLeg.x * max(0.0, cos(A)) + aLeg.y * max(0.0, -cos(A));
    f += dF * uLeg.y * legLen * 0.85 * w;
    y += lF * uLeg.y * legLen * 0.28 * w;
  } else if (mode < 2.5) {
    float t = (f - uR3.z) / max(uR3.w, 0.001);
    l += sin(t * 6.0 - uLeg.x) * uLeg.y * uR3.w * 0.07 * (0.3 + abs(t - 0.5) * 1.6);
  } else {
    float side = l - uR2.y, body = uR2.w * 0.14;
    if (abs(side) > body) {
      float a = uLeg.y * sin(uLeg.x) * sign(side) * smoothstep(body, body + uR2.w * 0.1, abs(side));
      float c = cos(a), s = sin(a), dl = side - sign(side) * body, dy = y - uR2.z;
      l = uR2.y + sign(side) * body + dl * c - dy * s; y = uR2.z + dl * s + dy * c;
    }
  }
  n = uR3.x > 0.5 ? vec3(nf, ny, nl) : vec3(nl, ny, nf);
  return uR3.x > 0.5 ? vec3(f, y, l) : vec3(l, y, f);
}`;
function legMaterial(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = LEG_VS + '\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 legN_ = objectNormal; vec3 legP_ = legP(position, legN_); objectNormal = legN_;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = legP_;');
    if (mat.userData.rimHook) mat.userData.rimHook(sh);
  };
  mat.customProgramCacheKey = () => 'leg-rim';
  mat.needsUpdate = true;
}

// ---------- 모델 준비
// 먼 거리용 저폴리 모델: 짐승 모델(삼각형 5천여 개)을 meshoptimizer 로 약 1/5 로 줄여 둔다. 정점은 그대로 쓰고 삼각형 목록만 새로 → 뼈대·UV 그대로
export async function buildLODs(models, names) {
  try { await MeshoptSimplifier.ready; } catch (e) { return; }
  const seen = new Set();
  for (const n of names) {
    const m = models[n]; if (!m) continue;
    const geos = []; m.traverse(o => { if (o.isMesh && o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); geos.push(o.geometry); } });
    for (const g of geos) {
      const P = g.attributes.position, I = g.index; if (!I || I.count < 3000) continue;
      const pos = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
      const idx = new Uint32Array(I.count); for (let i = 0; i < I.count; i++) idx[i] = I.getX(i);
      try {
        const [out] = MeshoptSimplifier.simplify(idx, pos, 3, Math.floor(I.count * 0.2 / 3) * 3, 0.03, ['LockBorder']);
        if (out.length >= 30 && out.length < I.count * 0.7) {
          const g2 = new THREE.BufferGeometry(); for (const k in g.attributes) g2.setAttribute(k, g.attributes[k]);
          g2.setIndex(new THREE.BufferAttribute(out, 1)); g2.boundingSphere = g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere); g2.boundingBox = g.boundingBox;
          g.userData.lod1 = g2;
        }
      } catch (e) { }
      await new Promise(r => setTimeout(r, 0));   // 한 번에 몰아서 하지 않는다 (끊김 방지)
    }
  }
}
export function normalizeModel(src, { size, by = 'max', faceX = false, flipZ = false }) {
  let skinned = false; src.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
  const inner = skinned ? skelClone(src) : src.clone(true);
  inner.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material = o.material.clone(); } });
  const rot = new THREE.Group(); rot.add(inner);
  if (faceX) rot.rotation.y = -Math.PI / 2;
  if (flipZ) rot.rotation.y += Math.PI;
  const b = new THREE.Box3().setFromObject(rot);
  const sz = b.getSize(new THREE.Vector3());
  const ref = by === 'h' ? sz.y : Math.max(sz.x, sz.y, sz.z);
  const s = size / ref;
  const wrap = new THREE.Group();
  rot.scale.setScalar(s);
  const c = b.getCenter(new THREE.Vector3());
  rot.position.set(-c.x * s, -b.min.y * s, -c.z * s);
  wrap.add(rot);
  const mats = []; inner.traverse(o => { if (o.isMesh) mats.push(o.material); });
  wrap.userData.mats = mats;
  wrap.userData.height = sz.y * s;
  wrap.userData.inner = inner; wrap.userData.clips = src.userData.clips || [];
  return wrap;
}
export function fallbackModel(color, w, h, l) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(Math.min(w, h) / 2, Math.max(l - h, 0.1), 4, 8), m);
  body.rotation.x = Math.PI / 2; body.position.y = h / 2 + 0.1; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(h * 0.35, 8, 6), m); head.position.set(0, h * 0.75, l / 2); g.add(head);
  g.userData.mats = [m]; g.userData.height = h;
  return g;
}

// ---------- 리그 셰이더 (T-포즈 정적 메시의 팔·다리를 정점 셰이더로 회전)
const RIG = `
uniform vec4 uPose; uniform float uLower; uniform vec4 uRigA; uniform vec4 uRigB;
mat3 rX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
mat3 rZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0., -s,c,0., 0.,0.,1.);}
void rigT(vec3 p, out mat3 R, out vec3 piv){
  R=mat3(1.0); piv=vec3(0.0);
  float side = p.z>=0.0?1.0:-1.0; float az=abs(p.z);
  float wa = smoothstep(uRigA.w-0.025, uRigA.w+0.035, az) * smoothstep(uRigA.y-0.14, uRigA.y-0.08, p.y);
  if(wa>0.001){ piv=vec3(uRigA.x,uRigA.y,side*uRigA.z); float sw=(side>0.0?uPose.x:uPose.y); R=rZ(sw*wa)*rX(side*uLower*wa); return; }
  float wl = smoothstep(uRigB.z, uRigB.z-uRigB.w, p.y);
  if(wl>0.001){ piv=vec3(0.0,uRigB.x,side*uRigB.y); float sw=(side>0.0?uPose.z:uPose.w); R=rZ(sw*wl); }
}
`;
function rigMaterial(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = RIG + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ mat3 R_; vec3 pv_; rigT(position, R_, pv_); objectNormal = R_*objectNormal; }')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ mat3 R_; vec3 pv_; rigT(position, R_, pv_); transformed = R_*(position-pv_)+pv_; }');
  };
  mat.customProgramCacheKey = () => 'rig1';
}
const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a), y = v.y, z = v.z; v.y = c * y - s * z; v.z = s * y + c * z; return v; };
const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a), x = v.x, y = v.y; v.x = c * x - s * y; v.y = s * x + c * y; return v; };

// 캐릭터별 관절 위치 (모델 로컬 좌표, 높이 -0.5~0.5, 정면 +X, 오른쪽 +Z)
const RIGS = {
  'primal-human': { A: [-0.03, 0.30, 0.15, 0.17], B: [-0.10, 0.06, -0.12, 0.09], hand: [0.05, 0.30, 0.42] },
  'heroine-caveman': { A: [-0.02, 0.295, 0.12, 0.14], B: [-0.12, 0.05, -0.15, 0.09], hand: [0.0, 0.29, 0.42] },
};

export const CHARS = {
  'primal-human': { name: '타오', title: '원시인 사냥꾼', hp: 120, stam: 100, speed: 5.4, dmg: 1.12, dodgeCost: 22, desc: '체력과 힘이 강하다. 근접 무기가 묵직하다.' },
  'heroine-caveman': { name: '리아', title: '초원의 여전사', hp: 100, stam: 125, speed: 5.9, dmg: 1.0, dodgeCost: 15, desc: '빠르고 지치지 않는다. 활과 구르기에 능하다.', ranged: 1.15 },
};
// style: swing(내려찍기) thrust(찌르기) stab(빠른 베기) bow(활) throw(투석)
export const WEAPONS = {
  fist: { name: '맨손', dmg: 5, range: 1.9, arc: 1.6, cd: 0.42, stam: 5, knock: 0.6, d: [1, 0, 0], style: 'stab', icon: 'fist' },
  club: { name: '몽둥이', model: 'weapon-wood-club', dmg: 15, range: 2.3, arc: 1.9, cd: 0.55, stam: 8, knock: 1.4, d: [1, 0, 0], len: 0.95, grip: 0.38, style: 'swing', icon: 'club' },
  spear: { name: '돌창', model: 'source-spear', dmg: 18, range: 3.4, arc: 0.9, cd: 0.6, stam: 9, knock: 0.8, d: [0.5, -0.866, 0], len: 2.3, grip: 0.12, style: 'thrust', icon: 'spear' },
  axe: { name: '돌도끼', model: 'weapon-stone-axe', dmg: 24, range: 2.4, arc: 1.7, cd: 0.8, stam: 12, knock: 1.1, d: [1, 0, 0], len: 0.9, grip: 0.4, style: 'swing', icon: 'axe' },
  dagger: { name: '흑요석 단검', model: 'weapon-obsidian-dagger', dmg: 21, range: 2.1, arc: 1.4, cd: 0.32, stam: 6, knock: 0.5, d: [1, 0, 0], len: 0.5, grip: 0.18, style: 'stab', icon: 'dagger', backstab: 2.2 },
  bow: { name: '사냥 활', model: 'weapon-hunting-bow', dmg: 32, cd: 0.35, stam: 4, d: [1, 0, 0], len: 1.3, grip: 0.5, style: 'bow', ammo: 'arrow', icon: 'bow' },
  sling: { name: '투석끈', model: 'weapon-sling', dmg: 12, cd: 0.5, stam: 6, d: [0, -1, 0], len: 0.6, grip: 0.85, style: 'throw', ammo: 'stone', icon: 'sling' },
  pick: { name: '곡괭이', dmg: 12, range: 2.3, arc: 1.5, cd: 0.7, stam: 10, knock: 0.9, d: [1, 0, 0], len: 0.85, grip: 0.1, style: 'swing', icon: 'pick' },
  sword: { name: '검', model: 'weapon-obsidian-dagger', dmg: 30, range: 2.8, arc: 2.3, cd: 0.46, stam: 9, knock: 1.0, d: [1, 0, 0], len: 1.05, grip: 0.15, style: 'stab', icon: 'sword' },
};
export const MAINS = ['fist', 'club', 'spear', 'axe', 'dagger', 'bow', 'sling', 'pick', 'sword'];
const PREP = {
  spear: (p) => p.quaternion.setFromUnitVectors(new THREE.Vector3(-0.526, 0.9, 1).normalize(), new THREE.Vector3(0, 1, 0)),
  axe: (p, m) => { m.rotation.y = -Math.PI / 2; },
  bow: (p, m) => { m.rotation.y = -Math.PI / 2; },
  dagger: (p, m) => { m.rotation.x = -Math.PI / 2; p.rotation.y = Math.PI / 2; },
  sword: (p, m) => { m.rotation.x = -Math.PI / 2; p.rotation.y = Math.PI / 2; },
};
function prepWeapon(src, k, len, grip) {
  const m = src.clone(true);
  m.traverse(o => { if (o.isMesh) o.castShadow = true; });
  const piv = new THREE.Group(); const inner = new THREE.Group(); inner.add(m); piv.add(inner);
  if (PREP[k]) PREP[k](piv, m);
  const b = new THREE.Box3().setFromObject(piv), sz = b.getSize(new THREE.Vector3());
  const s = (len / 1.8) / sz.y; piv.scale.multiplyScalar(s);
  const b2 = new THREE.Box3().setFromObject(piv), c2 = b2.getCenter(new THREE.Vector3());
  piv.position.set(-c2.x, -b2.min.y - (len / 1.8) * grip, -c2.z);
  const g = new THREE.Group(); g.add(piv); return g;
}

// ---------- 모션 캡처 클립 재생 (CMU 동작 데이터를 몸 좌표 회전으로 옮겨 둔 것)
let ANIMS = null;
const A_ORDER = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
const A_UPPER = new Set(['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand']);
const A_STRIDE = new Set(['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']);

// 각도만 k배 (축은 그대로, 굽힘 방향이 뒤집히지 않음)
function scaleAng(q, k, out) {
  let x = q.x, y = q.y, z = q.z, w = q.w; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const a = 2 * Math.acos(Math.min(1, w)), s = Math.sin(a / 2);
  if (s < 1e-5) return out.set(0, 0, 0, 1);
  const na = a * k, ns = Math.sin(na / 2) / s; return out.set(x * ns, y * ns, z * ns, Math.cos(na / 2));
}
const _sA = new THREE.Quaternion(), _sB = new THREE.Quaternion(), _sC = new THREE.Quaternion(), _sD = new THREE.Quaternion();
// 클립 한 장면의 뼈 회전 (보폭 확대: 허벅지·윗팔만 크게, 무릎·팔꿈치는 굽힘만 늘리고, 발·손은 정강이·팔뚝을 따라가게)
function clipPose(c, t, amp, o, armX = 1) {
  for (const b of A_ORDER) sampleQ(c, b, t, o[b] || (o[b] = new THREE.Quaternion()));
  if ((amp !== 1 || armX !== 1) && c.mean) for (const sd of ['Left', 'Right']) {
    for (const [T, S, F, To, kk, ax] of [[sd + 'UpLeg', sd + 'Leg', sd + 'Foot', sd + 'ToeBase', 0.3, 1], [sd + 'Arm', sd + 'ForeArm', sd + 'Hand', null, 0.5, armX]]) {
      const kL = _sA.copy(o[T]).invert().multiply(o[S]);          // 무릎(팔꿈치) 로컬
      const aL = _sB.copy(o[S]).invert().multiply(o[F]);          // 발목(손목) 로컬
      const tL = To ? _sC.copy(o[F]).invert().multiply(o[To]) : null;
      const m = c.mean[T]; _sD.copy(m).invert().multiply(o[T]); scaleAng(_sD, amp * ax, _sD); o[T].copy(m).multiply(_sD);
      scaleAng(kL, 1 + (amp - 1) * kk, kL); o[S].copy(o[T]).multiply(kL);
      o[F].copy(o[S]).multiply(aL); if (To) o[To].copy(o[F]).multiply(tL);
    }
  }
  return o;
}
const FIN = {}, _kL = new THREE.Quaternion(), _kF = new THREE.Quaternion(), _kT = new THREE.Quaternion(), _kV = new THREE.Vector3(), _kX = new THREE.Vector3(1, 0, 0), _kR = new THREE.Quaternion();
// 기준 자세: 다리 -Y, 무릎 앞 +Z. 정강이 방향이 허벅지 기준으로 뒤(-Z)로 최소 KMIN 만큼은 굽어 있게
const KMIN = 0.07, _lnQ = new THREE.Quaternion();
function kneeLimit(T, S, F, To) {
  if (!T || !S) return;
  _kL.copy(T).invert().multiply(S);
  _kV.set(0, -1, 0).applyQuaternion(_kL);
  const phi = Math.atan2(-_kV.z, -_kV.y);
  if (phi >= KMIN) return;
  if (F) _kF.copy(S).invert().multiply(F);
  if (To && F) _kT.copy(F).invert().multiply(To);
  _kR.setFromAxisAngle(_kX, KMIN - phi);
  S.copy(T).multiply(_kR).multiply(_kL);
  if (F) { F.copy(S).multiply(_kF); if (To) To.copy(F).multiply(_kT); }
}
export function setAnims(a) {
  for (const k in a) {
    const c = a[k]; c.dur = c.n / c.fps;
    for (const b in c.q) c.q[b] = new Float32Array(c.q[b]);
    if (c.loop) { // 주기 평균 자세 (보폭 키울 때 기준)
      c.mean = {};
      for (const b in c.q) { const q = c.q[b]; let x = 0, y = 0, z = 0, w = 0; for (let i = 0; i < c.n; i++) { const s = (q[i * 4 + 3] * q[3] + q[i * 4] * q[0] + q[i * 4 + 1] * q[1] + q[i * 4 + 2] * q[2]) < 0 ? -1 : 1; x += q[i * 4] * s; y += q[i * 4 + 1] * s; z += q[i * 4 + 2] * s; w += q[i * 4 + 3] * s; } c.mean[b] = new THREE.Quaternion(x, y, z, w).normalize(); }
    }
  }
  ANIMS = a;
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
function sampleQ(c, b, t, out) {
  const q = c.q[b]; if (!q) return out.set(0, 0, 0, 1);
  let f = t * c.fps; if (c.loop) { f %= c.n; if (f < 0) f += c.n; } else f = clamp(f, 0, c.n - 1);
  const i0 = Math.floor(f), i1 = c.loop ? (i0 + 1) % c.n : Math.min(c.n - 1, i0 + 1), u = f - i0;
  _qa.fromArray(q, i0 * 4); _qb.fromArray(q, i1 * 4);
  return out.slerpQuaternions(_qa, _qb, u);
}
function sampleS(c, key, t) {
  const a = c[key]; let f = t * c.fps; if (c.loop) { f %= c.n; if (f < 0) f += c.n; } else f = clamp(f, 0, c.n - 1);
  const i0 = Math.floor(f), i1 = c.loop ? (i0 + 1) % c.n : Math.min(c.n - 1, i0 + 1); return a[i0] + (a[i1] - a[i0]) * (f - i0);
}
// 가중 평균 (부호 맞춤 후 정규화)
function addW(acc, q, w) { if (acc.w * q.w + acc.x * q.x + acc.y * q.y + acc.z * q.z < 0) w = -w; acc.x += q.x * w; acc.y += q.y * w; acc.z += q.z * w; acc.w += q.w * w; }

export class Player {
  constructor(scene, models, charId) {
    this.charId = charId; this.c = CHARS[charId];
    this.root = new THREE.Group(); scene.add(this.root);
    this.tilt = new THREE.Group(); this.tilt.position.y = 0.9; this.root.add(this.tilt);
    this.rig = new THREE.Group(); this.rig.rotation.y = -Math.PI / 2; this.rig.scale.setScalar(1.8); this.tilt.add(this.rig);
    this.U = { uPose: { value: new THREE.Vector4(0, 0, 0, 0) }, uLower: { value: 1.25 }, uRigA: { value: new THREE.Vector4(...RIGS[charId].A) }, uRigB: { value: new THREE.Vector4(...RIGS[charId].B) } };
    this.rigDef = RIGS[charId];
    this.mats = [];
    const src = models[charId];
    let skinned = false; if (src) src.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
    if (src && skinned) this.initBones(src);
    else if (src) {
      const m = src.clone(true);
      m.traverse(o => {
        if (o.isMesh) {
          o.material = o.material.clone(); rigMaterial(o.material, this.U); this.mats.push(o.material);
          const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); rigMaterial(dm, this.U); o.customDepthMaterial = dm;
          o.castShadow = true; o.frustumCulled = false;
        }
      });
      this.rig.add(m);
    } else {
      const f = fallbackModel(charId === 'primal-human' ? 0xc07040 : 0x9a6040, 0.5, 1.7, 0.5);
      f.position.y = -0.5; f.scale.setScalar(1 / 1.8); f.rotation.y = Math.PI / 2; this.rig.add(f); this.mats = f.userData.mats;
    }
    this.hand = new THREE.Group(); this.rig.add(this.hand);
    this.lhand = new THREE.Group(); this.rig.add(this.lhand);
    this.weapons = {};
    for (const k of MAINS) {
      const W = WEAPONS[k]; let g;
      if (k === 'pick') {
        g = new THREE.Group(); const L = W.len / 1.8;
        const wood = new THREE.MeshStandardMaterial({ color: 0x7a5030, roughness: 0.9 }), head = new THREE.MeshStandardMaterial({ color: 0x8a8a88, roughness: 0.7, flatShading: true });
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, L, 6), wood); h.position.y = L * 0.4; h.castShadow = true; g.add(h);
        const hd = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 5, 10, Math.PI * 0.9), head); hd.rotation.z = Math.PI * 0.05; hd.position.y = L * 0.82; hd.scale.set(1.3, 0.8, 1); hd.castShadow = true; g.add(hd); g.userData.head = head;
      }
      else if (!W.model) g = new THREE.Group();
      else if (models[W.model]) g = prepWeapon(models[W.model], k, W.len, W.grip);
      else { g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, W.len / 1.8, 5), new THREE.MeshStandardMaterial({ color: 0x7a5530 })); m.position.y = W.len / 1.8 * (0.5 - W.grip); g.add(m); }
      g.visible = false; this.hand.add(g); this.weapons[k] = g;
    }
    // 보조손: 방패, 횃불
    this.shield = models['weapon-wood-shield'] ? normalizeModel(models['weapon-wood-shield'], { size: 0.75 / 1.8, by: 'h' }) : new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12), new THREE.MeshStandardMaterial({ color: 0x8a5a30 }));
    if (this.shield.userData.mats) { this.shield.children[0].position.y -= 0.75 / 1.8 / 2; }
    this.shield.rotation.y = 0; this.shield.visible = false; this.lhand.add(this.shield);
    this.torch = models['weapon-torch'] ? prepWeapon(models['weapon-torch'], 'torch', 0.75, 0.3) : new THREE.Group();
    this.torchFlame = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 6), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.torchFlame.position.y = 0.75 / 1.8 * 0.72; this.torch.add(this.torchFlame);
    this.torch.visible = false; this.lhand.add(this.torch);

    this.arrowNock = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 4), new THREE.MeshStandardMaterial({ color: 0xd8c090 }));
    this.arrowNock.visible = false; this.hand.add(this.arrowNock);

    this.pos = new THREE.Vector3(2, H(2, 4), 4);
    this.yaw = Math.PI; this.vel = new THREE.Vector3(); this.vy = 0; this.onGround = true;
    this.walkPh = 0; this.moveAmt = 0;
    this.atkT = -1; this.atkDur = 0.5; this.weapon = 'fist'; this.item = 'fist'; this.offhand = 'none';
    this.dodgeT = -1; this.hurtT = -1; this.deadT = -1; this.gatherT = -1;
    this.aim = 0; this.charge = 0; this.blocking = false;
    this.setWeapon('fist');
  }
  // ---------- 뼈대 모드 (Mixamo 리깅 캐릭터): 절차적 포즈를 뼈에 직접 적용
  initBones(src) {
    this.boneMode = true;
    const m = skelClone(src);
    m.traverse(o => { if (o.userData && o.userData.real) this.real = true; });
    m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); addRim(o.material);
      if (this.real) { o.material.metalness = 0; o.material.envMapIntensity = 0.8; if (/mh_lash|mh_brow/.test(o.material.name)) { o.material.transparent = false; o.material.alphaTest = 0; o.material.alphaHash = true; o.material.depthWrite = true; o.castShadow = false; } }
      else { const prev = o.material.onBeforeCompile; o.material.onBeforeCompile = (sh, r) => { prev(sh, r); skinPatch(sh, this.paintU); }; o.material.customProgramCacheKey = () => 'rimskin' + (this.paintU ? 'p' : ''); }
      this.mats.push(o.material); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    const holder = new THREE.Group(); holder.add(m); this.tilt.add(holder); this.skin = holder;
    holder.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    const sc = 1.8 / sz.y; holder.scale.setScalar(sc); holder.position.y = -b.min.y * sc - 0.9;
    this.bones = {}; m.traverse(o => { if (o.isBone) this.bones[o.name.replace(/^mixamorig:?/, '')] = o; });
    this.root.updateMatrixWorld(true);
    const hq = holder.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.rest = {}; for (const k in this.bones) this.rest[k] = hq.clone().multiply(this.bones[k].getWorldQuaternion(new THREE.Quaternion()));
    // 원본 리그의 팔꿈치·무릎이 이미 굽어 있으므로, 각 팔다리 뼈의 실제 방향을 '곧은 기준 방향'에 맞추는 보정값
    const hmi = holder.matrixWorld.clone().invert();
    const P = (n) => this.bones[n].getWorldPosition(new THREE.Vector3()).applyMatrix4(hmi);
    this.corr = {};
    const CH = { Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandIndex1', UpLeg: 'Leg', Leg: 'Foot' };
    for (const side of ['Right', 'Left']) for (const k in CH) {
      const a = side + k, b = side + CH[k]; if (!this.bones[a] || !this.bones[b]) continue;
      const restDir = P(b).sub(P(a)).normalize();
      const canon = k.includes('Leg') ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(side === 'Right' ? -1 : 1, 0, 0);
      this.corr[a] = new THREE.Quaternion().setFromUnitVectors(restDir, canon);
    }
    this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._hq = new THREE.Quaternion();
    this.F = new THREE.Vector3(0, 0, 1); this.Rt = new THREE.Vector3(-1, 0, 0); this.Up = new THREE.Vector3(0, 1, 0);
    try { this.gear = buildGear(this); applyArmorLook(this.gear, 'none'); } catch (e) { console.warn('gear', e); }
    { const hp = this.bones.Hips.getWorldPosition(new THREE.Vector3()), fp = this.bones.LeftFoot.getWorldPosition(new THREE.Vector3()); this.legLen = Math.max(0.5, hp.y - fp.y); this.ankleRest = Math.max(0.03, fp.y - this.root.position.y); }
    this.locoPh = 0; this.idleT = 0; this.actW = 0; this.lastAct = null; this.modeBlend = 0; this.prevLocal = {}; this.usingClips = false;
  }
  // 동작 클립으로 자세 만들기. 처리했으면 true (구르기·공중·죽음은 기존 절차 동작 사용)
  animPose(dt) {
    if (!ANIMS || !this.boneMode || this.dodgeT >= 0 || this.deadT >= 0 || !this.onGround) return false;
    const A = ANIMS, LEG = this.legLen, v = this.spd || 0;
    this.skin.updateMatrixWorld(true); this._hq.copy(this.skin.getWorldQuaternion(new THREE.Quaternion())).invert();
    // 이동: 서기·걷기·달리기를 속도로 섞는다. 걷기·달리기는 같은 위상(왼발 기준)으로 맞춰 발이 엇갈리지 않게
    const vw = A.walk.speed * LEG, vr = A.run.speed * LEG;
    const wMove = smooth(0.15, 0.9, v), kRun = clamp((v - vw * 1.1) / (vr - vw * 1.1), 0, 1);
    const wI = 1 - wMove, wW = wMove * (1 - kRun), wR = wMove * kRun;
    const vClip = vw + (vr - vw) * kRun, ratio = Math.max(0.3, v / vClip);
    const amp = clamp(Math.pow(ratio, 0.38), 0.85, 1.35), rate = ratio / amp;
    const cyc = A.walk.dur * (1 - kRun) + A.run.dur * kRun;
    if (wMove > 0.01) this.locoPh = (this.locoPh + dt * rate / cyc) % 1;
    this.idleT += dt;
    // 행동: 채집·공격·조준
    const W = WEAPONS[this.weapon];
    let act = null, u = 0, hitU = 0.45;
    if (this.gatherT >= 0) { act = this.gatherKind || 'chop'; u = this.gatherT / (this.gatherDur || 0.5); hitU = 0.72; }
    else if (this.atkT >= 0) {
      act = W.style === 'swing' ? (this.weapon === 'pick' ? 'dig' : 'chop') : W.style === 'thrust' ? 'throw' : W.style === 'bow' ? 'bow' : W.style === 'throw' ? 'throw' : this.weapon === 'sword' ? 'slash' : 'punch';
      u = this.atkT / this.atkDur; hitU = W.style === 'swing' ? 0.45 : W.style === 'thrust' ? 0.42 : W.style === 'bow' ? 0.1 : W.style === 'throw' ? 0.35 : 0.4;
    } else if (W.style === 'bow' && this.aim > 0.05) { act = 'bow'; u = 0.55; }
    else if (W.style === 'throw' && this.charge > 0) { act = 'throw'; u = 0.25; }
    const want = act ? 1 : 0;
    this.actW += (want - this.actW) * (1 - Math.exp(-dt * (act ? 18 : 9)));
    if (act) this.lastAct = act, this.lastU = u, this.lastHit = hitU;
    const useAct = this.actW > 0.01 && this.lastAct && A[this.lastAct];
    const ac = useAct ? A[this.lastAct] : null;
    let ct = 0;
    if (ac) { const hc = ac.hit ?? 0.5, uu = clamp(this.lastU, 0, 1), hu = this.lastHit; ct = (uu < hu ? uu / hu * hc : hc + (uu - hu) / (1 - hu) * (1 - hc)) * ac.dur; }
    const upperOnly = wMove > 0.35;
    const q = this._aq || (this._aq = new THREE.Quaternion()), acc = this._acc || (this._acc = new THREE.Quaternion()), tq = this._tq || (this._tq = new THREE.Quaternion());
    const P0 = this._pI || (this._pI = {}), P1 = this._pW || (this._pW = {}), P2 = this._pR || (this._pR = {});
    if (wI > 0.001) clipPose(A.idle, this.idleT, 1, P0);
    if (wW > 0.001) clipPose(A.walk, this.locoPh * A.walk.dur, amp, P1);
    if (wR > 0.001) clipPose(A.run, this.locoPh * A.run.dur, amp, P2, 1.3);
    for (const b of A_ORDER) {
      acc.set(0, 0, 0, 0);
      if (wI > 0.001) addW(acc, P0[b], wI);
      if (wW > 0.001) addW(acc, P1[b], wW);
      if (wR > 0.001) addW(acc, P2[b], wR);
      acc.normalize();
      if (ac && (!upperOnly || A_UPPER.has(b))) { sampleQ(ac, b, ct, q); acc.slerp(q, this.actW * (upperOnly && (b === 'Spine' || b === 'Spine1') ? 0.6 : 1)); }
      (FIN[b] || (FIN[b] = new THREE.Quaternion())).copy(acc);
    }
    // 관절 한계: 무릎은 앞으로만 굽는다 (모캡 데이터의 과신전·역굽힘 제거). 발은 정강이를 따라감
    // 달리기: 속도가 붙을수록 상체를 앞으로 숙인다 (허리에서 굽힘)
    const lean = wR * (0.07 + 0.13 * clamp((v - vr) / vr, 0, 1)) * (ac ? 1 - this.actW : 1);
    if (lean > 0.002) { _lnQ.setFromAxisAngle(_kX, lean); for (const b of A_UPPER) if (FIN[b]) FIN[b].premultiply(_lnQ); }
    for (const sd of ['Left', 'Right']) kneeLimit(FIN[sd + 'UpLeg'], FIN[sd + 'Leg'], FIN[sd + 'Foot'], FIN[sd + 'ToeBase']);
    for (const b of A_ORDER) this.setBone(b, FIN[b]);
    // 엉덩이 높이·앞뒤 이동 (웅크리기, 무게중심)
    let hy = wI * sampleS(A.idle, 'hy', this.idleT) + wW * sampleS(A.walk, 'hy', this.locoPh * A.walk.dur) + wR * sampleS(A.run, 'hy', this.locoPh * A.run.dur);
    let hz = 0, hx = 0;
    if (ac) { const k = this.actW * (upperOnly ? 0 : 1); hy += (sampleS(ac, 'hy', ct) - hy) * k; hz = sampleS(ac, 'hz', ct) * k; hx = sampleS(ac, 'hx', ct) * k; }
    hy -= A.idle.hy[0];
    this.tilt.rotation.x = 0; this.tilt.rotation.z = this.turnLean || 0;
    if (this.hurtT >= 0) this.tilt.rotation.x -= Math.sin(this.hurtT / 0.3 * Math.PI) * 0.22;
    this.tilt.position.set(hx * LEG * 0.5, 0.9 + hy * LEG, hz * LEG * 0.5);
    this.plantTarget = ac ? this.actW * clamp(1 - wMove * 3, 0, 1) : 0; this.footIK(dt); this.footTilt(dt);
    return true;
  }
  // 발 IK: 울퉁불퉁한 땅·경사·계단에서 발바닥이 땅에 닿게 골반을 낮추고 다리를 굽힌다 (땅을 뚫거나 뜨지 않게)
  footIK(dt) {
    const gf = this.groundFn; if (!gf) return;
    const V3 = THREE.Vector3, rootY = this.root.position.y, k = 1 - Math.exp(-dt * 14);
    this.root.updateMatrixWorld(true);
    const want = {}, delta = {};
    for (const sd of ['Left', 'Right']) {
      const f = this.bones[sd + 'Foot']; if (!f) return;
      const p = f.getWorldPosition(new V3());
      const lift = Math.max(0, p.y - rootY - this.ankleRest);        // 클립이 발을 든 높이
      const g = gf(p.x, p.z, rootY + 0.7);
      want[sd] = clamp(g + this.ankleRest + lift, p.y - 0.45, p.y + 0.3); delta[sd] = want[sd] - p.y;
    }
    // 골반: 낮은 쪽 발이 닿도록만 내린다 (올리지는 않음)
    const drop = clamp(Math.min(0, delta.Left, delta.Right), -0.45, 0);
    this.pelvisS = (this.pelvisS ?? 0) + (drop - (this.pelvisS ?? 0)) * k;
    this.tilt.position.y += this.pelvisS; this.root.updateMatrixWorld(true);
    // 제자리 동작(나무 패기·캐기·공격) 중엔 발을 평소 서 있던 자리에 고정 → 상체가 숙여도 무릎이 받아준다
    const pT = this.plantTarget || 0; this.plantW = (this.plantW || 0) + (pT - (this.plantW || 0)) * (1 - Math.exp(-dt * (pT > (this.plantW || 0) ? 10 : 6)));
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), R0 = this.root.position;
    for (const sd of ['Left', 'Right']) {
      const up = this.bones[sd + 'UpLeg'], lo = this.bones[sd + 'Leg'], ft = this.bones[sd + 'Foot'];
      const A0 = up.getWorldPosition(new V3()), B0 = lo.getWorldPosition(new V3()), C0 = ft.getWorldPosition(new V3());
      const st = this.stance || (this.stance = {});
      if (!st[sd] || this.plantW < 0.02 && !this.plantTarget && Math.hypot(this.vel.x, this.vel.z) < 0.3) {
        // 몸 기준(오른쪽 x, 앞 z) 발 위치 기억
        const dx = C0.x - R0.x, dz = C0.z - R0.z, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
        if (!st[sd]) st[sd] = { x: lx, z: lz }; else { st[sd].x += (lx - st[sd].x) * 0.1; st[sd].z += (lz - st[sd].z) * 0.1; }
      }
      const key = 'ik' + sd; this[key] = (this[key] ?? 0) + ((want[sd] - C0.y) - (this[key] ?? 0)) * k;
      const off = this[key], pw = this.plantW; if (Math.abs(off) < 0.003 && pw < 0.01) continue;
      const T = C0.clone(); T.y += off;
      if (pw > 0.01) { const o = st[sd], wx = R0.x + o.x * cy + o.z * sy, wz = R0.z - o.x * sy + o.z * cy; T.x += (wx - T.x) * pw; T.z += (wz - T.z) * pw; }
      const a = A0.distanceTo(B0), b = B0.distanceTo(C0), AT = T.clone().sub(A0);
      const d = clamp(AT.length(), Math.max(Math.abs(a - b) + 1e-3, 0.55 * (a + b)), a + b - 1e-3); const dir = AT.normalize();
      // 무릎은 항상 몸 앞쪽을 향함 (거의 펴진 다리에서 반대로 꺾이는 것 방지)
      const fwd = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const pole = B0.clone().sub(A0).normalize().multiplyScalar(0.3).add(fwd); pole.addScaledVector(dir, -pole.dot(dir));
      if (pole.lengthSq() < 1e-6) pole.copy(fwd).addScaledVector(dir, -fwd.dot(dir)); pole.normalize();
      const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
      const K = A0.clone().addScaledVector(dir, x).addScaledVector(pole, h), Tn = A0.clone().addScaledVector(dir, d);
      const Wup = up.getWorldQuaternion(new THREE.Quaternion()), Wlo = lo.getWorldQuaternion(new THREE.Quaternion()), Wft = ft.getWorldQuaternion(new THREE.Quaternion());
      const q1 = new THREE.Quaternion().setFromUnitVectors(B0.clone().sub(A0).normalize(), K.clone().sub(A0).normalize());
      const cur = C0.clone().sub(B0).applyQuaternion(q1).normalize();
      const q2 = new THREE.Quaternion().setFromUnitVectors(cur, Tn.clone().sub(K).normalize());
      const nUp = q1.clone().multiply(Wup), nLo = q2.clone().multiply(q1).multiply(Wlo);
      const setW = (bn, wq) => { const pw = bn.parent.getWorldQuaternion(new THREE.Quaternion()); bn.quaternion.copy(pw.invert().multiply(wq)); bn.updateMatrixWorld(true); };
      setW(up, nUp); setW(lo, nLo); setW(ft, Wft);
    }
  }
  // 발바닥을 경사면에 맞춰 기울임 (디딘 발만)
  footTilt(dt) {
    const gf = this.groundFn; if (!gf) return;
    const V3 = THREE.Vector3, fw = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), rt = new V3(fw.z, 0, -fw.x), k = 1 - Math.exp(-dt * 12);
    for (const sd of ['Left', 'Right']) {
      const ft = this.bones[sd + 'Foot']; const p = ft.getWorldPosition(new V3());
      const ry = this.root.position.y + 0.5, lift = Math.max(0, p.y - gf(p.x, p.z, ry) - this.ankleRest);
      const plant = clamp(1 - lift / 0.12, 0, 1);
      const pf = gf(p.x + fw.x * 0.15, p.z + fw.z * 0.15, ry) - gf(p.x - fw.x * 0.15, p.z - fw.z * 0.15, ry);
      const ps = gf(p.x + rt.x * 0.1, p.z + rt.z * 0.1, ry) - gf(p.x - rt.x * 0.1, p.z - rt.z * 0.1, ry);
      const key = 'ft' + sd, o = this[key] || (this[key] = { p: 0, r: 0 });
      o.p += (clamp(Math.atan2(pf, 0.3), -0.5, 0.5) * plant - o.p) * k; o.r += (clamp(Math.atan2(ps, 0.2), -0.35, 0.35) * plant - o.r) * k;
      if (Math.abs(o.p) + Math.abs(o.r) < 0.01) continue;
      const W = ft.getWorldQuaternion(new THREE.Quaternion());
      const R = new THREE.Quaternion().setFromAxisAngle(rt, -o.p).multiply(new THREE.Quaternion().setFromAxisAngle(fw, o.r));
      const pw = ft.parent.getWorldQuaternion(new THREE.Quaternion()); ft.quaternion.copy(pw.invert().multiply(R.multiply(W))); ft.updateMatrixWorld(true);
    }
  }
  // R: 몸(holder) 공간의 회전 → 뼈의 로컬 회전으로 변환
  setBone(name, R) {
    const b = this.bones[name]; if (!b) return;
    const pq = b.parent.getWorldQuaternion(this._q2); pq.premultiply(this._hq);
    const w = this.corr[name] ? R.clone().multiply(this.corr[name]).multiply(this.rest[name]) : R.clone().multiply(this.rest[name]);
    b.quaternion.copy(pq.invert().multiply(w));
    b.updateMatrixWorld(true);
  }
  // 계층 순서대로 회전을 누적한다: 골반 → 척추 → 가슴 → (어깨·팔, 목·머리), 골반 → 다리
  poseBones(p) {
    const Q = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
    this.skin.updateMatrixWorld(true);
    this._hq.copy(this.skin.getWorldQuaternion(new THREE.Quaternion())).invert();
    const { F, Rt, Up } = this;
    const hips = Q(Up, p.hipTwist).multiply(Q(F, p.hipRoll || 0));
    this.setBone('Hips', hips);
    let sp = hips.clone();
    const seg = [['Spine', 0.3], ['Spine1', 0.35], ['Spine2', 0.35]];
    for (const [n, k] of seg) { sp = sp.clone().multiply(Q(Rt, p.spine * k)).multiply(Q(Up, p.twist * k)).multiply(Q(F, -(p.hipRoll || 0) * k)); this.setBone(n, sp); }
    const chest = sp;
    const neck = chest.clone().multiply(Q(Rt, p.head * 0.5)).multiply(Q(Up, -p.twist * 0.35));
    this.setBone('Neck', neck);
    this.setBone('Head', neck.clone().multiply(Q(Rt, p.head * 0.5)).multiply(Q(Up, -p.twist * 0.35)));
    for (const [side, sw, bend, lw, sg] of [['Right', p.armR, p.bendR, p.lower, 1], ['Left', p.armL, p.bendL, p.lowerL, -1]]) {
      this.setBone(side + 'Shoulder', chest);
      const low = Q(F, sg * lw);
      this.setBone(side + 'Arm', chest.clone().multiply(Q(Rt, sw)).multiply(low));
      this.setBone(side + 'ForeArm', chest.clone().multiply(Q(Rt, sw + bend)).multiply(low));
      this.setBone(side + 'Hand', chest.clone().multiply(Q(Rt, sw + bend + 0.15)).multiply(low));
    }
    for (const [side, sw, kn] of [['Right', p.legR, p.kneeR], ['Left', p.legL, p.kneeL]]) {
      const up = hips.clone().multiply(Q(Rt, sw));
      this.setBone(side + 'UpLeg', up);
      this.setBone(side + 'Leg', hips.clone().multiply(Q(Rt, sw - kn)));
      // 발은 지면과 평행하게 (발목 보정)
      this.setBone(side + 'Foot', hips.clone().multiply(Q(Rt, Math.min(0.5, Math.max(-0.4, (sw - kn) * -0.0 + (kn - sw) * 0.25)))));
    }
  }
  // item: 장비 아이템 id (EQUIP) — base 모델에 금속 색을 입힌다
  setWeapon(item) {
    const E = EQUIP[item] || EQUIP.fist; this.item = item; const k = E.base; this.weapon = k;
    for (const w in this.weapons) this.weapons[w].visible = w === k;
    const g = this.weapons[k];
    if (!g.userData.mats) { g.userData.mats = []; g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); g.userData.mats.push([o.material, o.material.color.clone(), o.material.metalness]); } }); }
    for (const [m, c0, mt] of g.userData.mats) { if (m.emissive) { m.emissive.setHex(E.tier === 4 ? 0x5a78d8 : 0); m.emissiveIntensity = E.tier === 4 ? 0.38 : 1; } if (E.tint) { m.color.copy(c0).lerp(new THREE.Color(E.tint), k === 'pick' && m !== g.userData.head ? 0 : 0.75); m.metalness = k === 'bow' ? mt : 0.55; } else { m.color.copy(c0); m.metalness = mt; } }
  }
  setOffhand(item) {
    this.offItem = item; const k = !item || item === 'none' ? 'none' : item.includes('shield') ? 'shield' : 'torch'; this.offhand = k;
    this.shield.visible = k === 'shield'; this.torch.visible = k === 'torch';
    const T = OFFHANDS[item]?.tint;
    this.shield.traverse(o => { if (o.isMesh) { if (!o.userData.c0) { o.material = o.material.clone(); o.userData.c0 = o.material.color.clone(); } o.material.color.copy(o.userData.c0); if (T) { o.material.color.lerp(new THREE.Color(T), 0.7); o.material.metalness = 0.5; } else o.material.metalness = 0; } });
  }
  setArmor(id) {
    if (this.gear) { applyArmorLook(this.gear, id); return; }
    const tint = { hide_armor: 0xc89a70, fur_cloak: 0xe8e0d0, leather_armor: 0xa07050, bronze_armor: 0xe0a060, iron_armor: 0xb0b8c4 }[id];
    for (const m of this.mats) { if (!m.userData.c0) m.userData.c0 = m.color.clone(); m.color.copy(m.userData.c0); if (tint) m.color.multiply(new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.35)); }
  }
  armTransform(swing, lower, side, out) {
    const A = this.rigDef.A, h = this.rigDef.hand;
    const piv = new THREE.Vector3(A[0], A[1], side * A[2]);
    out.set(h[0], h[1], side * h[2]).sub(piv);
    rotX(out, side * lower); rotZ(out, swing);
    return out.add(piv);
  }
  updateAnim(dt, state) {
    this.root.position.copy(this.pos); this.root.rotation.y = this.yaw;
    const U = this.U.uPose.value;
    let bendR = 0.25, bendL = 0.2, twist = 0, spine = 0, kneeR = 0.08, kneeL = 0.08;
    let legR = 0, legL = 0, armR = 0.12, armL = 0.06, lower = this.boneMode ? 1.42 : 1.25, lowerL = null;
    const run = state.sprint ? 1 : 0;
    // 보폭 동기화: 실제 속도에 맞춰 다리를 돌려 발이 미끄러지지 않게
    const spd = Math.hypot(this.vel.x, this.vel.z);
    const amp = this.moveAmt * clamp(0.28 + spd * 0.075, 0, 0.82);
    if (this.gear) { this.gear.U.time.value += dt; this.gear.U.speed.value += (spd - this.gear.U.speed.value) * Math.min(1, dt * 4); }
    const step = Math.max(0.35, 2 * 0.92 * Math.sin(Math.max(amp * 0.62, 0.15)) + spd * 0.06);
    this.walkPh += dt * (spd > 0.15 ? spd / (2 * step) * Math.PI * 2 : 0);
    const s = Math.sin(this.walkPh);
    this.spd = spd;
    // 달리기 곡선: 허벅지는 앞쪽으로 치우쳐 흔들리고(앞 0.8 / 뒤 0.44), 무릎은 앞으로 내디딜 때 크게 접힌다
    legR = amp * (0.62 * s + 0.18); legL = amp * (-0.62 * s + 0.18);
    armL = 0.02 + amp * 0.55 * s; armR = 0.08 - amp * 0.55 * s;
    if (!this.boneMode) { armR = 0.35 - amp * 0.35 * s; }
    const W = WEAPONS[this.weapon];
    if (W.style === 'thrust') armR = 0.75 - amp * 0.2 * s;
    else if (this.weapon !== 'fist' && W.style !== 'bow') armR = 0.32 - amp * 0.45 * s;
    if (!this.onGround) { legR = 0.6; legL = -0.2; armL = 0.8; }
    const br = Math.sin(performance.now() * 0.002) * 0.03;
    armL += br; lower += br * 0.5;
    if (this.offhand === 'torch') armL = 0.62 + amp * 0.12 * s;
    if (this.offhand === 'shield') armL = this.blocking ? 1.45 : 0.55 + amp * 0.2 * s;
    let lunge = 0, bodyTilt = 0;
    if (W.style === 'bow' && this.aim > 0) { armR = lerp(armR, 1.5, this.aim); armL = this.offhand === 'none' ? lerp(armL, 1.45, this.aim) : armL; }
    if (W.style === 'throw' && this.charge > 0) { armR = 2.4 + Math.sin(performance.now() * 0.025) * 0.9; }
    if (this.atkT >= 0) {
      const t = this.atkT / this.atkDur;
      if (W.style === 'thrust') {
        if (t < 0.3) { armR = lerp(0.75, 0.5, t / 0.3); lunge = -0.15 * t / 0.3; }
        else if (t < 0.5) { const k = (t - 0.3) / 0.2; armR = lerp(0.5, 1.15, k); lunge = lerp(-0.15, 0.45, k); }
        else { const k = (t - 0.5) / 0.5; armR = lerp(1.15, 0.75, k); lunge = lerp(0.45, 0, k); }
        if (this.offhand === 'none') armL = 0.7 * (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4);
      } else if (W.style === 'stab') {
        if (t < 0.3) { armR = lerp(0.35, 1.9, t / 0.3); }
        else if (t < 0.55) { const k = (t - 0.3) / 0.25; armR = lerp(1.9, 0.6, k); lunge = 0.3 * k; bodyTilt = 0.1 * k; }
        else { const k = (t - 0.55) / 0.45; armR = lerp(0.6, 0.35, k); lunge = 0.3 * (1 - k); }
      } else if (W.style === 'bow') {
        armR = 1.5; armL = 1.45; lunge = -0.08 * (1 - t);
      } else if (W.style === 'throw') {
        const k = Math.min(1, t / 0.4); armR = lerp(2.8, 0.6, k); bodyTilt = 0.15 * k; lunge = 0.15 * k;
      } else {
        if (t < 0.35) { const k = smooth(0, 1, t / 0.35); armR = lerp(0.35, 2.7, k); bodyTilt = -0.12 * k; }
        else if (t < 0.55) { const k = (t - 0.35) / 0.2; armR = lerp(2.7, 0.0, k * k); bodyTilt = lerp(-0.12, 0.2, k); lunge = 0.25 * k; }
        else { const k = (t - 0.55) / 0.45; armR = lerp(0.0, 0.35, k); bodyTilt = lerp(0.2, 0, k); lunge = 0.25 * (1 - k); }
      }
    }
    if (this.gatherT >= 0) {
      const t = this.gatherT / 0.5;
      armR = 0.95 + Math.sin(t * Math.PI * 2) * 1.2; if (this.offhand === 'none') armL = 0.4 + Math.sin(t * Math.PI * 2) * 0.5; bodyTilt = 0.15;
    }
    // 무릎·팔꿈치·허리 (뼈대 모드 전용 세부 동작)
    // 앞으로 내딛는 다리는 무릎을 접어 들어 올리고, 디딘 다리는 살짝만 굽힌다
    const swingR = Math.max(0, Math.cos(this.walkPh)), swingL = Math.max(0, -Math.cos(this.walkPh));
    const runK = clamp(spd / 5.5, 0, 1);
    kneeR += amp * (0.3 + (0.6 + 1.0 * runK) * Math.pow(swingR, 1.5)); kneeL += amp * (0.3 + (0.6 + 1.0 * runK) * Math.pow(swingL, 1.5));
    bendR = 0.22 + runK * 0.85 * this.moveAmt; bendL = 0.22 + runK * 0.85 * this.moveAmt;
    spine = amp * 0.18;
    if (!this.onGround) { kneeR = 0.9; kneeL = 0.5; }
    twist = -amp * 0.22 * s;
    if (this.atkT >= 0) { const t = this.atkT / this.atkDur; const st = W.style; if (st === 'swing') { bendR = t < 0.35 ? lerp(0.25, 1.4, t / 0.35) : t < 0.55 ? lerp(1.4, 0.1, (t - 0.35) / 0.2) : lerp(0.1, 0.25, (t - 0.55) / 0.45); twist = t < 0.35 ? -0.45 * t / 0.35 : t < 0.6 ? lerp(-0.45, 0.4, (t - 0.35) / 0.25) : lerp(0.4, 0, (t - 0.6) / 0.4); spine = bodyTilt * 0.6; } else if (st === 'thrust') { bendR = t < 0.3 ? 1.3 : t < 0.5 ? lerp(1.3, 0.05, (t - 0.3) / 0.2) : 0.3; twist = t < 0.3 ? -0.35 : t < 0.5 ? 0.3 : 0.1; } else if (st === 'stab') { bendR = t < 0.3 ? 1.6 : 0.2; twist = t < 0.3 ? -0.5 : lerp(0.45, 0, (t - 0.3) / 0.7); } }
    if (W.style === 'bow' && this.aim > 0) { bendR = lerp(bendR, 0.2, this.aim); bendL = lerp(bendL, 0.05, this.aim); twist = lerp(twist, -0.6, this.aim); }
    if (W.style === 'thrust' && this.atkT < 0) bendR = 0.55;
    if (W.style === 'thrust' && this.atkT >= 0 && this.offhand === 'none') bendL = 0.9;
    if (this.offhand === 'shield') bendL = this.blocking ? 1.25 : 0.9;
    if (this.offhand === 'torch') bendL = 0.75;
    if (this.gatherT >= 0) { bendR = 0.9; bendL = 0.9; spine = 0.35; kneeR = kneeL = 0.5; }
    if (this.dodgeT >= 0) { bendR = bendL = 2.0; kneeR = kneeL = 2.0; }
    U.set(armR, armL, legR, legL);
    this.U.uLower.value = lower;
    this.pose = { armR, armL, bendR, bendL, lower, lowerL: lower, legR, legL, kneeR, kneeL, twist, spine, head: -bodyTilt * 0.5 - spine * 0.6, hipTwist: amp * 0.18 * s, hipRoll: amp * 0.06 * Math.cos(this.walkPh) };
    const P0 = this.pose; this.crouch = 0;
    if (this.gatherT >= 0) { const c = Math.sin(this.gatherT / 0.5 * Math.PI * 2); Object.assign(P0, { spine: 0.6, head: -0.25, legR: 0.55, legL: 0.15, kneeR: 1.15, kneeL: 0.75, armR: 0.55 + c * 0.45, bendR: 0.5 - c * 0.3, armL: this.offhand === 'none' ? 0.6 - c * 0.3 : P0.armL, bendL: 0.6 }); this.crouch = 0.24; }
    if (this.hurtT >= 0) { const k = Math.sin(this.hurtT / 0.3 * Math.PI); P0.spine -= 0.4 * k; P0.head -= 0.35 * k; P0.bendR += 0.7 * k; P0.bendL += 0.9 * k; P0.armL += 0.6 * k; P0.twist += 0.25 * k; }
    if (this.dodgeT >= 0) Object.assign(P0, { armR: 0.9, armL: 0.9, bendR: 1.5, bendL: 1.5, legR: 1.5, legL: 1.4, kneeR: 2.3, kneeL: 2.3, spine: 0.55, head: 0.45, twist: 0 });
    if (this.deadT >= 0) Object.assign(P0, { armR: 0.3, armL: 0.45, bendR: 0.25, bendL: 0.15, lower: 1.05, lowerL: 1.1, legR: 0.12, legL: -0.08, kneeR: 0.25, kneeL: 0.35, spine: -0.1, twist: 0.15, head: -0.3 });
    // 가만히 있을 때: 숨쉬기, 체중 이동, 살짝 둘러보기
    const tNow = performance.now() / 1000, idle = 1 - Math.min(1, this.moveAmt * 2);
    if (this.deadT < 0 && this.dodgeT < 0) {
      P0.spine += Math.sin(tNow * 1.7) * 0.025 * idle; P0.armL += Math.sin(tNow * 1.7 + 0.4) * 0.02 * idle; P0.armR += Math.sin(tNow * 1.7 + 0.8) * 0.02 * idle;
      P0.hipRoll += Math.sin(tNow * 0.45) * 0.035 * idle; P0.head += Math.sin(tNow * 0.31) * 0.03 * idle; P0.twist += Math.sin(tNow * 0.23) * 0.05 * idle;
    }
    // 착지: 공중에 있던 시간만큼 무릎을 굽혀 충격을 받는다
    if (!this.onGround) this.airT = (this.airT || 0) + dt; else if (this.airT > 0.15) { this.landK = Math.min(1, this.airT * 1.4); this.airT = 0; } else this.airT = 0;
    this.landK = Math.max(0, (this.landK || 0) - dt * 3.2);
    if (this.landK > 0) { const k = Math.sin(this.landK * Math.PI * 0.5); P0.kneeR += 0.7 * k; P0.kneeL += 0.7 * k; P0.legR += 0.35 * k; P0.legL += 0.35 * k; P0.spine += 0.25 * k; this.crouch += 0.12 * k; }
    // 관성 보간(inertialization, 대형 게임의 동작 전환 기법): 걷기 주기 같은 연속 동작은 그대로 두고,
    // 상황이 바뀌며 자세가 '뚝' 바뀌는 순간의 차이만 흡수했다가 짧게 풀어 준다
    const rate = this.deadT >= 0 ? 5 : this.dodgeT >= 0 ? 22 : this.atkT >= 0 ? 20 : 11;
    const decay = Math.exp(-dt * rate), thr = 0.15 + 8 * dt;
    if (!this.prevT) { this.prevT = Object.assign({}, P0); this.off = {}; this.sp = {}; }
    for (const k in P0) {
      const jump = P0[k] - (this.prevT[k] ?? P0[k]);
      if (Math.abs(jump) > thr) this.off[k] = (this.off[k] || 0) - jump;
      this.off[k] = (this.off[k] || 0) * decay;
      this.sp[k] = P0[k] + this.off[k]; this.prevT[k] = P0[k];
    }
    this.pose = this.sp;
    // 도는 쪽으로 몸이 기운다
    const dyaw = angDiff(this.lastYaw ?? this.yaw, this.yaw); this.lastYaw = this.yaw;
    this.turnLean = (this.turnLean || 0) + (clamp(-dyaw / Math.max(dt, 1e-3) * 0.035 * Math.min(1, spd / 4), -0.22, 0.22) - (this.turnLean || 0)) * (1 - Math.exp(-dt * 7));
    const tRx = bodyTilt + Math.min(0.16, spd * 0.02), tPy = 0.9 - (this.boneMode ? (0.03 + Math.abs(Math.cos(this.walkPh)) * -0.05) * (amp / 0.6) + Math.min(kneeR, kneeL) * 0.04 + this.crouch : -Math.abs(s) * 0.06 * this.moveAmt);
    if (!this.tS) this.tS = { rx: tRx, py: tPy, pz: lunge, orx: 0, opy: 0, opz: 0 };
    const tdec = Math.exp(-dt * (this.atkT >= 0 ? 20 : 11)), T = this.tS;
    for (const [k, v, o, th] of [['rx', tRx, 'orx', 0.06], ['py', tPy, 'opy', 0.04], ['pz', lunge, 'opz', 0.05]]) { const j = v - T[k]; if (Math.abs(j) > th + 2 * dt) T[o] -= j; T[o] *= tdec; T[k] = v; }
    this.tilt.rotation.set(T.rx + T.orx, 0, this.turnLean);
    this.tilt.position.set(0, T.py + T.opy, T.pz + T.opz);
    if (this.dodgeT >= 0) {
      const t = this.dodgeT / 0.42;
      this.tilt.rotation.x = t * Math.PI * 2; this.tilt.position.y = 0.55 + Math.abs(Math.cos(t * Math.PI)) * 0.35;
      U.set(1.8, 1.8, 1.2, 1.2); armR = 1.8; armL = 1.8;
    }
    if (this.hurtT >= 0) { this.tilt.rotation.x -= Math.sin(this.hurtT / 0.3 * Math.PI) * 0.25; }
    if (this.deadT >= 0) { const k0 = Math.min(1, this.deadT / 0.9), k = k0 < 0.35 ? k0 * k0 * 2.2 : 1 - Math.pow(1 - k0, 3) * 0.73; this.tilt.rotation.x = -Math.min(1, k) * Math.PI / 2; this.tilt.position.y = lerp(0.9, 0.25, Math.min(1, k)); }
    // 오른손 무기
    let hp;
    if (this.boneMode) { this.root.updateMatrixWorld(true);
      const clips = this.animPose(dt); if (!clips) this.poseBones(this.pose);
      // 클립 ↔ 절차 동작 전환 순간은 직전 자세에서 0.18초 동안 이어 붙인다
      if (clips !== this.usingClips) { this.usingClips = clips; this.modeBlend = 0.18; }
      if (this.modeBlend > 0) { const k = 1 - this.modeBlend / 0.18; for (const b of A_ORDER) { const bn = this.bones[b], pq = this.prevLocal[b]; if (bn && pq) bn.quaternion.slerpQuaternions(pq, bn.quaternion.clone(), k); } this.modeBlend = Math.max(0, this.modeBlend - dt); }
      for (const b of A_ORDER) { const bn = this.bones[b]; if (bn) (this.prevLocal[b] || (this.prevLocal[b] = new THREE.Quaternion())).copy(bn.quaternion); }
      this.rig.updateMatrixWorld(true); hp = this.rig.worldToLocal(this.bones.RightHand.getWorldPosition(new THREE.Vector3())); hp.x += 0.02; }
    else hp = this.armTransform(armR, lower, 1, new THREE.Vector3());
    this.hand.position.copy(hp);
    let d = new THREE.Vector3(...W.d); rotZ(d, armR);
    if (this.boneMode) {
      // 실제 아래팔 뼈 방향을 기준으로 무기 각도를 정한다 (손에 붙어 있도록)
      const fa = this.rig.worldToLocal(this.bones.RightForeArm.getWorldPosition(new THREE.Vector3()));
      const fd = hp.clone().sub(fa); fd.z = 0; fd.normalize();
      const ang = Math.atan2(W.d[1], W.d[0]) + Math.PI / 2;
      d = fd; rotZ(d, ang);
      hp.addScaledVector(fd.clone(), 0); this.hand.position.copy(hp);
    }
    const Y = d.normalize(), Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(Y.y, -Y.x, 0);
    this.hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    this.arrowNock.visible = W.style === 'bow' && this.aim > 0.3 && state.hasAmmo;
    if (this.arrowNock.visible) { this.arrowNock.position.set(0.12, 0.0, 0); this.arrowNock.rotation.set(0, 0, Math.PI / 2); }
    // 왼손
    const lp = this.boneMode ? this.rig.worldToLocal(this.bones.LeftHand.getWorldPosition(new THREE.Vector3())) : this.armTransform(armL, lower, -1, new THREE.Vector3());
    this.lhand.position.copy(lp);
    if (this.offhand === 'shield') { this.lhand.quaternion.identity(); this.lhand.rotation.set(0, 0, this.blocking ? -0.05 : -0.6); this.lhand.position.x += 0.04; }
    else if (this.offhand === 'torch') { this.lhand.rotation.set(0, 0, -0.35); this.torchFlame.scale.setScalar(0.85 + Math.random() * 0.3); }
  }
}

// ---------- 야생동물 정의
export const TYPES = {
  // ---- 빛나는 심연
  glowrabbit: { wallDmg: 0, name: '이끼토끼', model: 'wild-rabbit', ai: 'rabbit', size: 0.75, faceX: true, tint: 0x2a6a70, glow: 0x20e0c0, glowK: 0.3, hp: 30, walk: 2, run: 7.4, r: 0.35, detect: 8, passive: true, drops: { meat: 1, glow_silk: 1 }, bob: 0.25, score: 15 },
  glowdeer: { name: '등불사슴', model: 'wild-deer', ai: 'deer', size: 2.3, by: 'h', tint: 0x2a4a80, glow: 0x40a0ff, glowK: 0.26, hp: 70, walk: 2.2, run: 9.5, r: 0.7, detect: 13, passive: true, drops: { meat: 3, hide: 2, glow_silk: 2 }, bob: 0.08, score: 35 },
  gloomwolf: { wallDmg: 6, name: '심연 늑대', model: 'wild-wolf', ai: 'wolf', size: 2.0, tint: 0x181030, glow: 0x7a40ff, glowK: 0.24, hp: 130, walk: 2.8, run: 8.4, r: 0.65, detect: 17, attacks: ['bite'], dmg: { bite: 19 }, drops: { meat: 1, hide: 2, fang: 2 }, bob: 0.07, score: 70 },
  crystalboar: { wallDmg: 14, name: '수정 멧돼지', model: 'wild-boar', ai: 'boar', size: 2.1, faceX: true, tint: 0x283858, glow: 0x30b0ff, glowK: 0.16, hp: 210, walk: 2.2, run: 7.4, r: 0.9, detect: 11, territorial: true, attacks: ['charge', 'bite'], dmg: { bite: 18, charge: 34 }, drops: { meat: 3, hide: 2, lumen: 1 }, bob: 0.06, score: 90 },
  palecroc: { wallDmg: 8, name: '눈먼 악어', model: 'swamp-crocodile', ai: 'croc', size: 4.2, faceX: true, tint: 0xb8d8e0, glow: 0x60d0d0, glowK: 0.14, hp: 260, walk: 1.4, run: 4.2, r: 1.1, detect: 8, water: true, attacks: ['lunge', 'bite'], dmg: { bite: 20, lunge: 32 }, drops: { meat: 3, hide: 3, fang: 2 }, bob: 0.02, score: 110 },
  glowbat: { name: '천장 매', model: 'giant-eagle', ai: 'eagle', size: 1.5, faceX: true, tint: 0x301848, glow: 0xff50c0, glowK: 0.22, hp: 70, walk: 8, run: 19, r: 0.8, detect: 24, fly: true, attacks: ['swoop'], dmg: { swoop: 20 }, drops: { feather: 3, glow_silk: 1 }, bob: 0, score: 60 },
  gloomsaber: { wallDmg: 30, name: '신전의 검치호', model: 'saber-predator', ai: 'saber', size: 2.9, faceX: true, tint: 0x14202e, glow: 0x20ffd0, glowK: 0.2, hp: 420, walk: 2.4, run: 8.8, r: 1.15, detect: 16, attacks: ['pounce', 'combo'], dmg: { pounce: 34, combo: 15 }, drops: { fang: 4, hide: 3, lumen: 2 }, bob: 0.05, score: 260 },
  rabbit: { wallDmg: 0, name: '산토끼', model: 'wild-rabbit', size: 0.7, faceX: true, hp: 18, walk: 2, run: 7.2, r: 0.35, detect: 8, passive: true, drops: { meat: 1 }, bob: 0.25, score: 10 },
  deer: { name: '사슴', model: 'wild-deer', size: 2.1, by: 'h', hp: 40, walk: 2.2, run: 9.5, r: 0.7, detect: 14, passive: true, drops: { meat: 3, hide: 2, bone: 1 }, bob: 0.08, score: 25 },
  boar: { wallDmg: 6, name: '멧돼지', model: 'wild-boar', size: 1.6, faceX: true, hp: 65, walk: 2.4, run: 6.6, r: 0.75, detect: 8, territorial: true, fearFire: true, attacks: ['charge', 'bite'], dmg: { bite: 8, charge: 16 }, drops: { meat: 2, hide: 1 }, bob: 0.06, score: 30 },
  wolf: { wallDmg: 2, name: '늑대', model: 'wild-wolf', size: 1.75, hp: 50, walk: 2.8, run: 8.3, r: 0.6, detect: 15, nightDetect: 24, fearFire: true, attacks: ['bite'], dmg: { bite: 9 }, drops: { meat: 1, hide: 1, fang: 1, bone: 1 }, bob: 0.07, score: 30 },
  croc: { wallDmg: 5, name: '늪악어', model: 'swamp-crocodile', size: 3.7, faceX: true, hp: 130, walk: 1.4, run: 3.6, r: 1.0, detect: 7, water: true, attacks: ['lunge', 'bite'], dmg: { bite: 12, lunge: 22 }, drops: { meat: 2, hide: 2, fang: 2 }, bob: 0.02, score: 60 },
  bear: { wallDmg: 30, name: '거대 곰', model: 'giant-bear', size: 2.9, by: 'h', faceX: true, hp: 300, walk: 2.0, run: 6.6, r: 1.15, detect: 14, nightDetect: 40, boss: true, attacks: ['swipe', 'slam'], dmg: { swipe: 24, slam: 28 }, drops: { meat: 4, hide: 3, fang: 2, claw: 1 }, bob: 0.05, score: 200 },
  snowwolf: { wallDmg: 3, name: '설원 늑대', model: 'wild-wolf', tint: 0xe8eef4, size: 1.9, hp: 85, walk: 2.8, run: 8.6, r: 0.65, detect: 18, nightDetect: 28, fearFire: true, attacks: ['bite'], dmg: { bite: 14 }, drops: { meat: 1, hide: 2, fang: 1, bone: 1 }, bob: 0.07, score: 45 },
  ashboar: { wallDmg: 10, name: '잿빛 멧돼지', model: 'wild-boar', tint: 0x7a4a3a, size: 1.8, faceX: true, hp: 120, walk: 2.4, run: 7.2, r: 0.8, detect: 11, territorial: true, attacks: ['charge', 'bite'], dmg: { bite: 14, charge: 26 }, drops: { meat: 3, hide: 2, bone: 1 }, bob: 0.06, score: 50 },
  eagle: { name: '거대 독수리', model: 'giant-eagle', size: 2.6, faceX: true, hp: 60, walk: 9, run: 20, r: 1.1, detect: 30, fly: true, attacks: ['swoop'], dmg: { swoop: 14 }, drops: { meat: 2, fang: 1, feather: 3 }, bob: 0, score: 70 },
  saber: { wallDmg: 26, name: '검치호', model: 'saber-predator', size: 3.0, faceX: true, hp: 360, walk: 2.6, run: 9.0, r: 1.2, detect: 24, nightDetect: 60, boss: true, attacks: ['pounce', 'combo'], dmg: { pounce: 30, combo: 12 }, drops: { fang: 4, hide: 3 }, bob: 0.05, score: 350 },
};

const V1 = new THREE.Vector3();
let EID = 0;
export class Enemy {
  constructor(g, type, x, z, opts = {}) {
    this.id = ++EID; this.g = g; this.type = type; this.c = TYPES[type];
    this.alpha = !!opts.alpha; this.raider = !!opts.raider;
    this.title = opts.title; this.bossId = opts.bossId;
    const scale = opts.scale || (this.alpha ? 1.3 : 1);
    this.maxHp = Math.round(this.c.hp * (this.alpha ? g.mode.alphaHp : 1) * (opts.hpMul || 1));
    this.hp = this.maxHp; this.r = this.c.r * scale;
    const src = g.models[this.c.model];
    this.model = this.c.build ? this.c.build(this.c.size * scale, this) : src ? normalizeModel(src, { size: this.c.size * scale, by: this.c.by, faceX: this.c.faceX }) : fallbackModel(0x6a5040, this.c.size * 0.4 * scale, this.c.size * 0.5 * scale, this.c.size * scale);
    const tint = opts.tint ?? this.c.tint;
    if (tint) for (const m of this.model.userData.mats) { m.color = m.color.clone().lerp(new THREE.Color(tint), 0.6); }
    else if (this.alpha) for (const m of this.model.userData.mats) { m.color = m.color.clone().multiplyScalar(0.75); m.color.r *= 1.2; }
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.add(this.model); this.root.add(this.body);
    g.scene.add(this.root);
    this.mats = this.model.userData.mats;
    if (this.c.glow) for (const m of this.mats) { m.userData.glow = new THREE.Color(this.c.glow); m.userData.glowK = this.c.glowK || 0.22; }
    if (this.c.deco) this.c.deco(this);
    for (const m of this.mats) addRim(m);
    const lm = LEG_MODE[this.c.ai || type];
    if (src && lm !== undefined && !(this.model.userData.clips || []).length) {
      const R = legRigFor(src, !!this.c.faceX, lm, this.c.ai || type);
      this.legU = { uLeg: { value: new THREE.Vector4(0, 0, 0, 0) }, uR1: { value: new THREE.Vector4(R.legTop, R.blend, R.pf, R.pb) }, uR2: { value: new THREE.Vector4(R.fMid, R.lMid, R.py, R.lw) }, uR3: { value: new THREE.Vector4(R.fi === 0 ? 1 : 0, lm, R.fmn, R.flen) }, uR4: { value: new THREE.Vector4(R.reach0, R.minY, 0, 0) } };
      for (const m of this.mats) legMaterial(m, this.legU);
      this.legPh = Math.random() * 6; this.legAmp = 0;
    }
    // 애니메이션이 들어 있는 GLB라면 (Tripo 등) 실제 동작을 재생
    const clips = this.model.userData.clips || [];
    if (clips.length) {
      this.mixer = new THREE.AnimationMixer(this.model.userData.inner); this.acts = {};
      const find = (re) => clips.find(c => re.test(c.name));
      for (const [k, re] of [['idle', /idle|stand/i], ['walk', /walk/i], ['run', /run|gallop|sprint/i], ['attack', /attack|bite|hit_?a|swipe/i], ['hurt', /hurt|damage|hit$/i], ['death', /death|die|dead/i]]) { const c = find(re); if (c) this.acts[k] = this.mixer.clipAction(c); }
      this.curAct = null; this.playAct('idle');
    }
    this.pos = new THREE.Vector3(x, H(x, z), z); this.home = new THREE.Vector3(x, 0, z); this.origin = new THREE.Vector3(x, 0, z);
    this.yaw = Math.random() * 6.28; this.kv = new THREE.Vector3();
    this.state = 'wander'; this.t = 0; this.cd = rand(1, 3); this.flash = 0; this.stun = 0; this.slow = 0;
    this.target = new THREE.Vector3(x, 0, z); this.ph = Math.random() * 6; this.moving = 0;
    this.alt = this.c.fly ? 12 : 0; this.dead = false; this.deadT = 0; this.lastHit = -10; this.recentDmg = 0;
    this.aggro = !!opts.aggro || this.raider; this.speedMul = 1;
    if (this.c.fly) { this.orbitA = Math.random() * 6.28; }
    this.pickWander();
  }
  get name() { return this.title || ((this.alpha ? '우두머리 ' : '') + this.c.name); }
  hostile() { return !this.c.passive; }
  get isBoss() { return this.c.boss || !!this.bossId; }
  pickWander() {
    const R = this.c.water ? 10 : this.raider ? 6 : 16;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28, r = Math.random() * R;
      const x = this.home.x + Math.cos(a) * r, z = this.home.z + Math.sin(a) * r, h = H(x, z);
      if (this.c.water ? h < 0.3 : h > -0.2) { this.target.set(x, 0, z); break; }
    }
    this.t = rand(3, 7);
  }
  faceTo(x, z, dt, rate = 8) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    const d = angDiff(this.yaw, want);
    this.yaw += clamp(d, -rate * dt, rate * dt);
    return Math.abs(d);
  }
  moveDir(dx, dz, sp, dt) {
    const L = Math.hypot(dx, dz); if (L < 1e-4) return;
    const nx = this.pos.x + dx / L * sp * dt, nz = this.pos.z + dz / L * sp * dt;
    const h = H(nx, nz);
    if (!this.c.water && !this.c.fly && h < -0.5) { this.pickWander(); return; }
    if (this.c.water && h > 1.2 && !this.aggro) return;
    this.pos.x = nx; this.pos.z = nz; this.moving = sp;
  }
  moveTo(x, z, sp, dt) {
    this.faceTo(x, z, dt, 6);
    this.moveDir(Math.sin(this.yaw), Math.cos(this.yaw), sp, dt);
  }
  // 모닥불 회피: 불빛 반경 안으로 들어오지 못하게
  fireBlock() {
    if (!this.c.fearFire || this.state === 'dart') return false;
    let hit = false;
    for (const f of this.g.fearSources()) {
      const dx = this.pos.x - f.x, dz = this.pos.z - f.z, d = Math.hypot(dx, dz), R = f.R + 0.8;
      if (d < R) { const k = R / Math.max(d, 0.01); this.pos.x = f.x + dx * k; this.pos.z = f.z + dz * k; hit = true; }
    }
    return hit;
  }
  damage(amount, from, knock = 0, opts = {}) {
    if (this.dead) return 0;
    if (this.shielded) { this.g.fx.burst(this.pos.x, this.pos.y + 1.6, this.pos.z, 6, 'spark'); sfx.stone(); return 0; }
    let dmg = amount;
    if (this.vulnerable > 0) dmg *= 1.5;
    dmg = Math.round(dmg);
    this.hp -= dmg; this.flash = 0.15; this.lastHit = this.g.clock; this.recentDmg += dmg;
    if (from && knock > 0 && !this.isBoss) { V1.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(knock * (this.c.passive ? 6 : 5)); this.kv.add(V1); }
    if (this.c.passive) { this.state = 'flee'; this.t = 4; }
    else if (!this.aggro) { this.aggro = true; }
    if (!this.isBoss && this.state !== 'strike' && !opts.noStagger) { this.stun = Math.max(this.stun, this.c.passive ? 0 : 0.28); }
    if (this.hp <= 0) this.die();
    return dmg;
  }
  die() {
    this.dead = true; this.deadT = 0; this.state = 'dead';
    if (this.tele) { this.g.fx.removeTele(this.tele); this.tele = null; }
    this.g.onEnemyKilled(this);
  }
  // 공격 판정 도우미
  playerIn(kind, opts) {
    const P = this.g.player.pos;
    const dx = P.x - (opts.x ?? this.pos.x), dz = P.z - (opts.z ?? this.pos.z), d = Math.hypot(dx, dz);
    if (kind === 'ring') return d < opts.r + 0.35;
    if (kind === 'cone') { if (d > opts.r + 0.35) return false; const a = Math.atan2(dx, dz); return Math.abs(angDiff(opts.yaw, a)) < opts.arc / 2 + 0.2 || d < 1.0; }
    return false;
  }
  startAttack(kind) {
    const g = this.g, P = g.player.pos, c = this.c, fx = g.fx;
    this.atk = kind; this.state = 'windup'; this.hitDone = false;
    const yaw = Math.atan2(P.x - this.pos.x, P.z - this.pos.z); this.yaw = yaw;
    if (c.start && c.start(this, kind)) return;
    const m = this.alpha ? 1.25 : 1;
    const self = this;
    switch (kind) {
      case 'bite': this.t = 0.38; break;
      case 'charge': this.t = 0.75; this.tele = fx.telegraph('line', this.pos.x, this.pos.z, { w: 1.8, len: 12, dur: 0.75, yaw, follow: () => ({ x: self.pos.x, z: self.pos.z, yaw: self.yaw }) }); this.lockYaw = true; break;
      case 'lunge': this.t = 0.6; this.tele = fx.telegraph('line', this.pos.x, this.pos.z, { w: 2, len: 6.5, dur: 0.6, yaw }); break;
      case 'swipe': this.t = 0.72; this.tele = fx.telegraph('cone', this.pos.x, this.pos.z, { r: 3.8, arc: 2.2, dur: 0.72, yaw }); break;
      case 'slam': this.t = 1.1; this.tele = fx.telegraph('ring', this.pos.x, this.pos.z, { r: 5, dur: 1.1 }); sfx.roar(); g.shake(0.3); break;
      case 'combo': this.combo = 3; this.t = 0.42; this.tele = fx.telegraph('cone', this.pos.x, this.pos.z, { r: 3.4 * m, arc: 1.9, dur: 0.42, yaw }); break;
      case 'pounce': {
        const v = g.player.vel; const lx = P.x + v.x * 0.35, lz = P.z + v.z * 0.35;
        this.land = new THREE.Vector3(lx, 0, lz); this.from = this.pos.clone();
        this.t = 0.72; this.tele = fx.telegraph('ring', lx, lz, { r: 2.6 * m, dur: 0.72 }); sfx.roar(); break;
      }
      case 'swoop': {
        this.t = 0.95; this.swoopYaw = yaw; this.from = this.pos.clone();
        this.tele = fx.telegraph('line', this.pos.x, this.pos.z, { w: 2.4, len: Math.hypot(P.x - this.pos.x, P.z - this.pos.z) + 6, dur: 0.95, yaw });
        sfx.screech(); break;
      }
    }
  }
  strike() {
    const g = this.g, c = this.c, m = this.alpha ? 1.25 : 1, dm = (k) => c.dmg[k] * m * g.mode.enemyDmg;
    this.tele = null;
    if (c.strike && c.strike(this)) return;
    switch (this.atk) {
      case 'bite': {
        const P = g.player.pos, d = Math.hypot(P.x - this.pos.x, P.z - this.pos.z);
        if (d < this.r + 1.7 && Math.abs(angDiff(this.yaw, Math.atan2(P.x - this.pos.x, P.z - this.pos.z))) < 1.3) g.hurtPlayer(dm('bite'), this.pos, 0.6, this);
        this.lunge = 0.35; if (this.afterBite) { this.state = this.afterBite; this.afterBite = null; this.t = 1.3; this.cd = rand(2.5, 4.5); } else { this.state = 'recover'; this.t = this.type === 'wolf' ? rand(0.7, 1.2) : 1.0; } break;
      }
      case 'charge': this.state = 'dash'; this.t = 0.85; this.dashSp = 16; break;
      case 'lunge': this.state = 'dash'; this.t = 0.32; this.dashSp = 20; break;
      case 'swipe': {
        if (this.playerIn('cone', { r: 3.8, arc: 2.2, yaw: this.yaw })) g.hurtPlayer(dm('swipe'), this.pos, 1.4, this);
        g.fx.burst(this.pos.x + Math.sin(this.yaw) * 2, this.pos.y + 1, this.pos.z + Math.cos(this.yaw) * 2, 8, 'dust');
        this.state = 'recover'; this.t = 0.85; this.lunge = 0.5; sfx.swing(); break;
      }
      case 'slam': {
        if (this.playerIn('ring', { r: 5 })) g.hurtPlayer(dm('slam'), this.pos, 2.2, this);
        g.fx.burst(this.pos.x, this.pos.y + 0.2, this.pos.z, 30, 'dust'); g.shake(0.6); sfx.heavy();
        this.state = 'recover'; this.t = 1.6; this.vulnerable = 1.6; break;
      }
      case 'combo': {
        if (this.playerIn('cone', { r: 3.4 * m, arc: 1.9, yaw: this.yaw })) g.hurtPlayer(dm('combo'), this.pos, 0.8, this);
        sfx.swing(); this.lunge = 0.6; this.combo--;
        if (this.combo > 0) {
          const P = g.player.pos; this.yaw = Math.atan2(P.x - this.pos.x, P.z - this.pos.z);
          this.moveDir(Math.sin(this.yaw), Math.cos(this.yaw), 12, 0.08);
          this.state = 'windup'; this.t = 0.3; this.tele = g.fx.telegraph('cone', this.pos.x, this.pos.z, { r: 3.4 * m, arc: 1.9, dur: 0.3, yaw: this.yaw });
        } else { this.state = 'recover'; this.t = 1.1; }
        break;
      }
      case 'pounce': this.state = 'leap'; this.t = 0; break;
      case 'swoop': this.state = 'dive'; this.t = 0; this.hitDone = false; break;
    }
  }
  chooseAttack(d) {
    const A = this.c.attacks, r = this.r;
    if (this.c.choose) return this.c.choose(this, d);
    switch (this.c.ai || this.type) {
      case 'wolf': return d < r + 1.4 ? 'bite' : null;
      case 'boar': if (d > 4 && d < 11 && this.cd <= 0) return 'charge'; return d < r + 1.3 ? 'bite' : null;
      case 'croc': if (d < 6 && this.cd <= 0) return 'lunge'; return d < r + 1.4 ? 'bite' : null;
      case 'bear': if (d < 3.6) return Math.random() < 0.28 && this.cd <= 0 ? 'slam' : 'swipe'; return null;
      case 'saber': if (d > 4.5 && d < 12 && this.cd <= 0) return 'pounce'; return d < 3.3 ? 'combo' : null;
    }
    return null;
  }
  update(dt) {
    const g = this.g, c = this.c, P = g.player.pos;
    this.ph += dt * (this.moving > 0.1 ? this.moving * 1.6 : 1);
    this.moving = 0;
    if (this.flash > 0) this.flash -= dt;
    if (this.vulnerable > 0) this.vulnerable -= dt;
    if (this.slow > 0) this.slow -= dt;
    this.recentDmg = Math.max(0, this.recentDmg - dt * 12);
    if (this.dead) { this.deadT += dt; this.visual(dt); return; }
    if (c.static) { this.pos.x = this.origin.x; this.pos.z = this.origin.z; c.tick?.(this, dt); this.visual(dt); return; }
    this.cd -= dt;
    if (c.tick && c.tick(this, dt)) { this.after(); this.visual(dt); return; }
    // 넉백
    if (this.kv.lengthSq() > 0.01) { this.pos.x += this.kv.x * dt; this.pos.z += this.kv.z * dt; this.kv.multiplyScalar(Math.max(0, 1 - dt * 8)); }
    const dx = P.x - this.pos.x, dz = P.z - this.pos.z, d = Math.hypot(dx, dz);
    const night = g.night > 0.5;
    const pAlive = g.playerAlive();
    const sp = (this.slow > 0 ? 0.5 : 1) * this.speedMul;
    if (c.fly) { this.updateFlyer(dt, d, pAlive); this.visual(dt); return; }
    if (this.stun > 0) { this.stun -= dt; this.after(); this.visual(dt); return; }
    this.t -= dt;
    // 우두머리와 싸우는 동안: 다른 짐승은 싸움터에 끼어들지 못하고 밖으로 물러난다
    const A = g.arena; let inArena = false;
    if (A && !this.isBoss && !this.beaconTarget) {
      const ax = this.pos.x - A.x, az = this.pos.z - A.z, ad = Math.hypot(ax, az) || 1;
      inArena = ad < A.R + 8;
      if (ad < A.R + 3 && this.state !== 'shoo') {
        if (this.tele) { g.fx.removeTele(this.tele); this.tele = null; }
        this.state = 'shoo'; this.aggro = false; this.lockYaw = false;
        this.shoo = { x: A.x + ax / ad * (A.R + 12), z: A.z + az / ad * (A.R + 12) };
      } else if (inArena && this.state !== 'shoo' && this.state !== 'wander' && this.state !== 'flee') {
        if (this.tele) { g.fx.removeTele(this.tele); this.tele = null; }
        this.state = 'wander'; this.aggro = false; this.lockYaw = false; this.t = 2;
        this.target.set(A.x + ax / ad * (A.R + 14), 0, A.z + az / ad * (A.R + 14));
      }
    }
    // 보스 끈: 자기 굴에서 너무 멀리 끌려 나오면 추격을 포기하고 돌아가며 회복한다
    if (this.isBoss && !c.fly && !this.raider && this.state !== 'return' && !this.beaconTarget && (this.state === 'chase' || this.state === 'wander' || this.state === 'recover' || this.state === 'retreat')) {
      const dh = Math.hypot(this.pos.x - this.origin.x, this.pos.z - this.origin.z), dpo = Math.hypot(P.x - this.origin.x, P.z - this.origin.z);
      if (dh > 38 || (dh > 22 && dpo > 32)) { this.state = 'return'; this.aggro = false; this.t = 25; g.onBossLeash?.(this); }
    }
    switch (this.state) {
      case 'shoo': {
        this.moveTo(this.shoo.x, this.shoo.z, c.run * 0.85 * sp, dt);
        const A2 = g.arena;
        if (!A2 || Math.hypot(this.pos.x - A2.x, this.pos.z - A2.z) > A2.R + 9 || Math.hypot(this.shoo.x - this.pos.x, this.shoo.z - this.pos.z) < 1.5) {
          this.state = 'wander'; this.t = 4; this.home.set(this.pos.x, 0, this.pos.z); this.target.set(this.pos.x, 0, this.pos.z);
        }
        break;
      }
      case 'return': {
        const dh = Math.hypot(this.pos.x - this.origin.x, this.pos.z - this.origin.z);
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.06 * dt);
        if (dh < 3 || this.t <= 0) { if (this.t <= 0) { this.pos.x = this.origin.x; this.pos.z = this.origin.z; } this.state = 'wander'; this.home.copy(this.origin); this.hp = this.maxHp; this.pickWander(); break; }
        this.moveTo(this.origin.x, this.origin.z, c.run * 0.75 * sp, dt);
        break;
      }
      case 'wander': {
        if (this.raider) { // 밤 사냥꾼: 플레이어 또는 봉화를 노린다
          if (pAlive && !inArena) { this.state = 'chase'; break; }
          this.moveTo(this.target.x, this.target.z, c.walk * sp, dt); if (this.t <= 0) this.pickWander();
          break;
        }
        if (Math.hypot(this.target.x - this.pos.x, this.target.z - this.pos.z) > 1) this.moveTo(this.target.x, this.target.z, c.walk * sp, dt);
        if (this.t <= 0) this.pickWander();
        if (!pAlive) break;
        const det = (night && c.nightDetect ? c.nightDetect : c.detect) * (g.player.sprinting ? 1.4 : 1) * (g.player.crouchStealth || 1);
        if (c.passive) { if (d < det) { this.state = 'flee'; this.t = rand(3, 5); } }
        else if (inArena) { /* 우두머리 싸움 중엔 끼어들지 않음 */ }
        else if (this.aggro || (d < det && !(c.fearFire && g.playerSafe()) && (!c.territorial || d < det))) { this.state = 'chase'; this.aggro = true; if (this.isBoss) g.bossAlert(this); }
        break;
      }
      case 'flee': {
        const run = c.run * (this.type === 'deer' && this.t < 1.5 ? 0.55 : 1) * sp;
        this.faceTo(this.pos.x - dx, this.pos.z - dz, dt, 7);
        // 토끼: 지그재그
        const zig = this.type === 'rabbit' ? Math.sin(this.ph * 3) * 0.8 : 0;
        this.moveDir(Math.sin(this.yaw + zig), Math.cos(this.yaw + zig), run, dt);
        if (this.t <= 0 && d > c.detect * 1.6) { this.state = 'wander'; this.home.set(this.pos.x, 0, this.pos.z); this.pickWander(); }
        if (this.t <= -6) { this.state = 'wander'; this.pickWander(); }
        break;
      }
      case 'chase': {
        if (!pAlive) { this.state = 'wander'; this.aggro = this.raider; break; }
        const lose = this.raider ? 999 : this.isBoss ? 48 : (c.detect * 2.6);
        if (d > lose && !this.raider) { this.state = 'wander'; this.aggro = false; if (!this.isBoss) this.home.set(this.pos.x, 0, this.pos.z); break; }
        if (c.water && H(this.pos.x, this.pos.z) > 0.8 && d > 6) { this.state = 'wander'; this.aggro = false; break; }
        // 봉화 습격: 플레이어가 멀면 봉화를 공격
        const bt = this.beaconTarget && g.beacon && g.beacon.hp > 0 && d > 14 ? g.beacon : null;
        if (bt) {
          const bd = Math.hypot(bt.x - this.pos.x, bt.z - this.pos.z);
          if (bd > 2.8) { this.moveTo(bt.x, bt.z, c.run * 0.8 * sp, dt); }
          else { this.faceTo(bt.x, bt.z, dt, 5); this.wallT = (this.wallT || 0) + dt; if (this.wallT > 1.1) { this.wallT = 0; this.lunge = 0.4; g.damageBeacon((c.wallDmg || 10) * (this.alpha ? 1.5 : 1)); } }
          break;
        }
        const fs = c.fearFire ? g.playerSafe() : null;
        if (fs) {
          // 불빛 가장자리에서 맴돌다가 가끔 뛰어들어 문다
          const a = Math.atan2(this.pos.x - fs.x, this.pos.z - fs.z) + (this.id % 2 ? 0.55 : -0.55) * dt;
          const R = fs.R + 2.4;
          this.moveTo(fs.x + Math.sin(a) * R, fs.z + Math.cos(a) * R, c.run * 0.5 * sp, dt);
          this.faceTo(P.x, P.z, dt, 4);
          if (this.cd <= 0 && d < fs.R + 6 && Math.random() < dt * 0.35) { this.state = 'dart'; this.t = 1.4; }
          if (!this.raider && this.t < -10) { this.state = 'wander'; this.aggro = false; this.t = 0; }
          break;
        }
        const wall = g.builds.lineBlocked(this.pos.x, this.pos.z, P.x, P.z, P.y);
        const atk = wall ? null : this.chooseAttack(d);
        if (atk) { this.startAttack(atk); break; }
        if (wall && d < 6) { // 벽에 막히면 벽을 공격
          this.faceTo(wall.mesh.position.x, wall.mesh.position.z, dt, 5); this.wallT = (this.wallT || 0) + dt;
          if (this.wallT > (c.boss ? 1.3 : 1.0)) { this.wallT = 0; this.lunge = 0.5; g.builds.damage(wall, (c.wallDmg || 8) * (this.alpha ? 1.5 : 1), this.pos); if (c.boss) g.shake(0.15); }
          this.moveTo(P.x, P.z, c.walk * sp, dt); break;
        }
        // 보스: 접근 속도 조절
        let s = c.run * sp;
        if (this.type === 'saber' && d < 6 && this.cd > 0) s *= 0.55;
        this.moveTo(P.x, P.z, s, dt);
        break;
      }
      case 'dart': {
        this.moveTo(P.x, P.z, c.run * 1.1 * sp, dt);
        if (d < this.r + 1.4) { this.startAttack('bite'); this.afterBite = 'retreat'; break; }
        if (this.t <= 0) { this.state = 'retreat'; this.t = 1.2; this.cd = rand(2, 4); }
        break;
      }
      case 'windup': {
        if (!this.lockYaw && this.atk !== 'pounce' && this.atk !== 'lunge' && this.atk !== 'swipe') this.faceTo(P.x, P.z, dt, 3);
        if (this.atk === 'charge') this.faceTo(P.x, P.z, dt, 1.2);
        if (this.t <= 0) { this.lockYaw = false; this.strike(); }
        break;
      }
      case 'dash': {
        this.moveDir(Math.sin(this.yaw), Math.cos(this.yaw), this.dashSp, dt);
        if (!this.hitDone && d < this.r + 1.1) { this.hitDone = true; g.hurtPlayer(c.dmg[this.atk] * (this.alpha ? 1.25 : 1) * g.mode.enemyDmg, this.pos, 2.0, this); }
        if (Math.random() < 0.5) g.fx.burst(this.pos.x, this.pos.y + 0.1, this.pos.z, 1, c.water && H(this.pos.x, this.pos.z) < 0 ? 'water' : 'dust');
        let bonk = false;
        g.world.grid.near(this.pos.x, this.pos.z, o => { if (!(o.node && o.node.charges <= 0) && (o.x - this.pos.x) ** 2 + (o.z - this.pos.z) ** 2 < (o.r + this.r) ** 2) bonk = true; });
        if (bonk || this.t <= 0) {
          this.state = 'recover'; this.cd = this.type === 'boar' ? rand(3, 5) : rand(3, 4.5);
          if (!this.hitDone) { this.t = bonk ? 1.8 : 1.3; this.vulnerable = this.t; if (bonk) { g.fx.burst(this.pos.x, this.pos.y + 0.8, this.pos.z, 10, 'spark'); sfx.hit(); g.floatAt(this, '기절!', 'warn'); } }
          else this.t = 0.9;
        }
        break;
      }
      case 'leap': {
        this.t += dt; const k = Math.min(1, this.t / 0.45);
        this.pos.x = lerp(this.from.x, this.land.x, k); this.pos.z = lerp(this.from.z, this.land.z, k);
        this.jump = Math.sin(k * Math.PI) * 2.2;
        if (k >= 1) {
          this.jump = 0;
          const hit = Math.hypot(P.x - this.pos.x, P.z - this.pos.z) < 2.6 * (this.alpha ? 1.25 : 1) + 0.3;
          g.fx.burst(this.pos.x, this.pos.y + 0.1, this.pos.z, 24, 'dust'); g.shake(0.4); sfx.heavy();
          if (hit) { g.hurtPlayer(c.dmg.pounce * (this.alpha ? 1.25 : 1) * g.mode.enemyDmg, this.pos, 2.2, this); this.state = 'recover'; this.t = 0.8; }
          else { this.state = 'recover'; this.t = 1.4; this.vulnerable = 1.4; g.floatAt(this, '약점 노출!', 'warn'); }
          this.cd = rand(3.5, 5.5);
        }
        break;
      }
      case 'recover': {
        if (this.t <= 0) this.state = this.aggro ? 'chase' : 'wander';
        break;
      }
      case 'retreat': {
        this.faceTo(this.pos.x - dx, this.pos.z - dz, dt, 6);
        this.moveDir(Math.sin(this.yaw), Math.cos(this.yaw), c.run * 0.8 * sp, dt);
        if (this.t <= 0) { this.state = 'chase'; if (this.type === 'saber') this.cd = 0; }
        break;
      }
      case 'leave': {
        const a = Math.atan2(this.pos.x, this.pos.z);
        this.moveTo(Math.sin(a) * 130, Math.cos(a) * 130, c.run * 0.8, dt);
        if (Math.hypot(this.pos.x, this.pos.z) > 100) this.remove = true;
        break;
      }
    }
    // 검치호: 짧은 시간에 큰 피해를 받으면 잠시 물러남
    if (this.type === 'saber' && this.recentDmg > 70 && (this.state === 'chase' || this.state === 'recover')) {
      this.state = 'retreat'; this.t = 2.2; this.recentDmg = 0; this.cd = 0;
    }
    this.after();
    this.visual(dt);
  }
  after() {
    const g = this.g;
    if (this.c.fly) return;
    g.world.collide(this.pos, this.r * 0.7);
    if (this.state !== 'leap' && this.state !== 'dash' && this.state !== 'dart') this.fireBlock();
    const piece = g.builds.collide(this.pos, this.r * 0.75, this.pos.y, 1.4, true);
    if (piece && (this.state === 'chase' || this.state === 'dart' || this.state === 'dash')) {
      this.wallT = (this.wallT || 0) + g.dt;
      if (this.state === 'dash') { this.t = 0; }
      if (this.wallT > 0.9) { this.wallT = 0; this.lunge = 0.45; g.builds.damage(piece, (this.c.wallDmg || 8) * (this.alpha ? 1.5 : 1), this.pos); }
    }
  }
  updateFlyer(dt, d, pAlive) {
    const g = this.g, P = g.player.pos, c = this.c;
    this.t -= dt;
    switch (this.state) {
      default:
      case 'wander': {
        this.orbitA += dt * 0.35;
        const cx = pAlive && d < (this.bossId ? 45 : 60) ? P.x : this.home.x, cz = pAlive && d < (this.bossId ? 45 : 60) ? P.z : this.home.z;
        const tx = cx + Math.cos(this.orbitA) * 16, tz = cz + Math.sin(this.orbitA) * 16;
        this.moveTo(tx, tz, c.walk, dt);
        this.alt = lerp(this.alt, 13, dt);
        if (pAlive && d < (this.bossId ? 34 : 26) && this.cd <= 0 && !g.playerSafe() && (this.aggro || this.bossId || g.day >= 3)) { this.startAttack('swoop'); if (this.bossId) g.bossAlert(this); }
        break;
      }
      case 'windup': this.faceTo(P.x, P.z, dt, 2); if (this.t <= 0) this.strike(); break;
      case 'dive': {
        this.t += dt;
        this.moveDir(Math.sin(this.swoopYaw), Math.cos(this.swoopYaw), c.run, dt);
        this.yaw = this.swoopYaw;
        this.alt = Math.max(0.6, this.alt - dt * 24);
        if (!this.hitDone && this.alt < 3 && d < 2.4) { this.hitDone = true; g.hurtPlayer(c.dmg.swoop * g.mode.enemyDmg, this.pos, 1.5, this); }
        if (this.t > 1.1) { this.state = 'landed'; this.t = 1.8; this.vulnerable = 1.8; this.cd = this.bossId ? rand(2.5, 4) : rand(5, 8); g.fx.burst(this.pos.x, H(this.pos.x, this.pos.z) + 0.2, this.pos.z, 14, 'dust'); }
        break;
      }
      case 'landed': this.alt = lerp(this.alt, 0.3, dt * 6); if (this.t <= 0) { this.state = 'wander'; } break;
      case 'leave': this.alt += dt * 6; this.moveTo(this.pos.x * 2, this.pos.z * 2, c.walk, dt); if (this.alt > 40) this.remove = true; break;
    }
    if (this.state === 'wander' && this.alt > 2 && this.cd > 0) this.cd -= 0;
  }
  playAct(k) {
    if (!this.mixer) return; const a = this.acts[k] || (k === 'run' ? this.acts.walk : null) || this.acts.idle; if (!a || a === this.curAct) return;
    a.reset().setEffectiveWeight(1).fadeIn(0.18).play(); if (k === 'death' || k === 'attack') { a.setLoop(k === 'death' ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = true; }
    if (this.curAct) this.curAct.fadeOut(0.18); this.curAct = a;
  }
  canBeHit() { return !this.dead && (!this.c.fly || this.alt < 3.2); }
  visual(dt) {
    const c = this.c;
    let y = H(this.pos.x, this.pos.z);
    if (c.water) y = Math.max(y, -0.35);
    if (c.fly) y += this.alt;
    this.pos.y = y;
    // 부드러운 표시값: 높이·방향·속도를 매끄럽게 따라가게 (판정은 그대로, 보이는 것만 보간)
    if (this.sy === undefined) { this.sy = y; this.dyaw = this.yaw; this.mvS = 0; this.pitchS = 0; this.rollS = 0; this.turnS = 0; this.hitK = 0; this.lastFlash = 0; }
    const ex = (r) => 1 - Math.exp(-dt * r);
    this.sy = Math.abs(y - this.sy) > 3 ? y : this.sy + (y - this.sy) * ex(c.fly ? 6 : 16);
    this.mvS += ((this.dead ? 0 : this.moving) - this.mvS) * ex(7);
    const dyw = angDiff(this.dyaw, this.yaw), fast = this.state === 'windup' || this.state === 'dash' || this.state === 'leap';
    const turnStep = dyw * ex(fast ? 20 : 10); this.dyaw += turnStep;
    this.turnS += (turnStep / Math.max(dt, 1e-3) - this.turnS) * ex(6);
    this.root.position.set(this.pos.x, this.sy + (this.jump || 0), this.pos.z);
    this.root.rotation.y = this.dyaw;
    const mv = this.mvS / (c.run || 1);
    const b = this.body;
    if (this.mixer) {
      this.playAct(this.dead ? 'death' : (this.state === 'windup' || this.state === 'dash' || this.state === 'leap' || this.lunge > 0.2) ? 'attack' : this.flash > 0.1 ? 'hurt' : this.mvS > c.walk * 1.3 ? 'run' : this.mvS > 0.1 ? 'walk' : 'idle');
      if (this.curAct) this.curAct.timeScale = this.mvS > 0.1 ? clamp(this.mvS / (this.mvS > c.walk * 1.3 ? c.run : c.walk), 0.6, 1.6) : 1;
      this.mixer.update(dt);
    }
    let bob = this.mixer ? 0 : Math.abs(Math.sin(this.ph * 3.2)) * c.bob * Math.min(1, this.mvS / 2) * (c.size);
    if (this.legU) {
      const stride = { rabbit: 0.55, deer: 1.9, boar: 1.1, ashboar: 1.2, wolf: 1.5, snowwolf: 1.6, saber: 2.3, bear: 1.5, croc: 2.2, eagle: 1 }[this.type] || 1.4;
      const sp = this.dead ? 0 : this.mvS;
      const fly = c.fly && this.state !== 'landed';
      this.legPh += dt * (fly ? (this.state === 'dive' ? 2 : 6.5) : sp / stride * Math.PI * 2);
      const want = this.dead ? 0 : fly ? (this.state === 'dive' ? 0.15 : 0.5) : sp > 0.1 ? Math.min(this.type === 'croc' ? 1 : 0.62, 0.22 + sp / (c.run || 6) * 0.45) : 0;
      this.legAmp += (want - this.legAmp) * Math.min(1, dt * 8);
      this.legU.uLeg.value.set(this.legPh, this.legAmp, 0, 0);
      bob = Math.abs(Math.sin(this.legPh)) * c.bob * 0.35 * Math.min(1, sp / 3) * c.size;
    }
    // 경사를 따라 몸을 기울이고, 도는 쪽으로 살짝 눕고, 맞으면 움찔, 가만히 있으면 숨쉬기
    let pitch = 0;
    if (!c.fly && !c.water) { const L = Math.max(0.5, (this.r || 0.6) * 1.1), sx = Math.sin(this.dyaw), sz = Math.cos(this.dyaw);
      const hf = H(this.pos.x + sx * L, this.pos.z + sz * L), hb = H(this.pos.x - sx * L, this.pos.z - sz * L); pitch = clamp(-Math.atan2(hf - hb, 2 * L), -0.4, 0.4); }
    this.pitchS += (pitch - this.pitchS) * ex(8);
    this.rollS += (clamp(-this.turnS * 0.05 * Math.min(1, this.mvS / 3), -0.2, 0.2) - this.rollS) * ex(8);
    if (this.flash > this.lastFlash + 0.01) this.hitK = 1; this.lastFlash = this.flash; this.hitK = Math.max(0, this.hitK - dt * 5);
    const breath = this.dead ? 0 : Math.sin(this.ph * 1.7) * 0.014 * (1 - Math.min(1, this.mvS / 1.5));
    b.position.set(0, bob, -this.hitK * 0.14 * c.size);
    b.rotation.set((this.legU ? Math.sin(this.legPh * 2) * 0.025 * mv : Math.sin(this.ph * 6.4) * 0.05 * mv) + this.pitchS - this.hitK * 0.18, 0, this.rollS);
    b.scale.set(1, 1 + breath, 1 + breath * 0.5);
    if (this.lunge > 0) { b.position.z += this.lunge * c.size * 0.4; this.lunge = Math.max(0, this.lunge - dt * 2); }
    if (this.state === 'windup' && !c.fly) { const s = 1 - 0.07; b.scale.set(1.03, s, 1.03); b.position.x = Math.sin(this.ph * 22) * 0.025; b.rotation.x -= 0.08; if (this.type === 'bear' && this.atk === 'slam') { b.rotation.x = -0.3; b.position.y = 0.3; } }
    if (this.state === 'recover' && this.vulnerable > 0) { b.rotation.z = Math.sin(this.ph * 8) * 0.08; }
    if (c.fly) {
      const diving = this.state === 'dive' || this.state === 'windup';
      b.rotation.x = diving ? 0.7 : this.state === 'landed' ? 0 : 0.95;
      b.rotation.z = this.state === 'wander' ? 0.35 : 0;
      b.position.y = Math.sin(this.ph * 2) * 0.3;
      const flap = 1 + Math.sin(this.ph * (this.state === 'landed' ? 1 : 5)) * 0.07;
      b.scale.set(this.legU ? 1 : flap, 1, 1);
    }
    if (this.dead) {
      const k0 = Math.min(1, this.deadT / 0.75), k = 1 - Math.pow(1 - k0, 3) + Math.sin(k0 * Math.PI) * 0.04;
      if (!this.acts?.death) b.rotation.z = k * Math.PI / 2 * (this.id % 2 ? 1 : -1);
      b.position.y = -Math.max(0, this.deadT - 2.5) * 0.6 + (c.fly ? -this.alt : 0) + k * this.r * 0.4;
    }
    const f = this.flash > 0 ? 1 : 0, v = this.vulnerable > 0 ? 0.35 + 0.25 * Math.sin(this.ph * 20) : 0;
    for (const m of this.mats) { if (!m.emissive) continue; if (f) { m.emissive.setRGB(0.9, 0.15, 0.1); m.emissiveIntensity = 1; } else if (v > 0) { m.emissive.setRGB(1, 0.8, 0.2); m.emissiveIntensity = v; } else if (m.userData.glow) { m.emissive.copy(m.userData.glow); m.emissiveIntensity = m.userData.glowK * (0.85 + 0.15 * Math.sin(this.ph * 2)); } else { m.emissiveIntensity = 0; } }
  }
  dispose() {
    this.g.scene.remove(this.root);
    if (this.tele) this.g.fx.removeTele(this.tele);
    for (const m of this.mats) m.dispose();
  }
}
