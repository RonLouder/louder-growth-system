const EmbeddedPostgres = require('embedded-postgres').default;
const { Client } = require('pg'); const fs = require('fs');
const S = '/home/claude/lgs/server/';
let pass = 0, fail = 0; const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };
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
    const claims = who === 'ron' ? { sub: U.ron, email: 'ron@example.com', role: 'authenticated' } : { sub: U[who], is_anonymous: true, role: 'authenticated' };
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
  r = await as('yossi', `update leads set data = jsonb_set(data,'{ownerId}','"dana"') where id='L1' returning data->>'ownerId' o`); ok('rep cannot hand lead to someone else', r.rows[0] && r.rows[0].o === 'yossi', J(r.rows || r.error));
  r = await as('yossi', `update leads set data = jsonb_set(data,'{bizId}','"B"') where id='L1' returning data->>'bizId' b`); ok('rep cannot move lead to another business', r.rows[0] && r.rows[0].b === 'A');
  r = await as('yossi', `insert into leads(id,data) values ('L3',$1)`, [J({ bizId: 'A', ownerId: 'dana', name: 'x' })]); ok('rep cannot create a lead for someone else', !!r.error);
  r = await as('yossi', `insert into leads(id,data) values ('L4',$1)`, [J({ bizId: 'A', ownerId: 'yossi', name: 'חדש' })]); ok('rep creates own lead', !r.error, r.error);
  r = await as('yossi', `delete from leads where id='L1'`); r = await as('ron', `select count(*)::int n from leads where id='L1'`); ok('rep cannot delete leads', r.rows[0].n === 1);
  r = await as('yossi', `select find_dupes('A','0501112222','') j`); ok('duplicate check finds a lead by normalised phone', r.rows[0].j.length === 1);
  r = await as('yossi', `select find_dupes('B','0509998888','') j`); ok('duplicate check refuses another business', r.rows[0].j.length === 0);
  r = await as('dana', `update leads set data = jsonb_set(data,'{ownerId}','"dana"') where id='L1' returning data->>'ownerId' o`); ok('manager can reassign', r.rows[0] && r.rows[0].o === 'dana');
  await as('dana', `update leads set data = jsonb_set(data,'{ownerId}','"yossi"') where id='L1'`);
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
  r = await as('dana', `insert into goals(id,data) values ('g1',$1)`, [J({ bizId: 'A', scope: 'team', metric: 'value', target: 40000 })]); ok('manager cannot create goals', !!r.error);
  await as('ron', `insert into goals(id,data) values ('g1',$1),('g2',$2),('g3',$3)`, [J({ bizId: 'A', scope: 'team', target: 1 }), J({ bizId: 'A', scope: 'rep', repId: 'yossi', target: 1 }), J({ bizId: 'A', scope: 'rep', repId: 'r2', target: 1 })]);
  r = await as('dana', `update goals set data = data || '{"target":5}' where id='g1' returning id`); ok('manager cannot edit goals', r.rows.length === 0);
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
  r = await c.query(`select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity`); ok('every table has row level security', r.rows[0].n === 0);
  r = await c.query(`select has_table_privilege('anon','public.leads','select') a`); ok('anonymous (signed-out) role has no table access', r.rows[0].a === false);
  console.log(`\n${pass} passed, ${fail} failed`);
  await c.end();
})().catch(async e => { console.error(e); process.exit(1); });
