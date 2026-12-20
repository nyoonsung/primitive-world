// 클라우드 저장: 로그인하면 저장 슬롯 3개와 기록을 서버(Cloudflare Workers + D1)에 자동으로 맞춘다.
// 같은 슬롯이 양쪽에 있으면 더 최근에 저장된 쪽이 이긴다. 서버에 닿지 않아도 게임은 그대로 로컬 저장으로 돈다.
const WORKER = 'https://primitive-world.nyoonsung0412.workers.dev';
const qApi = new URLSearchParams(location.search).get('api');
export const API = qApi != null ? qApi : /workers\.dev$/.test(location.hostname) ? '' : WORKER;
const TK = 'primalwild.auth', TOMB = 'primalwild.tomb', REC = 'primalwild.rec', GMACK = 'primalwild.gmack';
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } },
};
let auth = null; try { auth = JSON.parse(ls.get(TK) || 'null'); } catch (e) { }
export const cloud = { name: auth?.name || null, status: auth ? 'idle' : 'off', lastSync: 0, onChange: null, onGm: null, gmBlock: false };
let slotKey = (n) => 'slot' + n;
export function setSlotKey(fn) { slotKey = fn; }

const emit = () => { try { cloud.onChange?.(); } catch (e) { } };
async function call(method, path, body, keepalive) {
  const h = { 'Content-Type': 'application/json' };
  if (auth?.token) h.Authorization = 'Bearer ' + auth.token;
  const r = await fetch(API + path, { method, headers: h, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body), keepalive: !!keepalive });
  let j = null; try { j = await r.json(); } catch (e) { }
  if (r.status === 401 && path !== '/api/login') { setAuth(null); }
  if (!r.ok || !j?.ok) throw new Error(j?.error || ('서버 응답 ' + r.status));
  return j;
}
function setAuth(a) { auth = a; cloud.name = a?.name || null; cloud.status = a ? 'idle' : 'off'; if (a) ls.set(TK, JSON.stringify(a)); else ls.del(TK); emit(); }

const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
function tombs() { return parse(ls.get(TOMB)) || {}; }
export function markDeleted(n) { const t = tombs(); t[n] = Date.now(); ls.set(TOMB, JSON.stringify(t)); pushSoon(); }
function localBlob() {
  const slots = {}, tomb = tombs();
  for (const n of [1, 2, 3]) slots[n] = parse(ls.get(slotKey(n)));
  return { v: 1, slots, tomb, rec: parse(ls.get(REC)) || {}, gmAck: parse(ls.get(GMACK)) || {} };
}
// 서버 것과 로컬 것을 슬롯별로 합친다 (최신 우선, 지운 기록도 시간으로 비교)
function merge(remote, gm = {}) {
  const loc = localBlob();
  if (!remote) return { blob: loc, changed: false, gmSlots: [] };
  let changed = false; const gmSlots = [], ack = loc.gmAck;
  // 운영자가 고친 슬롯은 시간과 상관없이 서버 것을 받는다
  for (const n of [1, 2, 3]) if ((gm[n] || 0) > (ack[n] || 0)) {
    const R = remote.slots?.[n]; if (R) ls.set(slotKey(n), JSON.stringify(R)); else ls.del(slotKey(n));
    ack[n] = gm[n]; gmSlots.push(n); changed = true;
  }
  if (gmSlots.length) { ls.set(GMACK, JSON.stringify(ack)); loc.slots = localBlob().slots; for (const n of gmSlots) loc.tomb[n] = Math.max(loc.tomb[n] || 0, remote.tomb?.[n] || 0); }
  const tomb = { ...(remote.tomb || {}) };
  for (const n of [1, 2, 3]) {
    const L = loc.slots[n], R = remote.slots?.[n];
    const lt = Math.max(L?.savedAt || 0, loc.tomb[n] || 0), rt = Math.max(R?.savedAt || 0, remote.tomb?.[n] || 0);
    if (gmSlots.includes(n)) { tomb[n] = Math.max(loc.tomb[n] || 0, remote.tomb?.[n] || 0); continue; }
    if (rt > lt) {
      if (R && (R.savedAt || 0) >= (remote.tomb?.[n] || 0)) { ls.set(slotKey(n), JSON.stringify(R)); } else ls.del(slotKey(n));
      changed = true;
    }
    tomb[n] = Math.max(loc.tomb[n] || 0, remote.tomb?.[n] || 0);
  }
  ls.set(TOMB, JSON.stringify(tomb));
  // 기록은 좋은 쪽을 남긴다 (운영자가 기록을 고쳤으면 그대로)
  const a = loc.rec || {}, b = remote.rec || {};
  if ((gm.rec || 0) > (ack.rec || 0)) { ack.rec = gm.rec; ls.set(GMACK, JSON.stringify(ack)); ls.set(REC, JSON.stringify(b)); return { blob: localBlob(), changed: true, gmSlots }; }
  const rec = { bestDay: Math.max(a.bestDay || 0, b.bestDay || 0), wins: Math.max(a.wins || 0, b.wins || 0) };
  const f = Math.min(a.fastest || 999, b.fastest || 999); if (f < 999) rec.fastest = f;
  if (JSON.stringify(rec) !== JSON.stringify(a)) { ls.set(REC, JSON.stringify(rec)); changed = true; }
  return { blob: localBlob(), changed, gmSlots };
}

export async function login(name, password, register) {
  const j = await call('POST', register ? '/api/register' : '/api/login', { name, password });
  setAuth({ name: j.name, token: j.token });
  return sync();
}
export async function logout() { try { await call('POST', '/api/logout'); } catch (e) { } setAuth(null); }
// 서버에서 받아 합치고, 합친 결과를 다시 올린다. 로컬이 바뀌었으면 true
export async function sync() {
  if (!auth) return false;
  cloud.status = 'sync'; emit();
  try {
    const j = await call('GET', '/api/save');
    const { blob, changed, gmSlots } = merge(j.data, j.gm || {});
    await call('PUT', '/api/save', blob);
    cloud.status = 'ok'; cloud.lastSync = Date.now(); emit();
    if (gmSlots.length) try { cloud.onGm?.(gmSlots); } catch (e) { }
    return changed;
  } catch (e) { if (auth) { cloud.status = 'err'; cloud.err = e.message; emit(); } return false; }
}
// 저장할 때마다 부른다: 몇 초 모아서 한 번에 올림 (최소 간격 15초)
let timer = 0, lastPush = 0, busy = false, again = false;
export function pushSoon() {
  if (!auth || timer) return;
  const wait = Math.max(3000, 15000 - (Date.now() - lastPush));
  timer = setTimeout(() => { timer = 0; pushNow(); }, wait);
}
export async function pushNow(keepalive) {
  if (!auth) return;
  if (busy && !keepalive) { again = true; return; }
  busy = true; lastPush = Date.now();
  const body = JSON.stringify(localBlob());
  try {
    const j = await call('PUT', '/api/save', body, keepalive && body.length < 60000);
    cloud.status = 'ok'; cloud.lastSync = Date.now(); emit();
    if (j.gmPending && !keepalive) { busy = false; await sync(); return; }
  } catch (e) { if (auth) { cloud.status = 'err'; cloud.err = e.message; emit(); } }
  busy = false; if (again) { again = false; pushSoon(); }
}
export const loggedIn = () => !!auth;
