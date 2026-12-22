// 1인칭 손·무기 (FPS 게임처럼 카메라에 붙여 그린다). 3인칭 몸의 팔은 1인칭에서 숨긴다.
import * as THREE from 'three';
import { WEAPONS } from './actors.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const lerp = (a, b, t) => a + (b - a) * t;
const BOW_L = [0.3, 0.1, -0.25];   // 활 쥔 왼팔 회전 (자세·조준 계산이 같은 값을 쓴다)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, -1), _Y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
const BOW_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.42, -0.3));   // 활은 위쪽을 오른쪽으로 살짝 눕힌다
export class ViewModel {
  constructor(camera) {
    this.cam = camera; this.g = new THREE.Group(); this.g.visible = false; camera.add(this.g);
    // 피부: 살짝 비치는 듯한 부드러운 결 (sheen), 가죽 감개·털 소매
    const skin = new THREE.MeshPhysicalMaterial({ color: 0xc08560, roughness: 0.58, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffb08a), clearcoat: 0.05 });
    const wrap = new THREE.MeshStandardMaterial({ color: 0x5b3b24, roughness: 0.92 });
    const fur = new THREE.MeshStandardMaterial({ color: 0x6e5238, roughness: 1 });
    this.mats = { skin, wrap, fur };
    this.R = this.makeArm(1); this.L = this.makeArm(-1); this.g.add(this.R, this.L);
    this.item = null; this.off = null; this.t = 0;
    // 투석끈: 손가락에 건 두 가닥 끈 + 가죽 주머니 + 돌 (손에서 늘어져 흔들린다)
    {
      const g = new THREE.Group(), cordM = new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.95 }), leather = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.85 }), rock = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.9 });
      for (const sx of [-1, 1]) { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(sx * 0.012, -0.075, 0.004), new THREE.Vector3(sx * 0.03, -0.16, 0)]); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.0035, 5), cordM)); }
      const pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65), leather); pouch.scale.set(0.045, 0.03, 0.035); pouch.position.y = -0.16; g.add(pouch);
      const st = new THREE.Mesh(new THREE.IcosahedronGeometry(0.024, 1), rock); st.position.y = -0.16; st.scale.set(1, 0.85, 0.95); g.add(st); this.slingStone = st;
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      g.visible = false; this.g.add(g); this.sling = g;
    }
    // 활: 손잡이 + 휜 두 활대 + 당기면 늘어나는 시위 + 화살 (활 좌표: Y=위, -Z=앞)
    {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 }), grip = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.95 });
      const H = 0.34, B = 0.085, pts = []; for (let i = 0; i <= 16; i++) { const y = -H + 2 * H * i / 16, t = Math.abs(y) / H; pts.push(new THREE.Vector3(0, y, B * t * t - 0.012 * (1 - t))); }
      const limb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 7);
      // 활대는 가운데가 두껍고 끝이 가늘게
      const pa = limb.attributes.position, c0 = new THREE.Vector3(); for (let i = 0; i < pa.count; i++) { const y = pa.getY(i), t = Math.min(1, Math.abs(y) / H), k = 1.35 - t * 0.75; c0.set(0, y, B * t * t - 0.012 * (1 - t)); pa.setXYZ(i, c0.x + (pa.getX(i) - c0.x) * k, y, c0.z + (pa.getZ(i) - c0.z) * k); }
      limb.computeVertexNormals(); g.add(new THREE.Mesh(limb, wood));
      const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.11, 10), grip); gr.position.z = -0.012; g.add(gr);
      for (const sy of [-1, 1]) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), grip); n.position.set(0, sy * H, B); g.add(n); }
      const strM = new THREE.MeshBasicMaterial({ color: 0xe6dcc8 }); this.str = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4), strM); g.add(m); return m; });
      this.bowH = H; this.bowB = B;
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      g.visible = false; this.g.add(g); this.bowG = g;
    }
  }
  // 팔 하나: 손잡이를 감아쥔 손 (손잡이 축 = 손 프레임의 Y) + 가늘어지는 팔뚝 + 손목 가죽 감개 + 털 소매
  makeArm(side) {
    const { skin, wrap, fur } = this.mats, S = [], Wp = [], Fp = [];
    const put = (arr, geo, p, r, sc) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new THREE.Vector3(...(sc || [1, 1, 1]))); arr.push(geo.clone().applyMatrix4(m)); };
    // 손가락 4개: 손잡이를 감싸는 고리 조각 (검지가 위, 새끼가 아래로 갈수록 가늘고 짧게)
    const F = [[0.030, 0.0118, 0.0270], [0.008, 0.0122, 0.0272], [-0.014, 0.0116, 0.0262], [-0.034, 0.0102, 0.0245]];
    for (const [y, tube, rad] of F) {
      const ring = new THREE.TorusGeometry(rad, tube, 10, 20, Math.PI * 1.45);
      // 고리를 손잡이(Y축) 둘레로 눕히고, 벌어진 쪽(엄지·손바닥 쪽)이 바깥 뒤로 오게
      put(S, ring, [0, y, 0], [Math.PI / 2, 0, side > 0 ? 0.35 : Math.PI - 0.35]);
      put(S, new THREE.SphereGeometry(tube * 1.12, 8, 6), [side * (rad * 0.95), y, -rad * 0.32], [0, 0, 0]);   // 손가락 마디(주먹 관절)
    }
    // 손등·손바닥 덩어리
    put(S, new THREE.SphereGeometry(1, 20, 16), [side * 0.036, -0.002, 0.016], [0, 0, side * 0.12], [0.026, 0.052, 0.038]);
    // 엄지: 손가락 위로 비스듬히 덮는다
    put(S, new THREE.CapsuleGeometry(0.0118, 0.036, 4, 8), [side * 0.004, 0.044, 0.024], [0.2, 0, side * -1.15]);
    put(S, new THREE.SphereGeometry(0.0135, 8, 6), [side * 0.024, 0.034, 0.03], [0, 0, 0]);
    // 손목 → 팔뚝 (손 프레임에서 손목은 +X·아래·뒤 쪽으로 빠진다)
    const hand = new THREE.Group();
    const skinGeo = mergeGeometries(S.map(g => g.index ? g.toNonIndexed() : g));   // 각 부품의 매끈한 법선을 그대로 쓴다
    const hm = new THREE.Mesh(skinGeo, skin); hand.add(hm);
    // 팔뚝은 팔 그룹(카메라 쪽 +Z)으로 뻗는다
    const A = new THREE.Group();
    const fore = new THREE.CylinderGeometry(0.034, 0.047, 0.42, 18, 1); fore.rotateX(Math.PI / 2);
    const foreM = new THREE.Mesh(fore, skin); foreM.position.set(side * 0.03, -0.035, 0.24); A.add(foreM);
    // 팔꿈치 너머 위팔 (화면 밖까지 이어져 팔이 잘려 보이지 않게) — 짐승 가죽 소매
    const up = new THREE.CylinderGeometry(0.05, 0.06, 0.6, 16, 1); up.rotateX(Math.PI / 2);
    const upM = new THREE.Mesh(up, wrap); upM.position.set(side * 0.03, -0.035, 0.74); A.add(upM);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), skin); elbow.position.set(side * 0.03, -0.035, 0.45); A.add(elbow);
    put(Wp, new THREE.CylinderGeometry(0.039, 0.039, 0.035, 14), [side * 0.022, -0.026, 0.07], [Math.PI / 2, 0, 0]);
    put(Wp, new THREE.CylinderGeometry(0.041, 0.042, 0.02, 14), [side * 0.025, -0.028, 0.1], [Math.PI / 2 + 0.15, 0, 0]);
    put(Wp, new THREE.TorusGeometry(0.04, 0.005, 5, 16), [side * 0.024, -0.027, 0.086], [0.1, 0, 0]);
    put(Fp, new THREE.CylinderGeometry(0.053, 0.058, 0.06, 14), [side * 0.034, -0.04, 0.4], [Math.PI / 2, 0, 0]);
    A.add(new THREE.Mesh(mergeGeometries(Wp.map(g => g.index ? g.toNonIndexed() : g)), wrap));
    // 손 프레임: 손잡이가 앞·위로 기울도록
    hand.rotation.set(-1.15, 0, side * 0.12);
    A.add(hand);
    const hold = new THREE.Group(); hand.add(hold); A.userData.hold = hold; A.userData.hand = hand;
    A.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return A;
  }
  // 들고 있는 것 복제해서 손에 쥐어 준다 (재질은 원본과 공유 → 금속 색도 같다)
  // 무기 모양을 직접 재서(길이 방향·머리 쪽·활의 휜 방향) 손에 맞춰 쥔다 — 모델마다 축이 달라도 항상 제대로
  fit(hold, c, cfg, hand) {
    const r = new THREE.Group(), p = new THREE.Group(); p.add(c); r.add(p); hold.add(r); c.scale.multiplyScalar(cfg.scale || 1);
    c.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(c.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), P = [];
    c.traverse(o => { if (!o.isMesh) return; M.multiplyMatrices(inv, o.matrixWorld).premultiply(c.matrix); const pa = o.geometry.attributes.position, st = Math.max(1, Math.floor(pa.count / 1500)); for (let i = 0; i < pa.count; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(M); P.push(v.x, v.y, v.z); } });
    if (!P.length) return;
    if (cfg.pca) {            // 대각선으로 놓인 모델(활 등): 주성분(가장 긴 방향)을 손잡이 축(Y)으로 세운다
      const n = P.length / 3, m = [0, 0, 0]; for (let i = 0; i < P.length; i++) m[i % 3] += P[i] / n;
      const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < P.length; i += 3) { const d = [P[i] - m[0], P[i + 1] - m[1], P[i + 2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += d[a] * d[b]; }
      let e = new THREE.Vector3(0.3, 1, 0.1); for (let it = 0; it < 40; it++) e.set(C[0] * e.x + C[1] * e.y + C[2] * e.z, C[3] * e.x + C[4] * e.y + C[5] * e.z, C[6] * e.x + C[7] * e.y + C[8] * e.z).normalize();
      if (e.y < 0) e.negate();
      p.quaternion.setFromUnitVectors(e, new THREE.Vector3(0, 1, 0));
      for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyQuaternion(p.quaternion); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; }
    }
    let y0 = 1e9, y1 = -1e9; for (let i = 1; i < P.length; i += 3) { y0 = Math.min(y0, P[i]); y1 = Math.max(y1, P[i]); }
    const L = y1 - y0 || 0.1;
    const band = (lo, hi) => { let x = 0, z = 0, n = 0; for (let i = 0; i < P.length; i += 3) { const t = (P[i + 1] - y0) / L; if (t >= lo && t <= hi) { x += P[i]; z += P[i + 2]; n++; } } return n ? [x / n, z / n] : [0, 0]; };
    let ax, dir;
    if (cfg.curve) {          // 활: 손잡이(가운데)와 양 끝(시위 쪽)의 차이 = 시위 방향 → 나를 향하게
      const mid = band(0.42, 0.58), tip = (() => { const a = band(0, 0.1), b2 = band(0.9, 1); return [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2]; })();
      ax = mid; dir = [tip[0] - mid[0], tip[1] - mid[1]];
    } else {                  // 도끼·곡괭이 등: 자루(아래쪽) 중심을 손 축에, 머리 쪽 덩어리 방향을 앞으로
      ax = band(0, 0.3); const hd = band(0.75, 1); dir = [hd[0] - ax[0], hd[1] - ax[1]];
    }
    p.position.set(-ax[0], -(y0 + L * cfg.grip), -ax[1]);
    // 원하는 방향(팔 좌표) → 손 좌표로 바꿔 Y축 둘레로 돌려 맞춘다
    const want = new THREE.Vector3(...(cfg.face || [0, 0, -1])).applyQuaternion(hand.quaternion.clone().invert());
    if (Math.hypot(dir[0], dir[1]) > 1e-4 && Math.hypot(want.x, want.z) > 1e-4) r.rotation.y = Math.atan2(want.x, want.z) - Math.atan2(dir[0], dir[1]);
    r.rotation.y += cfg.roll || 0;
  }
  sync(player) {
    const k = player.weapon, bow = k === 'bow';
    const clone = (src) => { const c = src.clone(true); c.visible = true; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.traverse(o => { o.visible = true; o.layers.set(0); if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } }); return c; };
    const aim = (hand, d, eul) => { const v = new THREE.Vector3(...d).normalize(); if (eul) v.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...eul)).invert()); hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v); return v; };
    const toArm = (d, eul) => new THREE.Vector3(...d).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...eul)).invert()).toArray();
    if (k !== this.item) {
      this.item = k; const h = this.R.userData.hold, hand = this.R.userData.hand; h.clear();
      // 손 축(=손잡이) 방향, 쥐는 위치(아래에서부터 비율), 머리를 향할 방향
      const C = {
        fist: { dir: [0, 0.42, -0.91] },
        club: { dir: [-0.42, 0.78, -0.46], grip: 0.12, scale: 1.15 },
        axe: { dir: [-0.42, 0.78, -0.46], grip: 0.1, scale: 1.1, face: [0, 0, -1] },
        pick: { dir: [-0.42, 0.78, -0.46], grip: 0.1, scale: 1.1, face: [0, 0, -1] },
        sword: { dir: [-0.38, 0.8, -0.46], grip: 0.06, scale: 1.15 },
        dagger: { dir: [-0.38, 0.8, -0.46], grip: 0.12, scale: 1.25 },
        spear: { dir: [-0.12, 0.28, -0.95], grip: 0.38, scale: 0.9 },
        sling: { dir: [0.1, -0.95, -0.3], grip: 0.97, scale: 1.4 },
      }[k] || { dir: [-0.42, 0.78, -0.46], grip: 0.12, scale: 1.15 };
      aim(hand, C.dir); this.cfgR = C;
      const src = player.weapons[k];
      if (src && k !== 'fist' && !bow && k !== 'sling') this.fit(h, clone(src), C, hand);
    }
    const o = bow ? 'bow' : player.offhand;
    if (o !== this.off) {
      this.off = o; const h = this.L.userData.hold, hand = this.L.userData.hand; h.clear();
      const src = o === 'bow' ? player.weapons.bow : o === 'shield' ? player.shield : o === 'torch' ? player.torch : null;
      if (o === 'bow') { aim(hand, _Y.clone().applyQuaternion(BOW_Q).toArray(), BOW_L); }   // 활: 세워 쥐고, 시위가 나를 향하게
      else if (o === 'torch') { aim(hand, [0.25, 0.85, -0.45]); if (src) this.fit(h, clone(src), { grip: 0.25, scale: 1.2 }, hand); }
      else if (o === 'shield') { aim(hand, [0, 0.42, -0.91]); if (src) { const c = clone(src); h.add(c); h.rotation.set(1.15, 1.35, 0); h.position.set(-0.05, 0, 0.02); } }
      else aim(hand, [0, 0.42, -0.91]);
      if (o !== 'shield') { h.rotation.set(0, 0, 0); h.position.set(0, 0, 0); }
    }
    // 화살: 활을 당길 때 시위에 건다
    if (!this.arrow) {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 0.8 }), stone = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.5, metalness: 0.2 }), fea = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 1, side: THREE.DoubleSide });
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 6), wood); sh.rotation.x = Math.PI / 2; g.add(sh);
      const tp = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 5), stone); tp.rotation.x = -Math.PI / 2; tp.position.z = -0.37; g.add(tp);
      for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.09), fea); f.position.z = 0.3; f.rotation.set(Math.PI / 2, 0, i * 2.094); f.translateX(0.012); g.add(f); }
      g.visible = false; this.bowG.add(g); this.arrow = g;
    }
  }
  update(dt, player, on) {
    this.g.visible = on; if (!on) return;
    this.sync(player);
    this.t += dt;
    const W = WEAPONS[player.weapon] || {}, mv = Math.min(1, player.moveAmt || 0), run = player.sprinting ? 1.6 : 1;
    const bobX = Math.sin(this.t * 7 * run) * 0.018 * mv, bobY = -Math.abs(Math.cos(this.t * 7 * run)) * 0.016 * mv + Math.sin(this.t * 1.7) * 0.005;
    // 오른손 기본 자세
    let rx = 0.3 + bobX, ry = -0.33 + bobY, rz = -0.55, ax = 0.2, ay = 0.25, az = -0.1;
    let lx = -0.28 + bobX, ly = -0.33 + bobY, lz = -0.55, lax = 0.12, lay = -0.15, laz = 0;
    const fist = player.weapon === 'fist';
    if (player.weapon === 'sling') { ry += 0.19; rx -= 0.06; ax -= 0.1; }
    if (fist) { ry += 0.03; ly += 0.03; }
    // 공격
    if (player.atkT >= 0) {
      const u = Math.min(1, player.atkT / Math.max(0.2, player.atkDur || 0.5));
      if (fist || W.style === 'stab' || W.style === 'thrust') { // 찌르기·주먹: 앞으로 쭉
        const p = u < 0.35 ? u / 0.35 : Math.max(0, 1 - (u - 0.35) / 0.65);
        if (fist && (this.punchL = (this.punchL ?? false))) { lz -= p * 0.32; lx += p * 0.12; ly += p * 0.05; }
        else { rz -= p * 0.34; rx -= p * 0.12; ry += p * 0.06; ax -= p * 0.2; }
      } else if (W.style === 'swing') { // 휘두르기: 위·오른쪽 뒤에서 아래·왼쪽 앞으로
        const wind = u < 0.25 ? u / 0.25 : 1, hit = u < 0.25 ? 0 : u < 0.55 ? (u - 0.25) / 0.3 : 1, back = u > 0.55 ? (u - 0.55) / 0.45 : 0;
        const e = hit * hit * (3 - 2 * hit);
        rx += wind * 0.08 - e * 0.3 + back * 0.22; ry += wind * 0.18 - e * 0.22 + back * 0.04; rz += -e * 0.12 + back * 0.12;
        ax += wind * 0.9 - e * 2.1 + back * 1.2; az += wind * -0.5 + e * 0.9 - back * 0.4;
      } else if (W.style === 'throw') {
        const e = Math.sin(u * Math.PI); ry += e * 0.15; ax += e * 1.2 - u * 1.0; rz -= u * 0.15;
      }
    } else if (player.atkT < 0 && this._lastAtk >= 0 && player.weapon === 'fist') this.punchL = !this.punchL;
    this._lastAtk = player.atkT;
    // 채집(나무 베기·캐기): 위에서 아래로 내리찍기
    if (player.gatherT >= 0) { const c = Math.sin(player.gatherT / 0.5 * Math.PI * 2); ry += 0.08 + c * 0.1; ax += 0.6 + c * 0.9; rz -= 0.05; }
    // 활: 왼손이 활을 앞으로, 오른손이 시위를 당긴다
    if (W.style === 'bow') {
      const ch = Math.max(player.charge || 0, player.aim || 0);
      lx = -0.13 + bobX * 0.5; ly = -0.1 + bobY; lz = -0.58; lax = BOW_L[0]; lay = BOW_L[1]; laz = BOW_L[2];
      // 오른손은 시위 가운데(당긴 만큼 뒤로)를 잡는다
      this._draw = lerp(this._draw || 0, ch * 0.18, Math.min(1, dt * 10));
      _v.set(0.0, -0.01, this.bowB + this._draw + 0.03).applyQuaternion(BOW_Q).add(this.L.position);
      rx = _v.x + 0.02; ry = _v.y - 0.025; rz = _v.z; ax = 0.55; ay = 0.35; az = 0.75;
    }
    if (this.bowG) {
      const on3 = W.style === 'bow'; this.bowG.visible = on3;
      if (on3) {
        this.bowG.position.copy(this.L.position); this.bowG.quaternion.copy(BOW_Q);
        const H = this.bowH, B = this.bowB, nz = B + (this._draw || 0);
        for (let i = 0; i < 2; i++) { const s2 = this.str[i]; _v.set(0, i ? -H : H, B); _w.set(0, 0, nz).sub(_v); const L2 = _w.length(); s2.scale.set(1, L2, 1); s2.position.copy(_v).addScaledVector(_w, 0.5); s2.quaternion.setFromUnitVectors(_Y, _w.normalize()); }
        const ch = Math.max(player.charge || 0, player.aim || 0);
        this.arrow.visible = ch > 0.05;
        if (this.arrow.visible) {   // 화살은 조준점(화면 가운데 먼 곳)을 향한다
          _w.set(0, 0, -30).sub(this.bowG.position).applyQuaternion(_q.copy(BOW_Q).invert()).normalize(); _v.set(0.014, 0.004, nz);
          this.arrow.position.copy(_v).addScaledVector(_w, 0.35); this.arrow.quaternion.setFromUnitVectors(_z, _w);
        }
      }
    }
    if (this.sling) {
      const on2 = player.weapon === 'sling'; this.sling.visible = on2;
      if (on2) {
        let sw = Math.sin(this.t * 2.3) * 0.12 + bobX * 4, sx = Math.sin(this.t * 1.7) * 0.08 - mv * 0.15, wh = 0;
        if (player.atkT >= 0) { const u = Math.min(1, player.atkT / Math.max(0.2, player.atkDur || 0.5)); wh = u < 0.7 ? u / 0.7 * Math.PI * 3 : 0; this.slingStone.visible = u < 0.55; }
        else this.slingStone.visible = true;
        this.sling.position.copy(this.R.position); this.sling.position.y += 0.015;
        this.sling.rotation.set(sx - wh, 0, sw);
      }
    }
    // 막기: 왼손(방패)을 가운데로
    if (player.blocking) { lx = -0.1; ly = -0.18; lz = -0.45; lay = 0.6; }
    // 구르기: 아래로 내렸다 올림
    if (player.dodgeT >= 0) { const d = Math.sin(Math.min(1, player.dodgeT / 0.5) * Math.PI); ry -= d * 0.25; ly -= d * 0.25; }
    const k = Math.min(1, dt * 18);
    const R = this.R, L = this.L;
    R.position.set(lerp(R.position.x, rx, k), lerp(R.position.y, ry, k), lerp(R.position.z, rz, k));
    R.rotation.set(lerp(R.rotation.x, ax, k), lerp(R.rotation.y, ay, k), lerp(R.rotation.z, az, k));
    L.position.set(lerp(L.position.x, lx, k), lerp(L.position.y, ly, k), lerp(L.position.z, lz, k));
    L.rotation.set(lerp(L.rotation.x, lax, k), lerp(L.rotation.y, lay, k), lerp(L.rotation.z, laz, k));
    // 왼손은 주먹일 때나 보조손이 있을 때·활일 때만
    L.visible = fist || player.offhand !== 'none' || W.style === 'bow';
  }
}
