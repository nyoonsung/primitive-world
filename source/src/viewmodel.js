// 1인칭 손·무기 (FPS 게임처럼 카메라에 붙여 그린다). 3인칭 몸의 팔은 1인칭에서 숨긴다.
import * as THREE from 'three';
import { WEAPONS } from './actors.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const lerp = (a, b, t) => a + (b - a) * t;
// 1인칭 손·무기 전용 투영: 화면 시야각(조준·설정)과 상관없이 같은 크기로, 깊이는 맨 앞 구간에 눌러 담아 벽·나무에 파묻히지 않게
const VMP = { value: new THREE.Matrix4() };
const HS = 1.12;   // 손 크기
function vmPatch(m) {
  if (m.userData.vm) return m; m.userData.vm = 1;
  m.onBeforeCompile = (sh) => { sh.uniforms.vmProj = VMP; sh.vertexShader = 'uniform mat4 vmProj;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n\tgl_Position = vmProj * mvPosition; gl_Position.z = (gl_Position.z + gl_Position.w) * 0.03 - gl_Position.w;'); };
  m.customProgramCacheKey = () => 'vm1'; m.needsUpdate = true; return m;
}
// 잔결 노멀맵 (피부 모공·가죽 결): 작은 잡음을 흐려 높이로 보고 기울기로 법선을 만든다
function noiseNormal(N, amp) {
  const h = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = Math.random();
  for (let p = 0; p < 2; p++) { const t = h.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += t[((y + dy + N) % N) * N + (x + dx + N) % N]; h[y * N + x] = s / 9; } }
  const d = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, gx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * amp * 4, gy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * amp * 4, l = Math.hypot(gx, gy, 1); d[i * 4] = (-gx / l * 0.5 + 0.5) * 255; d[i * 4 + 1] = (-gy / l * 0.5 + 0.5) * 255; d[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; d[i * 4 + 3] = 255; }
  const tx = new THREE.DataTexture(d, N, N); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 3); tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.needsUpdate = true; return tx;
}
const BOW_L = [0.3, 0.1, -0.25];   // 활 쥔 왼팔 회전 (자세·조준 계산이 같은 값을 쓴다)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, -1), _Y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
const BOW_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.42, -0.3));   // 활은 위쪽을 오른쪽으로 살짝 눕힌다
export class ViewModel {
  constructor(camera) {
    this.cam = camera; this.g = new THREE.Group(); this.g.visible = false; camera.add(this.g); this.g.position.set(0, 0.09, 0.01);   // 손목 맞춤으로 손이 내려간 만큼 전체를 올린다
    // 피부: 살짝 비치는 듯한 부드러운 결 (sheen), 가죽 감개·털 소매
    // 피부: 잔결 노멀맵 + 부드러운 sheen, 부위별 색(정점색). 가죽·털·뼈
    const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, normalMap: noiseNormal(128, 1.2), normalScale: new THREE.Vector2(0.35, 0.35) });   // 화면을 크게 덮으므로 가벼운 표준 재질
    const wrap = new THREE.MeshStandardMaterial({ color: 0x5b3b24, roughness: 0.88, normalMap: noiseNormal(64, 3), normalScale: new THREE.Vector2(0.6, 0.6), side: THREE.DoubleSide });
    const fur = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, flatShading: true });
    const bone = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.5 });
    this.mats = { skin, wrap, fur, bone };
    this.R = this.makeArm(1); this.L = this.makeArm(-1); this.g.add(this.R, this.L);
    this.item = null; this.off = null; this.t = 0; this.eq = 0; this.sw = new THREE.Vector2(); this.land = 0;
    this.vcam = new THREE.PerspectiveCamera(70, 1, 0.01, 20);
    // 투석끈: 손가락에 건 두 가닥 끈 + 가죽 주머니 + 돌 (손에서 늘어져 흔들린다)
    {
      const g = new THREE.Group(), cordM = new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.95 }), leather = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.85 }), rock = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.9 });
      for (const sx of [-1, 1]) { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(sx * 0.012, -0.075, 0.004), new THREE.Vector3(sx * 0.03, -0.16, 0)]); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.0035, 5), cordM)); }
      const pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65), leather); pouch.scale.set(0.045, 0.03, 0.035); pouch.position.y = -0.16; g.add(pouch);
      const st = new THREE.Mesh(new THREE.IcosahedronGeometry(0.024, 1), rock); st.position.y = -0.16; st.scale.set(1, 0.85, 0.95); g.add(st); this.slingStone = st;
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      g.visible = false; this.g.add(g); this.sling = g;
    }
    // 활: 손잡이 + 휜 두 활대 + 당기면 늘어나는 시위 + 화살 (활 좌표: Y=위, -Z=앞)
    {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.7 }), grip = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.95 });
      const H = 0.34, B = 0.085, pts = []; for (let i = 0; i <= 16; i++) { const y = -H + 2 * H * i / 16, t = Math.abs(y) / H; pts.push(new THREE.Vector3(0, y, B * t * t - 0.012 * (1 - t))); }
      const limb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 7);
      // 활대는 가운데가 두껍고 끝이 가늘게
      const pa = limb.attributes.position, c0 = new THREE.Vector3(); for (let i = 0; i < pa.count; i++) { const y = pa.getY(i), t = Math.min(1, Math.abs(y) / H), k = 1.35 - t * 0.75; c0.set(0, y, B * t * t - 0.012 * (1 - t)); pa.setXYZ(i, c0.x + (pa.getX(i) - c0.x) * k, y, c0.z + (pa.getZ(i) - c0.z) * k); }
      limb.computeVertexNormals(); g.add(new THREE.Mesh(limb, wood));
      const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.11, 10), grip); gr.position.z = -0.012; g.add(gr);
      for (const sy of [-1, 1]) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), grip); n.position.set(0, sy * H, B); g.add(n); }
      const strM = new THREE.MeshBasicMaterial({ color: 0xe6dcc8 }); this.str = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4), strM); g.add(m); return m; });
      this.bowH = H; this.bowB = B;
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      g.visible = false; this.g.add(g); this.bowG = g;
    }
    this.g.traverse(o => { if (o.isMesh) { vmPatch(o.material); o.frustumCulled = false; o.receiveShadow = true; } });   // 나무 그늘에선 손에도 그늘
  }
  // 손 하나 (손잡이 축 = Y, 손바닥은 +X쪽에 붙고 손가락은 앞(-Z)으로 감아 돌아 -X에서 엄지와 만난다)
  makeHand(side, g) {
    const P = [], Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    const col = (geo, hex) => { const n = geo.attributes.position.count, a = new Float32Array(n * 3); C.setHex(hex); for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };
    const add = (geo, hex, m) => { if (m) geo.applyMatrix4(m); P.push(col(geo.index ? geo.toNonIndexed() : geo, hex)); };
    const seg = (p0, p1, r0, r1, hex) => { const d = new THREE.Vector3().subVectors(p1, p0), L = d.length(); const geo = new THREE.CylinderGeometry(r1, r0, L, 12, 1, true); add(geo, hex, new THREE.Matrix4().compose(p0.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()), new THREE.Vector3(1, 1, 1))); };
    const ball = (p, r, hex, sc) => add(new THREE.SphereGeometry(r, 12, 9), hex, new THREE.Matrix4().compose(p, new THREE.Quaternion(), sc || new THREE.Vector3(1, 1, 1)));
    const SK = 0xc68a64, KN = 0xc47a5a, NL = 0xe9c4ae, DK = 0xb07a58;
    const on = (R, th, y) => new THREE.Vector3(R * Math.cos(th), y, -R * Math.sin(th));
    // 손가락: 검지(위)→새끼(아래). [높이, 굵기, 마디 길이 3개]
    const F = [[0.028, 0.0098, [0.027, 0.018, 0.015]], [0.008, 0.0103, [0.03, 0.02, 0.016]], [-0.012, 0.0097, [0.028, 0.018, 0.015]], [-0.031, 0.0086, [0.022, 0.015, 0.013]]];
    for (const [y, r, Ls] of F) {
      // 손등 쪽 손허리뼈 끝(주먹 관절) → 손가락이 손잡이 둘레를 관절마다 꺾이며 감는다
      let R = g + r * 1.05, th = 0.18; const pts = [new THREE.Vector3(g + r * 1.6, y, -0.004)];
      let p = on(R + r * 0.35, th, y); pts.push(p);
      for (let k = 0; k < 3; k++) { th += Ls[k] / R * 1.05; R *= 0.985; pts.push(on(R, th, y - k * 0.0012)); }
      let rr = r; for (let k = 1; k < pts.length - 1; k++) { const r2 = rr * 0.9; seg(pts[k], pts[k + 1], rr, r2, SK); ball(pts[k], rr * 1.04, k === 1 ? KN : SK); rr = r2; }
      const tip = pts[pts.length - 1]; ball(tip, rr, SK);
      // 손톱: 마지막 마디 바깥쪽에 납작하게
      const out = new THREE.Vector3(tip.x, 0, tip.z).normalize(), mid = pts[pts.length - 2].clone().lerp(tip, 0.6);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      add(new THREE.SphereGeometry(1, 10, 6), NL, new THREE.Matrix4().compose(mid.addScaledVector(out, rr * 0.72), q, new THREE.Vector3(rr * 0.78, rr * 0.7, rr * 0.32)));
    }
    // 손바닥·손등 (손잡이에 붙은 두툼한 판) + 손등 힘줄 쪽은 조금 어둡게
    ball(new THREE.Vector3(g + 0.02, -0.002, 0.03), 1, SK, new THREE.Vector3(0.019, 0.046, 0.046));
    ball(new THREE.Vector3(g + 0.026, -0.004, 0.034), 1, DK, new THREE.Vector3(0.012, 0.04, 0.04));
    // 엄지: 손목 쪽 두툼한 뿌리에서 손잡이 뒤쪽(+Z)을 감아 넘어와 검지 위를 누른다
    {
      const R = g + 0.012; let th = -0.75; const pts = [new THREE.Vector3(g + 0.02, 0.03, 0.05), on(R + 0.006, th, 0.04)];
      for (const L of [0.026, 0.02]) { th -= L / R; pts.push(on(R, th, 0.036)); }
      ball(new THREE.Vector3(g + 0.014, 0.024, 0.045), 1, SK, new THREE.Vector3(0.018, 0.022, 0.024));
      let rr = 0.0128; for (let k = 0; k < pts.length - 1; k++) { const r2 = rr * 0.9; seg(pts[k], pts[k + 1], rr, r2, SK); ball(pts[k + 1], r2, SK); rr = r2; }
      const tip = pts[pts.length - 1], out = new THREE.Vector3(0, 1, 0);
      add(new THREE.SphereGeometry(1, 10, 6), NL, new THREE.Matrix4().compose(tip.clone().lerp(pts[pts.length - 2], 0.35).addScaledVector(out, rr * 0.75), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out), new THREE.Vector3(rr * 0.8, rr * 0.8, rr * 0.3)));
    }
    const geo = mergeGeometries(P);
    if (side < 0) { const pa = geo.attributes.position, na = geo.attributes.normal; for (let i = 0; i < pa.count; i++) { pa.setX(i, -pa.getX(i)); na.setX(i, -na.getX(i)); } const ix = []; for (let i = 0; i < pa.count; i += 3) ix.push(i, i + 2, i + 1); geo.setIndex(ix); }
    return new THREE.Mesh(geo, this.mats.skin);
  }
  // 팔 하나: 손 + 근육 결이 있는 팔뚝(전사 문신) + 가죽 손목 감개·뼈 구슬 팔찌 + 털 소맷부리 가죽 소매
  makeArm(side) {
    const { skin, wrap, fur, bone } = this.mats, C = new THREE.Color();
    const hand = new THREE.Group();
    const gripM = this.makeHand(side, 0.017), fistM = this.makeHand(side, 0.007); fistM.visible = false; fistM.scale.set(1.3, 1.04, 1.06);
    hand.add(gripM, fistM);
    const A = new THREE.Group(); A.userData.gripM = gripM; A.userData.fistM = fistM;
    // 팔뚝: 손목(납작) → 팔꿈치 쪽(둥글고 굵게), 위쪽 바깥에 근육 볼록
    const W0 = new THREE.Vector3(side * 0.036, -0.012, 0.075), E0 = new THREE.Vector3(side * 0.042, -0.042, 0.5);
    const NS = 26, NL = 28, pos = [], nor = [], colA = [], uv = [], idx = [];
    const sec = t => { const s2 = Math.sin(Math.max(0, Math.min(1, t * 1.3)) * Math.PI / 2); return [0.019 + 0.02 * Math.pow(s2, 1.3), 0.029 + 0.011 * s2]; };   // [X 두께, Y 너비]
    const paint = new THREE.Color(0x8e3b22), base = new THREE.Color(0xc68a64);
    for (let j = 0; j <= NL; j++) {
      const t = j / NL, c = W0.clone().lerp(E0, t), [rx, ry] = sec(t), bump = Math.exp(-Math.pow((t - 0.68) / 0.18, 2));
      for (let i = 0; i <= NS; i++) {
        const a = i / NS * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const up = Math.max(0, ca * side * 0.6 + sa * 0.8), k = 1 + bump * 0.16 * up;
        pos.push(c.x + ca * rx * k, c.y + sa * ry * k, c.z); nor.push(ca / rx, sa / ry, 0); uv.push(i / NS * 2, t * 4);
        // 문신: 손목 위 두 줄 띠와 그 사이 지그재그 (바깥쪽 위에만)
        const vis = ca * side * 0.7 + sa * 0.7 > 0.1, zz = Math.abs(((a * 3 / Math.PI) % 2) - 1);
        const band = (t > 0.27 && t < 0.3) || (t > 0.42 && t < 0.45) || (t > 0.3 + zz * 0.12 - 0.012 && t < 0.3 + zz * 0.12 + 0.012);
        C.copy(base); if (vis && band) C.lerp(paint, 0.75); else C.offsetHSL(0, 0, (bump * up) * 0.02 - (1 - up) * 0.035);
        colA.push(C.r, C.g, C.b);
      }
    }
    for (let j = 0; j < NL; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; if (side < 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeVertexNormals();
    A.add(new THREE.Mesh(fg, skin));
    // 손목: 가죽 끈 여러 겹 (조금씩 비스듬히) + 뼈 구슬 팔찌
    // 팔뚝 단면을 따라가는 관 (가죽 감개용)
    const ftube = (t0, t1, sc, tilt) => { const q = [], ix = [], u2 = [], n2 = 18, m2 = 3; for (let j = 0; j <= m2; j++) { const t = t0 + (t1 - t0) * j / m2, c = W0.clone().lerp(E0, t), [rx, ry] = sec(t); for (let i = 0; i <= n2; i++) { const a = i / n2 * Math.PI * 2; q.push(c.x + Math.cos(a) * rx * sc, c.y + Math.sin(a) * ry * sc, c.z + Math.sin(a) * tilt); u2.push(i / n2 * 3, j / m2); } } for (let j = 0; j < m2; j++) for (let i = 0; i < n2; i++) { const a = j * (n2 + 1) + i, b = a + n2 + 1; if (side < 0) ix.push(a, b, a + 1, b, b + 1, a + 1); else ix.push(a, a + 1, b, b, a + 1, b + 1); } const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(u2, 2)); g2.setIndex(ix); g2.computeVertexNormals(); return g2; };
    const Wp = [ftube(-0.005, 0.185, 1.06, 0)];
    for (const [t, w, tl] of [[0.0, 0.03, 0.006], [0.05, 0.028, -0.007], [0.1, 0.026, 0.008], [0.15, 0.025, -0.006]]) Wp.push(ftube(t, t + w, 1.11, tl));
    A.add(new THREE.Mesh(mergeGeometries(Wp), wrap));
    { const c = W0.clone().lerp(E0, 0.205), [rx, ry] = sec(0.205), B = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, gg = new THREE.SphereGeometry(i % 4 ? 0.0055 : 0.0075, 7, 5); gg.translate(c.x + Math.cos(a) * rx * 1.12, c.y + Math.sin(a) * ry * 1.12, c.z); B.push(gg); } A.add(new THREE.Mesh(mergeGeometries(B), bone)); }
    // 소매: 가죽 + 소맷부리 털 뭉치
    const up = new THREE.CylinderGeometry(0.054, 0.066, 0.62, 20, 1, true); up.rotateX(Math.PI / 2);
    const upM = new THREE.Mesh(up, wrap); upM.position.set(side * 0.044, -0.046, 0.78); A.add(upM);
    {
      const T = [], c = W0.clone().lerp(E0, 0.93);
      for (let i = 0; i < 34; i++) {
        const a = i / 34 * Math.PI * 2 + (i % 2) * 0.09, L = 0.03 + ((i * 37) % 11) / 11 * 0.022, gg = new THREE.ConeGeometry(0.013, L, 5); gg.translate(0, L / 2, 0);
        const dir = new THREE.Vector3(Math.cos(a) * 0.8, Math.sin(a) * 0.8, -0.6).normalize();
        gg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(c.x + Math.cos(a) * 0.05, c.y + Math.sin(a) * 0.047, c.z + 0.015 + (i % 3) * 0.006), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, 1, 1)));
        C.setHSL(0.07 + (i % 5) * 0.006, 0.35, 0.22 + ((i * 13) % 7) / 7 * 0.14); const n = gg.attributes.position.count, ca = new Float32Array(n * 3); for (let k = 0; k < n; k++) { ca[k * 3] = C.r; ca[k * 3 + 1] = C.g; ca[k * 3 + 2] = C.b; } gg.setAttribute('color', new THREE.BufferAttribute(ca, 3));
        T.push(gg.index ? gg.toNonIndexed() : gg);
      }
      const ring = new THREE.TorusGeometry(0.056, 0.016, 8, 24); ring.translate(c.x, c.y, c.z + 0.03); const rn = ring.attributes.position.count, rc = new Float32Array(rn * 3); C.setHSL(0.07, 0.35, 0.24); for (let k = 0; k < rn; k++) { rc[k * 3] = C.r; rc[k * 3 + 1] = C.g; rc[k * 3 + 2] = C.b; } ring.setAttribute('color', new THREE.BufferAttribute(rc, 3));
      T.push(ring.toNonIndexed()); A.add(new THREE.Mesh(mergeGeometries(T), fur));
    }
    // 손 프레임: 손잡이가 앞·위로 기울도록
    hand.scale.setScalar(HS);
    A.add(hand); A.userData.W0 = W0; A.userData.side = side; A.userData.fore = E0.clone().sub(W0).normalize();
    const hold = new THREE.Group(); hand.add(hold); A.userData.hold = hold; A.userData.hand = hand;
    A.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return A;
  }
  // 들고 있는 것 복제해서 손에 쥐어 준다 (재질은 원본과 공유 → 금속 색도 같다)
  // 무기 모양을 직접 재서(길이 방향·머리 쪽·활의 휜 방향) 손에 맞춰 쥔다 — 모델마다 축이 달라도 항상 제대로
  fit(hold, c, cfg, hand) {
    const r = new THREE.Group(), p = new THREE.Group(); p.add(c); r.add(p); hold.add(r); c.scale.multiplyScalar(cfg.scale || 1);
    c.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(c.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), P = [];
    c.traverse(o => { if (!o.isMesh) return; M.multiplyMatrices(inv, o.matrixWorld).premultiply(c.matrix); const pa = o.geometry.attributes.position, st = Math.max(1, Math.floor(pa.count / 1500)); for (let i = 0; i < pa.count; i += st) { v.fromBufferAttribute(pa, i).applyMatrix4(M); P.push(v.x, v.y, v.z); } });
    if (!P.length) return;
    if (cfg.pca) {            // 대각선으로 놓인 모델(활 등): 주성분(가장 긴 방향)을 손잡이 축(Y)으로 세운다
      const n = P.length / 3, m = [0, 0, 0]; for (let i = 0; i < P.length; i++) m[i % 3] += P[i] / n;
      const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < P.length; i += 3) { const d = [P[i] - m[0], P[i + 1] - m[1], P[i + 2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += d[a] * d[b]; }
      let e = new THREE.Vector3(0.3, 1, 0.1); for (let it = 0; it < 40; it++) e.set(C[0] * e.x + C[1] * e.y + C[2] * e.z, C[3] * e.x + C[4] * e.y + C[5] * e.z, C[6] * e.x + C[7] * e.y + C[8] * e.z).normalize();
      if (e.y < 0) e.negate();
      p.quaternion.setFromUnitVectors(e, new THREE.Vector3(0, 1, 0));
      for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyQuaternion(p.quaternion); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; }
    }
    let y0 = 1e9, y1 = -1e9; for (let i = 1; i < P.length; i += 3) { y0 = Math.min(y0, P[i]); y1 = Math.max(y1, P[i]); }
    const L = y1 - y0 || 0.1;
    const band = (lo, hi) => { let x = 0, z = 0, n = 0; for (let i = 0; i < P.length; i += 3) { const t = (P[i + 1] - y0) / L; if (t >= lo && t <= hi) { x += P[i]; z += P[i + 2]; n++; } } return n ? [x / n, z / n] : [0, 0]; };
    let ax, dir;
    if (cfg.curve) {          // 활: 손잡이(가운데)와 양 끝(시위 쪽)의 차이 = 시위 방향 → 나를 향하게
      const mid = band(0.42, 0.58), tip = (() => { const a = band(0, 0.1), b2 = band(0.9, 1); return [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2]; })();
      ax = mid; dir = [tip[0] - mid[0], tip[1] - mid[1]];
    } else {                  // 도끼·곡괭이 등: 자루(아래쪽) 중심을 손 축에, 머리 쪽 덩어리 방향을 앞으로
      ax = band(0, 0.3); const hd = band(0.75, 1); dir = [hd[0] - ax[0], hd[1] - ax[1]];
    }
    p.position.set(-ax[0], -(y0 + L * cfg.grip), -ax[1]);
    // 원하는 방향(팔 좌표) → 손 좌표로 바꿔 Y축 둘레로 돌려 맞춘다
    const want = new THREE.Vector3(...(cfg.face || [0, 0, -1])).applyQuaternion(hand.quaternion.clone().invert());
    if (Math.hypot(dir[0], dir[1]) > 1e-4 && Math.hypot(want.x, want.z) > 1e-4) r.rotation.y = Math.atan2(want.x, want.z) - Math.atan2(dir[0], dir[1]);
    r.rotation.y += cfg.roll || 0;
  }
  sync(player) {
    const k = player.weapon, bow = k === 'bow';
    const clone = (src) => { const c = src.clone(true); c.visible = true; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.traverse(o => { o.visible = true; o.layers.set(0); if (o.isMesh) { o.receiveShadow = true; o.material = Array.isArray(o.material) ? o.material.map(m => vmPatch(m.clone())) : vmPatch(o.material.clone()); o.castShadow = false; o.frustumCulled = false; } }); return c; };
    const aim = (hand, d, eul) => {
      const v = new THREE.Vector3(...d).normalize(); if (eul) v.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...eul)).invert());
      // 손잡이 축 = v, 손목(손바닥 끝)은 팔뚝 쪽을 향하게 → 손목이 꺾이지 않고 팔뚝과 이어진다
      const A = hand.parent.userData, f = A.fore, z = f.clone().addScaledVector(v, -f.dot(v)); if (z.lengthSq() < 1e-3) z.set(0, 1, 0).addScaledVector(v, -v.y); z.normalize();
      const x = new THREE.Vector3().crossVectors(v, z); hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, v, z));
      const pe = new THREE.Vector3(A.side * 0.037, -0.004, 0.072).multiplyScalar(HS).applyQuaternion(hand.quaternion); hand.position.copy(A.W0).sub(pe); return v; };
    const toArm = (d, eul) => new THREE.Vector3(...d).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...eul)).invert()).toArray();
    if (player.item !== this.itemId) {
      this.itemId = player.item; this.item = k; this.eq = 1; const h = this.R.userData.hold, hand = this.R.userData.hand; h.clear();
      // 손 축(=손잡이) 방향, 쥐는 위치(아래에서부터 비율), 머리를 향할 방향
      const C = {
        fist: { dir: [-1, 0.3, -0.25] },
        club: { dir: [-0.42, 0.78, -0.46], grip: 0.12, scale: 1.15 },
        axe: { dir: [-0.42, 0.78, -0.46], grip: 0.1, scale: 1.1, face: [0, 0, -1] },
        pick: { dir: [-0.42, 0.78, -0.46], grip: 0.1, scale: 1.1, face: [0, 0, -1] },
        sword: { dir: [-0.38, 0.8, -0.46], grip: 0.06, scale: 1.15 },
        dagger: { dir: [-0.38, 0.8, -0.46], grip: 0.12, scale: 1.25 },
        spear: { dir: [-0.12, 0.28, -0.95], grip: 0.38, scale: 0.9 },
        sling: { dir: [0.1, -0.95, -0.3], grip: 0.97, scale: 1.4 },
      }[k] || { dir: [-0.42, 0.78, -0.46], grip: 0.12, scale: 1.15 };
      aim(hand, C.dir); this.cfgR = C;
      const src = player.weapons[k];
      if (src && k !== 'fist' && !bow && k !== 'sling') this.fit(h, clone(src), C, hand);
    }
    const o = bow ? 'bow' : player.offhand;
    if (o !== this.off) {
      this.off = o; this.eqL = 1; const h = this.L.userData.hold, hand = this.L.userData.hand; h.clear();
      const src = o === 'bow' ? player.weapons.bow : o === 'shield' ? player.shield : o === 'torch' ? player.torch : null;
      if (o === 'bow') { aim(hand, _Y.clone().applyQuaternion(BOW_Q).toArray(), BOW_L); }   // 활: 세워 쥐고, 시위가 나를 향하게
      else if (o === 'torch') { aim(hand, [0.25, 0.85, -0.45]); if (src) this.fit(h, clone(src), { grip: 0.25, scale: 1.2 }, hand); }
      else if (o === 'shield') { aim(hand, [0, 0.42, -0.91]); if (src) { const c = clone(src); h.add(c); h.rotation.set(1.15, 1.35, 0); h.position.set(-0.05, 0, 0.02); } }
      else aim(hand, [1, 0.3, -0.25]);
      if (o !== 'shield') { h.rotation.set(0, 0, 0); h.position.set(0, 0, 0); }
    }
    // 화살: 활을 당길 때 시위에 건다
    if (!this.arrow) {
      const g = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 0.8 }), stone = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.5, metalness: 0.2 }), fea = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 1, side: THREE.DoubleSide });
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 6), wood); sh.rotation.x = Math.PI / 2; g.add(sh);
      const tp = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 5), stone); tp.rotation.x = -Math.PI / 2; tp.position.z = -0.37; g.add(tp);
      for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.09), fea); f.position.z = 0.3; f.rotation.set(Math.PI / 2, 0, i * 2.094); f.translateX(0.012); g.add(f); }
      g.traverse(o => { if (o.isMesh) { vmPatch(o.material); o.frustumCulled = false; } });
      g.visible = false; this.bowG.add(g); this.arrow = g;
    }
  }
  impact(s) { this.imp = Math.max(this.imp || 0, s); }   // 맞혔을 때 손이 튕겨 나오는 반동
  hurt(s) { this.hrt = Math.max(this.hrt || 0, s); }       // 맞았을 때 손이 움찔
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
    if (player.weapon === 'sling') { ry += 0.1; rx -= 0.05; ay = 0.05; az = 0.15; }
    if (fist) { ry += 0.06; ly += 0.06; rz += 0.07; lz += 0.07; rx -= 0.04; lx += 0.04; }
    // 공격
    if (player.atkT >= 0) {
      const u = Math.min(1, player.atkT / Math.max(0.2, player.atkDur || 0.5));
      if (fist || W.style === 'stab' || W.style === 'thrust') { // 찌르기·주먹: 앞으로 쭉
        const p = u < 0.35 ? u / 0.35 : Math.max(0, 1 - (u - 0.35) / 0.65);
        const pre = fist && u < 0.12 ? Math.sin(u / 0.12 * Math.PI) : 0;   // 주먹: 살짝 당겼다가 비틀며 내지른다
        if (fist && (this.punchL = (this.punchL ?? false))) { lz -= p * 0.34 - pre * 0.05; lx += p * 0.13; ly += p * 0.06; laz += p * 0.55; }
        else { rz -= p * 0.36 - pre * 0.05; rx -= p * 0.13; ry += p * 0.06; ax -= p * 0.2; if (fist) az -= p * 0.55; }
      } else if (W.style === 'swing') { // 휘두르기: 위·오른쪽 뒤에서 아래·왼쪽 앞으로
        const wind = u < 0.25 ? u / 0.25 : 1, hit = u < 0.25 ? 0 : u < 0.55 ? (u - 0.25) / 0.3 : 1, back = u > 0.55 ? (u - 0.55) / 0.45 : 0;
        const e = hit * hit * (3 - 2 * hit);
        rx += wind * 0.08 - e * 0.3 + back * 0.22; ry += wind * 0.18 - e * 0.22 + back * 0.04; rz += -e * 0.12 + back * 0.12;
        ax += wind * 0.9 - e * 2.1 + back * 1.2; az += wind * -0.5 + e * 0.9 - back * 0.4;
      } else if (W.style === 'throw') {
        const e = Math.sin(u * Math.PI), up = u < 0.6 ? Math.sin(u / 0.6 * Math.PI) : 0; ry += up * 0.16 + e * 0.04; rx -= e * 0.1; rz -= e * 0.12; ax += up * 0.5 - u * 0.4;   // 머리 위에서 휘돌리다 앞으로 놓는다
      }
    } else if (player.atkT < 0 && this._lastAtk >= 0 && player.weapon === 'fist') this.punchL = !this.punchL;
    this._lastAtk = player.atkT;
    // 채집(나무 베기·캐기): 위에서 아래로 내리찍기
    if (player.gatherT >= 0) { const c = Math.sin(player.gatherT / 0.5 * Math.PI * 2); ry += 0.08 + c * 0.1; ax += 0.6 + c * 0.9; rz -= 0.05; }
    // 활: 왼손이 활을 앞으로, 오른손이 시위를 당긴다
    if (W.style === 'bow') {
      const ch = Math.max(player.charge || 0, player.aim || 0);
      lx = -0.155 + bobX * 0.5; ly = -0.1 + bobY; lz = -0.62; lax = BOW_L[0]; lay = BOW_L[1]; laz = BOW_L[2];
      // 오른손은 시위 가운데(당긴 만큼 뒤로)를 잡는다
      this._draw = lerp(this._draw || 0, ch * 0.18, Math.min(1, dt * 10));
      _v.set(0.0, -0.01, this.bowB + this._draw + 0.03).applyQuaternion(BOW_Q).add(this.bowG.position); _w.copy(this.R.userData.hand.position).applyEuler(this.R.rotation);
      rx = _v.x - _w.x + 0.02; ry = _v.y - _w.y - 0.025; rz = _v.z - _w.z; ax = 0.55; ay = 0.35; az = 0.75;
    }
    if (this.bowG) {
      const on3 = W.style === 'bow'; this.bowG.visible = on3;
      if (on3) {
        this.bowG.position.copy(this.L.userData.hand.position).applyEuler(this.L.rotation).add(this.L.position); this.bowG.quaternion.copy(BOW_Q);
        const H = this.bowH, B = this.bowB, nz = B + (this._draw || 0);
        for (let i = 0; i < 2; i++) { const s2 = this.str[i]; _v.set(0, i ? -H : H, B); _w.set(0, 0, nz).sub(_v); const L2 = _w.length(); s2.scale.set(1, L2, 1); s2.position.copy(_v).addScaledVector(_w, 0.5); s2.quaternion.setFromUnitVectors(_Y, _w.normalize()); }
        const ch = Math.max(player.charge || 0, player.aim || 0);
        this.arrow.visible = ch > 0.05;
        if (this.arrow.visible) {   // 화살은 조준점(화면 가운데 먼 곳)을 향한다
          _w.set(0, 0, -30).sub(this.bowG.position).applyQuaternion(_q.copy(BOW_Q).invert()).normalize(); _v.set(0.014, 0.004, nz);
          this.arrow.position.copy(_v).addScaledVector(_w, 0.35); this.arrow.quaternion.setFromUnitVectors(_z, _w);
        }
      }
    }
    if (this.sling) {
      const on2 = player.weapon === 'sling'; this.sling.visible = on2;
      if (on2) {
        let sw = Math.sin(this.t * 2.3) * 0.12 + bobX * 4, sx = Math.sin(this.t * 1.7) * 0.08 - mv * 0.15, wh = 0;
        if (player.atkT >= 0) { const u = Math.min(1, player.atkT / Math.max(0.2, player.atkDur || 0.5)); wh = u < 0.7 ? u / 0.7 * Math.PI * 3 : 0; this.slingStone.visible = u < 0.55; }
        else this.slingStone.visible = true;
        this.sling.position.copy(this.R.position); this.sling.position.y += 0.015;
        this.sling.rotation.set(sx - wh, 0, sw);
      }
    }
    // 막기: 왼손(방패)을 가운데로
    if (player.blocking) { lx = -0.1; ly = -0.18; lz = -0.45; lay = 0.6; }
    // 구르기: 아래로 내렸다 올림
    if (player.dodgeT >= 0) { const d = Math.sin(Math.min(1, player.dodgeT / 0.5) * Math.PI); ry -= d * 0.25; ly -= d * 0.25; }
    // --- 손맛: 시선 관성(돌리면 손이 살짝 늦게 따라옴), 달리기 자세, 무기 꺼내기, 착지 충격, 숨쉬기
    this.cam.getWorldDirection(_v); const yaw = Math.atan2(_v.x, _v.z), pit = Math.asin(Math.max(-1, Math.min(1, _v.y)));
    if (this._yaw !== undefined && dt > 0) { let dy = yaw - this._yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const tx = Math.max(-0.05, Math.min(0.05, dy / dt * 0.006)), ty = Math.max(-0.04, Math.min(0.04, -(pit - this._pit) / dt * 0.005)); this.sw.x = lerp(this.sw.x, tx, Math.min(1, dt * 9)); this.sw.y = lerp(this.sw.y, ty, Math.min(1, dt * 9)); }
    this._yaw = yaw; this._pit = pit;
    if (player.landK > 0 && player.landK !== this._lk) this.land = Math.max(this.land, player.landK); this._lk = player.landK; this.land = Math.max(0, this.land - dt * 3.5);
    if (!player.onGround) { ry += 0.03; ly += 0.03; }
    const br = Math.sin(this.t * 1.6) * 0.004;
    const sprint = player.sprinting && mv > 0.5 && player.atkT < 0 && W.style !== 'bow' && !player.blocking;
    this.spr = lerp(this.spr || 0, sprint ? 1 : 0, Math.min(1, dt * 6));
    if (this.spr > 0.01) { const s3 = this.spr, f8 = Math.sin(this.t * 11.2); rx += -0.04 * s3 + f8 * 0.025 * s3; ry += -0.06 * s3 + Math.abs(f8) * 0.02 * s3; az += 0.35 * s3; ax -= 0.25 * s3; lx -= f8 * 0.025 * s3; ly -= 0.05 * s3; }
    this.eq = Math.max(0, this.eq - dt * 3.2); this.eqL = Math.max(0, (this.eqL || 0) - dt * 3.2);
    const e2 = this.eq * this.eq * (3 - 2 * this.eq), e3 = this.eqL * this.eqL * (3 - 2 * this.eqL);
    ry -= e2 * 0.3; ax -= e2 * 0.9; rx += e2 * 0.05; ly -= e3 * 0.3; lax -= e3 * 0.6;
    const sx = this.sw.x, sy = this.sw.y, ld = this.land * this.land;
    rx += sx; lx += sx; ry += sy - ld * 0.07 + br; ly += sy - ld * 0.07 + br; az += sx * 2.5; laz += sx * 2.5;
    this.imp = Math.max(0, (this.imp || 0) - dt * 7); this.hrt = Math.max(0, (this.hrt || 0) - dt * 5);
    { const i2 = this.imp * this.imp, h2 = this.hrt; rz += i2 * 0.06; ry += i2 * 0.025; ax += i2 * 0.3; lz += i2 * 0.03; ry -= h2 * 0.05; ly -= h2 * 0.05; rx += h2 * 0.03; lx -= h2 * 0.03; rz += h2 * 0.04; lz += h2 * 0.04; }
    // 주먹·시위 당기는 손은 꽉 쥔 손, 나머지는 손잡이 쥔 손
    { const fr = player.weapon === 'fist' || W.style === 'bow', fl = !(player.offhand === 'shield' || player.offhand === 'torch' || W.style === 'bow'); this.R.userData.fistM.visible = fr; this.R.userData.gripM.visible = !fr; this.L.userData.fistM.visible = fl; this.L.userData.gripM.visible = !fl; }
    // 전용 투영 갱신 (화면 비율만 따라간다)
    if (this.vcam.aspect !== this.cam.aspect) { this.vcam.aspect = this.cam.aspect; this.vcam.updateProjectionMatrix(); VMP.value.copy(this.vcam.projectionMatrix); }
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
