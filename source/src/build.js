// 건축: 3m 격자 위의 벽·바닥·경사로·문, 그리고 모닥불·작업대·침대·횃불대·함정·봉화
import * as THREE from 'three';
import { H, clamp } from './util.js';

export const S = 3;
export const PIECES = {
  wall: { name: '벽', cost: { wood: { wood: 3 }, plank: { plank: 2 }, stone: { stone: 4 }, brick: { brick: 3 } } },
  floor: { name: '바닥·지붕', cost: { wood: { wood: 3 }, plank: { plank: 2 }, stone: { stone: 4 }, brick: { brick: 3 } } },
  ramp: { name: '경사로', cost: { wood: { wood: 3 }, plank: { plank: 2 }, stone: { stone: 4 }, brick: { brick: 3 } } },
  door: { name: '문', cost: { wood: { wood: 4 }, plank: { plank: 3 }, stone: { stone: 3, wood: 2 }, brick: { brick: 2, plank: 2 } } },
};
export const PLACE = {
  fire: { name: '모닥불', cost: { wood: 4, stone: 4 }, r: 0.9 },
  bench: { name: '작업대', cost: { wood: 8, stone: 4 }, r: 1.1 },
  bed: { name: '짚 침대', cost: { wood: 6, fiber: 6, hide: 2 }, r: 1.0 },
  torch: { name: '횃불대', cost: { wood: 2, fiber: 1 }, r: 0.25 },
  trap: { name: '말뚝 함정', cost: { wood: 4, stone: 1 }, r: 0 },
  furnace: { name: '화로', kit: true, r: 1.2 }, pot: { name: '조리솥', kit: true, r: 0.8 }, tanner: { name: '무두질대', kit: true, r: 1.0 },
  chest: { name: '나무 상자', kit: true, r: 0.7 }, farm: { name: '밭', kit: true, r: 1.3 }, totem: { name: '귀환 토템', kit: true, r: 0.5 }, anvil: { name: '모루', kit: true, r: 0.8 },
};
export const MAT_NAME = { wood: '나무', plank: '판자', stone: '돌', brick: '벽돌' };
export const BUILD_SLOTS = ['wall', 'floor', 'ramp', 'door', 'fire', 'bench', 'bed', 'torch', 'trap'];
const MAXHP = { wood: 200, plank: 300, stone: 520, brick: 900 };

function canvasTex(draw, w = 256, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function plankTex() {
  return canvasTex((x, w, h) => {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const l = 30 + Math.random() * 12;
      x.fillStyle = `hsl(${26 + Math.random() * 8},${38 + Math.random() * 10}%,${l}%)`; x.fillRect(i * w / n, 0, w / n, h);
      for (let k = 0; k < 14; k++) { x.strokeStyle = `rgba(40,20,8,${0.12 + Math.random() * 0.15})`; x.beginPath(); const xx = i * w / n + Math.random() * w / n; x.moveTo(xx, 0); x.bezierCurveTo(xx + 6, h * 0.3, xx - 6, h * 0.6, xx + 3, h); x.stroke(); }
      x.fillStyle = 'rgba(25,12,4,.75)'; x.fillRect(i * w / n, 0, 3, h);
      x.fillStyle = 'rgba(30,18,10,.8)'; for (const yy of [h * 0.12, h * 0.88]) { x.beginPath(); x.arc(i * w / n + w / n / 2, yy, 4, 0, 7); x.fill(); }
    }
    x.fillStyle = 'rgba(60,35,15,.6)'; x.fillRect(0, h * 0.45, w, 12);
  });
}
function stoneTex() {
  return canvasTex((x, w, h) => {
    x.fillStyle = '#4a4640'; x.fillRect(0, 0, w, h);
    const rows = 6, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let cx = r % 2 ? -30 : 0;
      while (cx < w) {
        const bw = 50 + Math.random() * 40, l = 42 + Math.random() * 16;
        x.fillStyle = `hsl(${30 + Math.random() * 15},${6 + Math.random() * 8}%,${l}%)`;
        x.beginPath(); x.roundRect(cx + 3, r * rh + 3, bw - 6, rh - 6, 7); x.fill();
        x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(cx + 6, r * rh + 5, bw - 14, 4);
        cx += bw;
      }
    }
  });
}

class Campfire {
  constructor(b, x, z, y, fuel = 60) {
    this.kind = 'fire'; this.x = x; this.z = z; this.y = y; this.fuel = fuel; this.b = b;
    const g = new THREE.Group(); g.position.set(x, y, z); this.mesh = g;
    const stoneM = b.mats.rock;
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const m = new THREE.Mesh(b.geo.pebble, stoneM); m.position.set(Math.cos(a) * 0.85, 0.1, Math.sin(a) * 0.85); m.rotation.y = a * 3; m.castShadow = true; g.add(m); }
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(b.geo.log, b.mats.log); m.rotation.z = Math.PI / 2 - 0.5; m.rotation.y = i / 5 * Math.PI * 2; m.position.y = 0.28; g.add(m); }
    this.flames = [];
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(b.geo.flame, i < 2 ? b.mats.flame : b.mats.flame2); m.position.set(Math.cos(i * 2.1) * 0.16, 0.12, Math.sin(i * 2.1) * 0.16); g.add(m); this.flames.push(m); }
    this.ring = new THREE.Mesh(b.geo.ring, b.mats.ring); this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.1; g.add(this.ring);
    b.scene.add(g);
    this.col = { x, z, r: 0.9 }; b.world.grid.add(this.col);
  }
  get lit() { return this.fuel > 0; }
  get R() { return this.fuel > 0 ? 8 * clamp(this.fuel / 25, 0.45, 1) : 0; }
  update(dt, t, night, fx) {
    this.fuel = Math.max(0, this.fuel - dt * (night ? 0.42 : 0.22));
    const s = this.fuel > 0 ? 0.45 + 0.55 * Math.min(1, this.fuel / 40) : 0;
    this.strength = s;
    this.flames.forEach((f, i) => { const k = s * (0.75 + 0.25 * Math.sin(t * (9 + i) + i)); f.scale.set(k, k * (1 + 0.2 * Math.sin(t * 11 + i * 2)), k); f.visible = s > 0.02; });
    this.ring.scale.setScalar(Math.max(0.01, this.R)); this.ring.material.opacity = 0.05 + night * 0.2;
    this.ring.visible = this.R > 0.5;
    if (s > 0 && fx) fx.fire(this.x, this.y, this.z, s);
  }
}

export class Builds {
  constructor(g) {
    this.g = g; this.scene = g.scene; this.world = g.world;
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.pieces = new Map(); this.byCell = new Map(); this.byEdge = new Map();
    this.places = []; this.baseCache = new Map(); this.baseOv = new Map();
    const pt = plankTex(), st = stoneTex();
    const pk = canvasTex((x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = `hsl(${30 + Math.random() * 6},${45 + Math.random() * 8}%,${48 + Math.random() * 8}%)`; x.fillRect(0, i * h / 8, w, h / 8); x.fillStyle = 'rgba(70,40,15,.55)'; x.fillRect(0, i * h / 8, w, 2); for (let k = 0; k < 6; k++) { x.strokeStyle = 'rgba(90,50,20,.18)'; x.beginPath(); const yy = i * h / 8 + Math.random() * h / 8; x.moveTo(0, yy); x.lineTo(w, yy + (Math.random() - 0.5) * 6); x.stroke(); } x.fillStyle = 'rgba(40,25,10,.6)'; x.fillRect((i % 2 ? 0.3 : 0.7) * w, i * h / 8, 2, h / 8); } });
    const bk = canvasTex((x, w, h) => { x.fillStyle = '#d8c8b0'; x.fillRect(0, 0, w, h); const rows = 10, rh = h / rows; for (let r = 0; r < rows; r++) { for (let c = -1; c < 5; c++) { const bw = w / 4, ox = (r % 2) * bw / 2; x.fillStyle = `hsl(${8 + Math.random() * 8},${45 + Math.random() * 15}%,${34 + Math.random() * 10}%)`; x.fillRect(c * bw + ox + 2, r * rh + 2, bw - 4, rh - 4); } } });
    this.tex = { wood: pt, stone: st, plank: pk, brick: bk }; this.texN = {}; this.texR = {};
    const T = g.tex || {};
    if (T.wood) { this.tex.wood = this.tex.plank = T.wood.d; this.texN.wood = this.texN.plank = T.wood.n; this.texR.wood = this.texR.plank = T.wood.r; }
    if (T.stone) { this.tex.stone = T.stone.d; this.texN.stone = T.stone.n; this.texR.stone = T.stone.r; }
    this.mats = {
      rock: new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 1, flatShading: true }),
      log: new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 1 }),
      wood2: new THREE.MeshStandardMaterial({ color: 0x8a6038, roughness: 0.9 }),
      straw: new THREE.MeshStandardMaterial({ color: 0xd8bc6a, roughness: 1 }),
      hide: new THREE.MeshStandardMaterial({ color: 0x8a5a38, roughness: 1, side: THREE.DoubleSide }),
      flame: new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      flame2: new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      ring: new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.2, depthWrite: false }),
      stake: new THREE.MeshStandardMaterial({ color: 0xa07a4a, roughness: 0.9 }),
      ghostOk: new THREE.MeshBasicMaterial({ color: 0x60ff90, transparent: true, opacity: 0.38, depthWrite: false }),
      ghostNo: new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.38, depthWrite: false }),
    };
    const fl = new THREE.ConeGeometry(0.26, 1.2, 7, 1, true); fl.translate(0, 0.6, 0);
    this.geo = {
      pebble: new THREE.DodecahedronGeometry(0.26, 0), log: new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), flame: fl,
      ring: new THREE.RingGeometry(0.988, 1, 72), box: new THREE.BoxGeometry(1, 1, 1), post: new THREE.CylinderGeometry(0.12, 0.14, 1, 6),
      stake: (() => { const g = new THREE.ConeGeometry(0.07, 0.9, 5); g.translate(0, 0.45, 0); return g; })(),
    };
    // 미리보기(고스트)
    this.ghost = new THREE.Mesh(this.geo.box, this.mats.ghostOk); this.ghost.visible = false; this.ghost.renderOrder = 6; this.scene.add(this.ghost);
    this.ghostRing = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 20), this.mats.ghostOk); this.ghostRing.visible = false; this.scene.add(this.ghostRing);
    // 고정 광원 풀 (재컴파일 방지)
    this.lights = [];
    this.extra = []; this.lightN = 3;
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xff8a3a, 0, 24, 1.6); l.visible = i < 3; this.scene.add(l); this.lights.push(l); }   // 가까운 불빛만 (픽셀마다 계산되는 광원 수를 줄인다)
    this.ray = new THREE.Raycaster();
    this.time = 0;
  }
  // 지형만 본 칸의 기준 높이 (가장 높은 지점에 맞춤)
  naturalBase(cx, cz) {
    const k = cx * 10007 + cz;
    if (this.baseCache.has(k)) return this.baseCache.get(k);
    const x = cx * S, z = cz * S;
    let m = -1e9; for (const [a, b] of [[0, 0], [S, 0], [0, S], [S, S], [S / 2, 0], [0, S / 2], [S, S / 2], [S / 2, S], [S / 2, S / 2]]) m = Math.max(m, H(x + a, z + b));
    const v = Math.ceil((m + 0.08) * 10) / 10;
    this.baseCache.set(k, v); return v;
  }
  // 실제 건축 기준 높이: 이미 지은 건물 옆이면 그 건물 높이에 맞춰 바닥이 이어지게 (경사에서는 기둥으로 받침)
  cellBase(cx, cz) {
    const k = cx * 10007 + cz;
    if (this.baseOv.has(k)) return this.baseOv.get(k);
    const nat = this.naturalBase(cx, cz);
    let best = null;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if (!i && !j) continue;
      const v = this.baseOv.get((cx + i) * 10007 + cz + j);
      if (v === undefined) continue;
      if (nat - v <= 0.6 && v - nat <= 4.5 && (best === null || Math.abs(v - nat) < Math.abs(best - nat))) best = v;
    }
    return best ?? nat;
  }
  relevel(sx, sz, oldV, newV) {
    const set = new Set(), q = [[sx, sz]], key = (a, b) => a * 10007 + b;
    set.add(key(sx, sz));
    while (q.length) {
      const [cx, cz] = q.pop();
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const k = key(cx + i, cz + j);
        if (!set.has(k) && this.baseOv.get(k) === oldV) { set.add(k); q.push([cx + i, cz + j]); }
      }
    }
    for (const k of set) this.baseOv.set(k, newV);
    const inSet = (cx, cz) => set.has(key(cx, cz));
    const hit = [...this.pieces.values()].filter(p => p.ekey ? this.edgeCells(p.e, p.cx, p.cz).some(c => inSet(c[0], c[1])) : inSet(p.cx, p.cz));
    const d = newV - oldV;
    this.releveling = true;
    for (const p of hit) { this.removePiece(p, true); this.addPiece(this.spec(p.kind, { e: p.e, cx: p.cx, cz: p.cz, L: p.L, mat: p.mat, dir: p.dir }), p.hp); }
    this.releveling = false;
    for (const pl of this.places) if (inSet(Math.floor(pl.x / S), Math.floor(pl.z / S)) && pl.y > oldV - 0.5) { pl.y += d; pl.mesh.position.y += d; }
    const P = this.g.player?.pos;
    if (P && inSet(Math.floor(P.x / S), Math.floor(P.z / S)) && P.y > oldV - 0.5) P.y += d;
  }
  claimBase(cx, cz, v) {
    const k = cx * 10007 + cz;
    if (this.baseOv.has(k)) return;
    const nat = this.naturalBase(cx, cz);
    if (nat - v <= 0.6 && v - nat <= 4.5) this.baseOv.set(k, v);
  }
  edgeCells(e, cx, cz) { return e === 'h' ? [[cx, cz - 1], [cx, cz]] : [[cx - 1, cz], [cx, cz]]; }
  edgeBase(e, cx, cz) {
    const [a, b] = this.edgeCells(e, cx, cz);
    const oa = this.baseOv.get(a[0] * 10007 + a[1]), ob = this.baseOv.get(b[0] * 10007 + b[1]);
    // 벽은 이미 지은 쪽(건물) 높이를 따른다. 바깥 칸의 지형 때문에 벽이 들쭉날쭉하지 않게
    if (oa !== undefined || ob !== undefined) return Math.max(oa ?? -1e9, ob ?? -1e9);
    return Math.max(this.cellBase(...a), this.cellBase(...b));
  }
  edgeSeg(e, cx, cz) { return e === 'h' ? [cx * S, cz * S, cx * S + S, cz * S] : [cx * S, cz * S, cx * S, cz * S + S]; }
  edgeGroundMin(e, cx, cz) { const [x1, z1, x2, z2] = this.edgeSeg(e, cx, cz); let m = 1e9; for (let i = 0; i <= 4; i++) m = Math.min(m, H(x1 + (x2 - x1) * i / 4, z1 + (z2 - z1) * i / 4)); return m; }
  playerLevel(x, z, y) { const b = this.cellBase(Math.floor(x / S), Math.floor(z / S)); return Math.max(0, Math.floor((y - b + 1.0) / S)); }

  // ---------- 조각 명세 계산
  spec(kind, o) {
    const sp = Object.assign({ kind }, o);
    if (kind === 'wall' || kind === 'door') {
      const base = this.edgeBase(o.e, o.cx, o.cz);
      sp.yb = o.L === 0 ? Math.min(base, this.edgeGroundMin(o.e, o.cx, o.cz)) - 0.35 : base + S * o.L;
      sp.yt = base + S * o.L + S;
      sp.seg = this.edgeSeg(o.e, o.cx, o.cz);
      sp.key = `e:${o.e}:${o.cx}:${o.cz}:${o.L}`; sp.ekey = `${o.e}:${o.cx}:${o.cz}`;
    } else {
      const base = this.cellBase(o.cx, o.cz);
      sp.y = base + S * o.L;
      sp.key = `${kind === 'ramp' ? 'r' : 'c'}:${o.cx}:${o.cz}:${o.L}`; sp.ckey = `${o.cx}:${o.cz}`; // 경사로는 바닥 위에도 놓을 수 있다 (실내 계단)
      if (kind === 'floor') sp.ground = Math.min(H(o.cx * S, o.cz * S), H(o.cx * S + S, o.cz * S), H(o.cx * S, o.cz * S + S), H(o.cx * S + S, o.cz * S + S));
    }
    return sp;
  }
  buildMesh(sp) {
    const tex = this.tex[sp.mat];
    const mat = new THREE.MeshStandardMaterial({ map: tex, normalMap: this.texN[sp.mat] || null, roughnessMap: this.texR[sp.mat] || null, roughness: this.texR[sp.mat] ? 1 : sp.mat === 'stone' ? 0.95 : 0.85, color: sp.mat === 'plank' ? 0xffe8c8 : 0xffffff });
    const g = new THREE.Group();
    const add = (w, h, d, x, y, z, m = mat) => { const mm = new THREE.Mesh(this.geo.box, m); mm.scale.set(w, h, d); mm.position.set(x, y, z); mm.castShadow = true; mm.receiveShadow = true; mm.userData.piece = sp; g.add(mm); return mm; };
    if (sp.kind === 'wall' || sp.kind === 'door') {
      const [x1, z1, x2, z2] = sp.seg, h = sp.yt - sp.yb;
      g.position.set((x1 + x2) / 2, sp.yb, (z1 + z2) / 2);
      if (sp.e === 'v') g.rotation.y = Math.PI / 2;
      if (sp.kind === 'wall') add(S + 0.12, h, 0.26, 0, h / 2, 0);
      else {
        const dh = 2.3, top = sp.yt - sp.yb, doorBottom = top - S;
        add(0.95, h, 0.26, -S / 2 + 0.475, h / 2, 0); add(0.95, h, 0.26, S / 2 - 0.475, h / 2, 0);
        add(1.1, top - doorBottom - dh, 0.26, 0, doorBottom + dh + (top - doorBottom - dh) / 2, 0);
        if (doorBottom > 0.05) add(1.1, doorBottom, 0.26, 0, doorBottom / 2, 0);
        const hinge = new THREE.Group(); hinge.position.set(-0.53, doorBottom, 0.08); g.add(hinge);
        const leaf = add(1.04, dh - 0.05, 0.1, 0.52, dh / 2, 0, new THREE.MeshStandardMaterial({ map: this.tex.wood, color: 0xb08060, roughness: 0.9 }));
        g.remove(leaf); hinge.add(leaf); sp.hinge = hinge;
      }
      tex.repeat.set(1, 1);
    } else if (sp.kind === 'floor') {
      g.position.set(sp.cx * S + S / 2, sp.y, sp.cz * S + S / 2);
      add(S + 0.04, 0.3, S + 0.04, 0, -0.15, 0);
      if (sp.L === 0 && sp.y - sp.ground > 0.25) {
        const ph = sp.y - sp.ground + 0.3;
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Mesh(this.geo.post, this.mats.log); p.scale.set(1, ph, 1); p.position.set(a * (S / 2 - 0.2), -ph / 2, b * (S / 2 - 0.2)); p.castShadow = true; g.add(p); }
      }
    } else if (sp.kind === 'ramp') {
      g.position.set(sp.cx * S + S / 2, sp.y + S / 2, sp.cz * S + S / 2);
      g.rotation.y = sp.dir * Math.PI / 2;
      const m = add(S, 0.25, S * Math.SQRT2, 0, 0, 0); m.rotation.x = -Math.PI / 4;
      // 경사로 아래가 비면 기둥으로 받친다
      if (sp.L === 0) {
        const pg = new THREE.Group(); pg.rotation.y = -g.rotation.y; pg.position.y = -S / 2; g.add(pg);
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const wx = sp.cx * S + S / 2 + a * (S / 2 - 0.25), wz = sp.cz * S + S / 2 + b * (S / 2 - 0.25);
          const top = (this.rampH(sp, wx, wz) ?? sp.y) - 0.15, gr = H(wx, wz);
          if (top - gr < 0.25) continue;
          const p = new THREE.Mesh(this.geo.post, this.mats.log); p.scale.set(1, top - gr + 0.3, 1);
          p.position.set(a * (S / 2 - 0.25), (top + gr - 0.3) / 2 - sp.y, b * (S / 2 - 0.25)); p.castShadow = true; pg.add(p);
        }
      }
    }
    sp.mesh = g; sp.matRef = mat;
    return g;
  }
  canAfford(cost) { const inv = this.g.inv; for (const k in cost) if ((inv[k] || 0) < cost[k]) return false; return true; }
  pay(cost) { for (const k in cost) this.g.inv[k] -= cost[k]; }
  addPiece(sp, hp) {
    sp.maxHp = MAXHP[sp.mat]; sp.hp = hp ?? sp.maxHp;
    const myB = sp.ekey ? sp.yt - S * sp.L - S : sp.y - S * sp.L;
    const myCells = sp.ekey ? this.edgeCells(sp.e, sp.cx, sp.cz) : [[sp.cx, sp.cz]];
    if (!this.releveling) for (const [cx, cz] of myCells) {
      if (this.baseOv.has(cx * 10007 + cz)) continue;
      // 오르막 쪽으로 넓히면 기존 건물 전체를 새 높이로 들어올려 바닥을 하나로 잇는다 (계단식 틈 방지)
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const v = this.baseOv.get((cx + i) * 10007 + cz + j);
        if (v !== undefined && myB - v > 0.05 && myB - v <= 1.65) this.relevel(cx + i, cz + j, v, myB);
      }
    }
    for (const [cx, cz] of myCells) this.claimBase(cx, cz, myB);
    this.buildMesh(sp); this.group.add(sp.mesh);
    this.pieces.set(sp.key, sp);
    if (sp.ekey) { if (!this.byEdge.has(sp.ekey)) this.byEdge.set(sp.ekey, []); this.byEdge.get(sp.ekey).push(sp); }
    if (sp.ckey) { if (!this.byCell.has(sp.ckey)) this.byCell.set(sp.ckey, []); this.byCell.get(sp.ckey).push(sp); }
    this.tint(sp);
    return sp;
  }
  removePiece(sp, keepPlaces) {
    this.pieces.delete(sp.key); this.group.remove(sp.mesh);
    sp.mesh.traverse(o => { if (o.isMesh && o.material !== this.mats.log) o.material.dispose?.(); });
    const arr = sp.ekey ? this.byEdge.get(sp.ekey) : this.byCell.get(sp.ckey);
    if (arr) { const i = arr.indexOf(sp); if (i >= 0) arr.splice(i, 1); }
    // 받치던 바닥이 사라지면 위의 설치물은 아래로 떨어진다
    if (!keepPlaces && sp.kind !== 'wall' && sp.kind !== 'door') for (const pl of this.places) {
      if (Math.floor(pl.x / S) !== sp.cx || Math.floor(pl.z / S) !== sp.cz || Math.abs(pl.y - sp.y) > 0.4) continue;
      pl.y = this.groundAt(pl.x, pl.z, pl.y - 0.2); pl.mesh.position.y = pl.y; if (pl.light) pl.light.position?.setY?.(pl.y + 1);
    }
  }
  tint(sp) {
    const k = sp.hp / sp.maxHp;
    sp.mesh.traverse(o => { if (o.isMesh && o.material.map) o.material.color.setRGB(1, 0.55 + 0.45 * k, 0.5 + 0.5 * k); });
  }
  damage(sp, dmg, from) {
    if (!sp || !this.pieces.has(sp.key)) return;
    sp.hp -= dmg; this.tint(sp);
    const c = sp.mesh.position;
    this.g.fx.burst(from ? (from.x + c.x) / 2 : c.x, (sp.yb ?? sp.y) + 1.2, from ? (from.z + c.z) / 2 : c.z, 5, sp.mat === 'stone' ? 'stone' : 'wood');
    this.g.onPieceHit(sp);
    if (sp.hp <= 0) { this.removePiece(sp); this.g.onPieceBroken(sp); }
  }
  repair(sp) { sp.hp = Math.min(sp.maxHp, sp.hp + 70); this.tint(sp); }

  // ---------- 충돌: 벽(원-선분)
  collide(p, r, y, h, forEnemy) {
    const cx = Math.floor(p.x / S), cz = Math.floor(p.z / S);
    let blocked = null;
    for (let i = -1; i <= 2; i++) for (let j = -1; j <= 2; j++) for (const e of ['h', 'v']) {
      const arr = this.byEdge.get(`${e}:${cx + i}:${cz + j}`); if (!arr) continue;
      for (const sp of arr) {
        if (sp.kind === 'door' && !forEnemy) continue;
        if (y + h < sp.yb || y > sp.yt - 0.05) continue;
        const [x1, z1, x2, z2] = sp.seg;
        const dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz;
        let t = ((p.x - x1) * dx + (p.z - z1) * dz) / L2; t = clamp(t, 0, 1);
        const qx = x1 + dx * t, qz = z1 + dz * t;
        let nx = p.x - qx, nz = p.z - qz; const d = Math.hypot(nx, nz), R = r + 0.15;
        if (d < R) {
          if (d < 1e-4) { nx = -dz; nz = dx; } const k = (R - Math.max(d, 1e-4)) / Math.max(d, 1e-4);
          if (d < 1e-4) { const l = Math.hypot(nx, nz); p.x += nx / l * R; p.z += nz / l * R; } else { p.x += nx * k; p.z += nz * k; }
          blocked = sp;
        }
      }
    }
    return blocked;
  }
  // 두 점 사이에 벽이 있는가 (공격 차단)
  lineBlocked(ax, az, bx, bz, y) {
    const minx = Math.floor(Math.min(ax, bx) / S) - 1, maxx = Math.floor(Math.max(ax, bx) / S) + 1;
    const minz = Math.floor(Math.min(az, bz) / S) - 1, maxz = Math.floor(Math.max(az, bz) / S) + 1;
    if ((maxx - minx) * (maxz - minz) > 64) return false;
    const cr = (x1, z1, x2, z2, x3, z3) => (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1);
    for (let i = minx; i <= maxx; i++) for (let j = minz; j <= maxz; j++) for (const e of ['h', 'v']) {
      const arr = this.byEdge.get(`${e}:${i}:${j}`); if (!arr) continue;
      for (const sp of arr) {
        if (y + 1.2 < sp.yb || y + 0.5 > sp.yt) continue;
        const [x1, z1, x2, z2] = sp.seg;
        const d1 = cr(ax, az, bx, bz, x1, z1), d2 = cr(ax, az, bx, bz, x2, z2), d3 = cr(x1, z1, x2, z2, ax, az), d4 = cr(x1, z1, x2, z2, bx, bz);
        if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return sp;
      }
    }
    return null;
  }
  rampH(sp, x, z) {
    const lx = x - sp.cx * S, lz = z - sp.cz * S;
    if (lx < -0.05 || lz < -0.05 || lx > S + 0.05 || lz > S + 0.05) return null;
    const t = [lz, lx, S - lz, S - lx][sp.dir] / S;
    return sp.y + S * clamp(t, 0, 1);
  }
  groundAt(x, z, y) {
    let h = H(x, z);
    const arr = this.byCell.get(`${Math.floor(x / S)}:${Math.floor(z / S)}`);
    if (arr) for (const sp of arr) {
      if (sp.kind === 'floor') { if (sp.y <= y + 0.7 && sp.y > h) h = sp.y; }
      else { const rh = this.rampH(sp, x, z); if (rh !== null && rh <= y + 1.0 && rh > h) h = rh; }
    }
    for (const pl of this.places) if (pl.kind === 'bench' || pl.kind === 'bed') { /* 평평한 위치는 생략 */ }
    return h;
  }
  hasRoof(x, z, y) { return this.cellRoofed(Math.floor(x / S), Math.floor(z / S), y); }
  cellRoofed(cx, cz, y) {
    const arr = this.byCell.get(`${cx}:${cz}`); if (!arr) return false;
    return arr.some(sp => sp.kind === 'floor' ? sp.y > y + 1.6 && sp.y < y + 7 : sp.y + S > y + 1.6 && sp.y < y + 7);
  }
  edgeClosed(e, cx, cz, y) {
    return (this.byEdge.get(`${e}:${cx}:${cz}`) || []).some(sp => sp.yb <= y + 0.7 && sp.yt >= y + 2.0);
  }
  // 집 안인가: 같은 높이에서 벽·문을 넘지 않고 갈 수 있는 칸들을 모두 훑어, 전부 지붕이 있고 밖으로 새지 않아야 한다
  shelterInfo(x, z, y) {
    const c0 = [Math.floor(x / S), Math.floor(z / S)];
    const seen = new Set([c0.join(':')]), q = [c0];
    while (q.length) {
      const [cx, cz] = q.shift();
      if (!this.cellRoofed(cx, cz, y)) return { ok: false, why: 'roof' };
      const nb = [['h', cx, cz, cx, cz - 1], ['h', cx, cz + 1, cx, cz + 1], ['v', cx, cz, cx - 1, cz], ['v', cx + 1, cz, cx + 1, cz]];
      for (const [e, ex, ez, nx, nz] of nb) {
        if (this.edgeClosed(e, ex, ez, y)) continue;
        const k = nx + ':' + nz; if (seen.has(k)) continue;
        seen.add(k); q.push([nx, nz]);
        if (seen.size > 30) return { ok: false, why: 'open' };
      }
    }
    return { ok: true, cells: seen.size };
  }
  isSheltered(x, z, y) { return this.shelterInfo(x, z, y).ok; }

  // ---------- 조준 지점 계산
  aimHit(cam, maxD = 18) {
    this.ray.setFromCamera({ x: 0, y: 0 }, cam); this.ray.far = maxD;
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    let best = null;
    const hits = this.ray.intersectObjects(this.group.children, true);
    if (hits.length) best = { p: hits[0].point.clone(), n: hits[0].face ? hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld) : new THREE.Vector3(0, 1, 0), dist: hits[0].distance, piece: hits[0].object.userData.piece };
    for (let t = 0.5; t < (best ? best.dist : maxD); t += 0.25) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < H(x, z)) { best = { p: new THREE.Vector3(x, H(x, z), z), n: new THREE.Vector3(0, 1, 0), dist: t }; break; }
    }
    return best;
  }
  target(kind, hit, camYaw, mat) {
    if (!hit) return null;
    const p = hit.p;
    const P = this.g.player.pos;
    if (PLACE[kind]) {
      const q = p.clone().addScaledVector(hit.n, 0.05);
      const y = this.groundAt(q.x, q.z, q.y + 0.3);
      let ok = Math.hypot(q.x - P.x, q.z - P.z) < 9 && H(q.x, q.z) > -0.3;
      const r = Math.max(PLACE[kind].r, 0.6);
      for (const pl of this.places) if (Math.hypot(pl.x - q.x, pl.z - q.z) < r + Math.max(PLACE[pl.kind]?.r || 1.5, 0.6)) ok = false;
      this.world.grid.near(q.x, q.z, o => { if (!(o.node && o.node.charges <= 0) && Math.hypot(o.x - q.x, o.z - q.z) < o.r + r) ok = false; });
      if (kind === 'fire' && Math.hypot(q.x - this.world.summit.x, q.z - this.world.summit.z) < 6) ok = false;
      return { place: true, kind, x: q.x, z: q.z, y, ok, r };
    }
    let sp;
    if (kind === 'wall' || kind === 'door') {
      const q = hit.piece && (hit.piece.kind === 'wall' || hit.piece.kind === 'door') ? p.clone().addScaledVector(hit.n, 0.3) : p;
      const cx = Math.floor(q.x / S), cz = Math.floor(q.z / S), fx = q.x / S - cx, fz = q.z / S - cz;
      const opts = [[fz, 'h', cx, cz], [1 - fz, 'h', cx, cz + 1], [fx, 'v', cx, cz], [1 - fx, 'v', cx + 1, cz]].sort((a, b) => a[0] - b[0]);
      const [, e, ecx, ecz] = opts[0];
      const base = this.edgeBase(e, ecx, ecz);
      let L = Math.max(0, Math.floor((p.y - base + 0.6) / S));
      if (hit.piece && (hit.piece.kind === 'wall' || hit.piece.kind === 'door') && hit.piece.ekey === `${e}:${ecx}:${ecz}`) L = hit.piece.L + (p.y > hit.piece.yt - 0.8 ? 1 : 0);
      sp = this.spec(kind, { e, cx: ecx, cz: ecz, L, mat });
    } else {
      let q = p.clone();
      if (hit.n.y < 0.5) q.addScaledVector(hit.n, 0.4);
      let cx = Math.floor(q.x / S), cz = Math.floor(q.z / S);
      const base = this.cellBase(cx, cz);
      let L = Math.max(0, Math.floor((p.y - base + 1.2) / S));
      if (hit.piece && hit.piece.kind === 'floor' && hit.n.y > 0.5 && this.pieces.has(`c:${cx}:${cz}:${L}`)) {
        const sy = Math.sin(camYaw), cy = Math.cos(camYaw); const f = Math.abs(sy) > Math.abs(cy) ? [Math.sign(sy), 0] : [0, Math.sign(cy)]; cx += f[0]; cz += f[1]; L = hit.piece.L;
      }
      const dir = ((Math.round(camYaw / (Math.PI / 2)) % 4) + 4) % 4;
      sp = this.spec(kind, { cx, cz, L, mat, dir: [0, 1, 2, 3][dir] });
    }
    sp.ok = !this.pieces.has(sp.key);
    const c = kind === 'wall' || kind === 'door' ? [(sp.seg[0] + sp.seg[2]) / 2, (sp.seg[1] + sp.seg[3]) / 2] : [sp.cx * S + S / 2, sp.cz * S + S / 2];
    if (Math.hypot(c[0] - P.x, c[1] - P.z) > 11) sp.ok = false;
    if (sp.L > 4) sp.ok = false;
    return sp;
  }
  showGhost(t, afford) {
    this.ghost.visible = false; this.ghostRing.visible = false;
    if (!t) return;
    const m = t.ok && afford ? this.mats.ghostOk : this.mats.ghostNo;
    if (t.place) { this.ghostRing.visible = true; this.ghostRing.material = m; this.ghostRing.position.set(t.x, t.y + 0.25, t.z); this.ghostRing.scale.set(Math.max(t.r, 0.35), 1, Math.max(t.r, 0.35)); return; }
    const g = this.ghost; g.visible = true; g.material = m; g.rotation.set(0, 0, 0);
    if (t.kind === 'wall' || t.kind === 'door') {
      const [x1, z1, x2, z2] = t.seg, h = t.yt - t.yb;
      g.position.set((x1 + x2) / 2, t.yb + h / 2, (z1 + z2) / 2); g.scale.set(S + 0.14, h, 0.3); if (t.e === 'v') g.rotation.y = Math.PI / 2;
    } else if (t.kind === 'floor') { g.position.set(t.cx * S + S / 2, t.y - 0.15, t.cz * S + S / 2); g.scale.set(S + 0.06, 0.34, S + 0.06); }
    else { g.position.set(t.cx * S + S / 2, t.y + S / 2, t.cz * S + S / 2); g.scale.set(S, 0.28, S * Math.SQRT2); g.rotation.set(0, t.dir * Math.PI / 2, 0, 'YXZ'); g.rotation.x = -Math.PI / 4; }
  }

  // ---------- 설치물
  addPlace(kind, x, z, y, extra = {}) {
    let pl;
    if (kind === 'fire') { pl = new Campfire(this, x, z, y, extra.fuel ?? 60); }
    else {
      pl = { kind, x, z, y }; const g = new THREE.Group(); g.position.set(x, y, z); pl.mesh = g;
      const M = this.mats;
      if (kind === 'bench') {
        const top = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({ map: this.tex.wood, roughness: 0.9 })); top.scale.set(1.8, 0.14, 0.9); top.position.y = 0.85; g.add(top);
        for (const [a, b] of [[-0.75, -0.32], [0.75, -0.32], [-0.75, 0.32], [0.75, 0.32]]) { const l = new THREE.Mesh(this.geo.post, M.log); l.scale.set(0.6, 0.85, 0.6); l.position.set(a, 0.42, b); g.add(l); }
        const st = new THREE.Mesh(this.geo.pebble, M.rock); st.position.set(-0.4, 1.0, 0); st.scale.setScalar(0.8); g.add(st);
        const hm = new THREE.Mesh(this.geo.log, M.wood2); hm.rotation.z = Math.PI / 2; hm.scale.set(0.5, 0.5, 0.5); hm.position.set(0.3, 0.97, 0.1); g.add(hm);
        g.rotation.y = extra.rot ?? Math.random() * 6;
      } else if (kind === 'bed') {
        const fr = new THREE.Mesh(this.geo.box, M.log); fr.scale.set(1.2, 0.25, 2.2); fr.position.y = 0.13; g.add(fr);
        const st = new THREE.Mesh(this.geo.box, M.straw); st.scale.set(1.05, 0.2, 2.0); st.position.y = 0.33; g.add(st);
        const hd = new THREE.Mesh(this.geo.box, M.hide); hd.scale.set(1.1, 0.08, 1.2); hd.position.set(0, 0.46, 0.35); g.add(hd);
        g.rotation.y = extra.rot ?? 0;
      } else if (kind === 'torch') {
        const p = new THREE.Mesh(this.geo.post, M.log); p.scale.set(0.5, 1.8, 0.5); p.position.y = 0.9; g.add(p);
        const f = new THREE.Mesh(this.geo.flame, M.flame); f.scale.setScalar(0.45); f.position.y = 1.8; g.add(f); pl.flame = f;
      } else if (kind === 'furnace') {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8, 0, 6.3, 0, 1.7), new THREE.MeshStandardMaterial({ map: this.tex.stone, roughness: 1 })); dome.scale.set(1, 1.1, 1); g.add(dome);
        const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.42, 12, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0xff7a20, emissive: 0xff5a00, emissiveIntensity: 2 })); mouth.position.set(0, 0.02, 1.05); g.add(mouth);
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 8), M.rock); ch.position.set(0, 1.5, -0.3); g.add(ch);
        g.rotation.y = extra.rot ?? 0;
      } else if (kind === 'pot') {
        for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(this.geo.post, M.log); l.scale.set(0.35, 1.8, 0.35); const a = i * 2.1; l.position.set(Math.cos(a) * 0.5, 0.85, Math.sin(a) * 0.5); l.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); g.add(l); }
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, 6.3, 0.9, 2.2), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide })); pot.position.y = 0.85; g.add(pot);
        const soup = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12), new THREE.MeshStandardMaterial({ color: 0x8a5a2a, emissive: 0x301000 })); soup.rotation.x = -Math.PI / 2; soup.position.y = 1.08; g.add(soup);
      } else if (kind === 'tanner') {
        for (const x2 of [-0.8, 0.8]) { const p = new THREE.Mesh(this.geo.post, M.log); p.scale.set(0.5, 2, 0.5); p.position.set(x2, 1, 0); g.add(p); }
        const bar = new THREE.Mesh(this.geo.box, M.log); bar.scale.set(1.9, 0.12, 0.12); bar.position.y = 1.9; g.add(bar);
        const hd = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4, 4, 4), M.hide); hd.position.y = 1.1; g.add(hd);
        g.rotation.y = extra.rot ?? 0;
      } else if (kind === 'chest') {
        const b = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({ map: this.tex.plank, roughness: 0.9 })); b.scale.set(1.1, 0.6, 0.7); b.position.y = 0.3; g.add(b);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 10, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ map: this.tex.plank })); lid.rotation.z = Math.PI / 2; lid.position.y = 0.6; g.add(lid);
        const lock = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({ color: 0xd8b060, metalness: 0.7, roughness: 0.3 })); lock.scale.set(0.16, 0.2, 0.06); lock.position.set(0, 0.6, 0.36); g.add(lock);
        pl.store = extra.store || {}; g.rotation.y = extra.rot ?? 0;
      } else if (kind === 'farm') {
        const soil = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 1 })); soil.scale.set(2.6, 0.25, 2.6); soil.position.y = 0.05; g.add(soil);
        for (const [a, b2, r] of [[0, 1.35, 0], [0, -1.35, 0], [1.35, 0, 1], [-1.35, 0, 1]]) { const e = new THREE.Mesh(this.geo.box, M.log); e.scale.set(r ? 0.16 : 2.86, 0.3, r ? 2.86 : 0.16); e.position.set(a, 0.12, b2); g.add(e); }
        const crop = new THREE.Group(); for (let i = 0; i < 16; i++) { const st = new THREE.Mesh(this.geo.stake, new THREE.MeshStandardMaterial({ color: 0x8fc050 })); st.position.set(((i % 4) - 1.5) * 0.55, 0.15, (Math.floor(i / 4) - 1.5) * 0.55); crop.add(st); } g.add(crop);
        pl.crop = crop; pl.grow = extra.grow ?? -1; crop.visible = pl.grow >= 0;
      } else if (kind === 'totem') {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 3.2, 8), new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.9 })); p.position.y = 1.6; g.add(p);
        for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 16), new THREE.MeshStandardMaterial({ color: [0xd8643a, 0x3a8ad8, 0xe8c040][i], emissive: [0x601800, 0x002060, 0x403000][i] })); r.rotation.x = Math.PI / 2; r.position.y = 0.9 + i * 0.85; g.add(r); }
        const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshStandardMaterial({ color: 0x80e0ff, emissive: 0x2090c0, emissiveIntensity: 1.5 })); top.position.y = 3.5; g.add(top); pl.gem = top;
      } else if (kind === 'anvil') {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.7, 8), M.log); st.position.y = 0.35; g.add(st);
        const an = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.8, roughness: 0.4 })); an.scale.set(0.9, 0.3, 0.4); an.position.y = 0.85; g.add(an);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), an.material); horn.rotation.z = Math.PI / 2; horn.position.set(0.68, 0.88, 0); g.add(horn);
        g.rotation.y = extra.rot ?? 0;
      } else if (kind === 'trap') {
        for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(this.geo.stake, M.stake); const a = i / 7 * 6.28; s.position.set(Math.cos(a) * 0.55 * (i % 2 ? 1 : 0.5), 0, Math.sin(a) * 0.55 * (i % 2 ? 1 : 0.5)); s.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); g.add(s); }
        pl.dur = extra.dur ?? 4;
      }
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(g);
      if (kind !== 'trap' && kind !== 'farm') { pl.col = { x, z, r: PLACE[kind].r }; this.world.grid.add(pl.col); }
    }
    this.places.push(pl);
    return pl;
  }
  removePlace(pl) {
    const i = this.places.indexOf(pl); if (i >= 0) this.places.splice(i, 1);
    this.scene.remove(pl.mesh); if (pl.col) this.world.grid.remove(pl.col);
  }
  nearest(kind, x, z, maxD) {
    let best = null, bd = maxD;
    for (const pl of this.places) if (pl.kind === kind) { const d = Math.hypot(pl.x - x, pl.z - z); if (d < bd) { bd = d; best = pl; } }
    return best;
  }
  setLightCount(n) { n = Math.max(1, Math.min(4, n | 0)); if (n === this.lightN) return; this.lightN = n; this.lights.forEach((l, i) => l.visible = i < n); }
  update(dt, night, P) {
    this.time += dt;
    const lightsrc = this.extra.slice();
    for (const pl of this.places) {
      if (pl.kind === 'fire') { pl.update(dt, this.time, night, Math.hypot(pl.x - P.x, pl.z - P.z) < 60 ? this.g.fx : null); if (pl.lit) lightsrc.push({ x: pl.x, y: pl.y + 1.4, z: pl.z, i: pl.strength * (22 + night * 45), d: 10 + pl.R * 1.6 }); }
      else if (pl.kind === 'torch') { pl.flame.scale.setScalar(0.4 + Math.random() * 0.1); lightsrc.push({ x: pl.x, y: pl.y + 2.0, z: pl.z, i: 6 + night * 20, d: 14 }); }
      else if (pl.kind === 'farm' && pl.grow >= 0) { pl.grow = Math.min(1, pl.grow + dt * (this.g.growMul || 1) / this.g.DAY / 1.5); pl.crop.visible = true; pl.crop.scale.set(1, 0.3 + pl.grow * 1.6, 1); pl.crop.children.forEach(c => c.material.color.setHSL(0.25 - pl.grow * 0.12, 0.55, 0.35 + pl.grow * 0.15)); }
      else if (pl.kind === 'totem') { pl.gem.rotation.y += dt * 1.5; pl.gem.position.y = 3.5 + Math.sin(this.time * 2) * 0.12; }
      else if (pl.kind === 'beacon' && pl.update) { pl.update(dt, this.time); if (pl.lit) lightsrc.push({ x: pl.x, y: pl.y + 5, z: pl.z, i: 120, d: 60, pri: 1 }); }
    }
    for (const sp of this.pieces.values()) if (sp.hinge) {
      const c = sp.mesh.position, open = Math.hypot(c.x - P.x, c.z - P.z) < 2.6 && Math.abs(P.y - sp.yt + 3) < 2;
      sp.hinge.rotation.y += ((open ? -1.7 : 0) - sp.hinge.rotation.y) * Math.min(1, dt * 8);
    }
    lightsrc.sort((a, b) => (b.pri || 0) - (a.pri || 0) || Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
    const fl = 0.85 + Math.sin(this.time * 13) * 0.08 + Math.sin(this.time * 7.3) * 0.07;
    this.lights.forEach((l, i) => { const s = i < this.lightN && lightsrc[i]; if (s) { l.color.setHex(s.c || 0xff8a3a); l.position.set(s.x, s.y, s.z); l.intensity = s.i * fl; l.distance = s.d; } else l.intensity = 0; });
  }
  fears() {
    const out = [];
    for (const pl of this.places) {
      if (pl.kind === 'fire' && pl.lit) out.push({ x: pl.x, z: pl.z, R: pl.R });
      else if (pl.kind === 'torch') out.push({ x: pl.x, z: pl.z, R: 4.5 });
    }
    return out;
  }
  serialize() {
    return {
      bases: [...this.baseOv.entries()],
      pieces: [...this.pieces.values()].map(p => ({ kind: p.kind, mat: p.mat, e: p.e, cx: p.cx, cz: p.cz, L: p.L, dir: p.dir, hp: p.hp })),
      places: this.places.filter(p => p.kind !== 'beacon' && p.kind !== 'canoe').map(p => ({ kind: p.kind, x: p.x, z: p.z, y: p.y, fuel: p.fuel, dur: p.dur, rot: p.mesh.rotation.y, store: p.store, grow: p.grow })),
    };
  }
  load(d) {
    for (const [k, v] of d.bases || []) this.baseOv.set(k, v);
    for (const p of d.pieces || []) this.addPiece(this.spec(p.kind, p), p.hp);
    for (const p of d.places || []) this.addPlace(p.kind, p.x, p.z, p.y, p);
  }
}
