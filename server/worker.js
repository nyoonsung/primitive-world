// 원시의 경계 — 게임 서버 (Cloudflare Workers + D1)
// /api/*  : 회원가입·로그인·저장 동기화
// 그 외   : GitHub Pages 의 게임 파일을 받아 캐시해서 그대로 내준다
const ORIGIN = 'https://nyoonsung.github.io/primitive-world';
const SESSION_DAYS = 60;
const MAX_SAVE = 4 * 1024 * 1024; // 압축 전 4MB
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });
const err = (msg, status = 400) => json({ ok: false, error: msg }, status);

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
async function pbkdf2(pw, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256));
}
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
function safeEq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
async function gzip(text) { return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); }
async function gunzip(buf) { if (!(buf instanceof ArrayBuffer) && !ArrayBuffer.isView(buf)) buf = new Uint8Array(buf); return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }

const NAME_RE = /^[가-힣a-zA-Z0-9_]{2,16}$/;

async function newSession(env, uid) {
  const tok = hex(crypto.getRandomValues(new Uint8Array(32)));
  const exp = Date.now() + SESSION_DAYS * 864e5;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)').bind(await sha(tok), uid, exp).run();
  return tok;
}
async function auth(req, env) {
  const h = req.headers.get('Authorization') || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!/^[0-9a-f]{64}$/.test(tok)) return null;
  const th = await sha(tok);
  const row = await env.DB.prepare('SELECT s.user_id, s.expires, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').bind(th).first();
  if (!row || row.expires < Date.now()) return null;
  // 쓰는 동안은 만료를 뒤로 민다 (하루에 한 번만 기록)
  if (row.expires - Date.now() < (SESSION_DAYS - 1) * 864e5) await env.DB.prepare('UPDATE sessions SET expires = ? WHERE token_hash = ?').bind(Date.now() + SESSION_DAYS * 864e5, th).run();
  return { id: row.user_id, name: row.name, th };
}
async function body(req) { try { return await req.json(); } catch (e) { return {}; } }

async function api(req, env, path) {
  const m = req.method;
  if (path === '/api/register' && m === 'POST') {
    const { name, password } = await body(req);
    if (!NAME_RE.test(name || '')) return err('아이디는 2~16자의 한글·영문·숫자·_ 만 쓸 수 있다');
    if (typeof password !== 'string' || password.length < 6 || password.length > 72) return err('비밀번호는 6~72자');
    const exists = await env.DB.prepare('SELECT 1 FROM users WHERE name = ? COLLATE NOCASE').bind(name).first();
    if (exists) return err('이미 있는 아이디다', 409);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const r = await env.DB.prepare('INSERT INTO users (name, salt, hash, created) VALUES (?, ?, ?, ?)').bind(name, hex(salt), await pbkdf2(password, salt), Date.now()).run();
    const uid = r.meta.last_row_id;
    return json({ ok: true, name, token: await newSession(env, uid) });
  }
  if (path === '/api/login' && m === 'POST') {
    const { name, password } = await body(req);
    if (!NAME_RE.test(name || '') || typeof password !== 'string') return err('아이디 또는 비밀번호가 틀렸다', 401);
    const since = Date.now() - 10 * 60e3;
    const fails = await env.DB.prepare('SELECT COUNT(*) AS c FROM login_fail WHERE name = ? COLLATE NOCASE AND ts > ?').bind(name, since).first();
    if (fails && fails.c >= 8) return err('로그인 시도가 너무 많다. 10분 뒤에 다시 해라', 429);
    const u = await env.DB.prepare('SELECT id, name, salt, hash FROM users WHERE name = ? COLLATE NOCASE').bind(name).first();
    const h = await pbkdf2(password, u ? unhex(u.salt) : new Uint8Array(16));
    if (!u || !safeEq(h, u.hash)) {
      await env.DB.prepare('INSERT INTO login_fail (name, ts) VALUES (?, ?)').bind(name, Date.now()).run();
      return err('아이디 또는 비밀번호가 틀렸다', 401);
    }
    return json({ ok: true, name: u.name, token: await newSession(env, u.id) });
  }
  const me = await auth(req, env);
  if (!me) return err('로그인이 필요하다', 401);
  if (path === '/api/me' && m === 'GET') return json({ ok: true, name: me.name });
  if (path === '/api/logout' && m === 'POST') { await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(me.th).run(); return json({ ok: true }); }
  if (path === '/api/save' && m === 'GET') {
    const row = await env.DB.prepare('SELECT data, updated FROM saves WHERE user_id = ?').bind(me.id).first();
    if (!row) return json({ ok: true, data: null, updated: 0 });
    return json({ ok: true, data: JSON.parse(await gunzip(row.data)), updated: row.updated });
  }
  if (path === '/api/save' && (m === 'PUT' || m === 'POST')) {
    const text = await req.text();
    if (text.length > MAX_SAVE) return err('저장 데이터가 너무 크다', 413);
    let d; try { d = JSON.parse(text); } catch (e) { return err('저장 형식 오류'); }
    if (!d || typeof d !== 'object') return err('저장 형식 오류');
    const now = Date.now();
    await env.DB.prepare('INSERT INTO saves (user_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
      .bind(me.id, new Uint8Array(await gzip(text)), now).run();
    return json({ ok: true, updated: now });
  }
  return err('없는 주소', 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      try { return await api(req, env, url.pathname); }
      catch (e) { return err('서버 오류', 500); }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    // 게임 파일: GitHub Pages 에서 받아 캐시 (html·js·json 은 짧게, 모델·텍스처는 길게)
    let p = url.pathname; if (p.endsWith('/')) p += 'index.html';
    const short = /\.(html|js|json)$/.test(p);
    const r = await fetch(ORIGIN + p + url.search, { cf: { cacheEverything: true, cacheTtl: short ? 60 : 86400 } });
    const h = new Headers(r.headers);
    h.set('Cache-Control', short ? 'no-cache' : 'public, max-age=86400');
    h.delete('x-github-request-id'); h.delete('via');
    return new Response(r.body, { status: r.status, headers: h });
  },
  async scheduled(ev, env) {
    await env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(Date.now()).run();
    await env.DB.prepare('DELETE FROM login_fail WHERE ts < ?').bind(Date.now() - 864e5).run();
  },
};
