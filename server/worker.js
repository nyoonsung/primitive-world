// 원시의 경계 — 게임 서버 (Cloudflare Workers + D1)
// /api/*  : 회원가입·로그인·저장 동기화
// 그 외   : GitHub Pages 의 게임 파일을 받아 캐시해서 그대로 내준다
const ORIGIN = 'https://nyoonsung.github.io/primitive-world';
const SESSION_DAYS = 60;
const MAX_SAVE = 4 * 1024 * 1024; // 압축 전 4MB
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-GM-Key',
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
  const row = await env.DB.prepare('SELECT s.user_id, s.expires, u.name, u.banned FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').bind(th).first();
  if (!row || row.expires < Date.now() || row.banned) return null;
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
    const u = await env.DB.prepare('SELECT id, name, salt, hash, banned FROM users WHERE name = ? COLLATE NOCASE').bind(name).first();
    const h = await pbkdf2(password, u ? unhex(u.salt) : new Uint8Array(16));
    if (!u || !safeEq(h, u.hash)) {
      await env.DB.prepare('INSERT INTO login_fail (name, ts) VALUES (?, ?)').bind(name, Date.now()).run();
      return err('아이디 또는 비밀번호가 틀렸다', 401);
    }
    if (u.banned) return err('운영자에 의해 이용이 정지된 계정이다', 403);
    return json({ ok: true, name: u.name, token: await newSession(env, u.id) });
  }
  if (path.startsWith('/api/gm/')) return gmApi(req, env, path);
  const me = await auth(req, env);
  if (!me) return err('로그인이 필요하다', 401);
  if (path === '/api/me' && m === 'GET') return json({ ok: true, name: me.name });
  if (path === '/api/logout' && m === 'POST') { await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(me.th).run(); return json({ ok: true }); }
  if (path === '/api/save' && m === 'GET') {
    const row = await env.DB.prepare('SELECT data, updated, gm FROM saves WHERE user_id = ?').bind(me.id).first();
    if (!row) return json({ ok: true, data: null, updated: 0, gm: {} });
    return json({ ok: true, data: JSON.parse(await gunzip(row.data)), updated: row.updated, gm: parseJ(row.gm) });
  }
  if (path === '/api/save' && (m === 'PUT' || m === 'POST')) {
    const text = await req.text();
    if (text.length > MAX_SAVE) return err('저장 데이터가 너무 크다', 413);
    let d; try { d = JSON.parse(text); } catch (e) { return err('저장 형식 오류'); }
    if (!d || typeof d !== 'object') return err('저장 형식 오류');
    const now = Date.now();
    // 운영자가 고친 슬롯을 아직 받지 않은 기기의 저장은 그 슬롯만 무시한다 (운영자 수정이 덮이지 않게)
    const old = await env.DB.prepare('SELECT data, gm FROM saves WHERE user_id = ?').bind(me.id).first();
    let pending = false;
    if (old) {
      const gm = parseJ(old.gm), ack = d.gmAck || {};
      const stale = Object.keys(gm).filter(n => gm[n] > (ack[n] || 0));
      if (stale.length) {
        const od = JSON.parse(await gunzip(old.data));
        d.slots = d.slots || {}; d.tomb = d.tomb || {};
        for (const n of stale) { if (n === 'rec') { d.rec = od.rec || {}; continue; } d.slots[n] = od.slots?.[n] ?? null; d.tomb[n] = od.tomb?.[n] || 0; }
        pending = true;
      }
    }
    const text2 = pending ? JSON.stringify(d) : text;
    await env.DB.prepare('INSERT INTO saves (user_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated')
      .bind(me.id, new Uint8Array(await gzip(text2)), now).run();
    return json({ ok: true, updated: now, gmPending: pending });
  }
  return err('없는 주소', 404);
}

// ---------- 운영자(GM) 기능: /gm 페이지 + /api/gm/*  (Worker 비밀값 GM_KEY 로 인증)
const parseJ = (s) => { try { return s ? JSON.parse(s) : {}; } catch (e) { return {}; } };
const ipOf = (req) => req.headers.get('CF-Connecting-IP') || 'x';
async function gmLog(env, req, action, target, detail) {
  try { await env.DB.prepare('INSERT INTO gm_log (ts, ip, action, target, detail) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), ipOf(req), action, target ?? null, detail ? String(detail).slice(0, 500) : null).run(); } catch (e) { }
}
async function readSaveRow(env, uid) {
  const row = await env.DB.prepare('SELECT data, updated, gm FROM saves WHERE user_id = ?').bind(uid).first();
  if (!row) return { data: { v: 1, slots: { 1: null, 2: null, 3: null }, tomb: {}, rec: {} }, updated: 0, gm: {}, exists: false };
  return { data: JSON.parse(await gunzip(row.data)), updated: row.updated, gm: parseJ(row.gm), exists: true };
}
const slotSum = (s) => s ? { day: s.day, quest: s.quest, won: !!s.won, char: s.char, savedAt: s.savedAt || 0, hp: s.hp } : null;
async function gmApi(req, env, path) {
  const m = req.method, ip = ipOf(req);
  const since = Date.now() - 10 * 60e3;
  const fails = await env.DB.prepare('SELECT COUNT(*) AS c FROM login_fail WHERE name = ? AND ts > ?').bind('gm:' + ip, since).first();
  if (fails && fails.c >= 10) return err('시도가 너무 많다. 10분 뒤에 다시', 429);
  const key = req.headers.get('X-GM-Key') || '';
  if (!env.GM_KEY || env.GM_KEY.length < 16 || !safeEq(await sha(key), await sha(env.GM_KEY))) {
    await env.DB.prepare('INSERT INTO login_fail (name, ts) VALUES (?, ?)').bind('gm:' + ip, Date.now()).run();
    return err('운영자 키가 틀렸다', 401);
  }
  const b = m === 'POST' ? await body(req) : {};
  const url = new URL(req.url);
  const uidOf = async (id) => { const u = await env.DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(+id).first(); if (!u) throw Object.assign(new Error('없는 계정'), { code: 404 }); return u; };
  try {
    if (path === '/api/gm/check') return json({ ok: true });
    if (path === '/api/gm/stats') {
      const now = Date.now();
      const r = await env.DB.batch([
        env.DB.prepare('SELECT COUNT(*) AS c FROM users'), env.DB.prepare('SELECT COUNT(*) AS c FROM saves'),
        env.DB.prepare('SELECT COUNT(DISTINCT user_id) AS c FROM sessions WHERE expires > ?').bind(now),
        env.DB.prepare('SELECT COUNT(*) AS c FROM users WHERE created > ?').bind(now - 7 * 864e5),
        env.DB.prepare('SELECT COUNT(*) AS c FROM saves WHERE updated > ?').bind(now - 864e5),
        env.DB.prepare('SELECT COUNT(*) AS c FROM users WHERE banned = 1'),
      ]);
      const [users, saves, sess, week, today, banned] = r.map(x => x.results[0].c);
      return json({ ok: true, users, saves, sess, week, today, banned });
    }
    if (path === '/api/gm/users') {
      const q = (url.searchParams.get('q') || '').trim(), page = Math.max(0, +url.searchParams.get('page') || 0), sort = url.searchParams.get('sort') === 'new' ? 'u.created DESC' : 'COALESCE(s.updated, 0) DESC, u.id DESC';
      const rows = (await env.DB.prepare(`SELECT u.id, u.name, u.created, u.banned, s.updated, LENGTH(s.data) AS size, s.data,
          (SELECT COUNT(*) FROM sessions x WHERE x.user_id = u.id AND x.expires > ?) AS sess
        FROM users u LEFT JOIN saves s ON s.user_id = u.id WHERE u.name LIKE ? ORDER BY ${sort} LIMIT 40 OFFSET ?`).bind(Date.now(), '%' + q.replace(/[%_]/g, '') + '%', page * 40).all()).results;
      const list = [];
      for (const r of rows) {
        let slots = null; if (r.data) { try { const d = JSON.parse(await gunzip(r.data)); slots = [1, 2, 3].map(n => slotSum(d.slots?.[n])); } catch (e) { } }
        list.push({ id: r.id, name: r.name, created: r.created, banned: !!r.banned, updated: r.updated || 0, size: r.size || 0, sess: r.sess, slots });
      }
      return json({ ok: true, list, more: rows.length === 40 });
    }
    if (path === '/api/gm/user') {
      const u = await env.DB.prepare('SELECT id, name, created, banned FROM users WHERE id = ?').bind(+url.searchParams.get('id')).first();
      if (!u) return err('없는 계정', 404);
      const sv = await readSaveRow(env, u.id);
      const sess = (await env.DB.prepare('SELECT expires FROM sessions WHERE user_id = ? AND expires > ? ORDER BY expires DESC').bind(u.id, Date.now()).all()).results;
      return json({ ok: true, user: { ...u, banned: !!u.banned }, save: sv.data, updated: sv.updated, gm: sv.gm, sessions: sess.length, lastSeen: sess[0] ? sess[0].expires - SESSION_DAYS * 864e5 : 0 });
    }
    if (path === '/api/gm/save' && m === 'POST') {
      const u = await uidOf(b.id), n = String(b.slot);
      if (!['1', '2', '3', 'rec'].includes(n)) return err('슬롯 번호 오류');
      const sv = await readSaveRow(env, u.id), now = Date.now(), d = sv.data;
      if (n === 'rec') { d.rec = b.data && typeof b.data === 'object' ? b.data : {}; sv.gm.rec = now; }
      else {
        if (b.data != null && typeof b.data !== 'object') return err('저장 형식 오류');
        d.slots = d.slots || {}; d.tomb = d.tomb || {};
        if (b.data) { b.data.savedAt = now; d.slots[n] = b.data; } else { d.slots[n] = null; d.tomb[n] = now; }
        sv.gm[n] = now;
      }
      const text = JSON.stringify(d); if (text.length > MAX_SAVE) return err('저장 데이터가 너무 크다', 413);
      await env.DB.prepare('INSERT INTO saves (user_id, data, updated, gm) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated, gm = excluded.gm')
        .bind(u.id, new Uint8Array(await gzip(text)), now, JSON.stringify(sv.gm)).run();
      await gmLog(env, req, b.data ? 'save.edit' : 'save.reset', u.name, 'slot ' + n + (b.note ? ' · ' + b.note : ''));
      return json({ ok: true });
    }
    if (path === '/api/gm/rename' && m === 'POST') {
      const u = await uidOf(b.id), name = String(b.name || '');
      if (!NAME_RE.test(name)) return err('아이디는 2~16자의 한글·영문·숫자·_');
      const dup = await env.DB.prepare('SELECT id FROM users WHERE name = ? COLLATE NOCASE AND id != ?').bind(name, u.id).first();
      if (dup) return err('이미 있는 아이디다', 409);
      await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, u.id).run();
      await gmLog(env, req, 'rename', u.name, '→ ' + name);
      return json({ ok: true });
    }
    if (path === '/api/gm/password' && m === 'POST') {
      const u = await uidOf(b.id), pw = b.password;
      if (typeof pw !== 'string' || pw.length < 6 || pw.length > 72) return err('비밀번호는 6~72자');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      await env.DB.batch([env.DB.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(hex(salt), await pbkdf2(pw, salt), u.id), env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id)]);
      await gmLog(env, req, 'password.reset', u.name);
      return json({ ok: true });
    }
    if (path === '/api/gm/ban' && m === 'POST') {
      const u = await uidOf(b.id), on = b.banned ? 1 : 0;
      const st = [env.DB.prepare('UPDATE users SET banned = ? WHERE id = ?').bind(on, u.id)]; if (on) st.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id));
      await env.DB.batch(st); await gmLog(env, req, on ? 'ban' : 'unban', u.name, b.reason);
      return json({ ok: true });
    }
    if (path === '/api/gm/logout' && m === 'POST') {
      const u = await uidOf(b.id); await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run(); await gmLog(env, req, 'logout', u.name);
      return json({ ok: true });
    }
    if (path === '/api/gm/delete' && m === 'POST') {
      const u = await uidOf(b.id); if (b.confirm !== u.name) return err('확인용 아이디가 다르다');
      await env.DB.batch(['sessions', 'saves'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(u.id)).concat([env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id)]));
      await gmLog(env, req, 'delete', u.name);
      return json({ ok: true });
    }
    if (path === '/api/gm/log') {
      const rows = (await env.DB.prepare('SELECT ts, ip, action, target, detail FROM gm_log ORDER BY id DESC LIMIT 200').all()).results;
      return json({ ok: true, list: rows });
    }
  } catch (e) { return err(e.message || '오류', e.code || 400); }
  return err('없는 주소', 404);
}
const GM_HTML = __GM_HTML__;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      try { return await api(req, env, url.pathname); }
      catch (e) { return err('서버 오류', 500); }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    if (url.pathname === '/gm' || url.pathname === '/gm/') return new Response(GM_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'", 'X-Robots-Tag': 'noindex' } });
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
