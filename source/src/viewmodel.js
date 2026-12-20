// 1인칭 손·무기 (FPS 게임처럼 카메라에 붙여 그린다). 3인칭 몸의 팔은 1인칭에서 숨긴다.
import * as THREE from 'three';
import { WEAPONS } from './actors.js';

const lerp = (a, b, t) => a + (b - a) * t;
export class ViewModel {
  constructor(camera) {
    this.cam = camera; this.g = new THREE.Group(); this.g.visible = false; camera.add(this.g);
    const skin = new THREE.MeshStandardMaterial({ color: 0xb9805a, roughness: 0.75 });
    const wrap = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.95 });
    const arm = (side) => {
      const a = new THREE.Group();
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.34, 4, 10), skin); fore.rotation.x = Math.PI / 2; fore.position.z = 0.2; a.add(fore);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.08, 10), wrap); band.rotation.x = Math.PI / 2; band.position.z = 0.06; a.add(band);
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), skin); fist.scale.set(1, 0.85, 1.15); a.add(fist);
      const hold = new THREE.Group(); a.add(hold); a.userData.hold = hold;
      a.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      return a;
    };
    this.R = arm(1); this.L = arm(-1); this.g.add(this.R, this.L);
    this.item = null; this.off = null; this.t = 0; this.kick = 0;
  }
  // 들고 있는 것 복제해서 손에 쥐어 준다 (재질은 원본과 공유 → 금속 색도 같다)
  sync(player) {
    const k = player.weapon, bow = k === 'bow';
    if (k !== this.item) {
      this.item = k; const h = this.R.userData.hold; h.clear();
      const src = player.weapons[k];
      if (src && k !== 'fist' && !bow) { const c = src.clone(true); c.visible = true; c.traverse(o => { if (o.isMesh) o.castShadow = false; }); h.add(c); }
      // 무기 모델은 손잡이에서 +Y 로 뻗는다 → 손에서 앞으로 기울여 세운다
      h.rotation.set(-1.15, 0, 0.12); h.position.set(0, 0.01, -0.02);
    }
    const o = bow ? 'bow' : player.offhand;
    if (o !== this.off) {
      this.off = o; const h = this.L.userData.hold; h.clear();
      const src = o === 'bow' ? player.weapons.bow : o === 'shield' ? player.shield : o === 'torch' ? player.torch : null;
      if (src) { const c = src.clone(true); c.visible = true; c.traverse(m => { if (m.isMesh) m.castShadow = false; }); h.add(c); }
      if (o === 'bow') { h.rotation.set(0.1, 0, 0); h.position.set(0, -0.32, 0); }
      else if (o === 'shield') { h.rotation.set(-0.2, 1.4, 0.1); h.position.set(0, 0, 0); }
      else { h.rotation.set(-1.0, 0, 0.1); h.position.set(0, 0, 0); }
    }
  }
  update(dt, player, on) {
    this.g.visible = on; if (!on) return;
    this.sync(player);
    this.t += dt;
    const W = WEAPONS[player.weapon] || {}, mv = Math.min(1, player.moveAmt || 0), run = player.sprinting ? 1.6 : 1;
    const bobX = Math.sin(this.t * 7 * run) * 0.018 * mv, bobY = -Math.abs(Math.cos(this.t * 7 * run)) * 0.016 * mv + Math.sin(this.t * 1.7) * 0.005;
    // 오른손 기본 자세
    let rx = 0.26 + bobX, ry = -0.30 + bobY, rz = -0.52, ax = 0.15, ay = 0.15, az = 0;
    let lx = -0.28 + bobX, ly = -0.33 + bobY, lz = -0.55, lax = 0.12, lay = -0.15, laz = 0;
    const fist = player.weapon === 'fist';
    if (fist) { ry += 0.03; ly += 0.03; }
    // 공격
    if (player.atkT >= 0) {
      const u = Math.min(1, player.atkT / Math.max(0.2, player.atkDur || 0.5));
      if (fist || W.style === 'stab') { // 찌르기·주먹: 앞으로 쭉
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
      rx = 0.08 + bobX; ry = -0.16 + bobY; rz = -0.5 + ch * 0.28; ax = 0; az = 0.3;
      lx = -0.05; ly = -0.14 + bobY; lz = -0.62; lay = 0; lax = 0;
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
