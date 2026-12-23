// 살아 있는 섬: 계절·날씨, 떠돌이 상인, 별똥별, 정령 축제, 고대 석판과 원, 보물, 마을 주민, 펫 원정, 매일·매주 도전
import * as THREE from 'three';
import { H, clamp, rand } from './util.js';

let G, A;                     // 게임 상태, main 이 넘겨주는 도구들
const S = {};                 // 저장되는 이벤트 상태
const O = { objs: [] };       // 화면 오브젝트 (저장 안 함)
const KST = () => new Date(Date.now() + 9 * 3600e3);
const dayKey = () => KST().toISOString().slice(0, 10);
const weekKey = () => { const d = KST(); const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); const dow = (d.getUTCDay() + 6) % 7; return 'W' + new Date(t - dow * 864e5).toISOString().slice(0, 10); };
function rng(seed) { let a = 0; for (const c of String(seed)) a = (a * 31 + c.charCodeAt(0)) | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pickR = (r, a) => a[Math.floor(r() * a.length)];
function landPoint(r, dMin, dMax, tries = 60) {
  for (let i = 0; i < tries; i++) {
    const a = r() * 6.283, d = dMin + r() * (dMax - dMin), x = Math.cos(a) * d, z = Math.sin(a) * d, h = H(x, z);
    if (h > 0.6 && h < 22 && Math.abs(H(x + 2, z) - H(x - 2, z)) < 2.2) return { x, z };
  }
  return { x: 8, z: 8 };
}

// ---------- 계절·날씨
export const SEASONS = ['봄', '여름', '가을', '겨울'];
const WEATHER = { clear: '맑음', rain: '비', fog: '안개', snow: '눈' };
const seasonIdx = () => Math.floor((G.day - 1) / 6) % 4;
function rollWeather() {
  const r = Math.random(), s = seasonIdx();
  S.weather = s === 3 ? (r < 0.4 ? 'snow' : r < 0.55 ? 'fog' : 'clear') : (r < (s === 0 ? 0.3 : s === 1 ? 0.15 : 0.25) ? 'rain' : r < 0.42 ? 'fog' : 'clear');
  if (S.weather !== 'clear') A.toast(`날씨가 바뀐다 — ${WEATHER[S.weather]}`);
}
function makePrecip() {
  const N = 1800, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 60; pos[i * 3 + 1] = Math.random() * 30; pos[i * 3 + 2] = Math.random() * 60; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uSp: { value: 18 }, uSnow: { value: 0 }, uA: { value: 0 } },
    vertexShader: `uniform float uT,uSp,uSnow;uniform vec3 uC;varying float vS;
      void main(){vec3 p=position;p.y=mod(p.y-uT*uSp,30.)-10.;p.x+=uSnow*sin(uT*.8+position.z)*1.2;
      p.xz=mod(p.xz-uC.xz,60.)-30.;vec4 mv=modelViewMatrix*vec4(p+vec3(uC.x,uC.y,uC.z),1.);
      gl_Position=projectionMatrix*mv;gl_PointSize=(uSnow>.5?70.:120.)/-mv.z;vS=uSnow;}`,
    fragmentShader: `uniform float uA;varying float vS;void main(){vec2 c=gl_PointCoord-.5;float a;
      if(vS>.5)a=smoothstep(.5,.15,length(c));else a=step(abs(c.x),.04)*(1.-abs(c.y)*1.6);
      gl_FragColor=vec4(vec3(vS>.5?1.:.75),a*uA*(vS>.5?.9:.45));}`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; A.scene.add(p); O.precip = p;
}

// ---------- 화면 오브젝트 도구
function glowTex(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.3, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const TEX = {};
const glowSprite = (col, s) => { const t = TEX[col] || (TEX[col] = glowTex(col)); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); sp.scale.setScalar(s); return sp; };
function label(text, col = '#fff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
  x.font = '700 26px Pretendard, "Noto Sans KR", sans-serif'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(text, 128, 34); x.fillStyle = col; x.fillText(text, 128, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, transparent: true })); sp.scale.set(2.4, 0.45, 1); return sp;
}
function runeTex(sym, col) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 64, 128); x.strokeStyle = col; x.lineWidth = 4; x.shadowColor = col; x.shadowBlur = 10; x.font = '40px serif'; x.fillStyle = col; x.textAlign = 'center';
  if (sym) x.fillText(sym, 32, 76); else { for (let i = 0; i < 4; i++) { x.beginPath(); const y = 18 + i * 26; x.moveTo(14, y); x.lineTo(32 + (i % 2 ? 14 : -6), y + 10); x.lineTo(50, y); x.stroke(); } }
  return new THREE.CanvasTexture(c);
}
const STONE = () => new THREE.MeshStandardMaterial({ color: 0x8c877c, roughness: 0.95 });
function place(obj, x, z, col) { const y = H(x, z); obj.position.set(x, y, z); A.scene.add(obj); O.objs.push(obj); if (col) { obj.userData.col = { x, z, r: col }; A.world.grid.add(obj.userData.col); } return obj; }
function remove(obj) { if (!obj) return; A.scene.remove(obj); if (obj.userData.col) A.world.grid.remove(obj.userData.col); const i = O.objs.indexOf(obj); if (i >= 0) O.objs.splice(i, 1); }

// ---------- 고대 석판·원
const LORE = [
  '우리는 바다를 건너 이 섬에 왔다. 불을 지킨 자만이 밤을 넘었다.',
  '숲의 정령들은 먹을 것을 나눈 자를 따른다. 그들은 지치면 잠들고, 배부르면 다시 일한다.',
  '별이 떨어진 자리에는 하늘의 쇠가 남는다. 그 쇠는 식지 않으며 부적이 된다.',
  '고대의 원은 밤의 순서를 기억한다. 먼저 달이 뜨고, 별이 깨어나고, 마지막에 해가 돌아온다.',
  '왕들은 섬을 지켰다. 곰은 숲을, 악어는 늪을, 독수리는 하늘을. 셋을 넘은 자만 바다를 건넌다.',
];
const RUNE = ['☾', '✦', '☀'];
const ORDER = [0, 1, 2];
function buildRuins() {
  const r = rng('ruins-v1');
  O.tabs = [];
  for (let i = 0; i < 5; i++) {
    const p = landPoint(r, 45 + i * 18, 70 + i * 20);
    const g = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 0.35), STONE()); slab.position.y = 1.0; slab.rotation.z = (r() - 0.5) * 0.15; g.add(slab);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), new THREE.MeshBasicMaterial({ map: runeTex(null, '#7fe8ff'), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    face.position.set(0, 1.05, 0.18); slab.add(face); face.position.y = 0.05;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.3, 7), STONE()); base.position.y = 0.05; g.add(base);
    g.rotation.y = r() * 6.28;
    place(g, p.x, p.z, 0.8); O.tabs.push({ i, x: p.x, z: p.z, g, face });
  }
  // 고대의 원: 세 기둥
  const c = landPoint(r, 90, 130); O.circle = { x: c.x, z: c.z, pil: [] };
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.25, 6, 28), STONE()); ring.rotation.x = Math.PI / 2; place(ring, c.x, c.z); ring.position.y += 0.1;
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * 6.283, x = c.x + Math.cos(a) * 3.4, z = c.z + Math.sin(a) * 3.4;
    const g = new THREE.Group(); const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 2.6, 8), STONE()); col.position.y = 1.3; g.add(col);
    const mat = new THREE.MeshBasicMaterial({ map: runeTex(RUNE[k], '#ffe08a'), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.2), mat); face.position.set(0, 1.5, 0.5); g.add(face);
    const gl = glowSprite('#ffd070', 1.6); gl.position.y = 2.9; gl.visible = false; g.add(gl);
    g.rotation.y = -a + Math.PI / 2 + Math.PI; place(g, x, z, 0.55); O.circle.pil.push({ k, x, z, mat, gl });
  }
  refreshRuins();
}
function refreshRuins() {
  if (!O.tabs) return;
  for (const t of O.tabs) t.face.material.opacity = S.tabs[t.i] ? 0.35 : 1;
  for (const p of O.circle.pil) { const on = S.circleDone || S.lit.includes(p.k); p.mat.opacity = on ? 1 : 0.35; p.gl.visible = on; }
  if (S.circleDone && !O.vault) {
    const v = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), STONE()); box.position.y = 0.4; v.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.15, 1.0), new THREE.MeshStandardMaterial({ color: 0xb89a50, metalness: 0.6, roughness: 0.4 })); lid.position.set(0, 0.95, -0.35); lid.rotation.x = -0.9; v.add(lid);
    const gl = glowSprite('#ffd070', 2.2); gl.position.y = 1.1; v.add(gl); O.vault = place(v, O.circle.x, O.circle.z);
  }
}

// ---------- 떠돌이 상인
const TRADES = [
  [{ wood: 20 }, { copper_ore: 3 }], [{ stone: 20 }, { tin_ore: 3 }], [{ hide: 4 }, { leather: 2 }], [{ berry: 10 }, { bread: 2 }],
  [{ fang: 3 }, { feather: 6 }], [{ meat: 6 }, { iron_ore: 2 }], [{ coal: 6 }, { arrow: 12 }], [{ star_iron: 1 }, { iron_ingot: 4 }],
  [{ spirit_dust: 3 }, { potion: 1 }], [{ relic: 1 }, { bronze_ingot: 3, iron_ingot: 3 }], [{ fiber: 20 }, { rope: 8 }], [{ herb: 6 }, { salve: 1 }],
];
function npc(id, x, z, name, col) {
  const p = new A.Player(A.scene, A.models, id); p.pos.set(x, H(x, z), z); p.yaw = Math.random() * 6; p.onGround = true; p.groundFn = (x, z, y) => A.builds.groundAt(x, z, y);
  const lb = label(name, col); lb.position.y = 2.35; p.root.add(lb); p.npcLabel = lb; return p;
}
function npcWalk(p, x, z, sp, dt) {
  const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.6) { p.vel.set(0, 0, 0); p.moveAmt = 0; return true; }
  const s = Math.min(sp, d * 2); p.vel.set(dx / d * s, 0, dz / d * s); p.moveAmt = 1;
  p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt; A.world.collide(p.pos, 0.4);
  const want = Math.atan2(dx, dz); let da = want - p.yaw; while (da > Math.PI) da -= 6.283; while (da < -Math.PI) da += 6.283; p.yaw += da * Math.min(1, dt * 8);
  return false;
}
function npcAnim(p, dt) {
  const P = A.player().pos; const far = Math.hypot(P.x - p.pos.x, P.z - p.pos.z) > 90;
  p.root.visible = !far; if (far) return;
  p.pos.y = A.builds.groundAt(p.pos.x, p.pos.z, p.pos.y + 1.2); p.root.position.copy(p.pos);
  if (p.atkT >= 0) { p.atkT += dt; if (p.atkT > (p.atkDur || 0.6)) p.atkT = -1; }
  p.updateAnim(dt, {});
}

// ---------- 마을
const NAMES = ['누리', '바위', '솔', '가람', '다솜', '미르', '한울', '여울', '마루', '아라'];
export const JOBS = { idle: '쉬는 중', wood: '나무꾼', cook: '요리사', smith: '대장장이', guard: '경비병' };
function campChest() { let b = null, bd = 45; for (const p of A.builds.places) if (p.kind === 'chest') { const d = Math.hypot(p.x, p.z); if (d < bd) { bd = d; b = p; } } return b; }
function spawnVillager(v) {
  const p = npc(v.char, v.x, v.z, v.name, '#ffe6a0'); v.p = p; setJobLook(v);
}
function setJobLook(v) { const w = { wood: 'stone_axe', guard: 'stone_spear', smith: 'club' }[v.job]; v.p.setWeapon(w || 'fist'); }
function giveTo(v, items) {
  const ch = campChest();
  if (ch) { ch.store = ch.store || {}; for (const k in items) ch.store[k] = (ch.store[k] || 0) + items[k]; }
  else { v.stock = v.stock || {}; for (const k in items) v.stock[k] = (v.stock[k] || 0) + items[k]; }
}
function takeFrom(need) { const ch = campChest(); if (!ch || !ch.store) return false; for (const k in need) if ((ch.store[k] || 0) < need[k]) return false; for (const k in need) ch.store[k] -= need[k]; return true; }
function villagerUpdate(v, dt) {
  const p = v.p; if (!p) return;
  if (v.state === 'walk') { if (npcWalk(p, v.hx, v.hz, 3.2, dt)) { v.state = 'home'; A.toast(`${v.name}이(가) 마을에 도착했다. 말을 걸어 일을 맡겨라`, 'good'); } npcAnim(p, dt); return; }
  v.t = (v.t || 0) - dt; v.wt = (v.wt || 0) - dt;
  // 일
  if (v.job === 'guard') {
    let tgt = null, bd = 9;
    for (const e of G.enemies) { if (e.dead || e.c.passive || Math.hypot(e.pos.x, e.pos.z) > 26) continue; const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z); if (d < bd + 20) { bd = d; tgt = e; } }
    if (tgt) {
      if (!npcWalk(p, tgt.pos.x, tgt.pos.z, 4.6, dt) || Math.hypot(tgt.pos.x - p.pos.x, tgt.pos.z - p.pos.z) < 2.3) {
        p.vel.set(0, 0, 0);
        if (Math.hypot(tgt.pos.x - p.pos.x, tgt.pos.z - p.pos.z) < 2.4 && v.wt <= 0) { v.wt = 1.4; p.atkT = 0; p.atkDur = 0.6; tgt.damage(14, p.pos, 2); A.fx.burst(tgt.pos.x, tgt.pos.y + 0.8, tgt.pos.z, 6, 'blood'); }
      }
      npcAnim(p, dt); return;
    }
  } else if (v.wt <= 0) {
    if (v.job === 'wood') { v.wt = 25; giveTo(v, { wood: 2, fiber: 1 }); }
    else if (v.job === 'cook') { v.wt = 15; if (takeFrom({ meat: 1 })) giveTo(v, { cooked: 1 }); else if (takeFrom({ wheat: 2 })) giveTo(v, { bread: 1 }); }
    else if (v.job === 'smith') { v.wt = 30; const hasF = A.builds.places.some(q => q.kind === 'furnace'); if (hasF) { if (takeFrom({ copper_ore: 1, tin_ore: 1 })) giveTo(v, { bronze_ingot: 1 }); else if (takeFrom({ iron_ore: 1, coal: 1 })) giveTo(v, { iron_ingot: 1 }); } }
    else v.wt = 10;
  }
  // 마을 안을 거닌다 (밤엔 불 곁으로)
  if (v.t <= 0) { v.t = rand(4, 9); const night = G.night > 0.5, a = Math.random() * 6.28, r = night ? rand(2.5, 4.5) : rand(3, 11); v.gx = Math.cos(a) * r; v.gz = Math.sin(a) * r; }
  if (v.gx !== undefined && npcWalk(p, v.gx, v.gz, 1.4, dt)) v.gx = undefined;
  npcAnim(p, dt);
}

// ---------- 도전 과제
const SUM = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const STAT = {
  wood: (s) => s.got.wood || 0, stone: (s) => s.got.stone || 0, fiber: (s) => s.got.fiber || 0, berry: (s) => s.got.berry || 0,
  hunt: (s) => SUM(s.kills), craft: (s) => s.craftN || 0, build: (s) => SUM(s.built), fuel: (s) => s.fuel || 0,
  ore: (s) => (s.got.copper_ore || 0) + (s.got.tin_ore || 0) + (s.got.iron_ore || 0) + (s.got.coal || 0), pet: () => S.petGot || 0, dust: (s) => s.got.spirit_dust || 0,
};
const DAILY = [['wood', '나무 {n}개 모으기', [40, 60, 80]], ['stone', '돌 {n}개 모으기', [30, 50]], ['fiber', '섬유 {n}개 모으기', [25, 40]], ['berry', '열매 {n}개 따기', [15, 25]],
  ['hunt', '동물 {n}마리 사냥', [3, 5]], ['craft', '아무거나 {n}번 만들기', [5, 8]], ['build', '건축 조각 {n}개 짓기', [8, 14]], ['fuel', '모닥불에 장작 {n}번 넣기', [5, 8]], ['pet', '펫이 모은 자원 {n}개 받기', [15, 30]]];
const WEEKLY = [['hunt', '맹수·짐승 {n}마리 사냥', [20]], ['ore', '광석 {n}개 캐기', [30]], ['build', '건축 조각 {n}개 짓기', [40]], ['pet', '펫이 모은 자원 {n}개 받기', [120]], ['craft', '{n}번 만들기', [30]], ['dust', '정령 가루 {n}개 모으기', [8]]];
function makeSet(key, pool, n) { const r = rng(key); const pool2 = [...pool], out = []; while (out.length < n && pool2.length) { const [id, t, ns] = pool2.splice(Math.floor(r() * pool2.length), 1)[0]; const need = pickR(r, ns); out.push({ id, t: t.replace('{n}', need), need, base: STAT[id](G.stats), claimed: false }); } return out; }
function ensureChallenges() {
  const dk = dayKey(), wk = weekKey();
  if (S.dKey !== dk) { S.dKey = dk; S.daily = makeSet(dk, DAILY, 3); }
  if (S.wKey !== wk) { S.wKey = wk; S.weekly = makeSet(wk, WEEKLY, 2); }
}
const prog = (c) => Math.min(c.need, STAT[c.id](G.stats) - c.base);

// ---------- 공개 API
export const Ev = {
  _S: () => S, _O: () => O,
  init(g, api) { G = g; A = api; makePrecip(); G.growMul = 1; },
  reset() {
    this.clear();
    Object.assign(S, { weather: 'clear', tabs: [0, 0, 0, 0, 0], lit: [], circleDone: false, tabReward: false, merchant: null, star: null, treasure: null, survivor: null, villagers: [], festival: false, meteorT: -1, petGot: 0, dKey: null, wKey: null, daily: [], weekly: [], wisps: 0 });
    buildRuins(); ensureChallenges();
  },
  clear() {
    for (const o of [...O.objs]) remove(o); O.tabs = null; O.circle = null; O.vault = null;
    for (const v of S.villagers || []) if (v.p) A.scene.remove(v.p.root);
    if (O.merchant) { A.scene.remove(O.merchant.root); O.merchant = null; }
    if (O.survivor) { A.scene.remove(O.survivor.root); O.survivor = null; }
    O.star = null; O.treasure = null; O.wisps = null;
  },
  serialize() {
    return { ...S, villagers: (S.villagers || []).map(v => ({ name: v.name, char: v.char, job: v.job, x: v.p ? v.p.pos.x : v.x, z: v.p ? v.p.pos.z : v.z, hx: v.hx, hz: v.hz, state: v.state, stock: v.stock })), festival: false, meteorT: -1 };
  },
  load(d) {
    this.reset(); if (!d) return;
    Object.assign(S, d, { villagers: [], festival: false, meteorT: -1 });
    refreshRuins();
    for (const v of d.villagers || []) { S.villagers.push(v); spawnVillager(v); }
    if (S.star) this.spawnStar(S.star); if (S.treasure) this.spawnTreasure(S.treasure); if (S.survivor) this.spawnSurvivor(S.survivor);
    if (S.merchant && S.merchant.day === G.day) this.spawnMerchant(); else S.merchant = null;
    if (G.flags.starCharm && !G.flags.starCharmApplied) { G.maxHp += 20; G.flags.starCharmApplied = true; }
    ensureChallenges();
  },
  seasonName() { return SEASONS[seasonIdx()]; },
  hudLine() { return `${SEASONS[seasonIdx()]} · ${WEATHER[S.weather] || '맑음'}${S.festival ? ' · 정령 축제' : ''}`; },
  warmAdj(out) { if (!out) return 0; const s = seasonIdx(); return (S.weather === 'rain' ? -0.35 : S.weather === 'snow' ? -0.7 : 0) + (s === 3 ? -0.35 * (G.night > 0.5 ? 1.5 : 1) : s === 1 ? 0.3 : 0); },
  onGather(n, y) {
    if (n.gen === 'abyss' && G.Abyss?.res()) { for (const k in y) y[k] *= 2; G.Abyss.onGather(n); }
    if (seasonIdx() === 2 && /berry|herb|mushroom/.test(n.type)) for (const k in y) y[k] += 1;
    if (S.weather === 'rain' && n.type === 'mushroom') for (const k in y) y[k] += 1;
  },
  petDelivered(n) { S.petGot = (S.petGot || 0) + n; },
  // --- 매 프레임
  update(dt) {
    const P = A.player().pos, t = performance.now() / 1000;
    G.growMul = (seasonIdx() === 0 ? 1.5 : seasonIdx() === 3 ? 0.5 : 1) * (S.weather === 'rain' ? 1.6 : 1);
    G.festival = S.festival;
    // 별똥별
    if (S.meteorT > 0) { S.meteorT -= dt; if (S.meteorT <= 0) this.meteor(); }
    if (O.fall) { const f = O.fall; f.k += dt / 1.6; const k = Math.min(1, f.k); f.s.position.lerpVectors(f.a, f.b, k * k); if (k >= 1) { A.scene.remove(f.s); O.fall = null; A.fx.burst(f.b.x, f.b.y + 0.5, f.b.z, 50, 'gold'); A.fx.burst(f.b.x, f.b.y + 0.5, f.b.z, 30, 'spark'); A.sfx.drum?.(0.6); this.spawnStar(S.star); } }
    if (O.star) O.star.children[1].scale.setScalar(2.2 + Math.sin(t * 3) * 0.3);
    // 정령 축제 불빛: 가까이 가면 정령 가루
    if (O.wisps) for (const w of O.wisps) { if (!w.visible) continue; w.position.y = w.userData.y + Math.sin(t * 1.5 + w.userData.ph) * 0.4; if (Math.hypot(w.position.x - P.x, w.position.z - P.z) < 1.7 && Math.abs(w.position.y - P.y - 1) < 2) { w.visible = false; A.addItem('spirit_dust', 1); A.fx.burst(w.position.x, w.position.y, w.position.z, 10, 'heal'); } }
    // 펫 원정 귀환
    for (const p of G.pets) if (p.mode === 'away' && G.clock >= p.awayUntil) this.petReturn(p);
    // 상인 떠남
    if (O.merchant) { if (G.phase > 0.62) { A.scene.remove(O.merchant.root); O.merchant = null; S.merchant = null; A.toast('떠돌이 상인이 길을 떠났다'); } else { const m = O.merchant; const d = Math.hypot(P.x - m.pos.x, P.z - m.pos.z); if (d < 6) m.yaw += ((Math.atan2(P.x - m.pos.x, P.z - m.pos.z) - m.yaw + 9.42) % 6.283 - 3.14) * Math.min(1, dt * 3); npcAnim(m, dt); } }
    if (O.survivor) { const sv = O.survivor; sv.yaw += dt * 0.2; npcAnim(sv, dt); }
    for (const v of S.villagers) villagerUpdate(v, dt);
    if (G.inv.star_charm > 0 && !G.flags.starCharm) { G.inv.star_charm--; G.flags.starCharm = true; G.flags.starCharmApplied = true; G.maxHp += 20; G.hp += 20; A.toast('별빛 부적이 몸에 스며든다 — 최대 체력 +20', 'big good'); A.renderInv(); }
    // 강수
    const pr = O.precip.material.uniforms, want = !G.under && (S.weather === 'rain' || S.weather === 'snow') ? 1 : 0;
    pr.uA.value += (want - pr.uA.value) * Math.min(1, dt * 0.8); pr.uT.value = t; pr.uC.value.copy(A.camera.position);
    pr.uSnow.value = S.weather === 'snow' || (pr.uSnow.value > 0.5 && S.weather !== 'rain') ? 1 : 0; pr.uSp.value = pr.uSnow.value ? 2.2 : 22;
    O.precip.visible = pr.uA.value > 0.01;
  },
  // 하늘 계산 뒤: 날씨에 맞게 안개·빛을 조정
  postSky() {
    const k = O.wk = (O.wk ?? 0) + (({ rain: 1, snow: 0.8, fog: 1 }[S.weather] || 0) - (O.wk ?? 0)) * 0.02, f = A.scene.fog, w = A.world;
    // 하늘: 날씨에 따라 구름이 덮이고, 비가 그친 뒤 낮이면 한동안 무지개
    if (w.skyU?.cover) {
      const su = w.skyU;
      su.cover.value += ((S.weather === 'rain' ? 0.9 : S.weather === 'snow' ? 0.8 : S.weather === 'fog' ? 0.62 : 0.49 + 0.08 * Math.sin(G.day * 1.7)) - su.cover.value) * 0.01;
      su.wet.value = k;
      if (S.weather === 'rain') O.rainT = 1; else if (O.rainT > 0) O.rainT = Math.max(0, O.rainT - 1 / 6000);
      const sy = su.sunDir.value.y;
      const rbT = (O.rainT > 0 && S.weather !== 'rain' && sy > 0.04 && sy < 0.5 && G.night < 0.3) ? Math.min(1, O.rainT * 1.6) : 0;
      su.rainbow.value += (rbT - su.rainbow.value) * 0.02;
    }
    if (k < 0.01) return;
    const fogK = S.weather === 'fog' ? 0.35 : S.weather === 'snow' ? 0.5 : 0.6;
    f.near *= 1 - k * (1 - fogK) * 0.9; f.far *= 1 - k * (1 - fogK);
    if (S.weather !== 'fog') { w.sun.intensity *= 1 - k * 0.55; w.hemi.intensity *= 1 - k * 0.15; }
    f.color.lerp(new THREE.Color(S.weather === 'snow' ? 0xc8d0d8 : 0x7a8088), k * 0.45 * (1 - G.night * 0.7));
  },
  // --- 시간 이벤트
  newDay() {
    ensureChallenges(); rollWeather(); S.festival = false; this.clearWisps();
    if (G.day % 7 === 1 && G.day > 1) A.toast(`계절: ${SEASONS[seasonIdx()]}`, 'big');
    if (G.day >= 3 && G.day % 3 === 0 && !O.merchant) { S.merchant = { day: G.day }; this.spawnMerchant(); A.toast('떠돌이 상인이 마을에 왔다 — 해가 질 때까지 머문다', 'big good'); }
    if (G.day >= 2 && G.day % 3 === 2 && !S.survivor && S.villagers.length < 4) { const p = landPoint(Math.random, 60, 150); S.survivor = p; this.spawnSurvivor(p); A.toast('멀리서 연기가 피어오른다 — 길 잃은 생존자가 있다 (지도에 노란 점)', 'big'); }
    if (S.star && S.star.day && G.day - S.star.day > 2) { remove(O.star); O.star = null; S.star = null; }
  },
  halfDay() { if (Math.random() < 0.5) rollWeather(); },
  nightStart() {
    if (G.finale) return;
    if (G.day % 7 === 0) { S.festival = true; this.spawnWisps(); A.toast('정령 축제의 밤 — 빛을 모으면 정령 가루. 펫이 두 배로 일한다', 'big good'); }
    if (G.day >= 2 && !S.star && Math.random() < 0.35) S.meteorT = rand(15, 70);
  },
  meteor() {
    const p = landPoint(Math.random, 40, 130); S.star = { x: p.x, z: p.z, day: G.day };
    const s = glowSprite('#c8b0ff', 6); A.scene.add(s); const b = new THREE.Vector3(p.x, H(p.x, p.z), p.z);
    O.fall = { s, a: new THREE.Vector3(p.x + 90, 140, p.z + 60), b, k: 0 };
    A.toast('하늘을 가르는 별똥별! 떨어진 자리에 별철이 있다 (지도에 보라 별)', 'big good');
  },
  spawnStar(st) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({ color: 0x3a3050, emissive: 0x9a70ff, emissiveIntensity: 0.9, roughness: 0.5, flatShading: true })); m.position.y = 0.4; g.add(m); const gl = glowSprite('#b090ff', 2.4); gl.position.y = 0.6; g.add(gl); O.star = place(g, st.x, st.z, 0.7); },
  spawnTreasure(t) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 })); g.add(m); const x1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.16), new THREE.MeshBasicMaterial({ color: 0xcc2a20 })); x1.position.y = 0.08; x1.rotation.y = 0.785; g.add(x1); const x2 = x1.clone(); x2.rotation.y = -0.785; g.add(x2); O.treasure = place(g, t.x, t.z); },
  spawnSurvivor(p) { const sv = npc(Math.random() < 0.5 ? 'primal-human' : 'heroine-caveman', p.x, p.z, '길 잃은 생존자', '#ffd860'); O.survivor = sv; const smoke = glowSprite('#999999', 3); smoke.position.set(1.5, 1, 0); sv.root.add(smoke); },
  spawnMerchant() { const m = npc('primal-human', 6.5, -5.5, '떠돌이 상인', '#a0ffb0'); m.yaw = -2.3; m.setOffhand?.('torch'); O.merchant = m; },
  spawnWisps() { this.clearWisps(); O.wisps = []; for (let i = 0; i < 26; i++) { const p = landPoint(Math.random, 6, 50); const w = glowSprite(i % 2 ? '#9fffd0' : '#a0c8ff', 1.1); w.userData = { y: H(p.x, p.z) + 1.3, ph: Math.random() * 6 }; w.position.set(p.x, w.userData.y, p.z); A.scene.add(w); O.wisps.push(w); } },
  clearWisps() { if (O.wisps) for (const w of O.wisps) A.scene.remove(w); O.wisps = null; },
  // --- 펫 원정
  sendExpedition(p) {
    if (p.energy < 50) { A.toast('원정을 가기엔 너무 지쳤다 (기력 50 이상)', 'warn'); return false; }
    p.energy -= 40; p.releaseNode?.(); p.mode = 'away'; p.awayUntil = G.clock + A.DAY * 0.5; p.root.visible = false;
    A.fx.burst(p.pos.x, p.pos.y + 0.8, p.pos.z, 30, 'spark'); A.toast(`${p.petName}이(가) 원정을 떠났다 — 반나절 뒤 돌아온다`, 'good'); return true;
  },
  petReturn(p) {
    const P = A.player().pos; p.mode = 'follow'; p.root.visible = true; p.pos.set(P.x + 2, 0, P.z + 2);
    const L = { wolf: { feather: 4, hide: 2, fang: 1 + (Math.random() < 0.5 ? 1 : 0) }, deer: { herb: 4, mushroom: 3, seed: 2, berry: 4 }, boar: { copper_ore: 3, tin_ore: 2, coal: 3, iron_ore: Math.random() < 0.5 ? 2 : 0 } }[p.kind] || {};
    L.spirit_dust = 1 + (Math.random() < 0.5 ? 1 : 0); if (Math.random() < 0.35) L.star_iron = 1;
    for (const k in L) if (L[k] > 0) p.bag[k] = (p.bag[k] || 0) + L[k];
    let map = '';
    if (!S.treasure && Math.random() < 0.4) { const t = landPoint(Math.random, 40, 150); S.treasure = t; this.spawnTreasure(t); map = ' 보물 지도도 물어 왔다! (지도에 빨간 X)'; }
    A.fx.burst(p.pos.x, p.pos.y + 0.8, p.pos.z, 30, 'gold'); A.sfx.level();
    A.toast(`${p.petName}이(가) 원정에서 돌아왔다 — 가방을 확인해라.${map}`, 'big good');
  },
  // --- 상호작용
  interact(P) {
    const near = (x, z, r) => Math.hypot(P.x - x, P.z - z) < r;
    if (O.merchant && near(O.merchant.pos.x, O.merchant.pos.z, 2.8)) return { kind: 'ev', label: '떠돌이 상인과 거래', act: () => this.openTrade() };
    if (O.survivor && near(O.survivor.pos.x, O.survivor.pos.z, 2.6)) return { kind: 'ev', label: '생존자 구하기 (음식 나눠주기: 구운 고기 1 또는 열매 4)', act: () => this.rescue() };
    for (const v of S.villagers) if (v.p && v.state === 'home' && near(v.p.pos.x, v.p.pos.z, 2.2)) return { kind: 'ev', label: `${v.name} (${JOBS[v.job]}) — 일 맡기기`, act: () => this.openVillager(v) };
    if (O.star && S.star && near(S.star.x, S.star.z, 2.4)) return { kind: 'ev', label: '별철 캐기', act: () => { A.addItem('star_iron', 2 + (Math.random() < 0.4 ? 1 : 0)); A.addItem('spirit_dust', 1); A.fx.burst(S.star.x, H(S.star.x, S.star.z) + 0.6, S.star.z, 30, 'gold'); A.sfx.stone?.(); remove(O.star); O.star = null; S.star = null; } };
    if (O.treasure && S.treasure && near(S.treasure.x, S.treasure.z, 2.4)) return { kind: 'ev', label: '보물 파내기', act: () => { for (const [k, n] of [['iron_ingot', 2], ['bronze_ingot', 2], ['star_iron', 1], ['spirit_dust', 2], ['arrow', 10], ['relic', 1]]) A.addItem(k, n); A.fx.burst(S.treasure.x, H(S.treasure.x, S.treasure.z) + 0.4, S.treasure.z, 40, 'gold'); A.sfx.level(); A.toast('보물 상자를 파냈다!', 'big good'); remove(O.treasure); O.treasure = null; S.treasure = null; } };
    if (O.tabs) for (const t of O.tabs) if (near(t.x, t.z, 2.6)) return { kind: 'ev', label: `고대 석판 읽기${S.tabs[t.i] ? ' (읽음)' : ''}`, act: () => this.readTablet(t.i) };
    if (O.circle) {
      if (S.circleDone && !S.vaultTaken && near(O.circle.x, O.circle.z, 2.2)) return { kind: 'ev', label: '고대의 금고 열기', act: () => { S.vaultTaken = true; for (const [k, n] of [['relic', 2], ['star_iron', 3], ['spirit_dust', 4]]) A.addItem(k, n); A.sfx.level(); A.toast('금고 속 고대의 지혜 — 펫이 15% 빨라졌다', 'big good'); } };
      for (const p of O.circle.pil) if (!S.circleDone && near(p.x, p.z, 1.9)) return { kind: 'ev', label: `${RUNE[p.k]} 기둥 만지기`, act: () => this.touchPillar(p.k) };
    }
    return null;
  },
  readTablet(i) {
    const first = !S.tabs[i]; S.tabs[i] = 1; refreshRuins();
    const n = S.tabs.filter(Boolean).length;
    A.openSheet(`<h2 class="disp">고대 석판 ${i + 1}/5</h2><p style="font-size:16px;line-height:1.7;margin:14px 0">“${LORE[i]}”</p><p class="sub">찾은 석판 ${n}/5 · J 일지의 기록에 남는다</p><div class="row"><button class="btn pri" id="closeM">닫기</button></div>`);
    if (first) { A.sfx.level(); A.addItem('spirit_dust', 1); }
    if (n === 5 && !S.tabReward) { S.tabReward = true; A.addItem('relic', 1); A.addItem('spirit_dust', 4); A.toast('다섯 석판을 모두 읽었다 — 고대 유물을 얻었다', 'big good'); }
  },
  touchPillar(k) {
    if (S.lit.includes(k)) return;
    S.lit.push(k); const i = S.lit.length - 1;
    if (ORDER[i] !== k) { S.lit = []; refreshRuins(); A.toast('기둥의 빛이 꺼졌다… 순서가 틀렸다', 'warn'); A.sfx.drum?.(0.2); return; }
    A.sfx.pick(); refreshRuins();
    if (S.lit.length === 3) { S.circleDone = true; G.flags.ancient = true; refreshRuins(); A.fx.burst(O.circle.x, H(O.circle.x, O.circle.z) + 1, O.circle.z, 60, 'gold'); A.toast('고대의 원이 깨어났다! 가운데에 금고가 열렸다', 'big good'); }
  },
  rescue() {
    const inv = G.inv; let ok = false;
    if (inv.cooked >= 1) { inv.cooked--; ok = true; } else if (inv.berry >= 4) { inv.berry -= 4; ok = true; }
    if (!ok) { A.toast('나눠줄 음식이 없다 (구운 고기 1 또는 열매 4)', 'warn'); return; }
    const sv = O.survivor; O.survivor = null; S.survivor = null; A.scene.remove(sv.root);
    const used = new Set(S.villagers.map(v => v.name)); const name = NAMES.find(n => !used.has(n)) || '이름 없는 자';
    const a = Math.random() * 6.28, v = { name, char: Math.random() < 0.5 ? 'primal-human' : 'heroine-caveman', job: 'idle', x: sv.pos.x, z: sv.pos.z, hx: Math.cos(a) * 6, hz: Math.sin(a) * 6, state: 'walk' };
    S.villagers.push(v); spawnVillager(v); A.renderInv(); A.sfx.level();
    A.toast(`${name}을(를) 구했다! 마을(모닥불)로 걸어간다`, 'big good'); A.writeSave();
  },
  openVillager(v) {
    const ch = campChest();
    const stock = Object.entries(v.stock || {}).filter(([, n]) => n > 0).map(([k, n]) => `${A.ITEMS[k]} ${n}`).join(', ');
    const DESC = { idle: '아무 일도 하지 않는다.', wood: '25초마다 나무 2·섬유 1을 마을 상자에 넣는다.', cook: '마을 상자의 생고기를 구운 고기로(밀 2개는 빵으로) 바꾼다.', smith: '화로가 있으면 상자의 구리+주석을 청동 주괴로, 철광석+석탄을 철 주괴로 녹인다.', guard: '마을(모닥불 26m) 안에 들어온 맹수와 싸운다.' };
    A.openSheet(`<h2 class="disp">${A.esc(v.name)}</h2><p class="sub">지금: ${JOBS[v.job]} — ${DESC[v.job]}</p>
      <p class="sub">${ch ? '마을 상자: 모닥불에서 가장 가까운 나무 상자 (45m 안)' : '<b style="color:#ffcc66">마을 상자가 없다</b> — 모닥불 근처에 나무 상자를 두면 결과물이 거기로 간다'}</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">${Object.entries(JOBS).map(([k, n]) => `<button class="btn ${k === v.job ? 'pri' : ''}" data-job="${k}">${n}</button>`).join('')}</div>
      ${stock ? `<div class="row"><span>맡아 둔 것: ${stock}</span><button class="btn" id="vTake">받기</button></div>` : ''}
      <div class="row"><button class="btn" id="closeM">닫기</button></div>`);
    document.querySelectorAll('[data-job]').forEach(b => b.onclick = () => { v.job = b.dataset.job; v.wt = 3; setJobLook(v); A.toast(`${v.name}: ${JOBS[v.job]} 일을 맡았다`); this.openVillager(v); });
    const tb = document.getElementById('vTake'); if (tb) tb.onclick = () => { for (const k in v.stock) A.addItem(k, v.stock[k]); v.stock = {}; this.openVillager(v); };
  },
  openTrade() {
    const r = rng('trade' + G.day), list = []; const pool = [...TRADES]; while (list.length < 5) list.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    const txt = (o) => Object.entries(o).map(([k, n]) => `${A.ICON[k] || ''}${A.ITEMS[k]} ${n}`).join(' + ');
    const can = (o) => Object.entries(o).every(([k, n]) => (G.inv[k] || 0) >= n);
    A.openSheet(`<h2 class="disp">떠돌이 상인</h2><p class="sub">"먼 섬에서 왔지. 좋은 물건이 있다네." — 해가 지면 떠난다</p>
      <div style="display:grid;gap:6px;margin:12px 0">${list.map(([a, b], i) => `<div class="row" style="justify-content:space-between"><span>${txt(a)} → <b>${txt(b)}</b></span><button class="btn ${can(a) ? 'pri' : ''}" data-tr="${i}" ${can(a) ? '' : 'disabled'}>교환</button></div>`).join('')}</div>
      <div class="row"><button class="btn" id="closeM">닫기</button></div>`);
    document.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { const [a, g] = list[+b.dataset.tr]; if (!can(a)) return; for (const k in a) G.inv[k] -= a[k]; for (const k in g) A.addItem(k, g[k]); A.sfx.craft?.(); A.renderInv(); this.openTrade(); });
  },
  // --- 일지 (J)
  openJournal(tab = 'ch') {
    ensureChallenges();
    const T = { ch: '도전', lore: '기록', vil: '마을', sea: '섬의 날씨' };
    const tabs = `<div class="row" style="gap:4px;justify-content:flex-start">${Object.entries(T).map(([k, n]) => `<button class="btn ${k === tab ? 'pri' : ''}" data-jt="${k}">${n}</button>`).join('')}</div>`;
    let body = '';
    if (tab === 'ch') {
      const row = (c, i, w) => { const v = prog(c), done = v >= c.need; return `<div class="row" style="justify-content:space-between"><span>${c.claimed ? '✔' : done ? '★' : '◻'} ${c.t} <b>${Math.max(0, v)}/${c.need}</b></span>${done && !c.claimed ? `<button class="btn pri" data-cl="${w}${i}">보상 받기</button>` : ''}</div>`; };
      body = `<h3>오늘의 도전 <span class="sub">${S.dKey} · 매일 0시(한국 시간)에 바뀐다</span></h3>${S.daily.map((c, i) => row(c, i, 'd')).join('')}
        <p class="sub">보상: 정령 가루 2 + 생활 물자</p><h3>이번 주 도전 <span class="sub">월요일에 바뀐다</span></h3>${S.weekly.map((c, i) => row(c, i, 'w')).join('')}<p class="sub">보상: 별철 2 · 정령 가루 5 · 철 주괴 2</p>`;
    } else if (tab === 'lore') {
      body = `${LORE.map((l, i) => `<p>${S.tabs[i] ? `<b>석판 ${i + 1}</b> — ${l}` : `<span class="sub">석판 ${i + 1} — 아직 찾지 못했다 (지도의 청록 네모)</span>`}</p>`).join('')}
        <p class="sub">고대의 원: ${S.circleDone ? '깨어남 ✔ (펫 15% 빨라짐)' : '잠들어 있다 — 지도의 금색 고리. 석판에 순서가 적혀 있다'}</p>`;
    } else if (tab === 'vil') {
      body = S.villagers.length ? S.villagers.map(v => `<p><b>${A.esc(v.name)}</b> — ${v.state === 'walk' ? '마을로 오는 중' : JOBS[v.job]}</p>`).join('') + '<p class="sub">주민 곁에서 E를 눌러 일을 맡긴다. 최대 4명.</p>'
        : '<p class="sub">아직 주민이 없다. 2일째부터 3일마다 길 잃은 생존자가 나타난다 — 음식을 나눠주면 마을로 온다.</p>';
    } else {
      body = `<p>지금: <b>${this.hudLine()}</b> · ${G.day}일째</p><p class="sub">계절은 6일마다 바뀐다 (봄 → 여름 → 가을 → 겨울).</p>
        <p>봄: 밭이 1.5배 빨리 자란다 · 여름: 밤에도 덜 춥다 · 가을: 열매·약초·버섯 +1 · 겨울: 춥고, 밭이 느리고, 눈이 온다</p>
        <p>비: 밭 1.6배, 버섯 +1, 밖이 춥다 · 눈: 매우 춥다 · 안개: 멀리 보이지 않는다</p>
        <p>떠돌이 상인: 3일마다 · 정령 축제: 7일마다 밤 · 별똥별: 밤에 가끔</p>`;
    }
    A.openSheet(`<h2 class="disp">일지</h2>${tabs}<div class="jbody">${body}</div><div class="row"><button class="btn" id="closeM">닫기</button></div>`, 'journal');
    document.querySelectorAll('[data-jt]').forEach(b => b.onclick = () => this.openJournal(b.dataset.jt));
    document.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => {
      const w = b.dataset.cl[0], c = (w === 'd' ? S.daily : S.weekly)[+b.dataset.cl.slice(1)]; if (c.claimed || prog(c) < c.need) return; c.claimed = true;
      const R = w === 'd' ? { spirit_dust: 2, ...pickR(Math.random, [{ cooked: 3 }, { arrow: 10 }, { rope: 4 }, { poultice: 2 }]) } : { star_iron: 2, spirit_dust: 5, iron_ingot: 2 };
      for (const k in R) A.addItem(k, R[k]); A.sfx.level(); A.toast('도전 완료! 보상을 받았다', 'good'); this.openJournal('ch');
    });
  },
  // --- 지도 표시
  drawMap(ctx, X, Z, full) {
    const dot = (x, z, c, r, shape) => { ctx.fillStyle = c; if (shape === 'sq') ctx.fillRect(X(x) - r, Z(z) - r, r * 2, r * 2); else { ctx.beginPath(); ctx.arc(X(x), Z(z), r, 0, 7); ctx.fill(); } };
    if (O.tabs) for (const t of O.tabs) dot(t.x, t.z, S.tabs[t.i] ? '#4a8a90' : '#6ff0ff', full ? 4 : 2.5, 'sq');
    if (O.circle) { ctx.strokeStyle = S.circleDone ? '#ffe08a' : '#c8a040'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(O.circle.x), Z(O.circle.z), full ? 7 : 4, 0, 7); ctx.stroke(); }
    if (S.star) { ctx.fillStyle = '#c8a0ff'; ctx.font = `${full ? 18 : 12}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('✦', X(S.star.x), Z(S.star.z) + 5); }
    if (S.treasure) { ctx.strokeStyle = '#ff3a2a'; ctx.lineWidth = 2.5; const x = X(S.treasure.x), z = Z(S.treasure.z), r = full ? 6 : 4; ctx.beginPath(); ctx.moveTo(x - r, z - r); ctx.lineTo(x + r, z + r); ctx.moveTo(x + r, z - r); ctx.lineTo(x - r, z + r); ctx.stroke(); }
    if (S.survivor) dot(S.survivor.x, S.survivor.z, '#ffd040', full ? 5 : 3);
    if (O.merchant) dot(O.merchant.pos.x, O.merchant.pos.z, '#80ff90', full ? 4 : 2.5);
    for (const v of S.villagers) if (v.p) dot(v.p.pos.x, v.p.pos.z, '#ffe6a0', full ? 3 : 1.8);
  },
};
