// Album proofing: client proof pages, studio dashboard, and the API behind both.
const KINDS = ['Zoom in', 'Swap photos', 'Replace photo', 'Remove photo', 'Other'];
const STUDIO_KINDS = [...KINDS, 'Zoom out', 'Move in frame', 'Make bigger', 'Black and white', 'Color'];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const STAGES = ['new', 'picks', 'design', 'review', 'client', 'changes', 'order', 'ordered', 'deliver', 'delivered'];
const project = b => { const name = text(b.name, 120); need(name, 'Enter the project name.'); need(STAGES.includes(b.stage), 'Bad stage'); return [name, text(b.kind, 40) || 'Couple album', b.stage, text(b.lab, 80), text(b.photos, 400), text(b.next, 300), text(b.notes, 2000), /^[\w-]{22}$/.test(b.album_id || '') ? b.album_id : '']; };
class Bad extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const need = (ok, msg, status) => { if (!ok) throw new Bad(msg, status); };
const token = n => { const a = crypto.getRandomValues(new Uint8Array(n)); return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); };
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const pct = v => { const n = Number(v); need(Number.isFinite(n) && n >= 0 && n <= 100, 'Bad position'); return Math.round(n * 10) / 10; };
const body = async req => { need(Number(req.headers.get('content-length') || 0) < 20000, 'Too large', 413); try { return await req.json(); } catch { throw new Bad('Bad request'); } };

const setting = async (db, k) => (await db.prepare('SELECT v FROM settings WHERE k=?').bind(k).first())?.v;
const isAdmin = async (req, db) => { const m = /^Bearer (.{20,200})$/.exec(req.headers.get('authorization') || ''); if (!m) return false; const h = await setting(db, 'admin_hash'); return !!h && h === await sha(m[1]); };

const comment = (b, count, kinds = KINDS) => {
  const s = Number(b.s); need(Number.isInteger(s) && s >= 0 && s < count, 'Bad page');
  need(kinds.includes(b.kind), 'Bad request type');
  const to = b.kind === 'Swap photos' && b.to ? b.to : null, ts = to ? Number(to.s) : null;
  if (to) need(Number.isInteger(ts) && ts >= 0 && ts < count, 'Bad page');
  const ring = Number(b.w) > 0 && Number(b.h) > 0;
  return [s, pct(b.x), pct(b.y), ring ? pct(b.w) : null, ring ? pct(b.h) : null, b.kind, text(b.body, 2000), ts, to ? pct(to.x) : null, to ? pct(to.y) : null];
};
const row = c => ({ id: c.id, v: c.v, s: c.s, x: c.x, y: c.y, w: c.w, h: c.h, kind: c.kind, body: c.body, to: c.to_s === null ? null : { s: c.to_s, x: c.to_x, y: c.to_y }, state: c.state, question: c.question, by: c.by_who, reply: c.reply });

const seen = c => { const r = row(c); if (r.by === 'claude') r.by = 'helper'; return r; }; // the page is shared with clients, so it never names the assistant

// ---------- client ----------
async function client(req, env, id, rest) {
  const db = env.DB, a = await db.prepare('SELECT * FROM albums WHERE id=?').bind(id).first();
  need(a && a.version > 0, 'This proof link is not available', 404);
  const cur = a.version, m = req.method, open = `EXISTS (SELECT 1 FROM versions WHERE album_id=?1 AND v=?2 AND status='open')`;
  if (!rest && m === 'GET') {
    const [vs, cs, ns, studio] = await Promise.all([
      db.prepare("SELECT v,status,count,cover,start,ratio,closed_by,rev FROM versions WHERE album_id=? AND v IN (?,?) AND status NOT IN ('pending','review') ORDER BY v DESC").bind(id, cur, cur - 1).all(),
      db.prepare("SELECT * FROM comments WHERE album_id=? AND v IN (?,?) AND by_who='client' ORDER BY id").bind(id, cur, cur - 1).all(),
      db.prepare("SELECT id,v,body,late FROM notes WHERE album_id=? AND v IN (?,?) AND by_who='client' ORDER BY id").bind(id, cur, cur - 1).all(),
      setting(db, 'studio')]);
    return json({ id, name: a.name, studio, version: cur, versions: vs.results, comments: cs.results.map(c => { const { state, question, by, reply, ...r } = row(c); return r; }), notes: ns.results });
  }
  const b = m === 'DELETE' ? {} : await body(req);
  if (m !== 'DELETE') need(Number(b.v) === cur, 'A new version is available. Reload the page.', 409);
  const ver = await db.prepare('SELECT * FROM versions WHERE album_id=? AND v=?').bind(id, cur).first();
  const closed = 'This version is closed to page changes.';
  if (rest === 'comments' && m === 'POST') {
    const r = await db.prepare(`INSERT INTO comments (album_id,v,s,x,y,w,h,kind,body,to_s,to_x,to_y) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12 WHERE ${open} AND (SELECT count(*) FROM comments WHERE album_id=?1 AND v=?2 AND by_who='client') < 300 RETURNING *`).bind(id, cur, ...comment(b, ver.count)).first();
    need(r, closed, 409); return json(row(r));
  }
  const cm = /^comments\/(\d+)$/.exec(rest || '');
  if (cm && m === 'PUT') {
    const r = await db.prepare(`UPDATE comments SET s=?4,x=?5,y=?6,w=?7,h=?8,kind=?9,body=?10,to_s=?11,to_x=?12,to_y=?13 WHERE id=?3 AND album_id=?1 AND v=?2 AND by_who='client' AND ${open} RETURNING *`).bind(id, cur, +cm[1], ...comment(b, ver.count)).first();
    need(r, closed, 409); return json(row(r));
  }
  if (cm && m === 'DELETE') {
    const r = await db.prepare(`DELETE FROM comments WHERE id=?3 AND album_id=?1 AND v=?2 AND by_who='client' AND ${open}`).bind(id, cur, +cm[1]).run();
    need(r.meta.changes || ver.status === 'open', closed, 409); return json({ ok: true });
  }
  if (rest === 'submit' && m === 'POST') {
    const note = text(b.note, 4000);
    const r = await db.prepare(`UPDATE versions SET status='sent', closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND (?3!='' OR EXISTS (SELECT 1 FROM comments WHERE album_id=?1 AND v=?2 AND by_who='client'))`).bind(id, cur, note).run();
    need(r.meta.changes, ver.status === 'open' ? 'There are no changes to submit.' : 'This version was already submitted.', 409);
    const q = [db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id)];
    if (note) q.push(db.prepare('INSERT INTO notes (album_id,v,body) VALUES (?,?,?)').bind(id, cur, note));
    await db.batch(q); return json({ ok: true });
  }
  if (rest === 'approve' && m === 'POST') {
    const who = text(b.who, 120); need(who && b.checked === true, 'Enter your name and check the box.');
    const r = await db.prepare(`UPDATE versions SET status='approved', closed_by=?3, closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND NOT EXISTS (SELECT 1 FROM comments WHERE album_id=?1 AND v=?2 AND by_who='client')`).bind(id, cur, who).run();
    need(r.meta.changes, ver.status === 'open' ? 'Submit or delete your changes first.' : 'This version is already closed.', 409);
    await db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id).run(); return json({ ok: true });
  }
  if (rest === 'notes' && m === 'POST') { // general comments stay possible after the pages are locked
    const t = text(b.body, 4000); need(t, 'Enter a comment.'); need(ver.status !== 'open', 'Use Submit changes to send this.', 409);
    const r = await db.prepare(`INSERT INTO notes (album_id,v,body,late) SELECT ?1,?2,?3,1 WHERE (SELECT count(*) FROM notes WHERE album_id=?1 AND v=?2 AND by_who='client') < 50 RETURNING id,v,body,late`).bind(id, cur, t).first();
    need(r, 'Too many comments on this version.', 429);
    await db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id).run(); return json(r);
  }
  throw new Bad('Not found', 404);
}

// ---------- studio review of one album: its own private link, works at every stage ----------
async function review(req, env, rid, rest) {
  const db = env.DB, m = req.method, a = await db.prepare("SELECT * FROM albums WHERE review_id=? AND review_id!=''").bind(rid).first(); need(a, 'This review link is not available', 404);
  const vs = (await db.prepare("SELECT v,status,count,cover,start,ratio,closed_by,rev,ready,checked FROM versions WHERE album_id=? AND status!='pending' ORDER BY v DESC LIMIT 2").bind(a.id).all()).results;
  need(vs.length, 'New pages are being prepared. Try again in a minute.', 404);
  if (!rest && m === 'GET') {
    const low = vs.at(-1).v, [cs, ns, studio] = await Promise.all([db.prepare('SELECT * FROM comments WHERE album_id=? AND v>=? ORDER BY id').bind(a.id, low).all(), db.prepare('SELECT id,v,body,late,by_who AS "by",state FROM notes WHERE album_id=? AND v>=? ORDER BY id').bind(a.id, low).all(), setting(db, 'studio')]);
    return json({ id: a.id, name: a.name, studio, version: vs[0].v, live: a.version, versions: vs, comments: cs.results.map(seen), notes: ns.results.map(n => n.by === 'claude' ? { ...n, by: 'helper' } : n) });
  }
  const b = m === 'DELETE' ? {} : await body(req), touch = v => db.batch([db.prepare('UPDATE versions SET ready=0 WHERE album_id=? AND v=?').bind(a.id, v), db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(a.id)]);
  const cm = /^(comments|answer)\/(\d+)$/.exec(rest || ''), c = cm && await db.prepare('SELECT * FROM comments WHERE id=? AND album_id=?').bind(+cm[2], a.id).first(); if (cm) need(c, 'Not found', 404);
  const ver = vs.find(x => x.v === (c ? c.v : Number(b.v))); need(ver, 'A new version is available. Reload the page.', 409);
  if (cm?.[1] === 'answer' && m === 'PUT') {
    need(c.question, 'There is no question here.'); const reply = b.keep === true ? 'Keep it as it is' : text(b.reply, 2000); need(reply, 'Enter your answer.');
    const r = await db.prepare('UPDATE comments SET reply=?, state=? WHERE id=? RETURNING *').bind(reply, b.keep === true && c.by_who === 'claude' ? 'done' : 'new', c.id).first(); await touch(c.v); return json(seen(r));
  }
  if (rest === 'comments' && m === 'POST') {
    const r = await db.prepare("INSERT INTO comments (album_id,v,s,x,y,w,h,kind,body,to_s,to_x,to_y,by_who) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'studio') RETURNING *").bind(a.id, ver.v, ...comment(b, ver.count, STUDIO_KINDS)).first(); await touch(ver.v); return json(seen(r));
  }
  if (cm && (m === 'PUT' || m === 'DELETE')) {
    need(c.by_who === 'studio', 'Only your own changes can be edited here.', 403); need(c.state !== 'done', 'This change was already made. Add a new one.', 409);
    if (m === 'DELETE') { await db.prepare('DELETE FROM comments WHERE id=?').bind(c.id).run(); await touch(c.v); return json({ ok: true }); }
    const r = await db.prepare('UPDATE comments SET s=?,x=?,y=?,w=?,h=?,kind=?,body=?,to_s=?,to_x=?,to_y=? WHERE id=? RETURNING *').bind(...comment(b, ver.count, STUDIO_KINDS), c.id).first(); await touch(c.v); return json(seen(r));
  }
  if (rest === 'notes' && m === 'POST') {
    const t = text(b.body, 4000); need(t, 'Enter a comment.');
    const r = await db.prepare(`INSERT INTO notes (album_id,v,body,by_who) VALUES (?,?,?,'studio') RETURNING id,v,body,late,by_who AS "by",state`).bind(a.id, ver.v, t).first(); await touch(ver.v); return json(r);
  }
  if (rest === 'fixes' && m === 'POST') { // accept every suggested fix from the final check and hand the version back
    const r = await db.prepare("UPDATE comments SET reply='Make the suggested fix', state='new' WHERE album_id=? AND v=? AND kind='Check' AND by_who='claude' AND state='ask'").bind(a.id, ver.v).run(); need(r.meta.changes, 'Nothing is waiting for an answer.', 409);
    await db.batch([db.prepare('UPDATE versions SET ready=1 WHERE album_id=? AND v=?').bind(a.id, ver.v), db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(a.id)]); return json({ ok: true });
  }
  if (rest === 'ready' && m === 'POST') { await db.batch([db.prepare('UPDATE versions SET ready=1 WHERE album_id=? AND v=?').bind(a.id, ver.v), db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(a.id)]); return json({ ok: true }); }
  if (rest === 'release' && m === 'POST') { // opens the client link; sends nothing
    const r = await db.prepare("UPDATE versions SET status='open', ready=0 WHERE album_id=? AND v=? AND status='review'").bind(a.id, ver.v).run(); need(r.meta.changes, 'This version is already open to the client.', 409);
    await db.prepare("UPDATE albums SET version=?, updated_at=datetime('now') WHERE id=?").bind(ver.v, a.id).run(); return json({ ok: true });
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
    const [al, vs, cs, ns, studio, pr] = await Promise.all([db.prepare('SELECT * FROM albums ORDER BY updated_at DESC').all(), db.prepare("SELECT * FROM versions WHERE status!='pending'").all(), db.prepare('SELECT * FROM comments ORDER BY s,id').all(), db.prepare('SELECT * FROM notes ORDER BY id').all(), setting(db, 'studio'), db.prepare('SELECT * FROM projects ORDER BY name COLLATE NOCASE').all()]);
    return json({ studio, projects: pr.results, albums: al.results.map(a => ({ ...a, versions: vs.results.filter(v => v.album_id === a.id).sort((p, q) => q.v - p.v), comments: cs.results.filter(c => c.album_id === a.id).map(row), notes: ns.results.filter(n => n.album_id === a.id) })) });
  }
  if (path === 'albums' && m === 'POST') {
    const b = await body(req), name = text(b.name, 120); need(name, 'Enter the album name.');
    const id = token(16); await db.prepare('INSERT INTO albums (id,review_id,name,detail,email) VALUES (?,?,?,?,?)').bind(id, token(16), name, text(b.detail, 120), text(b.email, 200)).run();
    return json({ id });
  }
  if (path === 'projects' && m === 'POST') { const r = await db.prepare('INSERT INTO projects (name,kind,stage,lab,photos,next,notes,album_id) VALUES (?,?,?,?,?,?,?,?) RETURNING id').bind(...project(await body(req))).first(); return json(r); }
  const pj = /^projects\/(\d+)$/.exec(path);
  if (pj && m === 'PUT') { const r = await db.prepare("UPDATE projects SET name=?,kind=?,stage=?,lab=?,photos=?,next=?,notes=?,album_id=?,updated_at=datetime('now') WHERE id=?").bind(...project(await body(req)), +pj[1]).run(); need(r.meta.changes, 'Not found', 404); return json({ ok: true }); }
  if (pj && m === 'DELETE') { await db.prepare('DELETE FROM projects WHERE id=?').bind(+pj[1]).run(); return json({ ok: true }); }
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
    await db.batch(['comments', 'notes', 'pictures', 'versions'].map(t => db.prepare(`DELETE FROM ${t} WHERE album_id=?`).bind(id)).concat(db.prepare("UPDATE projects SET album_id='' WHERE album_id=?").bind(id), db.prepare('DELETE FROM albums WHERE id=?').bind(id)));
    return json({ ok: true });
  }
  if (rest === 'emailed' && m === 'POST') { await db.prepare('UPDATE albums SET emailed_version=version WHERE id=?').bind(id).run(); return json({ ok: true }); }
  if (rest === 'versions' && m === 'POST') { // starts (or restarts) an upload; clients keep seeing the current version until it is published
    const b = await body(req), count = Number(b.count), start = Number(b.start ?? 2), ratio = Number(b.ratio), v = a.version + 1;
    need(Number.isInteger(count) && count > 0 && count <= 120, 'Add between 1 and 120 images.'); need(Number.isInteger(start) && start >= 0 && start < 100, 'Bad first page number'); need(ratio > .2 && ratio < 8, 'Bad page shape');
    await db.prepare("INSERT OR REPLACE INTO versions (album_id,v,status,count,cover,start,ratio,rev) VALUES (?1,?2,'pending',?3,?4,?5,?6,COALESCE((SELECT rev FROM versions WHERE album_id=?1 AND v=?2),0)+1)").bind(id, v, count, b.cover ? 1 : 0, start, ratio).run();
    return json({ v });
  }
  const im = /^versions\/(\d+)\/(t?)(\d+)$/.exec(rest);
  if (im && m === 'PUT') {
    const v = +im[1]; need(v === a.version + 1, 'That version is already published.', 409);
    const buf = await req.arrayBuffer(), h = new Uint8Array(buf, 0, 3); need(buf.byteLength > 100 && buf.byteLength < 3e6 && h[0] === 255 && h[1] === 216 && h[2] === 255, 'Images must be JPEG and under 3 MB.');
    const key = `${id}/h/${[...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('')}`; // same picture, same key: unchanged pages are not saved again
    const have = await db.prepare('SELECT 1 FROM pictures WHERE key=? LIMIT 1').bind(key).first();
    if (!have) try { await env.IMAGES.put(key, buf); } catch (e) { console.error(e); throw new Bad(/429|limit/i.test(String(e)) ? "Today's free upload limit is used up. It resets at midnight UTC. Clients can still open their albums and comment." : 'The picture could not be saved. Try again.', 503); }
    await db.prepare('INSERT OR REPLACE INTO pictures (album_id,v,n,key) VALUES (?,?,?,?)').bind(id, v, im[2] + +im[3], key).run(); return json({ ok: true, saved: !have });
  }
  const pb = /^versions\/(\d+)\/publish$/.exec(rest);
  if (pb && m === 'POST') {
    const v = +pb[1], ver = await db.prepare("SELECT * FROM versions WHERE album_id=? AND v=? AND status='pending'").bind(id, v).first(); need(ver && v === a.version + 1, 'Nothing to publish.', 409);
await db.batch([db.prepare("UPDATE versions SET status='review' WHERE album_id=? AND v=?").bind(id, v), db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id)]); // the studio looks first
    return json({ ok: true });
  }
  throw new Bad('Not found', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname; let m;
    try {
      if (m = /^\/i\/([\w-]{22})\/(\d+)\/(t?\d+)\.jpg$/.exec(path)) {
        const pic = await env.DB.prepare('SELECT key FROM pictures WHERE album_id=? AND v=? AND n=?').bind(m[1], +m[2], m[3]).first();
        // uploads from before the pictures table are stored by page
        const img = await env.IMAGES.get(pic ? pic.key : `${m[1]}/${m[2]}/${m[3]}`, 'arrayBuffer'); if (!img || !img.byteLength) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
        return new Response(img, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=604800', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' } });
      }
      if (/^\/(p\/[\w-]{22}|r\/[\w-]{22,40})\/?$/.test(path)) {
        const r = await env.ASSETS.fetch(new Request(new URL('/proof', url)));
        const h = new Headers(r.headers); h.set('x-robots-tag', 'noindex, nofollow'); h.set('referrer-policy', 'no-referrer'); h.set('cache-control', 'no-cache');
        return new Response(r.body, { status: r.status, headers: h });
      }
      if (path.startsWith('/api/')) {
        const o = req.headers.get('origin'); need(!o || o === url.origin, 'Not allowed', 403);
        if (m = /^\/api\/p\/([\w-]{22})(?:\/(.+))?$/.exec(path)) return await client(req, env, m[1], m[2]);
        if (m = /^\/api\/r\/([\w-]{22,40})(?:\/(.+))?$/.exec(path)) return await review(req, env, m[1], m[2]);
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
