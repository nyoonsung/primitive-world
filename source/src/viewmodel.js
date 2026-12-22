// 1인칭 손·무기 (FPS 게임처럼 카메라에 붙여 그린다). 3인칭 몸의 팔은 1인칭에서 숨긴다.
import * as THREE from 'three';
import { WEAPONS } from './actors.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const lerp = (a, b, t) => a + (b - a) * t;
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
  sync(player) {
    const k = player.weapon, bow = k === 'bow';
    const clone = (src) => { const c = src.clone(true); c.visible = true; c.traverse(o => { o.layers.set(0); if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } }); return c; };
    if (k !== this.item) {
      this.item = k; const h = this.R.userData.hold; h.clear();
      const src = player.weapons[k];
      // 3인칭 무기는 몸 비율(1.8배 축소)에 맞춰져 있다 → 손 크기에 맞게 키운다
      if (src && k !== 'fist' && !bow) { const c = clone(src); c.scale.multiplyScalar({ spear: 0.95, axe: 1.0, pick: 1.05, club: 1.1 }[k] || 1.2); h.add(c); }
      // 손 축보다 앞으로 더 눕혀 들어야 화면 앞쪽으로 뻗는다 (창은 거의 수평으로 겨눈다)
      const T = { spear: [-0.5, 0, 0.1], axe: [0.25, -0.45, 0.4], pick: [0.22, -0.35, 0.4], club: [0.28, 0, 0.38], dagger: [0.12, 0, 0.4], sword: [0.22, 0, 0.36], sling: [-0.1, 0, 0.4] }[k] || [0.2, 0, 0.4];
      h.rotation.set(T[0], T[1], T[2]); h.position.set(0, 0, 0);
      if (k === 'spear') h.position.y = -0.3;
    }
    const o = bow ? 'bow' : player.offhand;
    if (o !== this.off) {
      this.off = o; const h = this.L.userData.hold; h.clear();
      const src = o === 'bow' ? player.weapons.bow : o === 'shield' ? player.shield : o === 'torch' ? player.torch : null;
      if (src) { const c = clone(src); if (o !== 'shield') c.scale.multiplyScalar(1.2); h.add(c); }
      h.position.set(0, 0, 0); h.rotation.set(0, 0, 0);
      if (o === 'bow') { h.rotation.set(1.05, -Math.PI / 2 + 0.7, 0.25); if (h.children[0]) h.children[0].position.y -= 0.3; }   // 활은 세워서 옆날로, 가운데를 쥔다                     // 활은 세워 쥔다(가운데가 손잡이)
      else if (o === 'shield') { h.rotation.set(1.15, 1.35, 0); h.position.set(-0.05, 0, 0.02); }   // 방패는 팔뚝에 세운다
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
      rx = 0.06 + bobX; ry = -0.13 + bobY - ch * 0.02; rz = -0.5 + ch * 0.26; ax = 0.25; ay = 0.3; az = 0.5;
      lx = -0.17 + bobX * 0.5; ly = -0.1 + bobY; lz = -0.9; lay = 0.05; lax = 0.32; laz = -0.3;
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
