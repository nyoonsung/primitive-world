// 캐릭터 장비: 뼈대에 맞춰 망토·모피 어깨걸이·머리띠와 깃털·허리띠·어깨 보호구를 붙인다.
// 몸의 실제 윤곽(휴지 자세의 피부 정점)을 재서 크기를 맞추므로 두 캐릭터 모두에 꼭 맞는다.
import * as THREE from 'three';
import { ATM } from './atmos.js';

const V = THREE.Vector3;
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
let sd = 1; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// 가죽 망토: 얼룩진 가죽, 바느질, 위쪽 모피 테, 아래는 너덜한 끝, 황토색 문양
function capeTex(hue, light, sym) {
  const [c, g] = cnv(256, 512); sd = 31 + hue;
  g.fillStyle = hsl(hue, 38, light); g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = hsl(hue + (R() - 0.5) * 10, 30 + R() * 20, light + (R() - 0.5) * 12, 0.25); const r = 2 + R() * 10; g.beginPath(); g.arc(R() * 256, R() * 512, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 40; i++) { g.strokeStyle = hsl(hue, 30, light - 12, 0.35); g.lineWidth = 1; g.beginPath(); const x = R() * 256, y = R() * 512; g.moveTo(x, y); g.bezierCurveTo(x + 20, y + 10, x - 10, y + 30, x + R() * 40, y + 50); g.stroke(); }
  // 이어 붙인 가죽 솔기
  for (const x of [86, 170]) { g.strokeStyle = hsl(hue, 30, light - 18, 0.7); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 6, 470); g.stroke();
    for (let y = 50; y < 460; y += 14) { g.strokeStyle = hsl(40, 25, 70, 0.8); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 6, y + 5); g.stroke(); } }
  if (sym) { g.strokeStyle = hsl(18, 70, 38, 0.75); g.lineWidth = 6; g.beginPath(); g.arc(128, 230, 34, 0, 6.28); g.stroke(); for (let k = 0; k < 8; k++) { const a = k * 0.785; g.beginPath(); g.moveTo(128 + Math.cos(a) * 44, 230 + Math.sin(a) * 44); g.lineTo(128 + Math.cos(a) * 62, 230 + Math.sin(a) * 62); g.stroke(); } }
  // 가장자리 어둡게
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(0.15, 'rgba(0,0,0,0)'); gr.addColorStop(0.85, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
  // 모피 테
  for (let i = 0; i < 500; i++) { const x = R() * 256, y = R() * 46; g.strokeStyle = hsl(30, 15, 20 + R() * 45, 0.9); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 8, y + 14 + R() * 18); g.stroke(); }
  // 너덜한 아래 끝 (투명)
  g.globalCompositeOperation = 'destination-out';
  for (let x = 0; x < 256; x += 6) { const d = 10 + R() * 34 + (Math.abs(x - 128) / 128) * 10; g.beginPath(); g.moveTo(x - 4, 512); g.lineTo(x + 2, 512 - d); g.lineTo(x + 8, 512); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}
// 모피: 위에서 아래로 흐르는 털 가닥, 끝은 투명
function furTex(light, warm) {
  const [c, g] = cnv(128, 256); sd = 77 + light;
  // 속털: 위쪽은 꽉 차고 아래로 갈수록 가닥이 갈라지게 (멀리서도 사라지지 않도록)
  const hue = warm ? 30 : 210, sat = warm ? 25 : 8;
  const base = g.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, hsl(hue, sat, light * 0.55)); base.addColorStop(0.6, hsl(hue, sat, light * 0.8)); base.addColorStop(0.75, hsl(hue, sat, light * 0.85, 0));
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 1600; i++) {
    const x = R() * 128, y = R() * 170, len = 50 + R() * 80, l = light + (R() - 0.5) * 24;
    g.strokeStyle = hsl(hue, sat, Math.max(4, l), 0.95); g.lineWidth = 1.6 + R() * 1.8;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (R() - 0.5) * 14, y + len * 0.5, x + (R() - 0.5) * 22, Math.min(255, y + len)); g.stroke();
  }
  return tex(c);
}
function featherTex() {
  const [c, g] = cnv(64, 256); sd = 5;
  g.strokeStyle = hsl(40, 30, 85); g.lineWidth = 2; g.beginPath(); g.moveTo(32, 250); g.lineTo(32, 8); g.stroke();
  for (let y = 12; y < 230; y += 2) {
    const w = Math.sin((y / 230) * Math.PI) * 26 + 4, band = Math.floor(y / 26) % 2;
    g.strokeStyle = band ? hsl(25, 55, 22) : hsl(35, 30, 88); g.lineWidth = 1.6;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(32, y); g.lineTo(32 + s * w, y - 10 - R() * 4); g.stroke(); }
  }
  return tex(c);
}

// 해를 등지고 볼 때 천·털이 빛을 머금는 역광 효과
const backlight = (sh, k) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
    { vec3 tv = normalize(vFogW - cameraPosition); float tl = pow(max(dot(tv, fogA.xyz), 0.0), 3.0); gl_FragColor.rgb += diffuseColor.rgb * fogB.rgb * tl * ${k}; }
  #endif
  #include <fog_fragment>`);
};

export function buildGear(pl) {
  const holder = pl.skin; pl.root.updateMatrixWorld(true);
  const hmi = holder.matrixWorld.clone().invert(), sc = holder.getWorldScale(new V()).x, M = 1 / sc; // M: 1m 를 몸 좌표로
  const pts = [], v = new V();
  holder.traverse(o => { if (o.isSkinnedMesh) { o.skeleton.update(); const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 2) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(hmi); pts.push(v.x, v.y, v.z); } } });
  const B = (n) => pl.bones[n] ? pl.bones[n].getWorldPosition(new V()).applyMatrix4(hmi) : null;
  const prof = (y, band, xlim, x0 = 0) => {
    let xmax = 0, zmin = 1e9, zmax = -1e9, n = 0;
    for (let i = 0; i < pts.length; i += 3) { const px = pts[i] - x0; if (Math.abs(pts[i + 1] - y) > band || Math.abs(px) > xlim) continue; n++; xmax = Math.max(xmax, Math.abs(px)); zmin = Math.min(zmin, pts[i + 2]); zmax = Math.max(zmax, pts[i + 2]); }
    return n ? { xmax, zmin, zmax } : null;
  };
  const female = pl.charId === 'heroine-caveman';
  const LA = B('LeftArm'), RA = B('RightArm'), neck = B('Neck'), head = B('Head'), top = B('HeadTop_End') || head.clone().add(new V(0, 0.22 * M, 0));
  const hips = B('Hips'), knee = B('LeftLeg'), sp2 = B('Spine2');
  const shY = (LA.y + RA.y) / 2, halfW = Math.abs(LA.x - RA.x) / 2;
  const G = { parts: {}, mats: {}, U: { time: { value: 0 }, speed: { value: 0 } } };
  const attach = (obj, bone) => { holder.add(obj); obj.updateMatrixWorld(true); (pl.bones[bone] || holder).attach(obj); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } }); };

  // ---- 망토
  {
    const chest = prof(shY - 0.06 * M, 0.05 * M, halfW * 0.85) || { zmin: sp2.z - 0.12 * M };
    const yTop = shY + 0.02 * M, yBot = female ? (hips.y + knee.y) / 2 - 0.05 * M : knee.y - 0.08 * M;
    const cols = 10, rows = 14, pos = [], uv = [], hang = [], side = [], idx = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const t = j / rows, s = i / cols * 2 - 1, y = yTop + (yBot - yTop) * t;
      const w = halfW * (0.92 + 0.45 * t) * (female ? 0.9 : 1);
      const p2 = prof(y, 0.04 * M, halfW * 0.9);
      const zb = Math.min(chest.zmin, p2 ? p2.zmin : chest.zmin) - 0.035 * M;
      const wrap = 1 - s * s;
      const fold = Math.sin(s * Math.PI * 3.5 + 0.6) * (0.012 + t * 0.028) * M;
      pos.push(s * w, y, zb - wrap * 0.05 * M + (1 - t) * Math.abs(s) * 0.07 * M + fold); uv.push(i / cols, 1 - t); hang.push(t); side.push(s);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aHang', new THREE.Float32BufferAttribute(hang, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: female ? capeTex(32, 48, true) : capeTex(14, 24, false), alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82 });
    const U = { uBack: { value: new V() }, uUp: { value: new V() }, uSide: { value: new V() } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, { time: G.U.time, speed: G.U.speed });
      sh.vertexShader = 'uniform vec3 uBack, uUp, uSide; uniform float time, speed; attribute float aHang, aSide;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float h = aHang, h2 = h * h, sp = clamp(speed, 0.0, 9.0);
        float flap = sin(time * (3.0 + sp * 0.6) - h * 5.0 + aSide * 1.7) * (0.02 + sp * 0.012) * h;
        float sway = sin(time * 1.3 + aSide * 0.8) * 0.025 * h2;
        transformed += uBack * (h2 * (0.05 + sp * 0.075) + flap) + uUp * (h2 * sp * 0.035) + uSide * (sway + aSide * h * 0.02);`);
      backlight(sh, '1.3');
    };
    m.customProgramCacheKey = () => 'cape';
    const mesh = new THREE.Mesh(g, m); attach(mesh, 'Spine2');
    // 몸 좌표의 뒤·위·옆 방향(미터 단위)을 망토의 로컬 좌표로 바꿔 둔다
    const inv = mesh.matrixWorld.clone().invert(), hw = holder.matrixWorld, ws = mesh.getWorldScale(new V()).x;
    const toLocal = (d) => d.clone().transformDirection(hw).transformDirection(inv).multiplyScalar(1 / ws);
    U.uBack.value.copy(toLocal(new V(0, 0, -1))); U.uUp.value.copy(toLocal(new V(0, 1, 0))); U.uSide.value.copy(toLocal(new V(1, 0, 0)));
    G.parts.cape = mesh; G.mats.cape = m;
  }
  // ---- 모피 어깨걸이
  {
    const furM = new THREE.MeshStandardMaterial({ map: furTex(female ? 52 : 34, true), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.95 });
    furM.onBeforeCompile = (sh) => backlight(sh, '1.8'); furM.customProgramCacheKey = () => 'fur';
    const ch = prof(shY - 0.03 * M, 0.04 * M, halfW * 0.8) || { zmin: neck.z - 0.1 * M, zmax: neck.z + 0.1 * M };
    const cz = (ch.zmin + ch.zmax) / 2, dz = (ch.zmax - ch.zmin) / 2;
    const pos = [], uv = [], nor = [], N = 30;
    // 두 겹: 안쪽은 짧고 촘촘하게, 바깥은 어깨를 덮으며 길게. 앞쪽은 짧게 (가슴을 가리지 않게)
    for (const [layer, rxo, drop, wk] of [[0, female ? 0.95 : 1.12, 0.1, 1.9], [1, female ? 1.08 : 1.3, 0.19, 1.6]]) {
      const rx0 = halfW * (0.4 + layer * 0.08), rz0 = dz * (0.72 + layer * 0.08), rx1 = halfW * rxo, rz1 = dz * (female ? 1.15 : 1.4) * (1 + layer * 0.1);
      for (let k = 0; k < N; k++) {
        const a = ((k + layer * 0.5) / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const fr = Math.max(0, sa); if (female && sa > 0.4) continue;
        const shoulder = Math.abs(ca);
        const p0 = new V(neck.x + ca * rx0, shY + (0.07 - layer * 0.02) * M, cz + sa * rz0);
        const p1 = new V(neck.x + ca * rx1 * (1 + shoulder * 0.12), shY - (drop * (1 - fr * 0.6) + shoulder * 0.03) * M, cz + sa * rz1);
        const dir = p1.clone().sub(p0), L = dir.length() * (1.3 - fr * 0.35); dir.normalize();
        const sideV = new V(-sa, 0, ca), w = (2 * Math.PI * rx1 / N) * wk;
        const n = new V(ca, 0.7, sa).normalize();
        const q = [p0.clone().addScaledVector(sideV, -w / 2), p0.clone().addScaledVector(sideV, w / 2), p0.clone().addScaledVector(sideV, w / 2).addScaledVector(dir, L), p0.clone().addScaledVector(sideV, -w / 2).addScaledVector(dir, L)];
        for (const [i, u, vv] of [[0, 0, 1], [1, 1, 1], [2, 1, 0], [0, 0, 1], [2, 1, 0], [3, 0, 0]]) { pos.push(q[i].x, q[i].y, q[i].z); uv.push(u, vv); nor.push(n.x, n.y, n.z); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const mesh = new THREE.Mesh(g, furM); attach(mesh, 'Spine2'); G.parts.mantle = mesh; G.mats.fur = furM;
  }
  // ---- 머리띠와 깃털
  {
    const yb = head.y + (top.y - head.y) * (female ? 0.7 : 0.66);
    const hp = prof(yb, 0.025 * M, 0.2 * M, head.x) || { xmax: 0.09 * M, zmin: head.z - 0.1 * M, zmax: head.z + 0.1 * M };
    const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.013 * M, 6, 28), new THREE.MeshStandardMaterial({ color: female ? 0x8a3a20 : 0x5a3a22, roughness: 0.8 }));
    band.rotation.x = Math.PI / 2; band.scale.set(hp.xmax * 1.04, (hp.zmax - hp.zmin) / 2 * 1.04, 1); band.position.set(head.x, yb, (hp.zmax + hp.zmin) / 2);
    const fm = new THREE.MeshStandardMaterial({ map: featherTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
    fm.onBeforeCompile = (sh) => backlight(sh, '1.5'); fm.customProgramCacheKey = () => 'feather';
    const grp = new THREE.Group(); grp.add(band);
    const fl = 0.3 * M;
    const angles = female ? [[-1, 0.5], [-1, 0.85]] : [[-1, 0.35], [-1, 0.65], [1, 0.5]];
    for (const [s, k] of angles) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.05 * M, fl), fm); f.geometry.translate(0, fl / 2, 0);
      f.position.set(head.x + s * hp.xmax * 0.95, yb, hp.zmin + (hp.zmax - hp.zmin) * 0.25);
      f.rotation.set(-0.35 - k * 0.25, s * 0.6, s * (0.25 + k * 0.3)); grp.add(f);
    }
    attach(grp, 'Head'); G.parts.head = grp;
  }
  // ---- 허리띠와 주머니
  {
    const yb = hips.y + 0.04 * M, hp = prof(yb, 0.03 * M, halfW * 0.95);
    if (hp) {
      const grp = new THREE.Group(), lm = new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.75 });
      const belt = new THREE.Mesh(new THREE.TorusGeometry(1, 0.02 * M, 5, 32), lm);
      belt.rotation.x = Math.PI / 2; belt.scale.set(hp.xmax * 1.05, (hp.zmax - hp.zmin) / 2 * 1.06, 1.2); belt.position.set(0, yb, (hp.zmax + hp.zmin) / 2); grp.add(belt);
      const pouch = new THREE.Mesh(new THREE.SphereGeometry(0.055 * M, 8, 6), new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 }));
      pouch.scale.set(1, 1.25, 0.65); pouch.position.set(hp.xmax * 0.92, yb - 0.07 * M, (hp.zmax + hp.zmin) / 2 + 0.03 * M); grp.add(pouch);
      for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.008 * M, 0.045 * M, 5), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.5 })); t.rotation.x = Math.PI; t.position.set(-hp.xmax * (0.35 + k * 0.18), yb - 0.04 * M, hp.zmax + 0.005 * M); grp.add(t); }
      attach(grp, 'Hips'); G.parts.belt = grp;
    }
  }
  // ---- 어깨 보호구 (갑옷 단계에 따라 보임)
  G.pads = [];
  for (const [bn, side] of [['LeftArm', 1], ['RightArm', -1]]) {
    const p = B(bn); if (!p) continue;
    const m = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.6, metalness: 0 });
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.085 * M, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), m);
    pad.scale.set(1.15, 0.8, 1.05); pad.position.set(p.x + side * 0.02 * M, p.y + 0.015 * M, p.z); pad.rotation.z = -side * 0.35;
    attach(pad, bn); pad.visible = false; G.pads.push(pad);
  }
  return G;
}

// 갑옷 단계별 겉모습: 몸(피부)은 그대로 두고 장비만 바꾼다
export function applyArmorLook(G, id) {
  if (!G) return;
  const look = {
    none: { cape: 0xffffff, fur: 0xffffff, pad: null },
    hide_armor: { cape: 0xd8b890, fur: 0xffffff, pad: [0x6a4a2a, 0] },
    fur_cloak: { cape: 0xc8c8c8, fur: 0xfff4e8, furScale: 1.25, pad: null },
    leather_armor: { cape: 0x9a6a48, fur: 0xd8c8b0, pad: [0x5a3a22, 0] },
    bronze_armor: { cape: 0xa83a24, fur: 0xc8a888, pad: [0xd08a40, 0.85] },
    iron_armor: { cape: 0x4a5a78, fur: 0x9aa0a8, pad: [0xa8b0bc, 0.9] },
  }[id || 'none'] || { cape: 0xffffff, fur: 0xffffff };
  G.mats.cape.color.set(look.cape); G.mats.fur.color.set(look.fur);
  if (G.parts.mantle) { const m = G.parts.mantle; if (!m.userData.s0) m.userData.s0 = m.scale.clone(); m.scale.copy(m.userData.s0).multiplyScalar(look.furScale || 1); }
  for (const p of G.pads) { p.visible = !!look.pad; if (look.pad) { p.material.color.set(look.pad[0]); p.material.metalness = look.pad[1]; p.material.roughness = look.pad[1] ? 0.35 : 0.7; } }
}

// 피부색 보정: 지나치게 주황빛인 피부를 자연스러운 구릿빛으로, 그늘진 쪽엔 살짝 붉은 혈색(피부 투과 느낌)
export function skinPatch(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float sat = (mx - mn) / max(mx, 1e-3);
      float skin = smoothstep(0.45, 0.7, sat) * step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.05, 0.25, c.r - c.g);
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      vec3 tan = l * vec3(1.32, 0.98, 0.72);
      diffuseColor.rgb = mix(c, tan, skin * 0.55); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    { float wrap = 1.0 - max(dot(normal, vec3(0.0, 0.0, 1.0)), 0.0); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.035, 0.02) * wrap; }`);
}
export { ATM };
