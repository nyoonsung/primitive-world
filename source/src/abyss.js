// 빛나는 심연 — 광산 협곡 아래의 지하 세계. 섬에서 1km 떨어진 좌표(util.js 의 AB)에 있고, 처음 들어갈 때 만든다.
// 햇빛·하늘·바다를 그리지 않으므로 섬보다 가볍다. 식물·수정은 전부 인스턴스 + 컬링.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { H, AB, AZONES, fbm, clamp, lerp, rand, isAbyss, zoneAt } from './util.js';
import { InstCuller, camFadeFrag, vertexLit } from './world.js';
import { ATM } from './atmos.js';
import { TYPES } from './actors.js';
import { sfx } from './audio.js';

let G = null, A = null;
const O = { built: false, group: null, glows: [], nodes: [], under: false, golem: null, pillars: [], spikes: [], t: 0, rumble: 40 };
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), E3 = new THREE.Euler();
const timeU = { value: 0 }, pulseU = { value: 1 };
const PAL = [0x28e8d0, 0x4a9cff, 0xb060ff, 0xff5ac0, 0x6affa0];
let _sd = 77123; const rn = () => { _sd = (_sd * 16807) % 2147483647; return (_sd - 1) / 2147483646; };

// ---------- 진행 상태 (G.flags.abyss 에 저장된다)
export const st = () => { const f = G.flags; if (!f.abyss) f.abyss = { open: false, stage: 0, steles: [0, 0, 0], braz: [0, 0, 0], deadDay: -99, wins: 0 }; return f.abyss; };
const got = (k) => () => G.stats.got[k] || 0, has = (k) => () => (G.tools[k] || G.offs[k] || G.armors[k]) ? 1 : 0;
const Sx = (t, n, v) => ({ t, n, v });
export const CHAIN = [
  { title: '갱도 아래의 빛', story: '광산 협곡의 갱도 끝, 바위틈에서 푸른 빛이 새어 나온다. 철 곡괭이라면 수정벽을 깰 수 있다.', target: 'gate', steps: [Sx('협곡의 수정벽 부수기 (철 곡괭이)', 1, () => st().open ? 1 : 0), Sx('심연으로 내려가기', 1, () => G.stats.visited.abyss_gate ? 1 : 0)], reward: { cooked: 3, salve: 1 } },
  { title: '빛나는 숲', story: '집채만 한 버섯이 숨 쉬듯 빛난다. 이곳의 이끼에서는 실이 나온다.', target: 'glowwood', steps: [Sx('빛버섯 6개 따기', 6, got('glowcap')), Sx('빛실 4타래 (빛이끼)', 4, got('glow_silk'))], reward: { potion: 1 } },
  { title: '달을 품은 돌', story: '달빛을 본 적 없는 돌이 달빛으로 빛난다. 수정 벌판의 광맥을 캐라.', target: 'crystal', steps: [Sx('달은 광석 8개 (철 곡괭이)', 8, got('moon_ore')), Sx('빛수정 6개', 6, got('lumen'))], reward: { coal: 6 } },
  { title: '달은 대장간', story: '화로에 빛수정을 함께 넣으면 달은이 녹는다. 섬에서 벼려도, 심연에 화로를 놓아도 좋다.', steps: [Sx('달은 주괴 4개', 4, got('moon_ingot')), Sx('달은 검·창·활 중 하나', 1, () => has('moon_sword')() || has('moon_spear')() || has('moon_bow')())], reward: { moon_arrow: 8 } },
  { title: '세 개의 비석', story: '먼저 온 부족이 있었다. 그들이 남긴 비석이 숲과 벌판과 호숫가에 하나씩 서 있다.', target: 'stele', steps: [Sx('심연의 비석 읽기', 3, () => st().steles.reduce((a, b) => a + b, 0))], reward: { spirit_dust: 5 } },
  { title: '신전의 화로', story: '잠긴 신전의 화로 셋에 빛수정을 바치면 잠든 것이 눈을 뜬다.', target: 'temple', steps: [Sx('신전 화로에 빛수정 바치기 (화로마다 2개)', 3, () => Math.max(st().braz.reduce((a, b) => a + b, 0), st().wins ? 3 : 0))], reward: { potion: 1, stew: 2 } },
  { title: '심연의 수호자', story: '보호막은 수정 기둥이 지탱한다. 기둥을 먼저 부수고, 내리친 뒤의 빈틈을 노려라.', target: 'temple', steps: [Sx('심연의 수호자 쓰러뜨리기', 1, () => G.stats.kills.golem ? 1 : 0)], reward: { moon_ore: 6, lumen: 4 } },
  { title: '심연의 심장', story: '수호자의 심장은 아직 뛰고 있다. 달은으로 감싸 몸에 지녀라.', steps: [Sx('심장 부적 만들기 (모루)', 1, () => G.flags.heartCharm || G.inv.heart_charm > 0 ? 1 : 0)], reward: { star_iron: 3, relic: 1 } },
];
const LORE = [
  ['숲의 비석', '“우리는 폭풍을 피해 굴로 내려왔다. 빛나는 갓 아래에서 아이들이 태어났고, 아무도 해를 그리워하지 않았다. 노래하는 돌을 깨기 전까지는.”'],
  ['벌판의 비석', '“노래하는 돌은 심장이었다. 심장이 뛰면 물 밑의 왕이 잠들고, 심장이 멎으면 깨어난다. 우리는 돌로 거인을 빚어 심장을 가슴에 넣고 신전을 닫았다.”'],
  ['호숫가의 비석', '“거인은 맞을 때마다 땅에서 기둥을 불러 몸을 감싼다. 기둥 셋이 무너지면 거인도 맨몸이다. 언젠가 바다로 나갈 이가 있거든 심장을 가져가라. 물 밑의 왕이 그 소리를 두려워한다.”'],
];
export const unlocked = () => G.stats && (st().open || G.tools.iron_pick || G.quest >= 21);
export function current() { return unlocked() ? CHAIN[st().stage] || null : null; }
export function target() {
  const q = current(); if (!q || !q.target) return null;
  if (!O.under) return { x: GATE.x, z: GATE.z, name: st().open ? '심연 입구' : '빛나는 수정벽' };
  if (q.target === 'gate') return null;
  if (q.target === 'stele') { let b = null, bd = 1e9; STELES.forEach((s, i) => { if (st().steles[i]) return; const d = Math.hypot(s.x - G.player.pos.x, s.z - G.player.pos.z); if (d < bd) { bd = d; b = s; } }); return b && { x: b.x, z: b.z, name: '비석' }; }
  const Z = AZONES[q.target]; return { x: Z.x, z: Z.z, name: { glowwood: '빛버섯 숲', crystal: '수정 벌판', temple: '잠긴 신전' }[q.target] };
}
export const GATE = { x: 104, z: 83 };            // 섬 쪽 입구 (광산 협곡)
const EXIT = { x: AZONES.abyss_gate.x, z: AZONES.abyss_gate.z + 4 };
const STELES = [{ x: 946, z: 6 }, { x: 1074, z: 40 }, { x: 986, z: -70 }];
const TP = AZONES.temple, BRAZ = [0, 1, 2].map(i => ({ x: TP.x + Math.cos(i * 2.094 + 0.5) * 13, z: TP.z + Math.sin(i * 2.094 + 0.5) * 13 }));

// ---------- 재질: 정점마다 '빛나는 정도(aGlow)'를 갖는다. 조명 계산은 가벼운 Lambert
function glowMat(key, o = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: o.side || THREE.FrontSide, flatShading: !!o.flat });
  m.customProgramCacheKey = () => 'abglow' + key;
  m.onBeforeCompile = (sh) => {
    if (o.fade) camFadeFrag(sh, '0.5', '1.7');
    sh.uniforms.time = timeU; sh.uniforms.uPulse = pulseU;
    sh.vertexShader = 'uniform float time; attribute float aGlow; varying float vGlow; varying float vPh;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(mix(color.rgb, vColor.rgb, 0.4), vColor.rgb, smoothstep(0.08, 0.5, aGlow));').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ipa = vec4(0.0,0.0,0.0,1.0);
      #ifdef USE_INSTANCING
        ipa = instanceMatrix * ipa;
      #endif
      vPh = ipa.x * 0.7 + ipa.z * 0.9; vGlow = aGlow;
      ${o.sway ? `float sw = sin(time * 1.1 + vPh) * ${o.sway.toFixed(3)} * ${o.hang ? 'max(-position.y, 0.0)' : 'position.y * position.y'}; transformed.x += sw; transformed.z += sw * 0.6;` : ''}`);
    sh.fragmentShader = 'uniform float time, uPulse; varying float vGlow; varying float vPh;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float gp = 0.8 + 0.2 * sin(time * 0.9 + vPh);
      totalEmissiveRadiance += diffuseColor.rgb * vGlow * gp * uPulse;
      ${o.rim ? `{ float rf = pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0); totalEmissiveRadiance += diffuseColor.rgb * rf * ${o.rim.toFixed(2)}; }` : ''}`);
  };
  return o.flat ? m : vertexLit(m);
}
function tag(geo, hex, glow) {   // 색과 빛남을 정점에 굽는다. glow 는 숫자나 (x,y,z)=>숫자
  let g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), e = new Float32Array(n);
  const f = typeof hex === 'function' ? hex : null;
  for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); C.set(f ? f(x, y, z) : hex); c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; e[i] = typeof glow === 'function' ? glow(x, y, z) : glow; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(e, 1)); return g;
}
function mushGeo(flat) {
  const P = [], h = flat ? 5.2 : 7;
  const stem = new THREE.CylinderGeometry(0.34, 0.72, h, 10, 7, true); { const p = stem.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + h / 2, t = y / h; p.setXYZ(i, p.getX(i) * (1 + 0.35 * Math.pow(1 - t, 4)) + Math.sin(t * 2.2) * 0.55, y, p.getZ(i) * (1 + 0.35 * Math.pow(1 - t, 4)) + Math.sin(t * 3.1) * 0.25); } stem.computeVertexNormals(); }
  P.push(tag(stem, 0xb8b0c8, (x, y) => 0.05 + 0.35 * Math.pow(y / h, 5)));
  const cx = Math.sin(2.2) * 0.55, cz = Math.sin(3.1) * 0.25, R = flat ? 3.6 : 2.7, pts = [];
  for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI * 0.5; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) * R), Math.cos(a) * (flat ? 0.95 : 2.1))); }
  const top = new THREE.LatheGeometry(pts, 18); top.translate(cx, h - 0.25, cz);
  P.push(tag(top, 0xffffff, (x, y, z) => { const d = Math.hypot(x - cx, z - cz) / R, sp = Math.sin(x * 4.1 + 1) * Math.sin(z * 4.3) * Math.cos(y * 3.7); return 0.12 + (sp > 0.45 ? 0.9 : 0) + Math.pow(d, 6) * 0.7; }));
  const under = new THREE.CircleGeometry(R, 24); under.rotateX(Math.PI / 2); { const p = under.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)) / R; p.setY(i, (1 - d) * 0.55); } } under.translate(cx, h - 0.27, cz); under.computeVertexNormals();
  P.push(tag(under, 0xffffff, (x, y, z) => 0.75 + 0.35 * (Math.sin(Math.atan2(z - cz, x - cx) * 26) > 0 ? 1 : 0)));
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, s = new THREE.LatheGeometry(pts, 9); s.scale(0.2, 0.22, 0.2); s.translate(Math.cos(a) * 1.15, 0.75 + i * 0.35, Math.sin(a) * 1.15); P.push(tag(s, 0xffffff, 0.55)); const c = new THREE.CylinderGeometry(0.07, 0.1, 1 + i * 0.35, 5); c.translate(Math.cos(a) * 1.15, 0.4 + i * 0.15, Math.sin(a) * 1.15); P.push(tag(c, 0xb8b0c8, 0.1)); }
  return mergeGeometries(P);
}
function crystalGeo(n, seed) {
  const P = []; for (let i = 0; i < n; i++) {
    const a = i * 2.4 + seed, h = (i ? 1.2 + ((i * 37 + seed * 11) % 10) / 10 * 1.7 : 3.6), r = h * 0.14 + 0.05, tilt = i ? 0.25 + ((i * 13) % 7) / 7 * 0.55 : 0.05;
    const b = new THREE.CylinderGeometry(r * 0.82, r, h, 6, 1, true); b.translate(0, h / 2, 0); const t = new THREE.ConeGeometry(r * 0.82, r * 1.9, 6, 1, true); t.translate(0, h + r * 0.95, 0);
    for (const g of [b, t]) { g.rotateZ(-tilt); g.rotateY(a); g.translate(Math.cos(a) * (i ? 0.35 : 0), -0.25, -Math.sin(a) * (i ? 0.35 : 0)); P.push(tag(g, 0xffffff, (x, y) => 0.12 + clamp(y / 3.4, 0, 1) * 0.65)); }
  }
  const g = mergeGeometries(P); g.computeVertexNormals(); return g;
}
function fernGeo() {
  const pos = [], P = []; for (let k = 0; k < 9; k++) { const a = k * 0.698 + (k % 2) * 0.2, L = 0.75 + (k % 3) * 0.28, w = 0.07; let px = 0, py = 0, dx = Math.cos(a), dz = Math.sin(a); const N = 4, q = [];
    for (let i = 0; i <= N; i++) { const t = i / N, r = t * L * 0.75, y = Math.sin(t * 1.9) * L * 0.62, ww = w * (1 - t * 0.85); q.push([dx * r - dz * ww, y, dz * r + dx * ww], [dx * r + dz * ww, y, dz * r - dx * ww]); }
    for (let i = 0; i < N; i++) { const o = i * 2; pos.push(...q[o], ...q[o + 1], ...q[o + 2], ...q[o + 1], ...q[o + 3], ...q[o + 2]); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  return tag(g, 0xffffff, (x, y, z) => 0.05 + Math.pow(Math.hypot(x, z) / 0.9, 2) * 0.9);
}
function smallMush() { const P = []; for (let i = 0; i < 5; i++) { const a = i * 1.35, r = 0.12 + (i % 3) * 0.16, h = 0.24 + (i % 3) * 0.17; const s = new THREE.CylinderGeometry(0.025, 0.045, h, 5, 1, true); s.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r); P.push(tag(s, 0xc8c0d8, 0.2)); const c = new THREE.SphereGeometry(0.11 + (i % 2) * 0.05, 8, 4, 0, 6.3, 0, 1.55); c.scale(1, 0.75, 1); c.translate(Math.cos(a) * r, h - 0.02, Math.sin(a) * r); P.push(tag(c, 0xffffff, (x, y) => 0.55 + (h + 0.08 - y) * 3)); } return mergeGeometries(P); }
function vineGeo() { const P = [], L = 9; const s = new THREE.CylinderGeometry(0.018, 0.03, L, 4, 6, true); s.translate(0, -L / 2, 0); P.push(tag(s, 0x3a5a60, 0.15)); for (let i = 0; i < 9; i++) { const b = new THREE.IcosahedronGeometry(i === 8 ? 0.13 : 0.055, 0); b.translate(Math.sin(i * 2) * 0.05, -1 - i, Math.cos(i * 2) * 0.05); P.push(tag(b, 0xffffff, i === 8 ? 1.5 : 1.0)); } return mergeGeometries(P); }
function spireGeo() { const g = new THREE.ConeGeometry(1, 6, 8, 6); g.translate(0, 3, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + Math.sin(y * 3.1 + p.getX(i)) * 0.12; p.setX(i, p.getX(i) * k + Math.sin(y * 0.9) * 0.12); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return tag(g, (x, y) => C.setHSL(0.68, 0.18, 0.16 + y * 0.012).getHex(), 0); }

// 인스턴스 묶음을 만들고 컬링에 등록한다
function inst(geo, mat, list, far, shadow) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, list.length) * 3), 3);
  list.forEach((o, i) => { Q.setFromEuler(E3.set(o.rx || 0, o.ry || 0, o.rz || 0)); im.setMatrixAt(i, M4.compose(V.set(o.x, o.y, o.z), Q, typeof o.s === 'number' ? S3.setScalar(o.s) : S3.copy(o.s))); im.setColorAt(i, C.set(o.c ?? 0xffffff)); });
  im.count = list.length; im.castShadow = !!shadow; im.receiveShadow = true; O.group.add(im); A.world.cullers.push(new InstCuller(im, { far })); return im;
}
function spots(n, pred, minR, used = []) {
  const out = []; for (let t = 0; t < n * 60 && out.length < n; t++) { const a = rn() * 6.2832, r = Math.sqrt(rn()) * (AB.R - 14), x = AB.x + Math.cos(a) * r, z = AB.z + Math.sin(a) * r, y = H(x, z); if (!pred(x, z, zoneAt(x, z), y)) continue; let ok = true; for (const q of [...out, ...used]) if ((q.x - x) ** 2 + (q.z - z) ** 2 < minR * minR) { ok = false; break; } if (ok) out.push({ x, z, y }); } return out;
}
const clear = (x, z) => Math.hypot(x - EXIT.x, z - EXIT.z) > 9 && Math.hypot(x - TP.x, z - TP.z) > 19 && !STELES.some(s => Math.hypot(s.x - x, s.z - z) < 4);

// ---------- 세계 만들기
function build() {
  if (O.built) return; O.built = true;
  const W = A.world, g = O.group = new THREE.Group(); g.name = 'abyss'; A.scene.add(g);
  // 지형 (섬과 같은 질감 재질을 쓰고 색조만 심연 빛으로)
  { const size = 250, seg = 120, geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2); geo.translate(AB.x, 0, AB.z);
    const p = geo.attributes.position, N = p.count, col = new Float32Array(N * 3), w0 = new Float32Array(N * 4), w1 = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const x = p.getX(i), z = p.getZ(i), y = H(x, z), zn = zoneAt(x, z), n = fbm(x * 0.09, z * 0.09), n2 = fbm(x * 0.3, z * 0.3 + 7); p.setY(i, y);
      const moss = zn === 'glowwood' ? 0.75 : zn === 'starlake' ? 0.5 : zn === 'abyss_gate' ? 0.35 : 0.15, a = clamp(moss + n * 0.6, 0, 1), wall = clamp((y - 9) / 8, 0, 1);
      const w = [a, (1 - a) * 0.6, 0.25 + (zn === 'crystal' || zn === 'temple' ? 0.7 : 0) + wall, y < 0.6 ? 0.9 : 0], sum = w[0] + w[1] + w[2] + w[3]; for (let k = 0; k < 4; k++) w0[i * 4 + k] = w[k] / sum;
      const glow = Math.max(0, n2) * a; C.setHSL(zn === 'crystal' ? 0.66 : zn === 'temple' ? 0.58 : 0.5, 0.5, 0.42 + glow * 0.4); const d = 1 - wall * 0.6; col[i * 3] = C.r * d * 1.1; col[i * 3 + 1] = C.g * d * 1.1; col[i * 3 + 2] = C.b * d * 1.25; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('w0', new THREE.BufferAttribute(w0, 4)); geo.setAttribute('w1', new THREE.BufferAttribute(w1, 2)); geo.computeVertexNormals();
    const T = 5, k = seg / T, Wd = seg + 1, P = p, mat = W.terrMat || W.terrain.children[0].material; W.abyssTerrain = [];
    for (let tz = 0; tz < T; tz++) for (let tx = 0; tx < T; tx++) { const idx = []; const bb = new THREE.Box3(); for (let i = tz * k; i < (tz + 1) * k; i++) for (let j = tx * k; j < (tx + 1) * k; j++) { const a = i * Wd + j, b = a + Wd; idx.push(a, b, a + 1, b, b + 1, a + 1); for (const v of [a, b + 1]) bb.expandByPoint(V.fromBufferAttribute(P, v)); }
      const tg = new THREE.BufferGeometry(); for (const n in geo.attributes) tg.setAttribute(n, geo.attributes[n]); tg.setIndex(idx); bb.expandByScalar(4); tg.boundingBox = bb; tg.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(tg, mat); m.receiveShadow = true; m.renderOrder = 1; W.abyssTerrain.push(m); g.add(m); } }
  // 천장
  { const geo = new THREE.PlaneGeometry(250, 250, 50, 50); geo.rotateX(Math.PI / 2); geo.translate(AB.x, 0, AB.z); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ceilH(p.getX(i), p.getZ(i))); geo.computeVertexNormals();
    const m = new THREE.Mesh(tag(geo, (x, y, z) => C.setHSL(0.66, 0.3, 0.1 + Math.max(0, fbm(x * 0.05, z * 0.05)) * 0.1).getHex(), 0), glowMat('ceil', { side: THREE.DoubleSide })); m.renderOrder = 1.2; g.add(m); O.ceil = m; }
  // 천장의 반딧불이끼: 별하늘처럼 (점 하나씩, 매우 가볍다)
  { const n = 2600, pos = new Float32Array(n * 3), sd = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = rn() * 6.28, r = Math.sqrt(rn()) * 104, cl = Math.floor(rn() * 40); let x = AB.x + Math.cos(a) * r, z = AB.z + Math.sin(a) * r; if (i % 3) { const ca = cl * 2.4, cr = Math.sqrt(cl / 40) * 96; x = AB.x + Math.cos(ca) * cr + (rn() + rn() - 1) * 13; z = AB.z + Math.sin(ca) * cr + (rn() + rn() - 1) * 13; } pos[i * 3] = x; pos[i * 3 + 1] = ceilH(x, z) - 0.4 - rn() * 1.2; pos[i * 3 + 2] = z; sd[i * 2] = rn(); sd[i * 2 + 1] = Math.pow(rn(), 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('sd', new THREE.BufferAttribute(sd, 2));
    const m = new THREE.ShaderMaterial({ uniforms: { time: timeU, uS: A.pixU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float time,uS; attribute vec2 sd; varying float v; varying float h; void main(){ vec4 m=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*m; float tw=0.65+0.35*sin(time*(0.6+sd.x*1.6)+sd.x*50.0); v=tw*(0.35+sd.y*1.3); h=sd.x; gl_PointSize=max(1.6,(0.22+sd.y*0.34)*uS/max(-m.z,1.0)); }', fragmentShader: 'varying float v; varying float h; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d); vec3 c=mix(vec3(0.15,0.85,0.95),vec3(0.45,0.5,1.0),h); gl_FragColor=vec4(c*v*a*a*1.6,1.0); }' });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; g.add(pts); }
  // 떠다니는 포자: 카메라를 따라 도는 상자 안에서 되풀이
  { const n = A.low ? 260 : 620, pos = new Float32Array(n * 3), sd = new Float32Array(n); for (let i = 0; i < n * 3; i++) pos[i] = Math.random(); for (let i = 0; i < n; i++) sd[i] = Math.random(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('sd', new THREE.BufferAttribute(sd, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { time: timeU, uS: A.pixU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float time,uS; attribute float sd; varying float a; varying float h; void main(){ vec3 B=vec3(44.0,16.0,44.0); vec3 p=position*B+vec3(sin(time*0.2+sd*40.0)*1.5,time*(0.12+sd*0.25),cos(time*0.17+sd*30.0)*1.5); p=mod(p-cameraPosition,B)-B*0.5+cameraPosition; vec4 m=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*m; float d=-m.z; a=smoothstep(22.0,12.0,d)*smoothstep(0.6,2.0,d)*(0.45+0.55*sin(time*1.3+sd*60.0)); h=sd; gl_PointSize=(0.05+sd*0.07)*uS/max(d,0.5); }', fragmentShader: 'varying float a; varying float h; void main(){ float d=length(gl_PointCoord-0.5); float k=smoothstep(0.5,0.0,d); vec3 c=h<0.5?vec3(0.2,1.0,0.8):h<0.8?vec3(0.4,0.6,1.0):vec3(1.0,0.45,0.9); gl_FragColor=vec4(c*k*k*max(a,0.0)*1.3,1.0); }' });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; g.add(pts); }
  // 큰 버섯
  const big = spots(74, (x, z, zn, y) => y > 0.9 && y < 9 && clear(x, z) && (zn === 'glowwood' || (zn === 'starlake' && rn() < 0.5) || (zn === 'abyss_gate' && rn() < 0.4) || rn() < 0.05), 5.2);
  const mA = [], mB = []; for (const b of big) { const s = 0.55 + rn() * rn() * 1.5, c = PAL[Math.floor(rn() * 3.4)], o = { ...b, y: b.y - 0.25, ry: rn() * 6.28, s, c }; (rn() < 0.55 ? mA : mB).push(o); W.grid.add({ x: b.x, z: b.z, r: 0.55 * s }); O.glows.push({ x: b.x, y: b.y + 4.4 * s, z: b.z, i: 26 * s, d: 15 + 5 * s, c, w: s }); }
  const mm = glowMat('mush', { side: THREE.DoubleSide, fade: true }); inst(mushGeo(false), mm, mA, 130, true); inst(mushGeo(true), mm, mB, 130, true);
  // 수정 군락
  const cr = spots(66, (x, z, zn, y) => y > 0.8 && y < 14 && clear(x, z) && (zn === 'crystal' || rn() < 0.07), 4.4, big), cA = [], cB = [];
  for (const b of cr) { const s = 0.6 + rn() * rn() * 2.1, c = [0x58c8ff, 0x8a7cff, 0x50ffe0, 0xe070ff][Math.floor(rn() * 4)], o = { ...b, ry: rn() * 6.28, s, c }; (rn() < 0.5 ? cA : cB).push(o); W.grid.add({ x: b.x, z: b.z, r: 0.75 * s }); O.glows.push({ x: b.x, y: b.y + 2.4 * s, z: b.z, i: 20 * s, d: 13 + 4 * s, c, w: s * 0.9 }); }
  const cm = glowMat('crys', { flat: true, rim: 0.9, fade: true }); inst(crystalGeo(8, 1), cm, cA, 130, true); inst(crystalGeo(6, 4), cm, cB, 130, true);
  // 잔 식물
  const lite = A.low ? 0.5 : 1;
  inst(fernGeo(), glowMat('fern', { side: THREE.DoubleSide, sway: 0.12 }), spots(Math.round(900 * lite), (x, z, zn, y) => y > 0.6 && y < 8 && Math.hypot(x - TP.x, z - TP.z) > 16 && rn() < ({ glowwood: 1, starlake: 0.8, abyss_gate: 0.6 }[zn] || 0.12), 1.1).map(b => ({ ...b, y: b.y - 0.03, ry: rn() * 6.28, s: 0.8 + rn() * 1.1, c: C.setHSL(0.42 + rn() * 0.16 + (rn() < 0.12 ? 0.3 : 0), 0.75, 0.42 + rn() * 0.12).getHex() })), 60, false);
  inst(smallMush(), glowMat('smush'), spots(Math.round(260 * lite), (x, z, zn, y) => y > 0.6 && y < 9 && Math.hypot(x - TP.x, z - TP.z) > 19 && rn() < ({ glowwood: 1, abyss_gate: 0.7, starlake: 0.6 }[zn] || 0.2), 1.6).map(b => ({ ...b, ry: rn() * 6.28, s: 0.8 + rn() * 1.2, c: PAL[Math.floor(rn() * 5)] })), 62, false);
  inst(vineGeo(), glowMat('vine', { sway: 0.03, hang: true }), Array.from({ length: Math.round(190 * lite) }, () => { const a = rn() * 6.28, r = Math.sqrt(rn()) * 92, x = AB.x + Math.cos(a) * r, z = AB.z + Math.sin(a) * r; return { x, z, y: ceilH(x, z) + 0.3, s: 0.7 + rn() * 1.5, ry: rn() * 6, c: PAL[Math.floor(rn() * 3)] }; }), 110, false);
  const sp = spireGeo(), sm = glowMat('spire', { fade: true });
  inst(sp, sm, spots(95, (x, z, zn, y) => y > 0.8 && clear(x, z) && (Math.hypot(x - AB.x, z - AB.z) > 78 || rn() < 0.12), 4.5, [...big, ...cr]).map(b => { const s = 0.5 + rn() * 1.3; W.grid.add({ x: b.x, z: b.z, r: 0.85 * s }); return { ...b, y: b.y - 0.4, ry: rn() * 6, s: new THREE.Vector3(s, s * (0.6 + rn() * 0.9), s) }; }), 120, true);
  inst(sp, sm, Array.from({ length: 130 }, () => { const a = rn() * 6.28, r = Math.sqrt(rn()) * 100, x = AB.x + Math.cos(a) * r, z = AB.z + Math.sin(a) * r, s = 0.6 + rn() * 1.7; return { x, z, y: ceilH(x, z) + 0.6, rx: Math.PI, ry: rn() * 6, s: new THREE.Vector3(s, s * (0.7 + rn() * 1.1), s) }; }), 120, false);
  buildLake(); buildTemple(); buildSteles(); buildExit(); buildNodes([...big, ...cr]);
  // 식물·수정의 빛이 땅에 번진 모습을 정점색에 굽는다 (실제 조명 없이 공짜로 얻는 빛 웅덩이)
  { const col = W.abyssTerrain[0].geometry.attributes.color, p = W.abyssTerrain[0].geometry.attributes.position, L = [...O.glows, ...BRAZ.map(b => ({ x: b.x, z: b.z, d: 11, c: 0x50e0e0, w: 1 })), { x: TP.x, z: TP.z, d: 22, c: 0x3098b0, w: 1.2 }].map(g => ({ x: g.x, z: g.z, R: g.d * 0.62, k: Math.min(1.7, g.w) * 1.5, c: new THREE.Color(g.c) }));
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let a = 0, b = 0, c = 0; for (const g of L) { const d = Math.hypot(x - g.x, z - g.z); if (d > g.R) continue; const k = Math.pow(1 - d / g.R, 2) * g.k; a += g.c.r * k; b += g.c.g * k; c += g.c.b * k; } col.setXYZ(i, col.getX(i) + a, col.getY(i) + b, col.getZ(i) + c); } }
}
function ceilH(x, z) { const r = Math.hypot(x - AB.x, z - AB.z), k = clamp((r - 60) / 60, 0, 1); return 36 + fbm(x * 0.04, z * 0.04) * 6 + fbm(x * 0.14, z * 0.14) * 1.4 - k * k * 14; }

function buildLake() {
  const L = AZONES.starlake, geo = new THREE.CircleGeometry(33, 48); geo.rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), fog: true, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vW; varying float vD; attribute float dep;
      #include <fog_pars_vertex>
      void main(){ vD=dep; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float time; varying vec3 vW; varying float vD;
      #include <fog_pars_fragment>
      float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      vec2 cell(vec2 p){ vec2 i=floor(p),f=fract(p); float a=8.0,b=8.0; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h2(i+g),h2(i+g+7.7)); o=0.5+0.5*sin(time*0.55+6.28*o); float d=length(g+o-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return vec2(a,b); }
      void main(){
        vec3 v=normalize(cameraPosition-vW); vec2 w=vec2(sin(vW.x*0.7+time*0.8)+sin(vW.z*1.1-time*0.6),cos(vW.z*0.8+time*0.7)+cos(vW.x*1.2-time*0.5))*0.035;
        vec3 n=normalize(vec3(w.x,1.0,w.y)); float F=0.04+0.96*pow(clamp(1.0-dot(n,v),0.0,1.0),5.0);
        vec2 c=cell(vW.xz*0.55); float ca=smoothstep(0.16,0.0,c.y-c.x);
        vec3 col=mix(vec3(0.05,0.62,0.66),vec3(0.015,0.1,0.26),smoothstep(0.1,2.6,vD));
        col+=vec3(0.1,0.75,0.8)*ca*0.35*smoothstep(3.4,0.4,vD);
        vec3 r=reflect(-v,n); vec2 sp=r.xz/max(r.y,0.12)*7.0+vW.xz*0.12; vec2 si=floor(sp); float s=h2(si); vec2 so=vec2(h2(si+3.1),h2(si+9.2)); float st=step(0.8,s)*smoothstep(0.22,0.0,length(fract(sp)-so))*(0.5+0.5*sin(time+s*60.0));
        col+=vec3(0.3,0.85,1.0)*st*(0.35+F); col=mix(col,vec3(0.07,0.2,0.32),F*0.6);
        float sh=smoothstep(0.42,0.0,vD); col+=vec3(0.2,1.0,0.85)*sh*(0.55+0.45*sin(time*1.4+vW.x*0.8+vW.z*0.6))*0.8;
        gl_FragColor=vec4(col,mix(0.72,0.97,smoothstep(0.0,1.4,vD)));
        #include <fog_fragment>
      }` });
  m.uniforms.time = timeU; m.uniforms.fogA = { value: ATM.a }; m.uniforms.fogB = { value: ATM.b };
  // 물결 원 안쪽을 촘촘하게 나눠 깊이를 정점에 굽는다
  const g2 = new THREE.PlaneGeometry(70, 70, 48, 48); g2.rotateX(-Math.PI / 2); const p = g2.attributes.position, d = new Float32Array(p.count); for (let i = 0; i < p.count; i++) d[i] = Math.max(0, -H(p.getX(i) + L.x, p.getZ(i) + L.z)); g2.setAttribute('dep', new THREE.BufferAttribute(d, 1));
  const lake = new THREE.Mesh(g2, m); lake.position.set(L.x, 0.02, L.z); lake.renderOrder = 2; O.group.add(lake);
  O.glows.push({ x: L.x, y: 2, z: L.z, i: 40, d: 40, c: 0x30d8e0, w: 1.4 });
  // 빛의 폭포
  const fm = new THREE.ShaderMaterial({ uniforms: { time: timeU }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; void main(){ vU=uv; vec3 p=position; p.x+=sin(uv.y*9.0)*0.2; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }', fragmentShader: 'uniform float time; varying vec2 vU; float h(float x){return fract(sin(x*91.7)*4371.3);} void main(){ float c=floor(vU.x*26.0); float s=fract(vU.y*(1.2+h(c))+time*(0.55+h(c+3.0)*0.5)+h(c+7.0)); float a=pow(1.0-abs(s-0.5)*2.0,2.0)*(0.35+0.65*h(c+1.0)); float e=smoothstep(0.0,0.25,vU.x)*smoothstep(1.0,0.75,vU.x)*smoothstep(1.0,0.9,vU.y); gl_FragColor=vec4(mix(vec3(0.1,0.7,0.9),vec3(0.7,1.0,1.0),a)*(a*0.8+0.12)*e*0.75,1.0); }' });
  for (const [dx, dz, w, ry] of [[-9, -7, 6, 0.7], [-10.5, -5, 4, 1.3]]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, 36, 4, 12), fm); f.position.set(L.x + dx, 18, L.z + dz); f.rotation.y = ry; f.renderOrder = 3; O.group.add(f); }
  O.fall = { x: L.x - 9.5, z: L.z - 6 };
}
function stoneMat() { if (O.stone) return O.stone; O.stone = new THREE.MeshStandardMaterial({ color: 0x6a7086, roughness: 0.9, map: (A.world.tex.stone || A.world.tex.rock)?.d || null, normalMap: (A.world.tex.stone || A.world.tex.rock)?.n || null }); O.stone.onBeforeCompile = (sh) => camFadeFrag(sh, '0.5', '1.7'); O.stone.customProgramCacheKey = () => 'abstone'; return O.stone; }
function runeMat(c) { return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }); }
function solid(g, r, gg, b) { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, r, gg, b); return g; }
function buildTemple() {
  const W = A.world, y = H(TP.x, TP.z), M = stoneMat(), add = (geo, x, yy, z, ry = 0) => { const m = new THREE.Mesh(geo, M); m.position.set(TP.x + x, y + yy, TP.z + z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; O.group.add(m); return m; };
  add(new THREE.CylinderGeometry(17, 18.5, 0.5, 40), 0, -0.13, 0);
  const col = new THREE.CylinderGeometry(0.8, 0.95, 9, 10), cap = new THREE.BoxGeometry(2.4, 0.6, 2.4), rg = new THREE.TorusGeometry(0.93, 0.05, 6, 20);
  O.runes = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + 0.15, x = Math.cos(a) * 16.4, z = Math.sin(a) * 16.4, br = i === 2 || i === 6; const c = add(col, x, br ? 1.7 : 4.5, z); if (br) c.scale.y = 0.4; else add(cap, x, 9.2, z, a); add(cap, x, 0.25, z, a); W.grid.add({ x: TP.x + x, z: TP.z + z, r: 1.15 });
    const r = new THREE.Mesh(rg, runeMat(0x30ffe0)); r.rotation.x = Math.PI / 2; r.position.set(TP.x + x, y + 2.4, TP.z + z); O.group.add(r); O.runes.push(r); }
  for (let i = 0; i < 4; i++) { const a = (i + 3.5) / 9 * 6.2832 + 0.15, x = Math.cos(a) * 16.4, z = Math.sin(a) * 16.4; const b = add(new THREE.BoxGeometry(11.6, 0.9, 1.6), x, 9.9, z, -a + Math.PI / 2); b.position.y = y + 9.9; }
  // 바닥의 원형 문양
  const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.translate(256, 256); x.strokeStyle = '#fff'; x.lineWidth = 5; for (const r of [240, 222, 150, 70]) { x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); } x.lineWidth = 4; for (let i = 0; i < 24; i++) { x.save(); x.rotate(i / 24 * 6.2832); x.beginPath(); x.moveTo(0, -214); x.lineTo(i % 2 ? 9 : -9, -190); x.lineTo(0, -166); if (i % 3 === 0) { x.moveTo(-10, -160); x.lineTo(10, -160); } x.stroke(); x.restore(); } for (let k = 0; k < 3; k++) { x.beginPath(); for (let i = 0; i < 3; i++) { const a = k * 0.7 + i * 2.0944; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 148, Math.sin(a) * 148); } x.closePath(); x.stroke(); } const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; })();
  O.sigil = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshBasicMaterial({ map: tex, color: 0x30ffe0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); O.sigil.rotation.x = -Math.PI / 2; O.sigil.position.set(TP.x, y + 0.16, TP.z); O.sigil.renderOrder = 2; O.group.add(O.sigil);
  // 화로 셋
  O.braz = BRAZ.map((b, i) => { const g = new THREE.Group(); g.position.set(b.x, y + 0.1, b.z); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 1.5, 8), M); p.position.y = 0.75; const w = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.5, 0.5, 10), M); w.position.y = 1.7; g.add(p, w); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); const c = new THREE.Mesh(solid(crystalGeo(5, 2 + i), 0.15, 0.75, 1), glowMat('crys', { flat: true, rim: 0.9, fade: true })); c.scale.setScalar(0.42); c.position.y = 1.85; c.visible = false; g.add(c); O.group.add(g); W.grid.add({ x: b.x, z: b.z, r: 0.9 }); return { g, c, x: b.x, z: b.z, y: y + 2.6 }; });
}
function buildSteles() {
  const M = stoneMat(); O.stl = STELES.map((s, i) => { const y = H(s.x, s.z), m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.4, 0.45), M); m.position.set(s.x, y + 1.5, s.z); m.rotation.set(-0.06, Math.atan2(AB.x - s.x, AB.z - s.z), 0.05); m.castShadow = true; O.group.add(m);
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 5; for (let r = 0; r < 6; r++) for (let k = 0; k < 3; k++) { const px = 24 + k * 34, py = 22 + r * 38; x.beginPath(); for (let q = 0; q < 4; q++) x[q ? 'lineTo' : 'moveTo'](px + ((r * 7 + k * 13 + q * 11 + i * 5) % 22), py + q * 8); x.stroke(); }
    const r = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0x60e0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); r.position.z = 0.235; m.add(r); A.world.grid.add({ x: s.x, z: s.z, r: 0.8 }); O.glows.push({ x: s.x, y: y + 2, z: s.z, i: 14, d: 11, c: 0x60d0ff, w: 1.1 }); return r; });
}
function shaftMesh(h, r, col, k) { const m = new THREE.ShaderMaterial({ uniforms: { time: timeU, c: { value: new THREE.Color(col) }, k: { value: k } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; varying vec3 vN,vV; void main(){ vU=uv; vec4 m=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float time,k; uniform vec3 c; varying vec2 vU; varying vec3 vN,vV; void main(){ float f=pow(abs(dot(vN,vV)),2.0); float s=0.65+0.35*sin(vU.x*50.0+time*0.3)*sin(vU.x*23.0-time*0.2); gl_FragColor=vec4(c*f*s*k*smoothstep(0.0,0.25,vU.y)*(0.4+0.6*vU.y),1.0); }' }); const g = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, h, 28, 1, true), m); g.position.y = h / 2; g.renderOrder = 3; return g; }
function buildExit() {
  const y = H(EXIT.x, EXIT.z), g = new THREE.Group(); g.position.set(EXIT.x, y, EXIT.z); const M = stoneMat();
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (i % 3) * 0.15, 0), M); m.position.set(Math.cos(a) * 3, 0.2, Math.sin(a) * 3); m.castShadow = true; g.add(m); }
  g.add(shaftMesh(36, 3.4, 0xbfe4ff, 0.32)); const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 36, 5), new THREE.MeshStandardMaterial({ color: 0xa08a58, roughness: 1 })); rope.position.y = 18; g.add(rope); O.group.add(g); O.glows.push({ x: EXIT.x, y: y + 4, z: EXIT.z, i: 34, d: 20, c: 0xc8e4ff, w: 2 });
}
// 섬 쪽 입구: 광산 협곡의 수정벽 → 부수면 빛나는 갱도
function buildGate() {
  const y = H(GATE.x, GATE.z), g = new THREE.Group(); g.position.set(GATE.x, y, GATE.z); A.scene.add(g); O.gate = g;
  const rock = new THREE.MeshStandardMaterial({ color: 0x5a5450, roughness: 1, flatShading: true }), wood = new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.9 });
  for (let i = 0; i < 11; i++) { const a = i / 10 * Math.PI, m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 + (i % 3) * 0.35, 0), rock); m.position.set(Math.cos(a) * 3.3, Math.sin(a) * 3.5 + 0.2, 0.6 + (i % 2) * 0.5); m.rotation.set(i, i * 2, 0); m.castShadow = true; g.add(m); }
  for (const x of [-1.9, 1.9]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), wood); p.position.set(x, 1.6, -0.5); p.castShadow = true; g.add(p); } const b = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 0.45), wood); b.position.set(0, 3.4, -0.5); b.castShadow = true; g.add(b);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), new THREE.ShaderMaterial({ uniforms: { time: timeU }, side: THREE.DoubleSide, vertexShader: 'varying vec2 u; void main(){u=uv-0.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform float time; varying vec2 u; void main(){ float r=length(u)*2.0,a=atan(u.y,u.x); float s=0.5+0.5*sin(a*3.0+r*9.0-time*1.4); vec3 c=mix(vec3(0.0,0.02,0.05),vec3(0.05,0.55,0.7),pow(r,2.0)*(0.35+0.65*s)); gl_FragColor=vec4(c,1.0);} ' })); hole.position.set(0, 1.5, 0.45); hole.rotation.y = Math.PI; g.add(hole); O.hole = hole;
  O.wall = new THREE.Mesh(mergeGeometries([crystalGeo(8, 1), crystalGeo(7, 3).translate(1.3, 0, 0.1), crystalGeo(7, 5).translate(-1.3, 0, 0.1)]), glowMat('crys', { flat: true, rim: 0.9, fade: true })); O.wall.scale.setScalar(0.95); O.wall.position.z = -0.4; const cc = new Float32Array(O.wall.geometry.attributes.position.count * 3); for (let i = 0; i < cc.length; i += 3) { cc[i] = 0.25; cc[i + 1] = 0.75; cc[i + 2] = 1; } O.wall.geometry.setAttribute('color', new THREE.BufferAttribute(cc, 3)); g.add(O.wall);
  for (const [x, r] of [[-3, 1.4], [3, 1.4], [0, 1.6]]) A.world.grid.add({ x: GATE.x + x, z: GATE.z + (x ? 0.8 : 1.4), r });
  O.wallHp = 4;
}

// ---------- 자원
function buildNodes(used) {
  const W = A.world, mk = (type, geo, mat, list, o) => { const im = inst(geo, mat, list, 75, false); list.forEach((b, i) => { const base = new THREE.Matrix4().compose(new THREE.Vector3(b.x, b.y, b.z), new THREE.Quaternion().setFromAxisAngle(UP, b.ry), new THREE.Vector3().setScalar(b.s)), zero = new THREE.Matrix4().makeScale(0, 0, 0); const n = { type, gen: 'abyss', x: b.x, z: b.z, y: b.y, charges: o.ch, max: o.ch, timer: 0, regrow: o.re, r: o.r, tier: o.tier || 0, show: (a) => { im.setMatrixAt(i, a ? base : zero); im.instanceMatrix.needsUpdate = true; } }; W.nodes.push(n); W.nodeGrid.add(n); O.nodes.push(n); if (o.solid) W.grid.add({ x: b.x, z: b.z, r: o.solid * b.s, node: n }); }); return im; };
  const S = (n, f, r, c) => spots(n, f, r, used).map(b => ({ ...b, ry: rn() * 6.28, s: 0.9 + rn() * 0.4, c: c[Math.floor(rn() * c.length)] })), ok = (y) => y > 0.7 && y < 10;
  // 빛버섯: 통통한 등불 모양
  { const P = []; const s = new THREE.CylinderGeometry(0.12, 0.17, 0.5, 7, 1, true); s.translate(0, 0.25, 0); P.push(tag(s, 0xe8e0f0, 0.3)); const c = new THREE.SphereGeometry(0.36, 12, 7, 0, 6.3, 0, 1.9); c.scale(1, 0.95, 1); c.translate(0, 0.52, 0); P.push(tag(c, 0xffffff, (x, y) => y > 0.8 ? 0.4 : 1.1)); mk('glowcap', mergeGeometries(P), glowMat('ncap'), S(46, (x, z, zn, y) => ok(y) && clear(x, z) && (zn === 'glowwood' || rn() < 0.15), 4, [0xffc850, 0xffa040, 0xffe070]), { ch: 1, re: 80, r: 0.7 }); }
  // 빛이끼: 실이 늘어진 더미
  { const P = []; for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt(i / 16) * 0.5, b = new THREE.ConeGeometry(0.05, 0.55 + (i % 4) * 0.16, 3, 1, true); b.translate(0, 0.28, 0); b.rotateZ(Math.cos(a) * r); b.rotateX(Math.sin(a) * r); b.translate(Math.cos(a) * r, 0, Math.sin(a) * r); P.push(tag(b, 0xffffff, (x, y) => 0.2 + y * 1.5)); } mk('glowmoss', mergeGeometries(P), glowMat('nmoss', { sway: 0.15 }), S(40, (x, z, zn, y) => ok(y) && clear(x, z) && (zn === 'glowwood' || zn === 'starlake' || rn() < 0.1), 4, [0x60ffb0, 0x40e8d8]), { ch: 1, re: 90, r: 0.7 }); }
  // 달은 광맥·빛수정
  { const P = [], r = new THREE.IcosahedronGeometry(0.85, 1), p = r.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + fbm(p.getX(i) * 2 + 3, p.getZ(i) * 2 + p.getY(i)) * 0.3; p.setXYZ(i, p.getX(i) * k, Math.max(-0.2, p.getY(i) * 0.8 * k), p.getZ(i) * k); } r.computeVertexNormals(); P.push(tag(r, 0x343850, 0)); for (let i = 0; i < 11; i++) { const a = i * 2.4, e = 0.25 + (i % 4) * 0.28, n = new THREE.OctahedronGeometry(0.13 + (i % 3) * 0.04, 0); n.translate(Math.cos(a) * Math.cos(e) * 0.86, Math.sin(e) * 0.7, Math.sin(a) * Math.cos(e) * 0.86); P.push(tag(n, 0xe8f2ff, 0.85)); } mk('moon', mergeGeometries(P), glowMat('nmoon', { flat: true }), S(34, (x, z, zn, y) => ok(y) && clear(x, z) && (zn === 'crystal' || (zn === 'temple' && rn() < 0.5) || rn() < 0.04), 4.5, [0xffffff]), { ch: 3, re: 240, r: 1, tier: 3, solid: 0.8 }); }
  mk('lumen', crystalGeo(5, 7).scale(0.42, 0.42, 0.42), glowMat('crys', { flat: true, rim: 0.9, fade: true }), S(28, (x, z, zn, y) => ok(y) && clear(x, z) && (zn === 'crystal' || zn === 'temple' || rn() < 0.12), 4.5, [0xfff0a0, 0xffe060]), { ch: 2, re: 220, r: 0.9, tier: 3 });
}

// ---------- 수호자 골렘 (절차적으로 조립한 바위 거인)
function buildGolem(size, en) {
  const k = size / 5.2, root = new THREE.Group(), rock = new THREE.MeshStandardMaterial({ color: 0x4c5268, roughness: 0.95, flatShading: true, map: null }), cry = new THREE.MeshStandardMaterial({ color: 0x40e8ff, emissive: 0x20c8f0, emissiveIntensity: 1.2, roughness: 0.2, flatShading: true }), core = new THREE.MeshBasicMaterial({ color: 0x9ffcff });
  const boulder = (r, sx, sy, sz, sd) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + fbm(p.getX(i) * 1.7 + sd, p.getZ(i) * 1.7 + p.getY(i) * 1.3) * 0.34; p.setXYZ(i, p.getX(i) * f * sx, p.getY(i) * f * sy, p.getZ(i) * f * sz); } g.computeVertexNormals(); const m = new THREE.Mesh(g, rock); m.castShadow = m.receiveShadow = true; return m; };
  const at = (m, x, y, z, p) => { m.position.set(x, y, z); p.add(m); return m; }, piv = (x, y, z, p) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
  const body = piv(0, 2.3, 0, root); at(boulder(0.85, 1.1, 0.8, 0.9, 1), 0, 0, 0, body); const chest = piv(0, 0.6, 0, body); at(boulder(1.25, 1.25, 1, 0.95, 5), 0, 0.75, 0, chest); at(boulder(0.7, 1, 0.9, 1, 9), -1.15, 1.35, 0, chest); at(boulder(0.7, 1, 0.9, 1, 11), 1.15, 1.35, 0, chest);
  const heart = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), core), 0, 0.8, 1.02, chest);
  const spike = (x, y, z, h, rz, rx, p) => { const m = new THREE.Mesh(new THREE.ConeGeometry(h * 0.2, h, 5), cry); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; p.add(m); };
  for (const [x, y, z, h, rz, rx] of [[-1.2, 2.1, -0.2, 1.3, 0.35, -0.2], [1.2, 2.1, -0.2, 1.5, -0.35, -0.2], [-0.5, 1.9, -0.7, 1.7, 0.15, -0.6], [0.45, 1.9, -0.7, 1.9, -0.15, -0.6], [0, 1.1, -1.1, 1.2, 0, -1.1], [-1.7, 1.6, 0, 0.9, 0.9, 0], [1.7, 1.6, 0, 0.9, -0.9, 0]]) spike(x, y, z, h, rz, rx, chest);
  const head = piv(0, 1.95, 0.35, chest); at(boulder(0.52, 1, 0.9, 1, 21), 0, 0, 0, head); for (const x of [-0.19, 0.19]) { const e = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), core); e.position.set(x, 0.05, 0.47); head.add(e); } spike(0, 0.55, 0, 0.6, 0, -0.2, head);
  const arm = (s) => { const u = piv(s * 1.55, 1.15, 0, chest); at(boulder(0.46, 0.9, 1.5, 0.9, 30 + s), 0, -0.65, 0, u); const f = piv(0, -1.35, 0, u); at(boulder(0.55, 0.95, 1.4, 0.95, 40 + s), 0, -0.6, 0, f); at(boulder(0.72, 1.05, 0.95, 1.1, 50 + s), 0, -1.45, 0.05, f); spike(s * 0.5, -1.0, 0, 0.8, -s * 1.1, 0, f); return [u, f]; };
  const leg = (s) => { const u = piv(s * 0.62, -0.25, 0, body); at(boulder(0.52, 1, 1.3, 1, 60 + s), 0, -0.6, 0, u); const f = piv(0, -1.15, 0, u); at(boulder(0.56, 1.05, 1.1, 1.25, 70 + s), 0, -0.45, 0.1, f); return [u, f]; };
  const J = { body, chest, head, heart, aL: arm(-1), aR: arm(1), lL: leg(-1), lR: leg(1), cry, core, rock };
  root.scale.setScalar(k); const w = new THREE.Group(); w.add(root); w.userData.mats = [rock]; w.userData.height = size; w.userData.J = J; return w;
}
const ez = (a, b, k) => a + (b - a) * k;
function golemPose(en, dt) {
  const J = en.model.userData.J, t = O.t, mv = clamp((en.mvS || 0) / 3, 0, 1), sp = t * 5.2, wk = Math.sin(sp) * 0.55 * mv, br = Math.sin(t * 1.4) * 0.03;
  let aLx = -wk * 0.7, aRx = wk * 0.7, aLz = -0.12, aRz = 0.12, fL = -0.35, fR = -0.35, ch = 0.12 + br, cy = Math.sin(sp) * 0.12 * mv, by = 2.3 + Math.abs(Math.cos(sp)) * 0.1 * mv, hd = -0.1;
  const w = en.state === 'windup', a = en.atk;
  if (en.rise > 0) { const k = clamp(en.rise / 3, 0, 1); by -= k * 1.35; ch += k * 0.9; hd += k * 0.5; aLx -= k * 0.5; aRx -= k * 0.5; }
  else if (en.shielded) { aLz = -1.0; aRz = 1.0; fL = fR = -1.2; ch = -0.18; hd = -0.35; by += Math.sin(t * 2) * 0.06; }
  else if (w && a === 'slam') { aLx = aRx = -2.9; fL = fR = -0.25; ch = -0.35; hd = -0.4; }
  else if (w && a === 'swipe') { aRx = -1.35; aRz = 1.15; cy = -0.75; }
  else if (w && a === 'spikes') { aRx = -2.6; fR = -0.4; ch = -0.12; cy = 0.25; }
  else if (en.state === 'recover') { if (a === 'slam') { aLx = aRx = -0.75; ch = 0.75; hd = 0.35; by -= 0.35; } else if (a === 'swipe') { aRx = -1.0; aRz = -0.7; cy = 0.75; } else { aRx = -0.6; ch = 0.5; } }
  const s = en.pose || (en.pose = { aLx, aRx, aLz, aRz, fL, fR, ch, cy, by, hd }), sw = Math.min(1, dt * (en.state === 'recover' ? 16 : 7)); for (const [k, v] of Object.entries({ aLx, aRx, aLz, aRz, fL, fR, ch, cy, by, hd })) s[k] = ez(s[k], v, sw);
  J.body.position.y = s.by; J.chest.rotation.set(s.ch, s.cy, 0); J.head.rotation.x = s.hd; J.aL[0].rotation.set(s.aLx, 0, s.aLz); J.aR[0].rotation.set(s.aRx, 0, s.aRz); J.aL[1].rotation.x = s.fL; J.aR[1].rotation.x = s.fR;
  J.lL[0].rotation.x = wk; J.lR[0].rotation.x = -wk; J.lL[1].rotation.x = Math.max(0, -wk) * 1.1; J.lR[1].rotation.x = Math.max(0, wk) * 1.1;
  const rage = en.hp < en.maxHp * 0.34, bt = 1 + Math.pow(Math.max(0, Math.sin(t * (rage ? 7 : 3.5))), 6) * 0.35; J.heart.scale.setScalar(bt); J.core.color.set(en.dead ? 0x203038 : en.vulnerable > 0 ? 0xffe080 : rage ? 0xff70c0 : 0x9ffcff); J.cry.emissive.set(en.dead ? 0x000000 : rage ? 0xe030a0 : 0x20c8f0); J.cry.emissiveIntensity = 0.9 + bt * 0.5;
}
function golemTick(en, dt) {
  golemPose(en, dt);
  if (en.rise > 0) { en.rise -= dt; en.shielded = true; en.moving = 0; if (Math.random() < 0.4) G.fx.burst(en.pos.x + rand(-2, 2), en.pos.y + 0.2, en.pos.z + rand(-2, 2), 2, 'dust'); if (en.rise <= 0) { en.shielded = false; en.aggro = true; en.state = 'chase'; en.cd = 1.2; sfx.roar(); G.shake(0.7); } return true; }
  if (!G.playerAlive()) { if (en.aggro || en.phase) resetGolem(en); return false; }
  // 보호막: 체력 2/3, 1/3 에서 기둥 셋을 불러낸다
  const ph = en.phase || 0;
  if (ph < 2 && en.hp < en.maxHp * (ph ? 0.34 : 0.67) && !en.shielded) {
    en.phase = ph + 1; en.shielded = true; if (en.tele) { G.fx.removeTele(en.tele); en.tele = null; } en.state = 'recover'; en.t = 1; en.vulnerable = 0; sfx.roar(); G.shake(0.6); A.toast('수호자가 수정 기둥에서 힘을 끌어온다 — 기둥을 부숴라!', 'big warn');
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + ph * 1.05, x = TP.x + Math.cos(a) * 9.5, z = TP.z + Math.sin(a) * 9.5, p = A.spawn('pillar', x, z, { aggro: false }); p.zoneTag = 'boss'; O.pillars.push(p); G.fx.burst(x, H(x, z) + 1, z, 20, 'stone'); }
  }
  if (en.shielded) {
    O.pillars = O.pillars.filter(p => !p.dead); beams(en);
    if (!O.pillars.length) { en.shielded = false; en.vulnerable = 5; en.state = 'recover'; en.atk = 'slam'; en.t = 5; hideBeams(); sfx.heavy(); G.shake(0.6); A.toast('보호막이 깨졌다! 지금이다!', 'big good'); return false; }
    // 막 뒤에서도 바닥 수정으로 압박한다
    en.spT = (en.spT ?? 2) - dt; if (en.spT <= 0) { en.spT = en.phase > 1 ? 2.3 : 3.1; spikesAt(en, G.player.pos.x + G.player.vel.x * 0.6, G.player.pos.z + G.player.vel.z * 0.6, 1); }
    en.faceTo(G.player.pos.x, G.player.pos.z, dt, 2); en.moving = 0; return true;
  }
  return false;
}
function resetGolem(en) { for (const p of O.pillars) p.remove = true; O.pillars = []; hideBeams(); en.shielded = false; en.phase = 0; en.hp = en.maxHp; en.vulnerable = 0; en.aggro = false; en.state = 'wander'; for (const s of O.spikes) s.dead = true; }
function spikesAt(en, x, z, n) { for (let i = 0; i < n; i++) { const d = 0.75 + i * 0.13; O.spikes.push({ x, z, r: 1.7, t: d, hit: false, dmg: TYPES.golem.dmg.spikes }); G.fx.telegraph('ring', x, z, { r: 1.7, dur: d }); } }
function spikeLine(en) {
  const P = G.player.pos, yaw = Math.atan2(P.x - en.pos.x, P.z - en.pos.z), rage = en.phase > 1, fan = rage ? [-0.42, 0, 0.42] : [0];
  for (const f of fan) for (let i = 0; i < 7; i++) { const r = 3 + i * 2.1, x = en.pos.x + Math.sin(yaw + f) * r, z = en.pos.z + Math.cos(yaw + f) * r, d = 0.55 + i * 0.11; O.spikes.push({ x, z, r: 1.45, t: d, hit: false, dmg: TYPES.golem.dmg.spikes }); G.fx.telegraph('ring', x, z, { r: 1.45, dur: d }); }
}
function updSpikes(dt) {
  if (!O.spk) { O.spk = []; const g = crystalGeo(6, 3), m = glowMat('crys', { flat: true, rim: 0.9, fade: true }); const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = 0.12; c[i + 1] = 0.55; c[i + 2] = 0.95; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); for (let i = 0; i < 26; i++) { const s = new THREE.Mesh(g, m); s.visible = false; s.castShadow = true; O.group.add(s); O.spk.push(s); } }
  for (let i = O.spikes.length - 1; i >= 0; i--) { const s = O.spikes[i]; s.t -= dt; if (s.dead && !s.m) { O.spikes.splice(i, 1); continue; }
    if (s.t <= 0 && !s.hit) { s.hit = true; s.m = O.spk.find(m => !m.visible); if (s.m) { s.m.visible = true; s.m.position.set(s.x, H(s.x, s.z) - 0.2, s.z); s.m.rotation.y = Math.random() * 6; } G.fx.burst(s.x, H(s.x, s.z) + 0.3, s.z, 7, 'stone'); if (Math.random() < 0.5) sfx.stone(); const P = G.player.pos; if (Math.hypot(P.x - s.x, P.z - s.z) < s.r + 0.3 && P.y < H(s.x, s.z) + 1.6) G.hurtPlayer(s.dmg * G.mode.enemyDmg, { x: s.x, z: s.z }, 1.2, { name: '심연의 수호자' }); }
    if (s.hit) { const u = -s.t, k = u < 0.12 ? u / 0.12 : u < 0.8 ? 1 : 1 - (u - 0.8) / 0.4; if (s.m) s.m.scale.set(0.62, Math.max(0.01, k) * 0.7, 0.62); if (u > 1.2) { if (s.m) s.m.visible = false; O.spikes.splice(i, 1); } } }
}
function beams(en) { if (!O.beam) { O.beam = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0x60f0ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); O.group.add(m); return m; }); O.bub = new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 3), new THREE.ShaderMaterial({ uniforms: { time: timeU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n,v,p; void main(){ p=position; vec4 m=modelViewMatrix*vec4(position,1.0); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float time; varying vec3 n,v,p; void main(){ float f=pow(clamp(1.0 - abs(dot(normalize(n), v)), 0.0, 1.0), 2.2); float h=0.5+0.5*sin(p.y*5.0-time*4.0)*sin(p.x*4.0+time*2.0); gl_FragColor=vec4(vec3(0.15,0.8,1.0)*(f*1.1+h*0.1),1.0); }' })); O.group.add(O.bub); }
  O.bub.visible = true; O.bub.position.set(en.pos.x, en.pos.y + 2.8, en.pos.z); O.beam.forEach((m, i) => { const p = O.pillars[i]; m.visible = !!p; if (!p) return; const a = V.set(p.pos.x, p.pos.y + 3.2, p.pos.z), b = S3.set(en.pos.x, en.pos.y + 3, en.pos.z); m.position.copy(a).add(b).multiplyScalar(0.5); const L = a.distanceTo(b); m.scale.set(1 + Math.sin(O.t * 20 + i) * 0.3, L, 1 + Math.sin(O.t * 20 + i) * 0.3); m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); }); }
function hideBeams() { if (O.beam) { O.beam.forEach(m => m.visible = false); O.bub.visible = false; } }
Object.assign(TYPES, {
  golem: { wallDmg: 60, name: '심연의 수호자', size: 5.2, hp: 3400, walk: 1.8, run: 3.7, r: 1.7, detect: 40, boss: true, attacks: ['slam', 'swipe', 'spikes'], dmg: { slam: 58, swipe: 44, spikes: 34 }, drops: { abyss_heart: 1, moon_ore: 6, lumen: 6, spirit_dust: 4 }, bob: 0, score: 1200, build: buildGolem, tick: golemTick,
    choose: (en, d) => d < 4.4 && en.cd <= 0 && Math.random() < 0.45 ? 'slam' : d < 3.7 ? 'swipe' : en.cd <= 0 && d > 4 && d < 19 ? 'spikes' : null,
    start: (en, k) => { if (k !== 'spikes') return false; en.t = en.phase > 1 ? 0.55 : 0.8; en.cd = en.phase > 1 ? 2.6 : 3.8; return true; },
    strike: (en) => { if (en.atk === 'slam') en.cd = 2.2; if (en.atk !== 'spikes') return false; spikeLine(en); en.lunge = 0.3; sfx.heavy(); G.shake(0.35); en.state = 'recover'; en.t = 1.0; return true; } },
  pillar: { name: '수정 기둥', size: 3.6, hp: 220, walk: 0, run: 0, r: 0.9, detect: 0, static: true, attacks: [], dmg: {}, drops: { lumen: 1 }, bob: 0, score: 0, build: (size) => { const m = new THREE.Mesh(crystalGeo(6, 5), new THREE.MeshStandardMaterial({ color: 0x60e8ff, emissive: 0x20b0e0, emissiveIntensity: 0.8, flatShading: true, roughness: 0.25 })); m.castShadow = true; const g = new THREE.Group(); g.add(m); g.userData.mats = [m.material]; m.material.userData.glow = new THREE.Color(0x20b0e0); m.material.userData.glowK = 0.9; g.userData.height = size; return g; } },
});
// 수정 멧돼지 등의 수정 가시
TYPES.crystalboar.deco = (en) => { const m = new THREE.MeshStandardMaterial({ color: 0x60d8ff, emissive: 0x2090e0, emissiveIntensity: 1, flatShading: true, roughness: 0.2 }), h = en.model.userData.height || 1.2; for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.45 + (i % 3) * 0.16, 5), m); c.position.set((i % 2 ? 0.16 : -0.16), h * 0.93, -0.55 + i * 0.17); c.rotation.set(-0.35, 0, i % 2 ? -0.35 : 0.35); en.model.add(c); } };

export const POP = [
  { type: 'glowrabbit', zone: 'glowwood', n: 5 }, { type: 'glowdeer', zone: 'glowwood', n: 3 }, { type: 'glowdeer', zone: 'starlake', n: 2 }, { type: 'gloomwolf', zone: 'glowwood', n: 3 }, { type: 'gloomwolf', zone: 'crystal', n: 2 },
  { type: 'crystalboar', zone: 'crystal', n: 4 }, { type: 'palecroc', zone: 'starlake', n: 2 }, { type: 'glowbat', zone: 'crystal', n: 1 }, { type: 'glowbat', zone: 'abyss_gate', n: 1 }, { type: 'gloomsaber', zone: 'temple', n: 1 },
].map(p => ({ ...p, under: true }));

// ---------- 출입
function travel(down) {
  if (O.busy) return; O.busy = true; const f = document.getElementById('fade'); if (f) { f.style.transition = 'opacity .45s'; f.style.opacity = 1; } sfx.dawn?.(); G.invuln = 3;
  setTimeout(() => { if (down) build(); const to = down ? { x: EXIT.x, z: EXIT.z - 5 } : { x: GATE.x, z: GATE.z - 5 }; const P = G.player.pos; P.set(to.x, H(to.x, to.z), to.z); G.player.vel.set(0, 0, 0); G.player.vy = 0; A.look(Math.PI); if (down) A.populate(); for (const p of G.pets || []) if (p.mode === 'follow') p.pos.set(P.x + 1.5, 0, P.z + 1.5); G.boss = null; A.save();
    setTimeout(() => { if (f) { f.style.opacity = 0; setTimeout(() => f.style.transition = '', 500); } O.busy = false; if (down && !O.seen) { O.seen = true; A.toast('빛나는 심연', 'big'); } }, 420); }, 480);
}
const Abyss = {
  init(g, api) { G = g; A = api; buildGate(); g.Abyss = Abyss; Abyss._O = O; },
  under: () => O.under, build, travel, current, target, CHAIN, st, GATE,
  onLoad() { O.stT = 0; if (G.flags.heartCharm) { G.maxHp += 30; } if (O.wall) O.wall.visible = !st().open; O.wallHp = 4; if (G.player && isAbyss(G.player.pos.x)) build(); },
  onReset() { resetFight(); },
  onKill(e) { if (e.type === 'golem') { const s = st(); s.wins++; e.vulnerable = 0; s.deadDay = G.day; s.braz = [0, 0, 0]; resetFight(true); A.toast('심연이 숨을 고른다. 거인의 가슴에서 심장이 굴러 나왔다.', 'big good'); sfx.level(); } },
  // 상호작용 (E)
  interact(P) {
    if (!O.under) {
      if (Math.hypot(P.x - GATE.x, P.z - GATE.z) > 4.6) return null; const s = st();
      if (!s.open) { const ok = G.player.item === 'iron_pick' || G.player.item === 'moon_pick'; return { kind: 'ev', label: ok ? `빛나는 수정벽 부수기 (${O.wallHp}번 더)` : '빛나는 수정벽 — 철 곡괭이를 손에 들어야 깰 수 있다', act: () => { if (!ok) { A.toast('돌도 청동도 튕겨 나온다. 철 곡괭이가 필요하다.', 'warn'); return; } sfx.stone(); G.fx.burst(GATE.x, H(GATE.x, GATE.z) + 1.6, GATE.z - 1, 18, 'spark'); G.shake(0.25); if (--O.wallHp <= 0) { s.open = true; O.wall.visible = false; sfx.heavy(); G.shake(0.6); G.fx.burst(GATE.x, H(GATE.x, GATE.z) + 1.6, GATE.z - 1, 40, 'stone'); A.toast('수정벽이 무너졌다. 아래에서 빛이 올라온다…', 'big good'); A.save(); } } }; }
      if (G.finale) return { kind: 'none', label: '봉화를 지켜야 한다!' };
      return { kind: 'ev', label: '빛나는 심연으로 내려가기', act: () => travel(true) };
    }
    if (Math.hypot(P.x - EXIT.x, P.z - EXIT.z) < 3.6) return { kind: 'ev', label: '밧줄을 타고 섬으로 올라가기', act: () => { if (O.golem && !O.golem.dead && O.golem.aggro) { A.toast('수호자가 길을 막는다!', 'warn'); return; } travel(false); } };
    for (let i = 0; i < 3; i++) { const s = STELES[i]; if (Math.hypot(P.x - s.x, P.z - s.z) < 2.8) return { kind: 'ev', label: '비석 읽기', act: () => { const n = !st().steles[i]; st().steles[i] = 1; A.openSheet(`<h2 class="disp">${LORE[i][0]}</h2><p style="font-size:17px;line-height:1.8;margin:14px 0">${LORE[i][1]}</p><div class="row"><button class="btn pri" id="closeM">닫기</button></div>`); if (n) { sfx.level(); A.addItem('spirit_dust', 2); } } }; }
    if (O.braz) for (let i = 0; i < 3; i++) { const b = O.braz[i]; if (Math.hypot(P.x - b.x, P.z - b.z) < 2.6) { const s = st(); if (O.golem && !O.golem.dead) return null; if (s.braz[i]) return { kind: 'none', label: '화로가 빛나고 있다' }; if (G.day < s.deadDay + 3) return { kind: 'none', label: '화로가 식어 있다. 사흘은 지나야 다시 받아들인다' }; return { kind: 'ev', label: '빛수정 2개 바치기', act: () => { if (!(G.inv.lumen >= 2)) { A.toast('빛수정이 2개 필요하다', 'warn'); return; } G.inv.lumen -= 2; s.braz[i] = 1; sfx.fire(); G.fx.burst(b.x, b.y, b.z, 26, 'heal'); G.shake(0.2); A.renderInv(); if (s.braz.every(Boolean)) wake(); else A.toast(`신전이 낮게 울린다 (${s.braz.reduce((a, c) => a + c, 0)}/3)`); } }; } }
    return null;
  },
  // 매 게임 틱
  step(dt) {
    const P = G.player.pos, s = st(); O.t += dt; O.under = isAbyss(P.x); G.under = O.under;
    if (G.inv.heart_charm > 0 && !G.flags.heartCharm) { G.inv.heart_charm--; G.flags.heartCharm = true; G.maxHp += 30; G.hp += 30; A.toast('심장이 네 맥박에 맞춰 뛴다 — 최대 체력 +30, 심해의 군주가 약해진다', 'big good'); A.renderInv(); }
    // 곁가지 여정 진행
    O.stT = (O.stT || 0) - dt; if (O.stT <= 0) { O.stT = 0.4; if (unlocked()) { if (!s.told) { s.told = 1; A.toast('새 곁길 — 갱도 아래의 빛: 광산 협곡에서 푸른 빛이 새어 나온다', 'big good'); } const q = CHAIN[s.stage]; if (q && q.steps.every(x => (x.v() || 0) >= x.n)) { s.stage++; sfx.level(); A.toast(`심연의 여정 완료: ${q.title}`, 'big good'); for (const k in q.reward) A.addItem(k, q.reward[k], true); setTimeout(() => A.toast('보상: ' + A.costText(q.reward), 'good'), 900); const n = CHAIN[s.stage]; if (n) setTimeout(() => A.toast(`심연 — ${n.title}: ${n.story}`), 2300); else setTimeout(() => A.toast('심연의 이야기가 끝났다. 심장은 이제 네 것이다.', 'big good'), 2300); A.save(); } } }
    if (!O.under || !O.built) return;
    if (s.braz.every(Boolean) && (!O.golem || O.golem.remove)) wake();     // 불러오기 뒤에도 이어진다
    updSpikes(dt);
    // 가까운 빛 2개를 진짜 조명으로 (섬과 같은 불빛 묶음을 빌린다)
    O.lt = (O.lt || 0) - dt; if (O.lt <= 0) { O.lt = 0.25; O.near = O.glows.map(g => [g, Math.hypot(g.x - P.x, g.z - P.z) - g.w * 3]).filter(a => a[1] < 24).sort((a, b) => a[1] - b[1]).slice(0, 3).map(a => a[0]); }
    for (const g of O.near || []) G.builds.extra.push(g);
    if (O.golem && !O.golem.dead) G.builds.extra.unshift(Object.assign(O.gl || (O.gl = {}), { x: O.golem.pos.x + Math.sin(O.golem.yaw) * 2, y: O.golem.pos.y + 3.2, z: O.golem.pos.z + Math.cos(O.golem.yaw) * 2, i: 45, d: 22, pri: 4, c: O.golem.phase > 1 ? 0xff60c0 : 0x60e8ff }));
    if (Math.hypot(P.x - O.fall.x, P.z - O.fall.z) < 45 && Math.random() < 0.5) G.fx.burst(O.fall.x + rand(-2.5, 2.5), 0.2, O.fall.z + rand(-2.5, 2.5), 1, 'water');
    O.rumble -= dt; if (O.rumble < 0) { O.rumble = rand(35, 80); sfx.drum?.(0.18); }
    O.drip = (O.drip || 1) - dt; if (O.drip < 0) { O.drip = rand(0.8, 4); sfx.drip?.(); }
  },
  // 하늘 계산 뒤 매 프레임: 심연의 공기로 덮어쓴다
  frame(dt) {
    timeU.value += dt; const W = A.world, u = O.under;
    if (O.gate) O.gate.visible = !u && Math.hypot(G.player.pos.x - GATE.x, G.player.pos.z - GATE.z) < 160;
    if (O.group) O.group.visible = u; W.sky.visible = W.water.visible = W.stars.visible = !u;
    if (W.grass && u !== O.lastU) { if (u) { O.gv = W.grass.visible; W.grass.visible = false; } else if (O.lastU !== undefined) W.grass.visible = O.gv ?? true; O.lastU = u; }
    if (!u) return;
    A.pixU.value = A.renderer.domElement.height / (2 * Math.tan(A.camera.fov * Math.PI / 360));
    const f = A.scene.fog, zn = zoneAt(G.player.pos.x, G.player.pos.z), F = { glowwood: [0x06262e, 74], crystal: [0x10183c, 92], starlake: [0x062430, 88], temple: [0x10243a, 84], abyss_gate: [0x0a2432, 78] }[zn];
    O.fogC = O.fogC || new THREE.Color(F[0]); O.fogC.lerp(C.set(F[0]), Math.min(1, dt)); O.fogF = lerp(O.fogF ?? F[1], F[1], Math.min(1, dt)); f.color.copy(O.fogC); f.near = 8; f.far = O.fogF; A.scene.background = null; A.renderer.setClearColor(O.fogC, 1);
    W.sun.color.set(0x86b8ff); W.sun.intensity = 0.75; W.hemi.color.set(0x4aa0b8); W.hemi.groundColor.set(0x3a2458); W.hemi.intensity = zn === 'temple' ? 1.55 : 1.25; A.scene.environmentIntensity = 0.1; if (W.envI) W.envI.value = 0.1; W.exposure = 1.22;
    const P = G.player.pos; W.sun.position.set(P.x + 14, P.y + 68, P.z + 10); W.sun.target.position.set(P.x, P.y, P.z);
    W.skyU.golden.value = 0; ATM.a.x = 0; ATM.a.y = 1; ATM.a.z = 0; ATM.a.w = 0.32; ATM.b.x = 0.05; ATM.b.y = 0.3; ATM.b.z = 0.36; ATM.b.w = 2.4;
    const br = st().braz, fight = O.golem && !O.golem.dead; pulseU.value = fight && O.golem.shielded ? 0.8 + 0.4 * Math.abs(Math.sin(O.t * 5)) : 1;
    if (O.braz) O.braz.forEach((b, i) => { b.c.visible = !!br[i] || !!fight; b.c.rotation.y += dt; }); if (O.sigil) { const n = br[0] + br[1] + br[2]; O.sigil.rotation.z += dt * (fight ? 0.4 : 0.06); O.sigil.material.opacity = 0.18 + n * 0.14 + (fight ? 0.35 : 0); for (const r of O.runes) { r.material.opacity = 0.3 + n * 0.2 + Math.sin(O.t * 1.5) * 0.1; r.visible = r.position.distanceToSquared(A.camera.position) > 30; } }
    if (O.stl) O.stl.forEach((r, i) => r.material.opacity = st().steles[i] ? 0.45 : 0.75 + 0.25 * Math.sin(O.t * 2 + i));
  },
  dragonMul: () => G.flags.heartCharm ? 0.75 : 1,
};
function wake() {
  if (O.golem && !O.golem.dead && !O.golem.remove) return; const e = A.spawn('golem', TP.x, TP.z, { title: '심연의 수호자', bossId: 'abyssGuardian' }); e.zoneTag = 'boss'; e.rise = 3; e.shielded = true; e.yaw = 0; O.golem = e; G.boss = e; G.shake(0.8); sfx.heavy(); setTimeout(() => sfx.roar(), 900); A.toast('화로 셋이 타오른다. 바위가 일어선다!', 'big warn');
}
function resetFight(won) { for (const p of O.pillars) p.remove = true; O.pillars = []; hideBeams(); if (O.spk) for (const s of O.spk) s.visible = false; O.spikes = []; if (!won) O.golem = null; }
export default Abyss;
