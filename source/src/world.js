// 섬 월드: 하늘, 지형, 물, 식생, 자원 노드, 캠프, 모닥불, 낮밤
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATM } from './atmos.js';
import { needleTex, leafTex, bushTex, groundAtlas } from './tex2.js';
import { H, zoneAt, fbm, srand, rnd, clamp, lerp, smooth, ISLAND_R, VOLC, PEAK, AB } from './util.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- 충돌 격자
export class Grid {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); }
  key(cx, cz) { return cx * 10007 + cz; }
  add(o) { const cx = Math.floor(o.x / this.cell), cz = Math.floor(o.z / this.cell); const k = this.key(cx, cz); if (!this.map.has(k)) this.map.set(k, []); this.map.get(k).push(o); }
  remove(o) { const k = this.key(Math.floor(o.x / this.cell), Math.floor(o.z / this.cell)); const a = this.map.get(k); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } }
  near(x, z, fn) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = this.map.get(this.key(cx + i, cz + j)); if (a) for (const o of a) fn(o); }
  }
}

function jitter(geo, amt, seedOff = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = fbm(x * 3 + seedOff, z * 3 + y * 2) * amt;
    p.setXYZ(i, x * (1 + n), y * (1 + n * 0.6), z * (1 + n));
  }
  geo.computeVertexNormals();
  return geo;
}
function colorGeo(geo, c) {
  const n = geo.attributes.position.count, col = new Float32Array(n * 3);
  const cc = new THREE.Color(c);
  for (let i = 0; i < n; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// 지형 질감: R=풀 잎결, G=큰 얼룩, B=바위 균열 (타일링 노이즈)
function detailTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); const img = x.createImageData(N, N);
  const per = (u, v, f) => fbm(Math.cos(u * 6.2832) * f + 10, Math.sin(u * 6.2832) * f + Math.cos(v * 6.2832) * f * 0.7 + Math.sin(v * 6.2832) * f * 0.5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, o = (j * N + i) * 4;
    const blade = Math.abs(Math.sin((i * 0.9 + Math.sin(j * 0.3) * 3) * 0.8)) * 0.35 + (per(u, v, 6) * 0.5 + 0.5) * 0.65;
    const blot = per(u + 0.37, v + 0.11, 2.5) * 0.5 + 0.5;
    const crack = 1 - Math.pow(Math.abs(per(u + 0.71, v + 0.53, 5)), 0.35) * 0.6;
    img.data[o] = clamp(blade, 0, 1) * 255; img.data[o + 1] = clamp(blot, 0, 1) * 255; img.data[o + 2] = clamp(crack, 0, 1) * 255; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function smoothstep01(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
// 카메라 페이드: 카메라 바로 앞이나 카메라~플레이어 사이를 가리는 나무를 디더링으로 비운다
export const FOCUS = { value: new THREE.Vector3(0, 0, -6) }; // 뷰 공간의 플레이어 위치
export const FADEK = { value: 1 };   // 1인칭에선 카메라 바로 앞만 비운다 (잎이 점무늬로 화면을 덮지 않게)
const FADE_GLSL = (near, far) => `{
  vec3 vp = -vViewPosition; float fd = smoothstep(${near} * uFadeK, ${far} * uFadeK, length(vViewPosition));
  vec3 fq = uFocus; float t = dot(vp, fq) / max(dot(fq, fq), 0.001);
  if (uFadeK > 0.9 && t > 0.05 && t < 0.97) { float lat = length(vp - fq * t); fd = min(fd, smoothstep(0.3, 0.85, lat)); }
  vec2 bq = mod(floor(gl_FragCoord.xy), 4.0); int bi = int(bq.x) + int(bq.y) * 4;
  float bay[16] = float[16](0.0,8.0,2.0,10.0,12.0,4.0,14.0,6.0,3.0,11.0,1.0,9.0,15.0,7.0,13.0,5.0);
  float dth = (bay[bi] + 0.5) / 16.0;
  if (dth > fd) discard; }`;
export function camFadeFrag(sh, near, far) {
  sh.uniforms.uFocus = FOCUS; sh.uniforms.uFadeK = FADEK;
  sh.fragmentShader = 'uniform vec3 uFocus; uniform float uFadeK;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + FADE_GLSL(near, far));
}

// ---------- 인스턴스 컬링 + LOD (대형 게임식): 화면 밖·안개 너머는 그리지 않고, 먼 나무는 단순한 모델로
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(), _m4 = new THREE.Matrix4();
// 인스턴스 버퍼는 앞쪽 count 개만 GPU 로 보낸다 (전체 배열을 매번 올리면 버스가 막힌다)
function upl(attr, count) { if (attr.clearUpdateRanges) { attr.clearUpdateRanges(); attr.addUpdateRange(0, Math.max(1, count) * attr.itemSize); } attr.needsUpdate = true; }
const SHM = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const NI = new Int32Array(257), ND = new Float32Array(257);
export class InstCuller {
  static proxy = false;   // 균형·성능: 그림자는 레이어 1의 단순한 대역이 드리우고, 본체는 화면에 보일 때만 그린다
  constructor(im, opt = {}) {
    this.im = im; this.n = im.count; this.far = opt.far || 1e9; this.lodDist = opt.lodDist || 0; this.lod = opt.lod || null; this.lod2 = opt.lod2 || null; this.lod2Dist = opt.lod2Dist || 1e9; this.shadowDist = opt.shadowDist || 0;
    this.M = new Float32Array(im.instanceMatrix.array.subarray(0, this.n * 16));
    this.C = im.instanceColor ? new Float32Array(im.instanceColor.array.subarray(0, this.n * 3)) : null;
    // 인스턴스별 추가 속성(광맥 색 등)도 함께 재배치
    this.X = []; for (const k in im.geometry.attributes) { const a = im.geometry.attributes[k]; if (a.isInstancedBufferAttribute) this.X.push({ a, s: a.itemSize, src: new Float32Array(a.array.subarray(0, this.n * a.itemSize)) }); }
    if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
    this.gs = im.geometry.boundingSphere;
    this.P = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) this.calc(i);
    if (InstCuller.proxy && im.castShadow) { im.castShadow = false; const sh = this.sh = new THREE.InstancedMesh(opt.shadowGeo || im.geometry, SHM, Math.min(this.n, 420)); sh.count = 0; sh.frustumCulled = false; sh.castShadow = true; sh.layers.set(1); }
    im.frustumCulled = false;
    im.setMatrixAt = (i, m) => { if (i >= this.n) return; m.toArray(this.M, i * 16); this.calc(i); this.dirty = true; };
    im.setColorAt = (i, c) => { if (!this.C || i >= this.n) return; c.toArray(this.C, i * 3); this.dirty = true; };
    if (this.lod) { this.lod.frustumCulled = false; this.lod.castShadow = false; this.lod.receiveShadow = this.im.receiveShadow; }
    if (this.lod2) { this.lod2.frustumCulled = false; this.lod2.castShadow = false; this.lod2.receiveShadow = false; }
  }
  calc(i) {
    const o = i * 16, M = this.M, c = this.gs.center;
    const sx = Math.hypot(M[o], M[o + 1], M[o + 2]), sy = Math.hypot(M[o + 4], M[o + 5], M[o + 6]), sz = Math.hypot(M[o + 8], M[o + 9], M[o + 10]);
    const p = i * 4;
    this.P[p] = M[o + 12] + c.x * sx; this.P[p + 1] = M[o + 13] + c.y * sy; this.P[p + 2] = M[o + 14] + c.z * sz;
    this.P[p + 3] = this.gs.radius * Math.max(sx, sy, sz);
  }
  update(cam, fogFar) {
    const far = Math.min(this.far, fogFar), f2 = far * far, l2 = this.lodDist * this.lodDist;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const A = this.im.instanceMatrix.array, AC = this.im.instanceColor ? this.im.instanceColor.array : null;
    const L = this.lod, LA = L ? L.instanceMatrix.array : null, LC = L && L.instanceColor ? L.instanceColor.array : null;
    const L2 = this.lod2, L2A = L2 ? L2.instanceMatrix.array : null, L2C = L2 && L2.instanceColor ? L2.instanceColor.array : null, m2 = this.lod2Dist * this.lod2Dist;
    const SH = this.sh, SA = SH ? SH.instanceMatrix.array : null, SC = SH ? SH.instanceMatrix.count : 0; let sn = 0; if (SH && !SH.parent) (this.im.parent || SH).add?.(SH);
    let n = 0, ln = 0, l2n = 0, nn = 0;
    for (let i = 0; i < this.n; i++) {
      const p = i * 4, r = this.P[p + 3];
      if (r === 0) continue;
      const dx = this.P[p] - cx, dy = this.P[p + 1] - cy, dz = this.P[p + 2] - cz, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > (far + r) * (far + r)) continue;
      _sph.center.set(this.P[p], this.P[p + 1], this.P[p + 2]); _sph.radius = r + 1.5;
      // 가까운 것은 화면 밖이어도 그림자를 드리우므로 남긴다
      if (SH && d2 < 1764 && sn < SC) SA.set(this.M.subarray(i * 16, i * 16 + 16), sn++ * 16);
      if ((SH || d2 > 2025) && !_fr.intersectsSphere(_sph)) continue;
      if (L2 && d2 > m2) { L2A.set(this.M.subarray(i * 16, i * 16 + 16), l2n * 16); if (this.C && L2C) L2C.set(this.C.subarray(i * 3, i * 3 + 3), l2n * 3); l2n++; continue; }   // 먼 나무: 불투명 덩어리 (잎 구멍 판정·겹침이 없어 훨씬 싸다)
      const toLod = L && d2 > l2;
      if (L && !toLod) { NI[nn] = i; ND[nn++] = d2; if (nn < 256) continue; nn--; }
      const dst = toLod ? LA : A, k = toLod ? ln++ : n++;
      dst.set(this.M.subarray(i * 16, i * 16 + 16), k * 16);
      if (this.C) (toLod ? LC : AC)?.set(this.C.subarray(i * 3, i * 3 + 3), k * 3);
      if (!toLod) for (const x of this.X) x.a.array.set(x.src.subarray(i * x.s, i * x.s + x.s), k * x.s);
    }
    if (nn) {   // 가까운 나무는 앞에서부터 그려 가려진 잎을 일찍 버린다
      for (let a = 1; a < nn; a++) { const d = ND[a], i = NI[a]; let b = a - 1; while (b >= 0 && ND[b] > d) { ND[b + 1] = ND[b]; NI[b + 1] = NI[b]; b--; } ND[b + 1] = d; NI[b + 1] = i; }
      for (let a = 0; a < nn; a++) { const i = NI[a], k = n++; A.set(this.M.subarray(i * 16, i * 16 + 16), k * 16); if (AC) AC.set(this.C.subarray(i * 3, i * 3 + 3), k * 3); for (const x of this.X) x.a.array.set(x.src.subarray(i * x.s, i * x.s + x.s), k * x.s); }
    }
    if (SH) { SH.count = sn; upl(SH.instanceMatrix, sn); }
    this.im.count = n; upl(this.im.instanceMatrix, n); if (AC) upl(this.im.instanceColor, n);
    for (const x of this.X) upl(x.a, n);
    if (L) { L.count = ln; upl(L.instanceMatrix, ln); if (LC) upl(L.instanceColor, ln); }
    if (L2) { L2.count = l2n; upl(L2.instanceMatrix, l2n); if (L2C) upl(L2.instanceColor, l2n); }
  }
}

// ---------- 잎 카드 나무: 가지·잎 텍스처를 붙인 판을 여러 장 겹쳐 부드럽고 사실적인 실루엣을 만든다
const OAK_LOBES = [[0.05, 4.35, 0, 1.25], [1.2, 3.55, 0.35, 1.0], [-1.05, 3.7, 0.65, 1.05], [0.25, 3.45, -1.2, 0.98], [-0.85, 3.15, -0.8, 0.85], [0.45, 3.1, 1.15, 0.85]];
function cardTree(kind, detail) {
  let lobe = null;
  const pos = [], nor = [], uv = [], col = [];
  const C = kind === 'pine' ? new THREE.Vector3(0, 3.2, 0) : new THREE.Vector3(0, 3.6, 0);
  const v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), n4 = new THREE.Vector3();
  const vert = (p, u, v, ao) => {
    pos.push(p.x, p.y, p.z); uv.push(u, v);
    n3.copy(p).sub(C); n3.y *= 0.6; n3.normalize(); n3.y += kind === 'pine' ? 0.6 : 0.7; n3.normalize(); if (lobe) { n4.copy(p).sub(lobe).normalize(); n3.lerp(n4, 0.6).normalize(); } nor.push(n3.x, n3.y, n3.z);
    col.push(ao, ao, ao);
  };
  const card = (base, dir, side, L, W, u0, u1, ao0, ao1) => {
    const b0 = base.clone().addScaledVector(side, -W / 2), b1 = base.clone().addScaledVector(side, W / 2);
    if (!detail) {   // 중간 거리 나무는 앞면만 그리므로 판의 앞면이 반드시 바깥·위를 보게 한다
      const o = base.clone().addScaledVector(dir, L * 0.5).sub(C); o.y = kind === 'pine' ? 1.5 : o.y;
      if (side.clone().cross(dir).dot(o) < 0) { const q = b0.clone(); b0.copy(b1); b1.copy(q); }
    }
    const t0 = b0.clone().addScaledVector(dir, L), t1 = b1.clone().addScaledVector(dir, L);
    vert(b0, u0, 0, ao0); vert(b1, u0, 1, ao0); vert(t1, u1, 1, ao1);
    vert(b0, u0, 0, ao0); vert(t1, u1, 1, ao1); vert(t0, u1, 0, ao1);
  };
  let sd = kind === 'pine' ? 11 : 23; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const UP = new THREE.Vector3(0, 1, 0);
  // 속 채움 (멀리서 비어 보이지 않게, 텍스처의 채워진 구석을 쓴다)
  const core = (g, ao) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { v3.fromBufferAttribute(p, i); vert(v3, 0.97, 0.95, ao * (0.7 + 0.3 * (v3.y - 1) / 5)); } };
  if (kind === 'pine') {
    const tiers = detail ? 10 : 8;
    for (let t = 0; t < tiers; t++) {
      const k = t / (tiers - 1), y = 1.2 + k * 4.5, R = 2.1 - k * 1.6, n = Math.max(4, Math.round((detail ? 10 : 8) - k * 4));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * 0.9 + r() * 0.4;
        const dir = new THREE.Vector3(Math.cos(a), (detail ? -0.28 : -0.5) - r() * 0.22 - k * (detail ? 0.1 : 0.4), Math.sin(a)).normalize();
        const base = new THREE.Vector3(Math.cos(a) * 0.12, y + r() * 0.25, Math.sin(a) * 0.12);
        const L = R * (0.9 + r() * 0.3), W = L * 0.85;
        for (let c = 0; c < (detail ? 2 : 1); c++) {
          const roll = (r() - 0.5) * (detail ? 0.9 : 0.35) + c * 1.25;
          const side = new THREE.Vector3().crossVectors(dir, UP).normalize().applyAxisAngle(dir, roll);
          card(base, dir, side, L, W, 0.01, 0.93, 0.5 + k * 0.15, 1.05);
        }
      }
    }
    // 꼭대기 순
    for (const a of [0, 1.57]) { const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); card(new THREE.Vector3(0, 5.2, 0), UP, side, 1.4, 0.7, 0.01, 0.93, 0.8, 1.1); }
    for (let i = 0; i < 3; i++) { const g = new THREE.ConeGeometry(0.85 - i * 0.25, 1.8, 6, 1, true).toNonIndexed(); g.translate(0, 2.0 + i * 1.35, 0); core(g, detail ? 0.72 : 0.5); }
  } else {
    // 수관을 크기가 다른 잎 덩어리 여섯 개로 나눠 울퉁불퉁한 실루엣과 덩어리별 명암을 만든다
    for (const [lx, ly, lz, lr] of OAK_LOBES) {
      const LC = new THREE.Vector3(lx, ly, lz), n = Math.round((detail ? 9 : 4.4) * lr); lobe = LC;
      for (let i = 0; i < n; i++) {
        const u = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + lx * 3 + r() * 0.5, rr = Math.sqrt(1 - u * u);
        const d = new THREE.Vector3(Math.cos(a) * rr, u * 0.8 + 0.12, Math.sin(a) * rr).normalize();
        const p = LC.clone().addScaledVector(d, lr * (0.66 + r() * 0.24)), s = (detail ? 1.42 : 1.85) * (0.8 + r() * 0.4) * (0.75 + lr * 0.25);
        const nrm = d.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.8)).normalize();
        const side = new THREE.Vector3().crossVectors(nrm, Math.abs(nrm.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
        const up = new THREE.Vector3().crossVectors(side, nrm).normalize(), base = p.clone().addScaledVector(up, -s / 2);
        const ao = 0.66 + 0.4 * clamp((p.y - 2.4) / 2.6, 0, 1) + 0.12 * d.y;
        card(base, up, side, s, s, 0.0, 0.86, ao * 0.86, ao * 1.06);
      }
      const g = new THREE.IcosahedronGeometry(lr * 0.8, 0).toNonIndexed(), q = g.attributes.position;
      for (let i = 0; i < q.count; i += 3) for (let j = 0; j < 3; j++) { v3.fromBufferAttribute(q, i + j); v3.x += lx; v3.y += ly; v3.z += lz; const t = (i * 0.61) % 1; vert(v3, 0.22 + [0, 0.34, 0.15][j] + t * 0.1, 0.3 + [0, 0.06, 0.36][j], 0.62 + 0.22 * clamp((v3.y - 2.4) / 2.6, 0, 1)); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}
const makePine = () => cardTree('pine', true), makeOak = () => cardTree('oak', true);
// 땅과 풀이 함께 쓰는 넓은 색 얼룩 (0 마르고 누런 곳 ~ 1 촉촉하고 짙은 곳)
export const macro = (x, z) => clamp(0.5 + fbm(x * 0.028 + 31, z * 0.028 - 17) * 0.8 + fbm(x * 0.11 - 8, z * 0.11 + 4) * 0.5, 0, 1);
const GMN = 512;
export const TNEAR = { value: 55 };   // 지형을 고급(텍스처 4번) 샘플로 칠하는 거리 — 화질 프리셋이 정한다
const lodPine = () => cardTree('pine', false), lodOak = () => cardTree('oak', false);
// 먼 나무용 불투명 덩어리: 카드 나무의 크기를 재서 원뿔(소나무)·울퉁불퉁 구(참나무)로 감싼다. 정점색으로 아래쪽 그늘·잎 얼룩
function shadeTree(kind) {   // 작은 조각 잎을 흩뿌린 그림자 전용 모양 (텍스처를 읽지 않아 싸고, 땅에는 얼룩빛이 생긴다)
  let sd = 91; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; const pos = [];
  const quad = (x, y, z, s) => { const a = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.5, r() - 0.5).normalize().multiplyScalar(s), b = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize().multiplyScalar(s * 0.75);
    pos.push(x - a.x, y - a.y, z - a.z, x + b.x, y + b.y, z + b.z, x + a.x, y + a.y, z + a.z, x - a.x, y - a.y, z - a.z, x + a.x, y + a.y, z + a.z, x - b.x, y - b.y, z - b.z); };
  if (kind === 'oak') for (const [x, y, z, l] of OAK_LOBES) for (let i = 0; i < 11; i++) { const a = r() * 6.28, u = r() * 2 - 1, q = Math.sqrt(1 - u * u), k = l * (0.55 + r() * 0.55); quad(x + Math.cos(a) * q * k, y + u * k * 0.8, z + Math.sin(a) * q * k, 0.42 + r() * 0.3); }
  else for (let t = 0; t < 8; t++) { const k = t / 7, y = 1.2 + k * 4.4, R = 2.1 - k * 1.65, n = Math.round(10 - k * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.28 + t * 0.9, c = Math.cos(a), s = Math.sin(a), w = R * 0.24; pos.push(c * 0.1 - s * w, y, s * 0.1 + c * w, c * 0.1 + s * w, y, s * 0.1 - c * w, c * R, y - R * 0.42, s * R); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
function blobTree(kind, ref) {
  if (!ref.boundingBox) ref.computeBoundingBox(); const bb = ref.boundingBox, h = bb.max.y - bb.min.y, w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), y0 = bb.min.y;
  const parts = [];
  if (kind === 'pine') { for (const [a, b, r] of [[0.0, 0.5, 0.5], [0.3, 0.75, 0.38], [0.55, 1.0, 0.25]]) { const g = new THREE.ConeGeometry(w * r, h * (b - a) * 1.25, 14, 1); g.translate(0, y0 + h * a + h * (b - a) * 0.6, 0); parts.push(g); } }
  else { for (const [x, y, z, r] of [[0, 0.62, 0, 0.36], [0.2, 0.5, 0.08, 0.26], [-0.18, 0.52, -0.1, 0.27], [0.04, 0.8, -0.04, 0.24]]) { const g = new THREE.IcosahedronGeometry(w * r, 1); g.translate(w * x, y0 + h * y, w * z); parts.push(g); } }
  const G = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g)), pa = G.attributes.position, col = new Float32Array(pa.count * 3), c = new THREE.Color(), base = new THREE.Color(kind === 'pine' ? 0x2a4f27 : 0x3e6a2d);
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), n = Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 - x) * 0.5;
    if (kind === 'pine') { const a = Math.atan2(z, x), q = 0.8 + 0.3 * (0.5 + 0.5 * Math.cos(a * 9 + y * 1.7)) + n * 0.12, rr = Math.hypot(x, z) / w; pa.setXYZ(i, x * q, y - rr * h * 0.09 * (q - 0.7) * 3, z * q); }   // 들쭉날쭉한 가지 끝
    if (kind !== 'pine') { const k = 1 + n * 0.18; pa.setXYZ(i, x * k, y0 + h * 0.6 + (y - y0 - h * 0.6) * k, z * k); }
    const t = (y - y0) / h; c.copy(base).multiplyScalar(0.55 + t * 0.42 + n * 0.12); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  G.setAttribute('color', new THREE.BufferAttribute(col, 3)); G.deleteAttribute('uv'); G.computeVertexNormals(); G.computeBoundingSphere(); return G;
}
// 꼭짓점 조명: 풀·잎처럼 겹겹이 쌓이는 식물은 해·그림자·모닥불 빛을 꼭짓점에서 한 번만 계산한다.
// (픽셀마다 계산하면 가려질 잎까지 전부 값을 치른다) 균형·성능 단계에서 켠다.
export const VLIT = { on: false, mats: [], env: { value: 0.6 }, time: { value: 0 }, cloud: { value: 0 } };
export const ABY = { k: { value: 0 }, p: { value: new THREE.Vector3() }, w: { value: new THREE.Vector4(0, 0, 9, 0) }, pulse: { value: 1 } };
const ABGLSL = `uniform float abK, abPulse; uniform vec3 abP; uniform vec4 abW;
  float abTouch(vec3 w){ float d=distance(w,abP), r=distance(w.xz,abW.xy)-abW.z*7.5; return exp(-d*d*0.22)*0.55+exp(-r*r*2.2)*abW.w; }
`, ABHUE = `vec3 abHue(vec2 p){ vec3 a=vec3(0.05,0.95,0.62), b=vec3(0.36,0.30,1.0), c=vec3(0.04,0.62,1.0), d=vec3(0.75,0.28,1.0); float x=smoothstep(985.0,1025.0,p.x+sin(p.y*0.07)*8.0), z=smoothstep(-8.0,-40.0,p.y+sin(p.x*0.06)*7.0); return mix(mix(a,b,x),mix(c,d,x),z); }
`;
// 흘러가는 구름 그림자: 텍스처 없이 사인 몇 번 — 꼭짓점에서만 계산하므로 거의 공짜다
const CLOUDSH = `float cloudSh(vec2 p, float t){ return smoothstep(0.02, 0.5, sin(p.x*0.029+t*0.13+1.6*sin(p.y*0.023-t*0.05)) * sin(p.y*0.033-t*0.08+1.4*sin(p.x*0.019+t*0.04))); }
`;
export function setVertexLit(on) { if (VLIT.on === on) return; VLIT.on = on; for (const m of VLIT.mats) m.needsUpdate = true; }
export function vertexLit(mat) {
  const pb = mat.onBeforeCompile, pk = mat.customProgramCacheKey; VLIT.mats.push(mat);
  mat.customProgramCacheKey = function () { return (pk ? pk.call(this) : '') + (VLIT.on ? '|vl2' : ''); };
  mat.onBeforeCompile = (sh, rn) => {
    if (pb) pb(sh, rn); if (!VLIT.on) return; sh.uniforms.envI = VLIT.env; sh.uniforms.vlT = VLIT.time; sh.uniforms.vlC = VLIT.cloud;
    // 주의: 꼭짓점 셰이더에서 그림자 지도(비교 샘플러)를 읽으면 인텔 내장 그래픽의 D3D11 드라이버가 멈춘다(v5.1~5.5). 그림자는 반드시 화소 단계에서 한 번만 읽는다.
    sh.vertexShader = sh.vertexShader.replace('#include <shadowmap_pars_vertex>', `#include <lights_pars_begin>
      #include <shadowmap_pars_vertex>
      varying vec3 vLit, vSun; uniform float envI, vlT, vlC;
      ${CLOUDSH}`).replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
      { vec3 nL = normalize( transformedNormal + vec3( 0.0, 1e-5, 0.0 ) );
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          vDirectionalShadowCoord[ 0 ].z += directionalLightShadows[ 0 ].shadowBias * vDirectionalShadowCoord[ 0 ].w;
        #endif
        vec3 vlW = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
        vLit = ambientLightColor; vSun = vec3( 0.0 );
        #if NUM_HEMI_LIGHTS > 0
          vLit += getHemisphereLightIrradiance( hemisphereLights[ 0 ], normalize( nL + viewMatrix[ 1 ].xyz * 0.7 ) ) + vec3( 0.62, 0.82, 1.06 ) * envI;   // 하늘 환경광 몫까지
        #endif
        #if NUM_DIR_LIGHTS > 0
          float cl = 1.0 - cloudSh( vlW.xz, vlT ) * vlC; vec3 dc = directionalLights[ 0 ].color;
          vSun = dc * clamp( dot( nL, directionalLights[ 0 ].direction ) * 0.72 + 0.28, 0.0, 1.0 ) * cl;   // 얇은 잎은 빛이 새어 들어 그늘쪽도 완전히 검지 않다
          // 역광 투과: 해를 마주 보면 잎과 풀이 속에서부터 금빛 연두로 빛난다
          float bk = max( dot( normalize( mvPosition.xyz ), directionalLights[ 0 ].direction ), 0.0 ); bk *= bk;
          vec3 bt = dc * vec3( 1.2, 1.05, 0.42 ) * bk * ( 0.45 + 0.9 * bk ); vSun += bt * 0.75 * cl; vLit += bt * 0.25;
          // 바람결: 빛 띠가 풀밭과 숲 위를 쓸고 지나간다
          float wv = sin( vlW.x * 0.16 + vlW.z * 0.10 - vlT * 1.25 + sin( vlW.z * 0.07 + vlT * 0.2 ) * 2.2 );
          vSun *= 1.0 + smoothstep( 0.35, 1.0, wv ) * 0.4;
        #endif
        #if NUM_POINT_LIGHTS > 0
          for ( int pi = 0; pi < NUM_POINT_LIGHTS; pi ++ ) { vec3 lv = pointLights[ pi ].position - mvPosition.xyz; float ld = max( length( lv ), 1e-3 ); vLit += pointLights[ pi ].color * getDistanceAttenuation( ld, pointLights[ pi ].distance, pointLights[ pi ].decay ) * ( 0.35 + 0.65 * max( dot( nL, lv / ld ), 0.0 ) ); }
        #endif
      }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', `varying vec3 vLit, vSun;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ]; varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
      #endif`).replace('#include <lights_fragment_begin>', `float shF = 1.0;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        { vec3 sc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w; float s1 = texture( directionalShadowMap[ 0 ], vec3( clamp( sc.xy, 0.0, 1.0 ), min( sc.z, 1.0 ) ) );
          bool ins = receiveShadow && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0; shF = ins ? s1 : 1.0; }
      #endif
      reflectedLight.directDiffuse = diffuseColor.rgb * ( vLit + vSun * shF ) * RECIPROCAL_PI;`).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '');
  };
  return mat;
}
const _farM = {};
function farLeafMat(kind) {
  if (_farM[kind]) return _farM[kind];
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: kind === 'pine' });
  m.customProgramCacheKey = () => 'farleaf';
  m.onBeforeCompile = (sh) => {   // 설산 나무(인스턴스 색 파랑이 큰 것)는 먼 덩어리도 눈 덮인 색
    sh.vertexShader = 'varying float vSnow;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vSnow = instanceColor.b > instanceColor.r * 1.8 ? 1.0 : 0.0;\n#else\n vSnow = 0.0;\n#endif');
    sh.fragmentShader = 'varying float vSnow;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (vSnow > 0.5) diffuseColor.rgb = mix(vec3(0.16, 0.26, 0.17), vec3(0.95, 0.97, 1.0), 0.82);');
  };
  return (_farM[kind] = kind === 'pine' ? m : vertexLit(m));
}
function windify(mat, time, amp = 0.12, camFade = false) {
  mat.customProgramCacheKey = () => 'wind' + amp + (camFade ? 'f' : '');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = time;
    // 카메라 바로 앞 잎은 디더링으로 비워 시야를 가리지 않게 (대형 게임의 카메라 페이드 방식)
    if (camFade) camFadeFrag(sh, '0.5', '1.7');
    // 양면 잎: 뒷면 법선을 뒤집지 않음 + 해를 등지고 볼 때 잎이 빛을 머금어 환하게 (역광 투과)
    // 설산 나무(인스턴스 색 파랑 성분이 큰 것): 잎 위에 눈이 덮인 색으로
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef USE_COLOR
        if (vColor.b > vColor.r * 1.8) { vec3 base = diffuseColor.rgb / max(vColor.rgb, vec3(0.01)) * vColor.r; diffuseColor.rgb = mix(base, vec3(0.88, 0.92, 0.98) * vColor.r, 0.6); }
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, '').replace(/nonPerturbedNormal \*= faceDirection;/g, ''))
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        { vec3 tv = normalize(vFogW - cameraPosition); float tl = pow(max(dot(tv, fogA.xyz), 0.0), 3.0);
          gl_FragColor.rgb += diffuseColor.rgb * fogB.rgb * tl * 1.6; }
      #endif
      #include <fog_fragment>`);
    sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      float sw = sin(time*1.3 + ip.x*0.21 + ip.z*0.17) + sin(time*2.7 + ip.x*0.5)*0.35;
      transformed.x += sw * ${amp.toFixed(3)} * max(position.y - 1.0, 0.0);
      transformed.z += sw * ${(amp * 0.6).toFixed(3)} * max(position.y - 1.0, 0.0);`);
  };
}


// ---- 자원 식물·돌 (고퀄리티, 인스턴스용)
// 바위 윗면: 숲·초원은 이끼, 설산은 눈 (인스턴스 색의 초록·파랑이 표시). 아랫면은 땅그늘로 어둡게
function rockCap(mat) {
  mat.customProgramCacheKey = () => 'rockcap';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vRn;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vRn = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;');
    sh.fragmentShader = 'varying vec3 vRn;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      float ru = normalize(vRn).y, rl = dot(diffuseColor.rgb, vec3(0.33));
      #ifdef USE_COLOR
        bool gM = vColor.g > vColor.r * 1.02, bM = vColor.b > vColor.r * 1.02 && !gM;
        if (vColor.b > vColor.g * 1.02) { gM = false; bM = true; }
        diffuseColor.rgb = mix(vec3(rl) * vec3(1.02, 1.0, 0.96), diffuseColor.rgb, gM || bM ? 0.3 : 0.85) * dot(vColor.rgb, vec3(0.3333)) * 1.9;
        float cap = smoothstep(0.3, 0.75, ru + (rl - 0.2) * 1.6);
        if (gM) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.15, 0.04) * (0.55 + rl * 2.6), cap * 0.85);
        else if (bM) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), smoothstep(0.35, 0.6, ru + (rl - 0.2)));
      #endif
      diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(-0.7, 0.35, ru));`);
  };
}
function smallWind(mat, time, amp, key) {
  const prev = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => 'swind' + key;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.time = time;
    sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ipw = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      float sww = sin(time*1.7 + ipw.x*0.31 + ipw.z*0.23) + sin(time*3.1 + ipw.z*0.7)*0.3;
      float hh = pow(max(position.y, 0.0), 1.5);
      transformed.x += sww * ${amp.toFixed(3)} * hh; transformed.z += sww * ${(amp * 0.6).toFixed(3)} * hh;`);
  };
}
function sphereUV(g, k = 0.7) { const p = g.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) * k + p.getY(i) * 0.35, p.getZ(i) * k + p.getY(i) * 0.3); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }
// 잎 카드 덤불: 바깥을 향한 잎 판 + 구형 법선(부드러운 덩어리 음영) + 아래쪽 그늘
function makeBush() {
  const parts = []; let seed = 7; const rr = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 64; i++) {
    const a = rr() * Math.PI * 2, el = (rr() * 1.05 - 0.2) * Math.PI / 2, inner = i < 14;
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a));
    const sz = (inner ? 0.7 : 0.42 + rr() * 0.3);
    const g = new THREE.PlaneGeometry(sz, sz);
    const rad = inner ? 0.3 : 0.58 + rr() * 0.12;
    const c = new THREE.Vector3(dir.x * rad * 1.15, 0.5 + dir.y * rad * 0.85, dir.z * rad * 1.15);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().add(new THREE.Vector3((rr() - 0.5) * 0.9, 0.35, (rr() - 0.5) * 0.9)).normalize());
    g.rotateZ(rr() * 6.28); g.applyQuaternion(q); g.translate(c.x, c.y, c.z);
    const p = g.attributes.position, n = g.attributes.normal, col = [];
    for (let k = 0; k < p.count; k++) {
      const v = new THREE.Vector3(p.getX(k) / 1.15, (p.getY(k) - 0.45) / 0.85, p.getZ(k) / 1.15).normalize(); n.setXYZ(k, v.x, v.y * 0.85 + 0.15, v.z);
      const out = Math.min(1, Math.hypot(p.getX(k), p.getY(k) - 0.5, p.getZ(k)) / 0.75);
      const ao = (0.5 + 0.5 * Math.min(1, Math.max(0, p.getY(k) / 1.0))) * (0.72 + 0.28 * out);
      col.push(ao * (0.95 + rr() * 0.1), ao, ao * (0.9 + rr() * 0.08));
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); parts.push(g);
  }
  return mergeGeometries(parts);
}
function makeBerries() {
  const parts = []; let seed = 3; const rr = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let c = 0; c < 18; c++) {
    const a = c * 2.39 + rr(), el = (rr() * 0.8 - 0.15) * Math.PI / 2;
    const cx = Math.cos(el) * Math.cos(a) * 0.74, cy = 0.5 + Math.sin(el) * 0.5, cz = Math.cos(el) * Math.sin(a) * 0.74;
    for (let b = 0; b < 3 + (c % 3); b++) {
      const g = new THREE.IcosahedronGeometry(0.044 + rr() * 0.016, 0);
      g.translate(cx + (rr() - 0.5) * 0.08, cy + (rr() - 0.5) * 0.08 - b * 0.02, cz + (rr() - 0.5) * 0.08); parts.push(g);
    }
  }
  return mergeGeometries(parts);
}
// 섬유 풀: 휘어진 가늘고 긴 잎 + 끝은 마른 짚색, 몇 가닥엔 씨앗 이삭
function makeFiber() {
  const parts = []; let seed = 11; const rr = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const base = new THREE.Color(0.2, 0.3, 0.1), mid = new THREE.Color(0.42, 0.55, 0.2), tip = new THREE.Color(0.82, 0.72, 0.42);
  for (let i = 0; i < 36; i++) {
    const yaw = rr() * Math.PI * 2, h = 0.75 + rr() * 0.85, lean = 0.12 + rr() * 0.5, w = 0.045 + rr() * 0.035, SEG = 6;
    const pos = [], col = [], nrm = [], idx = [];
    const ox = (rr() - 0.5) * 0.25, oz = (rr() - 0.5) * 0.25;
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG, y = t * h, off = lean * t * t * h, ww = w * (1 - t * 0.92);
      const cx = ox + Math.cos(yaw) * off, cz = oz + Math.sin(yaw) * off;
      const px = -Math.sin(yaw) * ww, pz = Math.cos(yaw) * ww;
      pos.push(cx - px, y, cz - pz, cx + px, y, cz + pz);
      const c = t < 0.5 ? base.clone().lerp(mid, t * 2) : mid.clone().lerp(tip, (t - 0.5) * 2);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      const nn = new THREE.Vector3(Math.cos(yaw) * 0.5, 1, Math.sin(yaw) * 0.5).normalize(); nrm.push(nn.x, nn.y, nn.z, nn.x, nn.y, nn.z);
      if (k < SEG) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    parts.push(g.toNonIndexed());
    if (i % 4 === 0) {   // 씨앗 이삭
      const sh = new THREE.CylinderGeometry(0.018, 0.012, 0.22, 5).toNonIndexed(); const tx = ox + Math.cos(yaw) * lean * h, tz = oz + Math.sin(yaw) * lean * h;
      sh.rotateZ(Math.cos(yaw) * -0.5); sh.rotateX(Math.sin(yaw) * 0.5); sh.translate(tx, h + 0.06, tz);
      const cc = []; for (let k = 0; k < sh.attributes.position.count; k++) cc.push(0.72, 0.6, 0.34); sh.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); sh.deleteAttribute('uv'); parts.push(sh);
    }
  }
  return mergeGeometries(parts);
}
function cubeUV(g, k) {
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let j = 0; j < 3; j++) { const v = [a, b, c][j]; let u, w;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; } else if (ax >= az) { u = v.z; w = v.y; } else { u = v.x; w = v.y; }
      uv[(i + j) * 2] = u * k; uv[(i + j) * 2 + 1] = w * k; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
function makeStonePile() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const r = 0.22 + (i % 3) * 0.07; const g = jitter(mergeVertices(new THREE.IcosahedronGeometry(r, 1)), 0.22, 40 + i * 7);
    g.scale(1.15, 0.72, 1); const a = i * 1.37; g.translate(Math.cos(a) * (i ? 0.42 : 0), r * 0.55, Math.sin(a) * (i ? 0.42 : 0)); g.computeVertexNormals(); parts.push(cubeUV(g, 2.4));
  }
  return mergeGeometries(parts);
}
function makeOreRock() {
  const g = jitter(mergeVertices(new THREE.IcosahedronGeometry(0.9, 2)), 0.2, 21); g.scale(1.15, 0.72, 1.05); g.translate(0, 0.42, 0); g.computeVertexNormals(); return cubeUV(g, 1.2);
}
function makeNuggets() {
  const parts = []; let seed = 5; const rr = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + rr() * 0.8, el = 0.1 + rr() * 0.7;
    const d = new THREE.Vector3(Math.cos(a) * Math.cos(el) * 1.15, Math.sin(el) * 0.72, Math.sin(a) * Math.cos(el) * 1.05).multiplyScalar(0.9);
    const g = jitter(new THREE.IcosahedronGeometry(0.035 + rr() * 0.035, 0), 0.35, 60 + i); g.translate(d.x, 0.42 + d.y, d.z); parts.push(g.index ? g.toNonIndexed() : g);
  }
  return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g; }));
}
// 광석 바위: 물체 좌표 3D 노이즈로 바위 표면에 광맥 줄무늬 (인스턴스별 광석 색·금속감)
function oreVeins(mat) {
  mat.customProgramCacheKey = () => 'oreveins';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aOre; varying vec3 vOre; varying vec3 vOP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOre = aOre; vOP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOre; varying vec3 vOP; float oreV = 0.0;
      float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vOP * 2.3; float w = n3(p) * 0.6 + n3(p * 2.7) * 0.3 + n3(p * 7.0) * 0.1;
        float band = 1.0 - smoothstep(0.0, 0.042, abs(w - 0.5));
        float speck = smoothstep(0.82, 0.9, n3(vOP * 18.0)) * smoothstep(0.35, 0.6, n3(vOP * 3.0));
        oreV = clamp(band * 0.9 + speck, 0.0, 1.0) * step(0.08, vOP.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vOre * (0.75 + 0.5 * n3(vOP * 30.0)), oreV); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, dot(vOre, vec3(0.33)) < 0.06 ? 0.18 : 0.3, oreV);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.75 * step(0.06, dot(vOre, vec3(0.33))), oreV);');
  };
}

const WAVES_JS = [[0.96, 0.28, 31, 0.30], [0.55, -0.83, 18, 0.17], [-0.37, 0.93, 11, 0.09], [0.83, 0.55, 6.5, 0.05], [-0.89, -0.45, 3.9, 0.025]].map(([x, z, L, A]) => { const l = Math.hypot(x, z); return [x / l, z / l, L, A]; });
export class World {
  constructor(scene, quality, tex) {
    this.scene = scene; this.q = quality; this.tex = tex || {};
    this.grid = new Grid(8);
    this.nodes = []; this.nodeGrid = new Grid(10);
    this.time = { u: { value: 0 } };
    srand(20261214);
    this.buildSky(); this.buildLights(); this.buildTerrain(); this.buildWater();
    this.buildVegetation(); this.buildCamp(); this.buildLandmarks(); this.buildGrass();
  }

  // ---------- 하늘
  buildSky() {
    this.skyU = { cover: { value: 0.5 }, rainbow: { value: 0 }, wet: { value: 0 }, cq: { value: this.q?.low ? 0 : 1 }, skyTex: { value: this.tex.sky || null }, dayAmt: { value: 0 }, hasTex: { value: this.tex.sky ? 1 : 0 }, time: this.time.u, top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, moonDir: { value: new THREE.Vector3() }, night: { value: 0 }, hdri: { value: 0.8 }, golden: { value: 0 }, aurora: { value: 0 } };
    // 하늘은 무겁다(구름 레이마칭·산맥·무지개). 그래서 작은 파노라마 텍스처에 나눠 굽고(매 프레임 1/4 띠씩), 화면에선 그걸 읽기만 한다
    const half = !!(this.q?.renderer?.extensions?.has('EXT_color_buffer_half_float') || this.q?.renderer?.extensions?.has('EXT_color_buffer_float'));
    const BW = this.q?.low || this.q?.safe ? 768 : 2048, BH = this.q?.low || this.q?.safe ? 224 : 448;
    this.skyRT = new THREE.WebGLRenderTarget(BW, BH, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping });
    this.skyRT.texture.wrapS = THREE.RepeatWrapping;
    { const n = 256, d = new Uint16Array(n * n); let s = 9137; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = THREE.DataUtils.toHalfFloat(s / 2147483647); } const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.skyU.nsT = { value: t }; }
    this.skyBakeMat = new THREE.ShaderMaterial({ uniforms: this.skyU, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
      fragmentShader: `uniform vec3 top,hor,sunDir,sunCol,moonDir; uniform float night, time, dayAmt, hasTex, hdri, golden, aurora, cover, rainbow, wet, cq; uniform sampler2D skyTex; varying vec2 vUv;
        float sq(float x){ return x*x; }   // pow(음수,2) 는 실제 GPU 에서 NaN 이 된다 — 제곱은 반드시 곱셈으로
        float hs(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float h3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        uniform sampler2D nsT; float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return textureLod(nsT, (i+f+0.5)/256.0, 0.0).r; }   // 노이즈 표: 사인 해시 네 번 대신 텍스처 한 번
        float fb(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*ns(p); p*=2.03; a*=0.5; } return v; }
        float rd(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ float n=1.0-abs(ns(p)*2.0-1.0); v+=a*n*n; p*=2.1; a*=0.5; } return v; }
        float fb3(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*ns(p); p*=2.07; a*=0.5; } return v; }
        // 구름 밀도: 층(높이 1~1.7) 안에서, 덮인 정도가 큰 곳일수록 높이 솟는 뭉게구름
        float cdens(vec3 p, out float top){
          vec2 xz=p.xz*0.42+vec2(time*0.010,time*0.004);
          float b=fb3(xz); float th=1.0-cover;
          float m=smoothstep(th, th+0.28, b);
          float hf=(p.y-1.0)/0.7; top=0.2+0.8*m;
          float d=m*smoothstep(0.0,0.12,hf)*smoothstep(top, top-0.35, hf);
          if(cq>0.5) d-=ns(xz*5.3+vec2(hf*2.0,time*0.02))*0.32*(1.0-m*0.6);
          return clamp(d*1.6,0.0,1.0);
        }
        void main(){
          float e=vUv.y*vUv.y*1.6908-0.12, az=(vUv.x-0.5)*6.2832; vec3 d=vec3(cos(e)*cos(az), sin(e), cos(e)*sin(az)); float h=clamp(d.y,0.0,1.0); float occ=0.0, T=1.0;
          vec3 c=mix(hor,top,pow(h,0.5));
          // 해 쪽 지평선이 달아오르는 노을빛 (해가 낮을수록 강하게)
          vec2 hz=normalize(d.xz+1e-4), sz=normalize(sunDir.xz+1e-4);
          float toward=max(dot(hz,sz),0.0);
          c += sunCol*golden*(pow(toward,3.0)*0.9+0.15)*pow(1.0-h,4.0)*0.85;
          // 노을의 층: 주황 → 분홍 → 보라, 해 반대편엔 보랏빛 띠
          c+=vec3(0.52,0.15,0.17)*golden*exp(-sq((h-0.17)*6.5))*(0.45+0.55*toward);
          c+=vec3(0.13,0.045,0.26)*golden*exp(-sq((h-0.42)*4.0));
          c+=vec3(0.20,0.08,0.22)*golden*(1.0-toward)*exp(-sq((h-0.09)*11.0));
          if(hasTex>0.5 && hdri>0.01){ vec2 su=vec2(atan(d.z,d.x)*0.15915+0.5, asin(clamp(max(d.y,0.004),-1.0,1.0))*0.31831+0.5); vec3 hd=texture2D(skyTex,su).rgb; hd=pow(hd,vec3(2.2)); c=mix(c, hd*1.05, dayAmt*hdri); }
          // 밤: 별(반짝임), 은하수, 오로라
          if(night>0.01 && d.y>-0.02){
            vec3 n=normalize(vec3(0.35,0.62,0.7)); float bd=dot(d,n);
            float band=exp(-bd*bd*24.0); float dust=fb(d.xz*7.0+d.y*3.0);
            c+=vec3(0.45,0.5,0.75)*band*(0.35+0.65*dust)*0.16*night*smoothstep(0.0,0.25,d.y);
            c-=vec3(0.03,0.03,0.04)*exp(-bd*bd*300.0)*smoothstep(0.45,0.7,dust)*night;
            if(aurora>0.01 && d.y>0.04){
              float az=atan(d.z,d.x);
              float base=0.16+0.07*sin(az*2.0+time*0.07)+0.05*ns(vec2(az*3.0,time*0.05));
              float curtain=smoothstep(0.0,0.05,d.y-base)*exp(-(d.y-base)*5.0);
              float rays=0.55+0.45*ns(vec2(az*38.0+time*0.25,time*0.15));
              vec3 ac=mix(vec3(0.15,1.0,0.55),vec3(0.55,0.3,1.0),smoothstep(0.0,0.35,d.y-base));
              c+=ac*curtain*rays*aurora*0.55*smoothstep(0.1,-0.6,d.z);
            }
          }
          // 무지개: 비가 그친 뒤 해를 등지면 42도(그리고 흐린 51도) 둘레에
          if(rainbow>0.01 && d.y>-0.02){
            float ang=acos(clamp(dot(d,-sunDir),-1.0,1.0));
            float x1=(ang-0.733)/0.032, x2=(ang-0.89)/0.04;
            vec3 b1=0.5+0.5*cos(6.2832*(clamp(x1*0.5+0.5,0.0,1.0)*0.75+vec3(0.0,0.33,0.67)));
            vec3 b2=0.5+0.5*cos(6.2832*(clamp(-x2*0.5+0.5,0.0,1.0)*0.75+vec3(0.0,0.33,0.67)));
            float fade=smoothstep(-0.02,0.12,d.y)*(0.6+0.4*fb(d.xz*3.0));
            c+=b1*smoothstep(1.3,0.4,abs(x1))*rainbow*0.32*fade + b2*smoothstep(1.3,0.4,abs(x2))*rainbow*0.12*fade;
            c*=1.0+rainbow*0.08*smoothstep(0.73,0.6,ang);   // 무지개 안쪽이 살짝 밝다
          }
          // 바다 건너 먼 산맥 (세 겹: 멀수록 옅고 푸르게, 해 쪽 능선은 노을에 물듦, 가까운 겹엔 눈 덮인 봉우리)
          if(d.y>-0.01 && d.y<0.1){
            float az=atan(d.z,d.x);
            for(int L=2;L>=0;L--){
              float fl=float(L);
              float mask=smoothstep(0.32,0.62,ns(vec2(az*1.1+fl*4.7,fl*1.9)));
              float hm=mask*(0.008+(0.075-fl*0.02)*pow(rd(vec2(az*(3.2+fl*1.5)+fl*9.1,fl*2.3)),1.4));
              float inm=smoothstep(hm,hm-0.0015,d.y)*step(0.0015,hm);
              if(inm>0.0){
                float haze=0.3+fl*0.2;
                vec3 mc=mix(mix(vec3(0.10,0.13,0.17),top*0.45,0.35), hor, haze);
                mc+=sunCol*golden*pow(toward,2.0)*0.28*(1.0-fl*0.25);
                mc=mix(mc, hor*0.55+vec3(0.02,0.03,0.05), night*0.6);
                c=mix(c,mc,inm); occ=max(occ,inm);
              }
            }
          }
          // 구름: 층을 몇 걸음 밟으며 빛을 쌓는다 (해 쪽은 은빛 테두리, 노을엔 붉게, 비 오면 두껍고 어둡게, 밤엔 달빛)
          if(d.y>0.012){
            float t0=1.0/d.y, t1=1.7/d.y; t1=min(t1,t0+9.0);
            int ST = cq>0.5 ? 16 : 9;
            float dt=(t1-t0)/float(ST); float tt=t0+dt*(0.15+0.7*hs(gl_FragCoord.xy*0.37));
            vec3 acc=vec3(0.0);
            float mu=dot(d,sunDir); float ph=0.55+1.5*pow(max(mu,0.0),6.0)+0.35*pow(max(mu,0.0),60.0);
            vec3 amb=mix(hor*0.9, top*1.1+vec3(0.06), 0.5);
            vec3 lightC=mix(vec3(1.0), sunCol*1.3+vec3(0.08), clamp(golden*0.85+0.1,0.0,1.0));
            for(int i=0;i<16;i++){
              if(i>=ST) break;
              vec3 p=d*tt; float top; float de=cdens(p,top);
              if(de>0.01){
                float tp; float dl=cdens(p+sunDir*(0.22/max(sunDir.y,0.2)),tp);
                float sh=exp(-dl*2.6)*(1.0-exp(-de*4.0)*0.5);
                float hf=clamp((p.y-1.0)/0.7,0.0,1.0);
                vec3 col=amb*(0.55+0.45*hf)*(1.0-wet*0.35) + lightC*sh*ph*(1.0-night)*(1.0-wet*0.55);
                col=mix(col, vec3(0.12,0.15,0.22)+vec3(0.5,0.55,0.65)*pow(max(dot(d,moonDir),0.0),5.0)*0.35+vec3(0.08)*hf, night*0.9);
                float a=1.0-exp(-de*dt*1.7);
                acc+=T*a*col; T*=1.0-a;
                if(T<0.04) break;
              }
              tt+=dt;
            }
            float fd=smoothstep(0.02,0.14,d.y);
            c=mix(c, c*T+acc, fd);
          }
          if(d.y<0.0) c=mix(hor*0.85, c, smoothstep(-0.2,0.0,d.y));
          gl_FragColor=vec4(clamp(c,0.0,60.0),clamp((1.0-occ)*T,0.0,1.0)); }` });
    this.skyBakeScene = new THREE.Scene(); const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyBakeMat); bq.frustumCulled = false; this.skyBakeScene.add(bq);
    this.skyBakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.skyBand = 0;
    this.skyU.bake = { value: this.skyRT.texture };
    const m = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w; }`,
      fragmentShader: `uniform vec3 hor,sunDir,sunCol,moonDir; uniform float night, time, golden; uniform sampler2D bake; varying vec3 vD;
        float h3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
        void main(){
          vec3 d=normalize(vD);
          float e=asin(clamp(d.y,-1.0,1.0)); vec2 su=vec2(atan(d.z,d.x)*0.15915+0.5, sqrt(clamp((e+0.12)/1.6908,0.0,1.0)));
          vec4 b=texture2D(bake,su); vec3 c=max(b.rgb,vec3(0.0)); float vis=b.a;
          if(night>0.01 && d.y>-0.02){
            vec3 sp=d*160.0; vec3 cell=floor(sp); float r=h3(cell);
            if(r>0.972){ vec3 o=vec3(h3(cell+1.3),h3(cell+2.7),h3(cell+5.1)); float dd=length(fract(sp)-o);
              float tw=0.65+0.35*sin(time*(2.0+r*5.0)+r*90.0);
              vec3 sc=mix(vec3(0.75,0.85,1.0),vec3(1.0,0.85,0.7),h3(cell+9.0));
              c+=vis*sc*smoothstep(0.16,0.0,dd)*tw*(r>0.996?2.2:0.9)*night*smoothstep(0.0,0.15,d.y); }
          }
          float s=max(dot(d,sunDir),0.0); c+=sunCol*(smoothstep(0.9988,0.9995,s)*4.0*vis+pow(s,10.0)*(0.3+golden*0.5)+pow(s,200.0)*0.8*(0.35+0.65*vis));
          float m=max(dot(d,moonDir),0.0); c+=vec3(0.85,0.9,1.0)*(smoothstep(0.9993,0.9996,m)*1.3*vis+pow(m,60.0)*0.24+pow(m,8.0)*0.07)*night;
          gl_FragColor=vec4(c,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), m);
    this.sky.frustumCulled = false; this.sky.renderOrder = 1.5;   // 하늘은 불투명한 것 다음에: 가려진 하늘은 칠하지 않는다
    this.scene.add(this.sky);
    // 별
    const n = 900, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = Math.random() * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
      p[i * 3] = Math.cos(a) * r * 420; p[i * 3 + 1] = y * 420; p[i * 3 + 2] = Math.sin(a) * r * 420;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(g, this.starMat); this.stars.frustumCulled = false;
    this.scene.add(this.stars);
    this.scene.fog = new THREE.Fog(0xaaccee, 40, 210);
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5a4a30, 1.0); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = this.q.shadows;
    const sz = this.q.shadows ? this.q.shadowSize : 512;
    this.sun.shadow.mapSize.set(sz, sz);
    const c = this.sun.shadow.camera; c.left = -38; c.right = 38; c.top = 38; c.bottom = -38; c.near = 1; c.far = 160;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
  }

  // ---------- 지형
  buildTerrain() {
    this.envI = VLIT.env;
    const size = 420, seg = this.q.low ? 200 : this.q.high ? 300 : 240;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, N = p.count;
    const col = new Float32Array(N * 3), w0 = new Float32Array(N * 4), w1 = new Float32Array(N * 2);
    // 지역별 텍스처 비율: [풀, 흙, 바위, 모래, 진흙], 색조, 눈
    const ZW = {
      meadow: [1, 0.06, 0, 0, 0], forest: [0.9, 0.3, 0.04, 0, 0], hills: [0.72, 0.16, 0.36, 0, 0], swamp: [0.35, 0.1, 0, 0, 0.8],
      camp: [0.75, 0.45, 0, 0, 0], snow: [0.05, 0.35, 0.75, 0, 0], volcano: [0, 0.1, 0.7, 0.5, 0], beach: [0.05, 0, 0, 1, 0], canyon: [0, 0.15, 1, 0.25, 0],
    };
    const TINT = { meadow: [0.84, 0.94, 0.62], forest: [0.80, 0.88, 0.64], hills: [0.88, 0.92, 0.74], volcano: [0.42, 0.38, 0.36], canyon: [1.12, 0.86, 0.72], beach: [1.95, 1.72, 1.36], snow: [1, 1, 1.03] };
    const OFF = [[0, 0], [7, 3], [-6, 5], [4, -7], [-3, -6]];
    for (let i = 0; i < N; i++) {
      const x = p.getX(i), z = p.getZ(i), h = H(x, z);
      p.setY(i, h);
      const w = [0, 0, 0, 0, 0], t = [0, 0, 0];
      for (const [ox, oz] of OFF) { const zn = zoneAt(x + ox, z + oz); const a = ZW[zn] || ZW.meadow, tc = TINT[zn] || [1, 1, 1]; for (let k = 0; k < 5; k++) w[k] += a[k] / 5; for (let k = 0; k < 3; k++) t[k] += tc[k] / 5; }
      const n = fbm(x * 0.06, z * 0.06), n2 = fbm(x * 0.2 + 9, z * 0.2);
      w[0] *= 0.8 + n * 0.5; w[1] *= (0.7 - n * 0.5 + Math.max(0, n2) * 0.6) * 0.6;
      const zn = zoneAt(x, z);
      if (h < 0.9 && zn !== 'swamp') { const k = clamp((0.9 - h) / 0.8, 0, 1); for (let j = 0; j < 5; j++) w[j] *= 1 - k; w[3] += k * 1.2; }
      if (zn === 'swamp' && h < 0.7) { const k = clamp((0.7 - h) / 0.8, 0, 1); w[4] += k * 1.5; }
      if (h < -0.4) { w[4] += 0.6; w[3] += 0.6; }
      let snow = 0;
      if (zn === 'snow') snow = clamp((h - 5) / 6, 0, 1) * (0.85 + n2 * 0.3);
      const r = Math.hypot(x, z); if (r < 13) { const k = smooth(13, 5, r); w[1] += k * 2; w[0] *= 1 - k * 0.7; }
      const sum = w.reduce((a, b) => a + b, 0) || 1;
      w0[i * 4] = w[0] / sum; w0[i * 4 + 1] = w[1] / sum; w0[i * 4 + 2] = w[2] / sum; w0[i * 4 + 3] = w[3] / sum; w1[i * 2] = w[4] / sum; w1[i * 2 + 1] = clamp(snow, 0, 1);
      let tint = t;
      if (zn === 'volcano') { const vd = Math.hypot(x - VOLC.x, z - VOLC.z); if (vd < 11) { const k = clamp((11 - vd) / 5, 0, 0.8); tint = [tint[0] * (1 + k), tint[1] * (1 - k * 0.3), tint[2] * (1 - k * 0.5)]; } }
      col[i * 3] = tint[0]; col[i * 3 + 1] = tint[1]; col[i * 3 + 2] = tint[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('w0', new THREE.BufferAttribute(w0, 4)); geo.setAttribute('w1', new THREE.BufferAttribute(w1, 2));
    geo.computeVertexNormals();
    this.gmapD = new Uint8Array(GMN * GMN * 4).fill(128); for (let i = 0; i < GMN * GMN; i++) { this.gmapD[i * 4] = 255; this.gmapD[i * 4 + 2] = 0; }
    this.gmap = new THREE.DataTexture(this.gmapD, GMN, GMN); this.gmap.magFilter = this.gmap.minFilter = THREE.LinearFilter; this.gmap.needsUpdate = true;
    const tmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const T = this.tex; if (!(T && T.terrD)) tmat.color.set(0x6d7546);   // 질감 없이 여는 최소 단계
    if (T && T.terrD) {
      // 질감 섞기: 5겹을 전부 읽지 않고 가장 진한 땅 2겹 + 바위만 읽는다.
      // (윈도우 D3D 는 반복문 안의 texture() 를 분기와 무관하게 모두 실행해 픽셀당 15번을 읽고 있었다 → textureGrad 로 진짜 분기)
      const patch = (sh, lite) => {
        sh.uniforms.tG = { value: this.gmap }; sh.uniforms.tD = { value: T.terrD }; sh.uniforms.tN = { value: T.terrN }; sh.uniforms.tNear = TNEAR; sh.uniforms.envI = this.envI; sh.uniforms.vlT = VLIT.time; sh.uniforms.vlC = VLIT.cloud; sh.uniforms.sunK = this.skyU.dayAmt; sh.uniforms.abK = ABY.k; sh.uniforms.abP = ABY.p; sh.uniforms.abW = ABY.w; sh.uniforms.abPulse = ABY.pulse;
        sh.vertexShader = CLOUDSH + ABHUE + 'uniform float vlT; varying float vCl; varying vec3 vHu; attribute vec4 w0; attribute vec2 w1; varying vec4 vW0; varying vec2 vW1; varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWP = (modelMatrix * vec4(transformed,1.0)).xyz; vCl = cloudSh(vWP.xz, vlT); vHu = vWP.x > 600.0 ? abHue(vWP.xz) : vec3(0.0); vWN = normalize(mat3(modelMatrix) * objectNormal); vW0 = w0; vW1 = w1;');
        sh.fragmentShader = `${this.q.safe ? '#define SAFE_GFX' : ''}
 precision highp sampler2DArray; uniform sampler2DArray tD; uniform sampler2DArray tN; uniform sampler2D tG; ${ABGLSL} uniform float tNear, envI, vlT, vlC, sunK; varying vec3 vHu; varying float vCl; varying vec4 vW0; varying vec2 vW1; varying vec3 vWP; varying vec3 vWN;
          ` + sh.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
            float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
            float wr = clamp(vW0.z + smoothstep(0.22, 0.5, slope), 0.0, 1.0), kg = 1.0 - wr;
            vec4 g = vec4(vW0.x, vW0.y, vW0.w, vW1.x) * kg;                     // 풀, 흙, 모래, 진흙
            float g1 = max(max(g.x, g.y), max(g.z, g.w));
            int i1 = g.x >= g1 ? 0 : g.y >= g1 ? 1 : g.z >= g1 ? 2 : 3;
            vec4 gb = g; if (i1 == 0) gb.x = -1.0; else if (i1 == 1) gb.y = -1.0; else if (i1 == 2) gb.z = -1.0; else gb.w = -1.0;
            float g2 = max(max(gb.x, gb.y), max(gb.z, gb.w));
            int i2 = gb.x >= g2 ? 0 : gb.y >= g2 ? 1 : gb.z >= g2 ? 2 : 3;
            if (i2 == 0) gb.x = -1.0; else if (i2 == 1) gb.y = -1.0; else if (i2 == 2) gb.z = -1.0; else gb.w = -1.0;
            float g3 = max(0.0, max(max(gb.x, gb.y), max(gb.z, gb.w)));
            g1 = max(g1 - g3, 0.0); g2 = max(g2 - g3, 0.0);                     // 셋째 겹만큼 빼면 겹이 바뀌는 자리에 경계선이 안 생긴다
            float l1 = i1 < 2 ? float(i1) : float(i1 + 1), l2 = i2 < 2 ? float(i2) : float(i2 + 1);
            vec2 uv = vWP.xz * 0.23, gx = dFdx(uv), gy = dFdy(uv);
            vec2 ruv = mix(uv, vec2(vWP.x + vWP.z, vWP.y) * 0.2, smoothstep(0.3, 0.6, slope)), rx = dFdx(ruv), ry = dFdy(ruv);
            float cd = length(vWP - cameraPosition); bool nearT = cd < tNear;
            vec3 acc = vec3(0.0); vec4 nacc = vec4(0.0); float ws = 0.0; const vec4 FN = vec4(0.5, 0.5, 1.0, 0.85);
            #define LAYER(W, L, U, DX, DY) if (W > 0.03) { vec3 d = textureGrad(tD, vec3(U * 0.27 + 0.13, L), DX * 0.27, DY * 0.27).rgb; vec4 nn = FN; \
              if (nearT) { d = mix(textureGrad(tD, vec3(U, L), DX, DY).rgb, d, 0.35); nn = textureGrad(tN, vec3(U, L), DX, DY); } \
              float hw = W * (0.6 + dot(d, vec3(0.33)) * 0.8); hw *= hw; acc += d * hw; nacc += nn * hw; ws += hw; }
            LAYER(g1, l1, uv, gx, gy)
            LAYER(g2, l2, uv, gx, gy)
            LAYER(wr, 2.0, ruv, rx, ry)
            acc /= max(ws, 1e-4); nacc /= max(ws, 1e-4); nacc = mix(nacc, FN, smoothstep(tNear * 0.7, tNear, cd));
            acc = mix(acc, vec3(0.93, 0.95, 0.98), vW1.y * smoothstep(0.15, 0.0, slope - 0.25 * vW1.y));
            // 미리 구운 땅 지도: R 나무·바위 밑 그늘, G 색 얼룩, B 낙엽
            vec3 gm = textureLod(tG, (vWP.xz + 210.0) / 420.0, 0.0).rgb; float grs = clamp(g.x * 1.3, 0.0, 1.0) * (1.0 - vW1.y);
            acc *= mix(vec3(1.0), mix(vec3(1.0, 1.02, 0.70), vec3(0.62, 0.86, 0.56), gm.g), max(grs, 0.35 * (1.0 - vW1.y)));
            acc = mix(acc, dot(acc, vec3(0.4)) * vec3(1.15, 0.78, 0.45), gm.b * 0.65 * (1.0 - vW1.y));
            acc *= mix(0.4, 1.0, gm.r);
            #ifndef SAFE_GFX
            if (vWP.y < 0.55 && vWP.x < 600.0) {   // 물가: 젖은 모래는 짙게, 물속 바닥엔 일렁이는 빛그물
              acc *= mix(0.55, 1.0, smoothstep(0.05, 0.5, vWP.y + 0.06 * sin(vWP.x * 0.7 + vlT * 0.8)));
              if (vWP.y < 0.0) { vec2 q = vWP.xz * 1.5; float a = sin(q.x + 1.4 * sin(q.y * 0.9 + vlT) + vlT * 0.7), b = sin(q.y * 1.15 + 1.4 * sin(q.x * 0.8 - vlT * 0.9) - vlT * 0.6);
                float k = 1.0 - min(abs(a + b) * 0.6, 1.0); k *= k; acc *= 1.0 + k * k * 2.6 * sunK * smoothstep(0.0, -0.25, vWP.y) * smoothstep(-5.0, -1.0, vWP.y); }
            }
            #endif
            diffuseColor.rgb = acc * vColor.rgb * 1.08;
            #ifndef SAFE_GFX
            if (vWP.x > 600.0 && cd < 40.0 && slope < 0.5) {   // 심연: 땅속에 뻗은 빛의 균사 (가까운 평지에서만 계산). 발이 닿으면 깨어나 파문처럼 번진다
              vec2 q = vWP.xz * 0.17; q += 0.6 * sin(q.yx * vec2(1.9, 2.2) + vec2(1.0, 0.0));
              vec2 nn2 = abs(sin(vec2(q.x * 2.1 + q.y * 0.5, q.y * 2.4 - q.x * 0.9) + 1.1 * sin(q.yx * 1.5))), lv = smoothstep(vec2(0.075), vec2(0.0), nn2);
              float ln = lv.x + lv.y * 0.8; if (cd < 13.0) ln += smoothstep(0.09, 0.0, abs(sin(q.x * 6.3 + q.y * 5.2 + sin(q.y * 4.0) * 1.3))) * 0.35 * smoothstep(13.0, 6.0, cd);
              float tch = abTouch(vWP);
              if (ln + tch > 0.01) { float fl = 0.5 + 0.5 * sin((q.x + q.y) * 2.2 - vlT * 1.1); fl *= fl; fl = 0.22 + 0.95 * fl * fl;
                totalEmissiveRadiance += vHu * (ln * (fl * 0.42 * abPulse + tch * 1.5) + tch * 0.10 * dot(acc, vec3(1.2))) * smoothstep(0.5, 0.25, slope) * smoothstep(40.0, 22.0, cd); }
            }
            #endif
            vec3 tn = nacc.xyz * 2.0 - 1.0; float troughness = nacc.w;`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(clamp(troughness, 0.35, 1.0), 0.9, vW1.y);')
          .replace('#include <normal_fragment_maps>', `{ vec3 wn = normalize(vec3(1.0,0.0,0.0) * tn.x * 0.9 + vec3(0.0,0.0,1.0) * tn.y * 0.9 + vWN * tn.z); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= 1.0 - vCl * vlC;');
        // 가벼운 재질엔 하늘 반사광을 상수로 더한다 (sky.jpg 윗반구 평균 밝기를 미리 계산한 값)
        if (lite) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2095, 0.2952, 0.4303) * envI;');
      };
      tmat.onBeforeCompile = (sh) => patch(sh, false); tmat.customProgramCacheKey = () => 'terrain-pbr7';
      const lmat = new THREE.MeshLambertMaterial({ vertexColors: true });
      lmat.onBeforeCompile = (sh) => patch(sh, true); lmat.customProgramCacheKey = () => 'terrain-lite5';
      this.setTerrainLite = (on) => { this.terrMat = on ? lmat : tmat; for (const t of this.terrain.children) t.material = this.terrMat; if (this.abyssTerrain) for (const t of this.abyssTerrain) t.material = this.terrMat; };
    }
    // 지형을 10x10 조각으로 나눈다: 정점은 함께 쓰고 삼각형 목록만 조각별로 — 화면 밖·안개 너머 조각은 아예 안 그린다 (18만 삼각형 → 보통 1/3 이하)
    this.terrain = new THREE.Group(); this.terrain.name = 'terrain';
    const TN = 10, k = seg / TN, W = seg + 1, P = geo.attributes.position;
    for (let tz = 0; tz < TN; tz++) for (let tx = 0; tx < TN; tx++) {
      const idx = new Uint32Array(k * k * 6); let o = 0;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = tz * k; i < (tz + 1) * k; i++) for (let j = tx * k; j < (tx + 1) * k; j++) {
        const a = i * W + j, b = a + W, c = b + 1, d = a + 1;
        idx[o++] = a; idx[o++] = b; idx[o++] = d; idx[o++] = b; idx[o++] = c; idx[o++] = d;
      }
      for (let i = tz * k; i <= (tz + 1) * k; i++) for (let j = tx * k; j <= (tx + 1) * k; j++) {
        const v = i * W + j, x = P.getX(v), y = P.getY(v), z = P.getZ(v);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const g = new THREE.BufferGeometry();
      for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
      g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      const tm = new THREE.Mesh(g, tmat); tm.receiveShadow = true; tm.renderOrder = 1; tm.matrixAutoUpdate = false; tm.updateMatrix();
      this.terrain.add(tm);
    }
    this.scene.add(this.terrain);
  }

  buildWater() {
    // 바다: 카메라를 따라다니는 촘촘한(가운데) 격자 + 게르스트너 파도 5겹 + 물결 노멀맵 2겹 + 하늘 반사(프레넬) + 햇빛 반짝임 + 물마루 거품
    const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const cx = c.getContext('2d'); const img = cx.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i / N) * 420 - 210, z = (j / N) * 420 - 210, h = H(x, z), o = (j * N + i) * 4;
      const f = h < 0.1 && h > -1.1 ? (1 - Math.abs(h + 0.35) / 0.75) : 0;
      img.data[o] = Math.max(0, Math.min(255, f * 255)); img.data[o + 1] = Math.max(0, Math.min(255, -h / 8 * 255)); img.data[o + 3] = 255;
    }
    cx.putImageData(img, 0, 0); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace;
    const nrm = new THREE.TextureLoader().load('tex/waternormals.webp', t => { m.uniforms.hasN.value = 1; }); nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping; nrm.colorSpace = THREE.NoColorSpace; nrm.anisotropy = 4;
    const S = this.skyU;
    const u = { time: this.time.u, sunDir: S.sunDir, sunCol: S.sunCol, top: S.top, hor: S.hor, golden: S.golden, dayAmt: S.dayAmt, hasTex: S.hasTex, skyTex: S.skyTex, hdri: S.hdri, night: S.night, moonDir: S.moonDir,
      light: { value: 1 }, shore: { value: tex }, nrm: { value: nrm }, hasN: { value: 0 }, skyBake: { value: this.skyRT.texture } };
    const WAVES = `
      const int NW = 5;
      vec4 WV[5];   // dir.xy, wavelength, amplitude
      void initW(){ WV[0]=vec4(0.96,0.28,31.0,0.30); WV[1]=vec4(0.55,-0.83,18.0,0.17); WV[2]=vec4(-0.37,0.93,11.0,0.09); WV[3]=vec4(0.83,0.55,6.5,0.05); WV[4]=vec4(-0.89,-0.45,3.9,0.025); }
      float depthAmp(vec2 xz, out float dep, out float sw){
        vec2 uv=(xz+210.0)/420.0; dep = (uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) ? 1.0 : texture2D(shore, uv).g;
        sw=smoothstep(40.0,15.0,length(xz-vec2(-60.0,22.0)));
        return smoothstep(0.0,0.45,dep)*(1.0-sw);
      }`;
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), transparent: true, fog: true, depthWrite: false,
      vertexShader: `uniform float time; uniform sampler2D shore; varying vec3 vW; varying vec3 vN; varying float vCrest, vDep, vSw;
        ${WAVES}
        #include <fog_pars_vertex>
        void main(){ initW();
          vec4 w0=modelMatrix*vec4(position,1.0); vec2 p=w0.xz;
          float dep, sw; float am=depthAmp(p,dep,sw)*smoothstep(170.0,70.0,length(p-cameraPosition.xz));
          vec3 d=vec3(0.0); vec3 n=vec3(0.0,1.0,0.0); float cr=0.0;
          for(int i=0;i<NW;i++){
            vec2 D=normalize(WV[i].xy); float k=6.2832/WV[i].z, A=WV[i].w*am, c=sqrt(9.8/k), Q=0.75/(k*WV[i].w*5.0+1e-4);
            float f=k*(dot(D,p)-c*time*0.85), C=cos(f), Sn=sin(f);
            d.xz+=Q*A*D*C; d.y+=A*Sn;
            n.xz-=D*k*A*C; n.y-=Q*k*A*Sn; cr+=Sn*WV[i].w;
          }
          vec4 w=vec4(w0.xyz+d,1.0); vW=w.xyz; vN=normalize(n); vCrest=cr/0.4*am; vDep=dep; vSw=sw;
          vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float time, light, golden, dayAmt, hasTex, hdri, night, hasN; uniform vec3 sunDir, sunCol, top, hor, moonDir; uniform sampler2D shore, nrm, skyTex;
        varying vec3 vW; varying vec3 vN; varying float vCrest, vDep, vSw;
        #include <fog_pars_fragment>
        uniform sampler2D skyBake;
        vec3 sky(vec3 d){ float e=asin(clamp(d.y,-1.0,1.0)); return texture2D(skyBake, vec2(atan(d.z,d.x)*0.15915+0.5, sqrt(clamp((e+0.12)/1.6908,0.0,1.0)))).rgb; }
        void main(){
          float dist=length(cameraPosition-vW);
          vec3 n=normalize(vN);
          if(hasN>0.5){
            vec2 u1=vW.xz/11.0+vec2(time*0.021,time*0.013), u2=vW.xz/27.0-vec2(time*0.011,time*0.017), u3=vW.xz/3.3+vec2(-time*0.035,time*0.028);
            vec3 t=(texture2D(nrm,u1).xzy+texture2D(nrm,u2).xzy+texture2D(nrm,u3).xzy*0.6)*2.0-2.6;
            float s=mix(0.42,0.12,smoothstep(20.0,160.0,dist))*(1.0-vSw*0.7);
            n=normalize(n+vec3(t.x,0.0,t.z)*s);
          }
          vec3 v=normalize(cameraPosition-vW);
          float NV=max(dot(n,v),0.0); float F=0.02+0.98*pow(clamp(1.0-NV,0.0,1.0),5.0);
          vec3 r=reflect(-v,n); r.y=abs(r.y);
          vec3 refl=sky(r)*0.88;
          // 물빛: 얕은 곳은 옥빛, 깊은 곳은 짙은 남청색, 늪은 탁한 녹색
          vec3 shallow=vec3(0.05,0.56,0.55), deep=vec3(0.012,0.12,0.24), swamp=vec3(0.16,0.22,0.12);
          vec3 body=mix(shallow,deep,smoothstep(0.02,0.5,vDep)); body=mix(body,swamp,vSw);
          // 물마루를 빛이 통과하는 산란광 (해를 등지고 볼 때 파도 끝이 옥빛으로 빛남)
          float sss=clamp(vCrest,0.0,1.0)*(0.35+0.65*pow(max(dot(-v.xz,normalize(sunDir.xz+1e-4)),0.0),2.0))*(1.0-night);
          body+=vec3(0.05,0.32,0.28)*sss*0.9;
          body*=(0.35+0.65*light)*(0.55+0.45*max(sunDir.y,0.0)+night*0.0);
          vec3 c=mix(body,refl,F);
          // 햇빛: 날카로운 반짝임 + 넓은 윤슬
          float sd=max(dot(r,sunDir),0.0); float up=step(0.0,sunDir.y);
          c+=sunCol*(pow(sd,900.0)*9.0+pow(sd,90.0)*0.5+pow(sd,14.0)*golden*0.22)*up;
          float md=max(dot(r,moonDir),0.0); c+=vec3(0.55,0.68,1.0)*(pow(md,420.0)*4.0+pow(md,40.0)*0.22)*night;   // 달빛 길
          // 물마루 거품 + 물가 거품
          float fn=0.7, pat=0.0;
          if(hasN>0.5){ fn=texture2D(nrm,vW.xz/4.0+vec2(time*0.02,-time*0.012)).r; pat=smoothstep(0.52,0.7,fn)*smoothstep(0.42,0.66,texture2D(nrm,vW.xz/9.5-vec2(time*0.013,time*0.018)).g); }
          float foam=smoothstep(0.85,1.3,vCrest)*pat*smoothstep(0.1,0.4,vDep)*smoothstep(130.0,30.0,dist);
          float fo=texture2D(shore,(vW.xz+210.0)/420.0).r;
          float band=smoothstep(0.35,0.9,sin(fo*9.0-time*1.6)*0.5+0.5)*fo+smoothstep(0.75,1.0,fo)*0.8;
          foam=clamp(foam*0.8+band*(0.55+0.45*fn),0.0,1.0);
          c=mix(c,vec3(0.93,0.96,0.98)*(0.3+0.7*light),foam*0.75);
          c+=vec3(0.04,0.62,1.0)*(band*0.75+foam*0.5)*(0.4+0.8*fn)*night*(1.0-vSw)*smoothstep(90.0,20.0,dist);   // 밤바다: 부서지는 파도가 푸르게 빛난다
          float a=mix(0.38,0.97,smoothstep(0.0,0.3,vDep)); a=max(a,F); a=max(a,foam*0.9);
          gl_FragColor=vec4(c,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    Object.assign(m.uniforms, u);
    this.waterMat = m;
    // 가운데 촘촘, 바깥 성긴 격자 (반경 700m, 중앙 간격 ~0.8m)
    const SEG = this.q?.low ? 100 : this.q?.high ? 170 : 124, R = 700, pos = [], idx = [];
    const f = (t) => R * t * (0.12 + 0.88 * t * t);
    for (let j = 0; j <= SEG; j++) for (let i = 0; i <= SEG; i++) pos.push(f(i / SEG * 2 - 1), 0, f(j / SEG * 2 - 1));
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b2 = a + 1, c2 = a + SEG + 1, d2 = c2 + 1; idx.push(a, c2, b2, b2, c2, d2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.water = new THREE.Mesh(g, m); this.water.position.y = 0.0; this.water.renderOrder = 2; this.water.frustumCulled = false;
    this.scene.add(this.water);
  }
  // 게르스트너 파도 높이 (셰이더와 같은 식, 수평 밀림은 무시) — 카누가 파도를 탄다
  waveH(x, z) {
    const t = this.time.u.value, h = H(x, z), dep = Math.min(1, Math.max(0, -h / 8));
    const sw = Math.min(1, Math.max(0, (40 - Math.hypot(x + 60, z - 22)) / 25));
    const am = (dep <= 0 ? 0 : dep >= 0.45 ? 1 : (dep / 0.45) * (dep / 0.45) * (3 - 2 * dep / 0.45)) * (1 - sw);
    let y = 0;
    for (const [dx, dz, L, A] of WAVES_JS) { const k = 6.2832 / L, c = Math.sqrt(9.8 / k); y += A * am * Math.sin(k * (dx * x + dz * z - c * t * 0.85)); }
    return y;
  }


  // ---------- 식생과 자원
  buildVegetation() {
    const trunkGeo = new THREE.LatheGeometry([[0.46, 0], [0.33, 0.045], [0.265, 0.11], [0.22, 0.4], [0.15, 1]].map(a => new THREE.Vector2(a[0], a[1])), 9);
    { const p = trunkGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0.1) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 3 + 1) * 0.16 * (1 - y * 10); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } trunkGeo.computeVertexNormals(); }
    const pineGeo = makePine();
    const oakGeo = makeOak();
    const rockBase = new THREE.IcosahedronGeometry(1, 3); rockBase.deleteAttribute('normal'); rockBase.deleteAttribute('uv'); let rockGeo = jitter(mergeVertices(rockBase), 0.28, 5);
    rockGeo = mergeVertices(cubeUV(rockGeo, 0.55)); if (0) { const p = rockGeo.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) * 0.6 + p.getY(i) * 0.3, p.getZ(i) * 0.6 + p.getY(i) * 0.25); rockGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
    const smallRocks = [];
    for (let i = 0; i < 4; i++) { const g = jitter(new THREE.DodecahedronGeometry(0.32 + i * 0.05, 0), 0.25, i * 3); g.translate(Math.cos(i * 1.7) * 0.45, 0.18, Math.sin(i * 1.7) * 0.45); smallRocks.push(g); }
    const stoneGeo = makeStonePile();
    const bushGeo = makeBush();
    const berries = [];
    for (let i = 0; i < 9; i++) { const a = i * 2.4, y = 0.35 + (i % 3) * 0.25; const g = new THREE.SphereGeometry(0.11, 6, 5); g.translate(Math.cos(a) * 0.78, y, Math.sin(a) * 0.78); berries.push(g); }
    const berryGeo = makeBerries();
    const herbParts = [];
    for (let i = 0; i < 6; i++) { const g = new THREE.ConeGeometry(0.07, 0.65, 4); g.translate(0, 0.32, 0); g.rotateZ(Math.cos(i * 1.1) * 0.5); g.rotateY(i * 1.05); herbParts.push(g); }
    const fl = new THREE.SphereGeometry(0.1, 6, 5); fl.translate(0, 0.72, 0); herbParts.push(fl);
    const herbGeo = mergeGeometries(herbParts.map(g => g.index ? g.toNonIndexed() : g));

    const fiberParts = [];
    for (let i = 0; i < 7; i++) { const g = new THREE.ConeGeometry(0.05, 1.3 + (i % 3) * 0.25, 3); g.translate(0, 0.65, 0); g.rotateZ(Math.cos(i * 1.3) * 0.35); g.rotateY(i * 0.9); fiberParts.push(g.index ? g.toNonIndexed() : g); }
    const fiberGeo = makeFiber();
    const obsGeo = mergeGeometries([[0, 0, 0, 2.3, 0.42], [0.45, 0.1, 0.5, 1.5, 0.32], [-0.42, 0.25, 0.6, 1.3, 0.3], [0.1, -0.45, 0.55, 1.1, 0.28], [-0.2, 0.5, 0.7, 0.9, 0.24]].map(([x, z, t, h, q], i) => {   // 비스듬히 솟은 유리질 결정 다발
      const a = new THREE.CylinderGeometry(q * 0.72, q, h * 0.72, 5), b = new THREE.ConeGeometry(q * 0.72, h * 0.28, 5); a.translate(0, h * 0.36, 0); b.translate(0, h * 0.86, 0);
      const g = mergeGeometries([a.toNonIndexed(), b.toNonIndexed()]); g.rotateY(i * 1.3); const d = Math.atan2(z, x); if (i) { g.rotateZ(-t * Math.cos(d)); g.rotateX(t * Math.sin(d)); } g.translate(x, -0.15, z); return g; }));
    const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.9 }, o));
    const leaf = (o) => { const p = Object.assign({}, o); delete p.roughness; const m = new THREE.MeshLambertMaterial(p); m.color.multiplyScalar(1.12); if (o.map && !o.keep) { m.color.r *= 1.16; m.color.b *= 0.72; } return m; };
    const solid = (o) => { if (!this.q.lite) return std(o); const p = Object.assign({}, o); delete p.roughnessMap; delete p.roughness; const m = new THREE.MeshLambertMaterial(p); m.color.multiplyScalar(1.15); return m; };   // 균형·성능: 나무줄기·바위는 가벼운 재질
    const counts = { tree: 1150, rock: 420, stone: 120, bush: 80, herb: 50, fiber: 100, obs: 16 };
    this.im = {
      trunk: new THREE.InstancedMesh(trunkGeo, this.tex.bark ? solid({ color: 0xe0c4a4, map: this.tex.bark.d, normalMap: this.tex.bark.n, roughnessMap: this.tex.bark.r }) : std({ color: 0x6b4a2e }), counts.tree),
      pine: new THREE.InstancedMesh(pineGeo, leaf({ color: 0xffffff, map: needleTex(), alphaTest: 0.42, alphaToCoverage: !this.q.low, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 }), counts.tree),
      oak: new THREE.InstancedMesh(oakGeo, leaf({ color: 0xffffff, map: leafTex(), alphaTest: 0.42, alphaToCoverage: !this.q.low, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8 }), counts.tree),
      rock: new THREE.InstancedMesh(rockGeo, (this.tex.rock || this.tex.stone) ? solid({ color: 0xffffff, map: (this.tex.rock || this.tex.stone).d, normalMap: (this.tex.rock || this.tex.stone).n, roughnessMap: (this.tex.rock || this.tex.stone).r }) : std({ color: 0xffffff, flatShading: true }), counts.rock),
      stone: new THREE.InstancedMesh(stoneGeo, (this.tex.rock || this.tex.stone) ? solid({ color: 0xe8e2d8, map: (this.tex.rock || this.tex.stone).d, normalMap: (this.tex.rock || this.tex.stone).n, roughnessMap: (this.tex.rock || this.tex.stone).r }) : std({ color: 0xb8b2a6 }), counts.stone),
      bush: new THREE.InstancedMesh(bushGeo, leaf({ color: 0xa8b48c, map: bushTex(), alphaTest: 0.42, alphaToCoverage: !this.q.low, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78 }), counts.bush),
      berry: new THREE.InstancedMesh(berryGeo, std({ color: 0xffffff, roughness: 0.2, emissive: 0x2a0008, envMapIntensity: 1.0 }), counts.bush),
      fiber: new THREE.InstancedMesh(fiberGeo, std({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: 0.82 }), counts.fiber),
      obs: new THREE.InstancedMesh(obsGeo, std({ color: 0x1a1424, roughness: 0.15, metalness: 0.3, flatShading: true, emissive: 0x2a0a40, emissiveIntensity: 0.5 }), counts.obs),
      herb: new THREE.InstancedMesh(herbGeo, std({ color: 0x9be05a, emissive: 0x3d7a10, emissiveIntensity: 0.8 }), counts.herb),
    };
    { // 줄기도 카메라 바로 앞이면 디더링으로 비움
      const tm = this.im.trunk.material;
      tm.onBeforeCompile = (sh) => camFadeFrag(sh, '0.8', '2.6');
      tm.customProgramCacheKey = () => 'trunk-fade';
    }
    rockCap(this.im.rock.material);
    for (const k in this.im) { const m = this.im[k]; m.count = 0; m.castShadow = k !== 'herb' && k !== 'berry'; m.receiveShadow = true; this.scene.add(m); }
    this.im.oak.castShadow = this.im.pine.castShadow = true;
    if (this.q.low) this.im.fiber.castShadow = false;
    for (const k of ['pine', 'oak', 'bush', 'rock', 'stone', 'herb']) this.im[k].material.envMapIntensity = 0.35; this.im.berry.material.envMapIntensity = 0.8;
    windify(this.im.pine.material, this.time.u, 0.05, true); windify(this.im.oak.material, this.time.u, 0.06, true);
    smallWind(this.im.fiber.material, this.time.u, 0.07, 'fiber'); smallWind(this.im.bush.material, this.time.u, 0.025, 'bush');
    vertexLit(this.im.pine.material); vertexLit(this.im.oak.material); vertexLit(this.im.bush.material);

    const col = new THREE.Color();
    const place = (n, pred, minR) => {
      const out = []; let tries = 0;
      while (out.length < n && tries < n * 60) {
        tries++;
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (ISLAND_R - 12);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!pred(x, z, zoneAt(x, z), H(x, z))) continue;
        if (Math.hypot(x - 20, z - 176) < 12 || Math.hypot(x - 70, z - 22) < 9) continue;
        let ok = true;
        this.grid.near(x, z, o => { if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + minR) ** 2) ok = false; });
        if (!ok) continue;
        out.push({ x, z });
        this.grid.add({ x, z, r: minR * 0.5, tmp: true });
      }
      return out;
    };
    // 나무
    const treeDensity = { forest: 1, meadow: 0.12, hills: 0.16, swamp: 0.28, camp: 0, snow: 0.45, volcano: 0, beach: 0.05, canyon: 0.04 };
    const trees = place(counts.tree, (x, z, zn, h) => h > 0.5 && Math.hypot(x, z) > 18 && Math.hypot(x - 70, z - 22) > 10 && Math.hypot(x - 10, z + 88) > 9 && rnd() < treeDensity[zn], 2.4);
    this.trees = [];
    for (const t of trees) {
      const zn = zoneAt(t.x, t.z);
      const kind = zn === 'forest' || zn === 'hills' || zn === 'snow' || (zn === 'meadow' && rnd() < 0.3) ? 'pine' : 'oak';
      const s = 0.85 + rnd() * 0.6, h = H(t.x, t.z) - 0.1;
      const node = { type: 'tree', x: t.x, z: t.z, y: h, kind, s, rot: rnd() * 6.28, charges: 4, max: 4, timer: 0, regrow: 100, r: 0.55 * s, idx: this.im.trunk.count, fidx: this.im[kind].count };
      this.im.trunk.count++; this.im[kind].count++;
      const fc = zn === 'snow' ? col.setRGB(1, 1, 2.5) : kind === 'pine' ? col.setHSL(0.3 + rnd() * 0.06, 0.25, 0.8 + rnd() * 0.14) : col.setHSL(0.18 + rnd() * 0.1, 0.45, zn === 'swamp' ? 0.62 : 0.78 + rnd() * 0.16);
      this.im[kind].setColorAt(node.fidx, fc);
      this.setTree(node, true);
      this.nodes.push(node); this.nodeGrid.add(node); this.trees.push(node);
      this.grid.add({ x: t.x, z: t.z, r: 0.45 * s, node });
    }
    // 바위 (장식 + 장애물)
    const rockDensity = { forest: 0.2, meadow: 0.15, hills: 1, swamp: 0.15, camp: 0, snow: 0.6, volcano: 0.8, beach: 0.1, canyon: 1 };
    const rocks = place(counts.rock, (x, z, zn, h) => h > -0.3 && Math.hypot(x, z) > 20 && Math.hypot(x - 70, z - 22) > 10 && Math.hypot(x - 10, z + 88) > 9 && rnd() < rockDensity[zn], 2);
    for (const r of rocks) {
      const s = 0.6 + rnd() * rnd() * 2.2, i = this.im.rock.count++;
      E.set(rnd() * 3, rnd() * 6, rnd() * 3); Q.setFromEuler(E);
      M4.compose(V.set(r.x, H(r.x, r.z) + s * 0.25, r.z), Q, S.set(s * (0.9 + rnd() * 0.5), s * (0.6 + rnd() * 0.5), s * (0.9 + rnd() * 0.5)));
      this.im.rock.setMatrixAt(i, M4);
      { const rz = zoneAt(r.x, r.z), hu = rz === 'snow' ? 0.6 : rz === 'canyon' || rz === 'beach' || rz === 'volcano' ? 0.07 : 0.33, a = rnd(), b = rnd(), c = rnd(); this.im.rock.setColorAt(i, col.setHSL(hu, 0.07 + a * 0.05, (rz === 'volcano' ? 0.4 : 0.62) + b * 0.16)); (this.rockPts ||= []).push({ x: r.x, z: r.z, s }); }
      this.grid.add({ x: r.x, z: r.z, r: s * 0.95 });
    }
    // 돌 무더기 (채집)
    const stoneDensity = { forest: 0.35, meadow: 0.35, hills: 1, swamp: 0.15, camp: 0, snow: 0.4, volcano: 0.3, beach: 0.2, canyon: 0.8 };
    const stones = place(counts.stone, (x, z, zn, h) => h > 0.2 && Math.hypot(x, z) > 20 && rnd() < stoneDensity[zn], 3);
    // 캠프 근처 보장 배치
    stones.unshift({ x: 22, z: 6 }, { x: -8, z: 23 }, { x: 14, z: -21 });
    for (const st of stones.slice(0, counts.stone)) {
      const node = { type: 'stone', x: st.x, z: st.z, y: H(st.x, st.z), charges: 3, max: 3, timer: 0, regrow: 90, r: 0.8, idx: this.im.stone.count++, rot: rnd() * 6 };
      this.setStone(node, true); this.nodes.push(node); this.nodeGrid.add(node);
    }
    // 열매 덤불
    const bushDensity = { forest: 0.3, meadow: 1, hills: 0.2, swamp: 0.3, camp: 0, snow: 0.05, volcano: 0, beach: 0.2, canyon: 0 };
    const bushes = place(counts.bush, (x, z, zn, h) => h > 0.3 && Math.hypot(x, z) > 18 && rnd() < bushDensity[zn], 3);
    bushes.unshift({ x: -15, z: 16 }, { x: 18, z: 17 });
    for (const b of bushes.slice(0, counts.bush)) {
      const i = this.im.bush.count++; this.im.berry.count++;
      const node = { type: 'berry', x: b.x, z: b.z, y: H(b.x, b.z), charges: 1, max: 1, timer: 0, regrow: 55, r: 0.9, idx: i };
      this.im.bush.setColorAt(i, col.setHSL(0.15 + rnd() * 0.07, 0.3, 0.6 + rnd() * 0.12)); this.im.berry.setColorAt(i, col.setHSL(0.975 + rnd() * 0.03, 0.85, 0.24 + rnd() * 0.08));
      M4.compose(V.set(b.x, node.y, b.z), Q.setFromAxisAngle(UP, rnd() * 6), S.setScalar(0.9 + rnd() * 0.4));
      node.mat = M4.clone();
      this.im.bush.setMatrixAt(i, M4);
      this.setBerry(node, true); this.nodes.push(node); this.nodeGrid.add(node);
    }
    // 약초 (늪과 숲 가장자리)
    const herbDensity = { forest: 0.45, meadow: 0.12, hills: 0.12, swamp: 1, camp: 0, snow: 0.1, volcano: 0, beach: 0, canyon: 0 };
    const herbs = place(counts.herb, (x, z, zn, h) => h > 0.15 && Math.hypot(x, z) > 25 && rnd() < herbDensity[zn], 4);
    for (const hb of herbs) {
      const node = { type: 'herb', x: hb.x, z: hb.z, y: H(hb.x, hb.z), charges: 1, max: 1, timer: 0, regrow: 75, r: 0.6, idx: this.im.herb.count++, rot: rnd() * 6 };
      this.setHerb(node, true); this.nodes.push(node); this.nodeGrid.add(node);
    }
    // 섬유 풀숲
    const fiberDensity = { forest: 0.25, meadow: 1, hills: 0.1, swamp: 0.8, camp: 0, snow: 0, volcano: 0, beach: 0.5, canyon: 0 };
    const fibers = place(counts.fiber, (x, z, zn, h) => h > 0.1 && Math.hypot(x, z) > 14 && rnd() < fiberDensity[zn], 3);
    fibers.unshift({ x: 12, z: 14 }, { x: -18, z: -6 }, { x: 6, z: -17 });
    for (const f of fibers.slice(0, counts.fiber)) {
      const node = { type: 'fiber', x: f.x, z: f.z, y: H(f.x, f.z), charges: 1, max: 1, timer: 0, regrow: 45, r: 0.6, idx: this.im.fiber.count++, rot: rnd() * 6 };
      this.im.fiber.setColorAt(node.idx, col.setHSL(0.15 + rnd() * 0.06, 0.25, 0.82 + rnd() * 0.12));
      this.setFiber(node, true); this.nodes.push(node); this.nodeGrid.add(node);
    }
    // 흑요석 (동쪽 언덕 깊은 곳)
    for (let i = 0; i < counts.obs; i++) {
      const a = i * 2.4 + rnd(), r = 13 + rnd() * 16, x = VOLC.x + Math.cos(a) * r, z = VOLC.z + Math.sin(a) * r;
      const node = { type: 'obsidian', x, z, y: H(x, z), charges: 2, max: 2, timer: 0, regrow: 160, r: 0.9, tier: 2, idx: this.im.obs.count++, rot: rnd() * 6 };
      this.setObs(node, true); this.nodes.push(node); this.nodeGrid.add(node);
    }
    // ---- 광석·점토·버섯·둥지 (범용 노드)
    const oreRockGeo = makeOreRock();
    const gems = []; for (let i = 0; i < 6; i++) { const g = new THREE.OctahedronGeometry(0.22 + (i % 3) * 0.06, 0); g.scale(0.7, 1.6, 0.7); const a = i * 1.05; g.rotateZ(Math.cos(a) * 0.5); g.translate(Math.cos(a) * 0.62, 0.55 + (i % 2) * 0.2, Math.sin(a) * 0.62); gems.push(g.index ? g.toNonIndexed() : g); }
    const gemGeo = makeNuggets();
    const clayGeo = jitter(new THREE.SphereGeometry(0.8, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), 0.2, 31); clayGeo.scale(1.3, 0.5, 1.1); if (this.tex.rock) { const q = cubeUV(clayGeo, 0.7); clayGeo.copy(q); clayGeo.setIndex(null); } clayGeo.computeVertexNormals();
    const mushParts = []; for (let i = 0; i < 4; i++) { const st = new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6); st.translate(Math.cos(i * 1.6) * 0.3, 0.15, Math.sin(i * 1.6) * 0.3); const cap = new THREE.SphereGeometry(0.17, 8, 5, 0, 6.3, 0, 1.6); cap.translate(Math.cos(i * 1.6) * 0.3, 0.3, Math.sin(i * 1.6) * 0.3); mushParts.push(st.toNonIndexed(), cap.toNonIndexed()); }
    const mushGeo = mergeGeometries(mushParts.map(g => { g.deleteAttribute('uv'); return g; }));
    const nestGeo = new THREE.TorusGeometry(0.45, 0.18, 6, 12); nestGeo.rotateX(Math.PI / 2); nestGeo.translate(0, 0.15, 0);
    const GEN = {
      copper: { n: 45, geo: 'ore', col: 0xe07a35, zones: { hills: 1, canyon: 1, forest: 0.08 }, tier: 1, regrow: 200, charges: 3 },
      tin: { n: 46, geo: 'ore', col: 0xe8eef2, zones: { hills: 0.9, canyon: 1, snow: 0.3, forest: 0.05 }, tier: 1, regrow: 200, charges: 3 },
      coal: { n: 55, geo: 'ore', col: 0x141414, zones: { hills: 0.6, canyon: 1, snow: 0.5, volcano: 0.6 }, tier: 1, regrow: 180, charges: 3 },
      iron: { n: 50, geo: 'ore', col: 0xc8643a, zones: { snow: 1, volcano: 1, canyon: 0.35 }, tier: 2, regrow: 240, charges: 3 },
      clay: { n: 36, geo: 'clay', zones: { swamp: 1, beach: 0.6, meadow: 0.08 }, tier: 0, regrow: 120, charges: 2, minH: -0.2, maxH: 1.6 },
      mushroom: { n: 60, geo: 'mush', zones: { forest: 1, swamp: 0.6, snow: 0.15 }, tier: 0, regrow: 90, charges: 1 },
      nest: { n: 36, geo: 'nest', zones: { forest: 0.6, meadow: 0.5, hills: 0.4, beach: 0.6, snow: 0.3 }, tier: 0, regrow: 150, charges: 1 },
    };
    this.im.oreRock = new THREE.InstancedMesh(oreRockGeo, (this.tex.rock || this.tex.stone) ? std({ color: 0xffffff, map: (this.tex.rock || this.tex.stone).d, normalMap: (this.tex.rock || this.tex.stone).n, roughnessMap: (this.tex.rock || this.tex.stone).r }) : std({ color: 0xffffff }), 200);
    this.im.oreRock.geometry.setAttribute('aOre', new THREE.InstancedBufferAttribute(new Float32Array(200 * 3), 3)); oreVeins(this.im.oreRock.material);
    this.im.oreGem = new THREE.InstancedMesh(gemGeo, std({ color: 0xffffff, roughness: 0.3, metalness: 0.6, flatShading: true, emissive: 0x201810, envMapIntensity: 1.4 }), 200);
    { const p = clayGeo.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = fbm(x * 2.4 + 7, z * 2.4), cr = Math.abs(fbm(x * 5, z * 5 + y * 4)) < 0.07 ? 0.5 : 1; p.setXYZ(i, x * (1 + n * 0.3), y * (1 + n * 0.5), z * (1 + n * 0.3)); const k = (0.62 + y * 0.6 + n * 0.25) * cr; c[i * 3] = k; c[i * 3 + 1] = k * 0.95; c[i * 3 + 2] = k * 0.92; } clayGeo.setAttribute('color', new THREE.BufferAttribute(c, 3)); clayGeo.computeVertexNormals(); }
    this.im.clay = new THREE.InstancedMesh(clayGeo, std(this.tex.rock ? { color: 0xd89878, map: this.tex.rock.d, normalMap: this.tex.rock.n, roughness: 0.9, vertexColors: true } : { color: 0x9a6248, roughness: 0.95, vertexColors: true, flatShading: true }), 40);
    this.im.mush = new THREE.InstancedMesh(mushGeo, std({ color: 0xd04a30, roughness: 0.6, emissive: 0x200800 }), 60);
    this.im.nest = new THREE.InstancedMesh(nestGeo, std({ color: 0x8a6a40, roughness: 1 }), 40);
    for (const k of ['oreRock', 'oreGem', 'clay', 'mush', 'nest']) { const m = this.im[k]; m.count = 0; m.castShadow = k !== 'mush'; m.receiveShadow = true; this.scene.add(m); }
    for (const type in GEN) {
      const D = GEN[type];
      const pts = place(D.n, (x, z, zn, h) => h > (D.minH ?? 0.3) && h < (D.maxH ?? 99) && Math.hypot(x, z) > 22 && rnd() < (D.zones[zn] || 0), 4);
      for (const p of pts) {
        const node = { type, x: p.x, z: p.z, y: H(p.x, p.z), charges: D.charges, max: D.charges, timer: 0, regrow: D.regrow, r: D.geo === 'ore' ? 1.0 : 0.6, tier: D.tier, rot: rnd() * 6, gen: D.geo, s: 0.8 + rnd() * 0.5 };
        if (D.geo === 'ore') { node.idx = this.im.oreRock.count++; node.idx2 = this.im.oreGem.count++; this.im.oreRock.setColorAt(node.idx, col.setHSL(0.07, 0.03, 0.62 + rnd() * 0.12)); this.im.oreGem.setColorAt(node.idx2, col.set(D.col)); this.im.oreRock.geometry.attributes.aOre.setXYZ(node.idx, col.r, col.g, col.b); this.grid.add({ x: p.x, z: p.z, r: 0.7, node }); }
        else node.idx = this.im[D.geo].count++;
        this.setGen(node, true); this.nodes.push(node); this.nodeGrid.add(node);
      }
    }
    for (const k in this.im) { this.im[k].instanceMatrix.needsUpdate = true; if (this.im[k].instanceColor) this.im[k].instanceColor.needsUpdate = true; this.im[k].computeBoundingSphere(); }
    this.bakeGround();
    this.cullers = []; InstCuller.proxy = !!this.q.lite; let shadowGeo;
    const FAR = { trunk: 400, pine: 400, oak: 400, rock: 400, oreRock: 160, oreGem: 120, stone: 120, bush: 140, berry: 90, herb: 90, fiber: 90, obs: 160, clay: 90, mush: 70, nest: 90 };
    for (const k in this.im) {
      const im = this.im[k]; let lod = null; shadowGeo = null;
      if (k === 'pine' || k === 'oak') {
        const lm = im.material.clone(); lm.onBeforeCompile = im.material.onBeforeCompile; lm.customProgramCacheKey = im.material.customProgramCacheKey; lm.side = THREE.FrontSide; VLIT.mats.push(lm);   // 중간 거리 나무는 앞면만 (뒷면까지 칠하던 잎 픽셀이 절반으로)
        lod = new THREE.InstancedMesh(k === 'pine' ? lodPine() : lodOak(), lm, im.count); lod.count = 0;
        if (im.instanceColor) lod.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3), 3);
        this.scene.add(lod);
      }
      let lod2 = null;
      if (k === 'rock') {   // 먼 바위: 같은 모양을 성긴 구로 (320 → 80 삼각형)
        const rb = new THREE.IcosahedronGeometry(1, 1); rb.deleteAttribute('normal'); rb.deleteAttribute('uv'); const rg = jitter(mergeVertices(rb), 0.28, 5);
        const p = rg.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push(p.getX(i) * 0.6 + p.getY(i) * 0.3, p.getZ(i) * 0.6 + p.getY(i) * 0.25); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        lod = new THREE.InstancedMesh(mergeVertices(cubeUV(rg, 0.55)), im.material, im.count); lod.count = 0;
        if (im.instanceColor) lod.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3), 3);
        this.scene.add(lod); shadowGeo = rg;
      } else if (lod) {
        const bg = blobTree(k, im.geometry); shadowGeo = shadeTree(k); if (this.q.lite) im.receiveShadow = false;
        lod2 = new THREE.InstancedMesh(bg, farLeafMat(k), im.count); lod2.count = 0;
        if (im.instanceColor) lod2.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3), 3);
        this.scene.add(lod2);
      }
      if (k === 'bush') { shadowGeo = new THREE.IcosahedronGeometry(0.62, 0); shadowGeo.translate(0, 0.5, 0); } else if (k === 'stone') { shadowGeo = new THREE.IcosahedronGeometry(0.42, 0); shadowGeo.translate(0, 0.12, 0); }
      if (this.q.lite && k === 'fiber') im.castShadow = false;
      this.cullers.push(new InstCuller(im, { far: FAR[k] || 200, lod, lodDist: 60, lod2, lod2Dist: 110, shadowGeo }));
    }
    // 임시 배치 마커 제거
    for (const [, arr] of this.grid.map) for (let i = arr.length - 1; i >= 0; i--) if (arr[i].tmp) arr.splice(i, 1);

    // 갈대 (늪)
    const reedGeo = new THREE.CylinderGeometry(0.025, 0.04, 1.6, 4); reedGeo.translate(0, 0.8, 0);
    const reeds = new THREE.InstancedMesh(reedGeo, std({ color: 0x8a8a3a }), 500); let rc = 0;
    for (let i = 0; i < 4000 && rc < 500; i++) {
      const a = rnd() * 6.28, r = rnd() * 40, x = -62 + Math.cos(a) * r, z = 24 + Math.sin(a) * r, h = H(x, z);
      if (h > -0.6 && h < 0.5) { M4.compose(V.set(x, h - 0.1, z), Q.setFromEuler(E.set((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3)), S.set(1, 0.7 + rnd() * 0.8, 1)); reeds.setMatrixAt(rc++, M4); }
    }
    reeds.count = rc; this.scene.add(reeds);
  }
  // 땅 지도 굽기: 나무·바위·덤불 자리에 부드러운 그늘과 낙엽을 찍는다 (실행 중 비용은 텍스처 한 번)
  bakeGround() {
    const D = this.gmapD, k = GMN / 420, ao = new Float32Array(GMN * GMN).fill(1), li = new Float32Array(GMN * GMN);
    const stamp = (x, z, rad, dark, lit) => {
      const cx = (x + 210) * k - 0.5, cz = (z + 210) * k - 0.5, R = rad * k * 1.6, i0 = Math.max(0, Math.ceil(cx - R)), i1 = Math.min(GMN - 1, Math.floor(cx + R)), j0 = Math.max(0, Math.ceil(cz - R)), j1 = Math.min(GMN - 1, Math.floor(cz + R));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = Math.hypot(i - cx, j - cz) / R; if (q >= 1) continue; const f = (1 - q * q) ** 2, o = j * GMN + i; ao[o] *= 1 - dark * f; if (lit) li[o] = Math.max(li[o], lit * f); }
    };
    for (const t of this.trees) stamp(t.x, t.z, (t.kind === 'pine' ? 2.0 : 2.3) * t.s, t.kind === 'pine' ? 0.62 : 0.5, t.kind === 'pine' ? 0.8 : 0.6);
    for (const q of this.rockPts || []) stamp(q.x, q.z, q.s * 1.45, 0.62, 0);
    for (const n of this.nodes) if (n.type !== 'tree') stamp(n.x, n.z, n.type === 'berry' ? 1.3 : 0.95, n.type === 'berry' ? 0.6 : 0.4, 0);
    for (let j = 0; j < GMN; j++) for (let i = 0; i < GMN; i++) {
      const o = j * GMN + i, x = (i + 0.5) / k - 210, z = (j + 0.5) / k - 210;
      D[o * 4] = ao[o] * 255; D[o * 4 + 1] = macro(x, z) * 255; D[o * 4 + 2] = li[o] * clamp(0.7 + 0.6 * fbm(x * 0.7, z * 0.7), 0, 1) * 255;
    }
    for (let i = 0; i < GMN; i++) for (const o of [i, (GMN - 1) * GMN + i, i * GMN, i * GMN + GMN - 1]) { D[o * 4] = 255; D[o * 4 + 1] = 128; D[o * 4 + 2] = 0; }
    this.gmap.needsUpdate = true;
  }
  setTree(n, alive) {
    const h = n.y;
    if (alive) {
      M4.compose(V.set(n.x, h, n.z), Q.setFromAxisAngle(UP, n.rot), S.set(n.s, n.s * (n.kind === 'pine' ? 4.2 : 3.4), n.s));
      this.im.trunk.setMatrixAt(n.idx, M4);
      M4.compose(V.set(n.x, h, n.z), Q, S.setScalar(n.s));
      this.im[n.kind].setMatrixAt(n.fidx, M4);
    } else {
      M4.compose(V.set(n.x, h, n.z), Q.setFromAxisAngle(UP, n.rot), S.set(n.s * 1.1, 0.35, n.s * 1.1));
      this.im.trunk.setMatrixAt(n.idx, M4);
      this.im[n.kind].setMatrixAt(n.fidx, ZERO);
    }
    this.im.trunk.instanceMatrix.needsUpdate = true; this.im[n.kind].instanceMatrix.needsUpdate = true;
  }
  setStone(n, alive) {
    const s = alive ? 0.7 + n.charges / n.max * 0.6 : 0;
    M4.compose(V.set(n.x, n.y, n.z), Q.setFromAxisAngle(UP, n.rot), S.setScalar(s));
    this.im.stone.setMatrixAt(n.idx, alive ? M4 : ZERO); this.im.stone.instanceMatrix.needsUpdate = true;
  }
  setBerry(n, alive) { this.im.berry.setMatrixAt(n.idx, alive ? n.mat : ZERO); this.im.berry.instanceMatrix.needsUpdate = true; }
  setHerb(n, alive) {
    M4.compose(V.set(n.x, n.y, n.z), Q.setFromAxisAngle(UP, n.rot), S.setScalar(1.2));
    this.im.herb.setMatrixAt(n.idx, alive ? M4 : ZERO); this.im.herb.instanceMatrix.needsUpdate = true;
  }
  setGen(n, alive) {
    if (n.show) { n.show(alive && n.charges > 0); return; }   // 심연 자원
    const sc = n.s * (n.gen === 'ore' ? 0.6 + 0.4 * n.charges / n.max : 1);
    M4.compose(V.set(n.x, n.y - 0.05, n.z), Q.setFromAxisAngle(UP, n.rot), S.setScalar(sc));
    const show = alive && n.charges > 0;
    if (n.gen === 'ore') { this.im.oreRock.setMatrixAt(n.idx, show ? M4 : ZERO); this.im.oreGem.setMatrixAt(n.idx2, show ? M4 : ZERO); this.im.oreRock.instanceMatrix.needsUpdate = this.im.oreGem.instanceMatrix.needsUpdate = true; }
    else { this.im[n.gen].setMatrixAt(n.idx, show ? M4 : ZERO); this.im[n.gen].instanceMatrix.needsUpdate = true; }
  }
  setFiber(n, alive) {
    M4.compose(V.set(n.x, n.y, n.z), Q.setFromAxisAngle(UP, n.rot), S.setScalar(1));
    this.im.fiber.setMatrixAt(n.idx, alive ? M4 : ZERO); this.im.fiber.instanceMatrix.needsUpdate = true;
  }
  setObs(n, alive) {
    M4.compose(V.set(n.x, n.y, n.z), Q.setFromAxisAngle(UP, n.rot), S.setScalar(0.7 + n.charges * 0.3));
    this.im.obs.setMatrixAt(n.idx, alive && n.charges > 0 ? M4 : ZERO); this.im.obs.instanceMatrix.needsUpdate = true;
  }
  shakeTree(n, t) {
    if (n.type !== 'tree' || n.charges <= 0) return;
    const w = Math.sin(t * 40) * 0.06 * Math.max(0, 1 - t * 3);
    M4.compose(V.set(n.x, n.y, n.z), Q.setFromEuler(E.set(w, n.rot, w)), S.setScalar(n.s));
    this.im[n.kind].setMatrixAt(n.fidx, M4); this.im[n.kind].instanceMatrix.needsUpdate = true;
  }
  // 노드 채집 처리 → 남은 횟수 0이면 숨김
  harvest(n) {
    n.charges--;
    if (n.type === 'tree') { if (n.charges <= 0) { this.setTree(n, false); n.timer = n.regrow; } }
    else if (n.type === 'stone') { this.setStone(n, n.charges > 0); if (n.charges <= 0) n.timer = n.regrow; }
    else if (n.type === 'berry') { this.setBerry(n, false); n.timer = n.regrow; }
    else if (n.type === 'herb') { this.setHerb(n, false); n.timer = n.regrow; }
    else if (n.type === 'fiber') { this.setFiber(n, false); n.timer = n.regrow; }
    else if (n.type === 'obsidian') { this.setObs(n, n.charges > 0); if (n.charges <= 0) n.timer = n.regrow; }
    else if (n.gen) { this.setGen(n, n.charges > 0); if (n.charges <= 0) n.timer = n.regrow; }
  }
  updateNodes(dt) {
    for (const n of this.nodes) {
      if (n.charges > 0) continue;
      n.timer -= dt;
      if (n.timer <= 0) {
        n.charges = n.max;
        if (n.type === 'tree') this.setTree(n, true);
        else if (n.type === 'stone') this.setStone(n, true);
        else if (n.type === 'berry') this.setBerry(n, true);
        else if (n.type === 'fiber') this.setFiber(n, true);
        else if (n.type === 'obsidian') this.setObs(n, true);
        else if (n.gen) this.setGen(n, true);
        else this.setHerb(n, true);
      }
    }
  }
  nearestNode(x, z, maxD) {
    let best = null, bd = maxD * maxD;
    this.nodeGrid.near(x, z, n => {
      if (n.charges <= 0) return;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2 - n.r * n.r;
      if (d < bd) { bd = d; best = n; }
    });
    return best;
  }
  // 원형 장애물 밀어내기
  collide(p, r) {
    this.grid.near(p.x, p.z, o => {
      if (o.node && o.node.charges <= 0) return;
      const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz, rr = r + o.r;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), k = (rr - d) / d; p.x += dx * k; p.z += dz * k; }
    });
    if (p.x > 700) { const ax = p.x - AB.x, az = p.z - AB.z, ad = Math.hypot(ax, az); if (ad > AB.R - 5) { const k = (AB.R - 5) / ad; p.x = AB.x + ax * k; p.z = AB.z + az * k; } return; }
    const rd = Math.hypot(p.x, p.z);
    if (rd > ISLAND_R - 6) { const k = (ISLAND_R - 6) / rd; p.x *= k; p.z *= k; }
  }

  // ---------- 캠프
  buildCamp() {
    const camp = new THREE.Group(); const y0 = H(0, 0);
    camp.position.set(0, y0, 0); this.scene.add(camp); this.camp = camp;
    const logM = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 });
    // 가죽 천막
    const hideM = new THREE.MeshStandardMaterial({ color: 0x9a7650, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.8, 7, 1, true), hideM); tent.position.set(-4.2, 1.4, -2.6); tent.castShadow = true; camp.add(tent);
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.6, 4), logM); p.position.set(-4.2 + Math.cos(i * 1.6) * 0.3, 1.7, -2.6 + Math.sin(i * 1.6) * 0.3); p.rotation.set(Math.cos(i * 1.6) * 0.25, 0, Math.sin(i * 1.6) * 0.25); camp.add(p); }
    // 통나무 의자
    for (const [x, z, r] of [[2.6, 1.4, 0.4], [-1.2, 2.9, -0.9], [1.8, -2.4, 1.2]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.8, 8), logM); m.rotation.set(0, r, Math.PI / 2); m.position.set(x, 0.28, z); m.castShadow = true; camp.add(m); }
    // 고기 건조대
    const rack = new THREE.Group(); rack.position.set(3.8, 0, -2.2); camp.add(rack);
    for (const x of [-0.8, 0.8]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 5), logM); p.position.set(x, 0.9, 0); rack.add(p); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 5), logM); bar.rotation.z = Math.PI / 2; bar.position.y = 1.7; rack.add(bar);
    // 토템 표식 (멀리서도 보이는 귀환 표시)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 6), logM); pole.position.set(-2.6, 3.5, 3.2); pole.castShadow = true; camp.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0, 6, 2), new THREE.MeshStandardMaterial({ color: 0xd8642a, side: THREE.DoubleSide, roughness: 1, emissive: 0x3a1000 }));
    flag.position.set(-1.8, 6.3, 3.2); camp.add(flag); this.flag = flag;
    this.campObstacles = [{ x: -4.2, z: -2.6, r: 1.6 }, { x: -2.6, z: 3.2, r: 0.3 }];
    for (const o of this.campObstacles) this.grid.add(o);
  }


  // ---------- 랜드마크: 곰 굴, 봉화 터
  buildLandmarks() {
    const rt = this.tex.stone || this.tex.rock, rockM = rt ? new THREE.MeshStandardMaterial({ color: 0xb8b0a4, roughness: 1, map: rt.d, normalMap: rt.n }) : new THREE.MeshStandardMaterial({ color: 0x5a544c, roughness: 1, flatShading: true }), box = (g) => { const q = cubeUV(g, 0.45); q.computeVertexNormals(); return q; };
    this.den = { x: 10, z: -88 };
    const dh = H(this.den.x, this.den.z);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.15 + i / 8 * 0.7) + Math.PI, r = 5;
      const m = new THREE.Mesh(box(jitter(new THREE.DodecahedronGeometry(1.6 + (i % 3) * 0.4, 1), 0.3, i * 7)), rockM);
      const x = this.den.x + Math.cos(a) * r, z = this.den.z + Math.sin(a) * r;
      m.position.set(x, H(x, z) + 0.8 + Math.sin(i / 8 * Math.PI) * 1.6, z); m.castShadow = true; m.receiveShadow = true; this.scene.add(m);
      this.grid.add({ x, z, r: 1.5 });
    }
    const boneM = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.7 });
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 5), boneM); const x = this.den.x + (rnd() - 0.5) * 6, z = this.den.z + 1 + rnd() * 4; b.position.set(x, H(x, z) + 0.06, z); b.rotation.set(Math.PI / 2, rnd() * 6, 0); this.scene.add(b); }
    // 독수리 여왕 둥지 (설산 정상)
    const twig = new THREE.MeshStandardMaterial({ color: 0x6a5032, roughness: 1 });
    this.peak = { x: PEAK.x, z: PEAK.z, y: H(PEAK.x, PEAK.z) };
    const nest = new THREE.Mesh(new THREE.TorusGeometry(3, 1, 8, 20), twig); nest.rotation.x = Math.PI / 2; nest.position.set(PEAK.x, this.peak.y + 0.5, PEAK.z); nest.castShadow = true; this.scene.add(nest);
    // 악어왕 굴 (늪 한가운데 섬)
    this.lair = { x: -62, z: 24 };
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; const m = new THREE.Mesh(box(jitter(new THREE.DodecahedronGeometry(1.2, 1), 0.3, i * 5)), rockM); const x = -62 + Math.cos(a) * 9, z = 24 + Math.sin(a) * 9; m.position.set(x, Math.max(H(x, z), -0.5) + 0.3, z); m.scale.set(1, 0.6, 1); this.scene.add(m); }
    // 화산 용암
    const vy = H(VOLC.x, VOLC.z);
    this.lavaMat = new THREE.MeshStandardMaterial({ color: 0xff5a10, emissive: 0xff4a00, emissiveIntensity: 2.2, roughness: 0.6 });
    const lava = new THREE.Mesh(new THREE.CircleGeometry(8.5, 32), this.lavaMat); lava.rotation.x = -Math.PI / 2; lava.position.set(VOLC.x, vy + 0.6, VOLC.z); this.scene.add(lava);
    this.lava = { x: VOLC.x, z: VOLC.z, y: vy + 0.6, r: 8 };
    this.volcLight = { x: VOLC.x, y: vy + 4, z: VOLC.z, i: 60, d: 50, pri: 2, c: 0xff5a20 };   // 화산 빛은 가까이 갔을 때만 불빛 묶음에서 빌린다
    // 해변 선착장 (카누를 만드는 곳)
    this.dock = { x: 20, z: 172 };
    const plankM = this.tex.wood ? new THREE.MeshStandardMaterial({ color: 0xc8a888, roughness: 0.9, map: this.tex.wood.d, normalMap: this.tex.wood.n }) : new THREE.MeshStandardMaterial({ color: 0x8a6038, roughness: 0.9 });
    for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 1.4), plankM); p.position.set(20, 0.5, 172 + i * 1.5); p.castShadow = true; p.receiveShadow = true; this.scene.add(p); for (const sx of [-1.8, 1.8]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3, 6), twig); post.position.set(20 + sx, -0.8, 172 + i * 1.5); this.scene.add(post); } }
    // 광산 협곡 입구
    this.mine = { x: 104, z: 76 };
    for (const [dx, dz] of [[-3, 0], [3, 0]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5), plankM); p.position.set(104 + dx, H(104 + dx, 66 + dz) + 2, 66 + dz); this.scene.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 0.6), plankM); beam.position.set(104, H(104, 66) + 4, 66); this.scene.add(beam);
    // 봉화 터: 언덕 정상의 돌 단
    this.summit = { x: 70, z: 22 };
    const sy = H(70, 22);
    const plat = new THREE.Mesh(box(new THREE.CylinderGeometry(4.2, 4.8, 1.2, 14)), rockM); plat.position.set(70, sy - 0.2, 22); plat.receiveShadow = true; this.scene.add(plat);
    this.summit.y = sy + 0.4;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const m = new THREE.Mesh(box(jitter(new THREE.BoxGeometry(0.75, 2.6 + (i % 2) * 0.9, 0.6, 2, 5, 2), 0.12, i * 3)), rockM); m.position.set(70 + Math.cos(a) * 5.4, sy + 0.8, 22 + Math.sin(a) * 5.4); m.rotation.y = a; m.castShadow = true; this.scene.add(m); this.grid.add({ x: m.position.x, z: m.position.z, r: 0.4 }); }
  }

  // ---------- 풀
  // 풀밭: 카메라 주변 칸(12m)만 그때그때 만들어 촘촘하게 깐다. 멀리는 안 그리므로 섬 전체를 까는 것보다 가볍다
  buildGrass() {
    const CH = 12; let R = this.q.low ? 26 : 52;
    const atlas = groundAtlas(), uR = { value: R };
    // 풀·꽃 포기: 텍스처를 붙인 판 3장을 엇갈려 세움 (한 포기에 풀잎 수십 가닥이 담김)
    const clump = (w, h, cellW) => {
      const pos = [], uv = [], col = [], nor = [];
      for (let k = 0; k < 3; k++) {
        const a = k * Math.PI / 3 + 0.2, cx = Math.cos(a) * w / 2, cz = Math.sin(a) * w / 2;
        const lean = 0.08;
        const v = [[-cx, 0, -cz, 0, 0, 0.72], [cx, 0, cz, cellW, 0, 0.72], [cx + lean, h, cz, cellW, 1, 1.15], [-cx, 0, -cz, 0, 0, 0.72], [cx + lean, h, cz, cellW, 1, 1.15], [-cx + lean, h, -cz, 0, 1, 1.15]];
        for (const [x, y, z, u, vv, c] of v) { pos.push(x, y, z); uv.push(u, vv); col.push(c, c, c); nor.push(0, 1, 0); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.computeBoundingSphere(); return g;
    };
    const geo = clump(1.1, 0.62, 0.25), fgeo = clump(0.95, 0.75, 0.25);
    const wind = (sh, amt, cell) => {
      sh.uniforms.time = this.time.u; sh.uniforms.grassR = uR; sh.uniforms.abK = ABY.k; sh.uniforms.abP = ABY.p; sh.uniforms.abW = ABY.w; sh.uniforms.abPulse = ABY.pulse;
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal \*= faceDirection;/g, '').replace(/nonPerturbedNormal \*= faceDirection;/g, ''))
        .replace('#include <fog_fragment>', `#ifdef USE_FOG
          { vec3 tv = normalize(vFogW - cameraPosition); float tl = pow(max(dot(tv, fogA.xyz), 0.0), 3.0); gl_FragColor.rgb += diffuseColor.rgb * fogB.rgb * tl * 0.5; }
        #endif
        #include <fog_fragment>`);
      if (!cell) sh.fragmentShader = ABGLSL + 'varying float vTp; uniform float time;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (abK > 0.5) { float tp = vTp * vTp, tw = 0.6 + 0.4 * sin(time * 0.8 + vFogW.x * 0.35 + vFogW.z * 0.28); totalEmissiveRadiance += diffuseColor.rgb * tp * (0.75 * tw * abPulse + abTouch(vFogW) * 2.6); }`);
      sh.vertexShader = 'uniform float time, grassR; varying float vTp;\n' + (cell ? 'attribute float aCell;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vTp = clamp(position.y * 1.6, 0.0, 1.0); vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
        float gust = smoothstep(-0.4, 1.0, sin(wp.x*0.16 + wp.z*0.10 - time*1.25 + sin(wp.z*0.07 + time*0.2)*2.2));
        float sway = (sin(time*2.1 + wp.x*0.5 + wp.z*0.35) * 0.6 + sin(time*3.7 + wp.z*0.9) * 0.25) * (0.35 + gust * 0.9);
        float gd = distance(wp.xz, cameraPosition.xz); transformed *= 1.0 - smoothstep(grassR * 0.7, grassR, gd) * 0.95;   // 풀밭 끝은 낮아지며 땅에 스며든다
        float k = transformed.y * transformed.y * ${amt};
        transformed.x += sway * k + gust * k * 0.85; transformed.z += sway * k * 0.5 + gust * k * 0.4;`)
        + '';
      if (cell) { sh.uniforms.nightK = this.skyU.night;   // 밤이면 꽃잎이 은은하게 빛난다
        sh.fragmentShader = 'uniform float nightK, time;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float pt = clamp((max(diffuseColor.r, diffuseColor.b) - diffuseColor.g * 0.75) * 5.0, 0.0, 1.0); vec3 pc = diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.05); pc = pc * pc * mix(vec3(0.35, 0.8, 1.0), vec3(1.0), clamp((max(pc.r, pc.b) - min(pc.g, min(pc.r, pc.b))) * 2.0, 0.0, 1.0)); totalEmissiveRadiance += pc * pt * nightK * (0.62 + 0.3 * sin(time * 1.3 + vFogW.x * 0.6 + vFogW.z * 0.4)); }`); }
      if (cell) sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv.x += aCell * 0.25;');
    };
    const mk = (cell) => {
      const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: atlas, alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true }); m.color.multiplyScalar(1.12);
      m.onBeforeCompile = (sh) => wind(sh, cell ? '1.1' : '0.9', cell); m.customProgramCacheKey = () => cell ? 'flowerC' : 'grassC';
      m.envMapIntensity = 0.3; return vertexLit(m);
    };
    const cap = 15000, fcap = 3000;
    const im = new THREE.InstancedMesh(geo, mk(false), cap); im.count = 0; im.frustumCulled = false;
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    const fim = new THREE.InstancedMesh(fgeo, mk(true), fcap); fim.count = 0; fim.frustumCulled = false;
    fim.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(fcap * 3), 3);
    const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(fcap), 1); fgeo.setAttribute('aCell', cellAttr);
    im.receiveShadow = fim.receiveShadow = !!this.q.shadows; im.castShadow = fim.castShadow = false;
    this.scene.add(im); this.scene.add(fim); this.grass = im; this.flowers = fim;
    const chunks = new Map(), self = this;
    const make = (cx, cz) => {
      let sd = (cx * 73856093 ^ cz * 19349663) >>> 0 || 1; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      const g = [], gc = [], f = [], fc = [], fcell = [], c = new THREE.Color();
      for (let i = 0; i < (self.q.low ? 140 : 250); i++) {
        const x = (cx + r()) * CH, z = (cz + r()) * CH, zn = zoneAt(x, z), ab = x > 700; if (ab && Math.hypot(x - 1042, z + 58) < 19) continue;
        const dens = { meadow: 1, forest: 0.9, swamp: 0.85, hills: 0.75, beach: 0.1, camp: 0.6, snow: 0.12, volcano: 0.07, canyon: 0.2, glowwood: 0.72, starlake: 0.62, abyss_gate: 0.5, crystal: 0.28, temple: 0.25 }[zn] || 0.4;
        if (x * x + z * z < 42) continue;   // 모닥불 둘레 마당만 비워 둔다
        if (r() > dens) continue;
        const h = H(x, z); if (h < 0.5 || (ab && h > 11)) continue;
        if (self.grassBlock && self.grassBlock(x, z, h)) continue;
        const patch = fbm(x * 0.05 + 11, z * 0.05 - 7);
        const sc = 0.75 + r() * 0.6 + patch * 0.45;
        M4.compose(V.set(x, h - 0.05, z), Q.setFromAxisAngle(UP, r() * 6.28), S.set(sc, sc * (0.75 + r() * 0.55), sc));
        // 들꽃 무리: 초원은 잦게, 숲 가장자리·언덕은 드물게. 같은 자리엔 같은 꽃이 모여 핀다
        const fl = zn === 'meadow' ? 0.05 + Math.max(0, patch - 0.45) * 0.8 : (zn === 'forest' || zn === 'camp' || zn === 'hills') ? 0.03 : ab ? 0.045 : 0;
        if (r() < fl) {
          f.push(...M4.elements);
          const kindN = 0.5 + fbm(x * 0.09 - 3, z * 0.09 + 5) * 0.7;
          fcell.push(ab ? (r() < 0.75 ? 1 : 3) : kindN < 0.36 ? 1 : kindN < 0.56 || r() < 0.4 ? 3 : 2);
          if (ab) c.setHSL(0.5 + r() * 0.35, 0.6, 0.75); else c.setHSL(0.25, 0.2, 0.85 + r() * 0.15); fc.push(c.r, c.g, c.b);
        } else {
          g.push(...M4.elements);
          const hue = (zn === 'forest' ? 0.27 : zn === 'swamp' ? 0.2 : 0.25) + (patch - 0.5) * 0.06 + r() * 0.02;
          if (ab) { const t = fbm(x * 0.05 + 3, z * 0.05), v = zn === 'crystal' ? 0.72 : zn === 'temple' ? 0.76 : zn === 'starlake' ? 0.55 : 0.46; c.setHSL(v + t * 0.09 + (r() - 0.5) * 0.04, 0.85, 0.5 + r() * 0.12); gc.push(c.r * 1.7 + 0.05, c.g * 1.15, c.b * 2.6); continue; }
          const mc = macro(x, z); c.setHSL(hue - 0.03, zn === 'swamp' ? 0.3 : 0.34, 0.76 + r() * 0.12); gc.push(c.r * (1.16 - mc * 0.36), c.g * (1.05 - mc * 0.16), c.b * (0.95 - mc * 0.2));
          if (zn === 'snow' || zn === 'volcano' || zn === 'canyon' || zn === 'beach') { const q = gc.length - 3, d = zn === 'snow' ? [0.78, 0.62, 1.5] : zn === 'volcano' ? [0.62, 0.36, 0.5] : zn === 'canyon' ? [1.15, 0.72, 0.7] : [1.1, 0.88, 1.1]; for (let e = 0; e < 3; e++) gc[q + e] *= d[e]; }   // 설산은 서리, 화산·협곡은 마른 풀
        }
      }
      return { g: new Float32Array(g), gc: new Float32Array(gc), f: new Float32Array(f), fc: new Float32Array(fc), fcell: new Float32Array(fcell), x: (cx + 0.5) * CH, z: (cz + 0.5) * CH, y: H((cx + 0.5) * CH, (cz + 0.5) * CH) };
    };
    const sph = new THREE.Sphere();
    this.grassField = {
      setR(r) { R = r; uR.value = Math.max(8, r); im.visible = r > 0; },
      invalidate(x, z) { if (x === undefined) chunks.clear(); else chunks.delete(Math.floor(x / CH) + ':' + Math.floor(z / CH)); },
      update(cam) {
        if (!R || !im.visible) return;
        const p = cam.position, ccx = Math.floor(p.x / CH), ccz = Math.floor(p.z / CH), rc = Math.ceil(R / CH);
        let n = 0, fn = 0, built = 0; const budget = chunks.size < 8 ? 999 : 2;   // 새 풀 덩어리는 조금씩 (이동 중 끊김 방지)
        if (this.rc !== rc) { this.rc = rc; this.ord = []; for (let i = -rc; i <= rc; i++) for (let j = -rc; j <= rc; j++) this.ord.push([i, j]); this.ord.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]); }
        for (const [i, j] of this.ord) {   // 가까운 칸부터 그리면 뒤쪽 풀은 가려진 채 계산을 건너뛴다
          const cx = ccx + i, cz = ccz + j, k = cx + ':' + cz;
          const mx = (cx + 0.5) * CH - p.x, mz = (cz + 0.5) * CH - p.z; if (mx * mx + mz * mz > (R + CH) * (R + CH)) continue;
          let ch = chunks.get(k);
          if (!ch) { if (built >= budget) continue; ch = make(cx, cz); chunks.set(k, ch); built++; }
          sph.center.set(ch.x, ch.y, ch.z); sph.radius = CH;
          if (!_fr.intersectsSphere(sph)) continue;
          const dd2 = mx * mx + mz * mz, all = ch.gc.length / 3;
          const gn = dd2 < 14 * 14 ? all : dd2 < 24 * 24 ? Math.floor(all * 0.5) : Math.floor(all * 0.22);   // 멀수록 성기게 (풀 삼각형 수 억제)
          if (n + gn <= cap) { im.instanceMatrix.array.set(ch.g.subarray(0, gn * 16), n * 16); im.instanceColor.array.set(ch.gc.subarray(0, gn * 3), n * 3); n += gn; }
          const fnn = ch.fcell.length;
          if (fn + fnn <= fcap) { fim.instanceMatrix.array.set(ch.f, fn * 16); fim.instanceColor.array.set(ch.fc, fn * 3); cellAttr.array.set(ch.fcell, fn); fn += fnn; }
        }
        this.pending = built >= budget;
        if (chunks.size > 400) { for (const k of chunks.keys()) { chunks.delete(k); if (chunks.size < 250) break; } }
        im.count = n; fim.count = fn;
        upl(im.instanceMatrix, n); upl(im.instanceColor, n); upl(fim.instanceMatrix, fn); upl(fim.instanceColor, fn); upl(cellAttr, fn);
      },
    };
    Object.defineProperty(im, 'visible', { get() { return this._vis ?? true; }, set(v) { this._vis = v; fim.visible = v; } });
  }

  // 하늘 굽기: 첫 프레임엔 통째로, 그 뒤로는 띠 4개를 돌아가며 (프레임당 1/4)
  skyBandN() { return Math.round((this.skyBands || 12) * 1.5); }
  bakeSky(renderer) {
    if (!this.skyRT) return;
    const NB = this.skyBandN(), rt = this.skyRT, H4 = Math.ceil(rt.height / NB), prev = renderer.getRenderTarget();
    if (this.skyBand < 0) { this.skyRush = NB; this.skyBand = 0; }   // 시간이 건너뛰면 몇 프레임 동안 네 띠씩 서둘러 굽는다 (통째로 구우면 내장 그래픽이 멈칫한다)
    const n = this.skyRush > 0 ? 4 : 1; if (this.skyRush > 0) this.skyRush -= n; if (this.skyBand >= NB) this.skyBand = 0;
    renderer.setRenderTarget(rt);
    for (let i = 0; i < n; i++) { const b = this.skyBand; rt.scissor.set(0, b * H4, rt.width, H4); rt.scissorTest = true; this.skyBand = (b + 1) % NB; renderer.setRenderTarget(rt); renderer.render(this.skyBakeScene, this.skyBakeCam); }
    renderer.setRenderTarget(prev);
  }
  cull(cam) {
    cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    const fogFar = (this.scene.fog ? this.scene.fog.far : 400) + 15;
    this.cullT = (this.cullT || 0) + 1;
    const lc = this._lc || (this._lc = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), f: 0 });
    const first = lc.p.x > 1e8, moved = first || lc.p.distanceToSquared(cam.position) > 0.09 || Math.abs(lc.q.dot(cam.quaternion)) < 0.99996 || Math.abs(lc.f - fogFar) > 2;
    if (moved && (first || this.cullT % 2 === 0)) { lc.p.copy(cam.position); lc.q.copy(cam.quaternion); lc.f = fogFar; }
    for (const c of this.cullers || []) if (c.dirty || (moved && (first || this.cullT % 2 === 0))) { c.update(cam, fogFar); c.dirty = false; }
    if (this.grassField && (moved || this.grassField.pending) && this.cullT % 3 === 0) this.grassField.update(cam);
  }
  // ---------- 낮밤 갱신 (phase 0~1)
  updateSky(phase, playerPos, dt) {
    this.time.u.value += dt;
    if (Math.abs(phase - (this.lastPh ?? phase)) > 0.01) this.skyBand = -1; this.lastPh = phase;   // 시간이 건너뛰면(잠 등) 하늘을 통째로 다시 굽는다
    // 시간대 팔레트: [시각, 하늘 위, 지평선, 햇빛, 세기, 반구 하늘, 반구 땅, 반구 세기, 밤, 물안개, HDRI, 노출]
    const K = [
      [0.000, 0x3a4c9c, 0xffa884, 0xff9c5c, 1.3, 0xa8b4e4, 0x54423a, 0.78, 0.00, 0.55, 0.00, 1.06],
      [0.050, 0x4c7cc2, 0xffc38c, 0xffb070, 1.9, 0xbcd2f0, 0x5a4630, 0.80, 0.00, 0.42, 0.20, 1.02],
      [0.130, 0x3f86d8, 0xcfe4f2, 0xfff0d8, 2.5, 0xcfe6ff, 0x5a4a30, 1.00, 0.00, 0.12, 0.70, 0.98],
      [0.320, 0x3a80d6, 0xc6e0f4, 0xfff7ea, 2.7, 0xd4e8ff, 0x5c4c32, 1.05, 0.00, 0.04, 0.78, 0.95],
      [0.480, 0x3f7ccc, 0xd8e2e4, 0xffe2b8, 2.45, 0xd0e0f4, 0x5e4a30, 0.95, 0.00, 0.05, 0.65, 0.97],
      [0.560, 0x4a62bc, 0xffb068, 0xff9c48, 2.3, 0xe4bcb0, 0x5e3c2a, 0.85, 0.00, 0.12, 0.22, 1.00],
      [0.615, 0x3a3a94, 0xff7a58, 0xff7a44, 1.6, 0xcc8eb0, 0x4e2a30, 0.76, 0.00, 0.22, 0.00, 1.04],
      [0.660, 0x1c2468, 0x86529c, 0x9a74c8, 0.55, 0x7480cc, 0x32283c, 0.66, 0.55, 0.26, 0.00, 1.10],
      [0.720, 0x07102c, 0x1a3260, 0xa4c0ff, 1.00, 0x6488d8, 0x202438, 0.66, 1.00, 0.30, 0.00, 1.18],
      [0.950, 0x07102c, 0x1a3260, 0xa4c0ff, 1.00, 0x6488d8, 0x202438, 0.66, 1.00, 0.34, 0.00, 1.18],
      [1.000, 0x3a4c9c, 0xffa884, 0xff9c5c, 1.3, 0xa8b4e4, 0x54423a, 0.78, 0.00, 0.55, 0.00, 1.06],
    ];
    let i = 0; while (i < K.length - 2 && phase > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], t = clamp((phase - a[0]) / (b[0] - a[0]), 0, 1);
    const c1 = new THREE.Color(), c2 = new THREE.Color();
    const mix = (ia) => c1.set(a[ia]).lerp(c2.set(b[ia]), t);
    this.skyU.top.value.copy(mix(1)); this.skyU.hor.value.copy(mix(2));
    this.scene.fog.color.copy(this.skyU.hor.value).lerp(this.skyU.top.value, 0.18).multiplyScalar(0.92);
    const night = lerp(a[8], b[8], t);
    this.skyU.night.value = night;
    this.sun.color.copy(mix(3)); this.sun.intensity = lerp(a[4], b[4], t);
    this.hemi.color.copy(mix(5)); this.hemi.groundColor.copy(mix(6)); this.hemi.intensity = lerp(a[7], b[7], t);
    this.mist = lerp(a[9], b[9], t); this.skyU.hdri.value = lerp(a[10], b[10], t); this.exposure = lerp(a[11], b[11], t);
    this.starMat.opacity = night * 0.55;
    this.scene.fog.near = lerp(45, 24, night); this.scene.fog.far = lerp(220, 135, night);
    // 태양 / 달 위치
    const dayT = clamp(phase / 0.64, 0, 1);
    const el = Math.sin(dayT * Math.PI) * 1.1 + 0.05;
    const az = dayT * Math.PI;
    const sunDir = V.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * 0.4 - 0.3).normalize();
    this.skyU.sunDir.value.copy(sunDir);
    this.skyU.sunCol.value.copy(this.sun.color).multiplyScalar(1 - night);
    const nt = clamp((phase - 0.62) / 0.38, 0, 1);
    const moon = new THREE.Vector3(-Math.cos(nt * Math.PI) * 0.7, 0.35 + Math.sin(nt * Math.PI) * 0.55, -0.45).normalize();
    this.skyU.moonDir.value.copy(moon);
    const ld = night > 0.5 ? moon : sunDir;
    this.sun.position.set(playerPos.x + ld.x * 70, playerPos.y + ld.y * 70, playerPos.z + ld.z * 70);
    this.sun.target.position.set(playerPos.x, playerPos.y, playerPos.z);
    this.waterMat.uniforms.light.value = lerp(1, 0.35, night);
    this.water.position.set(Math.round(playerPos.x / 8) * 8, 0, Math.round(playerPos.z / 8) * 8);
    const dayAmt = clamp(sunDir.y * 2.5, 0, 1) * (1 - night); this.skyU.dayAmt.value = dayAmt;
    const golden = (1 - smoothstep01(0.08, 0.55, sunDir.y)) * (1 - night); this.skyU.golden.value = golden;
    const zn = zoneAt(playerPos.x, playerPos.z);
    this.auroraT = lerp(this.auroraT ?? 0, night * (zn === 'snow' ? 1.15 : 0.8), Math.min(1, dt * 0.5)); this.skyU.aurora.value = this.auroraT;
    // 대기 셰이더 공유 값: 해 방향, 산란 색(노을엔 진하게, 밤엔 달빛), 물안개
    const sd = night > 0.5 ? moon : sunDir;
    ATM.a.x = sd.x; ATM.a.y = sd.y; ATM.a.z = sd.z; ATM.a.w = this.mist * (zn === 'swamp' ? 1.6 : zn === 'volcano' ? 0.4 : 1);
    const sc = night > 0.5 ? c1.setRGB(0.16, 0.24, 0.42) : c1.copy(this.sun.color).multiplyScalar(0.42 + golden * 1.25);
    ATM.b.x = sc.r; ATM.b.y = sc.g; ATM.b.z = sc.b; ATM.b.w = 2.0;
    this.scene.environmentIntensity = 0.12 + dayAmt * 0.5 + (1 - night) * 0.08; if (this.envI) this.envI.value = this.scene.environmentIntensity;
    VLIT.time.value = this.time.u.value % 10000; VLIT.cloud.value = (1 - night) * 0.5 * (1 - (this.skyU.wet.value || 0)) * smoothstep01(0.02, 0.25, sunDir.y);
    this.sky.position.copy(playerPos); this.stars.position.copy(playerPos);
    this.flag.rotation.y = Math.sin(this.time.u.value * 2) * 0.2;
    return night;
  }
}
