// 탈출 항해와 바다 괴물 '심해의 군주' (거대 바다뱀 + 촉수 셋)
// 괴물의 머리·촉수는 G.enemies 에 '부위'로 들어가서 기존 근접·활·투창 판정을 그대로 받는다
import * as THREE from 'three';

let G, A;
const V = THREE.Vector3;
const tmp = new V(), tmp2 = new V(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S = new V();
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);
const DECK = 0.62, CANOE_HP = 420;

// ---------- 몸통 부품
function makeHead(mSkin, mBelly, mEye, mTooth) {
  const g = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mSkin); skull.scale.set(0.95, 0.75, 1.7); g.add(skull);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10), mSkin); snout.scale.set(0.8, 0.55, 1.1); snout.position.set(0, -0.05, 1.45); g.add(snout);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.35, 0.2); g.add(jaw);
  const jm = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mBelly); jm.scale.set(0.95, 0.6, 2.0); jm.position.z = 0.9; jaw.add(jm);
  const tg = new THREE.ConeGeometry(0.07, 0.32, 5);
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const t = new THREE.Mesh(tg, mTooth); const a = i / 8; t.position.set(s * (0.62 - a * 0.42), -0.28, 0.4 + a * 1.75); t.rotation.x = Math.PI; g.add(t); const b = t.clone(); b.position.y = 0.05; b.rotation.x = 0; b.position.z -= 0.65; jaw.add(b); }
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), mEye); e.position.set(s * 0.62, 0.28, 0.85); g.add(e);
    const brow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 6), mSkin); brow.position.set(s * 0.55, 0.55, 0.3); brow.rotation.set(-1.9, 0, s * 0.35); g.add(brow);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.6, 6), mBelly); horn.position.set(s * 0.45, 0.7, -0.9); horn.rotation.set(-2.3, 0, s * 0.25); g.add(horn);
    for (let k = 0; k < 3; k++) { const fin = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.9 - k * 0.2, 4), mBelly); fin.position.set(s * 0.95, 0.05 - k * 0.15, -0.3 - k * 0.35); fin.rotation.set(-1.6, 0, s * 1.3); g.add(fin); }
  }
  g.userData.jaw = jaw;
  return g;
}
class Part {   // 공격받는 부위 (적 목록용)
  constructor(mon, name, mult, r, size) { this.mon = mon; this.name = name; this.mult = mult; this.r = r; this.c = { size, fly: true, boss: true }; this.pos = new V(0, -50, 0); this.root = new THREE.Object3D(); this.isBoss = true; this.aggro = true; this.state = 'fight'; this.yaw = 0; this.vulnerable = 0; this.stun = 0; this.lastHit = 0; this.dead = false; this.deadT = 0; this.remove = false; this.active = false; this.type = 'leviathan'; this.raider = true; }
  get hp() { return this.mon.hp; } get maxHp() { return this.mon.maxHp; }
  canBeHit() { return this.active && !this.mon.dead; }
  damage(d) { const k = this.mult * (this.vulnerable > 0 ? 1.8 : 1); return this.mon.damage(d * k); }
  update() { } dispose() { }
}

// ---------- 괴물
class Leviathan {
  constructor() {
    this.maxHp = Math.round(1700 * Math.max(1, (G.mode?.alphaHp || 1) / 1.5)); this.hp = this.maxHp; this.dead = false; this.t = 0;
    const mSkin = new THREE.MeshStandardMaterial({ color: 0x1d4b52, roughness: 0.38, metalness: 0.15, emissive: 0x031416 });
    const mBelly = new THREE.MeshStandardMaterial({ color: 0x8fa58a, roughness: 0.55 });
    const mEye = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xffb000, emissiveIntensity: 2.2, roughness: 0.2 });
    const mTooth = new THREE.MeshStandardMaterial({ color: 0xeee6d0, roughness: 0.4 });
    this.mats = [mSkin, mBelly, mEye, mTooth]; this.mEye = mEye;
    this.group = new THREE.Group(); A.scene.add(this.group);
    // 목·촉수 마디: 인스턴스 하나 (그리기 1번)
    this.NECK = 30; this.TS = 18; this._pts = []; this._z = new V(0, 0, 1);
    const segGeo = new THREE.SphereGeometry(1, 14, 10);
    this.segs = new THREE.InstancedMesh(segGeo, mSkin, this.NECK + this.TS * 3); this.segs.castShadow = true; this.segs.frustumCulled = false; this.group.add(this.segs);
    this.head = makeHead(mSkin, mBelly, mEye, mTooth); this.head.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.group.add(this.head);
    // 등지느러미
    this.spines = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.8, 4), mBelly, this.NECK); this.spines.frustumCulled = false; this.group.add(this.spines);
    // 부위
    this.pHead = new Part(this, '심해의 군주', 1.2, 1.5, 1);
    this.pT = [0, 1, 2].map(i => new Part(this, '심해의 군주', 0.9, 1.0, 1));
    Object.defineProperty(this.pHead, 'name', { get: () => `심해의 군주 · 카누 ${Math.max(0, Math.round(G.voyage.hp / CANOE_HP * 100))}%` });
    this.pHead.active = false;
    // 머리 상태
    this.hs = 'rise'; this.ht = 0; this.headPos = new V(); this.headTarget = new V(); this.lungeTo = new V(); this.cool = 2.5;
    // 촉수
    this.tent = [0, 1, 2].map(i => ({ i, st: 'under', t: 2 + i * 2.2, base: new V(), tip: new V(), slam: new V(), ring: null, curl: Math.random() * 6 }));
    for (const tn of this.tent) {
      tn.ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.0, 40), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      tn.ring.rotation.x = -Math.PI / 2; A.scene.add(tn.ring);
    }
    // 물덩이
    this.orbs = []; this.orbGeo = new THREE.SphereGeometry(0.35, 12, 8); this.orbMat = new THREE.MeshStandardMaterial({ color: 0x7fd0e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x123844 });
    for (const p of [this.pHead, ...this.pT]) G.enemies.push(p);
    G.boss = this.pHead;
  }
  damage(d) {
    if (this.dead) return 0;
    const v = Math.max(1, Math.round(d)); this.hp -= v; this.pHead.lastHit = G.clock;
    A.sfx.hit?.(); if (this.hp <= 0) { this.hp = 0; this.die(); }
    return v;
  }
  get angry() { return this.hp < this.maxHp * 0.5; }
  // 배 기준 좌표 → 월드
  boatPt(x, y, z, out = new V()) { const B = G.voyage.pos, h = G.voyage.head; return out.set(B.x + h.x * z + h.z * x, y, B.z + h.z * z - h.x * x); }
  update(dt) {
    this.t += dt; const P = A.player().pos, t = this.t, vy = G.voyage;
    if (this.dead) { this.deadT += dt; this.head.position.y -= dt * 3; this.head.rotation.x += dt * 0.4; this.layNeck(dt); if (this.deadT > 4) this.group.visible = false; return; }
    const rate = this.angry ? 1.35 : 1;
    // ----- 머리
    const base = this.boatPt(6.5, -2.5, 11);           // 목뿌리: 배 앞 오른쪽 물속
    const idle = this.boatPt(4.5 + Math.sin(t * 0.7) * 1.5, 6.2 + Math.sin(t * 1.3) * 0.6, 8.5 + Math.cos(t * 0.5) * 1.2);
    this.ht += dt; this.pHead.vulnerable = Math.max(0, this.pHead.vulnerable - dt);
    const jaw = this.head.userData.jaw; let jawOpen = 0.15 + Math.sin(t * 2) * 0.05;
    switch (this.hs) {
      case 'rise': { const k = ease(clamp(this.ht / 2.6, 0, 1)); this.headPos.lerpVectors(tmp.copy(base).setY(-6), idle, k); if (k >= 1) { this.hs = 'idle'; this.ht = 0; this.pHead.active = true; } jawOpen = 0.5; if (this.ht < dt * 2) { A.sfx.roar?.(); G.shake?.(0.6); for (let i = 0; i < 6; i++) A.fx.burst(base.x + (Math.random() - 0.5) * 4, 0.3, base.z + (Math.random() - 0.5) * 4, 14, 'water'); } break; }
      case 'idle': {
        this.headPos.lerp(idle, Math.min(1, dt * 2.5)); this.cool -= dt * rate;
        if (this.cool <= 0) { this.hs = Math.random() < 0.5 ? 'lungeWind' : 'spitWind'; this.ht = 0; }
        break;
      }
      case 'spitWind': { this.headPos.lerp(tmp.copy(idle).add(tmp2.set(0, 1.2, 0)), Math.min(1, dt * 4)); jawOpen = 0.2 + this.ht * 0.6; if (this.ht > 0.8 / rate) { this.spit(P); this.hs = 'idle'; this.ht = 0; this.cool = 2.2 + Math.random() * 1.5; } break; }
      case 'lungeWind': {
        const up = this.boatPt(5, 9, 9.5); this.headPos.lerp(up, Math.min(1, dt * 3)); jawOpen = 0.6; this.mEye.emissiveIntensity = 2.2 + this.ht * 4;
        if (this.ht < dt * 1.5) { A.sfx.roar?.(); A.toast('심해의 군주가 고개를 치켜든다 — 피해라! (C 구르기)', 'warn'); }
        if (this.ht > 1.15 / rate) { this.lungeTo.set(P.x, DECK + 0.9, P.z); this.lungeFrom = this.headPos.clone(); this.hs = 'lunge'; this.ht = 0; }
        break;
      }
      case 'lunge': {
        const k = ease(clamp(this.ht / 0.38, 0, 1)); this.headPos.lerpVectors(this.lungeFrom, this.lungeTo, k); jawOpen = 0.9 - k * 0.8;
        if (k >= 1) {
          const d = Math.hypot(P.x - this.lungeTo.x, P.z - this.lungeTo.z);
          if (d < 2.3) G.hurtPlayer(Math.round(34 * (G.mode?.enemyDmg || 1)), this.headPos, 1.6, this.pHead);
          this.hitBoat(55); G.shake?.(0.5); A.fx.burst(this.lungeTo.x, DECK, this.lungeTo.z, 30, 'water');
          this.hs = 'stuck'; this.ht = 0; this.pHead.vulnerable = 2.6; this.mEye.emissiveIntensity = 2.2;
          A.toast('머리가 카누에 박혔다 — 지금 베어라!', 'good');
        }
        break;
      }
      case 'stuck': { jawOpen = 0.1; this.headPos.y = lerp(this.headPos.y, DECK + 0.6, dt * 3); if (this.ht > 2.6) { this.hs = 'idle'; this.ht = 0; this.cool = 2 + Math.random() * 1.5; } break; }
    }
    jaw.rotation.x = lerp(jaw.rotation.x, jawOpen, Math.min(1, dt * 10));
    this.head.position.copy(this.headPos);
    tmp.set(P.x, P.y + 1, P.z); if (this.hs === 'lunge' || this.hs === 'stuck') tmp.copy(this.lungeTo).add(tmp2.copy(this.lungeTo).sub(this.headPos).setY(0));
    this.head.lookAt(tmp);
    this.pHead.pos.copy(this.headPos).add(tmp2.set(0, -0.4, 0));
    this.pHead.yaw = Math.atan2(P.x - this.headPos.x, P.z - this.headPos.z);
    // 목: 물속 뿌리 → 머리 뒤 (베지어)
    const back = tmp2.set(0, 0, -1.6).applyQuaternion(this.head.quaternion).add(this.headPos);
    const c1 = base.clone().add(new V(0, 4.5, 0)), c2 = back.clone().add(new V(0, -2.5, 0)).lerp(base, 0.15);
    const pts = this._pts; pts.length = 0;
    for (let i = 0; i < this.NECK; i++) {
      const u = i / (this.NECK - 1), a = 1 - u;
      const p = new V().addScaledVector(base, a * a * a).addScaledVector(c1, 3 * a * a * u).addScaledVector(c2, 3 * a * u * u).addScaledVector(back, u * u * u);
      p.x += Math.sin(t * 2.2 - u * 6) * 0.25 * a; p.z += Math.cos(t * 1.8 - u * 5) * 0.2 * a; pts.push(p);
    }
    for (let i = 0; i < this.NECK; i++) {
      const u = i / (this.NECK - 1), r = lerp(1.15, 0.78, u), p = pts[i];
      const tg = tmp.copy(pts[Math.min(i + 1, this.NECK - 1)]).sub(pts[Math.max(i - 1, 0)]); const L = tg.length() * 0.5;
      Q.setFromUnitVectors(this._z, tg.normalize());
      M4.compose(p, Q, S.set(r, r, Math.max(r, L * 0.85))); this.segs.setMatrixAt(i, M4);
      const nx = (i < this.NECK - 2 && i % 2 === 0) ? 1 : 0;
      M4.compose(tmp2.copy(p).add(new V(0, r * 0.92, 0)), Q.identity(), S.setScalar(lerp(1.2, 0.6, u) * nx)); this.spines.setMatrixAt(i, M4);
    }
    this.spines.instanceMatrix.needsUpdate = true;
    // ----- 촉수
    const busy = this.tent.filter(x => x.st === 'raise' || x.st === 'slam').length, maxBusy = this.angry ? 2 : 1;
    for (const tn of this.tent) this.tentUpdate(tn, dt, rate, busy < maxBusy);
    this.segs.instanceMatrix.needsUpdate = true;
    // ----- 물덩이
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i]; o.t += dt; o.v.y -= 9 * dt; o.m.position.addScaledVector(o.v, dt);
      if (o.m.position.distanceTo(tmp.set(P.x, P.y + 1, P.z)) < 1.0) { G.hurtPlayer(Math.round(15 * (G.mode?.enemyDmg || 1)), o.m.position, 0.8, this.pHead); A.fx.burst(o.m.position.x, o.m.position.y, o.m.position.z, 16, 'water'); this.killOrb(i); continue; }
      if (o.m.position.y < 0.1 || o.t > 4) { A.fx.burst(o.m.position.x, 0.2, o.m.position.z, 12, 'water'); if (Math.hypot(o.m.position.x - vy.pos.x, o.m.position.z - vy.pos.z) < 2.5) this.hitBoat(10); this.killOrb(i); }
    }
  }
  tentUpdate(tn, dt, rate, canAttack) {
    const P = A.player().pos, t = this.t, part = this.pT[tn.i];
    tn.t -= dt * rate; part.vulnerable = Math.max(0, part.vulnerable - dt);
    let top = 0, bend = 0, lay = 0, alpha = 0;
    switch (tn.st) {
      case 'under': part.active = false; top = -3; if (tn.t <= 0 && canAttack) { tn.st = 'rise'; tn.t = 1.0; const side = tn.i === 1 ? -1 : 1; const z = (tn.i - 1) * 2.6; this.boatPt(side * (3.6 + Math.random() * 1.2), -1, z, tn.base); A.fx.burst(tn.base.x, 0.2, tn.base.z, 20, 'water'); } break;
      case 'rise': part.active = true; top = (1 - tn.t) * 6; if (tn.t <= 0) { tn.st = 'raise'; tn.t = 1.3; tn.slam.set(P.x, DECK, P.z); } break;
      case 'raise': part.active = true; top = 6.5 + Math.sin(t * 6) * 0.2; bend = 0.4; alpha = 0.35 + 0.45 * (1 - tn.t / 1.3);
        tn.slam.x = lerp(tn.slam.x, P.x, dt * 1.2); tn.slam.z = lerp(tn.slam.z, P.z, dt * 1.2);
        if (tn.t <= 0) { tn.st = 'slam'; tn.t = 0.22; } break;
      case 'slam': part.active = true; lay = 1 - tn.t / 0.22; alpha = 0.8;
        if (tn.t <= 0) {
          if (Math.hypot(P.x - tn.slam.x, P.z - tn.slam.z) < 2.0) G.hurtPlayer(Math.round(24 * (G.mode?.enemyDmg || 1)), tn.slam, 1.8, part);
          this.hitBoat(32); G.shake?.(0.45); A.fx.burst(tn.slam.x, DECK, tn.slam.z, 28, 'water'); A.sfx.drum?.(0.5);
          tn.st = 'rest'; tn.t = 2.6; part.vulnerable = 2.6;
        } break;
      case 'rest': part.active = true; lay = 1; if (tn.t <= 0) { tn.st = 'sink'; tn.t = 1; } break;
      case 'sink': part.active = false; lay = tn.t; top = -2 * (1 - tn.t); if (tn.t <= 0) { tn.st = 'under'; tn.t = 2 + Math.random() * 3; } break;
    }
    tn.ring.material.opacity = alpha; tn.ring.position.set(tn.slam.x, DECK + 0.05, tn.slam.z); tn.ring.visible = alpha > 0.01;
    // 마디 배치: 뿌리 → (서 있음: 위로 굽이침 / 내려침: 표적까지 눕기)
    const off = this.NECK + tn.i * this.TS, show = tn.st !== 'under';
    const tp = [];
    for (let k = 0; k < this.TS; k++) {
      const u = k / (this.TS - 1);
      const up = tmp.copy(tn.base).add(new V(Math.sin(t * 2 + u * 4 + tn.curl) * 0.6 * u + bend * u * u * 2, Math.max(-3, top) * u + 1, Math.cos(t * 1.7 + u * 3) * 0.5 * u));
      const down = tmp2.copy(tn.base).lerp(tn.slam, u).add(new V(0, Math.sin(u * Math.PI) * 1.6 + 0.2, 0));
      tp.push(up.clone().lerp(down, ease(clamp(lay, 0, 1))));
    }
    for (let k = 0; k < this.TS; k++) {
      const u = k / (this.TS - 1), p = tp[k], r = lerp(0.6, 0.14, u) * (show ? 1 : 0);
      const tg = tmp.copy(tp[Math.min(k + 1, this.TS - 1)]).sub(tp[Math.max(k - 1, 0)]); const L = tg.length() * 0.5;
      Q.setFromUnitVectors(this._z, tg.lengthSq() > 1e-8 ? tg.normalize() : this._z);
      M4.compose(p, Q, S.set(r, r, Math.max(r, L * 0.85) * (show ? 1 : 0))); this.segs.setMatrixAt(off + k, M4);
      if (k === Math.round(this.TS * 0.72)) part.pos.copy(p);
    }
    part.pos.y = Math.max(part.pos.y, 0.4);
  }
  spit(P) {
    const n = this.angry ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.orbGeo, this.orbMat); m.position.copy(this.headPos).add(tmp.set(0, -0.3, 0)); A.scene.add(m);
      const tx = P.x + (i - (n - 1) / 2) * 2.2, tz = P.z, T = 1.0, d = new V(tx - m.position.x, 0, tz - m.position.z);
      const v = d.multiplyScalar(1 / T); v.y = ((P.y + 1) - m.position.y + 0.5 * 9 * T * T) / T;
      this.orbs.push({ m, v, t: 0 });
    }
    A.sfx.swing?.();
  }
  killOrb(i) { A.scene.remove(this.orbs[i].m); this.orbs.splice(i, 1); }
  layNeck(dt) { this.segs.instanceMatrix.needsUpdate = true; }
  hitBoat(d) { const vy = G.voyage; if (!vy || this.dead) return; vy.hp = Math.max(0, vy.hp - d); vy.shake = 0.4; }
  die() {
    this.dead = true; this.deadT = 0; A.sfx.roar?.(); G.shake?.(0.8);
    for (const p of [this.pHead, ...this.pT]) { p.active = false; p.dead = true; p.remove = true; }
    for (const tn of this.tent) { tn.ring.visible = false; tn.st = 'under'; }
    for (let i = this.orbs.length - 1; i >= 0; i--) this.killOrb(i);
    A.toast('심해의 군주가 깊은 바다로 가라앉는다!', 'big good');
    A.fx.burst(this.headPos.x, this.headPos.y, this.headPos.z, 60, 'water');
  }
  dispose() {
    A.scene.remove(this.group); for (const tn of this.tent) A.scene.remove(tn.ring); for (let i = this.orbs.length - 1; i >= 0; i--) this.killOrb(i);
    for (const p of [this.pHead, ...this.pT]) { p.remove = true; p.active = false; }
    if (G.boss === this.pHead) G.boss = null;
  }
}

// ---------- 항해
export const Sea = {
  init(g, api) { G = g; A = api; },
  start() {
    const c = G.canoeObj; if (!c || G.voyage) return;
    const head = new V(c.position.x, 0, c.position.z).normalize();          // 섬 바깥쪽
    G.voyage = { pos: new V(c.position.x, 0, c.position.z), head, t: 0, hp: CANOE_HP, speed: 4.2, home: c.position.clone(), homeRot: c.rotation.y, shake: 0, mon: null, winT: -1 };
    c.rotation.y = Math.atan2(head.x, head.z);
    const P = A.player().pos; P.set(c.position.x, DECK, c.position.z); A.player().vel.set(0, 0, 0);
    G.voyage.local = new V(0, 0, -1.2);
    for (const e of G.enemies) if (!e.dead && !e.c.passive) e.remove = true;   // 섬의 짐승은 남겨 두고 떠난다
    A.toast('카누가 바다로 미끄러져 나간다…', 'big');
    A.hideQuest?.(true);
  },
  active() { return !!G.voyage; },
  reset() { if (G.voyage && G.voyage.mon) G.voyage.mon.dispose(); G.voyage = null; },
  // 플레이어 이동 전: 배를 움직이고 플레이어를 함께 실어 나른다
  pre(dt) {
    const vy = G.voyage; if (!vy) return;
    vy.t += dt;
    if (G.hp <= 0) { this.abort('dead'); return; }
    if (!vy.mon && vy.t > 7) { vy.mon = new Leviathan(); A.toast('바다가 갈라진다 — 심해의 군주!', 'big warn'); vy.speed = 0.9; }
    const sp = vy.mon && !vy.mon.dead ? 0.9 : vy.speed;
    const dx = vy.head.x * sp * dt, dz = vy.head.z * sp * dt;
    vy.pos.x += dx; vy.pos.z += dz;
    const P = A.player().pos; P.x += dx; P.z += dz;
    const c = G.canoeObj; vy.shake = Math.max(0, vy.shake - dt);
    c.position.set(vy.pos.x, 0.15 + Math.sin(vy.t * 1.6) * 0.06, vy.pos.z);
    c.rotation.z = Math.sin(vy.t * 1.1) * 0.04 + Math.sin(vy.t * 40) * vy.shake * 0.05; c.rotation.x = Math.sin(vy.t * 0.9) * 0.025;
    if (vy.mon) vy.mon.update(dt);
    if (vy.hp <= 0) { this.abort('boat'); return; }
    if (vy.mon && vy.mon.dead) {
      if (vy.winT < 0) vy.winT = 0; vy.winT += dt;
      if (vy.winT > 3.5) { const mon = vy.mon; mon.dispose(); G.voyage = null; G.sailed = true; A.onWin(); }
    }
  },
  deckY() { return DECK + (G.canoeObj ? G.canoeObj.position.y - 0.15 : 0); },
  // 플레이어 이동 뒤: 카누 안으로 가둔다
  clamp(P) {
    const vy = G.voyage; if (!vy) return;
    const h = vy.head, rx = P.x - vy.pos.x, rz = P.z - vy.pos.z;
    let lx = rx * h.z - rz * h.x, lz = rx * h.x + rz * h.z;
    // 타원형 선체 안 (폭 0.85, 길이 4.2)
    const e = Math.hypot(lx / 0.85, lz / 4.2); if (e > 1) { lx /= e; lz /= e; }
    P.x = vy.pos.x + h.z * lx + h.x * lz; P.z = vy.pos.z - h.x * lx + h.z * lz;
  },
  abort(why) {
    const vy = G.voyage; if (!vy) return;
    if (vy.mon) vy.mon.dispose();
    const c = G.canoeObj; c.position.copy(vy.home); c.rotation.set(0, vy.homeRot, 0);
    G.voyage = null;
    if (why === 'boat') {
      const d = A.world.dock, P = A.player().pos; P.set(d.x + 1, 0, d.z - 2); P.y = A.groundAt(P.x, P.z);
      G.hp = Math.max(G.hp, 30); A.toast('카누가 부서졌다… 파도에 떠밀려 선착장으로 돌아왔다. 카누를 고쳐 다시 도전하자', 'big warn');
    } else A.toast('바다에서 쓰러졌다… 카누는 파도에 떠밀려 선착장으로 돌아왔다', 'warn');
    A.hideQuest?.(false);
  },
};
