// Local stand-in for the Supabase HTTP API (auth / rest / storage) over a real Postgres with the real schema + RLS.
const http = require('http'); const { Pool } = require('pg'); const jwt = require('jsonwebtoken'); const crypto = require('crypto'); const fs = require('fs');
const SECRET = 'test-secret'; const DB = process.argv[2];
const pool = new Pool({ host: 'localhost', port: 54329, user: 'postgres', database: DB, max: 8 });
const users = {}; const refresh = {}; const blobs = {};
const ADMIN = { email: 'ron@example.com', password: 'Test-Pass-123', id: '00000000-0000-0000-0000-000000000001' };
const factors = {}; const challenges = {};
const userObj = u => ({ ...u, factors: (factors[u.id] || []).map(f => ({ ...f })) });
const mkSession = (u, aal = 'aal1') => { const access_token = jwt.sign({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, is_anonymous: !!u.is_anonymous, aal, amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: Math.floor(Date.now() / 1000) }] }, SECRET, { expiresIn: 3600 }); const rt = crypto.randomUUID(); refresh[rt] = { u, aal }; return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: rt, user: userObj(u) }; };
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
      if (gt === 'password') { if (body.email === ADMIN.email && body.password === ADMIN.password) { const u = { id: ADMIN.id, email: ADMIN.email, aud: 'authenticated', role: 'authenticated', is_anonymous: false, app_metadata: {}, user_metadata: {} }; users[u.id] = u; return send(res, 200, mkSession(u)); } return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 400 }); }
      if (gt === 'refresh_token') { const r = refresh[body.refresh_token]; if (!r) return send(res, 400, { error: 'invalid_grant', msg: 'bad refresh' }); return send(res, 200, mkSession(r.u, r.aal)); }
    }
    if (p === '/auth/v1/user') { if (!claims) return send(res, 401, { msg: 'no' }); return send(res, 200, userObj(users[claims.sub] || { id: claims.sub, email: claims.email, is_anonymous: claims.is_anonymous, aud: 'authenticated', role: 'authenticated' })); }
    // ---------- authenticator app (TOTP); the test code is always 123456 ----------
    if (p === '/auth/v1/factors' && req.method === 'POST') { const f = { id: crypto.randomUUID(), factor_type: 'totp', status: 'unverified', friendly_name: body.friendly_name, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }; (factors[claims.sub] = factors[claims.sub] || []).push(f); return send(res, 200, { id: f.id, type: 'totp', friendly_name: f.friendly_name, totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', secret: 'TESTSECRET', uri: 'otpauth://totp/test' } }); }
    let mf;
    if ((mf = p.match(/^\/auth\/v1\/factors\/([^/]+)$/)) && req.method === 'DELETE') { factors[claims.sub] = (factors[claims.sub] || []).filter(f => f.id !== mf[1]); return send(res, 200, { id: mf[1] }); }
    if ((mf = p.match(/^\/auth\/v1\/factors\/([^/]+)\/challenge$/))) { const id = crypto.randomUUID(); challenges[id] = mf[1]; return send(res, 200, { id, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }); }
    if ((mf = p.match(/^\/auth\/v1\/factors\/([^/]+)\/verify$/))) {
      if (body.code !== '123456' || challenges[body.challenge_id] !== mf[1]) return send(res, 400, { code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered', error_code: 'mfa_verification_failed' });
      const f = (factors[claims.sub] || []).find(x => x.id === mf[1]); if (f) f.status = 'verified';
      return send(res, 200, mkSession(users[claims.sub], 'aal2'));
    }
    if (p === '/auth/v1/logout') return send(res, 204, '', 'text/plain');
    // ---------- rest ----------
    let m;
    if ((m = p.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/))) {
      const fn = ident(m[1]); const keys = Object.keys(body).map(ident);
      const r = await asUser(claims, `select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as r`, keys.map(k => body[k]));
      return send(res, 200, r.rows[0].r ?? null);
    }
    if ((m = p.match(/^\/rest\/v1\/([a-z_]+)$/))) {
      const t = ident(m[1]); const wantRep = /return=representation/.test(req.headers.prefer || '');
      const where = [], params = [];
      for (const [k, v] of u.searchParams) {
        if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) continue;
        ident(k);
        if (v.startsWith('eq.')) { params.push(v.slice(3)); where.push(`${k}::text = $${params.length}`); }
        else if (v.startsWith('in.(')) { const vals = v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, '')); params.push(vals); where.push(`${k}::text = any($${params.length}::text[])`); }
      }
      const W = where.length ? ' where ' + where.join(' and ') : '';
      const sel = (u.searchParams.get('select') || '*').split(',').map(x => x === '*' ? '*' : ident(x.trim())).join(', ');
      if (req.method === 'GET') {
        let ord = 'id'; const o = u.searchParams.get('order'); if (o) { const [c, d] = o.split('.'); ord = ident(c) + (d === 'desc' ? ' desc' : ''); }
        const off = +u.searchParams.get('offset') || 0, lim = +u.searchParams.get('limit') || 1000;
        const r = await asUser(claims, `select ${sel} from public.${t}${W} order by ${ord} offset ${off} limit ${lim}`, params);
        return send(res, 200, r.rows);
      }
      if (req.method === 'POST') {
        const rows = Array.isArray(body) ? body : [body]; const out = [];
        for (const row of rows) { const ks = Object.keys(row).map(ident); const r = await asUser(claims, `insert into public.${t}(${ks.join(',')}) values (${ks.map((_, i) => '$' + (i + 1)).join(',')})${wantRep ? ' returning ' + sel : ''}`, ks.map(k => row[k])); if (wantRep) out.push(...r.rows); }
        return send(res, 201, wantRep ? out : undefined);
      }
      if (req.method === 'PATCH') {
        const ks = Object.keys(body).map(ident); const set = ks.map((k, i) => `${k} = $${params.length + i + 1}`).join(', ');
        const r = await asUser(claims, `update public.${t} set ${set}${W}${wantRep ? ' returning ' + sel : ''}`, [...params, ...ks.map(k => body[k])]);
        return send(res, 200, wantRep ? r.rows : undefined);
      }
      if (req.method === 'DELETE') { await asUser(claims, `delete from public.${t}${W}`, params); return send(res, 204, '', 'text/plain'); }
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
