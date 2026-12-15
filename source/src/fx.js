// 파티클, 공격 예고 표시, 피해 숫자
import * as THREE from 'three';
import { H } from './util.js';

const PVERT = `
attribute float size; attribute float alpha; attribute vec3 color;
varying float vA; varying vec3 vC;
void main(){ vA=alpha; vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0);
 gl_PointSize = size * (300.0 / -mv.z); gl_Position=projectionMatrix*mv; }`;
const PFRAG = `
varying float vA; varying vec3 vC;
void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); if(r>0.5) discard;
 float a = vA * smoothstep(0.5,0.1,r); gl_FragColor=vec4(vC, a); }`;

class Particles {
  constructor(scene, n, additive) {
    this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.size = new Float32Array(n); this.s0 = new Float32Array(n); this.s1 = new Float32Array(n);
    this.alpha = new Float32Array(n); this.col = new Float32Array(n * 3); this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; scene.add(this.pts);
    this.g = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, gc, b, grav = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.col[i * 3] = r; this.col[i * 3 + 1] = gc; this.col[i * 3 + 2] = b; this.grav[i] = grav;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.max[i];
      this.v[i * 3 + 1] -= this.grav[i] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = Math.min(1, (1 - t) * 1.6) * (t < 0.1 ? t * 10 : 1);
    }
    for (const k of ['position', 'size', 'alpha', 'color']) this.g.attributes[k].needsUpdate = true;
  }
}

export class FX {
  constructor(scene, layer, camera) {
    this.scene = scene; this.camera = camera; this.layer = layer;
    this.add = new Particles(scene, 900, true);
    this.norm = new Particles(scene, 700, false);
    this.tele = [];
    this.texts = [];
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 48);
    this.discGeo = new THREE.CircleGeometry(1, 48);
    this.planeGeo = new THREE.PlaneGeometry(1, 1); this.planeGeo.translate(0, 0.5, 0);
  }
  burst(x, y, z, n, kind) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random();
      if (kind === 'blood') this.norm.emit(x, y, z, Math.cos(a) * 3 * s, 2 + Math.random() * 3, Math.sin(a) * 3 * s, 0.6, 0.35, 0.15, 0.5, 0.06, 0.05, 12);
      else if (kind === 'spark') this.add.emit(x, y, z, Math.cos(a) * 6 * s, 1 + Math.random() * 4, Math.sin(a) * 6 * s, 0.35, 0.25, 0.05, 1, 0.8, 0.4, 9);
      else if (kind === 'wood') this.norm.emit(x, y, z, Math.cos(a) * 3 * s, 2 + Math.random() * 3, Math.sin(a) * 3 * s, 0.7, 0.25, 0.2, 0.55, 0.38, 0.2, 10);
      else if (kind === 'leaf') this.norm.emit(x, y, z, Math.cos(a) * 2 * s, 1 + Math.random() * 2, Math.sin(a) * 2 * s, 1.2, 0.25, 0.2, 0.3, 0.55, 0.2, 2);
      else if (kind === 'stone') this.norm.emit(x, y, z, Math.cos(a) * 3 * s, 2 + Math.random() * 3, Math.sin(a) * 3 * s, 0.6, 0.22, 0.18, 0.6, 0.6, 0.6, 12);
      else if (kind === 'berry') this.norm.emit(x, y, z, Math.cos(a) * 2 * s, 1.5 + Math.random() * 2, Math.sin(a) * 2 * s, 0.6, 0.2, 0.15, 0.8, 0.1, 0.25, 9);
      else if (kind === 'dust') this.norm.emit(x + Math.cos(a) * s, y, z + Math.sin(a) * s, Math.cos(a) * 2, 0.6 + Math.random(), Math.sin(a) * 2, 0.9, 0.6, 1.6, 0.55, 0.48, 0.38, -0.5);
      else if (kind === 'heal') this.add.emit(x + Math.cos(a) * 0.6, y + Math.random(), z + Math.sin(a) * 0.6, 0, 1.2, 0, 1, 0.3, 0.05, 0.4, 1, 0.5, 0);
      else if (kind === 'gold') this.add.emit(x, y, z, Math.cos(a) * 4 * s, 3 + Math.random() * 3, Math.sin(a) * 4 * s, 1.0, 0.35, 0.05, 1, 0.85, 0.3, 6);
      else if (kind === 'water') this.norm.emit(x, y, z, Math.cos(a) * 2 * s, 2 + Math.random() * 2, Math.sin(a) * 2 * s, 0.6, 0.25, 0.12, 0.6, 0.75, 0.85, 10);
    }
  }
  fire(x, y, z, strength) {
    if (Math.random() < strength) this.add.emit(x + (Math.random() - 0.5) * 0.7, y + 0.2, z + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.4, 1.6 + Math.random() * 1.2, (Math.random() - 0.5) * 0.4, 0.7, 0.9 * (0.5 + strength), 0.1, 1, 0.45 + Math.random() * 0.3, 0.1, -0.5);
    if (Math.random() < strength * 0.25) this.add.emit(x, y + 0.6, z, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5, 1.8, 0.12, 0.05, 1, 0.6, 0.2, 0.2);
    if (Math.random() < 0.18) this.norm.emit(x, y + 1.5, z, (Math.random() - 0.5) * 0.4, 1.0, (Math.random() - 0.5) * 0.4, 3, 0.6, 2.6, 0.25, 0.23, 0.22, -0.1);
  }
  // 공격 예고: kind = ring(원), line(직선), cone(부채꼴)
  telegraph(kind, x, z, opts) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const fill = new THREE.MeshBasicMaterial({ color: 0xff5530, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    const grp = new THREE.Group();
    let outline, inner;
    if (kind === 'ring') {
      outline = new THREE.Mesh(this.ringGeo, mat); inner = new THREE.Mesh(this.discGeo, fill);
      grp.scale.setScalar(opts.r);
    } else if (kind === 'line') {
      outline = new THREE.Mesh(this.planeGeo, fill); inner = new THREE.Mesh(this.planeGeo, mat);
      outline.scale.set(opts.w, opts.len, 1); inner.scale.set(opts.w, 0.01, 1);
    } else {
      const geo = new THREE.CircleGeometry(opts.r, 24, Math.PI / 2 - opts.arc / 2, opts.arc);
      outline = new THREE.Mesh(geo, fill); inner = new THREE.Mesh(geo, mat); inner.scale.setScalar(0.01);
    }
    outline.rotation.x = Math.PI / 2; inner.rotation.x = Math.PI / 2;
    if (kind !== 'ring') { const piv = new THREE.Group(); piv.add(outline, inner); grp.add(piv); piv.rotation.y = 0; }
    else grp.add(outline, inner);
    grp.position.set(x, H(x, z) + 0.12, z);
    if (opts.yaw !== undefined) grp.rotation.y = opts.yaw;
    grp.renderOrder = 5;
    this.scene.add(grp);
    const t = { grp, kind, inner, outline, time: 0, dur: opts.dur, mat, fill, opts, follow: opts.follow };
    this.tele.push(t);
    return t;
  }
  removeTele(t) { const i = this.tele.indexOf(t); if (i >= 0) this.tele.splice(i, 1); this.scene.remove(t.grp); t.mat.dispose(); t.fill.dispose(); }
  floatText(x, y, z, text, cls) {
    const el = document.createElement('div'); el.className = 'ftxt ' + (cls || ''); el.textContent = text;
    this.layer.appendChild(el);
    this.texts.push({ el, x, y, z, t: 0, dx: (Math.random() - 0.5) * 30 });
  }
  update(dt, W, Hh) {
    this.add.update(dt); this.norm.update(dt);
    for (let i = this.tele.length - 1; i >= 0; i--) {
      const t = this.tele[i]; t.time += dt;
      const k = Math.min(1, t.time / t.dur);
      if (t.follow) { const f = t.follow(); if (f) { t.grp.position.set(f.x, H(f.x, f.z) + 0.12, f.z); if (f.yaw !== undefined) t.grp.rotation.y = f.yaw; } }
      if (t.kind === 'ring') t.inner.scale.setScalar(k);
      else if (t.kind === 'line') t.inner.scale.set(t.opts.w, t.opts.len * k, 1);
      else t.inner.scale.setScalar(Math.max(0.01, k));
      t.mat.opacity = 0.35 + 0.3 * Math.sin(t.time * 30) * (k > 0.7 ? 1 : 0.3);
      if (t.time >= t.dur + 0.08) this.removeTele(t);
    }
    const v = new THREE.Vector3();
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const f = this.texts[i]; f.t += dt;
      v.set(f.x, f.y + f.t * 1.4, f.z).project(this.camera);
      if (f.t > 1.1 || v.z > 1) { f.el.remove(); this.texts.splice(i, 1); continue; }
      f.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W + f.dx * f.t}px, ${(-v.y * 0.5 + 0.5) * Hh}px) translate(-50%,-50%)`;
      f.el.style.opacity = f.t < 0.7 ? 1 : 1 - (f.t - 0.7) / 0.4;
    }
  }
  clear() { for (const t of [...this.tele]) this.removeTele(t); for (const f of this.texts) f.el.remove(); this.texts = []; }
}
