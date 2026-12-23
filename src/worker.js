// Album proofing: client proof pages, studio dashboard, and the API behind both.
const KINDS = ['Zoom in', 'Swap photos', 'Replace photo', 'Remove photo', 'Other'];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const need = (ok, msg, status) => { if (!ok) throw new Bad(msg, status); };
const token = n => { const a = crypto.getRandomValues(new Uint8Array(n)); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); };
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const pct = v => { const n = Number(v); need(Number.isFinite(n) && n >= 0 && n <= 100, 'Bad position'); return Math.round(n * 10) / 10; };
const body = async req => { need(Number(req.headers.get('content-length') || 0) < 20000, 'Too large', 413); try { return await req.json(); } catch { throw new Bad('Bad request'); } };

const setting = async (db, k) => (await db.prepare('SELECT v FROM settings WHERE k=?').bind(k).first())?.v;
const isAdmin = async (req, db) => { const m = /^Bearer (.{20,200})$/.exec(req.headers.get('authorization') || ''); if (!m) return false; const h = await setting(db, 'admin_hash'); return !!h && h === await sha(m[1]); };

const comment = (b, count) => {
  const s = Number(b.s); need(Number.isInteger(s) && s >= 0 && s < count, 'Bad page');
  need(KINDS.includes(b.kind), 'Bad request type');
  const to = b.kind === 'Swap photos' && b.to ? b.to : null, ts = to ? Number(to.s) : null;
  if (to) need(Number.isInteger(ts) && ts >= 0 && ts < count, 'Bad page');
  const ring = Number(b.w) > 0 && Number(b.h) > 0;
  return [s, pct(b.x), pct(b.y), ring ? pct(b.w) : null, ring ? pct(b.h) : null, b.kind, text(b.body, 2000), ts, to ? pct(to.x) : null, to ? pct(to.y) : null];
};
const row = c => ({ id: c.id, v: c.v, s: c.s, x: c.x, y: c.y, w: c.w, h: c.h, kind: c.kind, body: c.body, to: c.to_s === null ? null : { s: c.to_s, x: c.to_x, y: c.to_y }, state: c.state, question: c.question });

// ---------- client ----------
async function client(req, env, id, rest) {
  const db = env.DB, a = await db.prepare('SELECT * FROM albums WHERE id=?').bind(id).first();
  need(a && a.version > 0, 'This proof link is not available', 404);
  const cur = a.version, m = req.method, open = `EXISTS (SELECT 1 FROM versions WHERE album_id=?1 AND v=?2 AND status='open')`;
  if (!rest && m === 'GET') {
    const [vs, cs, ns, studio] = await Promise.all([
      db.prepare("SELECT v,status,count,cover,start,ratio,closed_by FROM versions WHERE album_id=? AND v IN (?,?) AND status!='pending' ORDER BY v DESC").bind(id, cur, cur - 1).all(),
      db.prepare('SELECT * FROM comments WHERE album_id=? AND v IN (?,?) ORDER BY id').bind(id, cur, cur - 1).all(),
      db.prepare('SELECT id,v,body,late FROM notes WHERE album_id=? AND v IN (?,?) ORDER BY id').bind(id, cur, cur - 1).all(),
      setting(db, 'studio')]);
    return json({ name: a.name, studio, version: cur, versions: vs.results, comments: cs.results.map(c => { const { state, question, ...r } = row(c); return r; }), notes: ns.results });
  }
  const b = m === 'DELETE' ? {} : await body(req);
  if (m !== 'DELETE') need(Number(b.v) === cur, 'A new version is available. Reload the page.', 409);
  const ver = await db.prepare('SELECT * FROM versions WHERE album_id=? AND v=?').bind(id, cur).first();
  const closed = 'This version is closed to page changes.';
  if (rest === 'comments' && m === 'POST') {
    const r = await db.prepare(`INSERT INTO comments (album_id,v,s,x,y,w,h,kind,body,to_s,to_x,to_y) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12 WHERE ${open} AND (SELECT count(*) FROM comments WHERE album_id=?1 AND v=?2) < 300 RETURNING *`).bind(id, cur, ...comment(b, ver.count)).first();
    need(r, closed, 409); return json(row(r));
  }
  const cm = /^comments\/(\d+)$/.exec(rest || '');
  if (cm && m === 'PUT') {
    const r = await db.prepare(`UPDATE comments SET s=?4,x=?5,y=?6,w=?7,h=?8,kind=?9,body=?10,to_s=?11,to_x=?12,to_y=?13 WHERE id=?3 AND album_id=?1 AND v=?2 AND ${open} RETURNING *`).bind(id, cur, +cm[1], ...comment(b, ver.count)).first();
    need(r, closed, 409); return json(row(r));
  }
  if (cm && m === 'DELETE') {
    const r = await db.prepare(`DELETE FROM comments WHERE id=?3 AND album_id=?1 AND v=?2 AND ${open}`).bind(id, cur, +cm[1]).run();
    need(r.meta.changes || ver.status === 'open', closed, 409); return json({ ok: true });
  }
  if (rest === 'submit' && m === 'POST') {
    const note = text(b.note, 4000);
    const r = await db.prepare(`UPDATE versions SET status='sent', closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND (?3!='' OR EXISTS (SELECT 1 FROM comments WHERE album_id=?1 AND v=?2))`).bind(id, cur, note).run();
    need(r.meta.changes, ver.status === 'open' ? 'There are no changes to submit.' : 'This version was already submitted.', 409);
    const q = [db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id)];
    if (note) q.push(db.prepare('INSERT INTO notes (album_id,v,body) VALUES (?,?,?)').bind(id, cur, note));
    await db.batch(q); return json({ ok: true });
  }
  if (rest === 'approve' && m === 'POST') {
    const who = text(b.who, 120); need(who && b.checked === true, 'Enter your name and check the box.');
    const r = await db.prepare(`UPDATE versions SET status='approved', closed_by=?3, closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND NOT EXISTS (SELECT 1 FROM comments WHERE album_id=?1 AND v=?2)`).bind(id, cur, who).run();
    need(r.meta.changes, ver.status === 'open' ? 'Submit or delete your changes first.' : 'This version is already closed.', 409);
    await db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id).run(); return json({ ok: true });
  }
  if (rest === 'notes' && m === 'POST') { // general comments stay possible after the pages are locked
    const t = text(b.body, 4000); need(t, 'Enter a comment.'); need(ver.status !== 'open', 'Use Submit changes to send this.', 409);
    const r = await db.prepare(`INSERT INTO notes (album_id,v,body,late) SELECT ?1,?2,?3,1 WHERE (SELECT count(*) FROM notes WHERE album_id=?1 AND v=?2) < 50 RETURNING id,v,body,late`).bind(id, cur, t).first();
    need(r, 'Too many comments on this version.', 429);
    await db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id).run(); return json(r);
  }
  throw new Bad('Not found', 404);
}

// ---------- studio ----------
async function admin(req, env, path) {
  const db = env.DB, m = req.method;
  if (path === 'setup') {
    const done = !!await setting(db, 'admin_hash');
    if (m === 'GET') return json({ done });
    need(!done, 'Already set up. Use your private dashboard link.', 409);
    const b = await body(req), studio = text(b.studio, 80); need(studio, 'Enter the studio name.');
    const key = token(24), r = await db.prepare("INSERT OR IGNORE INTO settings (k,v) VALUES ('admin_hash',?)").bind(await sha(key)).run();
    need(r.meta.changes, 'Already set up.', 409);
    await db.prepare("INSERT OR REPLACE INTO settings (k,v) VALUES ('studio',?)").bind(studio).run();
    return json({ key });
  }
  need(await isAdmin(req, db), 'Open your private dashboard link to sign in.', 401);
  if (path === 'albums' && m === 'GET') {
    const [al, vs, cs, ns, studio] = await Promise.all([db.prepare('SELECT * FROM albums ORDER BY updated_at DESC').all(), db.prepare("SELECT * FROM versions WHERE status!='pending'").all(), db.prepare('SELECT * FROM comments ORDER BY s,id').all(), db.prepare('SELECT * FROM notes ORDER BY id').all(), setting(db, 'studio')]);
    return json({ studio, albums: al.results.map(a => ({ ...a, versions: vs.results.filter(v => v.album_id === a.id).sort((p, q) => q.v - p.v), comments: cs.results.filter(c => c.album_id === a.id).map(row), notes: ns.results.filter(n => n.album_id === a.id) })) });
  }
  if (path === 'albums' && m === 'POST') {
    const b = await body(req), name = text(b.name, 120); need(name, 'Enter the album name.');
    const id = token(16); await db.prepare('INSERT INTO albums (id,name,detail,email) VALUES (?,?,?,?)').bind(id, name, text(b.detail, 120), text(b.email, 200)).run();
    return json({ id });
  }
  const st = /^(comments|notes)\/(\d+)$/.exec(path);
  if (st && m === 'PUT') {
    const b = await body(req); need(['new', 'done', 'ask'].includes(b.state), 'Bad state');
    const r = await db.prepare(`UPDATE ${st[1]} SET state=?, question=? WHERE id=?`).bind(b.state, text(b.question, 1000), +st[2]).run();
    need(r.meta.changes, 'Not found', 404); return json({ ok: true });
  }
  const p = /^albums\/([\w-]{22})(?:\/(.+))?$/.exec(path); need(p, 'Not found', 404);
  const id = p[1], rest = p[2] || '', a = await db.prepare('SELECT * FROM albums WHERE id=?').bind(id).first(); need(a, 'Not found', 404);
  if (!rest && m === 'PUT') {
    const b = await body(req), name = text(b.name, 120); need(name, 'Enter the album name.');
    await db.prepare('UPDATE albums SET name=?,detail=?,email=? WHERE id=?').bind(name, text(b.detail, 120), text(b.email, 200), id).run(); return json({ ok: true });
  }
  if (!rest && m === 'DELETE') {
    let cursor; do { const l = await env.IMAGES.list({ prefix: id + '/', cursor }); for (const k of l.keys) await env.IMAGES.delete(k.name); cursor = l.list_complete ? null : l.cursor; } while (cursor);
    await db.batch(['comments', 'notes', 'versions'].map(t => db.prepare(`DELETE FROM ${t} WHERE album_id=?`).bind(id)).concat(db.prepare('DELETE FROM albums WHERE id=?').bind(id)));
    return json({ ok: true });
  }
  if (rest === 'emailed' && m === 'POST') { await db.prepare('UPDATE albums SET emailed_version=version WHERE id=?').bind(id).run(); return json({ ok: true }); }
  if (rest === 'versions' && m === 'POST') { // starts (or restarts) an upload; clients keep seeing the current version until it is published
    const b = await body(req), count = Number(b.count), start = Number(b.start ?? 2), ratio = Number(b.ratio), v = a.version + 1;
    need(Number.isInteger(count) && count > 0 && count <= 120, 'Add between 1 and 120 images.'); need(Number.isInteger(start) && start >= 0 && start < 100, 'Bad first page number'); need(ratio > .2 && ratio < 8, 'Bad page shape');
    await db.prepare("INSERT OR REPLACE INTO versions (album_id,v,status,count,cover,start,ratio) VALUES (?,?,'pending',?,?,?,?)").bind(id, v, count, b.cover ? 1 : 0, start, ratio).run();
    return json({ v });
  }
  const im = /^versions\/(\d+)\/(t?)(\d+)$/.exec(rest);
  if (im && m === 'PUT') {
    const v = +im[1]; need(v === a.version + 1, 'That version is already published.', 409);
    const buf = await req.arrayBuffer(), h = new Uint8Array(buf, 0, 3); need(buf.byteLength > 100 && buf.byteLength < 3e6 && h[0] === 255 && h[1] === 216 && h[2] === 255, 'Images must be JPEG and under 3 MB.');
    await env.IMAGES.put(`${id}/${v}/${im[2]}${+im[3]}`, buf); return json({ ok: true });
  }
  const pb = /^versions\/(\d+)\/publish$/.exec(rest);
  if (pb && m === 'POST') {
    const v = +pb[1], ver = await db.prepare("SELECT * FROM versions WHERE album_id=? AND v=? AND status='pending'").bind(id, v).first(); need(ver && v === a.version + 1, 'Nothing to publish.', 409);
    await db.batch([db.prepare("UPDATE versions SET status='open' WHERE album_id=? AND v=?").bind(id, v), db.prepare("UPDATE albums SET version=?, updated_at=datetime('now') WHERE id=?").bind(v, id)]);
    return json({ ok: true });
  }
  throw new Bad('Not found', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname; let m;
    try {
      if (m = /^\/i\/([\w-]{22}\/\d+\/t?\d+)\.jpg$/.exec(path)) {
        const img = await env.IMAGES.get(m[1], 'stream'); if (!img) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
        return new Response(img, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=604800', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
      }
      if (/^\/p\/[\w-]{22}\/?$/.test(path)) {
        const r = await env.ASSETS.fetch(new Request(new URL('/proof', url)));
        const h = new Headers(r.headers); h.set('x-robots-tag', 'noindex, nofollow'); h.set('referrer-policy', 'no-referrer'); h.set('cache-control', 'no-cache');
        return new Response(r.body, { status: r.status, headers: h });
      }
      if (path.startsWith('/api/')) {
        const o = req.headers.get('origin'); need(!o || o === url.origin, 'Not allowed', 403);
        if (m = /^\/api\/p\/([\w-]{22})(?:\/(.+))?$/.exec(path)) return await client(req, env, m[1], m[2]);
        if (m = /^\/api\/admin\/(.+)$/.exec(path)) return await admin(req, env, m[1]);
        throw new Bad('Not found', 404);
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e.stack || e); return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  }
};
