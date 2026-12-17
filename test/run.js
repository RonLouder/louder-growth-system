// Acceptance tests for Louder Growth System (preview mode, data in localStorage).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'); const fs = require('fs');
const URL = 'file:///tmp/lgs-preview/index.html';
const seed = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../server/seed.json'), 'utf8'));
const results = []; const log = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + detail : '')); };
const shot = async (p, n) => p.screenshot({ path: path.resolve(__dirname, n + '.png'), fullPage: false });

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctxD = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'Asia/Jerusalem', locale: 'he-IL' });
  await ctxD.addInitScript(s => { if (!localStorage.getItem('lgs-local-v1')) { const d = { forms: {}, objections: {} }; s.forms.forEach(f => d.forms[f.id] = f); s.objections.forEach(o => d.objections[o.id] = o); localStorage.setItem('lgs-local-v1', JSON.stringify(d)); } }, seed);
  const p = await ctxD.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL); await p.waitForSelector('#main');
  const sheet = () => p.locator('.sheet').last();
  const fill = async (name, v) => sheet().locator(`[name="${name}"]`).fill(String(v));
  const save = async (label, pg = p) => { const n = await pg.locator('.sheet').count(); await pg.locator('.sheet').last().locator('.sf button', { hasText: label }).click(); for (let i = 0; i < 30; i++) { await pg.waitForTimeout(100); if (await pg.locator('.sheet').count() < n) break; } await pg.waitForTimeout(150); };
  const ev = (fn, a) => p.evaluate(fn, a);

  // ---- open two businesses
  for (const [n, c] of [['קליניקת אור', 'אורית'], ['סטודיו בנייה', 'בני']]) {
    await p.goto(URL + '#businesses'); await p.waitForTimeout(250); await p.click('#main >> text=פתיחת עסק');
    await fill('name', n); await fill('contact', c);
    await save('פתיחת עסק');
  }
  const biz = await ev(() => Object.values(__lgs.Store.data.biz).map(b => ({ id: b.id, name: b.name })));
  const A = biz.find(b => b.name === 'קליניקת אור').id, B = biz.find(b => b.name === 'סטודיו בנייה').id;
  const copied = await ev(A => ({ f: Object.values(__lgs.Store.data.forms).filter(f => f.bizId === A).length, o: Object.values(__lgs.Store.data.objections).filter(o => o.bizId === A).length }), A);
  log('פתיחת עסק מעתיקה תבניות כלליות', copied.f === 3 && copied.o === 8, `${copied.f} שאלונים, ${copied.o} התנגדויות`);

  // ---- team
  const addPerson = async (bizId, name, role) => {
    await ev(id => { __lgs.S.bizId = id; }, bizId); await p.goto(URL + '#team'); await p.evaluate(() => __lgs.render());
    await p.waitForTimeout(200); await p.click('#main >> text=הוספת איש צוות'); await fill('name', name); await sheet().locator('[name=role]').selectOption(role); await save('שמירה');
  };
  await addPerson(A, 'דנה כהן', 'manager'); await addPerson(A, 'יוסי לוי', 'rep'); await addPerson(B, 'מאיה ברק', 'rep');
  const ppl = await ev(() => Object.values(__lgs.Store.data.people).map(x => ({ id: x.id, name: x.name, code: (__lgs.Store.data.codes[x.id] || {}).code })));
  const yossi = ppl.find(x => x.name === 'יוסי לוי'), maya = ppl.find(x => x.name === 'מאיה ברק'), dana = ppl.find(x => x.name === 'דנה כהן');
  log('הוספת צוות וקודים אישיים', ppl.length === 3 && ppl.every(x => /^[A-Z0-9]{6}$/.test(x.code)));

  // ---- service for biz A
  await ev(id => { __lgs.S.bizId = id; }, A); await p.goto(URL + '#services'); await ev(() => __lgs.render());
  await p.waitForTimeout(200); await p.click('#main >> text=שירות חדש'); await fill('name', 'טיפול פנים'); await fill('forWhom', 'לקוחות חדשות'); await sheet().locator('[name=top]').check(); await save('שמירה');

  // ---- lead in biz B (for separation)
  await ev(id => { __lgs.S.bizId = id; }, B); await p.goto(URL + '#leads'); await ev(() => __lgs.render());
  await p.waitForTimeout(200); await p.click('#main >> text=פנייה חדשה'); await fill('name', 'לקוח סודי של B'); await fill('phone', '050-1112222'); await save('פתיחת פנייה');
  const leadB = await ev(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'לקוח סודי של B').id);
  await p.waitForTimeout(250); await p.click('#main >> text=הוספת קובץ'); await sheet().locator('[data-file]').setInputFiles(path.resolve(__dirname, 'logo.png')); await p.waitForTimeout(600);

  // ========== TEST 1: separation
  await ev(id => { __lgs.S.viewAs = id; location.hash = ''; __lgs.render(); }, yossi.id);
  await p.goto(URL + '#leads'); await ev(() => __lgs.render());
  const listHasB = await p.locator('text=לקוח סודי של B').count();
  await p.goto(URL + '#lead-' + leadB); await ev(() => __lgs.render());
  const direct = await p.locator('text=הפנייה לא זמינה').count();
  await p.goto(URL + '#leads'); await ev(() => __lgs.render()); await p.fill('input[type=search]', '1112222'); await p.waitForTimeout(400);
  const searchB = await p.locator('#main .item').count();
  const fileUrlVisible = await p.locator('a', { hasText: 'logo.png' }).count();
  log('בדיקה 1: הפרדה בין עסקים (רשימה, קישור ישיר, חיפוש, קובץ)', !listHasB && direct === 1 && searchB === 0 && fileUrlVisible === 0, `ברשימה:${listHasB} קישור ישיר חסום:${direct} חיפוש:${searchB} קובץ:${fileUrlVisible}`);
  await ev(() => { __lgs.S.viewAs = null; });

  // ========== TEST 2: rep day on phone
  await ev(id => { __lgs.S.bizId = id; }, A);
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem', locale: 'he-IL', storageState: await ctxD.storageState(), hasTouch: true, isMobile: true });
  const m = await phone.newPage(); m.on('pageerror', e => errs.push('m:' + e.message));
  await m.goto(URL); await m.waitForSelector('#main');
  await m.evaluate(d => localStorage.setItem('lgs-local-v1', d), await p.evaluate(() => localStorage.getItem('lgs-local-v1'))); await m.reload(); await m.waitForSelector('#main');
  await m.evaluate(id => { __lgs.S.viewAs = id; location.hash = ''; __lgs.render(); }, yossi.id);
  const mSheet = () => m.locator('.sheet').last();
  await m.waitForTimeout(250); await m.click('#main >> text=פנייה חדשה'); await mSheet().locator('[name=name]').fill('רותם אברהם'); await mSheet().locator('[name=phone]').fill('052-3334444');
  await mSheet().locator('.sf button').click(); await m.waitForTimeout(400);
  await shot(m, 'phone-lead');
  await m.click('#main >> text=עדכון שיחה');
  await mSheet().locator('[data-stage] button', { hasText: 'נוצר קשר' }).click();
  await mSheet().locator('[name=note]').fill('דיברנו, מעוניינת בטיפול פנים. ביקשה שאחזור מחר.');
  await mSheet().locator('[name=next]').fill('שיחת המשך');
  await mSheet().locator('[data-quick] button', { hasText: 'מחר' }).click();
  await shot(m, 'phone-call-update');
  const saveBtnVisible = await mSheet().locator('.sf button').first().isVisible();
  await mSheet().locator('.sf button', { hasText: /^שמירה$/ }).dblclick(); await m.waitForTimeout(600);
  const leadR = await m.evaluate(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'רותם אברהם'));
  const callEvents = leadR.history.filter(h => h.type === 'call').length;
  await m.reload(); await m.waitForSelector('#main');
  await m.evaluate(id => { __lgs.S.viewAs = id; __lgs.render(); }, yossi.id);
  await m.goto(URL + '#lead-' + leadR.id); await m.evaluate(() => __lgs.render());
  const persisted = await m.locator('text=ביקשה שאחזור מחר').count();
  const tomorrow = await m.evaluate(id => { const l = __lgs.Store.data.leads[id]; const d = new Date(l.nextAt); const t = new Date(); t.setDate(t.getDate() + 1); return d.toDateString() === t.toDateString(); }, leadR.id);
  await m.goto(URL + '#today'); await m.evaluate(() => __lgs.render());
  const inToday = await m.locator('#main .fu-sec:not(#fu-week) .item', { hasText: 'רותם אברהם' }).count(); // tomorrow's follow-up moves to 'later this week'
  log('בדיקה 2א: תיעוד שיחה וקביעת חזרה למחר נשמרים אחרי רענון', persisted > 0 && tomorrow && inToday === 0 && saveBtnVisible, `סיכום:${persisted > 0} מחר:${tomorrow} יצא מ"היום":${inToday === 0}`);
  log('לחיצה כפולה על שמירה יוצרת עדכון אחד', callEvents === 1, `${callEvents} עדכונים`);
  await m.goto(URL + '#lead-' + leadR.id); await m.evaluate(() => __lgs.render());
  await m.click('#main >> text=עדכון שיחה');
  await mSheet().locator('[data-stage] button', { hasText: 'נסגרה עסקה' }).click();
  await mSheet().locator('[name=amount]').fill('1800');
  await mSheet().locator('.sf button').first().click(); await m.waitForTimeout(500);
  const closed = await m.evaluate(id => { const l = __lgs.Store.data.leads[id]; return { stage: l.stage, nextAt: l.nextAt, closedBy: l.closedBy, closedAt: !!l.closedAt }; }, leadR.id);
  await m.goto(URL + '#leads'); await m.evaluate(() => __lgs.render()); await m.selectOption('[data-change=fwhen]', 'open');
  const stillOpen = await m.locator('#main .item', { hasText: 'רותם אברהם' }).count();
  log('בדיקה 2ב: סגירת עסקה מורידה את הפולואפ ומשייכת לנציג', closed.stage === 'won' && !closed.nextAt && closed.closedBy === yossi.id && stillOpen === 0);

  // ========== TEST 3: objection help mid-call
  await m.click('text=ניקוי').catch(() => { });
  await m.click('#main >> text=פנייה חדשה'); await mSheet().locator('[name=name]').fill('גלית שמש'); await mSheet().locator('[name=email]').fill('galit@example.com'); await mSheet().locator('.sf button').click(); await m.waitForTimeout(400);
  await m.click('#main >> text=עדכון שיחה');
  await mSheet().locator('[name=note]').fill('אמרה שזה יקר לה, משווה לקליניקה אחרת');
  await mSheet().locator('[data-objs]').click();
  await mSheet().locator('[data-objq]').fill('יקר'); await m.waitForTimeout(200);
  const found = await mSheet().locator('.objx .quick').first().textContent();
  await shot(m, 'phone-objections');
  await mSheet().locator('.objx-first button', { hasText: 'העתקה' }).first().click(); await m.waitForTimeout(300);
  if (await m.locator('.sheet .sh h2', { hasText: 'העתקה' }).count()) await m.locator('.sheet').last().locator('[data-close]').click();
  await m.locator('.sheet').last().locator('[data-close]').click(); await m.waitForTimeout(200);
  const draft = await mSheet().locator('[name=note]').inputValue();
  log('בדיקה 3: עזרה בזמן שיחה — הטיוטה נשמרת אחרי חזרה מההתנגדויות', draft === 'אמרה שזה יקר לה, משווה לקליניקה אחרת' && /יקר ביחס למה/.test(found), `נמצא: ${found.slice(0, 30)}…`);
  await mSheet().locator('[data-close]').click();

  // failure path: save fails, text kept
  await m.click('#main >> text=עדכון שיחה');
  const keepTxt = await mSheet().locator('[name=note]').inputValue();
  await mSheet().locator('[name=next]').fill('שליחת הצעה'); await mSheet().locator('[data-quick] button', { hasText: 'היום' }).click();
  await m.evaluate(() => { __lgs.Store.failNext = true; });
  await mSheet().locator('.sf button').first().click(); await m.waitForTimeout(500);
  const errShown = await mSheet().locator('[data-err]').textContent(); const kept = await mSheet().locator('[name=note]').inputValue();
  log('עדכון שנכשל שומר את הטקסט ומציג הסבר', /נסו שוב/.test(errShown) && kept === keepTxt && keepTxt.length > 0, errShown);
  await mSheet().locator('.sf button').first().click(); await m.waitForTimeout(500);

  // ========== TEST 4: questionnaire + file from phone
  await p.evaluate(d => localStorage.setItem('lgs-local-v1', d), await m.evaluate(() => localStorage.getItem('lgs-local-v1')));
  await p.reload(); await p.waitForSelector('#main'); await p.evaluate(id => { __lgs.S.bizId = id; }, A);
  await p.goto(URL + '#forms'); await p.evaluate(() => __lgs.render());
  for (let i = 0; i < 20 && !(await p.locator('#main .item', { hasText: 'שאלון משוב לאחר תרגול' }).count()); i++) { await p.evaluate(id => { __lgs.S.bizId = id; location.hash = 'forms'; __lgs.render(); }, A); await p.waitForTimeout(150); }
  await p.locator('#main .item', { hasText: 'שאלון משוב לאחר תרגול' }).locator('text=הקצאה').click();
  await sheet().locator('[name=who]').selectOption(yossi.id); await save('הקצאה');
  await m.evaluate(d => localStorage.setItem('lgs-local-v1', d), await p.evaluate(() => localStorage.getItem('lgs-local-v1')));
  await m.reload(); await m.waitForSelector('#main'); await m.evaluate(id => { __lgs.S.viewAs = id; location.hash = 'forms'; __lgs.render(); }, yossi.id); await m.waitForTimeout(200);
  await m.click('#main >> text=שאלון משוב לאחר תרגול');
  await mSheet().locator('input[data-qid=q1]').fill('שאלת בירור על מחיר');
  await mSheet().locator('select[data-qid=q2]').selectOption('4');
  await mSheet().locator('[data-upq=q5] [data-file]').setInputFiles(path.resolve(__dirname, 'phone-call-update.png')); await m.waitForTimeout(800);
  await m.waitForTimeout(900);
  const autosaved = await m.evaluate(() => Object.values(__lgs.Store.data.responses)[0].status);
  await mSheet().locator('.sf button', { hasText: 'הגשה' }).click(); await m.waitForTimeout(500);
  const resp = await m.evaluate(() => Object.values(__lgs.Store.data.responses)[0]);
  // admin sees it (same browser storage: copy phone storage into desktop)
  const st = await phone.storageState(); const ls = st.origins.find(o => o.origin === 'null' || o.origin.startsWith('file'));
  const data = await m.evaluate(() => localStorage.getItem('lgs-local-v1'));
  await p.evaluate(d => { localStorage.setItem('lgs-local-v1', d); }, data); await p.reload(); await p.waitForSelector('#main');
  await p.evaluate(id => { __lgs.S.bizId = id; location.hash = 'forms'; __lgs.render(); }, A); await p.waitForTimeout(200);
  await p.locator('#main .item', { hasText: 'יוסי לוי' }).first().click();
  const adminSees = await sheet().locator('text=שאלת בירור על מחיר').count();
  const adminFile = await sheet().locator('.file').count();
  await sheet().locator('[data-close]').click();
  // edit template: add question
  const fbForm = await p.evaluate(A => Object.values(__lgs.Store.data.forms).find(f => f.bizId === A && f.title === 'שאלון משוב לאחר תרגול').id, A);
  await p.locator('#main .item', { hasText: 'שאלון משוב לאחר תרגול' }).locator('text=עריכה').click();
  await sheet().locator('[data-addq]').click(); await sheet().locator('[data-q]').last().locator('[data-l]').fill('שאלה חדשה שנוספה אחרי ההגשה'); await save('שמירה');
  await p.locator('#main .item', { hasText: 'יוסי לוי' }).first().click();
  const oldVersionKept = (await sheet().locator('text=שאלה חדשה שנוספה אחרי ההגשה').count()) === 0;
  await sheet().locator('[data-close]').click();
  const newVer = await p.evaluate(id => __lgs.Store.data.forms[id].version, fbForm);
  log('בדיקה 4: שאלון עם קובץ מהטלפון, צפייה כמנהל, ההגשה צמודה לנוסח המקורי', autosaved === 'draft' && resp.status === 'submitted' && adminSees > 0 && adminFile === 1 && oldVersionKept && newVer === 2 && resp.snapshot.version === 1, `טיוטה אוטומטית:${autosaved} קובץ:${adminFile} נוסח הגשה:${resp.snapshot.version} נוסח נוכחי:${newVer}`);

  // ========== TEST 5: monthly goal
  await p.evaluate(id => { __lgs.S.bizId = id; location.hash = 'goals'; __lgs.render(); }, A); await p.waitForTimeout(200);
  // remove earlier test deal so the month starts clean for the target scenario
  await p.evaluate(() => { const l = Object.values(__lgs.Store.data.leads).find(x => x.name === 'רותם אברהם'); l.closedAt = '2026-01-15T10:00:00Z'; __lgs.Store.persistLocal(); });
  await p.click('#main >> text=יעד חדש');
  await sheet().locator('[name=metric]').selectOption('value'); await fill('target', 40000); await save('שמירה');
  const mkWon = async (name, amount) => {
    await p.goto(URL + '#leads'); await p.evaluate(() => __lgs.render()); await p.click('#main >> text=פנייה חדשה');
    await fill('name', name); await fill('phone', '05' + Math.floor(1e7 + Math.random() * 8e7)); await sheet().locator('[name=ownerId]').selectOption(yossi.id); await save('פתיחת פנייה');
    await p.click('#main >> text=עדכון שיחה'); await sheet().locator('[data-stage] button', { hasText: 'נסגרה עסקה' }).click(); await fill('amount', amount); await save('שמירה');
  };
  await mkWon('עסקה ראשונה', 6000); await mkWon('עסקה שנייה', 4000);
  await p.goto(URL + '#goals'); await p.evaluate(() => __lgs.render());
  const g1 = await p.locator('#main .goalnums').first().innerText();
  const calc1 = await p.evaluate(() => { const g = Object.values(__lgs.Store.data.goals)[0]; const k = __lgs.goalCalc(g); return [k.value, Math.round(k.pct * 10) / 10]; });
  const second = await p.evaluate(() => Object.values(__lgs.Store.data.leads).find(l => l.name === 'עסקה שנייה').id);
  await p.goto(URL + '#lead-' + second); await p.evaluate(() => __lgs.render()); await p.click('#main >> text=פתיחה מחדש'); await save('פתיחה מחדש');
  await p.goto(URL + '#goals'); await p.evaluate(() => __lgs.render());
  const g2 = await p.locator('#main .goalnums').first().innerText();
  const calc2 = await p.evaluate(() => { const k = __lgs.goalCalc(Object.values(__lgs.Store.data.goals)[0]); return [k.value, Math.round(k.pct * 10) / 10]; });
  const otherMonth = await p.evaluate(() => { const l = Object.values(__lgs.Store.data.leads).find(x => x.name === 'רותם אברהם'); const g = Object.values(__lgs.Store.data.goals)[0]; return { counted: __lgs.goalCalc(g).deals.some(d => d.id === l.id), month: l.closedAt.slice(0, 7) }; });
  // month boundary in business time zone: 31 Oct 23:30 Israel time = 31 Oct 21:30Z belongs to October
  const tzOk = await p.evaluate(() => { const iso = '2026-10-31T22:30:00Z'; return [new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Jerusalem' }).formatToParts(new Date(iso)).map(x => x.value).join(''), iso]; });
  await p.evaluate(id => { __lgs.S.viewAs = id; location.hash = 'goals'; __lgs.render(); }, dana.id); await p.waitForTimeout(200);
  const mgrEdit = await p.locator('#main button', { hasText: 'עריכה' }).count() + await p.locator('#main button', { hasText: 'יעד חדש' }).count();
  const mgrSees = await p.locator('#main .goalnums').count();
  await p.evaluate(() => { __lgs.S.viewAs = null; });
  log('בדיקה 5א: יעד 40,000 ₪ — 6,000 + 4,000 = 10,000 ₪ ו-25%', calc1[0] === 10000 && calc1[1] === 25 && /10,000/.test(g1) && /25%/.test(g1), g1.replace(/\s+/g, ' '));
  log('בדיקה 5ב: פתיחה מחדש של העסקה השנייה — 6,000 ₪ ו-15%', calc2[0] === 6000 && calc2[1] === 15 && /6,000/.test(g2) && /15%/.test(g2), g2.replace(/\s+/g, ' '));
  log('בדיקה 5ג: עסקה מחודש אחר לא נספרת', !otherMonth.counted, 'נסגרה ' + otherMonth.month);
  log('בדיקה 5ד: מנהל העסק רואה את היעד ויכול לנהל יעדים', mgrSees === 1 && mgrEdit >= 1);

  // ========== TEST 6: improvement cycle
  await p.goto(URL + '#cycles'); await p.evaluate(() => __lgs.render());
  await p.click('#main >> text=פתיחת מחזור שיפור');
  await fill('title', 'הצעות בלי מועד חזרה'); await fill('finding', 'הצעות נשלחות בלי לקבוע מועד חזרה'); await fill('change', 'בכל שליחת הצעה קובעים מועד לשיחה'); await fill('behavior', 'בסיום השיחה נקבע מועד חזרה בכרטיס הפנייה');
  await save('פתיחת המחזור');
  const checks = await p.locator('#main tbody tr').count();
  const addObs = async (cs, res) => { await p.locator('#main button', { hasText: 'תצפית' }).first().click(); await sheet().locator('[name=repId]').selectOption(yossi.id); await fill('caseId', cs); await sheet().locator(`[data-res] button`, { hasText: new RegExp('^' + res + '$') }).click(); await fill('feedback', 'משוב ל' + cs); await save('שמירת תצפית'); };
  await addObs('case-1', 'כן'); await addObs('case-2', 'כן'); await addObs('case-3', 'כן'); await addObs('case-4', 'לא'); await addObs('case-5', 'לא חל');
  const s1 = await p.evaluate(() => { const c = Object.values(__lgs.Store.data.cycles)[0]; return __lgs.implStats(c.id); });
  await addObs('case-1', 'כן');
  const s2 = await p.evaluate(() => { const c = Object.values(__lgs.Store.data.cycles)[0]; return __lgs.implStats(c.id); });
  const shown = await p.locator('#main .stat b').first().innerText(); const shownN = await p.locator('#main .stat span').first().innerText();
  await p.click('#main >> text=קבוצה חדשה'); await fill('name', 'אחרי השינוי'); const t = new Date(); const iso = d => d.toISOString().slice(0, 10);
  await fill('entryFrom', iso(new Date(t - 5 * 864e5))); await fill('entryTo', iso(t)); await fill('windowDays', 14); await fill('n', 10); await fill('success', 3); await save('שמירה');
  const maturing = await p.locator('#main .chip', { hasText: 'בהבשלה' }).count();
  await shot(p, 'desktop-cycle');
  log('בדיקה 6: 3 כן, 1 לא, 1 לא חל → 75% יישום מתוך 4; שמירה חוזרת לא משנה', checks === 4 && s1.pct === 75 && s1.n === 4 && s2.pct === 75 && s2.n === 4 && /75%/.test(shown) && /4/.test(shownN), `${shown} · ${shownN}`);
  log('בדיקה 6ב: קבוצה שטרם השלימה את חלון המדידה מסומנת "בהבשלה"', maturing === 1);

  // ========== TEST 7: branding and layout
  const sizes = [['desktop', 1280, 860], ['tablet', 820, 1180], ['phone', 390, 844]];
  let layoutOk = true; const det = [];
  for (const [n, w, h] of sizes) {
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Jerusalem', storageState: await ctxD.storageState() });
    const q = await c2.newPage(); await q.goto(URL); await q.waitForSelector('#main');
    await q.evaluate(d => localStorage.setItem('lgs-local-v1', d), await p.evaluate(() => localStorage.getItem('lgs-local-v1'))); await q.reload(); await q.waitForSelector('#main');
    for (const r of ['businesses', 'dash', 'leads', 'objections', 'goals', 'cycles', 'forms', 'services', 'team', 'biz']) {
      await q.evaluate(r => { location.hash = r; }, r); await q.waitForTimeout(120);
      const over = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) { layoutOk = false; det.push(`${n}/${r}:+${over}px`); }
    }
    const title = await q.title();
    const logo = await q.evaluate(w => { const el = [...document.querySelectorAll('img[alt=LOUDER]')].find(i => i.offsetParent); return el ? Math.round(el.getBoundingClientRect().width) : 0; });
    det.push(`${n}: לוגו ${logo}px`);
    if (title !== 'Louder Growth System') layoutOk = false;
    await q.evaluate(() => { location.hash = 'businesses'; }); await q.waitForTimeout(150); await shot(q, n + '-home');
    if (n === 'phone') { await q.evaluate(id => { __lgs.S.viewAs = id; location.hash = 'today'; __lgs.render(); }, yossi.id); await q.waitForTimeout(150); await shot(q, 'phone-today'); }
    await c2.close();
  }
  log('בדיקה 7: שם ולוגו, בלי גלילה אופקית במחשב, טאבלט וטלפון', layoutOk, det.join(' · '));
  // ========== TEST 9: objection lists + conversion
  await p.goto(URL); await p.waitForSelector('#main');
  await ev(id => { __lgs.S.viewAs = null; __lgs.S.bizId = __lgs.Store.data.people[id].bizId; location.hash = 'objections'; __lgs.render(); }, yossi.id); await p.waitForTimeout(200);
  await p.click('#main >> text=תשובה חדשה');
  await sheet().locator('[name=says]').fill('מה עם הנחה בדיקה'); await sheet().locator('[name=quick]').fill('תגיד לי רגע'); await sheet().locator('[name=common]').check();
  await sheet().locator('[data-fu] [data-if]').first().fill('סתם מנסה'); await sheet().locator('[data-fu] [data-say]').first().fill('ברור, מתקדמים?');
  await sheet().locator('[name=tip]').fill('לא נותנים הנחה למי שרק ניסה'); await save('שמירה ופרסום'); await p.waitForTimeout(200);
  const firstCommon = await p.locator('#main details.objx').first().evaluate(d => d.classList.contains('common'));
  const mine = p.locator('#main details.objx', { hasText: 'מה עם הנחה בדיקה' });
  const objClosed = !(await mine.getAttribute('open'));
  await mine.locator(':scope > summary').click(); await mine.locator('details.objx-fu > summary').first().click(); await p.waitForTimeout(150);
  const fuTxt = await mine.locator('details.objx-fu[open] .objx-say').first().innerText();
  await ev(() => __lgs.render()); await p.waitForTimeout(150);
  const fuOpen = await p.locator('#main details.objx', { hasText: 'מה עם הנחה בדיקה' }).locator('details.objx-fu[open]').count();
  const tip = await p.locator('#main details.objx', { hasText: 'מה עם הנחה בדיקה' }).locator('.objx-tip').innerText();
  log('בדיקה 9א: התנגדויות נפוצות ראשונות; כל התנגדות נפתחת ונסגרת, וכל תגובת לקוח נפתחת בנפרד ונשארת פתוחה', firstCommon && objClosed && /מתקדמים/.test(fuTxt) && fuOpen === 1 && tip.includes('רק ניסה'), `נפוצה ראשונה:${firstCommon} סגורה:${objClosed} נשארה פתוחה:${fuOpen}`);
  await ev(id => { __lgs.S.viewAs = id; location.hash = 'today'; __lgs.render(); }, yossi.id); await p.waitForTimeout(200);
  const conv = await ev(() => { const s = document.querySelector('.conv'); return s ? s.innerText : ''; });
  await ev(() => { __lgs.S.viewAs = null; location.hash = 'dash'; __lgs.render(); }); await p.waitForTimeout(200);
  const team = await p.locator('#main .conv-team').count();
  log('בדיקה 9ב: לנציג יש כרטיס שיחות/סגירות/אחוז המרה, ולמנהל טבלה לפי נציג', /שיחות/.test(conv) && /אחוז המרה/.test(conv) && team === 1);
  // ========== TEST 8: motivation
  await p.goto(URL); await p.waitForSelector('#main');
  await ev(id => { __lgs.S.viewAs = id; location.hash = 'goals'; __lgs.render(); }, dana.id); await p.waitForTimeout(200);
  await p.click('#main >> text=שינוי'); await fill('n', 5); await save('שמירה');
  const mission = await ev(id => (__lgs.Store.data.biz[__lgs.Store.data.people[id].bizId] || {}).dailyCalls, dana.id);
  await ev(() => { location.hash = 'dash'; __lgs.render(); }); await p.waitForTimeout(200);
  const mgrBoard = await p.locator('#main .board').count();
  await ev(id => { __lgs.S.viewAs = id; location.hash = 'today'; __lgs.render(); }, yossi.id); await p.waitForTimeout(200);
  const hero = await p.locator('#main .hero').innerText().catch(() => '');
  await ev(() => { location.hash = 'dash'; __lgs.render(); }); await p.waitForTimeout(200);
  const repBoard = await p.locator('#main .board').count();
  log('בדיקה 8א: משימת היום שקבע המנהל מופיעה לנציג; דירוג הצוות רק למנהל', mission === 5 && /\/5/.test(hero) && /משימת היום/.test(hero) && mgrBoard === 1 && repBoard === 0, `משימה:${mission} מנהל:${mgrBoard} נציג:${repBoard}`);
  const L8 = await ev(id => { const b = __lgs.Store.data.people[id].bizId; const l = Object.values(__lgs.Store.data.leads).find(x => x.ownerId === id && x.bizId === b && __lgs.Store && x.stage === 'new') || Object.values(__lgs.Store.data.leads).find(x => x.ownerId === id); return l.id; }, yossi.id);
  await ev(id => { location.hash = 'lead-' + id; __lgs.render(); }, L8); await p.waitForTimeout(200);
  await p.click('#main >> text=עדכון שיחה'); await sheet().locator('[name=note]').fill('סגרנו!');
  const wonKey = await ev(() => { const bt = [...document.querySelectorAll('.sheet [data-stage] button')].map(b => b.dataset.k); return bt.find(k => /won|closed|נסגר/.test(k)) || bt[bt.length - 2]; });
  await sheet().locator(`[data-stage] button[data-k="${wonKey}"]`).click(); await p.waitForTimeout(100);
  const amt = sheet().locator('[name=amount]'); if (await amt.count()) await amt.fill('3200');
  await save('שמירה'); await p.waitForTimeout(250);
  const cele = await p.locator('.cele').innerText().catch(() => '');
  log('בדיקה 8ב: סגירת עסקה מפעילה חגיגה עם הסכום', /סגירה/.test(cele) && /3,200/.test(cele), cele.replace(/\s+/g, ' '));
  await ev(() => { __lgs.S.viewAs = null; });
  log('אין שגיאות JavaScript', errs.length === 0, errs.slice(0, 3).join(' | '));
  fs.writeFileSync(path.resolve(__dirname, 'results.json'), JSON.stringify(results, null, 1));
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
