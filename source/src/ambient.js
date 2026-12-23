// 살아 있는 공기: 반딧불, 햇살 속 꽃가루, 떨어지는 나뭇잎, 눈, 화산 불티.
// 움직임은 전부 GPU(버텍스 셰이더)가 계산하고, CPU는 멀어진 입자만 주변으로 다시 뿌린다.
import * as THREE from 'three';
import { H, zoneAt } from './util.js';

const VS = `
uniform float time, uScale, uSize, uMode, uHt, uSpd, uAmp;
attribute vec4 seed;
varying float vA; varying vec4 vS;
void main(){
  vec3 p = position; float t = time;
  vec3 dr = vec3(sin(t*(0.3+seed.x*0.5)+seed.y*6.28), 0.0, cos(t*(0.25+seed.z*0.5)+seed.x*6.28)) * uAmp;
  float fade = 1.0;
  if (uMode < 0.5) { // 떠다님 (반딧불, 꽃가루)
    p.y += seed.w * uHt + sin(t*0.6+seed.x*9.0)*0.5; p += dr;
  } else if (uMode < 1.5) { // 떨어짐 (잎, 눈)
    float f = mod(t*uSpd*(0.7+seed.z*0.6) + seed.w*uHt, uHt);
    p.y += uHt - f; p += dr * (0.5 + f / uHt);
    fade = smoothstep(0.0, 1.0, f) * smoothstep(uHt, uHt - 1.5, f);
  } else { // 솟아오름 (불티)
    float f = mod(t*uSpd*(0.6+seed.z*0.8) + seed.w*uHt, uHt);
    p.y += f; p += dr * (f / uHt) * 2.0;
    fade = smoothstep(0.0, 0.6, f) * smoothstep(uHt, uHt*0.4, f);
  }
  vA = fade; vS = seed;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * uScale / max(-mv.z, 0.5);
  vA *= smoothstep(0.6, 2.0, -mv.z);
}`;
const FS = `
uniform float time, opacity, uMode, uKind; uniform vec3 uCol, uCol2;
varying float vA; varying vec4 vS;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float a;
  vec3 c = mix(uCol, uCol2, vS.y);
  if (uKind > 1.5 && uKind < 2.5) { // 나뭇잎: 회전하는 타원
    float r = time*(1.5+vS.x*2.0) + vS.z*6.28; q = mat2(cos(r), -sin(r), sin(r), cos(r)) * q;
    q.x *= 2.4; a = smoothstep(0.5, 0.38, length(q)); c *= 0.75 + 0.5*(q.y+0.5);
  } else {
    float d = length(q); a = smoothstep(0.5, 0.0, d); a *= a;
  }
  if (uKind < 0.5) a *= 0.35 + 0.65 * smoothstep(0.2, 0.9, sin(time*(1.3+vS.x*1.7) + vS.z*40.0)); // 반딧불 깜빡임
  gl_FragColor = vec4(c * (uKind < 0.5 || uKind > 3.5 ? 1.6 : 1.0), a * vA * opacity);
  if (gl_FragColor.a < 0.01) discard;
}`;

const KINDS = {
  firefly: { kind: 0, n: 170, R: 26, mode: 0, ht: 2.2, spd: 0, amp: 1.2, size: 0.22, col: [0.75, 1.0, 0.35], col2: [1.0, 0.85, 0.3], add: true },
  mote: { kind: 1, n: 150, R: 15, mode: 0, ht: 4.5, spd: 0, amp: 0.9, size: 0.065, col: [1.0, 0.95, 0.8], col2: [1.0, 0.85, 0.6], add: true },
  leaf: { kind: 2, n: 60, R: 20, mode: 1, ht: 9, spd: 0.55, amp: 1.6, size: 0.2, col: [0.85, 0.55, 0.15], col2: [0.45, 0.62, 0.2], add: false },
  snow: { kind: 3, n: 420, R: 24, mode: 1, ht: 14, spd: 1.1, amp: 0.8, size: 0.11, col: [0.95, 0.97, 1.0], col2: [0.85, 0.9, 1.0], add: false },
  ember: { kind: 4, n: 160, R: 24, mode: 2, ht: 12, spd: 0.9, amp: 0.7, size: 0.1, col: [1.0, 0.45, 0.1], col2: [1.0, 0.75, 0.2], add: true },
};

export class Ambient {
  constructor(scene, timeU) {
    this.sys = {};
    for (const k in KINDS) {
      const o = KINDS[k];
      const pos = new Float32Array(o.n * 3), seed = new Float32Array(o.n * 4);
      for (let i = 0; i < o.n * 4; i++) seed[i] = Math.random();
      for (let i = 0; i < o.n; i++) pos[i * 3 + 1] = -999;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      const m = new THREE.ShaderMaterial({
        uniforms: { time: timeU, opacity: { value: 0 }, uScale: { value: 600 }, uSize: { value: o.size }, uMode: { value: o.mode }, uKind: { value: o.kind }, uHt: { value: o.ht }, uSpd: { value: o.spd }, uAmp: { value: o.amp }, uCol: { value: new THREE.Vector3(...o.col) }, uCol2: { value: new THREE.Vector3(...o.col2) } },
        vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
        blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 5;
      scene.add(pts);
      this.sys[k] = { o, pts, m, pos, inited: false, target: 0 };
    }
  }
  // env: { night, golden, zone, inForest }
  update(dt, cam, renderer, env) {
    const scale = renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    const z = env.zone;
    const want = {
      firefly: env.night > 0.35 && (z === 'forest' || z === 'meadow' || z === 'swamp' || z === 'camp') ? 1 : 0,
      mote: env.night < 0.3 && z !== 'snow' && z !== 'volcano' ? 0.45 + env.golden * 0.55 : 0,
      leaf: z === 'forest' && env.night < 0.6 ? 1 : z === 'meadow' || z === 'camp' ? 0.35 : 0,
      snow: z === 'snow' ? 1 : 0,
      ember: z === 'volcano' ? 1 : 0,
    };
    const cx = cam.position.x, cz = cam.position.z;
    for (const k in this.sys) {
      const s = this.sys[k], o = s.o, m = s.m;
      m.uniforms.opacity.value += (want[k] - m.uniforms.opacity.value) * Math.min(1, dt * 1.5);
      const on = m.uniforms.opacity.value > 0.01;
      s.pts.visible = on; if (!on) { s.inited = false; continue; }
      m.uniforms.uScale.value = scale;
      const P = s.pos, R = o.R; let moved = false;
      for (let i = 0; i < o.n; i++) {
        const dx = P[i * 3] - cx, dz = P[i * 3 + 2] - cz;
        if (s.inited && dx * dx + dz * dz < R * R * 1.3) continue;
        const a = Math.random() * 6.283, r = s.inited ? R * (0.8 + 0.2 * Math.random()) : Math.sqrt(Math.random()) * R;
        const x = cx + Math.cos(a) * r, zz = cz + Math.sin(a) * r;
        P[i * 3] = x; P[i * 3 + 1] = Math.max(H(x, zz), 0.2) + (o.mode === 0 ? 0.3 : 0); P[i * 3 + 2] = zz; moved = true;
      }
      s.inited = true;
      if (moved) s.pts.geometry.attributes.position.needsUpdate = true;
    }
  }
}
