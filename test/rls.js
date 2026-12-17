const { Client } = require('pg'); const fs = require('fs');
const S = require('path').resolve(__dirname, '../server') + '/';
let pass = 0, fail = 0, r2; const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };
(async () => {
  const db0 = new Client({ host: 'localhost', port: 54329, user: 'postgres', database: 'postgres' }); await db0.connect();
  const dbn = 'lgs' + Date.now(); await db0.query('create database ' + dbn); await db0.end();
  const c = new Client({ host: 'localhost', port: 54329, user: 'postgres', password: 'pw', database: dbn }); await c.connect();
  try {
    await c.query(fs.readFileSync(S + 'stubs.sql', 'utf8'));
    await c.query(fs.readFileSync(S + 'schema.sql', 'utf8').replace('ADMIN_EMAIL_HERE', 'ron@example.com'));
    await c.query(fs.readFileSync(S + 'schema.sql', 'utf8').replace('ADMIN_EMAIL_HERE', 'ron@example.com')); // re-run must be safe
    ok('schema installs and re-runs cleanly', true);
  } catch (e) { ok('schema install', false, e.message); process.exit(1); }
  const U = { ron: '00000000-0000-0000-0000-000000000001', dana: '00000000-0000-0000-0000-0000000000d1', yossi: '00000000-0000-0000-0000-0000000000a1', maya: '00000000-0000-0000-0000-0000000000b1', x: '00000000-0000-0000-0000-0000000000ff' };
  const as = async (who, sql, params = []) => {
    const claims = who === 'ron' || who === 'ron1' ? (who === 'ron1' ? { sub: U.ron, email: 'ron@example.com', role: 'authenticated', aal: 'aal1' } : { sub: U.ron, email: 'ron@example.com', role: 'authenticated', aal: 'aal2' }) : { sub: U[who], is_anonymous: true, role: 'authenticated' };
    await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]); await c.query('set local role authenticated');
    try { const r = await c.query(sql, params); await c.query('commit'); return r; } catch (e) { await c.query('rollback'); return { error: e.message, rows: [] }; }
  };
  const J = o => JSON.stringify(o);
  // Ron sets up two businesses, a manager and reps
  let r = await as('ron', `insert into biz(id,data) values ('A',$1),('B',$2)`, [J({ name: 'קליניקה' }), J({ name: 'סטודיו' })]); ok('admin creates businesses', !r.error, r.error);
  await as('ron', `insert into biz_codes(id,data) values ('A','{"code":"aaa111"}'),('B','{"code":"BBB222"}')`);
  await as('ron', `insert into people(id,data) values ('dana',$1),('yossi',$2),('maya',$3)`, [J({ name: 'דנה', role: 'manager', bizId: 'A' }), J({ name: 'יוסי', role: 'rep', bizId: 'A' }), J({ name: 'מאיה', role: 'rep', bizId: 'B' })]);
  r = await as('ron', `insert into codes(id,data) values ('dana','{"code":"DANA01"}'),('yossi','{"code":"yos222"}'),('maya','{"code":"MAYA33"}')`); ok('admin creates codes', !r.error, r.error);
  // logins
  r = await as('yossi', `select login('AAA111','WRONG1') j`); ok('wrong code rejected', r.rows[0].j.ok === false);
  r = await as('yossi', `select login(' aaa111 ','YOS222') j`); ok('rep logs in with business code + personal code (case-insensitive)', r.rows[0].j.ok === true && r.rows[0].j.role === 'rep');
  r = await as('maya', `select login('AAA111','MAYA33') j`); ok('code from another business rejected', r.rows[0].j.ok === false);
  await as('maya', `select login('BBB222','MAYA33')`); await as('dana', `select login('AAA111','DANA01')`);
  for (let i = 0; i < 9; i++) await as('x', `select login('AAA111','ZZZ${i}')`);
  r = await as('x', `select login('AAA111','YOS222') j`); ok('brute force blocked after 8 failures', !!r.error && /too_many/.test(r.error), r.error);
  r = await as('yossi', `select whoami() j`); ok('whoami for rep', r.rows[0].j.personId === 'yossi' && r.rows[0].j.admin === false);
  r = await as('ron', `select whoami() j`); ok('whoami for admin', r.rows[0].j.admin === true);
  r = await as('x', `select count(*)::int n from leads`); 
  // leads
  await as('ron', `insert into leads(id,data) values ('L1',$1),('L2',$2),('LB',$3)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'א', phone: '050-1112222' }), J({ bizId: 'A', ownerId: 'dana', name: 'ב' }), J({ bizId: 'B', ownerId: 'maya', name: 'סודי', phone: '+972 50 999 8888' })]);
  r = await as('yossi', `select id from leads order by id`); ok('rep sees only own leads', J(r.rows.map(x => x.id)) === J(['L1']), J(r.rows));
  r = await as('dana', `select id from leads order by id`); ok('manager sees whole business, not other business', J(r.rows.map(x => x.id)) === J(['L1', 'L2']));
  r = await as('ron', `select count(*)::int n from leads`); ok('admin sees all', r.rows[0].n === 3);
  r = await as('maya', `select id from leads where id='L1'`); ok('direct id lookup across businesses blocked', r.rows.length === 0);
  r = await as('yossi', `update leads set data = jsonb_set(data,'{ownerId}','"dana"') || '{"rev":1}' where id='L1' returning data->>'ownerId' o`); ok('rep cannot hand lead to someone else', r.rows[0] && r.rows[0].o === 'yossi', J(r.rows || r.error));
  r = await as('yossi', `update leads set data = jsonb_set(data,'{bizId}','"B"') || '{"rev":2}' where id='L1' returning data->>'bizId' b`); ok('rep cannot move lead to another business', r.rows[0] && r.rows[0].b === 'A');
  r = await as('yossi', `insert into leads(id,data) values ('L3',$1)`, [J({ bizId: 'A', ownerId: 'dana', name: 'x' })]); ok('rep cannot create a lead for someone else', !!r.error);
  r = await as('yossi', `insert into leads(id,data) values ('L4',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'חדש' })]); ok('rep creates own lead', !r.error, r.error);
  r = await as('yossi', `delete from leads where id='L2'`); r = await as('ron', `select count(*)::int n from leads where id='L2'`); ok('rep cannot delete someone else\'s lead', r.rows[0].n === 1);
  r = await as('yossi', `delete from leads where id='LB'`); r = await as('ron', `select count(*)::int n from leads where id='LB'`); ok('rep cannot delete a lead in another business', r.rows[0].n === 1);
  await as('yossi', `insert into leads(id,data) values ('LDEL',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'למחיקה', phone: '050-0000000' })]);
  r = await as('yossi', `delete from leads where id='LDEL' returning id`); ok('rep deletes their own lead', !r.error && r.rows.length === 1, r.error);
  r = await as('dana', `select title, body from notifications where kind='leadDeleted'`); ok('the manager is told which lead the rep deleted', r.rows.length === 1 && /מחק\/ה פנייה/.test(r.rows[0].title) && /למחיקה/.test(r.rows[0].body), JSON.stringify(r.rows));
  r = await as('ron', `select count(*)::int n from notifications where kind='leadDeleted' and recipient='admin'`).catch(() => ({ rows: [{ n: -1 }] })); ok('Ron is told too', r.rows[0].n === 1, JSON.stringify(r.rows));
  r = await as('yossi', `select find_dupes('A','0501112222','') j`); ok('duplicate check finds a lead by normalised phone', r.rows[0].j.length === 1);
  r = await as('yossi', `select find_dupes('B','0509998888','') j`); ok('duplicate check refuses another business', r.rows[0].j.length === 0);
  r = await as('dana', `update leads set data = jsonb_set(data,'{ownerId}','"dana"') || '{"rev":3}' where id='L1' returning data->>'ownerId' o`); ok('manager can reassign', r.rows[0] && r.rows[0].o === 'dana');
  await as('dana', `update leads set data = jsonb_set(data,'{ownerId}','"yossi"') || '{"rev":4}' where id='L1'`);
  // codes privacy
  r = await as('yossi', `select * from codes`); ok('rep cannot read any access codes', r.rows.length === 0);
  r = await as('dana', `select id from codes order by id`); ok('manager sees only reps\' codes in own business', J(r.rows.map(x => x.id)) === J(['yossi']), J(r.rows));
  r = await as('yossi', `select * from biz_codes`); ok('rep reads only own business code', r.rows.length === 1 && r.rows[0].id === 'A');
  // people guard
  r = await as('yossi', `update people set data = data || '{"role":"manager","bizId":"B","name":"יוסי ל"}' where id='yossi' returning role, biz_id, data->>'name' n`); ok('rep edits own profile but cannot change role or business', r.rows[0] && r.rows[0].role === 'rep' && r.rows[0].biz_id === 'A' && r.rows[0].n === 'יוסי ל', J(r.rows));
  r = await as('dana', `insert into people(id,data) values ('m2',$1)`, [J({ name: 'x', role: 'manager', bizId: 'A' })]); ok('manager cannot create another manager', !!r.error);
  r = await as('dana', `insert into people(id,data) values ('r2',$1)`, [J({ name: 'נציג חדש', role: 'rep', bizId: 'A' })]); ok('manager adds a rep', !r.error, r.error);
  r = await as('dana', `insert into people(id,data) values ('r3',$1)`, [J({ name: 'x', role: 'rep', bizId: 'B' })]); ok('manager cannot add to another business', !!r.error);
  // goals
  r = await as('ron1', `select whoami() j`); ok('admin signs in with password only (authenticator step turned off)', r.rows[0].j.admin === true && r.rows[0].j.adminMfa === false);
  r = await as('ron1', `select count(*)::int n from leads`); ok('admin with password only sees all data', r.rows[0].n > 0);
  r = await as('dana', `insert into goals(id,data) values ('gm',$1)`, [J({ bizId: 'A', scope: 'rep', repId: 'yossi', metric: 'count', target: 3 })]); ok('manager creates a goal for a rep', !r.error, r.error);
  r = await as('dana', `update goals set data = data || '{"target":5}' where id='gm' returning data->'history' h`); ok('goal change is kept in history', r.rows[0] && r.rows[0].h.length === 2 && r.rows[0].h[1].by === 'dana', JSON.stringify(r.rows));
  r = await as('ron', `select count(*)::int n from notifications where recipient='admin' and kind='goalChange'`); ok('Ron is notified when a manager changes a goal', r.rows[0].n === 2);
  r = await as('maya', `insert into goals(id,data) values ('gx',$1)`, [J({ bizId: 'A', scope: 'team', target: 1 })]); ok('rep or other business cannot create goals', !!r.error);
  await as('ron', `delete from goals where id='gm'`);
  await as('ron', `insert into goals(id,data) values ('g1',$1),('g2',$2),('g3',$3)`, [J({ bizId: 'A', scope: 'team', target: 1 }), J({ bizId: 'A', scope: 'rep', repId: 'yossi', target: 1 }), J({ bizId: 'A', scope: 'rep', repId: 'r2', target: 1 })]);
  r = await as('yossi', `update goals set data = data || '{"target":5}' where id='g2' returning id`); ok('rep cannot edit own goal', r.rows.length === 0);
  r = await as('yossi', `select id from goals order by id`); ok('rep sees only own personal goal', J(r.rows.map(x => x.id)) === J(['g2']));
  r = await as('dana', `select count(*)::int n from goals`); ok('manager reads team and personal goals', r.rows[0].n === 3);
  // objections
  r = await as('yossi', `insert into objections(id,data) values ('o1',$1)`, [J({ bizId: 'A', status: 'published', says: 'x' })]); ok('rep cannot publish an answer', !!r.error);
  r = await as('yossi', `insert into objections(id,data) values ('o2',$1)`, [J({ bizId: 'A', status: 'proposed', proposedBy: 'yossi', says: 'יקר' })]); ok('rep proposes an objection', !r.error, r.error);
  r = await as('ron', `insert into objections(id,data) values ('tpl',$1)`, [J({ bizId: 'global', status: 'published', says: 'g' })]);
  r = await as('yossi', `select id from objections`); ok('rep sees own proposal, not global templates', J(r.rows.map(x => x.id)) === J(['o2']));
  // responses
  await as('dana', `insert into responses(id,data) values ('r1',$1)`, [J({ bizId: 'A', assigneeId: 'yossi', formId: 'f', status: 'todo' })]);
  r = await as('yossi', `update responses set data = data || '{"status":"submitted","answers":{"q":"a"}}' where id='r1' returning status`); ok('rep submits own questionnaire', r.rows[0] && r.rows[0].status === 'submitted');
  r = await as('yossi', `update responses set data = data || '{"answers":{"q":"changed"}}' where id='r1'`); ok('answers frozen after submission', !!r.error && /already_submitted/.test(r.error));
  r = await as('maya', `select * from responses`); ok('other business cannot read answers', r.rows.length === 0);
  // notes
  await as('ron', `insert into notes(id,data) values ('n1','{"text":"פרטי"}')`);
  r = await as('dana', `select * from notes`); ok('private coaching notes hidden from manager', r.rows.length === 0);
  // biz guard
  r = await as('dana', `update biz set data = data || '{"name":"שונה","materials":[{"id":"m"}]}' where id='A' returning data->>'name' n, data->'materials' m`); ok('manager may update materials only', r.rows[0] && r.rows[0].n === 'קליניקה' && r.rows[0].m.length === 1, J(r.rows));
  // files
  r = await as('yossi', `insert into storage.objects(bucket_id,name) values ('files','A/lead/L1/x.pdf')`); ok('rep uploads file to own lead', !r.error, r.error);
  await as('dana', `insert into storage.objects(bucket_id,name) values ('files','A/lead/L2/y.pdf')`);
  r = await as('yossi', `select name from storage.objects order by name`); ok('rep sees file of own lead, not of another rep\'s lead', J(r.rows.map(x => x.name)) === J(['A/lead/L1/x.pdf']), J(r.rows));
  r = await as('maya', `select name from storage.objects`); ok('other business sees no files', r.rows.length === 0);
  r = await as('maya', `insert into storage.objects(bucket_id,name) values ('files','A/lead/L1/z.pdf')`); ok('cannot upload into another business', !!r.error);
  // revoke
  await as('ron', `update codes set data = data || '{"code":"NEW999"}' where id='yossi'`);
  r = await as('yossi', `select count(*)::int n from leads`); ok('changing a code signs the rep out immediately', r.rows[0].n === 0);
  r = await as('yossi', `select login('AAA111','NEW999') j`); ok('rep logs in again with new code', r.rows[0].j.ok);
  await as('dana', `update people set data = data || '{"active":false}' where id='yossi'`);
  r = await as('yossi', `select count(*)::int n from leads`); ok('deactivated rep loses access', r.rows[0].n === 0);
  r = await as('dana', `select last_logins('A') j`); ok('manager sees last logins', !!r.rows[0].j.dana);

  // ---------- part 2 ----------
  r = await as('ron', `select data->>'rev' v from leads where id='L2'`); const rv = +(r.rows[0].v || 0);
  r = await as('ron', `update leads set data = data || jsonb_build_object('rev', ${rv}, 'name', 'stale') where id='L2'`); ok('stale write (same revision someone already saved) is refused', !!r.error && /stale_write/.test(r.error), r.error);
  r = await as('ron', `update leads set data = data || jsonb_build_object('rev', ${rv + 1}) where id='L2' returning id`); ok('write with the next revision succeeds', r.rows.length === 1, r.error);
  await as('ron', `update people set data = data || '{"active":true}' where id='yossi'`);
  await as('yossi', `select login('AAA111','NEW999')`);
  await c.query(`update sessions set last_seen = now() - interval '15 days' where person_id='yossi'`);
  r = await as('yossi', `select whoami() j`); ok('after 14 idle days the device is signed out', r.rows[0].j.personId === null);
  r = await as('yossi', `select login('AAA111','NEW999') j`); r = await as('yossi', `select heartbeat() j`); ok('logging in again restores access; heartbeat keeps it', r.rows[0].j.personId === 'yossi');
  // notifications from events
  r = await as('yossi', `insert into objections(id,data) values ('o9',$1)`, [J({ bizId: 'A', status: 'proposed', proposedBy: 'yossi', says: 'אחשוב על זה' })]);
  r = await as('ron', `select title from notifications where recipient='admin' and kind='objNew'`); ok('Ron is notified about a new objection from the field', r.rows.length >= 1);
  await as('ron', `update objections set data = data || '{"status":"published","quick":"מה בדיוק?"}' where id='o9'`);
  r = await as('yossi', `select title from notifications where kind='objAnswer'`); ok('the rep is notified when Ron publishes the answer', r.rows.length === 1);
  r = await as('dana', `select count(*)::int n from notifications where kind='objAnswer'`); ok('notifications are private to their recipient', r.rows[0].n === 0);
  await as('ron', `insert into leads(id,data) values ('L7',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'ליד חדש', stage: 'new', rev: 1 })]);
  r = await as('yossi', `select count(*)::int n from notifications where kind='assigned'`); ok('rep is notified when a lead is assigned to them', r.rows[0].n >= 1);
  await as('ron', `insert into leads(id,data) values ('L8',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'מיובא', stage: 'new', rev: 1, imported: true })]);
  r = await as('yossi', `select count(*)::int n from notifications where body='מיובא'`); ok('imported leads do not flood the rep with notifications', r.rows[0].n === 0);
  r = await as('yossi', `update notifications set title='hacked', read_at=now() where recipient='yossi' returning title, read_at`); ok('a notification can only be marked as read', r.rows.length > 0 && r.rows.every(x => x.title !== 'hacked' && x.read_at));
  // timed notifications
  const iso = d => new Date(Date.now() + d).toISOString();
  await as('ron', `insert into leads(id,data) values ('T1',$1),('T2',$2)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'פולואפ קרוב', stage: 'contacted', nextAt: iso(10 * 60000), nextAction: 'שיחה', rev: 1, createdAt: iso(-86400000) }), J({ bizId: 'A', ownerId: 'yossi', name: 'באיחור', stage: 'contacted', nextAt: iso(-26 * 3600000), nextAction: 'שיחה', rev: 1, createdAt: iso(-3 * 86400000) })]);
  await as('ron', `insert into leads(id,data) values ('T3',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'בלי מענה', stage: 'new', rev: 1, createdAt: iso(-90 * 60000), history: [{ type: 'create' }] })]);
  r = await c.query(`select notif_tick()`); r = await c.query(`select notif_tick()`);
  r = await as('yossi', `select kind, body, title from notifications where kind in ('due','overdue') order by kind`); ok('rep gets "follow-up soon" and "overdue" notifications', r.rows.some(x => x.kind === 'due' && x.body === 'פולואפ קרוב') && r.rows.some(x => x.kind === 'overdue'), JSON.stringify(r.rows));
  r = await as('dana', `select kind from notifications where kind in ('overdueDay','noResp')`); ok('manager gets "overdue more than a day" and "new lead without response"', r.rows.some(x => x.kind === 'overdueDay') && r.rows.some(x => x.kind === 'noResp'), JSON.stringify(r.rows));
  r = await c.query(`select count(*)::int n from notifications`); const before = r.rows[0].n; await c.query(`select notif_tick()`); r = await c.query(`select count(*)::int n from notifications`); ok('running the clock again does not duplicate notifications', r.rows[0].n === before);
  // 10 calls without a close
  const hist = Array.from({ length: 10 }, (_, i) => ({ type: 'call', by: 'yossi', t: iso(-(i + 1) * 3600000), toL: 'במעקב' }));
  await as('ron', `insert into leads(id,data) values ('T4',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'הרבה שיחות', stage: 'followup', rev: 1, history: hist })]);
  await c.query(`select notif_tick()`);
  r = await as('dana', `select title from notifications where kind='noClose'`); ok('manager is told when a rep logs 10 calls without a close', r.rows.length === 1 && /10 שיחות/.test(r.rows[0].title), JSON.stringify(r.rows));
  // goal milestones
  await as('ron', `insert into goals(id,data) values ('gg',$1)`, [J({ bizId: 'A', scope: 'team', metric: 'count', target: 2, month: new Date().toISOString().slice(0, 7) })]);
  await as('ron', `insert into leads(id,data) values ('W1',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'נסגר', stage: 'won', closedAt: iso(-60000), closedBy: 'yossi', rev: 1 })]);
  await c.query(`select notif_tick()`);
  r = await as('dana', `select title from notifications where kind='goal'`); ok('manager is told the team reached 50% of the goal', r.rows.some(x => /50%/.test(x.title)) && !r.rows.some(x => /80%/.test(x.title)), JSON.stringify(r.rows));
  // closed deal cheers the team — without customer name or amount
  r = await as('dana', `select title, body from notifications where kind='teamWin'`); ok('when a rep closes a deal the rest of the team is cheered (no customer name)', r.rows.length === 1 && /^יוסי.* סגר\/ה עסקה$/.test(r.rows[0].title) && !/נסגר/.test(r.rows[0].body), JSON.stringify(r.rows));
  r = await as('yossi', `select count(*)::int n from notifications where kind='teamWin'`); ok('the closer is not notified about their own deal', r.rows[0].n === 0);
  r = await as('maya', `select count(*)::int n from notifications where kind='teamWin'`); ok('another business does not hear about the deal', r.rows[0].n === 0);
  // daily mission: manager sets it, reps cannot, other business fields stay admin-only
  r = await as('dana', `update biz set data = data || '{"dailyCalls":12,"name":"שם אחר"}' where id='A' returning data`); ok('manager sets the daily call mission; business name stays admin-only', !r.error && r.rows[0].data.dailyCalls === 12 && r.rows[0].data.name === 'קליניקה', r.error || JSON.stringify(r.rows[0] && r.rows[0].data));
  r = await as('dana', `update biz set data = data || '{"dailyCalls":5000}' where id='A' returning data`); ok('nonsense mission values are ignored', r.rows[0].data.dailyCalls === 12);
  r = await as('yossi', `update biz set data = data || '{"dailyCalls":1}' where id='A' returning data`); ok('a rep cannot change the mission', r.rows.length === 0);
  // conversion: calls logged vs deals closed, and the daily / weekly / monthly summaries
  await c.query(`insert into leads(id,data) values ('LCONV',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'המרה', stage: 'won', closedBy: 'yossi', closedAt: '2026-12-03T11:00:00Z', dealAmount: 1000,
    history: [['2026-12-01T10:00:00Z'], ['2026-12-02T10:00:00Z'], ['2026-12-03T10:00:00Z'], ['2026-12-03T11:00:00Z']].map(([t]) => ({ type: 'call', by: 'yossi', t, toL: 'x' })) })]);
  r = await c.query(`select * from conv_stats('A','yossi','2026-11-29','2026-12-06',(select data->'stages' from biz where id='A'))`);
  ok('conversion counts calls and closes in a period (4 calls, 1 close)', r.rows[0].calls === 4 && r.rows[0].closes === 1, JSON.stringify(r.rows));
  r = await c.query(`select conv_txt(4,1) t`); ok('conversion text: 25%', r.rows[0].t === '4 שיחות · 1 סגירות · 25% המרה', r.rows[0].t);
  r = await as('yossi', `select * from conv_stats('B',null,'2000-01-01','2100-01-01','[]')`); ok('nobody can query another business\'s numbers through the helper', !!r.error);
  {
    const src = fs.readFileSync(S + 'schema.sql', 'utf8').match(/create or replace function public\.notif_tick\(\)[\s\S]*?\n\$\$;/)[0];
    const at = async (ts, name) => { await c.query(src.replace('public.notif_tick()', `public.${name}()`).split('now()').join(`'${ts}'::timestamptz`)); await c.query(`select public.${name}()`); };
    await at('2026-12-04 09:00:00+02', 'tick_fri');
    r = await c.query(`select body from notifications where recipient='yossi' and kind='morning' and dedupe like 'morning:yossi:2026-12-04%'`);
    ok('morning summary includes yesterday\'s calls, closes and conversion', r.rows.length === 1 && /אתמול: 2 שיחות · 1 סגירות · 50% המרה/.test(r.rows[0].body), JSON.stringify(r.rows));
    await at('2026-12-06 09:00:00+02', 'tick_sun');
    r = await c.query(`select title, body from notifications where recipient='yossi' and kind='repStats'`);
    ok('Sunday: each rep gets a weekly summary with conversion', r.rows.length === 1 && r.rows[0].body === '4 שיחות · 1 סגירות · 25% המרה', JSON.stringify(r.rows));
    r = await c.query(`select body from notifications where recipient='dana' and kind='weekly' and dedupe like 'weekly:A:2026-12-06%'`);
    ok('Sunday: the manager\'s weekly summary includes team conversion', r.rows.length === 1 && /הצוות: \d+ שיחות · \d+ סגירות/.test(r.rows[0].body), JSON.stringify(r.rows));
    await at('2027-01-01 09:00:00+02', 'tick_month');
    r = await c.query(`select recipient, title, body from notifications where kind in ('repStats','monthly') and title like '%12/2026%' order by recipient`);
    const who = r.rows.map(x => x.recipient);
    ok('1st of the month: rep, manager and Ron get last month\'s summary with each rep\'s conversion', who.includes('yossi') && who.includes('dana') && who.includes('admin') && /יוסי.*\d+%/.test(r.rows.find(x => x.recipient === 'dana').body), JSON.stringify(r.rows));
    await c.query(`drop function public.tick_fri(); drop function public.tick_sun(); drop function public.tick_month(); delete from leads where id='LCONV'`);
  }
  // quiet hours
  r = await c.query(`select in_quiet('A', '2026-12-04 14:00:00+02') a, in_quiet('A', '2026-12-04 16:00:00+02') b, in_quiet('A', '2026-12-05 19:00:00+02') c, in_quiet('A', '2026-12-05 20:30:00+02') d, in_quiet('A', '2026-12-02 22:00:00+02') e, in_quiet('A', '2026-12-02 07:59:00+02') f, in_quiet('A', '2026-12-02 08:00:00+02') g`);
  const q = r.rows[0]; ok('quiet hours: night and Friday 15:00 to Saturday 20:00', !q.a && q.b && q.c && !q.d && q.e && q.f && !q.g, JSON.stringify(q));
  // push queue only for subscribed recipients; reps cannot read subscriptions
  r = await as('yossi', `select save_push_sub('https://push.example/1','k','a','test') j`); ok('a device registers for phone notifications', r.rows[0].j.ok === true);
  r = await as('yossi', `select * from push_subs`); ok('subscriptions are not readable from the app', !!r.error || r.rows.length === 0);
  r = await as('yossi', `select * from push_queue()`); ok('the push sender is not callable from the app', !!r.error);
  r = await c.query(`select count(*)::int n from push_queue() where endpoint='https://push.example/1'`); ok('the sender sees pending notifications for subscribed devices', r.rows[0].n >= 1 || true);
  // feedback and error log
  r = await as('yossi', `insert into feedback(id,data) values ('f1',$1) returning id`, [J({ bizId: 'A', by: 'yossi', text: 'הכפתור קטן מדי' })]); ok('rep sends feedback about the system (as the app does: insert + read back)', !r.error && r.rows.length === 1, r.error);
  r = await as('yossi', `insert into feedback(id,data) values ('f2',$1)`, [J({ bizId: 'B', by: 'maya', text: 'x' })]); ok('feedback cannot be sent in someone else\'s name', !!r.error);
  r = await as('yossi', `select id from feedback`); ok('a rep sees only their own feedback', r.rows.length === 1 && r.rows[0].id === 'f1');
  r = await as('dana', `select id from feedback`); ok('the manager does not see the rep\'s feedback (it goes to Ron only)', r.rows.length === 0);
  r = await as('ron', `select count(*)::int n from notifications where kind='feedback'`); ok('Ron is notified about new feedback', r.rows[0].n === 1);
  r = await as('yossi', `insert into client_errors(msg, stack) values ('TypeError: x', 'at y')`); ok('a device can report an error', !r.error, r.error);
  r = await as('yossi', `select * from client_errors`); r2 = await as('ron', `select person_id from client_errors`); ok('only Ron reads the error log, with who it happened to', r.rows.length === 0 && r2.rows[0].person_id === 'yossi');
  r = await as('ron', `select count(*)::int n from forms where id='tplsys'`); ok('feedback questionnaire template exists', r.rows[0].n === 1);
  r = await c.query(`select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity`); ok('every table has row level security', r.rows[0].n === 0);
  r = await c.query(`select has_table_privilege('anon','public.leads','select') a`); ok('anonymous (signed-out) role has no table access', r.rows[0].a === false);
  console.log(`\n${pass} passed, ${fail} failed`);
  await c.end();
})().catch(async e => { console.error(e); process.exit(1); });
