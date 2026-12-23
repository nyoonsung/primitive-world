// 원시의 경계 — 게임 진입점
import * as THREE from 'three';
import './atmos.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AB, AZONES, isAbyss, H, clamp, lerp, rand, randi, pick, angDiff, zoneAt, ZONES, ZONE_NAME, ZONE_COLD, ISLAND_R, VOLC, PEAK } from './util.js';
import { initAudio, sfx, setAmbience, setMuted, muted, setVolume, volume } from './audio.js';
import { ViewModel } from './viewmodel.js';
import { FX } from './fx.js';
import { World, FOCUS, TNEAR, FADEK, setVertexLit } from './world.js';
import { setAnims } from './actors.js';
import { Ambient } from './ambient.js';
import { Post } from './post.js';
import { Player, Enemy, TYPES, WEAPONS, MAINS, CHARS, normalizeModel, RIM, buildLODs } from './actors.js';
import { Builds, PIECES, PLACE, BUILD_SLOTS, MAT_NAME, S as CELL } from './build.js';
import { ICON, ITEMS, INV_GROUPS, INV_QUICK, FOODS, FOOD_ORDER, MEDS, EQUIP, OFFHANDS, ARMORS, STATIONS, RECIPES, RECIPE_CATS } from './items.js';
import Abyss, { POP as APOP } from './abyss.js';
import { QUESTS, ACTS, BEACON_COST, CANOE_COST } from './quests.js';
import * as Cloud from './cloud.js';
import { Pet, PETS, PET_FOOD } from './pets.js';
import { Ev } from './events.js';
import { Sea } from './sea.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 480;
const SAVE_KEY = 'primalwild.save.v3';
const slotKey = (n) => n === 1 ? SAVE_KEY : SAVE_KEY + '.s' + n;
Cloud.setSlotKey(slotKey);
const MODEL_NAMES = ['primal-human', 'heroine-caveman', 'weapon-wood-club', 'weapon-stone-axe', 'source-spear', 'weapon-obsidian-dagger', 'weapon-hunting-bow', 'weapon-sling', 'weapon-wood-shield', 'weapon-torch',
  'wild-rabbit', 'wild-deer', 'wild-boar', 'wild-wolf', 'swamp-crocodile', 'giant-bear', 'giant-eagle', 'saber-predator'];
const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches;
// 안전 단계: 그래픽 장치가 끊긴 적이 있으면 1(가벼움) → 2(최소)로 내려서 연다. 설정에서 화질을 고르면 풀린다
const SAFE = (() => { try { const s = JSON.parse(localStorage.getItem('primalwild.safe') || '{}'); return params.has('safe') ? +params.get('safe') || 1 : s.v === 56 && Date.now() - (s.t || 0) < 7 * 864e5 ? s.lv | 0 : 0; } catch (e) { return 0; } })();
const quality = { safe: SAFE, low: coarse || params.has('low'), shadows: !params.has('low'), shadowSize: coarse ? 1024 : 2048 };
// 터치 기기 중간 단계: 지오메트리는 가볍게, 후처리(빛 번짐·햇살·플레어)는 가벼운 판으로 켠다. 프레임이 못 버티면 자동으로 끈다
quality.mid = coarse && !params.has('low') && !params.has('nopost') && Math.min(screen.width, screen.height) >= 700;
try { if (localStorage.getItem('primalwild.low') === '1') quality.low = true; } catch (e) { }
if (SAFE > 1) quality.low = true;
quality.shadows = (!quality.low || !coarse) && SAFE < 2;

// ---------- 렌더러
// 꺼져 있는(또는 닿지 않는) 점광원은 계산을 건너뛴다: 원래는 밝기 0 인 불빛도 픽셀마다 끝까지 계산한다
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(getPointLightInfo\( pointLight[\s\S]*?)(RE_Direct\([^;]*;)/, '$1if ( directLight.visible ) { $2 }');
const canvas = $('c');
// 화면 버퍼 안티앨리어싱은 후처리를 안 쓰는 PC(성능 단계)에서만 — 후처리를 쓰면 합성 한 장에 4배 버퍼를 쓰는 낭비였다
const wantAA = (() => { if (quality.low) return false; let s = {}; try { s = JSON.parse(localStorage.getItem('primalwild.settings') || '{}'); } catch (e) { } return s.post === 'off' || s.preset === 'perf'; })();
// 3D 화면 만들기: 설정을 낮춰 가며 네 번 시도하고, 브라우저가 잠시 막아 둔 상태면 풀릴 때까지 기다렸다가 저절로 다시 연다
let renderer, glWhy = '';
canvas.addEventListener('webglcontextcreationerror', (e) => { glWhy = e.statusMessage || glWhy; });
{ const base = { alpha: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false }; let gl = null;
  for (const o of [{ antialias: wantAA && !SAFE, powerPreference: 'high-performance' }, { antialias: false }, { antialias: false, powerPreference: 'low-power' }, { antialias: false, failIfMajorPerformanceCaveat: false }]) { try { gl = canvas.getContext('webgl2', { ...base, ...o }); } catch (e) { } if (gl && !gl.isContextLost()) break; gl = null; }
  if (gl) try { renderer = new THREE.WebGLRenderer({ canvas, context: gl }); } catch (e) { glWhy = String(e.message || e); }
  if (!renderer) { waitGL(); throw new Error('WebGL 대기: ' + glWhy); } }
function waitGL() {
  const b = document.querySelector('#load .box'), t0 = Date.now(); b.innerHTML = '<h1 class="disp">원시의 경계</h1><p id="gw">그래픽을 다시 준비하는 중…</p><p style="font-size:13px;opacity:.75;line-height:1.7" id="gt">준비되면 저절로 열린다. 그대로 두면 된다.</p>';
  const tick = () => { let g = null; try { const c = document.createElement('canvas'); c.addEventListener('webglcontextcreationerror', e => { glWhy = e.statusMessage || glWhy; }); g = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false }); } catch (e) { }
    if (g && !g.isContextLost()) { document.getElementById('gw').textContent = '준비됐다! 여는 중…'; setTimeout(() => location.reload(), 600); return; }
    const s = Math.round((Date.now() - t0) / 1000); document.getElementById('gw').textContent = `그래픽을 다시 준비하는 중… ${s}초`;
    if (s > 20 && !document.getElementById('gc')) { document.getElementById('gt').innerHTML = '크롬이 3D 그래픽을 꺼 둔 상태다. 바로 열려면 <b>주소창에 아래 글자를 붙여 넣고 Enter</b>를 누르면 된다. 크롬이 다시 켜지고 탭은 그대로 돌아온다.<br><button class="btn pri" id="gc" style="margin:14px 0 10px">chrome://restart 복사</button><br><span style="font-size:11px;opacity:.6" id="gy"></span>';
      document.getElementById('gc').onclick = (e) => { const ok = () => { e.target.textContent = '복사됨 — 주소창에 붙여 넣기'; }; navigator.clipboard?.writeText('chrome://restart').then(ok, () => { e.target.textContent = 'chrome://restart'; }); }; }
    const y = document.getElementById('gy'); if (y) y.textContent = glWhy.slice(0, 160); setTimeout(tick, 2500); };
  setTimeout(tick, 1500);
}
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.low ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality.shadows; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 700);
scene.add(camera); const vm = new ViewModel(camera);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------- 게임 상태
const G = window.__G = {
  scene, camera, models: {}, enemies: [], pets: [], items: [], projs: [], clock: 0, dt: 1 / 60, state: 'load', night: 0, day: 1,
  inv: {}, tools: {}, offs: {}, armors: {}, kits: {}, flags: {}, hotbar: [], armor: null, DAY, mode: { alphaHp: 1.5, enemyDmg: 1 }, phase: 0.03, slot: 1, quest: 0, stats: null, beacon: null, finale: false, won: false,
};

// ---------- 끊겨도 포기하지 않는 내려받기: 12초 동안 한 바이트도 안 오면 끊고 세 번까지 다시 받는다
async function grab(url, onProg) {
  let last; for (let t = 0; t < 3; t++) {
    const ac = new AbortController(); let tm; const kick = () => { clearTimeout(tm); tm = setTimeout(() => ac.abort(), 12000 + t * 8000); };
    try {
      kick(); const res = await fetch(url, { signal: ac.signal, cache: t ? 'reload' : 'default' }); if (!res.ok) throw new Error(url + ' ' + res.status);
      const chunks = []; let got = 0; if (res.body?.getReader) { const rd = res.body.getReader(); for (; ;) { kick(); const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; onProg?.(got); } } else { const b = new Uint8Array(await res.arrayBuffer()); chunks.push(b); got = b.length; }
      clearTimeout(tm); const raw = new Uint8Array(got); let o = 0; for (const c of chunks) { raw.set(c, o); o += c.length; } return raw;
    } catch (e) { clearTimeout(tm); last = e; await new Promise(k => setTimeout(k, 400 * (t + 1))); }
  } throw last;
}
// ---------- 모델 로딩 (바이트 단위 진행률)
async function loadModels() {
  try { setAnims(JSON.parse(new TextDecoder().decode(await grab('anims.json')))); } catch (e) { console.warn('anims', e); }
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  let done = 0, bytes = 0;
  const fill = $('lfill'), msg = $('lmsg');
  const prog = {};
  const upd = () => { const got = Object.values(prog).reduce((a, b) => a + b, 0); bytes = got; fill.style.width = Math.min(98, done / MODEL_NAMES.length * 70 + Math.min(28, got / 1.2e7 * 28)) + '%'; msg.textContent = `모델 ${done}/${MODEL_NAMES.length} · ${(got / 1048576).toFixed(1)} MB`; };
  await Promise.all(MODEL_NAMES.map(async (n) => {
    try {
      const raw = await grab(`models/${n}.txt`, got => { prog[n] = got; upd(); });
      const bin = atob(new TextDecoder().decode(raw).trim()); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const gltf = await new Promise((ok, no) => loader.parse(buf.buffer, '', ok, no));
      G.models[n] = gltf.scene; gltf.scene.userData.clips = gltf.animations || [];
    } catch (e) { console.warn('모델 로드 실패, 대체 모델 사용:', n, e); }
    done++; upd();
  }));
  fill.style.width = '100%';
  setTimeout(() => buildLODs(G.models, Object.keys(G.models).filter(k => !/^weapon|^source|primal-human|heroine/.test(k))).then(() => { G.lodV = (G.lodV || 0) + 1; }), 1500);
}

// ---------- 텍스처 (Poly Haven PBR + 하늘)
const TERRAIN_LAYERS = ['forrest_ground_01', 'forest_ground_06', 'rock_face_03', 'sand_02', 'brown_mud_03'];
async function loadImageData(url, S) {
  const bmp = await createImageBitmap(new Blob([await grab(url)], { type: 'image/webp' }));
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0, S, S); return x.getImageData(0, 0, S, S).data;
}
const slow = (p, ms = 45000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('시간 초과')), ms))]);
async function loadTextures() {
  const T = {}, S = quality.low || SAFE ? 512 : 1024; if (SAFE > 1) { G.tex = T; return; }
  const msg = $('lmsg');
  try {
    msg.textContent = '땅의 질감을 입히는 중…';
    const d = new Uint8Array(S * S * 4 * 5), n = new Uint8Array(S * S * 4 * 5);
    await Promise.all(TERRAIN_LAYERS.map(async (k, i) => {
      const [dd, nn, rr] = await Promise.all([loadImageData(`tex/${k}_d.webp`, S), loadImageData(`tex/${k}_n.webp`, S), loadImageData(`tex/${k}_r.webp`, S).catch(() => null)]);
      d.set(dd, i * S * S * 4);
      for (let p = 0; p < S * S; p++) { const o = i * S * S * 4 + p * 4; n[o] = nn[p * 4]; n[o + 1] = nn[p * 4 + 1]; n[o + 2] = nn[p * 4 + 2]; n[o + 3] = rr ? rr[p * 4 + 1] : 215; }
    }));
    const mk = (data, srgb) => { const t = new THREE.DataArrayTexture(data, S, S, 5); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    T.terrD = mk(d, true); T.terrN = mk(n, false);
    const L = new THREE.TextureLoader();
    const set = async (k, rep) => { const [dd, nn, rr] = await Promise.all(['d', 'n', 'r'].map(s => slow(L.loadAsync(`tex/${k}_${s}.webp`)))); dd.colorSpace = THREE.SRGBColorSpace; for (const t of [dd, nn, rr]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (rep) t.repeat.set(...rep); } return { d: dd, n: nn, r: rr }; };
    [T.bark, T.wood, T.stone, T.rock] = await Promise.all([set('bark_brown_01', [1, 3]), set('wood_planks'), set('stone_wall'), set('rock_face_03')]);
    T.sky = await slow(L.loadAsync('tex/sky.jpg')); T.sky.colorSpace = THREE.SRGBColorSpace; T.sky.mapping = THREE.EquirectangularReflectionMapping;
  } catch (e) { console.warn('텍스처 로드 실패 — 절차적 질감 사용', e); }
  G.tex = T;
}

// ---------- 입력
const keys = {}; const mouse = { l: false, r: false, dx: 0, dy: 0 };
let camYaw = Math.PI, camPitch = 0.28, locked = false;
const pressed = new Set();
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' || e.code === 'F3') e.preventDefault();
  if (!keys[e.code]) pressed.add(e.code);
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
let lastTouchT = 0; addEventListener('touchstart', () => { lastTouchT = performance.now(); }, { passive: true, capture: true });
canvas.addEventListener('mousedown', (e) => {
  if (G.state !== 'play' || performance.now() - lastTouchT < 900) return;   // 손가락 탭이 만든 가짜 마우스 클릭은 무시
  if (!locked && !coarse) { canvas.requestPointerLock?.()?.catch?.(() => { }); }
  if (e.button === 0) { mouse.l = true; pressed.add('Mouse0'); }
  if (e.button === 2) { mouse.r = true; pressed.add('Mouse2'); }
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (G.state !== 'play') return;
  if (locked || (mouse.r && !coarse)) { mouse.dx += e.movementX; mouse.dy += e.movementY; }
});
addEventListener('wheel', (e) => { if (G.state === 'play') pressed.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); }, { passive: true });
document.addEventListener('pointerlockchange', () => {
  const was = locked; locked = document.pointerLockElement === canvas;
  if (was && !locked && G.state === 'play' && !G.modal) openPause();
});

// 터치
const touch = { move: { x: 0, y: 0 }, id: null, ox: 0, oy: 0, look: null, lx: 0, ly: 0, sprint: false };
if (coarse) {
  const joy = $('joy');
  addEventListener('touchstart', (e) => {
    if (G.state !== 'play') return;
    for (const t of e.changedTouches) {
      if (t.target.closest('.tb,[data-hb],#mapbox,#obj,#bar')) continue;
      if (t.clientX < innerWidth * 0.45 && touch.id === null) { touch.id = t.identifier; touch.ox = t.clientX; touch.oy = t.clientY; joy.classList.remove('idle'); const jr = $('touch').getBoundingClientRect(), jh = joy.offsetWidth / 2; joy.style.left = (t.clientX - jr.left - jh) + 'px'; joy.style.top = (t.clientY - jr.top - jh) + 'px'; }
      else if (touch.look === null) { touch.look = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY; }
    }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touch.id) { const dx = t.clientX - touch.ox, dy = t.clientY - touch.oy, L = Math.min(50, Math.hypot(dx, dy)), a = Math.atan2(dy, dx); touch.move.x = Math.cos(a) * L / 50; touch.move.y = Math.sin(a) * L / 50; joy.querySelector('i').style.transform = `translate(${Math.cos(a) * L}px,${Math.sin(a) * L}px)`; }
      if (t.identifier === touch.look) { mouse.dx += (t.clientX - touch.lx) * 1.6; mouse.dy += (t.clientY - touch.ly) * 1.6; touch.lx = t.clientX; touch.ly = t.clientY; }
    }
  }, { passive: true });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === touch.id) { touch.id = null; touch.move.x = touch.move.y = 0; joy.classList.add('idle'); joy.style.left = joy.style.top = ''; joy.querySelector('i').style.transform = ''; } if (t.identifier === touch.look) touch.look = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  document.querySelectorAll('.tb').forEach(b => {
    const a = b.dataset.a;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault(); b.classList.add('down');
      if (a === 'attack') { mouse.l = true; pressed.add('Mouse0'); }
      else if (a === 'sprint') { touch.sprint = !touch.sprint; b.classList.toggle('on', touch.sprint); }
      else pressed.add({ dodge: 'KeyC', interact: 'KeyE', eat: 'KeyQ', craft: 'Tab', build: 'KeyB', jump: 'Space', pause: 'Escape', off: 'KeyG', block: 'Mouse2' }[a]);
      if (a === 'block') { if (G.buildMode) { pressed.delete('Mouse2'); pressed.add('KeyX'); } else mouse.r = true; }
    });
    b.addEventListener('touchcancel', () => { b.classList.remove('down'); if (a === 'attack') mouse.l = false; if (a === 'block') mouse.r = false; });
    b.addEventListener('touchend', (e) => { e.preventDefault(); b.classList.remove('down'); if (a === 'attack') mouse.l = false; if (a === 'block') mouse.r = false; });
  });
}

// 단축칸·미니맵·퀘스트 창: 터치든 마우스든 눌러서 쓴다
$('bar').addEventListener('click', (e) => {
  const s = e.target.closest('[data-hb]'); if (!s || G.state !== 'play' || G.modal) return;
  const v = s.dataset.hb, i = +v.slice(1);
  if (v[0] === 'b') { G.buildSlot = i; G.demoMode = false; renderHotbar(); }
  else if (v[0] === 'w') pressed.add('Digit' + (i + 1));
  else pressed.add({ r: 'KeyR', x: 'KeyX', g: 'KeyG', q: 'KeyQ', h: 'KeyH' }[v]);
});
$('mapbox').addEventListener('click', () => { if (G.state === 'play' && !G.modal) pressed.add('KeyM'); });
$('obj').addEventListener('click', () => { if (G.state === 'play' && !G.modal) pressed.add('KeyJ'); });
if (coarse) {
  document.body.classList.add('touchui');
  // 모달 오른쪽 위 닫기 (손가락용)
  const mc = document.createElement('button'); mc.id = 'mClose'; mc.textContent = '✕'; mc.setAttribute('aria-label', '닫기');
  mc.onclick = () => { if (G.modal === 'pause') { const c = $('pCont') || $('closeM'); if (c) c.click(); else closeModal(); } else { const c = $('closeM'); if (c) c.click(); else closeModal(); } };
  $('modal').append(mc);
  // 키보드 안내 글자 지우기: "(Tab)", "(E)", "닫기 (M)", "(C 구르기)" 같은 것
  const KEYS = '(?:Tab|Esc|Space|Shift|좌클릭|우클릭|[A-Z])';
  const reP = new RegExp('\\s?\\(' + KEYS + '\\)', 'g'), reC = new RegExp('\\(' + KEYS + ' ([^)]+)\\)', 'g');
  const fix = (n) => { const t = n.nodeValue; if (!t || t.indexOf('(') < 0) return; const u = t.replace(reC, '($1)').replace(reP, ''); if (u !== t) n.nodeValue = u; };
  const walk = (root) => { if (root.nodeType === 3) return fix(root); const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) fix(n); };
  new MutationObserver((ms) => { for (const mu of ms) { if (mu.type === 'characterData') fix(mu.target); else for (const n of mu.addedNodes) walk(n); } }).observe(document.body, { subtree: true, childList: true, characterData: true });
  walk(document.body);
  // 핀치 확대·길게 눌러 메뉴 막기 (iOS)
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}
// 터치 버튼 상태: 공격 버튼은 든 무기 그림, E는 쓸 것이 있으면 빛남, 구르기 테두리는 기력
const TH = { atk: null, e: null, st: -1, bm: null };
function touchHud() {
  const atk = document.querySelector('.tb.big'); if (!atk) return;
  const key = G.buildMode ? (G.demoMode ? 'demo' : 'build') : player.item;
  if (key !== TH.atk) {
    TH.atk = key; const E = EQUIP[player.item], W = E && WEAPONS[E.base];
    atk.querySelector('.wi').innerHTML = G.buildMode ? (G.demoMode ? '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20l9-9"/><path d="M11 5l5-2 5 5-2 5-3-3-3 1z"/></svg>' : '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M4 12h16"/></svg>') : (ICON[player.item] || (W && ICON[W.icon]) || ICON.fist || '');
    atk.querySelector('.l').textContent = G.buildMode ? (G.demoMode ? '철거' : '설치') : (W && W.style === 'bow' ? '쏘기' : '공격');
  }
  const ready = !!interactTarget;
  if (ready !== TH.e) { TH.e = ready; const e = document.querySelector('.tb.e'); e.classList.toggle('ready', ready); e.querySelector('.l').textContent = ready ? '사용' : '채집'; }
  const st = Math.round(G.st / G.maxSt * 40) / 40;
  if (st !== TH.st) { TH.st = st; document.querySelector('.tb.ring').style.setProperty('--p', st); }
}
// 전체 화면 + 가로 고정 (안드로이드). iOS 사파리는 '홈 화면에 추가'로 전체 화면
function goFull() {
  if (!coarse || document.fullscreenElement) return;
  const el = document.documentElement, rq = el.requestFullscreen || el.webkitRequestFullscreen;
  try { const p = rq?.call(el, { navigationUI: 'hide' }); p?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch (e) { }
}

// ---------- 초기 구성
let world, fx, builds, player = null;
function setupWorld() {
  quality.renderer = renderer; quality.high = PR().post > 1; quality.lite = PR().lite; world = new World(scene, quality, G.tex);
  G.world = world;
  world.sun.shadow.camera.layers.enable(1);
  { const p = PR(); setVertexLit(true); world.setTerrainLite?.(p.lite); world.skyBands = p.bands; for (const c of world.cullers || []) if (c.lod) { c.lodDist = p.treeLod; c.lod2Dist = p.treeFar; } TNEAR.value = p.terr; }   // 화질 프리셋의 거리값을 세상 만든 직후에도 적용
  fx = new FX(scene, $('ftl'), camera); G.fx = fx;
  builds = new Builds(G); G.builds = builds; builds.setLightCount(PR().lights);
  Ev.init(G, { toast: (...a) => toast(...a), addItem: (k, n) => addItem(k, n), renderInv: () => renderInv(), writeSave: () => writeSave(), esc, ICON, ITEMS, fx, sfx, world, builds, scene, models: G.models, Player, camera, DAY,
    player: () => player, openSheet: (html, m) => { G.modal = m || 'ev'; if (document.pointerLockElement) document.exitPointerLock(); $('sheet').innerHTML = html; $('modal').classList.remove('hide'); const c = $('closeM'); if (c) c.onclick = closeModal; } });
  Sea.init(G, { scene, fx, sfx, world, player: () => player, toast: (...a) => toast(...a), groundAt: (x, z) => builds.groundAt(x, z, 99), onWin: () => { checkQuest(); startEnding(); } });
  Abyss.init(G, { warm: (g) => warm(g), scene, world, renderer, camera, fx, low: quality.low, pixU: { value: 600 }, spawn, populate: () => populate(false), toast: (...a) => toast(...a), addItem: (k, n, s) => addItem(k, n, s), renderInv: () => renderInv(), save: () => writeSave(), costText, look: (y) => { camYaw = y; camPitch = 0.1; if (player) player.yaw = y; camPos.copy(player.pos).add(new THREE.Vector3(0, 4, 4)); },
    openSheet: (html) => { G.modal = 'ev'; if (document.pointerLockElement) document.exitPointerLock(); $('sheet').innerHTML = html; $('modal').classList.remove('hide'); $('closeM').onclick = closeModal; } });
  G.ambient = new Ambient(scene, world.time.u);
  // 바닥을 깐 곳엔 풀이 뚫고 올라오지 않게
  world.grassBlock = (x, z) => { const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); return builds.pieces.has(`c:${cx}:${cz}:0`) || builds.pieces.has(`r:${cx}:${cz}:0`); };
  { const ap = builds.addPiece.bind(builds), rp = builds.removePiece.bind(builds);
    builds.addPiece = (sp, hp) => { const r = ap(sp, hp); world.grassField?.invalidate(sp.cx * CELL + 1, sp.cz * CELL + 1); return r; };
    builds.removePiece = (sp, k) => { const r = rp(sp, k); world.grassField?.invalidate(sp.cx * CELL + 1, sp.cz * CELL + 1); return r; }; }
  // 저사양에서도 풀은 켠다 (반경을 줄여서) — 흙바닥이 휑하지 않게
  if (G.tex.sky && SAFE < 2) { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(G.tex.sky).texture; pm.dispose(); }
  // 후처리(블룸) 패스는 비용 대비 효과가 작아 끔 — 직접 렌더
}
// ---------- 후처리: 블룸 + 색보정 + 비네트
let composer = null, gradePass = null;
function setupPost() {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.45, 0.6, 0.88); composer.addPass(bloom); G.bloom = bloom;
  composer.addPass(new OutputPass());
  gradePass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, night: { value: 0 }, warm: { value: 1 }, sat: { value: 1.12 }, vig: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float night, warm, sat, vig; varying vec2 vUv;
      void main(){ vec4 c=texture2D(tDiffuse,vUv); vec3 col=c.rgb;
        float l=dot(col,vec3(0.299,0.587,0.114)); col=mix(vec3(l),col,sat - night*0.25);
        col=(col-0.5)*1.06+0.5;
        col*=mix(vec3(1.04,1.0,0.94), vec3(0.86,0.94,1.12), night);
        vec2 d=vUv-0.5; col*=1.0-vig*dot(d,d)*2.2;
        gl_FragColor=vec4(clamp(col,0.0,1.0), c.a); }` });
  composer.addPass(gradePass);
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight));
}
// ---------- 설정 (기기에 저장)
const SET = Object.assign({ preset: 'auto', res: 'auto', sharp: true, post: 'auto', shadows: true, grass: -1, fov: 62, sens: 1, vol: 1, fps: false }, (() => { try { return JSON.parse(localStorage.getItem('primalwild.settings') || '{}'); } catch (e) { return {}; } })());
// 그래픽 카드 등급 추정 (WebGL 렌더러 이름): 외장 = 최고, 내장·애플 = 균형, 휴대폰·저가 = 성능
const GPU = (() => { try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { return ''; } })();
function autoTier() {
  const g = GPU.toLowerCase();
  if (coarse || /mali|adreno|powervr|apple gpu|swiftshader|llvmpipe|software|microsoft basic/.test(g)) return 'perf';
  if (/rtx|gtx [1-9]\d{2,3}|geforce|radeon rx|radeon pro|arc a|quadro|rx \d{4}/.test(g) && !/mx\d{3}|radeon\(tm\) graphics|vega \d graphics/.test(g)) return 'high';
  return 'balanced';
}
// 프리셋별 값: 렌더 배율 상한(CSS 픽셀 대비), 화면 효과 수준, 그림자 해상도·갱신 간격, 풀 반경, 나무 단순화 거리
const PRESETS = {
  high: { pr: 1.5, post: 2, shadow: 2048, shEvery: 1, grass: 52, treeLod: 45, treeFar: 130, terr: 55, lights: 4, aa: 2, lite: false, bands: 8 },
  balanced: { pr: 1.0, post: 1, shadow: 1536, shEvery: 2, grass: 38, treeLod: 20, treeFar: 66, terr: 24, lights: 3, aa: 0, lite: true, bands: 16 },
  perf: { pr: 0.85, post: 0, shadow: 1024, shEvery: 3, grass: 24, treeLod: 17, treeFar: 50, terr: 16, lights: 2, aa: 0, lite: true, bands: 24 },
};
const TORCH_L = { x: 0, y: 0, z: 0, i: 0, d: 18, pri: 3, c: 0xff9a40 };
function PR() { if (SAFE) return PRESETS.perf; return PRESETS[SET.preset === 'auto' ? autoTier() : SET.preset] || PRESETS.balanced; }
G.PR = PR; G.GPU = GPU;
// 균형·성능 단계: 그림자 표본 5번 → 1번 (하드웨어가 4칸을 섞어 주므로 가장자리는 여전히 부드럽다). 모든 재질의 모든 픽셀에 걸리는 비용이라 효과가 크다
if (PR().lite) THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/, 'shadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );');
function saveSet() { try { localStorage.setItem('primalwild.settings', JSON.stringify(SET)); } catch (e) { } }
function applySettings() {
  setVolume(SET.vol);
  if (SET.res !== 'auto') { DR.scale = SET.res; renderer.setPixelRatio(Math.max(0.5, prCap() * SET.res)); } else { DR.scale = 1; renderer.setPixelRatio(prCap()); }
  if (SET.post === 'on') quality.noPost = false;
  const p = PR();
  try { builds.setLightCount(p.lights); } catch (e) { }   // 픽셀마다 계산하는 불빛 수 (바꿀 때 한 번만 셰이더 재컴파일)
  if (world) {
    const ss = world.sun.shadow; if (ss.mapSize.x !== p.shadow) { ss.mapSize.set(p.shadow, p.shadow); if (ss.map) { ss.map.dispose(); ss.map = null; } }
    for (const c of world.cullers || []) if (c.lod) { c.lodDist = p.treeLod; c.lod2Dist = p.treeFar; }
    TNEAR.value = p.terr; setVertexLit(true); world.setTerrainLite?.(p.lite); world.skyBands = p.bands; world.skyBand = -1;
    if (post) post.setSamples(p.aa);
  }
  const sh = SET.shadows && quality.shadows;
  if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; if (world) { world.sun.castShadow = sh; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(mt => mt.needsUpdate = true); }); } renderer.shadowMap.needsUpdate = true; }
  if (world && world.grassField) world.grassField.setR(SET.grass < 0 ? Math.min(p.grass, quality.low ? 26 : 52) : [0, 26, 52][SET.grass]);
}
G.SET = SET; G.applySettings = applySettings;
// 동적 해상도: 프레임이 밀리면 렌더 해상도를 낮추고, 여유가 생기면 되돌린다 (대형 게임의 Dynamic Resolution)
const DR = { ema: 1 / 60, scale: 1, t: 0, last: performance.now() };
function prCap() { return Math.min(devicePixelRatio, SET.res === 1 ? 2 : Math.min(PR().pr, quality.low ? (quality.mid ? 1.25 : 1) : 1.5)); }
function dynRes() {
  if (navigator.webdriver || SET.res !== 'auto') return; // 자동 테스트·해상도 고정이면 끔
  const now = performance.now(), ft = Math.min(0.2, (now - DR.last) / 1000); DR.last = now;
  if (ft > 0.15 || document.hidden || !document.hasFocus()) { DR.bad = DR.slow = 0; return; }   // 창이 가려지거나 딴 창을 보는 동안의 느린 프레임은 성능 문제가 아니다
  DR.ema += (ft - DR.ema) * 0.08; DR.t += ft;
  if (DR.t < 0.5) return; DR.t = 0;
  let s = DR.scale; const lo = coarse ? 0.6 : 0.7;
  // 50fps 아래면 0.85 까지만 살짝(선명도 보정으로 티가 안 나는 범위), 33fps 아래면 더 낮춘다. 낮춘 뒤 한동안은 올리지 않는다 (오르내리며 버퍼를 다시 만들 때의 끊김 방지)
  const floor = DR.ema > 1 / 33 ? lo : 0.85; DR.hold = Math.max(0, (DR.hold || 0) - 0.5);
  DR.bad = DR.ema > 1 / 50 && s > floor + 0.01 ? (DR.bad || 0) + 1 : 0;
  if (DR.bad >= 3) { s = Math.max(floor, s - (DR.ema > 1 / 33 ? 0.15 : 0.075)); DR.bad = 0; DR.hold = 12; } else if (DR.ema < 1 / 57 && !DR.hold && s < 1) { s = Math.min(1, s + 0.075); DR.hold = 6; }
  if (s !== DR.scale) { DR.scale = s; const pr = Math.max(0.5, prCap() * s); renderer.setPixelRatio(pr); }
  DR.slow = (s <= lo + 0.01 && DR.ema > 1 / 35) ? (DR.slow || 0) + 1 : 0;
  if (DR.slow >= 4 && !quality.noPost && SET.post === 'auto') { quality.noPost = true; DR.slow = 0; console.info('후처리 끔 (기기 성능)'); }
}
// 동물: 안개 너머는 숨기고, 가까운 것만 그림자
G.cullActors = () => cullActors();
function cullActors() {
  const far = (scene.fog ? scene.fog.far : 300) + 12, cp = camera.position;
  for (const e of G.enemies) {
    const d = Math.hypot(e.pos.x - cp.x, e.pos.z - cp.z);
    const vis = d < Math.min(far, 150) + (e.c.size || 1) * 2;
    if (e.root.visible !== vis && !e.dead) e.root.visible = vis;
    // 멀면 저폴리 모델로 (큰 짐승일수록 더 멀리까지 원본)
    const lod = vis && d > 24 + (e.c.size || 1) * 6 ? 1 : 0;
    if (!e._ms || e._msv !== G.lodV) { e._msv = G.lodV; e._lod = -1; e._ms = []; e.root.traverse(o => { const g0 = o.userData.g0 || o.geometry; if (o.isMesh && g0 && g0.userData.lod1) { o.userData.g0 = g0; e._ms.push(o); } }); }
    if (e._lod !== lod) { e._lod = lod; for (const o of e._ms) o.geometry = lod ? o.userData.g0.userData.lod1 : o.userData.g0; }
    const sh = d < 40;
    if (e._sh !== sh) { e._sh = sh; e.root.traverse(o => { if (o.isMesh) o.castShadow = sh; }); }
  }
}
let post = null;
// 성능 표시 (설정 또는 F3): FPS, 평균·최악 프레임 시간, 해상도 배율, 그리기 횟수, 화질 단계
const FPSM = { t: 0, n: 0, sum: 0, worst: 0, last: 0, el: null };
function fpsMeter() {
  const now = performance.now(), d = FPSM.last ? now - FPSM.last : 16; FPSM.last = now;
  if (!SET.fps) { if (FPSM.el) FPSM.el.style.display = 'none'; renderer.info.autoReset = true; return; }
  renderer.info.autoReset = false; const calls = renderer.info.render.calls, tris = renderer.info.render.triangles; renderer.info.reset();   // 한 프레임 전체(그림자·후처리 포함) 합계
  if (!FPSM.el) { const e = document.createElement('div'); e.id = 'fpsBox'; e.style.cssText = (coarse ? 'position:fixed;left:50%;transform:translateX(-50%);top:calc(max(8px,env(safe-area-inset-top)) + 92px);' : 'position:fixed;right:12px;bottom:12px;') + 'z-index:60;font:600 11px/1.35 ui-monospace,Menlo,monospace;color:#e8f4e0;background:rgba(10,14,10,.62);padding:5px 8px;border-radius:7px;pointer-events:none;white-space:pre;'; document.body.appendChild(e); FPSM.el = e; }
  FPSM.el.style.display = '';
  FPSM.n++; FPSM.sum += d; if (d > FPSM.worst) FPSM.worst = d;
  if (now - FPSM.t > 500) {
    const avg = FPSM.sum / FPSM.n, tier = SET.preset === 'auto' ? autoTier() : SET.preset;
    const col = avg < 18 ? '#9ef08a' : avg < 34 ? '#ffd166' : '#ff7a6a';
    FPSM.el.innerHTML = `<b style="color:${col};font-size:13px">${Math.round(1000 / avg)} FPS</b>  ${avg.toFixed(1)}ms (최악 ${FPSM.worst.toFixed(0)})\n해상도 ${Math.round(renderer.getPixelRatio() / (window.devicePixelRatio || 1) * 100)}%  그리기 ${calls}  삼각형 ${(tris / 1000).toFixed(0)}k\n${({ high: '최고', balanced: '균형', perf: '성능' })[tier] || tier}${fpMode ? ' · 1인칭' : ''}`;
    FPSM.t = now; FPSM.n = 0; FPSM.sum = 0; FPSM.worst = 0;
  }
}
function renderFrame() {
  fpsMeter();
  if (world && world.exposure) renderer.toneMappingExposure += (world.exposure - renderer.toneMappingExposure) * 0.1;
  fpHead();
  if (world) { if (!G.under) world.bakeSky(renderer); world.cull(camera); cullActors(); }
  // 그림자 지도는 매 프레임 다시 그리지 않는다 (PC 2프레임, 터치 3프레임마다) — 그림자 패스가 나무 수만 그루를 한 번 더 그리기 때문
  if (renderer.shadowMap.enabled) { G._shF = (G._shF || 0) + 1; renderer.shadowMap.needsUpdate = G._shF % (PR().shEvery * (G.under ? 2 : 1)) === 0; }   // 심연의 빛은 움직이지 않으므로 그림자를 절반만 갱신
  TNEAR.value = PR().terr * (G.under ? 0.42 : 1);
  if (G.ambient && G.player) {
    const now = performance.now(), adt = Math.min(0.1, (now - (G._ambT || now)) / 1000); G._ambT = now;
    if ((!quality.low || quality.mid) && !G.under) G.ambient.update(adt, camera, renderer, { night: G.night || 0, golden: world.skyU.golden.value, zone: zoneAt(G.player.pos.x, G.player.pos.z) });
  }
  dynRes();
  FADEK.value = fpMode ? 0.3 : 1;
  if (G.player) { camera.updateMatrixWorld(); FOCUS.value.copy(G.player.pos).setY(G.player.pos.y + 1.1).applyMatrix4(camera.matrixWorldInverse); }
  // 고화질: 햇살 줄기·빛 번짐 후처리 / 저사양: 바로 그림
  const usePost = world && (SET.post === 'on' || (SET.post === 'auto' && PR().post > 0 && (!quality.low || quality.mid) && !quality.noPost));
  if (usePost && !post) { try { post = new Post(renderer, quality.low, PR().aa); } catch (e) { quality.noPost = true; } }
  if (post && usePost) {
    if (renderer.toneMapping !== THREE.NoToneMapping) renderer.toneMapping = THREE.NoToneMapping;
    const night = G.night || 0, golden = world.skyU.golden.value;
    const moonUp = night > 0.5;
    post.render(scene, camera, {
      sunWorld: moonUp ? world.skyU.moonDir.value : world.skyU.sunDir.value,
      sunCol: moonUp ? new THREE.Color(0.35, 0.45, 0.7) : world.sun.color,
      exposure: renderer.toneMappingExposure, shaft: G.under ? 0 : moonUp ? 0.3 : (1 - night) * (0.8 + golden * 1.5), bloom: G.under ? 0.42 : 0.22 + night * 0.12, time: performance.now() / 1000,
      flare: PR().post < 2 || G.under ? 0 : moonUp ? 0 : (1 - night) * (0.55 + golden * 0.6), streak: PR().post < 2 ? 0 : 0.16 + night * 0.28, golden, night, ca: PR().post < 2 ? 0 : 0.012, lite: PR().post < 2, sharp: SET.sharp ? 0.35 + (1 - DR.scale) * 0.9 : 0,
    });
  } else {
    if (renderer.toneMapping !== THREE.ACESFilmicToneMapping) renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setRenderTarget(null); renderer.render(scene, camera);
  }
}

// ---------- 새 게임 / 이어하기
function freshStats() {
  return { got: {}, kills: {}, built: { wall: 0, floor: 0, ramp: 0, door: 0 }, builtMat: {}, placed: {}, crafted: {}, craftN: 0, deaths: 0, roof: false, shelteredBed: false, foundDen: false, foundSummit: false, foundLair: false, foundPeak: false, visited: {}, planted: 0, fuel: 0, time: 0 };
}
function resetRun() {
  Sea.reset();
  for (const e of G.enemies) e.dispose(); G.enemies = [];
  for (const p of G.pets || []) p.dispose(); G.pets = [];
  Ev.clear(); Abyss.onReset(); G.under = false;
  for (const it of G.items) scene.remove(it.mesh); G.items = [];
  for (const p of G.projs) scene.remove(p.mesh); G.projs = [];
  for (const sp of [...builds.pieces.values()]) builds.removePiece(sp);
  for (const pl of [...builds.places]) { if (pl.kind === 'beacon') { scene.remove(pl.mesh); builds.places.splice(builds.places.indexOf(pl), 1); } else builds.removePlace(pl); }
  if (player) { scene.remove(player.root); player = null; }
  fx.clear();
  if (G.canoeObj) { scene.remove(G.canoeObj); G.canoeObj = null; }
  G.beacon = null; G.canoe = false; G.finale = false; G.won = false; G.sailed = false; G.boss = null; G.alpha = null;
}
function ensurePost() {
  const on = world && (SET.post === 'on' || (SET.post === 'auto' && PR().post > 0 && (!quality.low || quality.mid) && !quality.noPost));
  if (on && !post) { try { post = new Post(renderer, quality.low, PR().aa); } catch (e) { quality.noPost = true; } } return on && post;
}
// GPU 가 앞선 일을 끝낼 때까지 기다린다 (일이 쌓여 드라이버가 멈추는 것을 막는다)
async function gpuIdle(max = 4000) {
  const gl = renderer.getContext(); if (gl.isContextLost()) throw new Error('context'); const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const t = performance.now();
  for (; ;) { await new Promise(k => setTimeout(k, 4)); if (!s || gl.isContextLost()) break; const st = gl.clientWaitSync(s, 0, 0); if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED || st === gl.WAIT_FAILED || performance.now() - t > max) break; }
  try { gl.deleteSync(s); } catch (e) { }
}
let warmRT = null;
// 재질을 몇 개씩만 컴파일하고 작은 화면에 한 번씩 그려 본다: 셰이더·텍스처·정점이 조금씩 올라가 첫 화면에서 한꺼번에 몰리지 않는다
async function warm(root, { batch = 3, onProg, draw = true } = {}) {
  const use = ensurePost(); if (use && !post.size) post.setSize(); warmRT = warmRT || new THREE.WebGLRenderTarget(32, 32, use ? { type: post.main.texture.type, format: post.main.texture.format, samples: post.main.samples } : {});
  const seen = new Set(), list = [], all = []; root.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return; all.push(o); let nw = false; for (const mt of [].concat(o.material)) { const k = mt.uuid + !!o.isInstancedMesh + !!o.isSkinnedMesh + !!o.receiveShadow; if (!seen.has(k)) { seen.add(k); nw = true; } } if (nw) list.push(o); });
  const inScene = (() => { let p = root; while (p.parent) p = p.parent; return p === scene; })(), tm = renderer.toneMapping, su = renderer.shadowMap.needsUpdate;
  for (let i = 0; i < list.length; i += batch) {
    const part = list.slice(i, i + batch); G.step = `셰이더 ${i}/${list.length} ${part.map(o => o.material.name || o.material.type || '').join(',').slice(0, 50)}`; onProg?.(i, list.length);
    const prev = renderer.getRenderTarget(); let ps = []; renderer.toneMapping = use ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; renderer.setRenderTarget(use ? warmRT : null);
    try { ps = part.map(o => renderer.compileAsync(o, camera, scene).catch(() => { })); } catch (e) { console.warn(e); } renderer.setRenderTarget(prev);
    await Promise.race([Promise.all(ps), new Promise(k => setTimeout(k, 9000))]);
    if (draw && inScene) {
      const st = []; for (const o of all) { st.push([o, o.layers.mask]); o.layers.mask = 0; }
      const par = []; for (const o of part) { o.layers.mask = 1; const c = o.isInstancedMesh ? o.count : -1, fc = o.frustumCulled; if (c >= 0) o.count = Math.min(1, o.instanceMatrix.count); o.frustumCulled = false; const vis = []; for (let p = o; p; p = p.parent) if (!p.visible) { vis.push(p); p.visible = true; } par.push([o, c, fc, vis]); }
      try { renderer.shadowMap.needsUpdate = false; if (use) { renderer.setRenderTarget(warmRT); renderer.render(scene, camera); } } catch (e) { console.warn(e); }
      for (const [o, c, fc, vis] of par) { if (c >= 0) o.count = c; o.frustumCulled = fc; for (const p of vis) p.visible = false; } for (const [o, k] of st) o.layers.mask = k; renderer.setRenderTarget(prev);
    }
    renderer.toneMapping = tm; await gpuIdle();
  }
  renderer.shadowMap.needsUpdate = su; onProg?.(list.length, list.length);
}
function startGame(charId, save) {
  G.step = '게임';
  goFull(); G.vm = vm; setTimeout(() => { setFP(fpMode, true); applySettings(); }, 0);
  setTimeout(selfCheck, 5000);
  setTimeout(() => warm(scene, { batch: 1, draw: false }).catch(() => { }), 400);
  // 동물·무기 모델과 1인칭 손 셰이더도 미리 컴파일: 처음 마주칠 때 화면이 멈칫하는 걸 막는다
  setTimeout(() => { try {
    const grp = new THREE.Group(); for (const k in G.models) { const o = G.models[k]; if (o && !o.parent) grp.add(o); }
    const vg = vm.g, vv = []; vg.traverse(o => { vv.push([o, o.visible]); o.visible = true; }); grp.add(vg);
    const back = () => { for (const c of [...grp.children]) grp.remove(c); camera.add(vg); for (const [o, v] of vv) o.visible = v; };
    warm(grp, { batch: 1, draw: false }).then(back, back);
  } catch (e) { console.warn(e); } }, 1500);   // 셰이더 미리 컴파일 (처음 보는 것 때문에 멈칫하지 않게)
  resetRun();
  G.charId = charId;
  player = new Player(scene, G.models, charId); G.player = player; player.groundFn = (x, z, y) => builds.groundAt(x, z, y);
  const C = CHARS[charId];
  G.maxHp = C.hp; G.maxSt = C.stam;
  G.hp = G.maxHp; G.st = G.maxSt; G.hunger = 85; G.warm = 100;
  G.inv = Object.fromEntries(Object.keys(ITEMS).map(k => [k, 0]));
  G.tools = { fist: true }; G.hotbar = ['fist']; G.hotIdx = 0; G.offs = {}; G.armors = {}; G.armor = null; G.kits = {}; G.flags = {}; G.regenT = 0;
  G.quest = 0; G.stats = freshStats();
  G.clock = DAY * 0.03; G.day = 1; G.lastPhase = 0.03; G.phase = 0.03;
  G.spawn = { x: 2, z: 5 }; G.bossDead = {}; G.healT = 0; G.lastHurt = -10; G.stamT = 0; G.inv.berry = 2;
  G.buildMode = false; G.buildSlot = 0; G.buildMat = 'wood'; G.nightSpawnT = 0; G.lavaT = 0;
  G.respawnT = -1; G.sleepFade = 0; G.benchEver = false; G.questDone = -1;
  builds.addPlace('fire', 0, 0, H(0, 0), { fuel: 100 });
  if (save) loadSave(save); else Ev.reset();
  player.pos.set(G.spawn.x, G.spawn.y ?? H(G.spawn.x, G.spawn.z), G.spawn.z);
  if (save && save.pos) player.pos.set(save.pos[0], save.pos[1], save.pos[2]);
  player.setWeapon(G.tools[G.weaponPref] ? G.weaponPref : 'fist'); if (G.armor) player.setArmor(G.armor);
  populate(true);
  Abyss.onLoad();
  G.state = 'play'; G.modal = null;
  for (const p of titleDisplay) p.root.visible = false;
  $('title').classList.add('hide'); $('hud').classList.remove('hide'); $('cross').classList.remove('hide');
  if (coarse) $('touch').classList.remove('hide');
  camYaw = player.yaw = Math.PI;
  renderHotbar(); renderInv(); renderQuest(); renderStats();
  if (!save) { toast('1일째 아침. 섬에 홀로 남았다.', 'big'); setTimeout(() => toast('나무와 돌을 모아 첫 도구를 만들자. 오른쪽 여정을 따라가라. (M: 지도)'), 1600); }
  else toast(`${G.day}일째. 다시 일어섰다.`, 'big');
  if (!coarse) canvas.requestPointerLock?.()?.catch?.(() => { });
}

// ---------- 저장
function writeSave() {
  if (!player || G.voyage || Cloud.cloud.gmBlock) return false;
  const d = {
    v: 3, char: G.charId, clock: G.clock, day: G.day, inv: G.inv, tools: G.tools, hotbar: G.hotbar, offs: G.offs, armors: G.armors, armor: G.armor, kits: G.kits, flags: G.flags, quest: G.quest, stats: G.stats,
    hp: G.hp, hunger: G.hunger, warm: G.warm, spawn: G.spawn, bossDead: G.bossDead, benchEver: G.benchEver, weaponPref: player.item, offhand: player.offItem,
    pos: [player.pos.x, player.pos.y, player.pos.z], builds: builds.serialize(), beacon: G.beacon ? { hp: G.beacon.hp } : null, canoe: G.canoe, won: G.won,
    pets: (G.pets || []).map(p => p.serialize()), ev: Ev.serialize(),
  };
  try { d.savedAt = Date.now(); localStorage.setItem(slotKey(G.slot), JSON.stringify(d)); Cloud.pushSoon(); return true; } catch (e) { return false; }
}
function readSave(n = G.slot) { try { const s = localStorage.getItem(slotKey(n)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function loadSave(d) {
  G.clock = d.clock; G.day = d.day; Object.assign(G.inv, d.inv); G.tools = d.tools; G.hotbar = d.hotbar; G.offs = d.offs || {}; G.armors = d.armors || {}; G.armor = d.armor; G.kits = d.kits || {}; G.flags = d.flags || {}; G.quest = d.quest;
  G.stats = Object.assign(freshStats(), d.stats); G.hp = d.hp; G.hunger = d.hunger; G.warm = d.warm; G.spawn = d.spawn; G.bossDead = d.bossDead || {}; G.benchEver = d.benchEver; G.won = d.won;
  G.weaponPref = d.weaponPref; G.lastPhase = (G.clock % DAY) / DAY;
  for (const pl of [...builds.places]) builds.removePlace(pl);
  builds.load(d.builds || {});
  if (!builds.places.some(p => p.kind === 'fire' && Math.hypot(p.x, p.z) < 3)) builds.addPlace('fire', 0, 0, H(0, 0), { fuel: 60 });
  if (d.beacon) buildBeacon(true, d.beacon.hp);
  if (d.canoe) buildCanoe();
  Ev.load(d.ev);
  for (const pd of d.pets || []) { if (!PETS[pd.kind]) continue; const [x, z] = pd.pos || [G.spawn.x, G.spawn.z]; G.pets.push(new Pet(G, pd.kind, x, z, pd)); }
  setTimeout(() => { if (d.offhand && G.offs[d.offhand]) player.setOffhand(d.offhand); }, 0);
}

// ---------- 동물 개체 수 관리
const POP = [
  { type: 'rabbit', zone: 'meadow', n: 7 }, { type: 'rabbit', zone: 'forest', n: 2 }, { type: 'rabbit', zone: 'beach', n: 3 }, { type: 'rabbit', zone: 'hills', n: 1 },
  { type: 'deer', zone: 'meadow', n: 4 }, { type: 'deer', zone: 'forest', n: 3 }, { type: 'deer', zone: 'snow', n: 2 },
  { type: 'boar', zone: 'hills', n: 3 }, { type: 'boar', zone: 'forest', n: 1 }, { type: 'boar', zone: 'meadow', n: 1 }, { type: 'boar', zone: 'canyon', n: 2 },
  { type: 'wolf', zone: 'forest', n: 4 }, { type: 'croc', zone: 'swamp', n: 4 },
  { type: 'snowwolf', zone: 'snow', n: 5 }, { type: 'ashboar', zone: 'volcano', n: 4 }, { type: 'saber', zone: 'volcano', n: 1 },
  { type: 'eagle', zone: 'hills', n: 1, minDay: 2 }, { type: 'eagle', zone: 'canyon', n: 1, minDay: 3 },
];
// 지역 보스
const BOSSES = {
  bearKing: { type: 'bear', title: '곰왕', at: () => [world.den.x, world.den.z + 3], hpMul: 1.6, scale: 1.35, drops: { claw: 1, hide: 4 } },
  crocKing: { type: 'croc', title: '악어왕', at: () => [world.lair.x, world.lair.z], hpMul: 4, scale: 1.7, drops: { scale: 2, hide: 4, fang: 3 }, tint: 0x3a5a2a },
  eagleQueen: { type: 'eagle', title: '독수리 여왕', at: () => [world.peak.x, world.peak.z], hpMul: 5, scale: 1.6, drops: { eagle_plume: 2, feather: 8 }, tint: 0xe8c070 },
};
function randomIn(zone, water) {
  const Z = ZONES[zone] || AZONES[zone];
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * Z.r, x = Z.x + Math.cos(a) * r, z = Z.z + Math.sin(a) * r, h = H(x, z);
    if (isAbyss(x) ? Math.hypot(x - AB.x, z - AB.z) > AB.R - 18 : Math.hypot(x, z) > ISLAND_R - 10) continue;
    if (water ? (h < -0.05 && h > -2.5) : h > 0.4) {
      if (player && Math.hypot(x - player.pos.x, z - player.pos.z) < 35) continue;
      return [x, z];
    }
  }
  return null;
}
function spawn(type, x, z, opts) { const e = new Enemy(G, type, x, z, opts); G.enemies.push(e); return e; }
function populate(initial) {
  for (const p of [...POP, ...APOP]) {
    if (p.under && !isAbyss(player.pos.x)) continue;   // 심연의 짐승은 내려가 있을 때만 채운다
    if (p.minDay && G.day < p.minDay) continue;
    const have = G.enemies.filter(e => e.type === p.type && e.zoneTag === p.zone && !e.dead).length;
    const want = p.type === 'wolf' ? Math.min(p.n, 1 + Math.floor(G.day / 2)) : p.n;
    for (let i = have; i < want; i++) {
      const pt = randomIn(p.zone, p.type === 'croc' || p.type === 'palecroc'); if (!pt) continue;
      const e = spawn(p.type, pt[0], pt[1]); e.zoneTag = p.zone;
    }
  }
  for (const id in BOSSES) {
    const B = BOSSES[id];
    if (G.enemies.some(e => e.bossId === id && !e.dead)) continue;
    if (G.bossDead[id] !== undefined && G.day < G.bossDead[id] + 4) continue;
    const [x, z] = B.at();
    const e = spawn(B.type, x, z, { alpha: true, title: B.title, bossId: id, hpMul: B.hpMul / 1.5, scale: B.scale, tint: B.tint });
    e.home.set(x, 0, z); e.zoneTag = 'boss';
  }
}

// ---------- 공포 반경(불빛, 횃불)
G.fearSources = () => {
  const f = builds.fears();
  if (player && player.offhand === 'torch' && G.respawnT < 0) f.push({ x: player.pos.x, z: player.pos.z, R: 4.5, torch: true });
  if (G.beacon && G.beacon.lit && !G.finale) f.push({ x: G.beacon.x, z: G.beacon.z, R: 10 });
  return f;
};
G.playerSafe = () => { if (!player) return null; for (const f of G.fearSources()) if (Math.hypot(player.pos.x - f.x, player.pos.z - f.z) < f.R) return f; return null; };
G.playerAlive = () => G.respawnT < 0 && player && G.state === 'play';

// ---------- 피해 처리
G.hurtPlayer = (dmg, from, knock = 1, src) => {
  if (!G.playerAlive() || G.sleepFade > 0) return;
  if (player.dodgeT >= 0.04 && player.dodgeT < 0.38) { floatAt(player, '회피!', 'res'); return; }
  if (G.invuln > 0) return;
  if (from && builds.lineBlocked(from.x, from.z, player.pos.x, player.pos.z, player.pos.y)) return;
  if (coarse) try { navigator.vibrate?.(Math.min(80, 20 + dmg)); } catch (e) { }
  let d = dmg;
  if (G.armor) d *= 1 - ARMORS[G.armor].def;
  let blocked = false;
  if (player.blocking && from) {
    const a = Math.atan2(from.x - player.pos.x, from.z - player.pos.z);
    if (Math.abs(angDiff(player.yaw, a)) < 1.0 && G.st > 0) { d *= 1 - (OFFHANDS[player.offItem]?.block || 0.8); G.st = Math.max(0, G.st - 14); G.stamT = 0.8; blocked = true; sfx.stone(); fx.burst(player.pos.x + Math.sin(player.yaw) * 0.6, player.pos.y + 1.2, player.pos.z + Math.cos(player.yaw) * 0.6, 8, 'spark'); if (G.st <= 0) { toast('방패가 밀렸다!', 'warn'); player.blocking = false; } }
  }
  d = Math.round(d);
  G.hp -= d; G.lastHurt = G.clock; G.invuln = 0.35;
  if (!blocked) { player.hurtT = 0; sfx.hurt(); $('hit').style.opacity = 1; setTimeout(() => $('hit').style.opacity = 0, 90); G.shake(Math.min(0.5, d / 40)); vm.hurt(Math.min(1, d / 25)); }
  fx.burst(player.pos.x, player.pos.y + 1.2, player.pos.z, blocked ? 2 : 6, 'blood');
  floatAt(player, '-' + d, 'ph');
  if (from && knock) { const v = new THREE.Vector3(player.pos.x - from.x, 0, player.pos.z - from.z).normalize().multiplyScalar(knock * (blocked ? 3 : 6)); player.vel.add(v); }
  if (G.hp <= 0) killPlayer(src ? src.name : '');
};
function killPlayer(by) {
  G.hp = 0; G.respawnT = 3.2; player.deadT = 0; sfx.death(); G.stats.deaths++;
  // 자원 절반을 잃는다 (도구는 유지)
  const lost = [];
  for (const k of ['wood', 'stone', 'fiber', 'berry', 'meat', 'cooked', 'hide', 'fang', 'herb', 'obsidian', 'clay', 'coal', 'copper_ore', 'tin_ore', 'iron_ore', 'mushroom', 'feather', 'bone', 'plank', 'rope']) { const n = Math.floor(G.inv[k] / 2); if (n > 0) { G.inv[k] -= n; lost.push(`${ITEMS[k]} ${n}`); } }
  toast(`쓰러졌다${by ? ' — ' + by : ''}`, 'big warn');
  if (lost.length) setTimeout(() => toast('잃어버린 것: ' + lost.slice(0, 5).join(', '), 'warn'), 900);
  renderInv();
}
function respawn() {
  const bed = builds.places.find(p => p.kind === 'bed');
  const sp = bed ? { x: bed.x, z: bed.z } : G.spawn;
  player.pos.set(sp.x, bed ? bed.y + 0.6 : builds.groundAt(sp.x, sp.z, H(sp.x, sp.z) + 1), sp.z);
  player.vel.set(0, 0, 0); player.vy = 0;
  G.hp = G.maxHp * 0.6; G.hunger = Math.max(G.hunger, 45); G.warm = Math.max(G.warm, 70); G.st = G.maxSt;
  G.respawnT = -1; player.deadT = -1; G.invuln = 3;
  toast(bed ? '침대에서 깨어났다' : '캠프에서 깨어났다');
  for (const e of G.enemies) if (e.aggro && !e.raider) { e.aggro = false; e.state = 'wander'; if (e.isBoss) e.hp = e.maxHp; }
}
G.onEnemyKilled = (e) => {
  sfx.heavy();
  G.stats.kills[e.type] = (G.stats.kills[e.type] || 0) + 1;
  if (e.bossId) { G.stats.kills[e.bossId] = (G.stats.kills[e.bossId] || 0) + 1; G.bossDead[e.bossId] = G.day; toast(`${e.name}이(가) 쓰러졌다!`, 'big good'); sfx.level(); }
  Abyss.onKill(e);
  if (e === G.alpha) { victory('alpha'); }
  // 전리품
  const drops = e.bossId ? Object.assign({}, e.c.drops, BOSSES[e.bossId]?.drops) : e.c.drops || {};
  let i = 0;
  for (const k in drops) {
    let n = drops[k]; if (e.alpha && !e.bossId) n *= 2;
    if (k === 'hide' && player.item === 'obsidian_dagger') n += 1;
    for (let j = 0; j < n; j++) dropItem(k, e.pos.x + Math.cos(i * 1.3) * 0.8, e.pos.z + Math.sin(i * 1.3) * 0.8, i++);
  }
  if (G.boss === e) G.boss = null;
};
G.bossAlert = (e) => { if (!G.boss || G.boss.dead) { G.boss = e; toast(`${e.name}이(가) 다가온다!`, 'warn'); sfx.roar(); } };
G.onPieceHit = (sp) => { if (Math.random() < 0.3) sfx.chop(); };
G.onPieceBroken = (sp) => { toast(`${PIECES[sp.kind].name}이(가) 부서졌다!`, 'warn'); sfx.heavy(); };
G.damageBeacon = (d) => {
  const b = G.beacon; if (!b || b.hp <= 0) return;
  b.hp -= d; fx.burst(b.x, b.y + 2, b.z, 6, 'wood'); if (Math.random() < 0.4) sfx.chop();
  if (b.hp <= 0) beaconDestroyed();
};
let shakeAmt = 0; G.shake = (a) => { shakeAmt = Math.max(shakeAmt, a); };
function floatAt(obj, text, cls) { const p = obj.pos; fx.floatText(p.x, p.y + (obj.c?.size ? Math.min(3, obj.c.size) * 0.7 : 2.1) + (obj.alt || 0), p.z, text, cls); }
G.floatAt = floatAt;

// ---------- 아이템 떨굼
const itemGeo = {
  meat: new THREE.SphereGeometry(0.22, 8, 6), hide: new THREE.BoxGeometry(0.55, 0.06, 0.45), fang: new THREE.ConeGeometry(0.08, 0.35, 6), claw: new THREE.ConeGeometry(0.12, 0.5, 6),
};
const itemMat = {
  meat: new THREE.MeshStandardMaterial({ color: 0xc8505a, roughness: 0.6, emissive: 0x401010 }), hide: new THREE.MeshStandardMaterial({ color: 0xa8743f, roughness: 1, emissive: 0x201008 }),
  fang: new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.4, emissive: 0x303020 }), claw: new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0x806020 }),
};
const _gm = {};
function genericMat(k) { return _gm[k] || (_gm[k] = new THREE.MeshStandardMaterial({ color: { bone: 0xeee4cc, feather: 0xf0e8d8, scale: 0x4a8a4a, glow_silk: 0x60ffc0, lumen: 0xffe060, moon_ore: 0xd8e8ff, abyss_heart: 0x30d8ff, eagle_plume: 0xe8b040, saber_fang: 0xfff4d8 }[k] || 0xd0c0a0, emissive: 0x302010, roughness: 0.5 })); }
function dropItem(k, x, z, i) {
  const mesh = new THREE.Mesh(itemGeo[k] || itemGeo.fang, itemMat[k] || genericMat(k)); mesh.castShadow = true;
  const y = builds.groundAt(x, z, H(x, z) + 3);
  mesh.position.set(x, y + 0.4, z); scene.add(mesh);
  G.items.push({ k, mesh, x, z, y, t: 0, vy: 3 + Math.random() * 2, delay: i * 0.05 });
}
function updateItems(dt) {
  const P = player.pos;
  for (let i = G.items.length - 1; i >= 0; i--) {
    const it = G.items[i]; it.t += dt;
    const d = Math.hypot(P.x - it.mesh.position.x, P.z - it.mesh.position.z);
    if (it.t > 0.6 && d < 3.5 && G.playerAlive()) { it.mesh.position.lerp(new THREE.Vector3(P.x, P.y + 1, P.z), Math.min(1, dt * 10)); }
    else { it.mesh.position.y = it.y + 0.35 + Math.sin(it.t * 3) * 0.1; }
    it.mesh.rotation.y += dt * 2;
    if ((it.t > 0.6 && d < 0.9) || it.t > 120) {
      scene.remove(it.mesh); G.items.splice(i, 1);
      if (it.t <= 120) { addItem(it.k, 1); sfx.pick(); }
    }
  }
}
function addItem(k, n, silent) {
  G.inv[k] = (G.inv[k] || 0) + n;
  G.stats.got[k] = (G.stats.got[k] || 0) + n;
  if (!silent) { fx.floatText(player.pos.x, player.pos.y + 2.2, player.pos.z, `+${n} ${ITEMS[k]}`, 'res'); popInv(k); }
  renderInv();
}

// ---------- 투사체
const arrowGeo = (() => { const g = new THREE.CylinderGeometry(0.015, 0.015, 0.8, 4); g.rotateX(Math.PI / 2); return g; })();
const arrowMat = new THREE.MeshStandardMaterial({ color: 0xd8c090 });
const pebbleGeo = new THREE.DodecahedronGeometry(0.09, 0); const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x8a857c });
function aimPoint() {
  const ray = new THREE.Raycaster(); ray.setFromCamera({ x: 0, y: 0 }, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  // 적 우선
  let best = 80;
  for (const e of G.enemies) {
    if (!e.canBeHit()) continue;
    const c = new THREE.Vector3(e.pos.x, e.pos.y + Math.min(e.c.size, 2.4) * 0.4, e.pos.z);
    const t = c.clone().sub(o).dot(d); if (t < 2 || t > best) continue;
    const q = o.clone().addScaledVector(d, t); if (q.distanceTo(c) < e.r + 0.3) best = t;
  }
  for (let t = 3; t < best; t += 0.5) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < H(x, z)) { best = t; break; } }
  return o.clone().addScaledVector(d, best);
}
const AMMO_MUL = { arrow: 1, bronze_arrow: 1.4, iron_arrow: 2, moon_arrow: 2.7 };
function bestArrow() { return ['moon_arrow', 'iron_arrow', 'bronze_arrow', 'arrow'].find(k => G.inv[k] > 0); }
function fireProjectile(kind, power) {
  const W = WEAPONS[player.weapon];
  const from = new THREE.Vector3(player.pos.x, player.pos.y + 1.5, player.pos.z);
  const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw)).multiplyScalar(-0.25);
  from.add(right);
  const target = aimPoint();
  const dir = target.clone().sub(from).normalize();
  const sp = kind !== 'stone' ? (player.item === 'moon_bow' ? 52 : player.item === 'longbow' ? 44 : 32) + 34 * power : 24 + 14 * power;
  const mesh = new THREE.Mesh(kind !== 'stone' ? arrowGeo : pebbleGeo, kind !== 'stone' ? arrowMat : pebbleMat);
  mesh.position.copy(from); scene.add(mesh);
  const base = EQUIP[player.item].dmg * (kind === 'stone' ? 1 : AMMO_MUL[kind] || 1);
  const dmg = base * (kind === 'stone' ? 0.5 + 0.5 * power : 0.3 + 0.7 * power) * (CHARS[G.charId].ranged || 1);
  G.projs.push({ kind, mesh, pos: from, vel: dir.multiplyScalar(sp), dmg, t: 0, stuck: false });
}
function updateProjs(dt) {
  for (let i = G.projs.length - 1; i >= 0; i--) {
    const p = G.projs[i]; p.t += dt;
    if (p.stuck) { if (p.t > 8) { scene.remove(p.mesh); G.projs.splice(i, 1); } continue; }
    const prev = p.pos.clone();
    p.vel.y -= (p.kind !== 'stone' ? 7 : 12) * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    p.mesh.lookAt(p.pos.clone().add(p.vel));
    let hit = null;
    const seg = p.pos.clone().sub(prev), L = seg.length(); seg.normalize();
    for (const e of G.enemies) {
      if (!e.canBeHit()) continue;
      const c = new THREE.Vector3(e.pos.x, e.pos.y + Math.min(e.c.size, 2.4) * 0.4 + (e.c.fly ? 0 : 0), e.pos.z);
      const t = clamp(c.clone().sub(prev).dot(seg), 0, L);
      if (prev.clone().addScaledVector(seg, t).distanceTo(c) < e.r + 0.25) { hit = e; break; }
    }
    if (hit) {
      const back = Math.abs(angDiff(hit.yaw, Math.atan2(p.vel.x, p.vel.z))) < 1.0 && !hit.aggro;
      const dmg = hit.damage(p.dmg * (back ? 1.5 : 1), player.pos, p.kind === 'stone' ? 0.6 : 0.3);
      if (p.kind === 'stone' && !hit.c.boss) hit.stun = Math.max(hit.stun, 0.5);
      fx.burst(p.pos.x, p.pos.y, p.pos.z, 6, 'blood'); sfx.hit();
      floatAt(hit, dmg + (back ? ' 기습!' : ''), back ? 'crit' : '');
      scene.remove(p.mesh); G.projs.splice(i, 1); continue;
    }
    const gy = builds.groundAt(p.pos.x, p.pos.z, p.pos.y);
    const wall = builds.collide({ x: p.pos.x, z: p.pos.z }, 0.05, p.pos.y, 0.1, true);
    if (p.pos.y < gy || wall || p.t > 5) {
      if (p.kind !== 'stone' && p.pos.y < gy + 0.5) { p.stuck = true; p.t = 0; fx.burst(p.pos.x, gy + 0.1, p.pos.z, 3, 'dust'); }
      else { scene.remove(p.mesh); G.projs.splice(i, 1); }
    }
  }
}

// ---------- 근접 공격
function meleeHit() {
  const W = WEAPONS[player.weapon], C = CHARS[G.charId];
  let any = false;
  for (const e of G.enemies) {
    if (!e.canBeHit()) continue;
    const dx = e.pos.x - player.pos.x, dz = e.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > W.range + e.r + (e.isBoss ? 0.4 : 0)) continue;
    if (Math.abs(e.pos.y - player.pos.y) > 2.6 + (e.c.fly ? 1 : 0)) continue;
    if (builds.lineBlocked(player.pos.x, player.pos.z, e.pos.x, e.pos.z, player.pos.y)) continue;
    const a = Math.atan2(dx, dz);
    if (Math.abs(angDiff(player.yaw, a)) > W.arc / 2 + Math.atan2(e.r, Math.max(d, 0.1)) && d > e.r + 0.4) continue;
    const back = Math.abs(angDiff(e.yaw, a)) < 0.9 && (!e.aggro || e.state === 'wander' || e.vulnerable > 0);
    let dmg = EQUIP[player.item].dmg * C.dmg * (back ? (W.backstab || 1.4) : 1);
    const done = e.damage(dmg, player.pos, W.knock);
    any = true;
    fx.burst(e.pos.x, e.pos.y + Math.min(e.c.size, 2) * 0.5, e.pos.z, 8, 'blood');
    floatAt(e, done + (back ? ' 기습!' : e.vulnerable > 0 ? ' 약점!' : ''), back || e.vulnerable > 0 ? 'crit' : '');
  }
  // 벽 조각을 실수로 치지 않는다 (철거는 건축 모드에서)
  if (any) { sfx.hit(); G.shake(fpMode ? 0.07 : 0.12); G.hitStop = 0.045; vm.impact(1); } else sfx.swing();
}

// ---------- 채집 / 상호작용
// 채집량과 도구 등급 제한
const ORE = { copper: 'copper_ore', tin: 'tin_ore', coal: 'coal', iron: 'iron_ore', moon: 'moon_ore', lumen: 'lumen' };
const TIER_NAME = ['', '돌 곡괭이', '청동 곡괭이', '철 곡괭이'];
function gatherYield(n) {
  const E = EQUIP[player.item] || EQUIP.fist, mine = E.mine || 0, chop = E.chop || 1;
  switch (n.type) {
    case 'tree': return { wood: chop };
    case 'stone': return { stone: Math.max(player.item === 'club' ? 2 : 1, 1 + mine) };
    case 'obsidian': return mine >= 2 ? { obsidian: 1 + (mine >= 3 ? 1 : 0) } : null;
    case 'fiber': return { fiber: player.item === 'obsidian_dagger' || E.base === 'sword' ? 3 : 2 };
    case 'berry': return { berry: 3 };
    case 'herb': return { herb: 2 };
    case 'clay': return { clay: 2 };
    case 'mushroom': return { mushroom: 2 };
    case 'nest': return { feather: 3 };
    case 'glowcap': return { glowcap: 2 };
    case 'glowmoss': return { glow_silk: 1 + (E.base === 'sword' || E.base === 'dagger' ? 1 : 0) };
    default: if (ORE[n.type]) return mine >= n.tier ? { [ORE[n.type]]: 1 + (mine - n.tier >= 1 ? 1 : 0) } : null;
  }
}
const NODE_NAME = { tree: '나무 베기', stone: '돌 줍기', obsidian: '흑요석 캐기', fiber: '섬유 뜯기', berry: '열매 따기', herb: '약초 캐기', clay: '점토 파기', mushroom: '버섯 따기', nest: '둥지 뒤지기', copper: '구리 캐기', tin: '주석 캐기', coal: '석탄 캐기', iron: '철광석 캐기', moon: '달은 캐기', lumen: '빛수정 캐기', glowcap: '빛버섯 따기', glowmoss: '빛이끼 걷기' };
let interactTarget = null;
function findInteract() {
  const P = player.pos;
  { const ev = Abyss.interact(P) || (G.under ? null : Ev.interact(P)); if (ev) return ev; }
  const B = G.beacon;
  if (B && Math.hypot(P.x - B.x, P.z - B.z) < 5) {
    if (B.hp <= 0) return { kind: 'beaconRebuild', label: '봉화대 다시 세우기 (나무10·돌8)' };
    if (!B.lit && !G.won) return { kind: 'beaconLight', label: G.night > 0.4 || G.phase > 0.58 ? '봉화 밝히기 — 마지막 밤이 시작된다' : '봉화 밝히기 (해가 진 뒤에)' };
    if (B.hp < B.maxHp) return { kind: 'beaconRepair', label: '봉화대 보수 (나무 2)' };
  }
  if (!B && Math.hypot(P.x - world.summit.x, P.z - world.summit.z) < 6) return { kind: 'beaconBuild', label: '봉화대 세우기 (' + costText(BEACON_COST) + ')' };
  if (Math.hypot(P.x - world.dock.x, P.z - (world.dock.z + 4)) < 7) {
    if (!G.canoe) return { kind: 'canoeBuild', label: '큰 카누 짓기 (' + costText(CANOE_COST) + ')' };
    if (G.won && !G.voyage) return { kind: 'sail', label: '카누에 올라 바다로 — 귀환' };
    return { kind: 'canoeWait', label: '카누가 기다린다. 봉화를 올리고 마지막 밤을 넘겨라' };
  }
  { let bp = null, bd = 2.4; for (const p of G.pets) { if (p.mode === 'away') continue; const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z); if (d < bd) { bd = d; bp = p; } }
    if (bp) return { kind: 'pet', pet: bp, label: `${bp.petName} 돌보기 · ${bp.status()}${bp.bagN ? ' · 가방 ' + bp.bagN : ''}` }; }
  for (const st of ['furnace', 'pot', 'tanner', 'anvil']) { const pl = builds.nearest(st, P.x, P.z, 2.6); if (pl) return { kind: 'station', st, label: `${STATIONS[st]} 사용` }; }
  const chest = builds.nearest('chest', P.x, P.z, 2.4); if (chest) return { kind: 'chest', pl: chest, label: '상자 열기' };
  const farm = builds.nearest('farm', P.x, P.z, 2.4);
  if (farm) { if (farm.grow < 0) return { kind: 'plant', pl: farm, label: G.inv.seed > 0 ? '밀 씨앗 심기' : '밀 씨앗이 없다 (풀숲에서 가끔 나온다)' }; if (farm.grow >= 1) return { kind: 'harvest', pl: farm, label: '밀 수확' }; return { kind: 'none', label: `자라는 중 ${Math.round(farm.grow * 100)}%` }; }
  const totem = builds.nearest('totem', P.x, P.z, 2.4); if (totem) return { kind: 'totem', pl: totem, label: '토템으로 이동' };
  const bed = builds.nearest('bed', P.x, P.z, 2.6); if (bed) return { kind: 'bed', pl: bed, label: G.phase > 0.6 || G.phase < 0.02 ? '잠자기 (밤 넘기기)' : '부활 지점으로 정하기' };
  const fire = builds.nearest('fire', P.x, P.z, 2.4); if (fire) return { kind: 'fire', pl: fire, label: `장작 넣기 (나무 1 → 불씨 +25) · 불씨 ${Math.round(fire.fuel)}` };
  const node = world.nearestNode(P.x, P.z, 2.4);
  if (node) {
    const y = gatherYield(node);
    if (!y) return { kind: 'locked', label: `${TIER_NAME[node.tier] || '곡괭이'} 이상이 필요하다 (손에 들기)` };
    const k = Object.keys(y)[0];
    return { kind: 'node', node, label: `${NODE_NAME[node.type]} (+${y[k]} ${ITEMS[k]})` };
  }
  const bench = builds.nearest('bench', P.x, P.z, 2.6); if (bench) return { kind: 'station', st: 'bench', label: '작업대 사용' };
  // 손상된 벽 보수
  const hit = builds.aimHit(camera, 9);
  if (hit && hit.piece && hit.piece.hp < hit.piece.maxHp && hit.p.distanceTo(P) < 4.5) return { kind: 'repair', piece: hit.piece, label: `보수하기 (${ITEMS[hit.piece.mat] || '나무'} 1) · ${Math.round(hit.piece.hp)}/${hit.piece.maxHp}` };
  return null;
}
function interact() {
  const it = interactTarget; if (!it) return;
  switch (it.kind) {
    case 'node': {
      const ty = it.node.type; player.gatherT = 0; G.gatherNode = it.node;
      player.gatherKind = ty === 'tree' ? 'chop' : /stone|rock|ore|copper|tin|iron|coal|obsidian|clay|moon|lumen/.test(ty) ? 'dig' : 'pickup';
      player.gatherDur = player.gatherKind === 'chop' ? 0.75 : player.gatherKind === 'dig' ? 0.8 : 0.6; break; }
    case 'locked': toast(it.label, 'warn'); break;
    case 'none': break;
    case 'station': openCraft(it.st); break;
    case 'chest': openChest(it.pl); break;
    case 'pet': openPet(it.pet); break;
    case 'ev': it.act(); renderInv(); break;
    case 'plant': if (G.inv.seed > 0) { G.inv.seed--; it.pl.grow = 0; G.stats.planted++; sfx.pick(); toast('씨앗을 심었다. 하루 반이면 여문다.'); renderInv(); } break;
    case 'harvest': it.pl.grow = -1; it.pl.crop.visible = false; addItem('wheat', 4); addItem('seed', 2); sfx.pick(); break;
    case 'totem': openTotems(it.pl); break;
    case 'canoeBuild': if (!builds.canAfford(CANOE_COST)) { toast('재료 부족: ' + costText(CANOE_COST), 'warn'); break; } builds.pay(CANOE_COST); buildCanoe(); G.canoe = true; sfx.level(); toast('큰 카누가 완성됐다! 이제 봉화를 올릴 차례다.', 'big good'); renderInv(); writeSave(); break;
    case 'canoeWait': toast(it.label); break;
    case 'sail': Sea.start(); break;
    case 'fire': if (G.inv.wood > 0) { G.inv.wood--; G.stats.fuel++; it.pl.fuel = Math.min(100, it.pl.fuel + 25); sfx.fire(); fx.burst(it.pl.x, it.pl.y + 0.5, it.pl.z, 10, 'spark'); renderInv(); } else toast('나무가 없다', 'warn'); break;
    case 'bench': openCraft(); break;
    case 'bed': trySleep(it.pl); break;
    case 'repair': {
      const k = it.piece.mat;
      if (G.inv[k] > 0) { G.inv[k]--; builds.repair(it.piece); sfx.chop(); renderInv(); } else toast(`${ITEMS[k]}이(가) 없다`, 'warn');
      break;
    }
    case 'beaconBuild': {
      if (!builds.canAfford(BEACON_COST)) { toast('재료가 부족하다: ' + costText(BEACON_COST), 'warn'); break; }
      builds.pay(BEACON_COST); buildBeacon(false); renderInv(); sfx.level(); toast('봉화대가 섰다. 해가 지면 불을 올려라.', 'big good');
      break;
    }
    case 'beaconRebuild': {
      const c = { wood: 10, stone: 8 }; if (!builds.canAfford(c)) { toast('재료가 부족하다: ' + costText(c), 'warn'); break; }
      builds.pay(c); G.beacon.hp = G.beacon.maxHp; G.beacon.setState(); renderInv(); toast('봉화대를 다시 세웠다');
      break;
    }
    case 'beaconRepair': if (G.inv.wood >= 2) { G.inv.wood -= 2; G.beacon.hp = Math.min(G.beacon.maxHp, G.beacon.hp + 120); sfx.chop(); renderInv(); } else toast('나무가 부족하다', 'warn'); break;
    case 'beaconLight': {
      if (!(G.night > 0.4 || G.phase > 0.58)) { toast('봉화는 해가 진 뒤에 올려야 바다 건너까지 보인다', 'warn'); break; }
      startFinale(); break;
    }
  }
}
function finishGather() {
  const n = G.gatherNode; G.gatherNode = null;
  if (!n || n.charges <= 0) return;
  const y = gatherYield(n); if (!y) return;
  Ev.onGather(n, y);
  world.harvest(n);
  for (const k in y) addItem(k, y[k]);
  if (n.type === 'fiber' && Math.random() < 0.3) addItem('seed', 1);
  const kind = { tree: 'wood', fiber: 'leaf', berry: 'berry', herb: 'leaf', mushroom: 'berry', nest: 'wood', clay: 'dust', glowcap: 'heal', glowmoss: 'heal' }[n.type] || 'stone';
  fx.burst(n.x, n.y + (n.type === 'tree' ? 1.5 : 0.5), n.z, 10, kind);
  (n.type === 'tree' ? sfx.chop : ORE[n.type] || n.type === 'stone' || n.type === 'obsidian' ? sfx.stone : sfx.pick)();
  if (n.type === 'tree') G.shakeTree = { n, t: 0 };
  if (n.type === 'tree' && n.charges <= 0) { toast('나무가 쓰러졌다'); fx.burst(n.x, n.y + 3, n.z, 30, 'leaf'); }
}
function trySleep(bed) {
  G.spawn = { x: bed.x, z: bed.z, y: bed.y + 0.6 };
  const night = G.phase > 0.6 || G.phase < 0.02;
  if (!night) { toast('부활 지점을 정했다. 잠은 해가 진 뒤에.', 'good'); writeSave(); return; }
  const sh = builds.shelterInfo(bed.x, bed.z, bed.y);
  if (!sh.ok) { toast(sh.why === 'roof' ? '침대가 있는 방 어딘가에 지붕(위층 바닥)이 비어 있다' : '방이 밖으로 뚫려 있다 — 벽이나 문으로 사방을 막아야 잘 수 있다', 'warn'); return; }
  // 지붕과 벽으로 막힌 방 안의 침대이므로 밖의 맹수는 상관없다
  if (G.finale) { toast('봉화를 지켜야 한다!', 'warn'); return; }
  G.sleepFade = 0.001; G.state = 'sleep';
}

// ---------- 큰 카누
function buildCanoe() {
  const d = world.dock, g = new THREE.Group(); g.position.set(d.x + 4.5, 0.15, d.z + 4);
  const wood = new THREE.MeshStandardMaterial({ map: builds.tex.plank, roughness: 0.8, side: THREE.DoubleSide });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), wood); hull.scale.set(1.15, 0.9, 5.2); hull.position.y = 0.55; g.add(hull);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 6, 24), builds.mats.log); rim.rotation.x = Math.PI / 2; rim.scale.set(1.15, 5.2, 1); rim.position.y = 0.55; g.add(rim);
  for (let i = -2; i <= 2; i++) { const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.3), builds.mats.log); seat.position.set(0, 0.35, i * 1.6); g.add(seat); }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 6), builds.mats.log); mast.position.y = 3; g.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.6, 4, 4), new THREE.MeshStandardMaterial({ color: 0xd8c098, side: THREE.DoubleSide, roughness: 1 })); sail.position.set(0, 3.6, 0.4); sail.rotation.y = Math.PI / 2; g.add(sail);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g); G.canoeObj = g; G.canoe = true;
}
// ---------- 상자
function openChest(pl) {
  G.modal = 'chest'; if (document.pointerLockElement) document.exitPointerLock();
  const render = () => {
    const row = (k, n, side) => `<button class="it" style="border:0;cursor:pointer" data-k="${k}" data-s="${side}">${ICON[k] || ''}${esc(ITEMS[k])} <b>${n}</b></button>`;
    const mine = Object.keys(G.inv).filter(k => G.inv[k] > 0).map(k => row(k, G.inv[k], 'in')).join('') || '<span class="sub">빈손</span>';
    const box = Object.keys(pl.store).filter(k => pl.store[k] > 0).map(k => row(k, pl.store[k], 'out')).join('') || '<span class="sub">비어 있다</span>';
    $('sheet').innerHTML = `<h2 class="disp">나무 상자</h2><p class="sub">상자에 둔 것은 쓰러져도 잃지 않는다. 누르면 전부 옮긴다.</p>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px"><div><p class="lbl">가방 → 상자</p><div style="display:flex;flex-wrap:wrap;gap:5px">${mine}</div></div><div><p class="lbl">상자 → 가방</p><div style="display:flex;flex-wrap:wrap;gap:5px">${box}</div></div></div>
      <div class="row"><button class="btn" id="chAll">자원 전부 넣기</button><button class="btn pri" id="closeM">닫기</button></div>`;
    $('sheet').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; if (b.dataset.s === 'in') { pl.store[k] = (pl.store[k] || 0) + G.inv[k]; G.inv[k] = 0; } else { G.inv[k] = (G.inv[k] || 0) + pl.store[k]; pl.store[k] = 0; } render(); renderInv(); });
    $('chAll').onclick = () => { for (const k of ['wood', 'stone', 'fiber', 'clay', 'coal', 'copper_ore', 'tin_ore', 'iron_ore', 'hide', 'fang', 'bone', 'feather', 'plank', 'brick', 'obsidian', 'copper_ingot', 'tin_ingot', 'bronze_ingot', 'iron_ingot', 'leather']) if (G.inv[k] > 0) { pl.store[k] = (pl.store[k] || 0) + G.inv[k]; G.inv[k] = 0; } render(); renderInv(); };
    $('closeM').onclick = closeModal;
  };
  render(); $('modal').classList.remove('hide');
}
// ---------- 토템 순간 이동
function openTotems(from) {
  const list = builds.places.filter(p => p.kind === 'totem' && p !== from);
  if (!list.length) { toast('다른 토템이 없다. 토템을 하나 더 세워라.', 'warn'); return; }
  if (G.enemies.some(e => !e.dead && e.aggro && !e.c.passive && Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 20)) { toast('맹수가 쫓아오는 중에는 혼이 흩어진다', 'warn'); return; }
  G.modal = 'totem'; if (document.pointerLockElement) document.exitPointerLock();
  $('sheet').innerHTML = `<h2 class="disp">귀환 토템</h2><p class="sub">어디로 갈까?</p><div class="rgrid">${list.map((p, i) => `<button class="rc" data-i="${i}"><b>${esc(ZONE_NAME[zoneAt(p.x, p.z)])}</b><p>${Math.round(Math.hypot(p.x - player.pos.x, p.z - player.pos.z))}m 떨어진 토템</p></button>`).join('')}</div><div class="row"><button class="btn pri" id="closeM">닫기</button></div>`;
  $('sheet').querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const p = list[+b.dataset.i]; player.pos.set(p.x + 1.5, builds.groundAt(p.x + 1.5, p.z, p.y + 2), p.z); camPos.set(p.x, p.y + 5, p.z - 5); sfx.dawn(); fx.burst(p.x, p.y + 1, p.z, 30, 'heal'); closeModal(); });
  $('closeM').onclick = closeModal;
  $('modal').classList.remove('hide');
}

// ---------- 봉화
function buildBeacon(silent, hp) {
  const s = world.summit;
  const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); scene.add(g);
  const M = builds.mats;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 1.2, 8), M.rock); base.position.y = 0.6; g.add(base);
  const logs = new THREE.Group(); g.add(logs);
  for (let l = 0; l < 7; l++) for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.6 - l * 0.22, 6), M.log); const a = i * Math.PI / 2 + (l % 2) * Math.PI / 4; m.rotation.set(0, a, Math.PI / 2); m.position.set(Math.cos(a + Math.PI / 2) * (1 - l * 0.1), 1.35 + l * 0.32, Math.sin(a + Math.PI / 2) * (1 - l * 0.1)); m.castShadow = true; logs.add(m); }
  const flames = [];
  for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(builds.geo.flame, i % 2 ? M.flame : M.flame2); f.position.set(Math.cos(i) * 0.5, 3.4, Math.sin(i) * 0.5); f.visible = false; g.add(f); flames.push(f); }
  const b = { kind: 'beacon', x: s.x, z: s.z, y: s.y, mesh: g, hp: hp ?? 1500, maxHp: 1500, lit: false, logs, flames };
  b.setState = () => { logs.visible = b.hp > 0; base.material = M.rock; };
  b.update = (dt, t) => {
    flames.forEach((f, i) => { f.visible = b.lit && b.hp > 0; const k = 3 + Math.sin(t * (7 + i)) * 0.6; f.scale.set(k, k * 1.6, k); });
    if (b.lit && b.hp > 0) { fx.fire(b.x, b.y + 3.6, b.z, 1); fx.fire(b.x, b.y + 4, b.z, 1); }
  };
  Object.defineProperty(b, 'lit', { get() { return b._lit && b.hp > 0; }, set(v) { b._lit = v; } });
  b.col = { x: s.x, z: s.z, r: 2.0 }; world.grid.add(b.col);
  builds.places.push(b); G.beacon = b;
}
function beaconDestroyed() {
  toast('봉화대가 무너졌다! 다시 세워야 한다.', 'big warn'); sfx.death();
  G.beacon.lit = false; G.beacon.setState(); G.finale = false;
  for (const e of G.enemies) if (e.beaconTarget) { e.beaconTarget = false; }
  if (G.alpha && !G.alpha.dead) { G.alpha.state = 'leave'; G.alpha.raider = false; }
}
function startFinale() {
  const b = G.beacon; b.lit = true; G.finale = true; G.finaleT = 0; G.reinforceT = 18;
  sfx.fire(); sfx.roar(); G.shake(0.5);
  toast('봉화가 타오른다! 섬 전체가 깨어났다.', 'big');
  setTimeout(() => toast('새벽까지 봉화를 지켜라. 우두머리 검치호가 온다!', 'warn'), 1500);
  const ring = (n, type, opts = {}) => { for (let i = 0, tries = 0; i < n && tries < 80; tries++) { const a = Math.random() * 6.28, r = 30 + Math.random() * 10; const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r; if (H(x, z) < 0.3) continue; i++; const e = spawn(type, x, z, Object.assign({ raider: true, aggro: true }, opts)); e.beaconTarget = true; } };
  ring(4, 'wolf'); ring(2, 'boar');
  setTimeout(() => {
    if (!G.finale) return;
    const va = Math.atan2(VOLC.z - b.z, VOLC.x - b.x); const x = b.x + Math.cos(va) * 36, z = b.z + Math.sin(va) * 36;
    const e = spawn('saber', x, z, { alpha: true, raider: true, aggro: true, title: '화산의 우두머리 검치호', hpMul: 1.3, scale: 1.45 }); G.alpha = e; G.boss = e;
    toast('우두머리 검치호가 나타났다!', 'big warn'); sfx.roar();
  }, 12000);
  writeSave();
}
function victory(how) {
  if (G.won) return;
  G.won = true; G.finale = false;
  toast(how === 'alpha' ? '우두머리가 쓰러졌다! 섬의 포식자들이 물러난다.' : '동이 텄다. 봉화는 꺼지지 않았다!', 'big good');
  for (const e of G.enemies) if (e.raider && !e.dead) { e.state = 'leave'; e.beaconTarget = false; }
  sfx.dawn(); G.boss = null;
  setTimeout(() => toast(G.canoe ? '북소리가 들린다. 남쪽 해변 선착장의 카누로 가라!' : '북소리가 들린다. 이제 큰 카누를 지어 바다로 나가라.', 'big'), 2500);
  checkQuest(); writeSave();
}

// ---------- 엔딩 연출: 바다 건너 카누
function startEnding() {
  G.state = 'ending'; G.endT = 0;
  G.clock = Math.ceil(G.clock / DAY) * DAY - DAY * 0.015;
  if (document.pointerLockElement) document.exitPointerLock();
  const boats = [];
  const hullM = new THREE.MeshStandardMaterial({ color: 0x6a4524, roughness: 0.9 }), skinM = new THREE.MeshStandardMaterial({ color: 0x8a5030 }), torchM = builds.mats.flame;
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 4.5, 4, 8), hullM); hull.rotation.z = Math.PI / 2; hull.scale.set(1, 1, 0.7); b.add(hull);
    for (let j = 0; j < 3; j++) { const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 6), skinM); p.position.set(-1.5 + j * 1.5, 0.6, 0); b.add(p); }
    const t = new THREE.Mesh(builds.geo.flame, torchM); t.scale.setScalar(0.5); t.position.set(2.4, 0.8, 0); b.add(t);
    b.scale.setScalar(1.6); b.position.set(world.dock.x + (i - 2) * 10, 0.2, world.dock.z + 80 + Math.abs(i - 2) * 8); b.rotation.y = -Math.PI / 2; scene.add(b); boats.push(b);
  }
  G.boats = boats;
  $('hud').classList.add('hide'); $('touch').classList.add('hide');
  const el = document.createElement('div'); el.id = 'endcap'; el.className = 'disp';
  el.innerHTML = '<div>바다 너머에서 북소리가 들린다</div>'; document.body.appendChild(el);
  setTimeout(() => el.innerHTML = '<div>부족의 카누들이 너를 맞으러 왔다</div>', 4500);
  setTimeout(() => { el.remove(); showResults(true); }, 9500);
  try { localStorage.removeItem(slotKey(G.slot)); } catch (e) { }
  Cloud.markDeleted(G.slot);
  recordBest(true);
}
function recordBest(win) {
  try { const r = JSON.parse(localStorage.getItem('primalwild.rec') || '{}'); r.bestDay = Math.max(r.bestDay || 0, G.day); if (win) { r.wins = (r.wins || 0) + 1; r.fastest = Math.min(r.fastest || 999, G.day); } localStorage.setItem('primalwild.rec', JSON.stringify(r)); Cloud.pushSoon(); } catch (e) { }
}

// ---------- 밤의 습격자
function nightSpawns(dt) {
  if (G.arena) return;   // 우두머리와 싸우는 동안엔 새 짐승이 나타나지 않는다
  if (G.voyage) return;
  if (G.finale) {
    G.reinforceT -= dt;
    if (G.reinforceT <= 0) {
      G.reinforceT = 22;
      const n = G.enemies.filter(e => e.raider && !e.dead).length;
      if (n < 9) { const b = G.beacon; for (let i = 0, k = 0; i < 30 && k < 3; i++) { const a = Math.random() * 6.28; const x = b.x + Math.cos(a) * 36, z = b.z + Math.sin(a) * 36; if (H(x, z) > 0.3) { k++; const e = spawn(Math.random() < 0.75 ? 'wolf' : 'boar', x, z, { raider: true }); e.beaconTarget = true; } } sfx.howl(); }
    }
    return;
  }
  if (G.night < 0.6 || G.under) return;
  G.nightSpawnT -= dt;
  if (G.nightSpawnT > 0) return;
  G.nightSpawnT = rand(18, 28);
  const act = QUESTS[Math.min(G.quest, QUESTS.length - 1)].act;
  const cap = Math.min(8, 2 + Math.floor(act * 1.5 + G.day / 8));
  const n = G.enemies.filter(e => e.raider && !e.dead).length;
  if (n >= cap) return;
  const P = player.pos, zn = zoneAt(P.x, P.z);
  for (let tries = 0; tries < 10; tries++) {
    const a = Math.random() * 6.28, r = rand(34, 44), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    if (H(x, z) < 0.3 || Math.hypot(x, z) > ISLAND_R - 8) continue;
    const roll = Math.random(), pack = Math.min(3, 1 + Math.floor((act + G.day / 10) / 1.5));
    if (act >= 2 && roll < 0.1 && !G.enemies.some(e => e.type === 'saber' && e.raider && !e.dead)) { spawn('saber', x, z, { raider: true }); toast('어둠 속에서 검치호의 숨소리가 들린다…', 'warn'); }
    else if (zn === 'snow') { for (let i = 0; i < pack; i++) spawn('snowwolf', x + rand(-3, 3), z + rand(-3, 3), { raider: true }); sfx.howl(); }
    else if (zn === 'volcano') spawn('ashboar', x, z, { raider: true });
    else if (act >= 1 && roll < 0.35) spawn('boar', x, z, { raider: true });
    else { for (let i = 0; i < pack; i++) spawn(act >= 2 && Math.random() < 0.4 ? 'snowwolf' : 'wolf', x + rand(-3, 3), z + rand(-3, 3), { raider: true }); sfx.howl(); }
    break;
  }
}

// ---------- 시간 흐름 이벤트
function phaseEvents(prev, ph) {
  const cross = (t) => prev < t && ph >= t;
  if (cross(0.5)) { toast('해가 기울고 있다. 밤을 보낼 곳을 준비하라.'); Ev.halfDay(); }
  if (cross(0.3)) populate(false);
  if (cross(0.6)) { toast('황혼 — 곧 맹수들이 사냥을 시작한다', 'warn'); sfx.drum(0.3); }
  if (cross(0.67)) { toast(`${G.day}번째 밤`, 'big'); sfx.howl(); G.nightSpawnT = 6; Ev.nightStart(); }
  if (ph < prev) { // 새 날
    G.day++;
    if (G.finale && G.beacon && G.beacon.hp > 0) { victory('dawn'); return; }
    for (const e of G.enemies) if (e.raider && !e.dead) { e.state = 'leave'; }
    toast(`${G.day}일째 아침`, 'big good'); sfx.dawn(); Ev.newDay();
    populate(false);
    writeSave();
  }
}

// ---------- 메인 스텝
let atkHeld = false, chargeT = 0;
function step(dt) {
  G.dt = dt;
  if (G.hitStop > 0) { G.hitStop -= dt; return; }
  G.clock += dt; G.stats.time += dt;
  const ph = (G.clock % DAY) / DAY; G.phase = ph;
  phaseEvents(G.lastPhase, ph); G.lastPhase = ph;
  if (G.state !== 'play') return;
  const C = CHARS[G.charId];
  const P = player.pos;
  if (G.invuln > 0) G.invuln -= dt;

  // --- 사망/부활
  if (G.respawnT >= 0) { G.respawnT -= dt; player.deadT += dt; if (G.respawnT < 0) respawn(); }
  Sea.pre(dt);
  const alive = G.respawnT < 0;

  // --- 입력 처리 (단발)
  const pr = (k) => pressed.has(k);
  if (pr('Escape')) { openPause(); }
  if (alive) {
    if (pr('KeyB')) toggleBuild();
    if (pr('Tab') || pr('KeyI')) openCraft();
    if (pr('KeyG')) cycleOffhand();
    if (pr('KeyM')) openMap();
    if (pr('KeyV')) setFP(!fpMode);
    if (pr('F3')) { SET.fps = !SET.fps; saveSet(); }
    if (pr('KeyJ') && !G.modal) Ev.openJournal();
    if (G.buildMode) {
      const SL = buildSlots(), n = SL.length;
      for (let i = 0; i < 9; i++) if (pr('Digit' + (i + 1)) && i < n) { G.buildSlot = i; renderHotbar(); }
      if (pr('Digit0') && n > 9) { G.buildSlot = 9 + ((G.buildSlot - 9 + 1) % (n - 9) + (n - 9)) % (n - 9); renderHotbar(); }
      if (pr('WheelDown')) { G.buildSlot = (G.buildSlot + 1) % n; renderHotbar(); }
      if (pr('WheelUp')) { G.buildSlot = (G.buildSlot + n - 1) % n; renderHotbar(); }
      if (G.buildSlot >= n) G.buildSlot = 0;
      if (pr('KeyX')) { G.demoMode = !G.demoMode; toast(G.demoMode ? '철거 모드 — 대상을 조준하고 ' + (coarse ? '공격 버튼' : '좌클릭') + '을 길게 누르면 재료를 돌려받는다' : '설치 모드'); renderHotbar(); }
      for (let i = 0; i < 10; i++) if (G.demoMode && pr('Digit' + ((i + 1) % 10))) { G.demoMode = false; renderHotbar(); }
      if (pr('KeyR')) { const mats = buildMats(); G.buildMat = mats[(mats.indexOf(G.buildMat) + 1) % mats.length]; if (mats.length === 1) toast('판자·돌은 작업대, 벽돌은 화로를 세운 뒤에 쓸 수 있다', 'warn'); renderHotbar(); }
    } else {
      for (let i = 0; i < 9; i++) if (pr('Digit' + (i + 1)) && G.hotbar[i]) { G.hotIdx = i; selectWeapon(G.hotbar[i]); }
      if (pr('WheelDown') || pr('WheelUp')) { const n = G.hotbar.length; G.hotIdx = (G.hotIdx + (pr('WheelDown') ? 1 : n - 1)) % n; selectWeapon(G.hotbar[G.hotIdx]); }
    }
    if (pr('KeyQ')) eat();
    if (pr('KeyH')) useMed();
    if (pr('KeyE')) interact();
  }

  // --- 이동
  let mx = 0, mz = 0;
  if (alive && player.gatherT < 0) {
    if (keys.KeyW || keys.ArrowUp) mz += 1; if (keys.KeyS || keys.ArrowDown) mz -= 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1; if (keys.KeyD || keys.ArrowRight) mx += 1;
    mx += touch.move.x; mz -= touch.move.y;
  }
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const fwd = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw)), right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
  const want = fwd.clone().multiplyScalar(mz).addScaledVector(right, mx);
  const W = WEAPONS[player.weapon];
  player.aim = lerp(player.aim, alive && !G.buildMode && (W.style === 'bow') && (mouse.r || (mouse.l && !!bestArrow())) ? 1 : 0, dt * 10);
  player.blocking = alive && !G.buildMode && player.offhand === 'shield' && mouse.r && W.style !== 'bow' && player.atkT < 0 && G.st > 0;
  const sprint = alive && (keys.ShiftLeft || keys.ShiftRight || touch.sprint) && ml > 0.1 && G.st > 1 && player.aim < 0.3 && !player.blocking;
  player.sprinting = sprint;
  const inWater = H(P.x, P.z) < -0.15 && P.y < 0.2;
  let sp = C.speed * (sprint ? 1.6 : 1) * (inWater ? 0.55 : 1) * (player.blocking ? 0.5 : 1) * (player.aim > 0.5 || chargeT > 0 ? 0.55 : 1) * (G.hunger <= 0 ? 0.8 : 1);
  if (sprint) { G.st -= 17 * dt; G.stamT = 0.6; }
  // 구르기
  if (alive && pr('KeyC') && player.dodgeT < 0 && G.st >= C.dodgeCost && player.onGround) {
    player.dodgeT = 0; G.st -= C.dodgeCost; G.stamT = 0.7; sfx.dodge();
    G.dodgeDir = ml > 0.1 ? want.clone().normalize() : fwd.clone();
    player.yaw = Math.atan2(G.dodgeDir.x, G.dodgeDir.z); player.atkT = -1; chargeT = 0; player.charge = 0;
  }
  // 점프
  if (alive && pr('Space') && player.onGround && player.dodgeT < 0) { player.vy = 7.6; player.onGround = false; G.st = Math.max(0, G.st - 4); }
  else if (alive && G.flags.wings && !player.airJ && !player.onGround && !G.voyage && pr('Space')) { player.airJ = true; player.vy = 8.6; sfx.wisp?.(); fx.burst(P.x, P.y + 0.3, P.z, 12, 'spark'); }   // 빛의 날개: 2단 점프
  const target = want.multiplyScalar(sp);
  if (player.dodgeT >= 0) {
    player.dodgeT += dt; target.copy(G.dodgeDir).multiplyScalar(11 * (1 - player.dodgeT / 0.42 * 0.5));
    if (player.dodgeT > 0.42) player.dodgeT = -1;
  }
  const acc = player.onGround ? 14 : 4;
  player.vel.x = lerp(player.vel.x, target.x, Math.min(1, dt * acc)); player.vel.z = lerp(player.vel.z, target.z, Math.min(1, dt * acc));
  const ox = P.x, oz = P.z;
  P.x += player.vel.x * dt; P.z += player.vel.z * dt;
  if (!G.voyage && H(P.x, P.z) < -1.3 && builds.groundAt(P.x, P.z, P.y) < -1.3) { P.x = ox; P.z = oz; }
  world.collide(P, 0.4);
  builds.collide(P, 0.38, P.y, 1.7, false);
  // 수직
  if (G.voyage) Sea.clamp(P);
  const ground = G.voyage ? Sea.deckY() : builds.groundAt(P.x, P.z, P.y);
  player.vy -= 24 * dt; P.y += player.vy * dt;
  if (P.y <= ground) { player.airJ = false; if (!player.onGround && player.vy < -14 && !G.under) { const fd = Math.round((-player.vy - 14) * 4); if (fd > 0) G.hurtPlayer(fd, null, 0); } P.y = ground; player.vy = 0; player.onGround = true; }
  else if (player.onGround && P.y - ground < 0.45 && player.vy <= 0) { P.y = ground; player.vy = 0; }
  else player.onGround = false;
  player.moveAmt = lerp(player.moveAmt, Math.min(1, Math.hypot(player.vel.x, player.vel.z) / C.speed), dt * 10);
  // 방향
  const faceCam = fpMode || player.aim > 0.2 || player.atkT >= 0 || player.blocking || G.buildMode || chargeT > 0;
  if (player.dodgeT < 0 && alive) {
    if (fpMode) player.yaw = camYaw;
    else if (faceCam) player.yaw += angDiff(player.yaw, camYaw) * Math.min(1, dt * 16);
    else if (ml > 0.1) player.yaw += angDiff(player.yaw, Math.atan2(player.vel.x, player.vel.z)) * Math.min(1, dt * 12);
  }

  // --- 공격 / 건축
  if (alive && G.buildMode) {
    const kind = buildSlots()[G.buildSlot] || 'wall';
    const hit = builds.aimHit(camera, 20);
    const t = builds.target(kind, hit, camYaw, G.buildMat);
    const cost = slotCost(kind);
    const afford = PLACE[kind]?.kit ? (G.kits[kind] || 0) > 0 : builds.canAfford(cost);
    builds.showGhost(G.demoMode ? null : t, afford);
    G.buildTarget = G.demoMode ? null : t;
    if (pr('Mouse0') && t && !G.demoMode) {
      if (!t.ok) toast('여기에는 지을 수 없다', 'warn');
      else if (!afford) toast('재료 부족: ' + costText(cost), 'warn');
      else if (kind === 'bed' && builds.places.some(p => p.kind === 'bed')) toast('침대는 하나만 놓을 수 있다', 'warn');
      else {
        if (PLACE[kind]?.kit) G.kits[kind]--; else builds.pay(cost);
        if (t.place) { const pl = builds.addPlace(kind, t.x, t.z, t.y, { rot: camYaw + Math.PI }); G.stats.placed[kind] = (G.stats.placed[kind] || 0) + 1; if (kind === 'bench') G.benchEver = true; if (kind === 'furnace') G.flags.furnace = true; if (kind === 'anvil') G.flags.anvilBuilt = true; if (kind === 'bed') G.spawn = { x: t.x, z: t.z, y: t.y + 0.6 }; if (PLACE[kind]?.kit && !(G.kits[kind] > 0) && G.buildSlot >= 9) G.buildSlot = 0; }
        else { builds.addPiece(t); G.stats.built[kind]++; G.stats.builtMat[G.buildMat] = (G.stats.builtMat[G.buildMat] || 0) + 1; if (kind === 'floor' && t.L >= 1) G.stats.roof = true; }
        sfx.chop(); fx.burst(t.x ?? t.mesh?.position.x ?? P.x, (t.y ?? t.yb ?? P.y) + 0.5, t.z ?? t.mesh?.position.z ?? P.z, 8, G.buildMat === 'stone' && !t.place ? 'stone' : 'wood');
        renderInv(); checkBed();
      }
    }
    // 철거: 대상을 빨간 테두리로 미리 보여주고, 우클릭(모바일 '철거' 버튼)을 길게 눌러 해체
    const dem = demolishTarget(hit, P), hold = mouse.r || (G.demoMode && mouse.l);
    if (!hold && G.demolishOf === '__done') G.demolishOf = null;
    G.demolishT = dem && hold && G.demolishOf !== '__done' && (!G.demolishOf || G.demolishOf === dem.obj) ? (G.demolishT || 0) + dt : 0;
    if (G.demolishOf !== '__done') G.demolishOf = dem && hold ? dem.obj : null;
    G.demolish = dem;
    showDemolish(G.demoMode || hold ? dem : null, G.demolishT / DEMOLISH_HOLD);
    if (dem && G.demolishT >= DEMOLISH_HOLD) { doDemolish(dem); G.demolishT = 0; G.demolishOf = '__done'; }
  } else if (alive) {
    builds.showGhost(null); showDemolish(null);
    // 근접 / 원거리
    if (player.atkT >= 0) {
      const prevT = player.atkT; player.atkT += dt;
      const hitAt = player.atkDur * (W.style === 'swing' ? 0.45 : W.style === 'thrust' ? 0.42 : 0.4);
      if (prevT < hitAt && player.atkT >= hitAt && (W.style === 'swing' || W.style === 'thrust' || W.style === 'stab')) meleeHit();
      if (player.atkT >= player.atkDur) player.atkT = -1;
    }
    if (W.style === 'bow' || W.style === 'throw') {
      const ammo = W.style === 'bow' ? bestArrow() : 'stone'; const have = !!ammo && G.inv[ammo] > 0;
      if (mouse.l && player.atkT < 0 && player.dodgeT < 0) {
        if (!have) { if (pr('Mouse0')) toast(W.style === 'bow' ? '화살이 없다 (Tab 제작)' : '던질 돌이 없다', 'warn'); }
        else { chargeT += dt; player.charge = Math.min(1, chargeT / (W.style === 'bow' ? 0.85 : 0.6)); }
      } else if (chargeT > 0) {
        if (have && G.st >= W.stam * 0.5) {
          G.inv[ammo]--; G.st -= W.stam; G.stamT = 0.5;
          fireProjectile(ammo, Math.max(0.15, player.charge)); sfx.swing();
          player.atkT = 0; player.atkDur = W.cd; renderInv();
        }
        chargeT = 0; player.charge = 0;
      }
    } else if (mouse.l && player.atkT < 0 && player.gatherT < 0 && player.dodgeT < 0 && !player.blocking) {
      if (G.st >= W.stam * 0.4) { player.atkT = 0; player.atkDur = W.cd; G.st = Math.max(0, G.st - W.stam); G.stamT = 0.6; }
    }
    if (player.gatherT >= 0) { const gd = player.gatherDur || 0.5, gp = player.gatherT; player.gatherT += dt; if (gp < gd * 0.7 && player.gatherT >= gd * 0.7) vm.impact(0.7); if (G.gatherNode && G.gatherNode.type === 'tree' && player.gatherT > (player.gatherDur || 0.5) * 0.72) world.shakeTree(G.gatherNode, player.gatherT - (player.gatherDur || 0.5) * 0.72); if (player.gatherT >= (player.gatherDur || 0.5)) { player.gatherT = -1; finishGather(); } }
  }
  if (player.hurtT >= 0) { player.hurtT += dt; if (player.hurtT > 0.3) player.hurtT = -1; }

  // --- 생존 수치
  const safe = G.playerSafe(), roof = builds.hasRoof(P.x, P.z, P.y), sheltered = roof && builds.isSheltered(P.x, P.z, P.y);
  G.hunger = Math.max(0, G.hunger - dt * 0.36 * (sprint ? 1.5 : 1));
  const nearFire = builds.fears().some(f => f.R > 5 && Math.hypot(P.x - f.x, P.z - f.z) < f.R);
  let wr;
  const zn = zoneAt(P.x, P.z);
  if (zn !== 'camp' && (zn !== 'meadow') && !G.stats.visited[zn]) { G.stats.visited[zn] = true; toast(`${ZONE_NAME[zn]}에 들어섰다`, zn === 'snow' || zn === 'volcano' ? 'warn' : ''); }
  const coldArmor = G.armors.fur_cloak ? 0.25 : G.armor ? ARMORS[G.armor].cold : 1;
  const m = coldArmor * (player.offhand === 'torch' ? 0.6 : 1) * (G.warmBuff > 0 ? 0.3 : 1);
  if (nearFire) wr = 6;
  else if (sheltered) wr = 1.5;
  else if (G.night > 0.5) wr = -1.25 * m * (roof ? 0.4 : 1);
  else if (G.phase > 0.58) wr = -0.45 * m;
  else wr = 1.2;
  const zc = ZONE_COLD[zn] || 0;
  if (!nearFire && !sheltered) wr -= zc > 0 ? zc * m * (0.6 + P.y / 40) : -zc ? 0 : 0;
  if (zc < 0) wr = Math.max(wr, 2);
  if (G.under) wr = nearFire ? 6 : 1;   // 심연은 언제나 미지근하다
  if (inWater) wr -= 2;
  if (G.warmBuff > 0) G.warmBuff -= dt;
  // 용암
  const L = world.lava; if (Math.hypot(P.x - L.x, P.z - L.z) < L.r && P.y < L.y + 1.2 && alive) { G.lavaT -= dt; if (G.lavaT <= 0) { G.lavaT = 0.4; G.hurtPlayer(12, null, 0); fx.burst(P.x, P.y + 0.3, P.z, 8, 'spark'); } }
  if (!G.stats.foundLair && Math.hypot(P.x - world.lair.x, P.z - world.lair.z) < 16) { G.stats.foundLair = true; toast('늪 한가운데 돌섬. 물이 이상하게 고요하다…', 'warn'); }
  if (!G.stats.foundPeak && Math.hypot(P.x - world.peak.x, P.z - world.peak.z) < 18) { G.stats.foundPeak = true; toast('설산 정상. 거대한 둥지가 있다.', 'warn'); }
  if (!nearFire && !sheltered && !G.under) wr += Ev.warmAdj(true);
  G.warm = clamp(G.warm + wr * dt, 0, 100);
  if (alive) {
    if (G.hunger <= 0) G.hp -= 1.2 * dt;
    if (G.warm <= 0) G.hp -= 1.4 * dt;
    if (G.hunger > 50 && G.warm > 35 && G.clock - G.lastHurt > 6) G.hp += (0.5 + (nearFire || sheltered ? 1 : 0)) * dt;
    if (G.regenT > 0) { G.regenT -= dt; G.hp += 1.5 * dt; }
    if (G.healT > 0) { G.healT -= dt; G.hp += G.healRate * dt; if (Math.random() < 0.3) fx.burst(P.x, P.y + 0.5, P.z, 1, 'heal'); }
    G.hp = Math.min(G.maxHp, G.hp);
    if (G.hp <= 0 && G.respawnT < 0) killPlayer(G.hunger <= 0 ? '굶주림' : '추위');
  }
  G.stamT -= dt;
  if (G.stamT <= 0) G.st = Math.min(G.maxSt, G.st + 26 * dt * (G.hunger < 20 ? 0.5 : 1));
  G.st = Math.max(0, G.st);
  // 횃불 빛
  builds.extra.length = 0;   // 손 횃불·화산 빛도 같은 불빛 묶음에서 나눠 쓴다
  if (player.offhand === 'torch') { const t = TORCH_L; t.x = P.x + Math.sin(player.root.rotation.y) * 0.4; t.y = P.y + 2.1; t.z = P.z + Math.cos(player.root.rotation.y) * 0.4; t.i = (6 + G.night * 22) * (OFFHANDS[player.offItem]?.light || 1); builds.extra.push(t); }
  if (world.volcLight && Math.hypot(world.volcLight.x - P.x, world.volcLight.z - P.z) < 90) builds.extra.push(world.volcLight);

  G._tk = (G._tk | 0) + 1; Abyss.step(dt);
  // --- 월드
  world.updateNodes(dt);
  if (G.shakeTree) { G.shakeTree.t += dt; world.shakeTree(G.shakeTree.n, G.shakeTree.t); if (G.shakeTree.t > 0.4) G.shakeTree = null; }
  builds.update(dt, G.night, P);
  // 함정
  for (const pl of builds.places) if (pl.kind === 'trap') {
    for (const e of G.enemies) {
      if (e.dead || e.c.passive && e.type !== 'deer' || e.c.fly) continue;
      if (Math.hypot(e.pos.x - pl.x, e.pos.z - pl.z) < 1.1 + e.r && (e.trapCd || 0) < G.clock) {
        e.trapCd = G.clock + 1.2; const d = e.damage(26, null, 0); e.slow = 2.5; pl.dur--; floatAt(e, d, 'crit'); sfx.hit(); fx.burst(e.pos.x, e.pos.y + 0.5, e.pos.z, 8, 'blood');
      }
    }
    if (pl.dur <= 0) { builds.removePlace(pl); toast('함정이 부서졌다'); break; }
  }
  // 우두머리 싸움터: 보스가 플레이어와 싸우는 중이면 둘 사이를 감싸는 원 안으로 다른 짐승이 못 들어온다 (마지막 밤 습격은 제외)
  {
    const b = G.boss;
    if (b && !b.dead && b.isBoss && !b.raider && !G.finale && !G.voyage && b.aggro && b.state !== 'return' && G.playerAlive() && Math.hypot(b.pos.x - P.x, b.pos.z - P.z) < 40) {
      const ar = G.arena || (G.arena = { x: 0, z: 0, R: 16 });
      ar.x = (b.pos.x + P.x) / 2; ar.z = (b.pos.z + P.z) / 2; ar.R = Math.max(16, Math.hypot(b.pos.x - P.x, b.pos.z - P.z) / 2 + 12);
    } else G.arena = null;
  }
  // 적
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (isAbyss(e.pos.x) !== isAbyss(P.x) && !e.dead) continue;   // 다른 세계의 짐승은 멈춰 둔다
    // 멀리 있는 짐승은 4틱에 한 번만 생각한다 (안 보이는 거리의 계산을 1/4로)
    const fx2 = e.pos.x - P.x, fz2 = e.pos.z - P.z; if (fx2 * fx2 + fz2 * fz2 > 95 * 95 && !e.dead && !e.aggro && !e.isBoss && !e.raider && e !== G.alpha) { if ((i + (G._tk | 0)) & 3) continue; e.update(dt * 4); if (e.remove) { e.dispose(); G.enemies.splice(i, 1); } continue; }
    e.update(dt);
    if ((e.dead && e.deadT > 4) || e.remove) { e.dispose(); G.enemies.splice(i, 1); if (G.boss === e) G.boss = null; }
  }
  // 정령 짐승 · 섬의 사건들
  for (const p of G.pets) p.update(dt);
  Ev.update(dt);
  // 서로 밀어내기
  const E = G.enemies;
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const a = E[i], b = E[j]; if (a.dead || b.dead || a.c.fly || b.c.fly) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), R = (a.r + b.r) * 0.8;
    if (d < R && d > 0.01) { const k = (R - d) / d * 0.5; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; }
  }
  // 플레이어-적 겹침
  for (const e of E) { if (e.dead || e.c.fly) continue; const dx = P.x - e.pos.x, dz = P.z - e.pos.z, d = Math.hypot(dx, dz), R = e.r * 0.8 + 0.35; if (d < R && d > 0.01) { P.x += dx / d * (R - d); P.z += dz / d * (R - d); } }
  nightSpawns(dt);
  updateItems(dt); updateProjs(dt);
  // 발견 체크
  if (!G.stats.foundDen && Math.hypot(P.x - world.den.x, P.z - world.den.z) < 22) { G.stats.foundDen = true; toast('곰 굴을 찾았다. 뼈가 널려 있다…', 'warn'); }
  if (!G.stats.foundSummit && Math.hypot(P.x - world.summit.x, P.z - world.summit.z) < 8) { G.stats.foundSummit = true; toast('언덕 정상. 바다 건너 희미한 땅이 보인다.', 'good'); }
  checkQuest();
  pressed.clear();
}
function buildSlots() { return [...BUILD_SLOTS, ...Object.keys(G.kits).filter(k => G.kits[k] > 0)]; }
function buildMats() { const m = ['wood']; if (G.benchEver) m.push('plank', 'stone'); if (G.flags.furnace) m.push('brick'); return m; }
function slotCost(kind) { return PLACE[kind] ? (PLACE[kind].kit ? {} : PLACE[kind].cost) : PIECES[kind].cost[G.buildMat]; }

// ---------- 철거
const DEMOLISH_HOLD = 0.55;
const demBox = new THREE.Box3(), demHelper = new THREE.Box3Helper(demBox, 0xff4030);
demHelper.visible = false; demHelper.material.depthTest = false; demHelper.renderOrder = 999;
const _demRay = new THREE.Raycaster(), _demHit = new THREE.Vector3();
// 조준선이 직접 닿는 설치물(침대·제작대 등). 뒤의 벽·바닥보다 먼저 고른다
function aimedPlace(P, maxT) {
  _demRay.setFromCamera({ x: 0, y: 0 }, camera);
  let best = null, bt = maxT;
  for (const p of builds.places) {
    if (p.kind === 'beacon' || !p.mesh || Math.hypot(p.x - P.x, p.z - P.z) > 10) continue;
    if (!p._box) { p.mesh.updateMatrixWorld(true); p._box = new THREE.Box3().setFromObject(p.mesh); p._box.expandByScalar(0.12); if (p._box.isEmpty()) { p._box = null; continue; } }
    if (_demRay.ray.intersectBox(p._box, _demHit)) { const t = _demHit.distanceTo(_demRay.ray.origin); if (t < bt) { bt = t; best = p; } }
  }
  return best;
}
function placeDem(best) {
  if (best.kind === 'fire' && Math.hypot(best.x, best.z) < 2) return { obj: best, place: best, locked: '처음 모닥불은 철거할 수 없다', name: PLACE.fire.name };
  const kit = PLACE[best.kind].kit;
  return { obj: best, place: best, name: PLACE[best.kind].name, kit, back: kit ? {} : refundOf(PLACE[best.kind].cost, 1) };
}
function demolishTarget(hit, P) {
  const ap = aimedPlace(P, hit ? hit.dist + 0.35 : 20);
  if (ap) return placeDem(ap);
  if (!hit) return null;
  // 바닥을 조준했는데 바로 옆에 설치물이 있으면 설치물부터
  if (hit.piece && hit.piece.kind === 'floor') {
    let nb = null, nd = 1.0;
    for (const p of builds.places) { if (p.kind === 'beacon') continue; const d = Math.hypot(p.x - hit.p.x, p.z - hit.p.z); if (d < nd && Math.abs(p.y - hit.p.y) < 0.6 && Math.hypot(p.x - P.x, p.z - P.z) < 10) { nd = d; nb = p; } }
    if (nb) return placeDem(nb);
  }
  if (hit.piece && hit.p.distanceTo(P) < 10) {
    const sp = hit.piece, frac = sp.hp / sp.maxHp;
    return { obj: sp, piece: sp, name: (MAT_NAME[sp.mat] || '') + ' ' + PIECES[sp.kind].name, back: refundOf(PIECES[sp.kind].cost[sp.mat], frac) };
  }
  // 설치물은 조준점 근처에서 찾는다
  let best = null, bd = 1.6;
  for (const p of builds.places) {
    if (p.kind === 'beacon') continue;
    const d = Math.hypot(p.x - hit.p.x, p.z - hit.p.z);
    if (d < bd && Math.hypot(p.x - P.x, p.z - P.z) < 10) { bd = d; best = p; }
  }
  if (!best) return null;
  return placeDem(best);
}
function refundOf(cost, frac) { const o = {}; const k = Math.max(0.3, frac); for (const i in cost) { const n = Math.floor(cost[i] * k); if (n > 0) o[i] = n; } return o; }
function showDemolish(dem, prog = 0) {
  if (!demHelper.parent) scene.add(demHelper);
  const m = dem && (dem.piece ? dem.piece.mesh : dem.place?.mesh || null);
  if (!m || dem.locked) { demHelper.visible = false; return; }
  demBox.setFromObject(m).expandByScalar(0.04); demHelper.visible = true;
  demHelper.material.color.setRGB(1, 0.12 + 0.25 * (1 - prog), 0.08);
}
function doDemolish(dem) {
  if (dem.locked) { toast(dem.locked, 'warn'); return; }
  for (const k in dem.back) G.inv[k] = (G.inv[k] || 0) + dem.back[k];
  const m = dem.piece ? dem.piece.mesh : dem.place?.mesh;
  const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
  if (dem.piece) builds.removePiece(dem.piece);
  else {
    const pl = dem.place;
    if (dem.kit) G.kits[pl.kind] = (G.kits[pl.kind] || 0) + 1;
    if (pl.store) for (const k in pl.store) G.inv[k] = (G.inv[k] || 0) + pl.store[k];
    builds.removePlace(pl);
    if (pl.kind === 'bench' && !builds.places.some(p => p.kind === 'bench')) {} // 작업대 경험(benchEver)은 유지
    if (pl.kind === 'bed') G.spawn = { x: 2, z: 5 };
  }
  sfx.chop(); fx.burst(c.x, c.y, c.z, 14, dem.piece && (dem.piece.mat === 'stone' || dem.piece.mat === 'brick') ? 'stone' : 'wood');
  const got = Object.keys(dem.back).length ? ' — ' + costText(dem.back) + ' 회수' : dem.kit ? ' — 키트 회수' : '';
  toast(dem.name + ' 철거' + got);
  renderInv(); renderHotbar(); checkBed(); demHelper.visible = false;
}
function refund(cost, frac) { for (const k in cost) { const n = Math.floor(cost[k] * 0.5 * frac); if (n > 0) G.inv[k] += n; } renderInv(); }
function checkBed() { const bed = builds.places.find(p => p.kind === 'bed'); G.stats.shelteredBed = G.stats.shelteredBed || (bed && builds.isSheltered(bed.x, bed.z, bed.y)); }
function costText(c) { return Object.entries(c).map(([k, v]) => `${ITEMS[k]} ${v}`).join(' · '); }
function selectWeapon(k) { if (!k || !G.tools[k]) return; player.setWeapon(k); chargeT = 0; player.charge = 0; G.hotIdx = Math.max(0, G.hotbar.indexOf(k)); renderHotbar(); }
function cycleOffhand() {
  const opts = ['none', ...Object.keys(OFFHANDS).filter(k => G.offs[k])];
  if (opts.length === 1) { toast('보조손에 들 것이 없다 (횃불·방패 제작)', 'warn'); return; }
  const i = opts.indexOf(player.offItem || 'none'); player.setOffhand(opts[(i + 1) % opts.length]); renderHotbar();
}
// 장비를 얻으면 단축칸에 넣는다 (같은 종류의 낮은 등급은 교체)
function giveTool(k) {
  G.tools[k] = true;
  const E = EQUIP[k];
  const same = G.hotbar.findIndex(h => EQUIP[h] && EQUIP[h].base === E.base && EQUIP[h].tier < E.tier && h !== 'fist');
  if (G.hotbar.includes(k)) { }
  else if (same >= 0) G.hotbar[same] = k;
  else if (G.hotbar.length < 9) G.hotbar.push(k);
  else G.hotbar[8] = k;
  selectWeapon(k);
}
function toggleBuild() {
  G.buildMode = !G.buildMode; builds.showGhost(null); G.demoMode = false; showDemolish(null);
  toast(G.buildMode ? (coarse ? '건축 모드 — 공격 버튼으로 설치 · 아래 칸에서 건축물·재료·철거 선택 · 건축 버튼으로 나가기' : '건축 모드 — 좌클릭 설치 · 우클릭 길게 철거(재료 회수) · R 재료 · B 나가기') : '건축 모드 종료'); document.querySelectorAll('[data-a=block] .l').forEach(b => b.textContent = G.buildMode ? '철거' : '막기');
  renderHotbar();
}
function eat() {
  if (G.hunger > 96) { toast('배가 부르다'); return; }
  for (const k of FOOD_ORDER) if (G.inv[k] > 0) {
    const [h, hp, fx2] = FOODS[k];
    G.inv[k]--; G.hunger = Math.min(100, G.hunger + h); G.hp = Math.min(G.maxHp, G.hp + hp); sfx.eat();
    if (fx2 === 'raw' && Math.random() < 0.35) { G.hp -= 8; toast('날고기에 배탈이 났다 (모닥불에 구워 먹자)', 'warn'); }
    if (fx2 === 'regen') { G.regenT = 60; toast('든든하다 — 1분간 체력 재생', 'good'); }
    if (fx2 === 'warm') { G.warmBuff = 90; G.warm = Math.min(100, G.warm + 30); toast('속이 따뜻하다 — 추위에 강해진다', 'good'); }
    fx.floatText(player.pos.x, player.pos.y + 2.2, player.pos.z, `${ITEMS[k]} +${h}`, 'res'); renderInv(); return;
  }
  toast('먹을 것이 없다', 'warn');
}
function useMed() {
  if (G.healT > 0) return;
  const miss = G.maxHp - G.hp;
  const have = Object.keys(MEDS).filter(k => G.inv[k] > 0).sort((a, b) => MEDS[a] - MEDS[b]);
  if (!have.length) { toast('치료약이 없다 (약초 찜질·연고·물약)', 'warn'); return; }
  const k = have.find(k => MEDS[k] >= miss * 0.8) || have[have.length - 1];
  G.inv[k]--; G.healT = 4; G.healRate = MEDS[k] / 4; sfx.craft(); toast(`${ITEMS[k]} 사용`, 'good'); renderInv();
}

// ---------- 여정
function checkQuest() {
  if (G.quest >= QUESTS.length) return;
  const q = QUESTS[G.quest];
  const done = q.steps.every(s => (s.v(G) || 0) >= s.n);
  if (G._qTick === undefined || G.clock - G._qTick > 0.3) { G._qTick = G.clock; renderQuest(); }
  if (done && G.quest < QUESTS.length - 1) {
    if (QUESTS[G.quest + 1].act !== q.act) setTimeout(() => toast(ACTS[QUESTS[G.quest].act], 'big'), 3600);
    sfx.level(); toast(`여정 완료: ${q.title}`, 'big good');
    if (q.reward) { for (const k in q.reward) addItem(k, q.reward[k], true); setTimeout(() => toast('보상: ' + costText(q.reward), 'good'), 900); }
    G.quest++; G.stats.lastQuestDay = G.day;
    const nq = QUESTS[G.quest]; setTimeout(() => toast(`새 여정 — ${nq.title}: ${nq.story}`), 2200);
    renderQuest(); writeSave();
  }
}
function questTarget() {
  const at = Abyss.target(); if (G.under) return at;
  if (at && G.trackAbyss) return at;
  const q = QUESTS[G.quest]; if (!q || !q.target) return null;
  const T = { den: [world.den, '곰 굴'], summit: [world.summit, '언덕 정상'], lair: [world.lair, '늪의 돌섬'], peak: [world.peak, '설산 정상'], dock: [world.dock, '해변 선착장'], mine: [world.mine, '광산 협곡'], snow: [{ x: -10, z: -125 }, '북쪽 설산'], volcano: [VOLC, '화산'], swamp: [{ x: -50, z: 30 }, '늪지'] }[q.target];
  return T ? { x: T[0].x, z: T[0].z, name: T[1] } : null;
}

// ---------- 제작 · 가방
let craftCat = '전체', craftTab = 'craft', craftOnlyOk = false, craftStation = null;
function nearStations() {
  const P = player.pos, out = {};
  for (const st of ['bench', 'furnace', 'anvil', 'pot', 'tanner']) out[st] = !!builds.nearest(st, P.x, P.z, 5);
  out.fire = builds.places.some(p => p.kind === 'fire' && p.lit && Math.hypot(p.x - P.x, p.z - P.z) < 5) || out.furnace;
  return out;
}
function recipeCost(r) { if (builds.canAfford(r.cost)) return r.cost; if (r.alt) { const c = Object.assign({}, r.cost); for (const k in c) if (k === 'coal' || k === 'charcoal') delete c[k]; Object.assign(c, r.alt); if (builds.canAfford(c)) return c; } return null; }
function owns(r) { const g = r.give; if (typeof g !== 'string') return false; if (g.startsWith('o:')) return G.offs[g.slice(2)]; if (g.startsWith('a:')) return G.armors[g.slice(2)]; if (g.startsWith('p:')) return false; if (g.startsWith('pet:')) return (G.pets || []).some(p => p.kind === g.slice(4)); return G.tools[g]; }
function openCraft(st) {
  if (G.modal) return;
  G.modal = 'craft'; craftStation = st || null; craftTab = 'craft'; if (document.pointerLockElement) document.exitPointerLock();
  if (st) craftCat = '전체';
  renderCraft(); $('modal').classList.remove('hide');
}
function renderCraft() {
  const N = nearStations();
  const tabs = `<div class="tog" style="margin:0 0 10px"><button class="btn ${craftTab === 'craft' ? 'pri' : ''}" data-tab="craft">제작</button><button class="btn ${craftTab === 'bag' ? 'pri' : ''}" data-tab="bag">가방 · 장비</button></div>`;
  let body = '';
  if (craftTab === 'craft') {
    const near = Object.keys(STATIONS).filter(k => N[k]).map(k => STATIONS[k]);
    const list = RECIPES.filter(r => !r.hidden && (craftCat === '전체' || r.cat === craftCat) && (!craftStation || r.st === craftStation || !r.st));
    const cards = list.map(r => {
      const has = owns(r);
      const need = r.st && !N[r.st] ? `${STATIONS[r.st]} 근처에서` : r.need && !G.flags[r.need] ? '모루를 세운 뒤 (화로 강화)' : '';
      const cost = recipeCost(r);
      const ok = !has && !need && cost;
      if (craftOnlyOk && !ok) return '';
      const costHtml = Object.entries(r.cost).map(([k, v]) => `<span class="${(G.inv[k] || 0) < v ? 'no' : ''}">${esc(ITEMS[k] || k)} ${G.inv[k] || 0}/${v}</span>`).join('') + (r.alt ? `<span>또는 ${esc(Object.keys(r.alt).map(k => ITEMS[k]).join(''))}</span>` : '');
      return `<div class="rc ${has ? 'done' : ''}"><div style="display:flex;gap:8px;align-items:center"><span style="width:28px;height:28px;display:block;flex:none">${ICON[r.icon] || ''}</span><b>${esc(r.name)}</b></div><p>${esc(r.desc)}</p><div class="cost">${costHtml}</div>${need && !has ? `<span class="tag">${need}</span>` : ''}<button data-r="${r.id}" ${ok ? '' : 'disabled'}>${has ? '보유 중' : r.multi ? '만들기 (Shift: 전부)' : '만들기'}</button></div>`;
    }).join('') || '<p class="sub">지금 만들 수 있는 것이 없다.</p>';
    body = `<p class="sub">${near.length ? '곁에 있는 것: ' + near.join(' · ') : '아무 작업 장소 곁도 아니다. 손으로 만들 수 있는 것만 가능하다.'}</p>
      <div class="tog" style="margin:6px 0 10px">${RECIPE_CATS.map(c => `<button class="btn ${c === craftCat ? 'pri' : ''}" data-cat="${c}" style="padding:7px 12px;min-height:36px">${c}</button>`).join('')}<button class="btn ${craftOnlyOk ? 'pri' : ''}" id="onlyOk" style="padding:7px 12px;min-height:36px">만들 수 있는 것만</button>${craftStation ? `<button class="btn" id="allSt" style="padding:7px 12px;min-height:36px">${STATIONS[craftStation]} 외 전부 보기</button>` : ''}</div>
      <div class="rgrid">${cards}</div>`;
  } else {
    const groups = INV_GROUPS.map(([t, ks]) => { const it = ks.filter(k => G.inv[k] > 0).map(k => `<span class="it">${ICON[k] || ''}${esc(ITEMS[k])} <b>${G.inv[k]}</b></span>`).join(''); return it ? `<p class="lbl" style="margin-top:8px">${t}</p><div style="display:flex;flex-wrap:wrap;gap:4px">${it}</div>` : ''; }).join('');
    const kits = Object.keys(G.kits).filter(k => G.kits[k] > 0).map(k => `<span class="it">${ICON[k] || ''}${esc(PLACE[k].name)} <b>${G.kits[k]}</b></span>`).join('');
    const tools = Object.keys(G.tools).map(k => `<button class="rc" data-tool="${k}" style="padding:8px;flex-direction:row;align-items:center;${G.hotbar.includes(k) ? 'border-color:var(--ember)' : ''}"><span style="width:24px;height:24px;display:block;flex:none">${ICON[k] || ICON[EQUIP[k].base] || ''}</span><span>${esc(EQUIP[k].name)}<br><small style="color:var(--dim)">피해 ${EQUIP[k].dmg}${EQUIP[k].mine ? ' · 곡괭이 ' + EQUIP[k].mine + '등급' : ''}${EQUIP[k].chop > 1 ? ' · 벌목 ×' + EQUIP[k].chop : ''}</small></span></button>`).join('');
    const armors = Object.keys(G.armors).map(k => `<button class="rc" data-armor="${k}" style="padding:8px;flex-direction:row;align-items:center;${G.armor === k ? 'border-color:var(--ember)' : ''}"><span style="width:24px;height:24px;display:block;flex:none">${ICON[k]}</span><span>${esc(ARMORS[k].name)}<br><small style="color:var(--dim)">피해 -${Math.round(ARMORS[k].def * 100)}% · 추위 -${Math.round((1 - ARMORS[k].cold) * 100)}%</small></span></button>`).join('') || '<p class="sub">없음</p>';
    body = `<p class="lbl">단축칸 (누르면 단축칸에 넣고 빼기, 최대 9칸)</p><div class="rgrid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">${tools}</div>
      <p class="lbl" style="margin-top:12px">방어구 (누르면 입기)</p><div class="rgrid" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">${armors}</div>
      ${kits ? `<p class="lbl" style="margin-top:12px">설치물 (건축 모드에서 설치)</p><div style="display:flex;flex-wrap:wrap;gap:4px">${kits}</div>` : ''}${groups}`;
  }
  $('sheet').innerHTML = `<h2 class="disp">${craftStation ? STATIONS[craftStation] : '제작'}</h2>${tabs}${body}<div class="row"><button class="btn pri" id="closeM">닫기 (Tab)</button></div>`;
  $('sheet').querySelectorAll('[data-r]').forEach(b => b.onclick = (e) => craft(b.dataset.r, e.shiftKey));
  $('sheet').querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { craftCat = b.dataset.cat; renderCraft(); });
  $('sheet').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { craftTab = b.dataset.tab; renderCraft(); });
  $('sheet').querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { const k = b.dataset.tool; const i = G.hotbar.indexOf(k); if (i >= 0) { if (k !== 'fist') G.hotbar.splice(i, 1); } else if (G.hotbar.length < 9) G.hotbar.push(k); else toast('단축칸이 가득 찼다', 'warn'); if (!G.hotbar.includes(player.item)) selectWeapon(G.hotbar[0]); renderCraft(); renderHotbar(); });
  $('sheet').querySelectorAll('[data-armor]').forEach(b => b.onclick = () => { G.armor = b.dataset.armor; player.setArmor(G.armor); renderCraft(); });
  if ($('onlyOk')) $('onlyOk').onclick = () => { craftOnlyOk = !craftOnlyOk; renderCraft(); };
  if ($('allSt')) $('allSt').onclick = () => { craftStation = null; renderCraft(); };
  $('closeM').onclick = closeModal;
}
function craft(id, all) {
  const r = RECIPES.find(x => x.id === id);
  const N = nearStations(); if ((r.st && !N[r.st]) || (r.need && !G.flags[r.need]) || owns(r)) return;
  let times = 0;
  for (let i = 0; i < (r.multi && all ? 99 : 1); i++) {
    const c = recipeCost(r); if (!c) break;
    builds.pay(c); times++;
    const g = r.give;
    if (typeof g === 'string') {
      if (g.startsWith('o:')) { const k = g.slice(2); G.offs[k] = true; player.setOffhand(k); }
      else if (g.startsWith('a:')) { const k = g.slice(2); G.armors[k] = true; if (!G.armor || ARMORS[k].def >= ARMORS[G.armor].def) { G.armor = k; player.setArmor(k); } }
      else if (g.startsWith('p:')) { const k = g.slice(2); G.kits[k] = (G.kits[k] || 0) + 1; }
      else if (g.startsWith('pet:')) summonPet(g.slice(4));
      else giveTool(g);
    } else for (const k in g) { G.inv[k] = (G.inv[k] || 0) + g[k]; G.stats.got[k] = (G.stats.got[k] || 0) + g[k]; }
  }
  if (!times) return;
  G.stats.crafted[id] = (G.stats.crafted[id] || 0) + times; G.stats.craftN += times; sfx.craft();
  toast(`${r.name}${times > 1 ? ' ×' + times : ''} 완성!${typeof r.give === 'string' && r.give.startsWith('p:') ? ' (B 건축 모드에서 설치)' : ''}`, 'good');
  renderCraft(); renderInv(); renderHotbar(); checkQuest();
}
function closeModal() {
  $('modal').classList.add('hide'); G.modal = null; pressed.clear(); mouse.l = false;
  if (G.state === 'play' && !coarse) canvas.requestPointerLock?.()?.catch?.(() => { });
}
addEventListener('keydown', (e) => {
  if (!G.modal) return;
  if (e.code === 'Tab' || e.code === 'Escape' || e.code === 'KeyI' || e.code === 'KeyM') { if (['craft', 'help', 'map', 'chest', 'totem', 'journal', 'ev', 'pet'].includes(G.modal) && (e.code !== 'KeyI' || G.modal !== 'ev')) { e.preventDefault(); closeModal(); } else if (G.modal === 'pause' && e.code === 'Escape') closeModal(); }
});

// ---------- 일시정지 / 도움말 / 결과
const HELP_TOUCH = `<div class="keys">
  <div><span class="kb">왼쪽 화면 끌기</span>이동 (조이스틱)</div><div><span class="kb">오른쪽 화면 끌기</span>시점 돌리기</div>
  <div><span class="kb">공격</span>공격 · 길게 눌러 활 당기기</div><div><span class="kb">막기</span>방패 막기 · 활 겨누기</div>
  <div><span class="kb">E</span>채집 · 장작 · 잠 · 보수</div><div><span class="kb">구르기</span>무적 회피</div>
  <div><span class="kb">달리기</span>켜고 끄기</div><div><span class="kb">제작</span>제작 · 가방 · 장비</div>
  <div><span class="kb">건축</span>건축 모드 (공격=설치, 철거 버튼)</div><div><span class="kb">아래 단축칸 탭</span>무기·건축물·재료 선택, 먹기·치료</div>
  <div><span class="kb">미니맵 탭</span>섬 지도</div><div><span class="kb">메뉴 → 1인칭</span>시점 전환</div><div><span class="kb">퀘스트 창 탭</span>일지</div></div>
  <p class="sub" style="margin-top:12px">붉은 표시는 큰 공격의 예고다. 구르기로 피하라. 휴대폰은 가로로 두고, 홈 화면에 추가하면 전체 화면으로 즐길 수 있다.</p>`;
const HELP = `<div class="keys">
  <div><span class="kb">WASD</span>이동</div><div><span class="kb">마우스</span>시점</div>
  <div><span class="kb">Shift</span>달리기</div><div><span class="kb">Space</span>점프</div>
  <div><span class="kb">C</span>구르기 (무적)</div><div><span class="kb">좌클릭</span>공격 · 활 당기기</div>
  <div><span class="kb">우클릭</span>방패 막기 · 활 겨누기</div><div><span class="kb">E</span>채집 · 장작 · 잠 · 보수</div>
  <div><span class="kb">Tab</span>제작 · 가방 · 장비</div><div><span class="kb">B</span>건축 모드</div>
  <div><span class="kb">1~9</span>단축칸 · 건축물 선택</div><div><span class="kb">R</span>건축 재료 바꾸기</div><div><span class="kb">M</span>섬 지도</div>
  <div><span class="kb">G</span>보조손 (방패·횃불)</div><div><span class="kb">Q</span>먹기</div>
  <div><span class="kb">H</span>약초 찜질</div><div><span class="kb">Esc</span>일시정지 · 저장</div><div><span class="kb">V</span>1인칭 / 3인칭 전환</div></div>
  <p class="sub" style="margin-top:12px">붉은 표시는 큰 공격의 예고다. 구르기로 피하라. 늑대는 불빛과 횃불을 두려워하지만 곰과 검치호는 아니다. 벽은 맹수를 막지만 큰 짐승은 벽을 부순다. 지붕과 네 벽 안의 침대에서는 밤을 건너뛸 수 있다. 광석은 곡괭이 등급이 맞아야 캔다: 구리·주석·석탄은 돌, 철·흑요석은 청동 곡괭이. 화로 → 모루 → 철기로 나아가라. 상자에 둔 물건은 쓰러져도 잃지 않는다.</p>`;
function openPause() {
  if (G.modal || G.state !== 'play') return;
  G.modal = 'pause'; if (document.pointerLockElement) document.exitPointerLock();
  $('sheet').innerHTML = `<h2 class="disp">잠시 쉬는 중</h2><p class="sub">${G.day}일째 · ${QUESTS[G.quest].title}</p>
    <div class="tog"><button class="btn pri" id="pRes">계속하기</button><button class="btn" id="pSave">저장하기</button><button class="btn" id="pJour">일지 (J)</button><button class="btn" id="pHelp">조작법</button><button class="btn" id="pSet">설정</button><button class="btn" id="pMute">${muted ? '소리 켜기' : '소리 끄기'}</button><button class="btn" id="pTitle">타이틀로</button></div><div id="pMsg" class="sub"></div>`;
  $('modal').classList.remove('hide');
  $('pRes').onclick = closeModal;
  $('pSave').onclick = () => { $('pMsg').textContent = writeSave() ? '저장했다. 타이틀에서 이어할 수 있다.' : '이 브라우저에서는 저장할 수 없다.'; };
  $('pHelp').onclick = () => { G.modal = 'help'; $('sheet').innerHTML = `<h2 class="disp">조작법</h2>${coarse ? HELP_TOUCH : HELP}<div class="row"><button class="btn pri" id="closeM">닫기</button></div>`; $('closeM').onclick = closeModal; };
  $('pMute').onclick = () => { setMuted(!muted); $('pMute').textContent = muted ? '소리 켜기' : '소리 끄기'; };
  $('pJour').onclick = () => { closeModal(); Ev.openJournal(); };
  $('pSet').onclick = openSettings;

  $('pTitle').onclick = () => { writeSave(); closeModal(); toTitle(); };
}
function openSettings() {
  G.modal = 'settings'; $('modal').classList.remove('hide');
  const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, l]) => `<button class="btn ${String(SET[k]) === String(v) ? 'pri' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const rng = (k, a, b, st, fmt) => `<div class="rng"><input type="range" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${SET[k]}"><b data-o="${k}">${fmt(SET[k])}</b></div>`;
  const F = { fov: v => Math.round(v) + '°', sens: v => (+v).toFixed(1) + '×', vol: v => Math.round(v * 100) + '%' };
  $('sheet').innerHTML = `<h2 class="disp">설정</h2>
    <div class="setg">
      <label>시점</label><div class="seg" data-k="fp"><button class="btn ${fpMode ? '' : 'pri'}" data-v="0">3인칭</button><button class="btn ${fpMode ? 'pri' : ''}" data-v="1">1인칭</button></div>
      <label>화질 프리셋</label>${seg('preset', [['auto', '자동'], ['high', '최고'], ['balanced', '균형'], ['perf', '성능']])}
      <label>해상도</label>${seg('res', [['auto', '자동'], [1, '100%'], [0.85, '85%'], [0.7, '70%'], [0.5, '50%']])}
      <label>선명하게</label>${seg('sharp', [[true, '켬'], [false, '끔']])}
      <label>화면 효과</label>${seg('post', [['auto', '자동'], ['on', '켬'], ['off', '끔']])}
      <label>그림자</label>${seg('shadows', [[true, '켬'], [false, '끔']])}
      <label>풀</label>${seg('grass', [[-1, '자동'], [0, '끔'], [1, '가까이'], [2, '멀리']])}
      <div style="grid-column:1/-1;font-size:12px;opacity:.65">프리셋을 바꾼 뒤 새로고침하면 그림자·지형까지 모두 적용된다</div>
      <label>성능 표시</label>${seg('fps', [[true, '켬'], [false, '끔']])}
      <label>시야각</label>${rng('fov', 50, 85, 1, F.fov)}
      <label>${coarse ? '터치' : '마우스'} 감도</label>${rng('sens', 0.4, 2.5, 0.1, F.sens)}
      <label>소리 크기</label>${rng('vol', 0, 1, 0.05, F.vol)}
    </div>
    <p class="sub" style="margin-top:10px">프리셋 '자동'은 그래픽 카드를 보고 고른다 (지금: ${({ high: '최고', balanced: '균형', perf: '성능' })[autoTier()]}). 해상도 '자동'은 버벅일 때만 잠깐 낮추고 곧 되돌린다. 화면이 흐리게 느껴지면 100%로, 버벅이면 85·70%나 그림자 끄기를 써 보자.</p>
    <div class="row"><button class="btn pri" id="closeM">닫기</button></div>`;
  const parse = (v) => v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
  $('sheet').querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => {
    const k = sg.dataset.k, v = parse(b.dataset.v);
    if (k === 'preset') { try { localStorage.removeItem('primalwild.safe'); } catch (e) { } if (SAFE) toast('새로고침하면 고른 화질로 열린다', 'good'); }
    if (k === 'fp') setFP(!!v, true); else SET[k] = v;
    sg.querySelectorAll('button').forEach(x => x.classList.toggle('pri', x === b));
    saveSet(); applySettings();
  }));
  $('sheet').querySelectorAll('input[type=range]').forEach(r => r.oninput = () => { const k = r.dataset.k; SET[k] = +r.value; $('sheet').querySelector(`[data-o=${k}]`).textContent = F[k](SET[k]); saveSet(); applySettings(); });
  $('closeM').onclick = () => { closeModal(); };
}
G.openSettings = openSettings;
function applyQuality() {
  DR.scale = 1; renderer.setPixelRatio(prCap()); 
  world.sun.castShadow = !quality.low;
}
function showResults(win) {
  G.state = 'result'; G.modal = 'result';
  if (document.pointerLockElement) document.exitPointerLock();
  const kills = Object.values(G.stats.kills).reduce((a, b) => a + b, 0);
  const built = Object.values(G.stats.built).reduce((a, b) => a + b, 0);
  const mins = Math.round(G.stats.time / 60);
  $('sheet').innerHTML = `<h2 class="disp">${win ? '부족의 귀환' : '쓰러졌다'}</h2><p class="sub">${win ? '돌에서 청동으로, 청동에서 철로. 섬의 왕들을 넘어선 너는 봉화를 올렸고, 부족과 함께 바다를 건넜다.' : ''}</p>
    <div class="res"><div><b>${G.day}일</b><span>버틴 날</span></div><div><b>${kills}</b><span>사냥한 짐승</span></div><div><b>${built}</b><span>세운 건축물</span></div><div><b>${G.stats.crafted}</b><span>만든 도구</span></div><div><b>${G.stats.deaths}</b><span>쓰러진 횟수</span></div><div><b>${mins}분</b><span>플레이 시간</span></div></div>
    <div class="row"><button class="btn pri" id="rTitle">타이틀로</button></div>`;
  $('modal').classList.remove('hide');
  $('rTitle').onclick = () => { closeModal(); toTitle(); };
}
function toTitle() {
  G.state = 'title'; G.modal = null;
  resetRun(); builds.addPlace('fire', 0, 0, H(0, 0), { fuel: 100 });
  if (G.boats) { for (const b of G.boats) scene.remove(b); G.boats = null; }
  $('hud').classList.add('hide'); $('touch').classList.add('hide'); $('cross').classList.add('hide');
  buildTitle(); $('title').classList.remove('hide');
}

// ---------- HUD
const toastBox = $('toasts');
function toast(msg, cls = '') {
  const el = document.createElement('div'); el.className = 'toast ' + cls; el.textContent = msg; toastBox.appendChild(el);
  while (toastBox.children.length > 4) toastBox.firstChild.remove();
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = 0; setTimeout(() => el.remove(), 400); }, cls.includes('big') ? 3200 : 2800);
}
G.toast = toast;
function renderStats() {
  $('stats').innerHTML = [['hp', ICON.heart, 'var(--hp)'], ['st', ICON.bolt, 'var(--st)'], ['hu', ICON.food, 'var(--hu)'], ['wa', ICON.warm, 'var(--wa)']]
    .map(([k, ic, c]) => `<div class="bar">${ic}<div class="t"><i id="b_${k}" style="background:${c}"></i></div><span id="v_${k}"></span></div>`).join('') + '<div class="lives" id="statusL"></div>';
}
function updStats() {
  const set = (k, v, max) => { $('b_' + k).style.width = clamp(v / max * 100, 0, 100) + '%'; $('v_' + k).textContent = Math.ceil(v); };
  set('hp', G.hp, G.maxHp); set('st', G.st, G.maxSt); set('hu', G.hunger, 100); set('wa', G.warm, 100);
  const P = player.pos, tags = [];
  if (G.armor) tags.push('가죽 옷'); if (G.playerSafe()) tags.push('불빛 안'); if (builds.hasRoof(P.x, P.z, P.y)) tags.push('지붕 아래');
  if (G.hunger < 20) tags.push('굶주림'); if (G.warm < 25) tags.push('추위');
  $('statusL').textContent = tags.join(' · ');
  $('vig').style.opacity = G.hp < G.maxHp * 0.3 ? 0.6 + Math.sin(G.clock * 6) * 0.3 : 0;
  $('cold').style.opacity = G.warm < 25 ? (25 - G.warm) / 25 : 0;
}
function renderInv() {
  $('inv').innerHTML = INV_QUICK.map(k => `<div class="it" id="i_${k}" title="${ITEMS[k]}">${ICON[k]}<b>${G.inv[k] || 0}</b></div>`).join('');
  renderHotbar();
}
function popInv(k) { const el = $('i_' + k); if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } }
function renderHotbar() {
  if (!player) return;
  let h = '';
  if (G.buildMode) {
    const SL = buildSlots();
    h = SL.map((k, i) => {
      const cost = slotCost(k), kit = PLACE[k]?.kit;
      const ok = kit ? G.kits[k] > 0 : builds.canAfford(cost);
      const nm = PLACE[k] ? PLACE[k].name : PIECES[k].name;
      return `<div class="slot ${i === G.buildSlot ? 'on' : ''} ${ok ? '' : 'lock'}" data-hb="b${i}" title="${nm}: ${kit ? '설치물' : costText(cost)}"><span class="k">${i < 9 ? i + 1 : i === 9 ? 0 : ''}</span>${ICON[k === 'torch' ? 'torchpost' : k] || ''}${nm}${kit ? `<span class="n">${G.kits[k]}</span>` : ''}</div>`;
    }).join('') + `<div class="sep"></div><div class="slot on" data-hb="r" style="width:70px"><span class="k">R</span>${ICON[G.buildMat]}${MAT_NAME[G.buildMat]}</div><div class="slot ${G.demoMode ? 'on' : ''}" data-hb="x" style="width:70px${G.demoMode ? ';border-color:#ff6a50;box-shadow:0 0 12px #ff5a3a88' : ''}"><span class="k">X</span><svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 20l9-9" stroke="#c9a27a" stroke-width="2.6" stroke-linecap="round"/><path d="M11 5l5-2 5 5-2 5-3-3-3 1z" fill="#9aa0a8" stroke="#555" stroke-width="1"/></svg>철거</div>`;
    const k = SL[G.buildSlot] || 'wall', cost = slotCost(k);
    $('tip').innerHTML = `<b>${PLACE[k] ? PLACE[k].name : PIECES[k].name}</b><br>${PLACE[k]?.kit ? '보유 ' + (G.kits[k] || 0) : costText(cost)}<br><span class="kb">좌클릭</span>설치<br><span class="kb">우클릭 길게</span>철거<br><span class="kb">X</span>철거 모드<br><span class="kb">R</span>재료<br><span class="kb">B</span>나가기`;
  } else {
    h = G.hotbar.map((k, i) => { const E = EQUIP[k], W = WEAPONS[E.base]; const ammo = E.base === 'bow' ? (G.inv.arrow + G.inv.bronze_arrow + G.inv.iron_arrow) : E.base === 'sling' ? G.inv.stone : null; return `<div class="slot ${player.item === k ? 'on' : ''}" data-hb="w${i}" title="${E.name}"><span class="k">${i + 1}</span>${ICON[k] || ICON[W.icon] || ''}${E.name}${ammo !== null ? `<span class="n">${ammo}</span>` : ''}</div>`; }).join('')
      + `<div class="sep"></div><div class="slot ${player.offhand !== 'none' ? 'on' : ''}" data-hb="g"><span class="k">G</span>${player.offhand === 'none' ? '<span style="opacity:.5">보조손</span>' : (ICON[player.offItem] || ICON[player.offhand]) + (OFFHANDS[player.offItem]?.name || '')}</div>`
      + `<div class="slot" data-hb="q"><span class="k">Q</span>${ICON.cooked}먹기<span class="n">${FOOD_ORDER.reduce((a, k) => a + (G.inv[k] || 0), 0)}</span></div><div class="slot" data-hb="h"><span class="k">H</span>${ICON.poultice}치료<span class="n">${Object.keys(MEDS).reduce((a, k) => a + (G.inv[k] || 0), 0)}</span></div>`;
    $('tip').innerHTML = `<span class="kb">Tab</span>제작·가방<br><span class="kb">B</span>건축<br><span class="kb">E</span>채집·사용<br><span class="kb">M</span>지도<br><span class="kb">C</span>구르기<br><span class="kb">Esc</span>메뉴`;
  }
  $('bar').innerHTML = h;
}
function renderQuest() {
  const q = QUESTS[G.quest]; if (!q) return;
  const steps = q.steps.map(s => { const v = Math.min(s.n, s.v(G) || 0); const d = v >= s.n; return `<div style="opacity:${d ? 0.55 : 1}">${d ? '✔' : '◻'} ${esc(s.t)}${s.n > 1 ? ` <b>${v}/${s.n}</b>` : ''}</div>`; }).join('');
  const aq = Abyss.current(), side = aq ? `<div class="side"><b>심연 · ${Abyss.st().stage + 1}/${Abyss.CHAIN.length}</b><div style="font-weight:700;margin-bottom:2px">${esc(aq.title)}</div><div class="qsteps">${aq.steps.map(s => { const v = Math.min(s.n, s.v() || 0), d = v >= s.n; return `<div style="opacity:${d ? 0.55 : 1}">${d ? '✔' : '◻'} ${esc(s.t)}${s.n > 1 ? ` <b>${v}/${s.n}</b>` : ''}</div>`; }).join('')}</div></div>` : '';
  $('obj').innerHTML = `<b>${ACTS[q.act]} · ${G.quest + 1}/${QUESTS.length}</b><div style="font-weight:700;margin-bottom:2px">${esc(q.title)}</div><div class="qsteps">${steps}</div>${side}`;
}
// 지도: 섬 전체 배경 (1px = 1m)
const mini = $('mini'), mctx = mini.getContext('2d');
let mapBg = null;
const MAPC = { meadow: [125, 154, 62], forest: [62, 98, 40], hills: [150, 140, 108], swamp: [86, 96, 58], camp: [150, 120, 80], snow: [226, 232, 238], volcano: [70, 60, 56], beach: [214, 196, 140], canyon: [168, 110, 76] };
function buildMapBg() {
  const N = 400, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d');
  const img = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = i - 200, wz = j - 200, h = H(wx, wz), o = (j * N + i) * 4;
    let c3 = h < 0 ? (Math.hypot(wx + 62, wz - 24) < 38 ? [50, 70, 50] : [30, 80, 110]) : MAPC[zoneAt(wx, wz)] || MAPC.meadow;
    if (Math.hypot(wx - VOLC.x, wz - VOLC.z) < 9) c3 = [255, 100, 30];
    const sh = h > 0 ? clamp(0.82 + h * 0.025, 0.7, 1.35) : 1;
    img.data[o] = c3[0] * sh; img.data[o + 1] = c3[1] * sh; img.data[o + 2] = c3[2] * sh; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0); mapBg = c;
}
let mapAb = null;
function buildMapAb() {
  const N = 240, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N), CC = { glowwood: [30, 120, 110], crystal: [70, 80, 160], starlake: [30, 100, 120], temple: [90, 100, 130], abyss_gate: [90, 130, 140] };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const wx = AB.x + i - 120, wz = AB.z + j - 120, h = H(wx, wz), o = (j * N + i) * 4, w = h > 13, c3 = h < 0 ? [40, 200, 220] : w ? [14, 18, 32] : CC[zoneAt(wx, wz)], k = h > 0 && !w ? 0.75 + h * 0.05 : 1; for (let q = 0; q < 3; q++) img.data[o + q] = c3[q] * k; img.data[o + 3] = 255; }
  x.putImageData(img, 0, 0); mapAb = c;
}
function mapPOI() {
  if (G.under) return [[AZONES.abyss_gate.x, AZONES.abyss_gate.z + 4, '#c8e4ff', '섬으로'], [AZONES.temple.x, AZONES.temple.z, '#60e8ff', '잠긴 신전']];
  return [[world.den.x, world.den.z, '#e8dcc0', '곰 굴'], [world.summit.x, world.summit.z, '#ff8a3d', '봉화 터'], [world.lair.x, world.lair.z, '#6ad06a', '악어왕'], [world.peak.x, world.peak.z, '#f0d080', '여왕 둥지'], [world.dock.x, world.dock.z, '#7ac8ff', '선착장'], [Abyss.GATE.x, Abyss.GATE.z, Abyss.st().open ? '#60e8ff' : 'rgba(0,0,0,0)', Abyss.st().open ? '심연 입구' : ''], [world.mine.x, world.mine.z, '#d89a60', '광산'], [VOLC.x, VOLC.z, '#ff4020', '화산']];
}
function drawMapLayer(ctx, cx, cz, scale, W, Hh, full) {
  const X = (x) => W / 2 + (x - cx) * scale, Z = (z) => Hh / 2 + (z - cz) * scale;
  if (G.under) { if (!mapAb) buildMapAb(); ctx.drawImage(mapAb, X(AB.x - 120), Z(AB.z - 120), 240 * scale, 240 * scale); } else ctx.drawImage(mapBg, X(-200), Z(-200), 400 * scale, 400 * scale);
  ctx.fillStyle = '#d8b080';
  for (const sp of builds.pieces.values()) if (sp.kind === 'floor' || sp.kind === 'ramp') ctx.fillRect(X(sp.cx * CELL), Z(sp.cz * CELL), Math.max(2, CELL * scale), Math.max(2, CELL * scale));
  for (const pl of builds.places) { ctx.fillStyle = pl.kind === 'fire' ? (pl.lit ? '#ffa040' : '#6a5040') : pl.kind === 'bed' ? '#7ac8ff' : pl.kind === 'totem' ? '#80e0ff' : pl.kind === 'beacon' ? '#ff6020' : '#c8a070'; ctx.beginPath(); ctx.arc(X(pl.x), Z(pl.z), full ? 4 : 2.6, 0, 7); ctx.fill(); }
  ctx.font = '600 12px Pretendard, Noto Sans KR'; ctx.textAlign = 'center';
  for (const [x, z, c, n] of mapPOI()) { ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(x), Z(z), full ? 7 : 4, 0, 7); ctx.stroke(); if (full) { ctx.fillStyle = '#fff'; ctx.fillText(n, X(x), Z(z) - 11); } }
  if (!G.under) Ev.drawMap(ctx, X, Z, full);
  const t = questTarget(); if (t) { ctx.fillStyle = '#ffb060'; ctx.save(); ctx.translate(X(t.x), Z(t.z)); ctx.rotate(Math.PI / 4); ctx.fillRect(-4, -4, 8, 8); ctx.restore(); }
  for (const e of G.enemies) {
    if (e.dead || (!full && Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) > 60)) continue;
    if (full && (!e.isBoss || isAbyss(e.pos.x) !== !!G.under)) continue;
    ctx.fillStyle = e.c.passive ? '#ffffff' : e.isBoss ? '#ff3020' : '#ff7060';
    ctx.beginPath(); ctx.arc(X(e.pos.x), Z(e.pos.z), e.isBoss ? 3.5 : 1.8, 0, 7); ctx.fill();
  }
  ctx.save(); ctx.translate(X(player.pos.x), Z(player.pos.z)); ctx.rotate(-player.yaw + Math.PI);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function drawMap() {
  if (!mapBg) buildMapBg();
  mctx.clearRect(0, 0, 160, 160); mctx.save(); mctx.beginPath(); mctx.roundRect ? mctx.roundRect(0, 0, 160, 160, 8) : mctx.rect(0, 0, 160, 160); mctx.clip();
  mctx.fillStyle = G.under ? '#0e1220' : '#1e5a78'; mctx.fillRect(0, 0, 160, 160);
  drawMapLayer(mctx, player.pos.x, player.pos.z, 160 / 150, 160, 160, false);
  mctx.restore();
}
function openMap() {
  if (G.modal) return; if (!mapBg) buildMapBg();
  G.modal = 'map'; if (document.pointerLockElement) document.exitPointerLock();
  const S = Math.min(innerWidth - 60, innerHeight - 230, 640);
  $('sheet').innerHTML = `<h2 class="disp">${G.under ? '심연 지도' : '섬 지도'}</h2><p class="sub">${esc(ZONE_NAME[zoneAt(player.pos.x, player.pos.z)])} · 주황 마름모가 지금 여정의 목적지다.</p><canvas id="bigmap" width="${S}" height="${S}" style="width:${S}px;height:${S}px;border-radius:14px;display:block;margin:0 auto;background:#1e5a78"></canvas><div class="row"><button class="btn pri" id="closeM">닫기 (M)</button></div>`;
  const c = $('bigmap').getContext('2d'); if (G.under) { c.fillStyle = '#0e1220'; c.fillRect(0, 0, S, S); drawMapLayer(c, AB.x, AB.z, S / 240, S, S, true); } else drawMapLayer(c, 0, 0, S / 400, S, S, true);
  $('closeM').onclick = closeModal; $('modal').classList.remove('hide');
}
// 퀘스트 웨이포인트
const wp = document.createElement('div'); wp.id = 'wp'; $('hud').appendChild(wp);
const bossEl = $('boss');
const ehpPool = [];
function updHud(dt) {
  updStats();
  const ph = G.phase, phase = ph < 0.5 ? '낮' : ph < 0.6 ? '늦은 오후' : ph < 0.67 ? '황혼' : ph < 0.97 ? '밤' : '새벽';
  $('dayT').textContent = `${G.day}일째`; { const el = $('seaT'); if (el) el.textContent = Ev.hudLine(); }
  const toNight = ph < 0.67 ? Math.round((0.67 - ph) * DAY) : Math.round((1 - ph) * DAY);
  $('phT').textContent = `${phase} · ${ph < 0.67 ? '밤까지' : '새벽까지'} ${Math.floor(toNight / 60)}:${String(toNight % 60).padStart(2, '0')}`;
  $('phB').style.left = (ph * 100) + '%';
  const fire = builds.nearest('fire', player.pos.x, player.pos.z, 400) || builds.places.find(p => p.kind === 'fire');
  if (fire) { $('fireP').textContent = Math.round(fire.fuel) + '%'; $('fireF').style.width = fire.fuel + '%'; }
  $('zone').textContent = ZONE_NAME[zoneAt(player.pos.x, player.pos.z)];
  // 상호작용 안내
  interactTarget = G.buildMode || G.respawnT >= 0 ? null : findInteract();
  if (coarse) touchHud();
  const pe = $('prompt');
  if (G.buildMode && G.demolish && (G.demoMode || mouse.r)) { pe.classList.remove('hide'); const d = G.demolish; pe.innerHTML = d.locked ? esc(d.locked) : `<b style="color:#ff7a60">철거</b> ${esc(d.name)}${Object.keys(d.back).length ? ' · 회수 ' + esc(costText(d.back)) : d.kit ? ' · 키트 회수' : ''} · ${G.demoMode ? (coarse ? '공격 버튼' : '좌클릭') : '우클릭'} 길게${G.demolishT > 0 ? ' ' + Math.round(G.demolishT / DEMOLISH_HOLD * 100) + '%' : ''}`; }
  else if (G.buildMode && G.buildTarget) { pe.classList.remove('hide'); const k = buildSlots()[G.buildSlot] || 'wall'; const cost = slotCost(k); pe.innerHTML = `${esc(PLACE[k] ? PLACE[k].name : PIECES[k].name)} · ${esc(costText(cost))}${G.buildTarget.L ? ` · ${G.buildTarget.L + 1}층` : ''}`; }
  else if (interactTarget) { pe.classList.remove('hide'); pe.innerHTML = `<kbd>E</kbd>${esc(interactTarget.label)}`; }
  else pe.classList.add('hide');
  // 보스
  const b = G.boss && !G.boss.dead && Math.hypot(G.boss.pos.x - player.pos.x, G.boss.pos.z - player.pos.z) < 55 ? G.boss : null;
  bossEl.classList.toggle('hide', !b);
  if (b) { $('bossN').textContent = b.name + (b.vulnerable > 0 ? ' — 약점 노출!' : ''); $('bossF').style.width = (b.hp / b.maxHp * 100) + '%'; }
  if (G.finale && G.beacon) { bossEl.classList.remove('hide'); if (!b) { $('bossN').textContent = '봉화대'; $('bossF').style.width = (G.beacon.hp / G.beacon.maxHp * 100) + '%'; } }
  // 웨이포인트
  const t = questTarget(); const W = innerWidth, Hh = innerHeight;
  if (t) {
    const v = new THREE.Vector3(t.x, H(t.x, t.z) + 4, t.z).project(camera);
    let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * Hh;
    if (v.z > 1) { x = W - x; y = Hh - 60; }
    x = clamp(x, 40, W - 40); y = clamp(y, 140, Hh - 120);
    wp.style.display = 'block'; wp.style.transform = `translate(${x}px,${y}px)`;
    wp.innerHTML = `<i></i><span>${esc(t.name)} ${Math.round(Math.hypot(t.x - player.pos.x, t.z - player.pos.z))}m</span>`;
  } else wp.style.display = 'none';
  // 적 체력바
  let n = 0;
  for (const e of G.enemies) {
    if (e.dead || e.c.boss || G.clock - e.lastHit > 4) continue;
    const v = new THREE.Vector3(e.pos.x, e.pos.y + Math.min(e.c.size, 2.4) * 0.9 + 0.4, e.pos.z).project(camera);
    if (v.z > 1) continue;
    let el = ehpPool[n]; if (!el) { el = document.createElement('div'); el.className = 'ehp'; el.innerHTML = '<i></i>'; $('ftl').appendChild(el); ehpPool.push(el); }
    el.style.display = 'block'; el.style.left = ((v.x * 0.5 + 0.5) * W) + 'px'; el.style.top = ((-v.y * 0.5 + 0.5) * Hh) + 'px'; el.firstChild.style.width = (e.hp / e.maxHp * 100) + '%';
    n++;
  }
  for (let i = n; i < ehpPool.length; i++) ehpPool[i].style.display = 'none';
  const cross = $('cross'); cross.style.transform = `scale(${1 + player.charge * 0.8})`; cross.classList.toggle('aim', player.aim > 0.5 || player.charge > 0);
}

// ---------- 카메라
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
const camRay = new THREE.Raycaster();
// 1인칭/3인칭 (설정·V 키로 전환, 기기에 기억)
let fpMode = false; try { fpMode = localStorage.getItem('primalwild.fp') === '1'; } catch (e) { }
const fpEye = new THREE.Vector3(), _fwd = new THREE.Vector3();
function setFP(on, quiet) {
  fpMode = !!on; try { localStorage.setItem('primalwild.fp', fpMode ? '1' : '0'); } catch (e) { }
  camera.near = fpMode ? 0.06 : 0.1; camera.updateProjectionMatrix();
  $('xhair')?.classList.toggle('hide', !fpMode);
  if (fpMode) camPitch = clamp(camPitch - 0.35, -1.3, 1.3); else camPitch = clamp(camPitch, -0.6, 1.2);
  if (!quiet) toast(fpMode ? '1인칭 시점' : '3인칭 시점');
}
G.setFP = setFP;
function updateCamera(dt) {
  if (fpMode && player && !(G.dbg && G.dbg.camOv)) return updateCameraFP(dt);
  const sens = (coarse ? 0.0042 : 0.0026) * SET.sens;
  camYaw -= mouse.dx * sens; camPitch = clamp(camPitch + mouse.dy * sens, -0.6, 1.2);
  mouse.dx = mouse.dy = 0;
  const P = player.pos;
  const aim = player.aim || (player.charge > 0 ? 1 : 0);
  const dist = lerp(G.buildMode ? 6 : 4.6, 2.6, aim), side = lerp(0.75, 0.95, aim);
  const head = new THREE.Vector3(P.x, P.y + 1.65, P.z);
  const back = new THREE.Vector3(-Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), -Math.cos(camYaw) * Math.cos(camPitch));
  const right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
  let want = head.clone().addScaledVector(right, side);
  const dir = back.clone();
  let d = dist;
  camRay.set(want, dir); camRay.far = dist;
  const hits = camRay.intersectObjects(builds.group.children, true);
  if (hits.length) d = Math.max(0.6, hits[0].distance - 0.25);
  want.addScaledVector(dir, d);
  const gy = H(want.x, want.z) + 0.4; if (want.y < gy) want.y = gy;
  camPos.lerp(want, Math.min(1, dt * 18));
  if (camPos.distanceTo(want) > 8) camPos.copy(want);
  camera.position.copy(camPos);
  if (shakeAmt > 0) { camera.position.x += (Math.random() - 0.5) * shakeAmt * 0.4; camera.position.y += (Math.random() - 0.5) * shakeAmt * 0.4; shakeAmt = Math.max(0, shakeAmt - dt * 1.8); }
  camLook.copy(head).addScaledVector(right, side).addScaledVector(back, -10);
  camera.lookAt(camLook);
  camera.fov = lerp(camera.fov, aim > 0.5 ? SET.fov - 14 : SET.fov, dt * 8); camera.updateProjectionMatrix();
  const co = G.dbg && G.dbg.camOv; if (co) { camera.position.set(...co.p); camera.lookAt(...co.t); camera.fov = co.fov || 35; camera.updateProjectionMatrix(); }
}

function updateCameraFP(dt) {
  const sens = (coarse ? 0.0042 : 0.0026) * SET.sens;
  camYaw -= mouse.dx * sens; camPitch = clamp(camPitch + mouse.dy * sens, -1.3, 1.3);
  mouse.dx = mouse.dy = 0;
  const P = player.pos, hb = player.bones && player.bones.Head;
  // 눈 위치: 머리뼈 높이를 부드럽게 따라가고(걸음 흔들림은 줄여서), 몸통에 묻히지 않게 살짝 앞으로
  let ey = P.y + 1.62;
  if (hb) { hb.getWorldPosition(_fwd); ey = _fwd.y + 0.06; }
  const fx0 = Math.sin(camYaw), fz0 = Math.cos(camYaw);
  const want = fpEye.set(P.x + fx0 * 0.2, ey, P.z + fz0 * 0.2);
  if (camPos.distanceTo(want) > 3) camPos.copy(want);
  camPos.x = want.x; camPos.z = want.z; camPos.y = lerp(camPos.y, want.y, Math.min(1, dt * 14));
  camera.position.copy(camPos);
  if (shakeAmt > 0) { camera.position.x += (Math.random() - 0.5) * shakeAmt * 0.25; camera.position.y += (Math.random() - 0.5) * shakeAmt * 0.25; shakeAmt = Math.max(0, shakeAmt - dt * 1.8); }
  _fwd.set(fx0 * Math.cos(camPitch), -Math.sin(camPitch), fz0 * Math.cos(camPitch));
  camera.lookAt(camera.position.x + _fwd.x, camera.position.y + _fwd.y, camera.position.z + _fwd.z);
  const aim = player.aim || (player.charge > 0 ? 1 : 0);
  camera.fov = lerp(camera.fov, aim > 0.5 ? SET.fov - 12 : SET.fov + 10, dt * 8); camera.updateProjectionMatrix();
}
// 1인칭일 때 내 머리는 숨긴다 (카메라가 머릿속에 들어가 화면을 가리지 않게)
const LEGCLIP = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); G.LEGCLIP = LEGCLIP;   // 1인칭 다리 보이기용 (이 높이 아래만 그림)
function fpHead() {
  // 1인칭에선 내 몸(무기·방패 포함)을 화면에서 빼되 그림자에는 남긴다: 몸을 레이어 1로 옮기고, 해의 그림자 카메라만 레이어 1을 본다
  const on = !!player && fpMode && G.state === 'play' && !(G.dbg && G.dbg.camOv);
  fpHead.n = (fpHead.n || 0) + 1;
  if (player && (fpHead.on !== on || fpHead.p !== player || (on && fpHead.n % 30 === 0))) {   // 옷·장비가 새로 붙어도 30프레임 안에 숨긴다
    fpHead.on = on; fpHead.p = player;
    if (world && !fpHead.sh) { world.sun.shadow.camera.layers.enable(1); fpHead.sh = true; }
    // 내려다보면 다리·발은 보이게: 몸은 허벅지 중간 아래만 화면에 그리고(잘라내기 평면), 위쪽·손에 든 것은 그림자 전용
    if (on) renderer.localClippingEnabled = true;
    const inHand = new Set(); for (const h of [player.hand, player.lhand]) h && h.traverse(o => inHand.add(o));
    player.root.traverse(o => {
      if (!(o.isMesh || o.isSprite || o.isPoints)) return;
      const leg = on && o.isMesh && !inHand.has(o) && !o.material?.transparent;
      if (leg && !o.userData.fpc) { o.material = Array.isArray(o.material) ? o.material.map(m => { m = m.clone(); m.clippingPlanes = [LEGCLIP]; return m; }) : Object.assign(o.material.clone(), { clippingPlanes: [LEGCLIP] }); o.userData.fpc = 1; }
      o.layers.set(on && !leg ? 1 : 0);
    });
  }
  LEGCLIP.constant = on ? player.pos.y + 0.45 : 1e6;
  const xs = fpMode && G.state === 'play' && !G.modal; if (xs !== fpHead.x) { fpHead.x = xs; $('xhair')?.classList.toggle('hide', !xs); }
}

// ---------- 정령 짐승
function summonPet(kind) {
  const P = player.pos, a = player.yaw + Math.PI * 0.75;
  const p = new Pet(G, kind, P.x + Math.sin(a) * 2.5, P.z + Math.cos(a) * 2.5);
  G.pets.push(p); fx.burst(p.pos.x, p.pos.y + 0.8, p.pos.z, 40, 'spark'); sfx.level();
  toast(`${p.petName}이(가) 빛 속에서 나타났다! 곁에서 E로 명령할 수 있다`, 'big good');
  writeSave();
}
G.onBossLeash = (e) => { if (Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) < 70) toast(`${e.name}이(가) 추격을 멈추고 자기 영역으로 돌아간다`); };
G.onPetEvent = (p, ev, bag) => {
  if (ev === 'level') { toast(`${p.petName} Lv.${p.lv} — 손이 빨라졌다`, 'good'); sfx.level(); }
  else if (ev === 'tired') toast(`${p.petName}이(가) 지쳐 잠들었다. 먹이를 주면 다시 일한다`, 'warn');
  else if (ev === 'deliver') { Ev.petDelivered(Object.values(bag).reduce((a, b) => a + b, 0)); const t = Object.entries(bag).map(([k, v]) => `${ITEMS[k]} ${v}`).join(', '); if (Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z) < 60) toast(`${p.petName}이(가) 상자에 넣었다: ${t}`); }
};
function openPet(p) {
  if (G.modal) return;
  G.modal = 'pet'; if (document.pointerLockElement) document.exitPointerLock();
  const render = () => {
    const need = 12 + p.lv * 10, bagT = Object.entries(p.bag).filter(([, v]) => v > 0).map(([k, v]) => `${ICON[k] || ''}${ITEMS[k]} ${v}`).join(' · ') || '비어 있다';
    const foods = Object.keys(PET_FOOD).filter(k => G.inv[k] > 0);
    $('sheet').innerHTML = `<h2 class="disp">${esc(p.petName)} <span style="font-size:14px;color:var(--dim)">Lv.${p.lv}</span></h2>
      <p class="sub">${esc(p.P.desc)} · 일하는 반경 22m · 가방 ${p.cap}칸 · 한 번에 약 ${Math.round(p.workTime)}초</p>
      <div style="display:grid;gap:6px;margin:10px 0">
        <div>상태: <b>${esc(p.status())}</b></div>
        <div>기력 <div class="bar" style="display:inline-block;width:160px;height:8px;background:#333;border-radius:4px;vertical-align:middle"><i style="display:block;height:100%;width:${p.energy}%;background:#7fd88a;border-radius:4px"></i></div> ${Math.round(p.energy)}</div>
        <div>경험 ${p.xp}/${need}</div>
        <div>가방: ${bagT}</div>
      </div>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        <button class="btn pri" id="pWork">여기서 일해</button>
        <button class="btn" id="pFollow">따라와</button>
        <button class="btn" id="pTake" ${p.bagN ? '' : 'disabled'}>가방 받기</button>
        <button class="btn" id="pExp" ${p.energy >= 50 ? '' : 'disabled'} title="반나절 뒤 희귀 재료·보물 지도를 물어 온다">원정 보내기 (기력 40)</button>
      </div>
      <div style="margin-top:10px;font-size:13px">먹이 주기: ${foods.length ? foods.map(k => `<button class="btn" data-food="${k}" style="padding:6px 10px;min-height:34px">${ICON[k] || ''}${ITEMS[k]} +${PET_FOOD[k]} (${G.inv[k]})</button>`).join(' ') : '<span class="sub">줄 수 있는 음식이 없다 (고기·열매·버섯·요리)</span>'}</div>
      <p class="sub" style="margin-top:10px">일터 반경 32m 안에 나무 상자가 있으면 가방이 찰 때마다 알아서 넣는다.</p>
      <div class="row"><button class="btn" id="closeM">닫기</button></div>`;
    $('pWork').onclick = () => { p.setMode('work', player.pos); toast(`${p.petName}: 이 근처에서 일한다`); closeModal(); };
    $('pFollow').onclick = () => { p.setMode('follow'); toast(`${p.petName}: 따라간다`); closeModal(); };
    $('pExp').onclick = () => { if (Ev.sendExpedition(p)) closeModal(); };
    $('pTake').onclick = () => { const got = p.takeBag(G.inv); let n = 0; for (const k in got) { G.stats.got[k] = (G.stats.got[k] || 0) + got[k]; n += got[k]; } Ev.petDelivered(n); renderInv(); checkQuest(); render(); };
    $('sheet').querySelectorAll('[data-food]').forEach(b => b.onclick = () => { const k = b.dataset.food; if (G.inv[k] > 0 && p.energy < 100) { G.inv[k]--; p.feed(k); sfx.pick(); renderInv(); render(); } });
    $('closeM').onclick = closeModal;
  };
  render(); $('modal').classList.remove('hide');
}
function renderPets() {
  const el = $('petbox'); if (!el) return;
  if (!G.pets.length || G.state !== 'play') { el.classList.add('hide'); return; }
  el.classList.remove('hide');
  el.innerHTML = G.pets.map(p => `<div class="petrow">${ICON['pet_' + p.kind] || ''}<span><b>${esc(p.petName)}</b> Lv.${p.lv} · ${esc(p.status())}<br><span class="pd">가방 ${p.bagN}/${p.cap} · 기력 ${Math.round(p.energy)}</span></span></div>`).join('');
}
// ---------- 계정 (클라우드 저장)
function renderAcct() {
  let el = $('acct'); if (!el) return;
  const c = Cloud.cloud;
  if (c.name) {
    const st = c.status === 'sync' ? '동기화 중…' : c.status === 'err' ? '<span style="color:#ff8a6a">서버에 닿지 않음 — 로컬에 저장 중</span>' : c.lastSync ? '클라우드 저장 켜짐 ✓' : '클라우드 저장 켜짐';
    el.innerHTML = `<div class="acct-row"><span><b>${esc(c.name)}</b> · ${st}</span><button class="btn" id="acOut" style="min-height:34px;padding:6px 12px">로그아웃</button></div>`;
    $('acOut').onclick = async () => { await Cloud.logout(); renderAcct(); };
    return;
  }
  if (!el.dataset.open) {
    el.innerHTML = `<button class="btn" id="acOpen" style="width:100%">로그인 · 회원가입 <span style="color:var(--dim);font-size:12px">— 어느 기기에서든 이어하기</span></button>`;
    $('acOpen').onclick = () => { el.dataset.open = '1'; renderAcct(); };
    return;
  }
  el.innerHTML = `<form id="acForm" class="acct-form" autocomplete="on">
    <input id="acName" name="username" placeholder="아이디 (한글·영문·숫자 2~16자)" autocomplete="username" maxlength="16" required>
    <input id="acPw" name="password" type="password" placeholder="비밀번호 (6자 이상)" autocomplete="current-password" maxlength="72" required>
    <div class="acct-row"><button class="btn pri" type="submit" id="acIn">로그인</button><button class="btn" type="button" id="acReg">회원가입</button><button class="btn" type="button" id="acX">닫기</button></div>
    <div id="acMsg" class="acct-msg">로그인하면 저장이 서버에 자동으로 올라가서, 나갔다 와도·다른 기기에서도 그대로 이어진다.</div></form>`;
  const go = async (reg) => {
    const name = $('acName').value.trim(), pw = $('acPw').value;
    $('acMsg').textContent = reg ? '계정을 만드는 중…' : '로그인 중…';
    try { await Cloud.login(name, pw, reg); delete el.dataset.open; toast(reg ? `환영한다, ${name}` : `돌아왔구나, ${name}`, 'good'); buildTitle(); }
    catch (e) { $('acMsg').textContent = /fetch|network|Failed/i.test(e.message) ? '서버에 연결할 수 없다 (이 화면에서는 막혀 있을 수 있다)' : e.message; }
  };
  $('acForm').onsubmit = (e) => { e.preventDefault(); go(false); };
  $('acReg').onclick = () => { if ($('acForm').reportValidity()) go(true); };
  $('acX').onclick = () => { delete el.dataset.open; renderAcct(); };
}
Cloud.cloud.onChange = () => { if (G.state === 'title') renderAcct(); };
// 운영자가 서버에서 진행 상황을 고쳤을 때: 지금 하는 슬롯이면 덮어쓰지 않게 저장을 막고 다시 불러온다
Cloud.cloud.onGm = (slots) => {
  if (G.state === 'title') { buildTitle(); toast('운영자가 저장 데이터를 수정했다', 'good'); return; }
  if (slots.includes(G.slot)) { Cloud.cloud.gmBlock = true; toast('운영자가 진행 상황을 수정했다 — 잠시 뒤 다시 불러온다', 'big warn'); setTimeout(() => location.reload(), 2500); }
};
addEventListener('pagehide', () => { if (G.state === 'play' && G.respawnT < 0) writeSave(); Cloud.pushNow(true); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (G.state === 'play' && G.respawnT < 0) writeSave(); Cloud.pushNow(true); if (coarse && G.state === 'play' && !G.modal && !G.voyage) openPause(); } });
// ---------- 타이틀
let titleChar = 'primal-human';
let titleDisplay = [];
function buildTitle() {
  const save = readSave();
  let rec = {}; try { rec = JSON.parse(localStorage.getItem('primalwild.rec') || '{}'); } catch (e) { }
  $('chars').innerHTML = Object.entries(CHARS).map(([id, c]) => `<button class="card ${id === titleChar ? 'on' : ''}" data-c="${id}"><b class="disp">${c.name}</b><small>${c.title}</small><div class="st">체력 ${c.hp} · 기력 ${c.stam} · 속도 ${c.speed}</div><div class="st" style="color:var(--dim)">${c.desc}</div></button>`).join('');
  $('chars').querySelectorAll('.card').forEach(b => b.onclick = () => { titleChar = b.dataset.c; buildTitle(); });
  $('modes').innerHTML = `<div class="mode on" style="cursor:default"><b>4막 32장 · 돌에서 철까지</b><span>집을 짓고, 광석을 녹여 청동과 철을 두드리고, 섬의 왕들을 넘어 바다를 건너라.</span></div>`;
  // 저장 슬롯 3개
  const saves = [1, 2, 3].map(n => readSave(n));
  let box = $('slots');
  if (!box) { box = document.createElement('div'); box.id = 'slots'; box.style.cssText = 'display:grid;gap:6px;margin-top:8px'; $('startBtn').after(box); }
  box.innerHTML = saves.map((sv, i) => sv ? `<div style="display:flex;gap:6px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:6px 8px">
      <div style="flex:1;font-size:13px;line-height:1.3"><b>슬롯 ${i + 1}</b> · ${esc(CHARS[sv.char]?.name || '')} ${sv.day}일째<br><span style="color:var(--dim)">${esc(ACTS[QUESTS[sv.quest]?.act] || '')} · ${esc(QUESTS[sv.quest]?.title || '')}</span></div>
      <button class="btn pri" data-cont="${i + 1}" style="padding:8px 14px">이어하기</button><button class="btn" data-del="${i + 1}" style="padding:8px 10px" title="지우기">✕</button></div>` : '').join('');
  box.querySelectorAll('[data-cont]').forEach(b => b.onclick = () => { initAudio(); G.slot = +b.dataset.cont; const sv = readSave(G.slot); startGame(sv.char, sv); });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (b.dataset.armed) { try { localStorage.removeItem(slotKey(+b.dataset.del)); } catch (e) { } Cloud.markDeleted(+b.dataset.del); buildTitle(); } else { b.dataset.armed = 1; b.textContent = '지우기?'; } });
  const free = saves.findIndex(s => !s);
  $('startBtn').textContent = free >= 0 ? `새로운 여정 (슬롯 ${free + 1})` : '슬롯이 가득 찼다 — 하나를 지워라';
  renderAcct();
  $('record').textContent = rec.wins ? `귀환 ${rec.wins}회 · 최단 ${rec.fastest}일` : rec.bestDay ? `최장 생존 ${rec.bestDay}일` : '';
  $('startBtn').onclick = () => {
    initAudio();
    if (free < 0) { toast('저장 슬롯이 가득 찼다. 지울 슬롯의 ✕를 눌러라.', 'warn'); return; }
    G.slot = free + 1; startGame(titleChar, null);
  };
  $('setBtn').onclick = () => openSettings();
  $('helpBtn').onclick = () => { G.modal = 'help'; $('sheet').innerHTML = `<h2 class="disp">조작법</h2>${coarse ? HELP_TOUCH : HELP}<div class="row"><button class="btn pri" id="closeM">닫기</button></div>`; $('modal').classList.remove('hide'); $('closeM').onclick = () => { $('modal').classList.add('hide'); G.modal = null; }; };
  // 타이틀 장면: 두 생존자가 모닥불 곁에
  if (!titleDisplay.length) {
    for (const [id, x, z, yaw] of [['primal-human', -1.6, 1.9, 2.6], ['heroine-caveman', 1.7, 1.6, -2.5]]) {
      const p = new Player(scene, G.models, id); p.pos.set(x, H(x, z), z); p.yaw = yaw; titleDisplay.push(p);
      if (id === 'primal-human') { p.setWeapon('club'); } else { p.setWeapon('stone_spear'); }
    }
    titleDisplay[0].setOffhand('torch');
  }
}
function titleFrame(dt, t) {
  for (const p of titleDisplay) { p.root.visible = G.state === 'title'; if (G.state === 'title') p.updateAnim(dt, {}); }
  if (G.state !== 'title') return;
  const a = t * 0.05;
  camera.position.set(Math.sin(a) * 9, H(0, 0) + 3.2, Math.cos(a) * 9 + 1);
  camera.lookAt(0, H(0, 0) + 1.2, 0.8);
}

// ---------- 메인 루프
let last = performance.now(), acc = 0, mapT = 0, hudT = 0;
const STEP = 1 / 60;
const _rimN = new THREE.Color(0.55, 0.7, 1.0), _rimG = new THREE.Color(1, 0.6, 0.35);
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (G.state === 'play' && !G.modal) {
    acc += dt;
    let n = 0; while (acc >= STEP && n < 3) { step(STEP); acc -= STEP; n++; }
    if (n === 3) acc = 0;   // 느린 프레임에서 로직이 몰려 더 느려지는 악순환 방지
    // 자동 저장 (45초마다, 살아 있고 결전 중이 아닐 때)
    G.autoT = (G.autoT || 0) + dt;
    if (G.autoT > 45 && G.respawnT < 0 && !G.finale) { G.autoT = 0; writeSave(); }
    G.petHudT = (G.petHudT || 0) - dt; if (G.petHudT <= 0) { G.petHudT = 0.5; renderPets(); }
    player.updateAnim(dt, { sprint: player.sprinting, hasAmmo: !!bestArrow() });
    updateCamera(dt);
    vm.update(dt, player, fpMode && G.playerAlive() && !(G.dbg && G.dbg.camOv));
    fx.update(dt, innerWidth, innerHeight);
    hudT -= dt; if (hudT <= 0) { hudT = 0.08; updHud(dt); }
    mapT -= dt; if (mapT <= 0) { mapT = 0.25; drawMap(); }
    G.night = world.updateSky(G.phase, player.pos, dt); Ev.postSky(); Abyss.frame(dt); if (G.under) G.night = 0.5;
    RIM.color.value.setRGB(1, 0.86, 0.66).lerp(_rimN, G.night); RIM.strength.value = 0.3 - G.night * 0.16 + (world.skyU.golden.value || 0) * 0.25; RIM.color.value.lerp(_rimG, (world.skyU.golden.value || 0) * 0.6);
    let nearestFire = 99; for (const p of builds.places) if (p.kind === 'fire' && p.lit) { const dd = Math.hypot(p.x - player.pos.x, p.z - player.pos.z); if (dd < nearestFire) nearestFire = dd; }
    setAmbience(clamp(1 - nearestFire / 14, 0, 1), G.under ? 0.13 : 0.04 + G.night * 0.05);
    if (G.hp < G.maxHp * 0.25 && G.respawnT < 0) { G.heartT = (G.heartT || 0) - dt; if (G.heartT <= 0) { G.heartT = 1.1; sfx.heart(); } }
  } else if (G.state === 'sleep') {
    G.sleepFade += dt;
    const f = $('fade');
    if (G.sleepFade < 1.2) f.style.opacity = G.sleepFade / 1.2;
    else if (!G.slept) {
      G.slept = true;
      const cur = G.clock % DAY; G.clock += (DAY - cur) + DAY * 0.02;
      G.lastPhase = 0.99; phaseEvents(0.99, 0.02); G.lastPhase = 0.02; G.phase = 0.02;
      G.hunger = Math.max(5, G.hunger - 22); G.hp = Math.min(G.maxHp, G.hp + G.maxHp * 0.5); G.warm = 100;
      for (const e of G.enemies) { if (e.raider) e.remove = true; else if (e.aggro) e.aggro = false; }
      writeSave();
    } else if (G.sleepFade < 3) f.style.opacity = 1 - (G.sleepFade - 1.8) / 1.2;
    else { f.style.opacity = 0; G.state = 'play'; G.sleepFade = 0; G.slept = false; toast('푹 잤다. 몸이 가볍다.', 'good'); }
    G.night = world.updateSky(G.phase ?? 0.02, player.pos, dt);
  } else if (G.state === 'ending') {
    G.endT += dt;
    const s = { x: world.dock.x, y: 3, z: world.dock.z }; if (G.canoeObj) { G.canoeObj.position.z = world.dock.z + 4 + Math.max(0, G.endT - 3) * 3; G.canoeObj.position.y = 0.15 + Math.sin(G.endT * 2) * 0.1; }
    for (const b of G.boats) { b.position.z -= dt * 5.5 * (G.endT < 7 ? 1 : 0.2); b.position.y = 0.2 + Math.sin(G.endT * 2 + b.position.z) * 0.15; }
    const k = Math.min(1, G.endT / 9);
    camera.position.set(s.x - 14 + k * 6, s.y + 5 - k * 1.5, s.z - 12 + k * 4);
    camera.lookAt(s.x, 1.5, s.z + 20 + k * 25);
    G.clock += dt * 0.6; G.phase = (G.clock % DAY) / DAY;
    G.night = world.updateSky(G.phase, player.pos, dt); builds.update(dt, G.night, player.pos);
    fx.update(dt, innerWidth, innerHeight);
  } else if (G.state === 'title') {
    titleFrame(dt, now / 1000);
    G.night = world.updateSky(0.585, new THREE.Vector3(0, 0, 0), dt);
    builds.update(dt, 0.4, new THREE.Vector3());
    fx.update(dt, innerWidth, innerHeight);
  } else if (G.modal && player) {
    // 일시정지 중에도 화면은 그린다
  }
  renderFrame();
}

// 디버그·테스트용 진입점
// 테스트용: 건축 모드와 같은 규칙으로 설치
function dbgPlace(kind, a) {
  const cost = slotCost(kind); const kit = PLACE[kind]?.kit;
  if (kit ? !(G.kits[kind] > 0) : !builds.canAfford(cost)) return 'noafford';
  let t;
  if (PLACE[kind]) t = { place: true, kind, x: a.x, z: a.z, y: builds.groundAt(a.x, a.z, H(a.x, a.z) + 0.6), ok: true };
  else { t = builds.spec(kind, Object.assign({ mat: G.buildMat }, a)); if (builds.pieces.has(t.key)) return 'occupied'; }
  if (kit) G.kits[kind]--; else builds.pay(cost);
  if (t.place) { builds.addPlace(kind, t.x, t.z, t.y, {}); G.stats.placed[kind] = (G.stats.placed[kind] || 0) + 1; if (kind === 'bench') G.benchEver = true; if (kind === 'furnace') G.flags.furnace = true; if (kind === 'anvil') G.flags.anvilBuilt = true; }
  else { builds.addPiece(t); G.stats.built[kind]++; G.stats.builtMat[G.buildMat] = (G.stats.builtMat[G.buildMat] || 0) + 1; if (kind === 'floor' && t.L >= 1) G.stats.roof = true; }
  checkBed(); return 'ok';
}
G.Ev = Ev; G.renderFrame = () => renderFrame();
G.Sea = Sea; G.buildCanoe = () => buildCanoe(); G.startEnding = () => startEnding();
G.dbg = { demTarget: () => demolishTarget(builds.aimHit(camera, 20), player.pos), setChar: (id) => { if (G.charId === id) return; const ps = player.pos.clone(); scene.remove(player.root); player = new Player(scene, G.models, id); G.player = player; G.charId = id; player.groundFn = (x, z, y) => builds.groundAt(x, z, y); player.pos.copy(ps); }, renderer: () => renderer, camera: () => camera, scene: () => scene, refresh: () => { interactTarget = findInteract(); return interactTarget; }, place: dbgPlace, nearStations, step, craft, interact, startFinale, toggleBuild, eat, spawn, setCam: (y, p) => { camYaw = y; camPitch = p; }, keys, mouse, pressed, builds: () => builds, writeSave, buildBeacon, victory };

// ---------- 시작
const VER = 'v5.6.2';
function bootError(e, diag) {
  console.error(e); const l = $('load'); l.classList.remove('hide'); const b = l.querySelector('.box');
  b.innerHTML = `<h1 class="disp">원시의 경계</h1><p>게임을 여는 중에 문제가 생겼다.</p><p style="font-size:12px;opacity:.7;max-width:420px;margin:8px auto;word-break:break-all">${String(e && e.message || e).replace(/</g, '&lt;').slice(0, 220)}</p>${diag ? `<p style="font-size:11px;opacity:.55;max-width:460px;margin:6px auto 14px;word-break:break-all">${diag.replace(/</g, '&lt;')}</p>` : ''}<button class="btn pri" id="reBoot">다시 불러오기</button>`; $('reBoot').onclick = () => location.reload();
}
// 그래픽 장치가 끊기면(드라이버 재시작 등) 하얗거나 검은 화면에 갇히지 않고 안내한다
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); if (G.lost) return; G.lost = true; try { if (G.state === 'play') writeSave(); } catch (_) { }
  let s = {}; try { s = JSON.parse(localStorage.getItem('primalwild.safe') || '{}'); } catch (_) { } const now = Date.now(), n = now - (s.t || 0) < 180000 ? (s.n | 0) + 1 : 1, lv = Math.min(2, SAFE + 1);
  try { localStorage.setItem('primalwild.safe', JSON.stringify({ v: 56, lv, t: now, n })); } catch (_) { }
  const diag = `${VER} · 안전 ${SAFE} · ${G.state || '준비'} · ${G.step || '-'} · ${(performance.now() / 1000).toFixed(0)}초 · ${GPU.slice(0, 80)}`;
  if (n <= 2) { bootError(new Error('그래픽 장치가 잠시 멈췄다. 더 가벼운 화면으로 다시 여는 중…'), diag); setTimeout(() => location.reload(), 3000); }
  else bootError(new Error('그래픽 장치가 자꾸 멈춘다. 게임이 열린 다른 탭을 닫고 크롬을 껐다 켠 뒤 다시 열어 줘. 아래 글자를 찍어서 보내 주면 원인을 찾을 수 있다.'), diag);
});
// 자가 점검: 화면이 통째로 하얗게 나오면 후처리를 끄고 단순한 그리기로 돌아간다
function selfCheck() {
  try { if (!post || quality.noPost) return; renderFrame(); const c = document.createElement('canvas'); c.width = 32; c.height = 18; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(renderer.domElement, 0, 0, 32, 18); const d = x.getImageData(0, 0, 32, 18).data; let w = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) w++;
    if (w > 32 * 18 * 0.85) { console.warn('하얀 화면 감지 — 후처리를 끈다'); quality.noPost = true; } } catch (e) { }
}
(async () => {
  const fade = document.createElement('div'); fade.id = 'fade'; document.body.appendChild(fade);
  try {
  await Promise.all([loadModels(), loadTextures()]);   // 모델과 질감을 동시에 받는다
  $('lmsg').textContent = '섬을 만드는 중…';
  await new Promise(r => setTimeout(r, 30));
  setupWorld();
  builds.addPlace('fire', 0, 0, H(0, 0), { fuel: 100 });
  G.state = 'title';
  buildTitle();
  if (Cloud.loggedIn()) Cloud.sync().then(ch => { if (G.state === 'title') buildTitle(); });
  // 그래픽 준비를 잘게 나눠서: 하늘 굽기 → 셰이더·텍스처 → 그림자. 첫 화면에 일이 몰리지 않는다
  { const bar = (k, t) => { $('lmsg').textContent = t; $('lfill').style.width = Math.round(k * 100) + '%'; };
    camera.position.set(0, H(0, 0) + 3.2, 10); camera.lookAt(0, H(0, 0) + 1.2, 0.8); camera.updateMatrixWorld(); world.updateSky(0.585, new THREE.Vector3(), 0); world.cull(camera); world.cull(camera);
    G.step = '하늘 셰이더'; await Promise.race([renderer.compileAsync(world.skyBakeScene, world.skyBakeCam).catch(() => { }), new Promise(r => setTimeout(r, 15000))]);
    const nb = world.skyBandN(); for (let i = 0; i < nb; i++) { G.step = `하늘 ${i}/${nb}`; world.bakeSky(renderer); bar(i / nb * 0.3, '하늘을 그리는 중…'); await gpuIdle(); }
    await warm(scene, { onProg: (a, n) => bar(0.3 + a / n * 0.65, `빛과 그림자를 준비하는 중… ${a}/${n}`) });
    G.step = '첫 화면'; if (!G.lost) { renderer.shadowMap.needsUpdate = true; renderFrame(); await gpuIdle(); } }
  if (G.lost) return;
  $('load').classList.add('hide'); if (G.state === 'title') $('title').classList.remove('hide');
  G.step = '타이틀'; requestAnimationFrame(frame); setTimeout(selfCheck, 1500);
  } catch (e) { if (!G.lost) bootError(e); }
})();
