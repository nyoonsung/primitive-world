// 정령 짐승 (펫): 부적으로 불러내고, "여기서 일해" 하면 그 근처에서 천천히 자원을 모아 온다.
// 가방이 차면 가까운 나무 상자에 넣고, 상자가 없으면 그 자리에서 기다린다. 먹이를 주면 기력이 돌아온다.
import * as THREE from 'three';
import { Enemy } from './actors.js';
import { H, clamp, rand } from './util.js';

export const PETS = {
  wolf: { name: '달빛 늑대', type: 'wolf', scale: 0.85, glow: 0x9fd8ff, tint: 0xd8ecff, desc: '나무·섬유·깃털을 물어 온다',
    nodes: { tree: { wood: 2 }, fiber: { fiber: 2 }, nest: { feather: 2 } } },
  deer: { name: '이끼 사슴', type: 'deer', scale: 0.8, glow: 0xa8ffb8, tint: 0xc8f0b0, desc: '열매·약초·버섯·섬유를 모은다',
    nodes: { berry: { berry: 2 }, herb: { herb: 1 }, mushroom: { mushroom: 1 }, fiber: { fiber: 2 } } },
  boar: { name: '바위 멧돼지', type: 'boar', scale: 0.85, glow: 0xffb26a, tint: 0xe8c8a0, desc: '돌·점토·구리·주석·석탄을 파낸다',
    nodes: { stone: { stone: 2 }, clay: { clay: 2 }, copper: { copper_ore: 1 }, tin: { tin_ore: 1 }, coal: { coal: 1 } } },
};
export const PET_FOOD = { pet_treat: 100, stew: 60, bread: 45, cooked: 40, soup: 40, jerky: 30, meat: 22, mushroom: 12, berry: 10 };
const WORK_R = 22;          // 일하는 반경 (m)
const CHEST_R = 32;         // 이 안의 상자에 넣는다
const MAX_LV = 6;

let wispTex = null;
function wispTexture() {
  if (wispTex) return wispTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); wispTex = new THREE.CanvasTexture(c); return wispTex;
}

export class Pet extends Enemy {
  constructor(g, kind, x, z, data = {}) {
    const P = PETS[kind];
    super(g, P.type, x, z, { scale: P.scale, tint: P.tint });
    this.isPet = true; this.kind = kind; this.P = P;
    this.petName = data.name || P.name;
    this.lv = data.lv || 1; this.xp = data.xp || 0; this.energy = data.energy ?? 100;
    this.mode = data.mode || 'follow'; this.bag = data.bag || {};
    this.awayUntil = data.awayUntil || 0; if (this.mode === 'away') this.root.visible = false;
    this.anchor = data.anchor ? new THREE.Vector3(data.anchor[0], 0, data.anchor[1]) : new THREE.Vector3(x, 0, z);
    this.job = 'seek'; this.jt = 0; this.node = null; this.chest = null; this.say = '';
    // 정령의 빛: 등 위에 떠 있는 빛 덩어리 + 몸에 은은한 빛
    const m = new THREE.SpriteMaterial({ map: wispTexture(), color: P.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 });
    this.wisp = new THREE.Sprite(m); this.wisp.scale.setScalar(0.42); this.root.add(this.wisp);
    this.halo = new THREE.Sprite(m.clone()); this.halo.material.opacity = 0.18; this.halo.scale.setScalar(this.c.size * 1.25); this.root.add(this.halo);
    this.glowC = new THREE.Color(P.glow);
  }
  get cap() { return 6 + this.lv * 2; }
  get bagN() { let n = 0; for (const k in this.bag) n += this.bag[k]; return n; }
  get workTime() { return 11 * (1 - 0.07 * (this.lv - 1)) * (this.g.festival ? 0.5 : 1) * (this.g.flags?.ancient ? 0.85 : 1); }    // 한 번 캐는 데 걸리는 시간 (초)
  serialize() {
    return { kind: this.kind, name: this.petName, lv: this.lv, xp: this.xp, energy: Math.round(this.energy), mode: this.mode, bag: this.bag,
      anchor: [this.anchor.x, this.anchor.z], pos: [this.pos.x, this.pos.z], awayUntil: this.awayUntil };
  }
  status() {
    if (this.mode === 'away') return '원정 중';
    if (this.energy <= 0) return '지쳐서 잠듦 — 먹이를 줘라';
    if (this.mode === 'follow') return '따라다니는 중';
    if (this.job === 'full') return '가방이 가득 참 — 받아 가라';
    if (this.job === 'deliver') return '상자로 나르는 중';
    if (this.job === 'work') return '채집 중';
    if (this.job === 'none') return '근처에 캘 것이 없다';
    return '찾는 중';
  }
  setMode(mode, at) {
    this.mode = mode; this.job = 'seek'; this.jt = 0; this.releaseNode();
    if (mode === 'work') this.anchor.set(at.x, 0, at.z);
  }
  releaseNode() { if (this.node && this.node.petBy === this) this.node.petBy = null; this.node = null; }
  gainXp(n) {
    this.xp += n; const need = 12 + this.lv * 10;
    if (this.xp >= need && this.lv < MAX_LV) { this.xp -= need; this.lv++; this.g.onPetEvent?.(this, 'level'); }
  }
  findNode() {
    const W = this.g.world, ks = this.P.nodes; let best = null, bd = 1e9;
    for (const n of W.nodes) {
      if (n.charges <= 0 || !ks[n.type] || (n.petBy && n.petBy !== this)) continue;
      const da = Math.hypot(n.x - this.anchor.x, n.z - this.anchor.z); if (da > WORK_R) continue;
      if (H(n.x, n.z) < -0.3) continue;
      const d = Math.hypot(n.x - this.pos.x, n.z - this.pos.z) + da * 0.3;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  findChest() {
    let best = null, bd = CHEST_R;
    for (const p of this.g.builds.places) if (p.kind === 'chest') { const d = Math.hypot(p.x - this.anchor.x, p.z - this.anchor.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  go(x, z, sp, dt, near) {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    if (d <= near) return true;
    this.moveTo(x, z, Math.min(sp, d * 2.5 + 0.6), dt);
    // 막혀서 못 가면(물·벽) 몇 초 뒤 포기
    this.stuckT = (this.lastD !== undefined && this.lastD - d < sp * dt * 0.2) ? (this.stuckT || 0) + dt : 0; this.lastD = d;
    return false;
  }
  update(dt) {
    if (this.mode === 'away') { this.root.visible = false; return; }
    const g = this.g, P = g.player.pos, c = this.c;
    this.ph += dt * (this.moving > 0.1 ? this.moving * 1.6 : 1);
    this.moving = 0; this.dig = Math.max(0, (this.dig || 0) - dt);
    const dP = Math.hypot(P.x - this.pos.x, P.z - this.pos.z);
    this.jt -= dt;
    if (this.energy <= 0) {
      // 지쳐 잠듦: 제자리에 엎드림
    } else if (this.mode === 'follow') {
      if (dP > 45) { this.pos.set(P.x - Math.sin(g.player.yaw) * 2, 0, P.z - Math.cos(g.player.yaw) * 2); }
      else if (dP > 3.2) this.moveTo(P.x, P.z, dP > 9 ? c.run * 0.85 : c.walk * 1.25, dt);
      else if (dP < 1.6) this.moveDir(this.pos.x - P.x, this.pos.z - P.z, c.walk * 0.6, dt);
      else this.faceTo(P.x, P.z, dt, 3);
    } else this.work(dt);
    g.world.collide(this.pos, this.r * 0.7);
    g.builds.collide(this.pos, this.r * 0.6, this.pos.y, 1.2, false);
    this.visual(dt);
    // 잠든 모습 / 땅 파는 모습 / 빛
    const b = this.body;
    if (this.energy <= 0) { b.rotation.z = 0.9 * (this.id % 2 ? 1 : -1); b.position.y = -this.r * 0.25; }
    else if (this.dig > 0) { b.rotation.x += 0.22 + Math.sin(this.ph * 9) * 0.12; b.position.y += Math.abs(Math.sin(this.ph * 9)) * 0.04; }
    const t = performance.now() / 1000, sz = c.size;
    this.wisp.position.set(Math.sin(t * 1.3 + this.id) * 0.25, sz * 0.62 + Math.sin(t * 2.1 + this.id) * 0.12, Math.cos(t * 1.1) * 0.2);
    this.wisp.material.opacity = this.energy > 0 ? 0.8 : 0.3;
    this.halo.position.y = sz * 0.3;
    const pulse = 0.16 + Math.sin(t * 2 + this.id) * 0.05;
    for (const m of this.mats) if (m.emissive && !(this.flash > 0)) { m.emissive.copy(this.glowC); m.emissiveIntensity = this.energy > 0 ? pulse : 0.05; }
  }
  work(dt) {
    const g = this.g, c = this.c;
    if (this.bagN >= this.cap && this.job !== 'deliver' && this.job !== 'full') {
      this.releaseNode(); this.chest = this.findChest(); this.job = this.chest ? 'deliver' : 'full'; this.stuckT = 0;
    }
    switch (this.job) {
      case 'seek': {
        if (this.jt > 0) break;
        const n = this.findNode();
        if (!n) { this.job = 'none'; this.jt = 5; break; }
        this.releaseNode(); this.node = n; n.petBy = this; this.job = 'goto'; this.stuckT = 0; this.lastD = undefined;
        break;
      }
      case 'goto': {
        const n = this.node;
        if (!n || n.charges <= 0) { this.releaseNode(); this.job = 'seek'; break; }
        const near = (n.type === 'tree' ? 1.5 : 1.0) + this.r * 0.5;
        if (this.go(n.x, n.z, c.walk * 1.4, dt, near)) { this.job = 'work'; this.jt = this.workTime * rand(0.85, 1.2); }
        else if (this.stuckT > 4) { n.petBy = 'skip'; setTimeout(() => { if (n.petBy === 'skip') n.petBy = null; }, 60000); this.node = null; this.job = 'seek'; }
        break;
      }
      case 'work': {
        const n = this.node;
        if (!n || n.charges <= 0) { this.releaseNode(); this.job = 'seek'; break; }
        this.faceTo(n.x, n.z, dt, 4); this.dig = 0.2;
        if (Math.random() < dt * 1.5) g.fx.burst(n.x, n.y + (n.type === 'tree' ? 1.2 : 0.3), n.z, 3, n.type === 'tree' ? 'wood' : /berry|herb|fiber|mushroom/.test(n.type) ? 'leaf' : n.type === 'clay' ? 'dust' : 'stone');
        if (this.jt <= 0) {
          const y = this.P.nodes[n.type];
          g.world.harvest(n);
          if (n.type === 'tree') g.shakeTree = { n, t: 0 };
          for (const k in y) this.bag[k] = (this.bag[k] || 0) + y[k];
          this.energy = Math.max(0, this.energy - 2.5); this.gainXp(1);
          g.fx.burst(this.pos.x, this.pos.y + c.size * 0.6, this.pos.z, 6, 'spark');
          if (n.charges <= 0) this.releaseNode();
          this.job = this.node ? 'goto' : 'seek';
          if (this.energy <= 0) g.onPetEvent?.(this, 'tired');
        }
        break;
      }
      case 'deliver': {
        const ch = this.chest;
        if (!ch || !g.builds.places.includes(ch)) { this.chest = this.findChest(); if (!this.chest) this.job = 'full'; break; }
        if (this.go(ch.x, ch.z, c.walk * 1.4, dt, 1.3 + this.r * 0.4)) {
          ch.store = ch.store || {};
          for (const k in this.bag) ch.store[k] = (ch.store[k] || 0) + this.bag[k];
          g.onPetEvent?.(this, 'deliver', this.bag); this.bag = {}; this.job = 'seek'; this.jt = 1.5;
          g.fx.burst(ch.x, ch.y + 0.8, ch.z, 10, 'spark');
        } else if (this.stuckT > 6) { this.job = 'full'; }
        break;
      }
      case 'full': case 'none': default: {
        // 일터 근처에서 쉬며 기다린다
        const d = Math.hypot(this.anchor.x - this.pos.x, this.anchor.z - this.pos.z);
        if (d > 3) this.go(this.anchor.x, this.anchor.z, c.walk, dt, 2.5);
        if (this.job === 'none' && this.jt <= 0) this.job = 'seek';
        if (this.job === 'full' && this.bagN < this.cap) this.job = 'seek';
        if (this.job === 'full' && this.jt <= 0) { this.jt = 6; const ch = this.findChest(); if (ch) { this.chest = ch; this.job = 'deliver'; } }
      }
    }
  }
  takeBag(inv) { const got = this.bag; for (const k in got) inv[k] = (inv[k] || 0) + got[k]; this.bag = {}; if (this.job === 'full') this.job = 'seek'; return got; }
  feed(k) { if (k === 'pet_treat') this.gainXp(25); const v = PET_FOOD[k] || 0; const was = this.energy; this.energy = Math.min(100, this.energy + v); return this.energy - was; }
  dispose() { this.releaseNode(); super.dispose(); this.wisp.material.dispose(); this.halo.material.dispose(); }
}
