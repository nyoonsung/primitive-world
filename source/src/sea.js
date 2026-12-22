// 탈출 항해와 바다 괴물 '심해의 군주' (거대 바다뱀 + 촉수 셋)
// 괴물의 머리·촉수는 G.enemies 에 '부위'로 들어가서 기존 근접·활·투창 판정을 그대로 받는다
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

let G, A;
const V = THREE.Vector3;
const tmp = new V(), tmp2 = new V(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S = new V();
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (t) => t * t * (3 - 2 * t);
const DECK = 0.62, CANOE_HP = 420;

// ---------- 바다 용 모델 (게임 시작 뒤 뒤늦게 내려받기: 첫 로딩 시간에 영향 없음)
let dragonSrc = null, dragonState = 0;   // 0 없음, 1 받는 중, 2 완료, 3 실패
function loadDragon() {
  if (dragonState) return; dragonState = 1;
  fetch('models/sea-dragon.txt').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(txt => {
    const bin = atob(txt.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
    L.parse(buf.buffer, '', g => { dragonSrc = g.scene; dragonState = 2; }, e => { console.warn('sea-dragon', e); dragonState = 3; });
  }).catch(e => { console.warn('sea-dragon', e); dragonState = 3; });
}
// 뼈대는 직접 심은 것(root·spine·chest·neck1·neck2·head·tail0~6·wing1/2 L/R·arm1/2 L/R·leg1/2 L/R)
// 모델 공간: 앞 +X, 위 +Y, 왼날개 +Z → 회전은 모델 축 기준으로 주고 뼈 로컬로 바꿔 넣는다
const AX = new V(1, 0, 0), AY = new V(0, 1, 0), AZ = new V(0, 0, 1), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
class DragonRig {
  constructor() {
    const S = 16;
    this.g = new THREE.Group(); this.g.rotation.order = 'YXZ';
    this.inner = new THREE.Group(); this.inner.rotation.y = -Math.PI / 2; this.inner.scale.setScalar(S); this.g.add(this.inner);
    const m = dragonSrc; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); this.inner.add(m);
    this.bones = {};
    m.traverse(o => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; const mt = o.material; mt.metalness = Math.min(mt.metalness, 0.45); mt.envMapIntensity = 1.1; mt.emissive?.set(0x041a1e); this.mat = mt; }
    });
    // 쉬는 자세 저장
    for (const b of Object.values(this.bones)) { b.quaternion.copy(b.userData.rest || b.quaternion); b.userData.rest = b.quaternion.clone(); }
    m.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(m.matrixWorld).invert(), tm = new THREE.Matrix4(), pos = new V(), sc = new V();
    for (const b of Object.values(this.bones)) { tm.multiplyMatrices(inv, b.matrixWorld); const q = new THREE.Quaternion(); tm.decompose(pos, q, sc); b.userData.wq = q; b.userData.wqi = q.clone().invert(); }
    // 입·머리 중심 (모델 좌표 → 머리뼈 로컬)
    const hb = this.bones.head; this.hb = hb;
    const toLocal = (x, y, z) => hb.worldToLocal(m.localToWorld(new V(x, y, z)));
    this.mouthL = toLocal(0.42, 0.25, 0.02); this.headL = toLocal(0.35, 0.31, 0.02);
    this.acc = {};
  }
  // 모델 축 기준 회전 누적
  rot(n, axis, a) { if (!this.bones[n] || !a) return; const q = this.acc[n] || (this.acc[n] = new THREE.Quaternion()); q.premultiply(qa.setFromAxisAngle(axis, a)); }
  apply() {
    for (const [n, b] of Object.entries(this.bones)) {
      const d = this.acc[n];
      if (!d) { b.quaternion.copy(b.userData.rest); continue; }
      qb.copy(b.userData.wqi).multiply(d).multiply(b.userData.wq);
      b.quaternion.copy(b.userData.rest).multiply(qb); d.identity();
    }
  }
  headWorld(out) { return out.copy(this.headL).applyMatrix4(this.hb.matrixWorld); }
  mouthWorld(out) { return out.copy(this.mouthL).applyMatrix4(this.hb.matrixWorld); }
  // 한 프레임 자세. 날갯짓은 '내려치기 빠르게(40%) / 올리기 느리게(60%)', 바깥 날개는 늦게 따라오며 올릴 때 접힌다
  pose(o, dt) {
    const TAU = Math.PI * 2;
    this.ph = ((this.ph || 0) + dt * o.freq) % 1; const ph = this.ph;
    const w = ph < 0.4 ? ph / 0.4 * 0.5 : 0.5 + (ph - 0.4) / 0.6 * 0.5;           // 시간 비틀기
    const ph2 = (ph + 0.9) % 1, w2 = ph2 < 0.4 ? ph2 / 0.4 * 0.5 : 0.5 + (ph2 - 0.4) / 0.6 * 0.5;
    const up = ph >= 0.4 ? Math.sin((ph - 0.4) / 0.6 * Math.PI) : 0;                // 올리는 중 (바깥 날개 접힘)
    const e1 = o.amp * Math.cos(TAU * w) + o.wingUp, e2 = o.amp * 0.55 * Math.cos(TAU * w2) + o.wingUp * 0.35;
    const sweep = 0.14 * Math.sin(TAU * w) * o.amp / 0.55;
    this.bobY = -Math.cos(TAU * w) * o.amp;                                          // 내려칠 때 몸이 뜬다
    const chestOsc = 0.06 * Math.sin(TAU * w) * o.amp / 0.55;
    for (const s of [1, -1]) {   // s=1: 왼날개(모델 +Z)
      const L = s > 0 ? 'L' : 'R';
      this.rot('wing1' + L, AX, -s * e1);
      this.rot('wing1' + L, AY, s * (sweep - 0.85 * o.fold));
      this.rot('wing2' + L, AX, -s * (e2 - e1 * 0.25) + s * (0.32 * up * o.amp / 0.55 + 0.9 * o.fold));
      this.rot('wing2' + L, AY, -s * (0.45 * up * o.amp / 0.55 + 0.5 * o.fold));
      const claw = 0.1 * Math.sin(o.t * 1.3 + s * 1.7);
      this.rot('arm1' + L, AZ, claw + o.reach * 0.75 + o.struggle * 0.35 * Math.sin(o.t * 9 + s * 2));
      this.rot('arm2' + L, AZ, claw * 1.4 + o.reach * 0.45 - o.struggle * 0.3 * Math.sin(o.t * 11 + s));
      this.rot('leg1' + L, AZ, -o.bobV * 0.05 + 0.06 * Math.sin(o.t * 0.9 + s) - o.pitch * 0.3);
      this.rot('leg2' + L, AZ, -o.bobV * 0.07 + 0.08 * Math.sin(o.t * 0.9 + s - 0.7));
    }
    // 꼬리: 끝으로 갈수록 커지는 물결 + 몸이 돌 때 반대로 휘는 관성 + 날갯짓 채찍
    this.tph = ((this.tph || 0) + dt * 0.32) % 1;
    for (let i = 0; i < 7; i++) {
      const a = 0.035 + i * 0.022;
      this.rot('tail' + i, AY, Math.sin(TAU * this.tph - i * 0.65) * a + o.tailLag * (0.04 + i * 0.03) + o.struggle * 0.12 * Math.sin(o.t * 6 - i * 0.8));
      this.rot('tail' + i, AZ, 0.035 * Math.sin(TAU * w - 1.2 - i * 0.55) * o.amp / 0.55 - o.pitch * 0.05);
    }
    // 몸통·목: 가슴은 날갯짓에 흔들리고 목이 반대로 받아 머리는 안정. 목을 뒤로 젖히면 S자로 굽는다
    this.rot('spine', AZ, chestOsc * 0.5 + Math.sin(o.t * 1.1) * 0.02);
    this.rot('chest', AZ, chestOsc + Math.sin(o.t * 1.4) * 0.025 + o.roar * 0.12);
    const lk = clamp(o.look, -0.7, 1.1), nb = o.neckBack;
    this.rot('neck1', AZ, -chestOsc * 1.2 - lk * 0.28 + nb * 0.38 + o.roar * 0.12);
    this.rot('neck2', AZ, -lk * 0.32 + nb * 0.22 + o.roar * 0.18);
    this.rot('head', AZ, -lk * 0.4 - nb * 0.25 + o.roar * 0.3 + o.struggle * 0.18 * Math.sin(o.t * 10));
    const hy = clamp(o.headYaw, -0.7, 0.7);
    this.rot('neck1', AY, hy * 0.3); this.rot('neck2', AY, hy * 0.35); this.rot('head', AY, hy * 0.35 + o.struggle * 0.25 * Math.sin(o.t * 8.3) + o.tilt * 0.3);
    this.rot('head', AX, o.tilt * 0.25);
    this.apply();
    this.g.rotation.set(o.pitch, o.yaw, o.roll);
  }
}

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
    this.maxHp = Math.round(1700 * (G.Abyss?.dragonMul() || 1) * Math.max(1, (G.mode?.alphaHp || 1) / 1.5)); this.hp = this.maxHp; this.dead = false; this.t = 0;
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
    // 바다 용 모델이 있으면 머리·목 대신 용을 쓴다
    this.D = dragonState === 2 ? new DragonRig() : null; this.dyaw = 0; this.dpitch = 0; this.pp = { amp: 0.05, freq: 0.5, wingUp: 0, fold: 1, roar: 0, reach: 0, struggle: 0, neckBack: 0, pitch: 0.25 };
    if (this.D) { this.group.add(this.D.g); this.head.visible = false; this.D.g.position.set(0, -40, 0); }
    // 등지느러미
    this.spines = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.8, 4), mBelly, this.NECK); this.spines.frustumCulled = false; this.group.add(this.spines);
    if (this.D) { this.spines.visible = false; M4.makeScale(0, 0, 0); for (let i = 0; i < this.NECK; i++) this.segs.setMatrixAt(i, M4); }
    // 부위
    this.pHead = new Part(this, '심해의 군주', 1.2, this.D ? 2.1 : 1.5, 1);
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
    if (this.dead && this.sinkT > 0) { this.sinkT = Math.max(0, this.sinkT - dt * 0.8); const k = this.sinkT; for (let i = this.NECK; i < this.NECK + this.TS * 3; i++) { this.segs.getMatrixAt(i, M4); M4.decompose(tmp, Q, S); tmp.y -= dt * 6; S.multiplyScalar(k > 0 ? Math.min(1, 0.97 + k * 0.03) : 0); M4.compose(tmp, Q, k > 0 ? S : S.setScalar(0)); this.segs.setMatrixAt(i, M4); } this.segs.instanceMatrix.needsUpdate = true; }
    if (this.dead && this.D) { this.deadT += dt; this.headPos.y -= dt * (1 + this.deadT * 1.5); this.dragonPose(dt, P); if (this.deadT > 5) this.group.visible = false; return; }
    if (this.dead) { this.deadT += dt; this.head.position.y -= dt * 3; this.head.rotation.x += dt * 0.4; this.layNeck(dt); if (this.deadT > 4) this.group.visible = false; return; }
    const rate = this.angry ? 1.35 : 1;
    // ----- 머리
    const base = this.boatPt(6.5, -2.5, 11);           // 목뿌리: 배 앞 오른쪽 물속
    const idle = this.D ? this.boatPt(4 + Math.sin(t * 0.6) * 2, 9.5 + Math.sin(t * 1.3) * 0.5, 15 + Math.cos(t * 0.5) * 1.5) : this.boatPt(4.5 + Math.sin(t * 0.7) * 1.5, 6.2 + Math.sin(t * 1.3) * 0.6, 8.5 + Math.cos(t * 0.5) * 1.2);
    this.ht += dt; this.pHead.vulnerable = Math.max(0, this.pHead.vulnerable - dt);
    const jaw = this.head.userData.jaw; let jawOpen = 0.15 + Math.sin(t * 2) * 0.05;
    switch (this.hs) {
      case 'rise': { const k = ease(clamp(this.ht / (this.D ? 3.6 : 2.6), 0, 1)); this.headPos.lerpVectors(this.D ? tmp.copy(idle).setY(-14) : tmp.copy(base).setY(-6), idle, k); if (k >= 1) { this.hs = 'idle'; this.ht = 0; this.pHead.active = true; } jawOpen = 0.5; if (this.ht < dt * 2) { A.sfx.roar?.(); G.shake?.(0.6); const sp = this.D ? idle : base; for (let i = 0; i < (this.D ? 12 : 6); i++) A.fx.burst(sp.x + (Math.random() - 0.5) * (this.D ? 10 : 4), 0.3, sp.z + (Math.random() - 0.5) * (this.D ? 10 : 4), 14, 'water'); } break; }
      case 'idle': {
        this.headPos.lerp(idle, Math.min(1, dt * 2.5)); this.cool -= dt * rate;
        if (this.cool <= 0) { this.hs = Math.random() < 0.5 ? 'lungeWind' : 'spitWind'; this.ht = 0; }
        break;
      }
      case 'spitWind': { this.headPos.lerp(tmp.copy(idle).add(tmp2.set(0, 1.2, 0)), Math.min(1, dt * 4)); jawOpen = 0.2 + this.ht * 0.6; if (this.ht > 0.8 / rate) { this.spit(P); if (this.D) this.pp.neckBackV = -9; this.hs = 'idle'; this.ht = 0; this.cool = 2.2 + Math.random() * 1.5; } break; }
      case 'lungeWind': {
        const up = this.D ? this.boatPt(5, 12.5, 16) : this.boatPt(5, 9, 9.5); this.headPos.lerp(up, Math.min(1, dt * 3)); jawOpen = 0.6; this.mEye.emissiveIntensity = 2.2 + this.ht * 4;
        if (this.ht < dt * 1.5) { A.sfx.roar?.(); A.toast('심해의 군주가 고개를 치켜든다 — 피해라! (C 구르기)', 'warn'); }
        if (this.ht > 1.15 / rate) { this.lungeTo.set(P.x, DECK + 0.9, P.z); this.lungeFrom = this.headPos.clone(); this.hs = 'lunge'; this.ht = 0; }
        break;
      }
      case 'lunge': {
        const k = this.D ? Math.pow(clamp(this.ht / 0.6, 0, 1), 1.8) : ease(clamp(this.ht / 0.38, 0, 1)); this.headPos.lerpVectors(this.lungeFrom, this.lungeTo, k); jawOpen = 0.9 - k * 0.8;
        if (k >= 1) {
          const d = Math.hypot(P.x - this.lungeTo.x, P.z - this.lungeTo.z);
          if (d < 2.3) G.hurtPlayer(Math.round(34 * (G.mode?.enemyDmg || 1)), this.headPos, 1.6, this.pHead);
          this.hitBoat(55); G.shake?.(0.5); A.fx.burst(this.lungeTo.x, DECK, this.lungeTo.z, 30, 'water');
          this.hs = 'stuck'; this.ht = 0; this.pHead.vulnerable = 2.6; this.mEye.emissiveIntensity = 2.2;
          A.toast('머리가 카누에 박혔다 — 지금 베어라!', 'good');
        }
        break;
      }
      case 'stuck': { jawOpen = 0.1; this.headPos.y = lerp(this.headPos.y, DECK + (this.D ? 1.1 : 0.6), dt * 3); if (this.ht > 2.6) { this.hs = 'idle'; this.ht = 0; this.cool = 2 + Math.random() * 1.5; } break; }
    }
    if (this.D) this.dragonPose(dt, P); else {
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
    }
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
  dragonPose(dt, P) {
    const D = this.D, hs = this.dead ? 'dead' : this.hs, t = this.t, ht = this.dead ? this.deadT : this.ht;
    dt = Math.min(dt, 0.05);
    // 상태별 목표 자세 → 스프링으로 따라감 (가속·감속·살짝 넘치는 반동이 자연스럽게 생긴다)
    const T = { pitch: 0.08, wingUp: 0, fold: 0, amp: 0.68, freq: 0.52, roar: 0, reach: 0, struggle: 0, neckBack: 0 };
    if (hs === 'rise') Object.assign(T, ht < 2.2 ? { pitch: 0.25, fold: 1, amp: 0.05, neckBack: -0.3 } : { pitch: -0.15, roar: 1, wingUp: 0.35, amp: 0.6, freq: 0.6, neckBack: 0.6 });
    else if (hs === 'lungeWind') Object.assign(T, { pitch: -0.42, roar: 1, wingUp: 0.7, amp: 0.12, freq: 0.9, reach: 0.35, neckBack: 1 });
    else if (hs === 'lunge') Object.assign(T, { pitch: 0.92, fold: 0.85, wingUp: -0.2, amp: 0, reach: 0.85, neckBack: -0.7 });
    else if (hs === 'stuck') Object.assign(T, ht > 2.1 ? { pitch: 0.5, struggle: 0.5, amp: 0.6, freq: 1.0, wingUp: 0.2, neckBack: 0.9 } : { pitch: 0.95, struggle: 1, amp: 0.45, freq: 1.15, wingUp: 0.1, reach: 0.6, neckBack: -0.2 });
    else if (hs === 'spitWind') Object.assign(T, { pitch: -0.18, roar: 0.5, neckBack: 0.9, amp: 0.4, freq: 0.6 });
    else if (hs === 'dead') Object.assign(T, ht < 1.6 ? { pitch: -0.5, struggle: 1, amp: 0.6, freq: 1.4, roar: 1, neckBack: 0.8 } : { pitch: -1.0, fold: 0.5, amp: 0.05, freq: 0.3, roar: 0.4, neckBack: 0.4, wingUp: 0.4 });
    const pp = this.pp, fast = hs === 'lunge';
    const spr = (k, w, z = 0.8) => { const v = pp[k + 'V'] || 0, a = w * w * (T[k] - pp[k]) - 2 * z * w * v, nv = v + a * dt; pp[k + 'V'] = nv; pp[k] += nv * dt; };
    for (const k of ['wingUp', 'fold', 'amp', 'reach', 'struggle']) spr(k, fast ? 14 : 5);
    for (const k of ['roar', 'neckBack']) spr(k, fast ? 14 : 6, 0.6);
    pp.freq = lerp(pp.freq, T.freq, Math.min(1, dt * 2));
    spr('pitch', fast ? 11 : 3.2, 0.75);
    // 몸은 느긋하게 돌고, 머리가 먼저 노려본다. 돌 때 몸을 기울이고 꼬리는 반대로 휜다
    const R = D.g.position; let dy = Math.atan2(P.x - R.x, P.z - R.z) - this.dyaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const yr = dy * Math.min(1, dt * 1.1); this.dyaw += yr; const yawRate = yr / Math.max(dt, 1e-3);
    pp.roll = lerp(pp.roll || 0, clamp(-yawRate * 0.9, -0.3, 0.3) + pp.struggle * 0.07 * Math.sin(t * 6.5), Math.min(1, dt * 3));
    pp.tailLag = lerp(pp.tailLag || 0, clamp(-yawRate * 2.5, -1, 1), Math.min(1, dt * 1.5));
    pp.headYaw = lerp(pp.headYaw || 0, clamp(dy, -0.7, 0.7), Math.min(1, dt * 4));
    const hw = D.headWorld(tmp2); const lookT = (hs === 'lunge' || (hs === 'stuck' && ht < 2.1)) ? 0.25 : Math.atan2(hw.y - (P.y + 1), Math.hypot(P.x - hw.x, P.z - hw.z) + 0.1) - pp.pitch;
    pp.look = lerp(pp.look ?? lookT, lookT, Math.min(1, dt * 5));
    // 가끔 고개를 갸웃 (살아 있는 느낌)
    if (!this.tiltT || t > this.tiltT) { this.tiltT = t + 2.5 + Math.random() * 3; this.tiltTo = (Math.random() - 0.5) * 0.5; }
    pp.tilt = lerp(pp.tilt || 0, hs === 'idle' ? this.tiltTo : 0, Math.min(1, dt * 1.5));
    const prevBob = D.bobY || 0;
    D.pose({ t, freq: pp.freq, amp: Math.max(0, pp.amp), wingUp: pp.wingUp, fold: clamp(pp.fold, 0, 1.1), roar: pp.roar, reach: pp.reach, struggle: Math.max(0, pp.struggle), neckBack: pp.neckBack,
      pitch: pp.pitch, yaw: this.dyaw, roll: pp.roll, look: pp.look, headYaw: pp.headYaw, tilt: pp.tilt, tailLag: pp.tailLag, bobV: pp.bobV || 0 }, dt);
    pp.bobV = lerp(pp.bobV || 0, ((D.bobY || 0) - prevBob) / Math.max(dt, 1e-3), Math.min(1, dt * 6));
    D.g.updateMatrixWorld(true);
    // 머리가 목표점에 오도록 몸 전체를 옮긴다 (날갯짓에 따른 오르내림 포함)
    const bob = (hs === 'lunge' || (hs === 'stuck' && ht < 2.1)) ? 0 : (D.bobY || 0) * 0.7;
    const want = tmp.copy(this.headPos); want.y += bob;
    D.g.position.add(want.sub(D.headWorld(tmp2))); D.g.updateMatrixWorld(true);
    this.pHead.pos.copy(D.headWorld(tmp2));
    this.pHead.yaw = Math.atan2(P.x - this.pHead.pos.x, P.z - this.pHead.pos.z);
    // 내려칠 때 수면에 이는 물보라 (날개 밑 바람)
    if (!this.dead && pp.amp > 0.3 && D.ph > 0.3 && D.ph < 0.36 && !this._splashed) { this._splashed = true; for (let i = 0; i < 3; i++) A.fx.burst(R.x + (Math.random() - 0.5) * 10, 0.25, R.z + (Math.random() - 0.5) * 10, 8, 'water'); }
    if (D.ph > 0.5) this._splashed = false;
    if (hs === 'rise' && ht > 2.2 && !this._unfurl) { this._unfurl = true; A.sfx.roar?.(); G.shake?.(0.5); for (let i = 0; i < 10; i++) A.fx.burst(R.x + (Math.random() - 0.5) * 14, 0.3, R.z + (Math.random() - 0.5) * 14, 16, 'water'); }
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
      const m = new THREE.Mesh(this.orbGeo, this.orbMat); if (this.D) { this.D.mouthWorld(m.position); m.scale.setScalar(1.6); } else m.position.copy(this.headPos).add(tmp.set(0, -0.3, 0)); A.scene.add(m);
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
    this.sinkT = 1;   // 촉수는 물속으로 빨려 들어간다
    for (let i = this.orbs.length - 1; i >= 0; i--) this.killOrb(i);
    A.toast('심해의 군주가 깊은 바다로 가라앉는다!', 'big good');
    A.fx.burst(this.pHead.pos.x, this.pHead.pos.y, this.pHead.pos.z, 60, 'water');
  }
  dispose() {
    A.scene.remove(this.group); for (const tn of this.tent) A.scene.remove(tn.ring); for (let i = this.orbs.length - 1; i >= 0; i--) this.killOrb(i);
    for (const p of [this.pHead, ...this.pT]) { p.remove = true; p.active = false; }
    if (G.boss === this.pHead) G.boss = null;
  }
}

// ---------- 항해
export const Sea = {
  init(g, api) { G = g; A = api; setInterval(() => { if (G.won && !dragonState && G.state === 'play') loadDragon(); }, 10000); },   // 탈출 준비가 끝났을 때만 미리 받기 (평소엔 끊김 없음)
  start() {
    const c = G.canoeObj; if (!c || G.voyage) return; loadDragon();
    const head = new V(c.position.x, 0, c.position.z).normalize();          // 섬 바깥쪽
    G.voyage = { pos: new V(c.position.x, 0, c.position.z), head, t: 0, hp: CANOE_HP, speed: 4.2, home: c.position.clone(), homeRot: c.rotation.y, shake: 0, mon: null, winT: -1 };
    c.rotation.order = 'YXZ'; c.rotation.y = Math.atan2(head.x, head.z);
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
    if (!vy.mon && vy.t > 7 && (dragonState >= 2 || vy.t > 25)) { vy.mon = new Leviathan(); A.toast('바다가 갈라진다 — 심해의 군주!', 'big warn'); vy.speed = 0.9; }
    const sp = vy.mon && !vy.mon.dead ? 0.9 : vy.speed;
    const dx = vy.head.x * sp * dt, dz = vy.head.z * sp * dt;
    vy.pos.x += dx; vy.pos.z += dz;
    const P = A.player().pos; P.x += dx; P.z += dz;
    const c = G.canoeObj; vy.shake = Math.max(0, vy.shake - dt);
    // 파도를 탄다: 뱃머리·고물·양옆 높이로 기울기
    const W = A.world, h = vy.head, X = vy.pos.x, Z = vy.pos.z;
    const wy = W.waveH ? W.waveH(X, Z) : 0, bow = W.waveH ? W.waveH(X + h.x * 3.5, Z + h.z * 3.5) - W.waveH(X - h.x * 3.5, Z - h.z * 3.5) : 0;
    const side = W.waveH ? W.waveH(X + h.z * 1.2, Z - h.x * 1.2) - W.waveH(X - h.z * 1.2, Z + h.x * 1.2) : 0;
    vy.wy = lerp(vy.wy ?? wy, wy, Math.min(1, dt * 6)); vy.pitch = lerp(vy.pitch ?? 0, -Math.atan2(bow, 7) * 0.8, Math.min(1, dt * 4)); vy.roll = lerp(vy.roll ?? 0, Math.atan2(side, 2.4) * 0.5, Math.min(1, dt * 4));
    c.position.set(X, 0.15 + vy.wy * 0.85, Z);
    c.rotation.z = vy.roll + Math.sin(vy.t * 1.1) * 0.015 + Math.sin(vy.t * 40) * vy.shake * 0.05; c.rotation.x = vy.pitch;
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
