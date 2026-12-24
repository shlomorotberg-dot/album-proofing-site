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
const path = v => { const t = String(v ?? '').trim(); if (!t) return ''; const p = t.split(' '); need(t.length < 4000 && p.length > 1 && p.length <= 300 && p.every(q => /^\d{1,3}(\.\d)?,\d{1,3}(\.\d)?$/.test(q) && q.split(',').every(n => +n <= 100)), 'Bad drawing'); return t; };
const num = (v, max) => { const n = Number(v || 0); need(Number.isFinite(n) && n >= 0 && n <= max, 'Check the numbers.'); return n; };
const body = async req => { need(Number(req.headers.get('content-length') || 0) < 20000, 'Too large', 413); try { return await req.json(); } catch { throw new Bad('Bad request'); } };

const setting = async (db, k) => (await db.prepare('SELECT v FROM settings WHERE k=?').bind(k).first())?.v;
const isAdmin = async (req, db) => { const m = /^Bearer (.{20,200})$/.exec(req.headers.get('authorization') || ''); if (!m) return false; const h = await setting(db, 'admin_hash'); return !!h && h === await sha(m[1]); };

const comment = (b, count, kinds = KINDS) => {
  const s = Number(b.s); need(Number.isInteger(s) && s >= 0 && s < count, 'Bad page');
  need(kinds.includes(b.kind), 'Bad request type');
  const to = b.kind === 'Swap photos' && b.to ? b.to : null, ts = to ? Number(to.s) : null;
  if (to) need(Number.isInteger(ts) && ts >= 0 && ts < count, 'Bad page');
  const ring = Number(b.w) > 0 && Number(b.h) > 0;
  return [s, pct(b.x), pct(b.y), ring ? pct(b.w) : null, ring ? pct(b.h) : null, b.kind, text(b.body, 2000), ts, to ? pct(to.x) : null, to ? pct(to.y) : null, path(b.path)];
};
const row = c => ({ id: c.id, v: c.v, s: c.s, x: c.x, y: c.y, w: c.w, h: c.h, kind: c.kind, body: c.body, to: c.to_s === null ? null : { s: c.to_s, x: c.to_x, y: c.to_y }, state: c.state, question: c.question, by: c.by_who, reply: c.reply, path: c.path, outcome: c.outcome });
// what the client bought against what is designed. Extra pages are only raised when they cost more than the studio's own limit.
const extra = (a, ver, g, limit) => { if (!ver) return null; const pages = (ver.count - ver.cover) * 2, sold = a.pages_sold, over = sold ? Math.max(0, pages - Math.max(sold, a.pages_kept)) : 0, cost = g?.spread_cost == null ? null : Math.round(over / 2 * g.spread_cost * 100) / 100; return { pages, sold, kept: a.pages_kept, over, cost, flag: over > 0 && (cost === null || limit === null || cost > limit) }; };
// the lab the photographer chose, or the best match: pages of the same shape, then the lab named on the project, then the size used most for this kind of album
const off = (g, r) => Math.min(Math.abs(r / (g.w / g.h) - 1), Math.abs(r / ((g.w - 2 * g.bleed) / (g.h - 2 * g.bleed)) - 1));
const labFor = (a, ver, gs, lab, used) => {
  const g = gs.find(x => x.id === a.guide_id); if (g || !ver) return g;
  const score = x => (lab && x.lab.toLowerCase() === lab.trim().toLowerCase() ? 1e6 : 0) + used.reduce((n, u) => n + (u.guide_id === x.id ? (u.detail === a.detail ? 1e3 : 1) : 0), 0);
  return gs.filter(x => off(x, ver.ratio) < .02).sort((x, y) => score(y) - score(x) || off(x, ver.ratio) - off(y, ver.ratio))[0];
};
const limitOf = async db => { const v = await setting(db, 'extra_limit'); return v === undefined || v === '' ? null : Number(v); };

// ---------- mailing addresses ----------
const shipItems = a => { const l = [...new Set(a.ship_items.split('\n').map(x => x.trim()).filter(Boolean))].slice(0, 12); return l.length ? l : ['Your album']; };
const shipTo = (a, list) => { // [item, address] for every item the client gave an address for
  const items = shipItems(a); need(Array.isArray(list) && list.length === items.length, 'Reload the page and enter the mailing address.', 409);
  let first = '';
  return items.flatMap((item, n) => {
    const e = list[n] || {}; if (n && e.mode === 'later') return []; if (n && e.mode === 'same') return [[item, first]];
    need(!n || e.mode === 'new', `Choose where this goes: ${item}.`);
    const line = (v, max) => text(v, max).replace(/\s+/g, ' '), f = k => line(e[k], 120);
    need(f('name') && f('street') && f('city') && f('zip'), `Enter the name, street, city and ZIP code for: ${item}.`);
    const t = [f('name'), f('street') + (f('unit') ? ', ' + f('unit') : ''), `${f('city')}${f('state') ? ', ' + f('state') : ''} ${f('zip')}`, f('country')].filter(Boolean).join('\n'); if (!n) first = t; return [[item, t]];
  });
};

const seen = c => { const r = row(c); if (r.by === 'claude') r.by = 'helper'; return r; }; // the page is shared with clients, so it never names the assistant

// ---------- client ----------
async function client(req, env, id, rest) {
  const db = env.DB, a = await db.prepare('SELECT * FROM albums WHERE id=?').bind(id).first();
  need(a && a.version > 0, 'This proof link is not available', 404);
  const cur = a.version, m = req.method, open = `EXISTS (SELECT 1 FROM versions WHERE album_id=?1 AND v=?2 AND status='open')`;
  const result = c => ({ outcome: c.v < cur ? c.outcome || (c.state === 'done' ? 'Done' : '') : '' }); // answers show once the next version is out
  if (!rest && m === 'GET') {
    const [vs, cs, ns, studio] = await Promise.all([
      db.prepare("SELECT v,status,count,cover,start,ratio,closed_by,rev,(seen_at!='') AS locked FROM versions WHERE album_id=? AND v IN (?,?) AND status NOT IN ('pending','review') ORDER BY v DESC").bind(id, cur, cur - 1).all(),
      db.prepare("SELECT * FROM comments WHERE album_id=? AND v IN (?,?) AND by_who='client' ORDER BY id").bind(id, cur, cur - 1).all(),
      db.prepare("SELECT id,v,body,late,state,outcome FROM notes WHERE album_id=? AND v IN (?,?) AND by_who='client' ORDER BY id").bind(id, cur, cur - 1).all(),
      setting(db, 'studio')]);
    return json({ id, name: a.name, studio, version: cur, ship: shipItems(a), versions: vs.results, comments: cs.results.map(c => { const { state, question, by, reply, outcome, ...r } = row(c); return { ...r, ...result(c) }; }), notes: ns.results.map(({ state, outcome, ...n }) => ({ ...n, ...result({ v: n.v, state, outcome }) })) });
  }
  const b = m === 'DELETE' ? {} : await body(req);
  if (m !== 'DELETE') need(Number(b.v) === cur, 'A new version is available. Reload the page.', 409);
  const ver = await db.prepare('SELECT * FROM versions WHERE album_id=? AND v=?').bind(id, cur).first();
  const mine = `(EXISTS (SELECT 1 FROM comments WHERE album_id=?1 AND v=?2 AND by_who='client') OR EXISTS (SELECT 1 FROM notes WHERE album_id=?1 AND v=?2 AND by_who='client' AND late=0))`, closed = 'This version is closed to page changes.';
  if (rest === 'comments' && m === 'POST') {
    const r = await db.prepare(`INSERT INTO comments (album_id,v,s,x,y,w,h,kind,body,to_s,to_x,to_y,path) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13 WHERE ${open} AND (SELECT count(*) FROM comments WHERE album_id=?1 AND v=?2 AND by_who='client') < 300 RETURNING *`).bind(id, cur, ...comment(b, ver.count)).first();
    need(r, closed, 409); return json({ ...row(r), outcome: '' });
  }
  const cm = /^comments\/(\d+)$/.exec(rest || '');
  if (cm && m === 'PUT') {
    const r = await db.prepare(`UPDATE comments SET s=?4,x=?5,y=?6,w=?7,h=?8,kind=?9,body=?10,to_s=?11,to_x=?12,to_y=?13,path=?14 WHERE id=?3 AND album_id=?1 AND v=?2 AND by_who='client' AND ${open} RETURNING *`).bind(id, cur, +cm[1], ...comment(b, ver.count)).first();
    need(r, closed, 409); return json({ ...row(r), outcome: '' });
  }
  if (cm && m === 'DELETE') {
    const r = await db.prepare(`DELETE FROM comments WHERE id=?3 AND album_id=?1 AND v=?2 AND by_who='client' AND ${open}`).bind(id, cur, +cm[1]).run();
    need(r.meta.changes || ver.status === 'open', closed, 409); return json({ ok: true });
  }
  if (rest === 'submit' && m === 'POST') {
    const note = text(b.note, 4000);
    const r = await db.prepare(`UPDATE versions SET status='sent', reopened=0, closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND (?3!='' OR ${mine})`).bind(id, cur, note).run();
    need(r.meta.changes, ver.status === 'open' ? 'There are no changes to submit.' : 'This version was already submitted.', 409);
    const q = [db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id)];
    if (note) q.push(db.prepare('INSERT INTO notes (album_id,v,body) VALUES (?,?,?)').bind(id, cur, note));
    await db.batch(q); return json({ ok: true });
  }
  if (rest === 'reopen' && m === 'POST') { // possible until the studio has started on the changes
    const r = await db.prepare("UPDATE versions SET status='open', reopened=1, closed_at=NULL WHERE album_id=? AND v=? AND status='sent' AND seen_at=''").bind(id, cur).run();
    need(r.meta.changes, ver.status === 'open' ? 'These pages are already open.' : 'We are already working on your changes. Please wait for the next version.', 409);
    await db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(id).run(); return json({ ok: true });
  }
  const nm = /^notes\/(\d+)$/.exec(rest || '');
  if (nm && m === 'DELETE') { const r = await db.prepare(`DELETE FROM notes WHERE id=?3 AND album_id=?1 AND v=?2 AND by_who='client' AND late=0 AND ${open}`).bind(id, cur, +nm[1]).run(); need(r.meta.changes, closed, 409); return json({ ok: true }); }
  if (rest === 'approve' && m === 'POST') {
    const who = text(b.who, 120); need(who && b.checked === true, 'Enter your name and check the box.');
    const to = shipTo(a, b.ship), save = to.map(([item, t]) => db.prepare(`INSERT OR REPLACE INTO addresses (album_id,item,address) SELECT ?1,?3,?4 WHERE ${open} AND NOT ${mine}`).bind(id, cur, item, t));
    const r = (await db.batch([...save, db.prepare(`UPDATE versions SET status='approved', closed_by=?3, closed_at=datetime('now') WHERE album_id=?1 AND v=?2 AND status='open' AND NOT ${mine}`).bind(id, cur, who)])).at(-1);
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
  const vs = (await db.prepare("SELECT v,status,count,cover,start,ratio,closed_by,rev,ready,checked,reopened,(seen_at!='') AS locked FROM versions WHERE album_id=? AND status!='pending' ORDER BY v DESC LIMIT 2").bind(a.id).all()).results;
  need(vs.length, 'New pages are being prepared. Try again in a minute.', 404);
  if (!rest && m === 'GET') {
    const low = vs.at(-1).v, [cs, ns, studio, gs, limit, pl, us] = await Promise.all([db.prepare('SELECT * FROM comments WHERE album_id=? AND v>=? ORDER BY id').bind(a.id, low).all(), db.prepare('SELECT id,v,body,late,by_who AS "by",state,outcome FROM notes WHERE album_id=? AND v>=? ORDER BY id').bind(a.id, low).all(), setting(db, 'studio'), db.prepare('SELECT * FROM guides ORDER BY lab,size').all(), limitOf(db), db.prepare("SELECT lab FROM projects WHERE album_id=? AND lab!=''").bind(a.id).first(), db.prepare('SELECT guide_id,detail FROM albums WHERE guide_id>0').all()]), g = labFor(a, vs[0], gs.results, pl?.lab, us.results);
    return json({ id: a.id, name: a.name, studio, version: vs[0].v, live: a.version, guides: gs.results, guide_id: g?.id || 0, guide_auto: !gs.results.some(x => x.id === a.guide_id), extra: extra(a, vs[0], g, limit), versions: vs, comments: cs.results.map(seen), notes: ns.results.map(n => n.by === 'claude' ? { ...n, by: 'helper' } : n) });
  }
  const b = m === 'DELETE' ? {} : await body(req), touch = v => db.batch([db.prepare('UPDATE versions SET ready=0 WHERE album_id=? AND v=?').bind(a.id, v), db.prepare("UPDATE albums SET updated_at=datetime('now') WHERE id=?").bind(a.id)]);
  if (rest === 'guide' && m === 'PUT') { const g = Number(b.id) || 0; need(!g || await db.prepare('SELECT 1 FROM guides WHERE id=?').bind(g).first(), 'Choose a lab from the list.'); await db.prepare('UPDATE albums SET guide_id=? WHERE id=?').bind(g, a.id).run(); return json({ ok: true }); }
  if (rest === 'keep-pages' && m === 'POST') { await db.prepare('UPDATE albums SET pages_kept=? WHERE id=?').bind((vs[0].count - vs[0].cover) * 2, a.id).run(); return json({ ok: true }); }
  const oc = /^(comments|notes)\/(\d+)\/outcome$/.exec(rest || '');
  if (oc && m === 'PUT') { const t = text(b.outcome, 1000), r = await db.prepare(`UPDATE ${oc[1]} SET outcome=? WHERE id=? AND album_id=?`).bind(t, +oc[2], a.id).run(); need(r.meta.changes, 'Not found', 404); return json({ outcome: t }); }
  const cm = /^(comments|answer)\/(\d+)$/.exec(rest || ''), c = cm && await db.prepare('SELECT * FROM comments WHERE id=? AND album_id=?').bind(+cm[2], a.id).first(); if (cm) need(c, 'Not found', 404);
  const ver = vs.find(x => x.v === (c ? c.v : Number(b.v))); need(ver, 'A new version is available. Reload the page.', 409);
  if (cm?.[1] === 'answer' && m === 'PUT') {
    need(c.question, 'There is no question here.'); const reply = b.keep === true ? 'Keep it as it is' : text(b.reply, 2000); need(reply, 'Enter your answer.');
    const r = await db.prepare('UPDATE comments SET reply=?, state=? WHERE id=? RETURNING *').bind(reply, b.keep === true && c.by_who === 'claude' ? 'done' : 'new', c.id).first(); await touch(c.v); return json(seen(r));
  }
  if (rest === 'comments' && m === 'POST') {
    const r = await db.prepare("INSERT INTO comments (album_id,v,s,x,y,w,h,kind,body,to_s,to_x,to_y,path,by_who) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'studio') RETURNING *").bind(a.id, ver.v, ...comment(b, ver.count, STUDIO_KINDS)).first(); await touch(ver.v); return json(seen(r));
  }
  if (cm && (m === 'PUT' || m === 'DELETE')) {
    need(c.by_who === 'studio', 'Only your own changes can be edited here.', 403); need(c.state !== 'done', 'This change was already made. Add a new one.', 409);
    if (m === 'DELETE') { await db.prepare('DELETE FROM comments WHERE id=?').bind(c.id).run(); await touch(c.v); return json({ ok: true }); }
    const r = await db.prepare('UPDATE comments SET s=?,x=?,y=?,w=?,h=?,kind=?,body=?,to_s=?,to_x=?,to_y=?,path=? WHERE id=? RETURNING *').bind(...comment(b, ver.count, STUDIO_KINDS), c.id).first(); await touch(c.v); return json(seen(r));
  }
  if (rest === 'notes' && m === 'POST') {
    const t = text(b.body, 4000); need(t, 'Enter a comment.');
    const r = await db.prepare(`INSERT INTO notes (album_id,v,body,by_who) VALUES (?,?,?,'studio') RETURNING id,v,body,late,by_who AS "by",state,outcome`).bind(a.id, ver.v, t).first(); await touch(ver.v); return json(r);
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
    const [al, vs, cs, ns, studio, pr, gs, limit, pc, pp, ad] = await Promise.all([db.prepare('SELECT * FROM albums ORDER BY updated_at DESC').all(), db.prepare("SELECT * FROM versions WHERE status!='pending'").all(), db.prepare('SELECT * FROM comments ORDER BY s,id').all(), db.prepare('SELECT * FROM notes ORDER BY id').all(), setting(db, 'studio'), db.prepare('SELECT * FROM projects ORDER BY name COLLATE NOCASE').all(), db.prepare('SELECT * FROM guides ORDER BY lab,size').all(), limitOf(db), setting(db, 'pages_couple'), setting(db, 'pages_parent'), db.prepare('SELECT * FROM addresses').all()]);
    const per = a => vs.results.filter(v => v.album_id === a.id).sort((p, q) => q.v - p.v);
    return json({ studio, guides: gs.results, rules: { extra_limit: limit, pages_couple: +(pc || 0), pages_parent: +(pp || 0) }, projects: pr.results, albums: al.results.map(a => ({ ...a, ship: [...new Set([...shipItems(a), ...ad.results.filter(x => x.album_id === a.id).map(x => x.item)])].map(item => { const x = ad.results.find(x => x.album_id === a.id && x.item === item); return { item, address: x?.address || '', by: x?.by_who || '' }; }), versions: per(a), extra: extra(a, per(a)[0], labFor(a, per(a)[0], gs.results, pr.results.find(p => p.album_id === a.id && p.lab)?.lab, al.results.filter(x => x.guide_id)), limit), comments: cs.results.filter(c => c.album_id === a.id).map(row), notes: ns.results.filter(n => n.album_id === a.id) })) });
  }
  if (path === 'albums' && m === 'POST') {
    const b = await body(req), name = text(b.name, 120); need(name, 'Enter the album name.');
    const id = token(16), sold = +(await setting(db, /parent/i.test(`${b.detail} ${name}`) ? 'pages_parent' : 'pages_couple') || 0);
    await db.prepare('INSERT INTO albums (id,review_id,name,detail,email,pages_sold) VALUES (?,?,?,?,?,?)').bind(id, token(16), name, text(b.detail, 120), text(b.email, 200), sold).run();
    return json({ id });
  }
  if (path === 'rules' && m === 'PUT') {
    const b = await body(req), put = (k, v) => db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').bind(k, v);
    await db.batch([put('extra_limit', b.extra_limit === '' || b.extra_limit == null ? '' : String(num(b.extra_limit, 100000))), put('pages_couple', String(Math.round(num(b.pages_couple, 240)))), put('pages_parent', String(Math.round(num(b.pages_parent, 240))))]); return json({ ok: true });
  }
  const gd = /^guides(?:\/(\d+))?$/.exec(path);
  if (gd && (m === 'POST' || m === 'PUT')) {
    const b = await body(req), lab = text(b.lab, 80), size = text(b.size, 80); need(lab && size, 'Enter the lab, and the product and size.');
    const w = num(b.w, 100), h = num(b.h, 100), bl = num(b.bleed, 5), sf = num(b.safe, 5), fo = num(b.fold, 5); need(w > 0 && h > 0 && Math.max(bl, sf) * 2 < h && (Math.max(bl, sf) + fo) * 2 < w, 'Check the sizes. They are in inches.');
    const v = [lab, size, w, h, bl, sf, fo, b.spread_cost === '' || b.spread_cost == null ? null : num(b.spread_cost, 10000), text(b.source, 300)];
    if (gd[1]) { const r = await db.prepare("UPDATE guides SET lab=?,size=?,w=?,h=?,bleed=?,safe=?,fold=?,spread_cost=?,source=?,checked=date('now') WHERE id=?").bind(...v, +gd[1]).run(); need(r.meta.changes, 'Not found', 404); return json({ ok: true }); }
    return json(await db.prepare("INSERT INTO guides (lab,size,w,h,bleed,safe,fold,spread_cost,source,checked) VALUES (?,?,?,?,?,?,?,?,?,date('now')) RETURNING id").bind(...v).first());
  }
  if (gd?.[1] && m === 'DELETE') { await db.batch([db.prepare('UPDATE albums SET guide_id=0 WHERE guide_id=?').bind(+gd[1]), db.prepare('DELETE FROM guides WHERE id=?').bind(+gd[1])]); return json({ ok: true }); }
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
    await db.prepare('UPDATE albums SET name=?,detail=?,email=?,guide_id=?,pages_sold=?,ship_items=? WHERE id=?').bind(name, text(b.detail, 120), text(b.email, 200), Math.round(num(b.guide_id ?? a.guide_id, 1e9)), Math.round(num(b.pages_sold ?? a.pages_sold, 240)), text(b.ship_items ?? a.ship_items, 1000), id).run(); return json({ ok: true });
  }
  if (rest === 'addresses' && m === 'PUT') { // typed by the studio, for addresses that arrive by email
    const b = await body(req), item = text(b.item, 120), t = text(b.address, 600); need(item, 'Bad item');
    await (t ? db.prepare("INSERT OR REPLACE INTO addresses (album_id,item,address,by_who) VALUES (?,?,?,'studio')").bind(id, item, t) : db.prepare('DELETE FROM addresses WHERE album_id=? AND item=?').bind(id, item)).run(); return json({ ok: true });
  }
  if (!rest && m === 'DELETE') {
    let cursor; do { const l = await env.IMAGES.list({ prefix: id + '/', cursor }); for (const k of l.keys) await env.IMAGES.delete(k.name); cursor = l.list_complete ? null : l.cursor; } while (cursor);
    await db.batch(['comments', 'notes', 'pictures', 'versions', 'addresses'].map(t => db.prepare(`DELETE FROM ${t} WHERE album_id=?`).bind(id)).concat(db.prepare("UPDATE projects SET album_id='' WHERE album_id=?").bind(id), db.prepare('DELETE FROM albums WHERE id=?').bind(id)));
    return json({ ok: true });
  }
  if (rest === 'seen' && m === 'POST') { const r = await db.prepare("UPDATE versions SET seen_at=datetime('now') WHERE album_id=? AND v=? AND status='sent' AND seen_at=''").bind(id, a.version).run(); need(r.meta.changes, 'Nothing is waiting, or the client reopened it.', 409); return json({ ok: true }); }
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
