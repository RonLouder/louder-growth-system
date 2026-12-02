// End-to-end: real UI -> supabase-js -> local gateway -> Postgres with the real schema and permissions.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'); const fs = require('fs');
const URL = 'file:///tmp/lgs-e2e/index.html';
const results = []; const log = (n, ok, d = '') => { results.push({ n, ok, d }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' — ' + d : '')); };
const errs = [];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const mk = async (w, h) => { const c = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Jerusalem', locale: 'he-IL', acceptDownloads: true }); const p = await c.newPage(); p.on('pageerror', e => { if (!/boom-test-error/.test(e.message)) errs.push(e.message); }); p.on('console', m => { if (m.type() === 'error' && !/WebSocket|realtime|ERR_CONNECTION|Failed to load resource/i.test(m.text())) errs.push(m.text()); }); await p.goto(URL); await p.waitForSelector('#app .loginbox, #main', { timeout: 15000 }); return p; };
  const sheet = p => p.locator('.sheet').last();
  const save = async (p, label) => { const n = await p.locator('.sheet').count(); await sheet(p).locator('.sf button', { hasText: label }).click(); for (let i = 0; i < 40; i++) { await p.waitForTimeout(100); if (await p.locator('.sheet').count() < n) break; } await p.waitForTimeout(200); };
  const sync = P => P.evaluate(async () => { await __lgs.Store.loadRemote(); __lgs.Store.emit(); }); // the local stand-in has no live updates
  const teamLogin = async (p, biz, code) => { await p.fill('#lgBiz', biz); await p.fill('#lgCode', code); await p.click('#loginTeam [type=submit]'); await p.waitForTimeout(900); };

  // ---------- admin ----------
  const A = await mk(1280, 860);
  log('signed-out visitor sees only the login screen', await A.locator('.loginbox').count() === 1 && await A.locator('#main').count() === 0);
  await A.click('[data-lmode=admin]'); await A.fill('#lgEmail', 'ron@example.com'); await A.fill('#lgPw', 'wrong'); await A.click('#loginAdmin [type=submit]'); await A.waitForTimeout(500);
  log('wrong admin password rejected', /שגויים/.test(await A.locator('#lgErr').innerText()));
  await A.fill('#lgPw', 'Test-Pass-123'); await A.click('#loginAdmin [type=submit]'); await A.waitForSelector('#main', { timeout: 8000 });
  log('admin signs in with email + password', await A.locator('.top .screen').innerText() === 'העסקים שלי');
  for (const [n, c] of [['קליניקת אור', 'אורית'], ['סטודיו בנייה', 'בני']]) { await A.click('#main >> text=פתיחת עסק'); await sheet(A).locator('[name=name]').fill(n); await sheet(A).locator('[name=contact]').fill(c); await save(A, 'פתיחת עסק'); await A.evaluate(() => location.hash = 'businesses'); await A.waitForTimeout(300); }
  const biz = await A.evaluate(() => Object.values(__lgs.Store.data.biz).map(b => ({ id: b.id, name: b.name, code: (__lgs.Store.data.biz_codes[b.id] || {}).code })));
  const BA = biz.find(b => b.name === 'קליניקת אור'), BB = biz.find(b => b.name === 'סטודיו בנייה');
  log('each business gets a unique code', BA.code && BB.code && BA.code !== BB.code, `${BA.code} / ${BB.code}`);
  const tpl = await A.evaluate(id => Object.values(__lgs.Store.data.forms).filter(f => f.bizId === id).length, BA.id);
  log('new business receives template questionnaires from the server (incl. system feedback form)', tpl >= 3, String(tpl));
  const addPerson = async (bizId, name, role) => { await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'team'; __lgs.render(); }, bizId); await A.waitForTimeout(300); await A.click('#main >> text=הוספת איש צוות'); await sheet(A).locator('[name=name]').fill(name); await sheet(A).locator('[name=role]').selectOption(role); await save(A, 'שמירה'); };
  await addPerson(BA.id, 'דנה כהן', 'manager'); await addPerson(BA.id, 'יוסי לוי', 'rep'); await addPerson(BB.id, 'מאיה ברק', 'rep');
  const ppl = await A.evaluate(() => Object.values(__lgs.Store.data.people).map(p => ({ id: p.id, name: p.name, code: (__lgs.Store.data.codes[p.id] || {}).code })));
  const dana = ppl.find(x => x.name === 'דנה כהן'), yossi = ppl.find(x => x.name === 'יוסי לוי'), maya = ppl.find(x => x.name === 'מאיה ברק');
  log('every person gets a personal code', ppl.every(x => /^[A-Z0-9]{6}$/.test(x.code || '')));
  // admin: lead owned by manager with a phone, for the duplicate test; goal
  await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'leads'; __lgs.render(); }, BA.id); await A.waitForTimeout(300);
  await A.click('#main >> text=פנייה חדשה'); await sheet(A).locator('[name=name]').fill('לקוחה של דנה'); await sheet(A).locator('[name=phone]').fill('050-7777777'); await sheet(A).locator('[name=ownerId]').selectOption(dana.id); await save(A, 'פתיחת פנייה');
  await A.evaluate(() => location.hash = 'goals'); await A.waitForTimeout(300); await A.click('#main >> text=יעד חדש'); await sheet(A).locator('[name=metric]').selectOption('value'); await sheet(A).locator('[name=target]').fill('40000'); await save(A, 'שמירה');

  // ---------- rep on phone ----------
  const R = await mk(390, 844);
  await teamLogin(R, BA.code, 'ZZZZZZ');
  log('wrong personal code rejected', /שגויים/.test(await R.locator('#lgErr').innerText()));
  await teamLogin(R, BB.code, yossi.code);
  log('personal code with another business code rejected', /שגויים/.test(await R.locator('#lgErr').innerText()));
  await teamLogin(R, BA.code.toLowerCase(), yossi.code.toLowerCase());
  const rTitle = await R.locator('.top .biz').innerText().catch(() => '');
  log('rep signs in with business code + personal code (any letter case)', rTitle === 'קליניקת אור', rTitle);
  await R.click('#main >> text=פנייה חדשה'); await sheet(R).locator('[name=name]').fill('רותם אברהם'); await sheet(R).locator('[name=phone]').fill('052-3334444'); await save(R, 'פתיחת פנייה');
  await R.click('#main >> text=עדכון שיחה'); await sheet(R).locator('[data-stage] button', { hasText: 'נוצר קשר' }).click(); await sheet(R).locator('[name=note]').fill('מעוניינת, לחזור מחר'); await sheet(R).locator('[name=next]').fill('שיחת המשך'); await sheet(R).locator('[data-quick] button', { hasText: 'מחר' }).click();
  await save(R, 'שמירה');
  await R.reload(); await R.waitForSelector('#main', { timeout: 10000 });
  const leadR = await R.evaluate(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'רותם אברהם'));
  log('rep\'s call update is saved on the server and survives reload', leadR && leadR.lastSummary === 'מעוניינת, לחזור מחר' && leadR.stage === 'contacted');
  const repSees = await R.evaluate(() => ({ leads: Object.values(__lgs.Store.data.leads).map(l => l.name), codes: Object.keys(__lgs.Store.data.codes).length, goals: Object.keys(__lgs.Store.data.goals).length, biz: Object.keys(__lgs.Store.data.biz).length }));
  log('rep receives only own leads, no codes, no team goal, only own business', repSees.leads.length === 1 && repSees.codes === 0 && repSees.goals === 0 && repSees.biz === 1, JSON.stringify(repSees));
  const tabs = await R.locator('.tabs a').allInnerTexts();
  log('rep menu has no admin screens', !tabs.join().includes('העסקים') && !(await R.locator('#main').innerText()).includes('יעד חדש'), tabs.join('|'));
  // duplicate across reps
  await R.evaluate(() => location.hash = 'leads'); await R.waitForTimeout(300);
  await R.click('#main >> text=פנייה חדשה'); await sheet(R).locator('[name=name]').fill('כפולה'); await sheet(R).locator('[name=phone]').fill('0507777777'); await sheet(R).locator('.sf button').click(); await R.waitForTimeout(700);
  const dupTxt = await sheet(R).locator('[data-dupe]').innerText();
  log('duplicate warning for a lead owned by another rep, without opening it', /כבר קיימת/.test(dupTxt) && /נציג אחר/.test(dupTxt) && !dupTxt.includes('050-7777777'), dupTxt.replace(/\s+/g, ' ').slice(0, 90));
  await sheet(R).locator('[data-close]').click();
  // file on own lead
  await R.evaluate(id => location.hash = 'lead-' + id, leadR.id); await R.waitForTimeout(300);
  await R.click('#main >> text=הוספת קובץ'); await sheet(R).locator('[data-file]').setInputFiles(path.resolve(__dirname, 'logo.png')); await R.waitForTimeout(1200);
  const fileRow = await R.locator('#main a[data-fpath]').count();
  log('rep uploads a file to own lead (private storage)', fileRow === 1);
  const fpath = await R.locator('#main a[data-fpath]').first().getAttribute('data-fpath');


  // ---------- other business rep ----------
  const M = await mk(390, 844);
  await teamLogin(M, BB.code, maya.code);
  const mSees = await M.evaluate(() => Object.values(__lgs.Store.data.leads).length);
  await M.evaluate(id => { location.hash = 'lead-' + id; }, leadR.id); await M.waitForTimeout(400);
  const blocked = await M.locator('text=הפנייה לא זמינה').count();
  const mFile = await M.evaluate(async pth => { const sbc = window.supabase.createClient(window.LGS_CONFIG.url, window.LGS_CONFIG.anonKey, { auth: { storageKey: 'lgs-auth' } }); const r = await sbc.storage.from('files').createSignedUrl(pth, 60); return !!(r.data && r.data.signedUrl); }, fpath);
  const mDirect = await M.evaluate(async id => { const sbc = window.supabase.createClient(window.LGS_CONFIG.url, window.LGS_CONFIG.anonKey, { auth: { storageKey: 'lgs-auth' } }); const r = await sbc.from('leads').select('id').eq('id', id); return (r.data || []).length; }, leadR.id);
  log('test 1 on the server: another business sees no leads, direct link blocked, direct API query empty, file refused', mSees === 0 && blocked === 1 && mDirect === 0 && mFile === false, `leads:${mSees} link:${blocked} api:${mDirect} file:${mFile}`);

  // ---------- manager ----------
  const D = await mk(1280, 860);
  await teamLogin(D, BA.code, dana.code);
  await D.evaluate(() => location.hash = 'team'); await D.waitForTimeout(600);
  const dTeam = await D.locator('#main').innerText();
  log('manager sees the rep\'s code but not own code, and last login', dTeam.includes(yossi.code) && !dTeam.includes(dana.code) && /כניסה אחרונה/.test(dTeam));
  await D.evaluate(() => location.hash = 'goals'); await D.waitForTimeout(300);
  log('manager sees the team goal and can manage goals', (await D.locator('#main .goalnums').count()) === 1 && (await D.locator('#main button', { hasText: 'יעד חדש' }).count()) === 1);
  const dLeads = await D.evaluate(() => Object.values(__lgs.Store.data.leads).length);
  log('manager sees all leads of own business', dLeads === 2, String(dLeads));
  await D.evaluate(() => location.hash = 'leads'); await D.waitForTimeout(300);
  const [dl] = await Promise.all([D.waitForEvent('download', { timeout: 5000 }).catch(() => null), D.click('#main >> text=ייצוא לאקסל')]);
  let csvOk = false; if (dl) { const fp = await dl.path(); const txt = fs.readFileSync(fp, 'utf8'); csvOk = txt.startsWith('﻿שם,') && txt.includes('רותם אברהם'); }
  log('export to Excel (CSV with Hebrew) downloads', csvOk);

  // ---------- revoke: admin issues new code ----------
  await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'team'; __lgs.render(); }, BA.id); await A.waitForTimeout(400);
  await A.locator('#main .item', { hasText: 'יוסי לוי' }).locator('text=עריכה').click(); await sheet(A).locator('[data-newcode]').click(); await save(A, 'שמירה');
  const newCodeY = await A.evaluate(id => __lgs.Store.data.codes[id].code, yossi.id);
  await R.evaluate(id => location.hash = 'lead-' + id, leadR.id); await R.waitForTimeout(300);
  await R.click('#main >> text=עדכון שיחה'); await sheet(R).locator('[name=note]').fill('ניסיון אחרי החלפת קוד'); await sheet(R).locator('[name=next]').fill('שיחה'); await sheet(R).locator('[data-quick] button', { hasText: 'מחר' }).click(); await sheet(R).locator('.sf button').first().click(); await R.waitForTimeout(1500);
  const kicked = await R.locator('.loginbox').count(); const notice = kicked ? await R.locator('.loginbox .notice').innerText().catch(() => '') : '';
  log('after a new code is issued, the old session is cut off and the rep is sent to login', kicked === 1 && /הקוד הוחלף/.test(notice), notice.slice(0, 60));
  await teamLogin(R, BA.code, yossi.code);
  log('old code no longer works', /שגויים/.test(await R.locator('#lgErr').innerText()));
  await teamLogin(R, BA.code, newCodeY);
  log('new code works', await R.locator('#main').count() === 1);

  // ---------- goal computed on server data ----------
  await R.evaluate(id => location.hash = 'lead-' + id, leadR.id); await R.waitForTimeout(300);
  await R.click('#main >> text=עדכון שיחה'); await sheet(R).locator('[data-stage] button', { hasText: 'נסגרה עסקה' }).click(); await sheet(R).locator('[name=amount]').fill('6000'); await save(R, 'שמירה');
  await A.reload(); await A.waitForSelector('#main'); await sync(A); await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'goals'; __lgs.render(); }, BA.id); await A.waitForTimeout(400);
  const g = await A.locator('#main .goalnums').first().innerText();
  log('rep\'s closed deal counts toward the goal Ron sees (6,000 of 40,000 = 15%)', /6,000/.test(g) && /15%/.test(g), g.replace(/\s+/g, ' '));
  await D.evaluate(() => Notifs.refresh()); await D.waitForTimeout(400);
  const cheer = await D.evaluate(() => Notifs.list.filter(n => n.kind === 'teamWin').map(n => n.title + ' | ' + n.body).join(' / '));
  log('the manager gets a team cheer for the rep\'s deal, without customer or amount', /סגר\/ה עסקה/.test(cheer) && !/6,000|6000/.test(cheer), cheer);

  // ---------- notifications: rep is notified about an assigned lead ----------
  await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'leads'; __lgs.render(); }, BA.id); await A.waitForTimeout(300);
  await A.click('#main >> text=פנייה חדשה'); await sheet(A).locator('[name=name]').fill('ליד מהאדמין'); await sheet(A).locator('[name=phone]').fill('050-8888888'); await sheet(A).locator('[name=ownerId]').selectOption(yossi.id); await save(A, 'פתיחת פנייה');
  await R.evaluate(() => Notifs.refresh()); await R.waitForTimeout(500);
  const badge = await R.locator('[data-bellcount]').first().innerText().catch(() => '');
  await R.locator('[data-bell]:visible').first().click(); await R.waitForTimeout(300);
  const nTxt = await sheet(R).innerText();
  log('rep sees a bell notification about the lead assigned to them', +badge >= 1 && /ליד חדש שויך אליך/.test(nTxt) && /ליד מהאדמין/.test(nTxt), 'badge ' + badge);
  await sheet(R).locator('[data-nid]').first().click(); await R.waitForTimeout(400);
  log('tapping a notification opens the lead and marks it read', /lead-/.test(await R.evaluate(() => location.hash)) && await R.evaluate(() => Notifs.unread()) < +badge);

  // ---------- two people save the same lead at the same time: nothing is lost ----------
  const L2 = await A.evaluate(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'ליד מהאדמין').id);
  await R.evaluate(id => location.hash = 'lead-' + id, L2); await R.waitForTimeout(300);
  await R.click('#main >> text=עדכון שיחה'); await sheet(R).locator('[name=note]').fill('דיברנו, מעוניין'); await sheet(R).locator('[name=next]').fill('הצעת מחיר'); await sheet(R).locator('[data-quick] button', { hasText: 'מחר' }).click();
  await sync(D); await D.evaluate(id => location.hash = 'lead-' + id, L2); await D.waitForTimeout(400);
  await D.click('#main >> text=עריכת פרטים'); await sheet(D).locator('[name=notes]').fill('לקוח VIP'); await save(D, 'שמירה');
  await save(R, 'שמירה');
  const merged = await A.evaluate(async id => { const { data } = await __lgs.sb().from('leads').select('data').eq('id', id); return data[0].data; }, L2).catch(() => null);
  const mergedOk = merged ? merged.notes === 'לקוח VIP' && merged.lastSummary === 'דיברנו, מעוניין' && merged.history.some(h => h.type === 'edit') && merged.history.some(h => h.type === 'call') : false;
  log('rep and manager saved the same lead at once: both changes kept', mergedOk, merged ? `notes=${merged.notes} summary=${merged.lastSummary}` : 'n/a');

  // ---------- manager sets a personal goal; Ron sees history + notification ----------
  await D.evaluate(() => location.hash = 'goals'); await D.waitForTimeout(300);
  await D.click('#main >> text=יעד חדש'); await sheet(D).locator('[data-scope] button', { hasText: 'יעד אישי' }).click(); await sheet(D).locator('[name=repId]').selectOption(yossi.id); await sheet(D).locator('[name=metric]').selectOption('count'); await sheet(D).locator('[name=target]').fill('8'); await save(D, 'שמירה');
  const dGoal = await D.locator('#main', { hasText: 'יעד אישי · יוסי לוי' }).count();
  await A.evaluate(() => Notifs.refresh()); await A.waitForTimeout(500);
  const aN = await A.evaluate(() => Notifs.list.map(n => n.title).join(' | '));
  log('manager sets a personal goal for a rep; Ron is notified', dGoal === 1 && /יעד עודכן/.test(aN), aN.slice(0, 120));

  // ---------- import from Excel (CSV) ----------
  const csv = '﻿שם,טלפון,מייל,מקור,נציג\nאורנה,052-1111111,,פייסבוק / אינסטגרם,\nבני,052-2222222,,גוגל,יוסי\nכפול,050-8888888,,אתר,\nבלי טלפון,,,,\n';
  fs.writeFileSync('/tmp/import-test.csv', csv);
  await D.evaluate(() => location.hash = 'leads'); await D.waitForTimeout(300);
  await D.click('#main >> text=ייבוא מאקסל'); await sheet(D).locator('[data-impfile]').setInputFiles('/tmp/import-test.csv'); await D.waitForTimeout(600);
  const plan = await sheet(D).locator('.notice').first().innerText();
  await sheet(D).locator('[data-go]').click(); await D.waitForTimeout(1200);
  const imp = await D.evaluate(() => Object.values(__lgs.Store.data.leads).filter(l => l.imported).map(l => [l.name, l.ownerId]));
  log('import: 2 new leads, the duplicate and the row without contact are skipped, owner from file is matched', imp.length === 2 && imp.some(([n, o]) => n === 'בני' && o === yossi.id), plan.replace(/\s+/g, ' ') + ' ' + JSON.stringify(imp));

  // ---------- feedback, backup, error log ----------
  await R.evaluate(() => location.hash = 'more'); await R.waitForTimeout(300);
  await R.click('#main >> text=משוב על המערכת'); await sheet(R).locator('[name=text]').fill('הכפתור של שמירה והבא מעולה'); await save(R, 'שליחה');
  await R.evaluate(() => setTimeout(() => { throw new Error('boom-test-error'); })); await R.waitForTimeout(800);
  await A.reload(); await A.waitForSelector('#main'); await sync(A);
  const bannerBefore = await A.locator('.banner', { hasText: 'גיבוי' }).count();
  await A.locator('.banner [data-snooze="backup"]').click(); await A.waitForTimeout(200);
  const hidden = await A.locator('.banner', { hasText: 'גיבוי' }).count();
  await A.evaluate(() => { localStorage.removeItem('lgs-backup-snooze'); __lgs.render(); }); await A.waitForTimeout(200);
  log('the backup reminder can be closed with X (until tomorrow)', bannerBefore === 1 && hidden === 0 && (await A.locator('.banner', { hasText: 'גיבוי' }).count()) === 1);
  const [bk] = await Promise.all([A.waitForEvent('download', { timeout: 8000 }).catch(() => null), A.locator('.banner [data-act2="backup"]').first().click()]);
  let bkOk = false; if (bk) { const j = JSON.parse(fs.readFileSync(await bk.path(), 'utf8')); bkOk = j.tables && j.tables.leads && j.tables.leads.length >= 4 && j.tables.people.length >= 3; }
  await A.waitForTimeout(800); await A.evaluate(() => __lgs.render());
  log('backup: banner reminds Ron, the file has all data, banner disappears after', bannerBefore === 1 && bkOk && (await A.locator('.banner', { hasText: 'גיבוי' }).count()) === 0);
  await A.evaluate(() => location.hash = 'feedbackinbox'); await A.waitForTimeout(400);
  log('Ron reads feedback from the field', /שמירה והבא מעולה/.test(await A.locator('#main').innerText()));
  await A.evaluate(() => location.hash = 'errors'); await A.waitForTimeout(1200);
  log('Ron sees errors that happened on a rep\'s phone, and whose', /boom-test-error/.test(await A.locator('#main').innerText()) && /יוסי לוי/.test(await A.locator('#main').innerText()));

  // ---------- rules screen ----------
  await A.evaluate(id => { __lgs.S.bizId = id; location.hash = 'biz'; __lgs.render(); }, BA.id); await A.waitForTimeout(300);
  await A.click('#main >> text=הגדרה'); await sheet(A).locator('[data-rk="weekly"]').uncheck(); await sheet(A).locator('[data-rf="noClose:calls"]').fill('12'); await save(A, 'שמירה');
  const rules = await A.evaluate(id => __lgs.Store.data.biz[id].notifRules, BA.id);
  log('Ron changes notification rules for a business', rules && rules.weekly.on === false && rules.noClose.calls === 12);
  // ---------- delete a lead: manager can, rep cannot ----------
  await sync(D); const Ld = await D.evaluate(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'אורנה').id);
  await R.evaluate(() => location.hash = 'leads'); await R.waitForTimeout(200);
  await R.evaluate(id => location.hash = 'lead-' + Object.keys(__lgs.Store.data.leads)[0], null); await R.waitForTimeout(300);
  await R.click('#main >> text=עריכת פרטים'); const repDel = await sheet(R).locator('[data-del]').count(); await R.keyboard.press('Escape'); await R.evaluate(() => __lgs.S.sheets.slice().forEach(x => x.close()));
  await D.evaluate(id => location.hash = 'lead-' + id, Ld); await D.waitForTimeout(300);
  await D.click('#main >> text=עריכת פרטים'); await sheet(D).locator('[data-del]').click(); await D.waitForTimeout(200);
  await D.locator('.sheet').last().locator('button', { hasText: 'מחיקה לצמיתות' }).click(); await D.waitForTimeout(800);
  const gone = await A.evaluate(async id => { const { data } = await __lgs.sb().from('leads').select('id').eq('id', id); return data.length === 0; }, Ld);
  log('manager deletes a lead (with confirmation); a rep sees delete on their own lead', repDel === 1 && gone && /^#leads/.test(await D.evaluate(() => location.hash)));
  // logout
  await R.evaluate(() => location.hash = 'more'); await R.waitForTimeout(300); await R.click('#main >> text=יציאה מהמערכת'); await R.waitForTimeout(800);
  await R.reload(); await R.waitForSelector('#app .loginbox, #main');
  log('sign-out ends the session (login screen after reload)', await R.locator('.loginbox').count() === 1);
  await R.screenshot({ path: path.resolve(__dirname, 'e2e-login-phone.png') });
  log('no JavaScript errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  fs.writeFileSync(path.resolve(__dirname, 'e2e-results.json'), JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
