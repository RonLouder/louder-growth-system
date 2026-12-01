// Local stand-in for the Supabase HTTP API (auth / rest / storage) over a real Postgres with the real schema + RLS.
const http = require('http'); const { Pool } = require('pg'); const jwt = require('jsonwebtoken'); const crypto = require('crypto'); const fs = require('fs');
const SECRET = 'test-secret'; const DB = process.argv[2];
const pool = new Pool({ host: 'localhost', port: 54329, user: 'postgres', database: DB, max: 8 });
const users = {}; const refresh = {}; const blobs = {};
const ADMIN = { email: 'ron@example.com', password: 'Test-Pass-123', id: '00000000-0000-0000-0000-000000000001' };
const mkSession = u => { const access_token = jwt.sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, is_anonymous: !!u.is_anonymous }, SECRET, { expiresIn: 3600 }); const rt = crypto.randomUUID(); refresh[rt] = u; return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: rt, user: u }; };
const userOf = req => { const h = req.headers.authorization || ''; const t = h.replace(/^Bearer /, ''); try { const c = jwt.verify(t, SECRET); return c; } catch { return null; } };
async function asUser(claims, sql, params) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims || {})]);
    await c.query(claims ? 'set local role authenticated' : 'set local role anon');
    const r = await c.query(sql, params); await c.query('commit'); return r;
  } catch (e) { await c.query('rollback').catch(() => { }); throw e; } finally { c.release(); }
}
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }); res.end(body === undefined ? '' : (type === 'application/json' ? JSON.stringify(body) : body)); };
const pgErr = (res, e) => send(res, e.code === '42501' ? 403 : 400, { code: e.code, message: e.message, details: null, hint: null });
const readBody = req => new Promise(r => { const ch = []; req.on('data', d => ch.push(d)); req.on('end', () => r(Buffer.concat(ch))); });
const ident = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('bad ident'); return s; };
http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 200, '', 'text/plain');
  const u = new URL(req.url, 'http://x'); const p = u.pathname; const raw = await readBody(req); let body = {}; try { body = raw.length && /json/.test(req.headers['content-type'] || '') ? JSON.parse(raw) : {}; } catch { }
  const claims = userOf(req);
  try {
    // ---------- auth ----------
    if (p === '/auth/v1/signup' && req.method === 'POST') { const usr = { id: crypto.randomUUID(), aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }; users[usr.id] = usr; return send(res, 200, mkSession(usr)); }
    if (p === '/auth/v1/token') {
      const gt = u.searchParams.get('grant_type');
      if (gt === 'password') { if (body.email === ADMIN.email && body.password === ADMIN.password) return send(res, 200, mkSession({ id: ADMIN.id, email: ADMIN.email, aud: 'authenticated', role: 'authenticated', is_anonymous: false, app_metadata: {}, user_metadata: {} })); return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 400 }); }
      if (gt === 'refresh_token') { const usr = refresh[body.refresh_token]; if (!usr) return send(res, 400, { error: 'invalid_grant', msg: 'bad refresh' }); return send(res, 200, mkSession(usr)); }
    }
    if (p === '/auth/v1/user') { if (!claims) return send(res, 401, { msg: 'no' }); return send(res, 200, users[claims.sub] || { id: claims.sub, email: claims.email, is_anonymous: claims.is_anonymous, aud: 'authenticated', role: 'authenticated' }); }
    if (p === '/auth/v1/logout') return send(res, 204, '', 'text/plain');
    // ---------- rest ----------
    let m;
    if ((m = p.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/))) {
      const fn = ident(m[1]); const keys = Object.keys(body).map(ident);
      const r = await asUser(claims, `select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as r`, keys.map(k => body[k]));
      return send(res, 200, r.rows[0].r ?? null);
    }
    if ((m = p.match(/^\/rest\/v1\/([a-z_]+)$/))) {
      const t = ident(m[1]); const idf = u.searchParams.get('id'); const idEq = idf && idf.startsWith('eq.') ? idf.slice(3) : null;
      const wantRep = /return=representation/.test(req.headers.prefer || '');
      if (req.method === 'GET') {
        const off = +u.searchParams.get('offset') || 0, lim = +u.searchParams.get('limit') || 1000;
        const r = await asUser(claims, `select id, data from public.${t} ${idEq ? 'where id = $1' : ''} order by id offset ${off} limit ${lim}`, idEq ? [idEq] : []);
        return send(res, 200, r.rows);
      }
      if (req.method === 'POST') { const rows = Array.isArray(body) ? body : [body]; for (const row of rows) await asUser(claims, `insert into public.${t}(id, data) values ($1, $2)`, [row.id, row.data]); return send(res, 201, wantRep ? rows : undefined); }
      if (req.method === 'PATCH') { const r = await asUser(claims, `update public.${t} set data = $2 where id = $1 returning id`, [idEq, body.data]); return send(res, 200, wantRep ? r.rows : undefined); }
      if (req.method === 'DELETE') { await asUser(claims, `delete from public.${t} where id = $1`, [idEq]); return send(res, 204, '', 'text/plain'); }
    }
    // ---------- storage ----------
    if ((m = p.match(/^\/storage\/v1\/object\/sign\/files\/(.+)$/)) && req.method === 'POST') {
      const name = decodeURIComponent(m[1]); const r = await asUser(claims, `select name from storage.objects where bucket_id='files' and name=$1`, [name]);
      if (!r.rows.length) return send(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      const tok = crypto.randomUUID(); blobs['tok:' + tok] = name; return send(res, 200, { signedURL: `/object/sign/files/${encodeURIComponent(name)}?token=${tok}` });
    }
    if ((m = p.match(/^\/storage\/v1\/object\/sign\/files\/(.+)$/)) && req.method === 'GET') { const name = blobs['tok:' + u.searchParams.get('token')]; if (!name) return send(res, 400, { message: 'bad token' }); return send(res, 200, blobs[name].data, blobs[name].type); }
    if ((m = p.match(/^\/storage\/v1\/object\/files\/(.+)$/)) && req.method === 'POST') {
      const name = decodeURIComponent(m[1]);
      try { await asUser(claims, `insert into storage.objects(bucket_id, name, owner) values ('files', $1, $2)`, [name, claims && claims.sub]); } catch (e) { return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }); }
      blobs[name] = { data: raw, type: req.headers['content-type'] }; return send(res, 200, { Key: 'files/' + name, Id: crypto.randomUUID() });
    }
    send(res, 404, { message: 'not handled ' + req.method + ' ' + p });
  } catch (e) { pgErr(res, e); }
}).listen(54321, () => console.log('gateway on 54321'));
