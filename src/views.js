/* ================= navigation ================= */
function navFor(c) {
  if (c.admin) return {
    tabs: [['businesses', 'העסקים', 'home'], ['leads', 'פניות', 'leads'], ['objections', 'התנגדויות', 'obj'], ['more', 'עוד', 'more']],
    side: [['sec', 'כל העסקים'], ['businesses', 'העסקים שלי'], ['sec', 'העסק הפעיל'], ['dash', 'לוח העסק'], ['leads', 'פניות'], ['objections', 'התנגדויות ותשובות'], ['goals', 'יעדים חודשיים'], ['cycles', 'מחזורי שיפור'], ['forms', 'שאלונים'], ['services', 'שירותים ומוצרים'], ['team', 'צוות'], ['biz', 'כרטיס העסק'], ['sec', 'מערכת'], ['templates', 'תבניות כלליות'], ['feedbackinbox', 'משוב מהשטח'], ['errors', 'יומן תקלות']]
  };
  if (c.role === 'manager') return {
    tabs: [['dash', 'לוח', 'dash'], ['leads', 'פניות', 'leads'], ['objections', 'התנגדויות', 'obj'], ['more', 'עוד', 'more']],
    side: [['sec', 'ניהול הצוות'], ['dash', 'לוח העסק'], ['team', 'צוות'], ['goals', 'יעדים'], ['cycles', 'מחזורי שיפור'], ['sec', 'מכירות'], ['today', 'היום שלי'], ['leads', 'פניות'], ['objections', 'התנגדויות ותשובות'], ['sec', 'ידע'], ['services', 'שירותים ומוצרים'], ['forms', 'שאלונים'], ['sec', 'הגדרות'], ['biz', 'כרטיס העסק'], ['profile', 'פרופיל אישי']]
  };
  return {
    tabs: [['today', 'היום', 'today'], ['leads', 'הפניות שלי', 'leads'], ['objections', 'התנגדויות', 'obj'], ['more', 'עוד', 'more']],
    side: [['sec', 'העבודה שלי'], ['today', 'היום שלי'], ['leads', 'הפניות שלי'], ['goals', 'היעד שלי'], ['sec', 'ידע'], ['objections', 'התנגדויות ותשובות'], ['services', 'שירותים'], ['forms', 'שאלונים'], ['sec', 'התפתחות'], ['feedback', 'משוב ומשימות'], ['sec', 'חשבון'], ['profile', 'פרופיל אישי']]
  };
}
const NAV_ICON = { businesses: 'home', dash: 'dash', today: 'today', leads: 'leads', objections: 'obj', goals: 'target', cycles: 'cycle', forms: 'form', services: 'tag', team: 'team', biz: 'card', profile: 'user', feedback: 'chat', templates: 'layers', feedbackinbox: 'inbox', errors: 'alert' };
const SCREEN_TITLES = { businesses: 'העסקים שלי', dash: 'לוח העסק', today: 'היום שלי', leads: 'פניות', lead: 'כרטיס פנייה', objections: 'התנגדויות ותשובות', services: 'שירותים ומוצרים', forms: 'שאלונים', goals: 'יעדים חודשיים', cycles: 'מחזורי שיפור', cycle: 'מחזור שיפור', team: 'צוות', biz: 'כרטיס העסק', profile: 'פרופיל אישי', feedback: 'משוב ומשימות', more: 'עוד', templates: 'תבניות כלליות', join: 'הצטרפות', errors: 'יומן תקלות', feedbackinbox: 'משוב מהשטח' };
const homeOf = c => c.admin ? 'businesses' : c.role === 'manager' ? 'dash' : c.role === 'rep' ? 'today' : 'join';
function go(r) { if (location.hash !== '#' + r) location.hash = r; else render(); }
function parseRoute() {
  const h = (location.hash || '').slice(1); const c = ctx();
  if (!h) return { name: homeOf(c) };
  const m = h.match(/^(lead|cycle|bizx)-([A-Za-z0-9]+)$/); if (m) return { name: m[1], id: m[2] };
  return { name: SCREEN_TITLES[h] ? h : homeOf(c) };
}

/* ================= shell ================= */
function render() {
  if (!Store.ready) return;
  resolveIdentity();
  const c = ctx(); const r = parseRoute(); S.route = r.name;
  const app = $('#app');
  if (c.role === 'guest') { if (S.mfaPending) { app.innerHTML = viewMfa(); bindMfa(); } else { app.innerHTML = viewLogin(); bindLogin(); } document.title = 'Louder Growth System'; return; }
  if (c.admin && !S.bizId) { const first = Store.all('biz').filter(b => b.status !== 'ended').sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))[0]; if (first) S.bizId = first.id; }
  let html;
  try { html = (VIEWS[r.name] || VIEWS[homeOf(c)])(c, r); } catch (e) { console.error(e); html = `<div class="notice red">שגיאה בהצגת המסך. רעננו את העמוד.</div>`; }
  app.innerHTML = shell(c, r, html);
  bindMain(c, r);
}
function shell(c, r, inner) {
  const nav = c.role === 'guest' ? { tabs: [], side: [] } : navFor(c);
  const b = activeBiz();
  const cur = r.name === 'lead' ? 'leads' : r.name === 'cycle' ? 'cycles' : r.name;
  const bizTitle = r.name === 'businesses' || r.name === 'templates' ? 'כל העסקים' : (b ? b.name : (c.admin ? 'בחרו עסק' : ''));
  const switcher = c.admin && !S.viewAs && Store.all('biz').length ? `<label class="bizswitch"><span class="hidden">עסק פעיל</span><select id="bizSwitch" aria-label="עסק פעיל">${Store.all('biz').sort((x, y) => x.name.localeCompare(y.name, 'he')).map(x => opt(x.id, x.name + (x.status === 'ended' ? ' (הסתיים)' : ''), S.bizId)).join('')}</select></label>` : '';
  const viewBanner = c.viewing ? `<div class="banner"><span>צפייה כ<b>${esc(c.person.name)}</b> · ${esc(roleLabel(c.role))} · ${esc(b ? b.name : '')}</span><button id="exitView">חזרה לתצוגת מנהל</button></div>` : '';
  const stale = Store.stale ? `<div class="banner warn">לא ניתן להגיע לנתונים כרגע. מה שמוצג עשוי להיות לא מעודכן.</div>` : '';
  const local = Store.mode === 'local' ? `<div class="banner warn">מצב תצוגה מקדימה: הנתונים נשמרים רק בדפדפן הזה.</div>` : '';
  const bAge = c.admin && !c.viewing && Store.mode === 'remote' && Store.ready ? backupAgeDays() : -1;
  let snoozed = false; try { snoozed = Number(localStorage.getItem('lgs-backup-snooze') || 0) > Date.now(); } catch { }
  const backupBanner = c.admin && !c.viewing && Store.mode === 'remote' && !snoozed && (bAge === null || bAge >= 7) ? `<div class="banner warn"><span>${bAge === null ? 'עוד לא נעשה גיבוי למערכת.' : `עברו ${bAge} ימים מהגיבוי האחרון.`}</span><button data-act2="backup">גיבוי מלא עכשיו</button><button class="bx" data-snooze="backup" aria-label="הסתרה עד מחר" title="הסתרה עד מחר"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>` : '';
  return `${viewBanner}${stale}${local}${backupBanner}<div class="shell">
  <aside class="side" aria-label="ניווט">
    <div class="brandline"><img class="logo" src="${LOGO}" alt="LOUDER"><span class="appname">Louder Growth System</span></div>
    ${Store.mode === 'remote' && !c.viewing ? `<button class="navnotif" data-bell>${ico('bell', 18)}<span>התראות</span><span class="bellcount hidden" data-bellcount></span></button>` : ''}
    <nav class="nav">${nav.side.map(([k, l]) => k === 'sec' ? `<div class="sec">${esc(l)}</div>` : `<a href="#${k}" class="${cur === k ? 'on' : ''}"${cur === k ? ' aria-current="page"' : ''}>${ico(NAV_ICON[k] || 'leads', 18)}<span>${esc(l)}</span></a>`).join('')}</nav>
    ${(() => { const nm = c.admin ? ADMIN_NAME : c.person ? c.person.name : ''; const ini = String(nm).trim().split(/\s+/).map(w => w[0] || '').slice(0, 2).join(''); return nm ? `<div class="who"><span class="avatar" aria-hidden="true">${esc(ini)}</span><span class="whot"><b>${esc(nm)}</b><span>${esc(c.admin ? 'מנהל המערכת' : roleLabel(c.role))}</span></span>${Store.mode === 'remote' && !c.viewing ? `<button class="whoout" data-logout aria-label="יציאה מהמערכת" title="יציאה">${ico('out', 18)}</button>` : ''}</div>` : ''; })()}
  </aside>
  <div class="main">
    <header class="top"><img class="mlogo" src="${LOGO}" alt="LOUDER"><div class="titles"><div class="biz">${esc(bizTitle)}</div><div class="screen">${esc(SCREEN_TITLES[r.name] || '')}</div></div>${r.name !== 'businesses' && r.name !== 'templates' ? switcher : ''}${c.viewing ? '' : bellHTML()}</header>
    <main class="content" id="main">${inner}</main>
  </div></div>
  <nav class="tabs" aria-label="ניווט ראשי">${nav.tabs.map(([k, l, i]) => `<a href="#${k}" class="${cur === k || (k === 'more' && !nav.tabs.some(t => t[0] === cur)) ? 'on' : ''}">${ico(i, 22)}<span>${esc(l)}</span></a>`).join('')}</nav>`;
}
function bindMain(c, r) {
  const sw = $('#bizSwitch'); if (sw) sw.onchange = () => { S.bizId = sw.value; try { localStorage.setItem('lgs-biz', S.bizId); } catch { } S.filters = {}; render(); };
  const ex = $('#exitView'); if (ex) ex.onclick = () => { S.viewAs = null; go('businesses'); };
  $$('[data-logout]').forEach(b => b.onclick = () => Auth.logout());
  $$('[data-act2="backup"]').forEach(b => b.onclick = () => ACTIONS.backup({}, b));
  $$('[data-snooze="backup"]').forEach(b => b.onclick = () => { try { localStorage.setItem('lgs-backup-snooze', String(Date.now() + 24 * 3600e3)); } catch { } render(); });
  const jf = $('#jumpForm'); if (jf) jf.onsubmit = e => { e.preventDefault(); ACTIONS.jumpBiz(); };
  updateBell();
  const main = $('#main');
  main.onclick = e => {
    const link = e.target.closest('a'); if (link && !link.dataset.act) return;
    const a = e.target.closest('[data-act]'); if (!a) return;
    const fn = ACTIONS[a.dataset.act]; if (fn) { e.preventDefault(); e.stopPropagation(); fn(a.dataset, a, e); }
  };
  main.oninput = e => { const a = e.target.closest('[data-input]'); if (a && INPUTS[a.dataset.input]) INPUTS[a.dataset.input](a); };
  main.onchange = e => { const a = e.target.closest('[data-change]'); if (a && INPUTS[a.dataset.change]) INPUTS[a.dataset.change](a); };
  document.title = 'Louder Growth System';
  if (r.name === 'team') loadLastLogins();
}
const needBiz = c => `<div class="empty"><strong>${c.admin ? 'עדיין אין עסק פעיל' : 'החשבון לא משויך לעסק'}</strong>${c.admin ? 'פתחו עסק ראשון כדי להתחיל.' : 'פנו לרון כדי לשייך אתכם לעסק.'}${c.admin ? `<div style="margin-top:12px"><button class="btn primary" data-act="newBiz">פתיחת עסק</button></div>` : ''}</div>`;

/* ================= lead row ================= */
function leadRow(l, { showOwner = false, queue = '' } = {}) {
  const svc = l.serviceId ? Store.get('services', l.serviceId) : null;
  const stripe = isOverdue(l) ? 'red' : isToday(l) ? 'amber' : l.stage === 'new' ? 'blue' : isWon(l) ? 'green' : '';
  return `<div class="item clickable" data-act="openLead" data-id="${l.id}">
    <span class="stripe ${stripe}"></span>
    <div class="body">
      <div class="spread"><span class="name">${esc(l.name)}</span>${leadStatusChip(l)}</div>
      <div class="meta">${svc ? `<span>${esc(svc.name)}</span>` : ''}${showOwner ? `<span>אחראי: ${esc(personName(l.ownerId))}</span>` : ''}${l.source ? `<span>${esc(l.source)}</span>` : ''}</div>
      ${l.lastSummary ? `<div class="summary">סוכם: ${esc(l.lastSummary)}</div>` : ''}
      ${isOpen(l) ? `<div class="next"><b>הבא:</b> ${esc(l.nextAction || 'לא נקבעה פעולה')}${l.nextAt ? ` · <span class="num">${esc(fmtWhen(l.nextAt))}</span>` : ''}</div>` : ''}
      <div class="acts" style="margin-top:6px">
        <button class="btn sm primary" data-act="callUpdate" data-id="${l.id}" data-queue="${queue}">עדכון שיחה</button>
        ${l.phone ? `<a class="btn sm" href="tel:${esc(normPhone(l.phone))}" data-stop aria-label="חיוג ל-${esc(l.phone)}">${ico('phone', 17)}<span class="ltr">${esc(l.phone)}</span></a><a class="btn sm" href="${esc(waLink(l.phone))}" target="_blank" rel="noopener" data-stop aria-label="וואטסאפ">${ico('wa', 17)} וואטסאפ</a>` : ''}
      </div>
    </div></div>`;
}

/* ================= views ================= */
const VIEWS = {};
function viewLogin() {
  const mode = S.loginMode || 'team';
  return `<div class="loginwrap"><div class="card stack loginbox">
    <img src="${LOGO}" alt="LOUDER" class="loginlogo">
    <h1 class="logintitle">Louder Growth System</h1>
    ${S.loginNotice ? `<div class="notice amber">${esc(S.loginNotice)}</div>` : ''}
    <div class="seg" role="tablist"><button type="button" data-lmode="team" class="${mode === 'team' ? 'on' : ''}">כניסת צוות</button><button type="button" data-lmode="admin" class="${mode === 'admin' ? 'on' : ''}">כניסת מנהל</button></div>
    ${mode === 'team' ? `<form class="stack" id="loginTeam" autocomplete="on">
      ${fld('קוד עסק', `<input type="text" id="lgBiz" inputmode="text" autocapitalize="characters" autocomplete="organization" spellcheck="false" class="codein" maxlength="12" placeholder="לדוגמה NG4K21">`)}
      ${fld('קוד אישי', `<input type="password" id="lgCode" autocapitalize="characters" autocomplete="current-password" spellcheck="false" class="codein" maxlength="12" placeholder="הקוד שקיבלתם">`)}
      <div id="lgErr" class="err" role="alert"></div>
      <button class="btn primary" type="submit">כניסה</button>
      <p class="small muted" style="margin:0">את הקודים מקבלים מרון מגן או ממנהל העסק.</p></form>`
    : `<form class="stack" id="loginAdmin" autocomplete="on">
      ${fld('מייל', `<input type="email" id="lgEmail" autocomplete="username">`)}
      ${fld('סיסמה', `<input type="password" id="lgPw" autocomplete="current-password">`)}
      <div id="lgErr" class="err" role="alert"></div>
      <button class="btn primary" type="submit">כניסה</button>
      <button class="btn ghost sm" type="button" id="lgReset">שכחתי סיסמה</button></form>`}
  </div></div>`;
}
VIEWS.businesses = c => {
  if (!c.admin) return VIEWS[homeOf(c)](c);
  const all = Store.all('biz').sort((a, b) => (a.status === 'ended') - (b.status === 'ended') || a.name.localeCompare(b.name, 'he'));
  const head = `<div class="spread"><form class="row" id="jumpForm" style="gap:6px"><input type="text" id="jumpCode" placeholder="מעבר לעסק לפי קוד" aria-label="מעבר לעסק לפי קוד" class="codein" style="width:190px" maxlength="12"><button class="btn sm" data-act="jumpBiz">מעבר</button></form><div class="row"><button class="btn" data-act="backup">גיבוי מלא</button><button class="btn primary" data-act="newBiz">פתיחת עסק</button></div></div>
  <p class="muted small" style="margin:-6px 0 0">${all.length ? `${all.filter(b => b.status === 'active').length} עסקים בליווי פעיל` : ''}</p>`;
  if (!all.length) return head + `<div class="empty"><strong>עדיין לא נפתח עסק</strong>פתחו סביבת עבודה ראשונה עם שם עסק ואיש קשר בלבד. את השאר משלימים בהמשך.</div>`;
  const rows = all.map(b => {
    const st = BIZ_STATUS[b.status] || BIZ_STATUS.setup;
    const leads = Store.all('leads').filter(l => l.bizId === b.id);
    const overdue = leads.filter(isOverdue).length;
    const m = thisMonth(b.tz);
    const g = Store.all('goals').find(x => x.bizId === b.id && x.month === m && x.scope === 'team' && !x.archived);
    let goalH = '<span class="muted">טרם הוגדר יעד</span>';
    if (g) { const k = goalCalc(g); goalH = `<div class="stack" style="gap:4px;min-width:150px"><span class="num">${g.metric === 'value' ? moneyH(k.value, b.currency) + ' מתוך ' + moneyH(k.target, b.currency) : `${k.value} מתוך ${k.target} עסקאות`}</span><div class="meter ${k.pct >= 100 ? 'done' : ''}"><i style="width:${Math.min(100, k.pct)}%"></i></div><span class="small muted num">${fmtPct(k.pct)}${k.missing.length ? ' · נתון חלקי' : ''}</span></div>`; }
    const nr = nextReview(b.id);
    return `<tr class="clickable" data-act="enterBiz" data-id="${b.id}">
      <td><b>${esc(b.name)}</b><div class="small muted">${esc(b.contact || '')}${bizCode(b.id) ? ` · קוד <span class="ltr">${esc(bizCode(b.id))}</span>` : ''}</div></td>
      <td><span class="chip ${st[1]}">${st[0]}</span></td>
      <td>${goalH}</td>
      <td>${overdue ? `<button class="linknum" style="color:var(--red)" data-act="overdueOf" data-id="${b.id}">${overdue} פניות באיחור</button>` : '<span class="muted">אין</span>'}</td>
      <td class="num">${nr ? esc(fmtDate(nr + 'T12:00')) : '<span class="muted">לא נקבעה</span>'}</td></tr>`;
  }).join('');
  return head + `<div class="tablewrap"><table><thead><tr><th>עסק</th><th>סטטוס ליווי</th><th>יעד החודש</th><th>באיחור</th><th>בדיקת שיפור קרובה</th></tr></thead><tbody>${rows}</tbody></table></div>`;
};

VIEWS.dash = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const leads = Store.all('leads').filter(l => l.bizId === b.id);
  const m = thisMonth(b.tz);
  const people = bizPeople(b.id);
  const overdue = leads.filter(isOverdue);
  const teamGoal = Store.all('goals').find(g => g.bizId === b.id && g.month === m && g.scope === 'team' && !g.archived);
  const wonM = leads.filter(l => isWon(l) && l.closedAt && monthOf(l.closedAt, b.tz) === m);
  const perRep = people.map(p => {
    const mine = leads.filter(l => l.ownerId === p.id);
    const w = wonM.filter(l => l.closedBy === p.id);
    return `<tr><td><b>${esc(p.name)}</b><div class="small muted">${esc(roleLabel(p.role))}</div></td><td class="num">${mine.filter(isOpen).length}</td><td class="num">${mine.filter(isOverdue).length ? `<button class="linknum" style="color:var(--red)" data-act="overdueRep" data-id="${p.id}">${mine.filter(isOverdue).length}</button>` : 0}</td><td class="num">${w.length}</td><td class="num">${moneyH(w.reduce((s, l) => s + (Number(l.dealAmount) || 0), 0), b.currency)}</td></tr>`;
  }).join('');
  const ts = topServices(b.id, m);
  const cyc = Store.all('cycles').filter(x => x.bizId === b.id && x.status !== 'closed');
  return `<div class="grid3">
    <div class="card stat"><b>${leads.filter(isOpen).length}</b><span>פניות פתוחות</span></div>
    <div class="card stat"><b style="color:${overdue.length ? 'var(--red)' : 'inherit'}">${overdue.length}</b><span>${overdue.length ? `<button class="linknum" data-act="overdueOf" data-id="${b.id}">פניות באיחור — הצגה</button>` : 'פניות באיחור'}</span></div>
    <div class="card stat"><b>${wonM.length}</b><span>עסקאות שנסגרו ב${esc(monthLabel(m))}</span></div></div>
    <div class="card stack"><div class="spread"><h2>יעד הצוות · ${esc(monthLabel(m))}</h2>${c.admin || c.role === 'manager' ? `<button class="btn sm" data-act="go" data-to="goals">ניהול יעדים</button>` : '<span class="chip plain">לקריאה בלבד</span>'}</div>${teamGoal ? goalBlock(teamGoal) : '<p class="muted" style="margin:0">טרם הוגדר יעד</p>'}</div>
    ${c.admin || c.role === 'manager' ? teamConvHTML(b) + boardHTML(b) : ''}
    <div class="sect-h"><h2>ביצועי הצוות החודש</h2></div>
    ${people.length ? `<div class="tablewrap"><table><thead><tr><th>שם</th><th>פתוחות</th><th>באיחור</th><th>נסגרו</th><th>שווי</th></tr></thead><tbody>${perRep}</tbody></table></div>` : `<div class="empty">עדיין אין אנשי צוות. ${c.admin || c.role === 'manager' ? 'הוסיפו נציגים במסך הצוות.' : ''}</div>`}
    <div class="grid2">
      <div class="card stack"><h2>שירותים שהובילו החודש</h2>${ts.length ? `<ol style="margin:0;padding-inline-start:20px">${ts.map(x => `<li>${esc(x.s.name)} · <span class="num">${x.n}</span> עסקאות</li>`).join('')}</ol>` : '<p class="muted" style="margin:0">עדיין אין עסקאות סגורות עם שירות משויך.</p>'}</div>
      <div class="card stack"><h2>מחזורי שיפור פעילים</h2>${cyc.length ? cyc.map(x => { const s = implStats(x.id); return `<div class="spread"><button class="linknum" data-act="openCycle" data-id="${x.id}">${esc(x.title || x.finding)}</button><span class="small num">${s.pct === null ? 'אין מספיק נתונים' : fmtPct(s.pct) + ` יישום · ${s.n} מקרים`}</span></div>`; }).join('') : '<p class="muted" style="margin:0">אין מחזור פעיל.</p>'}</div>
    </div>`;
};

VIEWS.today = c => {
  if (c.admin) return `<div class="empty"><strong>"היום שלי" הוא מסך של נציג</strong>כדי לראות אותו כמו נציג, פתחו את מסך הצוות ובחרו "צפייה כ…".<div style="margin-top:12px"><button class="btn" data-act="go" data-to="team">למסך הצוות</button></div></div>`;
  if (!c.bizId) return needBiz(c);
  const mine = Store.all('leads').filter(l => l.bizId === c.bizId && l.ownerId === c.personId && isOpen(l));
  const over = mine.filter(isOverdue).sort((a, b) => a.nextAt.localeCompare(b.nextAt));
  const ids = new Set(over.map(l => l.id));
  const newOnes = mine.filter(l => !ids.has(l.id) && l.stage === 'new').sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  newOnes.forEach(l => ids.add(l.id));
  const today = mine.filter(l => !ids.has(l.id) && isToday(l)).sort((a, b) => a.nextAt.localeCompare(b.nextAt));
  today.forEach(l => ids.add(l.id));
  const wkEnd = addDays(dayStart(), 8);
  const week = mine.filter(l => !ids.has(l.id) && l.nextAt && new Date(l.nextAt) < wkEnd).sort((a, b) => a.nextAt.localeCompare(b.nextAt));
  S.queue = [...over, ...today, ...newOnes, ...week].map(l => l.id);
  const sec = (id, tone, icon, t, arr) => arr.length ? `<section class="fu-sec" id="${id}"><div class="sect-h tone-${tone}"><h2>${ico(icon, 18)}<span>${t}</span><span class="cnt num">${arr.length}</span></h2></div><div class="list">${arr.map(l => leadRow(l, { queue: 'today' })).join('')}</div></section>` : '';
  const tile = (id, tone, n, t) => `<button class="fu-tile tone-${tone}${n ? '' : ' zero'}" data-act="scrollTo" data-to="${id}"${n ? '' : ' disabled'}><b class="num">${n}</b><span>${t}</span></button>`;
  const done = !over.length && !today.length && !newOnes.length;
  checkWins(c);
  return `<div class="spread"><p class="muted" style="margin:0">${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</p><button class="btn" data-act="newLead">פנייה חדשה</button></div>
    ${heroHTML(c)}
    ${myConvHTML(c)}
    <section class="fu" aria-label="הפולואפים שלי">
      <div class="fu-head"><h2>הפולואפים שלי</h2><span class="small muted">${over.length ? `קודם כול ${over.length === 1 ? 'הפנייה שבאיחור' : `${over.length} הפניות שבאיחור`}` : today.length ? 'אין איחורים. כל הכבוד.' : 'אין פולואפים פתוחים להיום.'}</span></div>
      <div class="fu-tiles">${tile('fu-over', 'red', over.length, 'באיחור')}${tile('fu-today', 'amber', today.length, 'להיום')}${tile('fu-new', 'blue', newOnes.length, 'פניות חדשות')}${tile('fu-week', 'grey', week.length, 'בהמשך השבוע')}</div>
    </section>
    ${done ? `<div class="empty"><strong>סיימת את כל הפעולות להיום</strong>פניות חדשות ופולואפים שייקבעו יופיעו כאן.</div>` : ''}
    ${sec('fu-over', 'red', 'alert', 'באיחור', over)}${sec('fu-today', 'amber', 'today', 'פולואפים להיום', today)}${sec('fu-new', 'blue', 'leads', 'פניות חדשות שממתינות למענה', newOnes)}${sec('fu-week', 'grey', 'today', 'בהמשך השבוע', week)}`;
};

VIEWS.leads = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const f = S.filters; let arr = visibleLeads();
  const q = (f.q || '').trim().toLowerCase();
  if (q) arr = arr.filter(l => [l.name, l.phone, l.email, l.lastSummary].join(' ').toLowerCase().includes(q) || normPhone(l.phone).includes(q.replace(/\D/g, '') || '§'));
  if (f.owner) arr = arr.filter(l => l.ownerId === f.owner);
  if (f.service) arr = arr.filter(l => l.serviceId === f.service);
  if (f.stage) arr = arr.filter(l => l.stage === f.stage);
  if (f.source) arr = arr.filter(l => l.source === f.source);
  if (f.when === 'overdue') arr = arr.filter(isOverdue);
  else if (f.when === 'today') arr = arr.filter(isToday);
  else if (f.when === 'week') arr = arr.filter(l => isOpen(l) && l.nextAt && new Date(l.nextAt) < addDays(dayStart(), 7));
  else if (f.when === 'open') arr = arr.filter(isOpen);
  else if (f.when === 'closed') arr = arr.filter(l => !isOpen(l));
  arr.sort((a, b) => (isOpen(b) - isOpen(a)) || (a.nextAt || '9').localeCompare(b.nextAt || '9') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  S.queue = arr.filter(isOpen).map(l => l.id);
  const people = bizPeople(b.id), svcs = Store.all('services').filter(s => s.bizId === b.id);
  const team = c.role !== 'rep';
  return `<div class="spread"><span class="muted">${arr.length} פניות</span><div class="row">${team ? `<button class="btn" data-act="importLeads">ייבוא מאקסל</button><button class="btn" data-act="exportLeads">ייצוא לאקסל</button>` : ''}<button class="btn primary" data-act="newLead">פנייה חדשה</button></div></div>
  <div class="filters" role="search">
    <input type="search" placeholder="חיפוש שם, טלפון או מייל" value="${esc(f.q || '')}" data-input="fq" aria-label="חיפוש">
    ${team ? `<select data-change="fowner" aria-label="נציג"><option value="">כל הנציגים</option>${people.map(p => opt(p.id, p.name, f.owner)).join('')}</select>` : ''}
    <select data-change="fstage" aria-label="סטטוס"><option value="">כל הסטטוסים</option>${stagesOf(b).map(s => opt(s.key, s.label, f.stage)).join('')}</select>
    <select data-change="fservice" aria-label="שירות"><option value="">כל השירותים</option>${svcs.map(s => opt(s.id, s.name, f.service)).join('')}</select>
    <select data-change="fsource" aria-label="מקור"><option value="">כל המקורות</option>${(b.sources || DEFAULT_SOURCES).map(s => opt(s, s, f.source)).join('')}</select>
    <select data-change="fwhen" aria-label="מועד חזרה"><option value="">כל המועדים</option>${[['overdue', 'באיחור'], ['today', 'להיום'], ['week', 'בשבוע הקרוב'], ['open', 'פתוחות'], ['closed', 'סגורות / אבודות']].map(([v, l]) => opt(v, l, f.when)).join('')}</select>
    ${Object.values(f).some(Boolean) ? `<button class="btn sm ghost" data-act="clearFilters">ניקוי</button>` : ''}
  </div>
  ${arr.length ? `<div class="list">${arr.map(l => leadRow(l, { showOwner: team, queue: 'list' })).join('')}</div>` : `<div class="empty"><strong>אין פניות להצגה</strong>${Object.values(f).some(Boolean) ? 'נסו לנקות את הסינון.' : 'פתחו פנייה ראשונה עם שם ודרך קשר אחת.'}</div>`}`;
};

VIEWS.lead = (c, r) => {
  const l = Store.get('leads', r.id);
  if (!l || !canSeeLead(l)) return `<div class="empty"><strong>הפנייה לא זמינה</strong>היא לא קיימת או שאין לכם הרשאה לצפות בה.<div style="margin-top:12px"><button class="btn" data-act="go" data-to="leads">לרשימת הפניות</button></div></div>`;
  if (c.admin && l.bizId !== S.bizId) { S.bizId = l.bizId; }
  const b = bizOf(l.bizId) || {}; const svc = l.serviceId ? Store.get('services', l.serviceId) : null;
  const hist = (l.history || []).slice().reverse();
  const evText = h => {
    const by = esc(personName(h.by));
    switch (h.type) {
      case 'create': return `<b>${by}</b> פתח/ה את הפנייה`;
      case 'call': return `<b>${by}</b> עדכן/ה שיחה${h.from !== h.to && h.to ? ` · ${esc(h.fromL || '')} ← ${esc(h.toL || '')}` : ''}${h.text ? `<div>${esc(h.text)}</div>` : ''}${h.next ? `<div class="small muted">הבא: ${esc(h.next)}${h.nextAt ? ' · ' + esc(fmtDT(h.nextAt)) : ''}</div>` : ''}${h.amount ? `<div class="small">סכום עסקה: ${moneyH(h.amount, b.currency)}</div>` : ''}${h.reason ? `<div class="small">סיבה: ${esc(h.reason)}</div>` : ''}`;
      case 'reassign': return `<b>${by}</b> העביר/ה מ${esc(personName(h.from))} ל${esc(personName(h.to))}`;
      case 'reopen': return `<b>${by}</b> פתח/ה מחדש את הפנייה${h.text ? ' · ' + esc(h.text) : ''}`;
      case 'file': return `<b>${by}</b> צירף/ה קובץ: ${esc(h.text)}`;
      case 'import': return `<b>${by}</b> ייבא/ה את הפנייה מקובץ`;
      case 'edit': return `<b>${by}</b> עדכן/ה פרטים${h.text ? ': ' + esc(h.text) : ''}`;
      case 'amount': return `<b>${by}</b> תיקן/ה סכום עסקה: ${moneyH(h.from, b.currency)} ← ${moneyH(h.to, b.currency)}`;
      default: return esc(h.text || '');
    }
  };
  return `<div class="row"><button class="btn sm ghost" data-act="back">→ חזרה</button></div>
  <div class="card stack">
    <div class="spread"><h1 style="font-size:22px">${esc(l.name)}</h1>${leadStatusChip(l)}</div>
    <div class="row">${l.phone ? `<a class="btn sm" href="tel:${esc(normPhone(l.phone))}">${ico('phone', 17)}<span class="ltr">${esc(l.phone)}</span></a><a class="btn sm" href="${esc(waLink(l.phone))}" target="_blank" rel="noopener">${ico('wa', 17)} וואטסאפ</a>` : ''}${l.email ? `<a class="btn sm" href="mailto:${esc(l.email)}"><span class="ltr">${esc(l.email)}</span></a>` : ''}</div>
    ${isOpen(l) ? `<div class="notice ${isOverdue(l) ? 'red' : isToday(l) ? 'amber' : ''}"><b>הפעולה הבאה:</b> ${esc(l.nextAction || 'לא נקבעה')} ${l.nextAt ? '· ' + esc(fmtWhen(l.nextAt)) : ''} · <span>אחראי: ${esc(personName(l.ownerId))}</span></div>` : ''}
    ${l.lastSummary ? `<div><span class="small muted">סיכום אחרון</span><div>${esc(l.lastSummary)}</div></div>` : ''}
    <div class="row"><button class="btn primary" data-act="callUpdate" data-id="${l.id}">עדכון שיחה</button><button class="btn" data-act="objFromLead" data-id="${l.id}">התנגדויות</button><button class="btn" data-act="editLead" data-id="${l.id}">עריכת פרטים</button></div>
  </div>
  <div class="grid2">
    <div class="card stack"><h2>פרטים</h2><dl class="kv">
      <dt>שירות מבוקש</dt><dd>${svc ? `<button class="linknum" data-act="viewService" data-id="${svc.id}">${esc(svc.name)}</button>` : '—'}</dd>
      <dt>מקור פנייה</dt><dd>${esc(l.source || '—')}</dd>
      <dt>סכום פוטנציאלי</dt><dd>${l.potential ? moneyH(l.potential, b.currency) : '—'}</dd>
      <dt>נכנסה</dt><dd class="num">${esc(fmtDT(l.createdAt))}</dd>
      ${l.firstOfferAt ? `<dt>הצעה ראשונה</dt><dd class="num">${esc(fmtDT(l.firstOfferAt))}</dd>` : ''}
      ${isWon(l) ? `<dt>נסגרה</dt><dd class="num">${esc(fmtDT(l.closedAt))} · ${esc(personName(l.closedBy))}</dd><dt>סכום העסקה</dt><dd>${l.dealAmount ? moneyH(l.dealAmount, b.currency) : `<span class="chip amber">חסר סכום</span>`} <button class="btn sm ghost" data-act="fixAmount" data-id="${l.id}">תיקון סכום</button></dd>` : ''}
      ${stageOf(l).kind === 'lost' ? `<dt>סיבת אובדן</dt><dd>${esc(l.lostReason || '')}${l.lostNote ? ' · ' + esc(l.lostNote) : ''}</dd>` : ''}
      <dt>אחראי</dt><dd>${esc(personName(l.ownerId))}</dd>
      ${l.notes ? `<dt>הערות</dt><dd>${esc(l.notes)}</dd>` : ''}
    </dl>${!isOpen(l) ? `<button class="btn sm" data-act="reopenLead" data-id="${l.id}">פתיחה מחדש</button>` : ''}</div>
    <div class="card stack"><div class="spread"><h2>קבצים</h2><button class="btn sm" data-act="leadFile" data-id="${l.id}">הוספת קובץ</button></div>${filesList(l.files)}</div>
  </div>
  <div class="card stack"><h2>ציר זמן</h2><div class="tl">${hist.map(h => `<div class="ev ${h.type === 'call' ? '' : 'sys'}"><span class="dot"></span><div><div class="t num">${esc(fmtDT(h.t))}</div><div class="x">${evText(h)}</div></div></div>`).join('') || '<p class="muted">אין עדיין פעילות.</p>'}</div></div>`;
};
function filesList(files, removable) {
  if (!files || !files.length) return '<p class="muted small" style="margin:0">אין קבצים.</p>';
  return `<div class="files">${files.map((f, i) => { const u = Files.url(f); return `<div class="file"><span class="fn">${f.path ? `<a href="#" data-fpath="${esc(f.path)}">${esc(f.name)}</a>` : u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(f.name || f.link)}</a>` : esc(f.name || f.link || 'קובץ')}<div class="small muted">${esc(f.link ? 'קישור' : (FILE_TYPES[f.type] || ''))}${f.size ? ' · ' + Math.max(1, Math.round(f.size / 1024)) + 'KB' : ''} · ${esc(personName(f.by))} · ${esc(fmtDate(f.at))}</div></span>${removable ? `<button class="btn sm ghost" data-rmfile="${i}">הסרה</button>` : ''}</div>`; }).join('')}</div>`;
}

VIEWS.objections = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  return `<div class="stack">${objLibraryHTML(c, b, S.filters.oq || '')}</div>`;
};
function objList(bizId, q) {
  let arr = Store.all('objections').filter(o => o.bizId === bizId && o.status === 'published');
  const n = s => String(s || '').toLowerCase().replace(/[״"'׳]/g, '');
  const qq = n(q).trim();
  if (qq) { const words = qq.split(/\s+/); arr = arr.map(o => { const hay = n([o.says, o.keywords, o.quick, o.clarify].join(' ')); const sc = words.filter(w => hay.includes(w)).length + (n(o.says).includes(qq) ? 3 : 0); return { o, sc }; }).filter(x => x.sc).sort((a, b) => b.sc - a.sc).map(x => x.o); }
  else arr.sort((a, b) => (!!b.common - !!a.common) || (a.order ?? 99) - (b.order ?? 99) || a.says.localeCompare(b.says, 'he'));
  return arr;
}
// each objection is a list you open and close; each customer reply inside it opens on its own
const OPEN = { obj: new Set(), fu: new Set() };
document.addEventListener('toggle', e => {
  const d = e.target; if (!(d instanceof HTMLDetailsElement)) return;
  const set = d.dataset.oid ? OPEN.obj : d.dataset.fukey ? OPEN.fu : null; if (!set) return;
  const k = d.dataset.oid || d.dataset.fukey; d.open ? set.add(k) : set.delete(k);
}, true);
function objCard(o, c, autoOpen) {
  const svcs = (o.serviceIds || []).map(id => Store.get('services', id)).filter(Boolean);
  const fus = (o.followups || []).filter(f => f.if || f.say);
  const n = 1 + fus.length;
  const open = autoOpen || OPEN.obj.has(o.id);
  return `<details class="objx${o.common ? ' common' : ''}" data-oid="${o.id}"${open ? ' open' : ''}>
    <summary><span class="objx-says">״${esc(o.says)}״</span><span class="objx-meta">${o.common ? '<span class="chip amber">נפוצה</span>' : ''}<span class="objx-n">${n === 1 ? 'תשובה אחת' : `${n} תשובות`}</span>${ico('chev', 18)}</span></summary>
    <div class="objx-body">
      <div class="objx-first"><div class="objx-lbl">עונים קודם</div><p class="quick">${esc(o.quick)}</p>
        <div class="row"><button class="btn sm" data-act="copyObj" data-id="${o.id}">${ico('copy', 16)} העתקה</button>${c && c.admin ? `<button class="btn sm ghost" data-act="editObj" data-id="${o.id}">עריכה</button>` : ''}</div></div>
      ${o.clarify ? `<div class="objx-clar"><div class="objx-lbl">שאלת בירור</div><div>${esc(o.clarify)}</div></div>` : ''}
      ${fus.length ? `<div class="objx-lbl">ממשיכים לפי מה שהלקוח עונה</div><div class="objx-fus">${fus.map((f, i) => { const k = o.id + ':' + i; return `<details class="objx-fu" data-fukey="${k}"${OPEN.fu.has(k) ? ' open' : ''}><summary><span>הלקוח: <b>״${esc(f.if)}״</b></span>${ico('chev', 16)}</summary><div class="objx-say"><p>${esc(f.say)}</p><button class="btn sm ghost" data-act="copyObj" data-id="${o.id}" data-fu="${i}">${ico('copy', 16)} העתקה</button></div></details>`; }).join('')}</div>` : ''}
      ${o.tip ? `<div class="objx-tip"><b>שווה לזכור</b><span>${esc(o.tip)}</span></div>` : ''}
      ${svcs.length ? `<div class="small"><b>שירותים רלוונטיים:</b> ${svcs.map(s => `<button class="linknum" data-act="viewService" data-id="${s.id}">${esc(s.name)}</button>`).join(' · ')}</div>` : ''}
    </div></details>`;
}
function objLibraryHTML(c, b, q, inSheet) {
  const arr = objList(b.id, q);
  const proposed = Store.all('objections').filter(o => o.bizId === b.id && o.status === 'proposed');
  return `<input type="search" class="searchbig" placeholder="מה הלקוח אמר? למשל: יקר, שלח לי, בודק עוד" value="${esc(q)}" ${inSheet ? 'data-objq' : 'data-input="oq"'} aria-label="חיפוש התנגדות">
    <div class="stack" data-objlist>${arr.map((o, i) => objCard(o, inSheet ? null : c, !!q && i === 0)).join('') || `<div class="empty">${q ? 'לא נמצאה תשובה מתאימה. אפשר להציע התנגדות חדשה.' : 'עדיין אין תשובות מאושרות לעסק הזה.'}</div>`}</div>
    ${inSheet ? '' : `<div class="row"><button class="btn" data-act="proposeObj">הצעת התנגדות מהשטח</button>${c.admin ? `<button class="btn" data-act="newObj">תשובה חדשה</button>` : ''}</div>
    ${c.admin && proposed.length ? `<div class="sect-h"><h2>הצעות מהשטח שממתינות לאישור (${proposed.length})</h2></div><div class="list">${proposed.map(o => `<div class="item"><div class="body"><div class="name">״${esc(o.says)}״</div><div class="summary">${esc(o.quick || '')}</div><div class="meta">הוצע ע״י ${esc(personName(o.proposedBy))} · ${esc(fmtDate(o.createdAt))}</div></div><button class="btn sm primary" data-act="editObj" data-id="${o.id}">עריכה ופרסום</button></div>`).join('')}</div>` : ''}`}`;
}

VIEWS.services = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const canEdit = c.admin || c.role === 'manager';
  const arr = Store.all('services').filter(s => s.bizId === b.id).sort((a, x) => (x.top - a.top) || (a.order ?? 99) - (x.order ?? 99));
  const ts = topServices(b.id, thisMonth(b.tz));
  return `<div class="spread"><span class="muted">${arr.length} פריטים בקטלוג</span>${canEdit ? `<button class="btn primary" data-act="editService">שירות חדש</button>` : ''}</div>
  ${ts.length ? `<div class="notice"><b>הובילו החודש בעסקאות שנסגרו:</b> ${ts.slice(0, 3).map(x => `${esc(x.s.name)} (${x.n})`).join(' · ')}</div>` : ''}
  ${arr.length ? `<div class="list">${arr.map((s, i) => `<div class="item clickable" data-act="viewService" data-id="${s.id}"><div class="body"><div class="spread"><span class="name">${esc(s.name)}</span>${s.top ? '<span class="chip amber">שירות מוביל</span>' : ''}</div>${s.forWhom ? `<div class="summary">למי: ${esc(s.forWhom)}</div>` : ''}${s.price ? `<div class="meta">מחיר: ${esc(s.price)}</div>` : ''}</div>${canEdit && s.top ? `<div class="acts"><button class="btn sm ghost iconbtn" data-act="moveSvc" data-id="${s.id}" data-dir="-1" aria-label="הזזה למעלה">${ico('up', 16)}</button><button class="btn sm ghost iconbtn" data-act="moveSvc" data-id="${s.id}" data-dir="1" aria-label="הזזה למטה">${ico('down', 16)}</button></div>` : ''}</div>`).join('')}</div>` : `<div class="empty"><strong>הקטלוג ריק</strong>${canEdit ? 'הוסיפו את השירותים והמוצרים שהעסק מוכר.' : 'מנהל העסק עוד לא הוסיף שירותים.'}</div>`}`;
};

VIEWS.forms = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const resps = Store.all('responses').filter(r => r.bizId === b.id && (c.admin || c.role === 'manager' || r.assigneeId === c.personId)).sort((a, x) => (a.status === 'submitted') - (x.status === 'submitted') || (a.due || '').localeCompare(x.due || ''));
  const st = { todo: ['טרם התחיל', ''], draft: ['במילוי', 'amber'], submitted: ['הוגש', 'green'] };
  const tpls = Store.all('forms').filter(f => f.bizId === b.id);
  const canManage = c.admin || c.role === 'manager';
  return `${canManage ? `<div class="spread"><h2 style="font-size:16px">שאלונים של העסק</h2>${c.admin ? `<button class="btn" data-act="editForm">שאלון חדש</button>` : ''}</div>
  ${tpls.length ? `<div class="list">${tpls.map(f => `<div class="item"><div class="body"><span class="name">${esc(f.title)}</span><span class="meta">${f.questions.length} שאלות · גרסה ${f.version || 1}</span></div><div class="acts">${c.admin ? `<button class="btn sm ghost" data-act="editForm" data-id="${f.id}">עריכה</button>` : ''}<button class="btn sm" data-act="assignForm" data-id="${f.id}">הקצאה</button></div></div>`).join('')}</div>` : '<div class="empty">אין שאלונים בעסק הזה.</div>'}` : ''}
  <div class="sect-h"><h2>${canManage ? 'הקצאות ותשובות' : 'השאלונים שלי'}</h2></div>
  ${resps.length ? `<div class="list">${resps.map(r => `<div class="item clickable" data-act="openResp" data-id="${r.id}"><div class="body"><div class="spread"><span class="name">${esc(r.title)}</span><span class="chip ${st[r.status][1]}">${st[r.status][0]}</span></div><div class="meta"><span>${esc(personName(r.assigneeId))}</span>${r.due ? `<span>למילוי עד ${esc(fmtDate(r.due))}</span>` : ''}${r.submittedAt ? `<span>הוגש ${esc(fmtDate(r.submittedAt))}</span>` : ''}</div></div></div>`).join('')}</div>` : `<div class="empty">${canManage ? 'עדיין לא הוקצו שאלונים.' : 'אין שאלונים שממתינים לכם.'}</div>`}`;
};

function goalBlock(g) {
  const b = bizOf(g.bizId) || {}; const k = goalCalc(g);
  const f = v => g.metric === 'value' ? moneyH(v, b.currency) : `<span class="num">${v}</span>`;
  return `<div class="stack" style="gap:8px">
    <div class="goalnums"><div><b>${f(k.target)}</b><span>יעד</span></div><div><b>${f(k.value)}</b><span>ביצוע בפועל</span></div><div><b>${f(k.remaining)}</b><span>יתרה להשלמה</span></div><div><b class="num">${fmtPct(k.pct)}</b><span>השגה</span></div></div>
    <div class="meter ${k.pct >= 100 ? 'done' : ''}"><i style="width:${Math.min(100, k.pct)}%"></i></div>
    ${k.ext ? `<div class="small muted">מקור: ${esc(g.extSource || 'חיצוני')} · עודכן ${esc(fmtDT(g.extAt))}</div>` : ''}
    ${(g.history || []).length > 1 && ctx().role !== 'rep' ? `<details><summary class="small" style="cursor:pointer">היסטוריית שינויים (${g.history.length})</summary><div class="small muted stack" style="gap:2px;margin-top:6px">${g.history.slice().reverse().map(h => `<span>${esc(fmtDT(h.at))} · ${esc(personName(h.by))} · יעד ${h.metric === 'value' ? esc(money(h.target, b.currency)) : esc(h.target)}${h.archived ? ' · אורכב' : ''}</span>`).join('')}</div></details>` : ''}
    ${k.missing.length ? `<div class="notice amber">נתון חלקי: ל-${k.missing.length} עסקאות חסר סכום. ${k.missing.map(l => `<button class="linknum" data-act="openLead" data-id="${l.id}">${esc(l.name)}</button>`).join(' · ')}</div>` : ''}
  </div>`;
}
VIEWS.goals = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  let gs = Store.all('goals').filter(g => g.bizId === b.id && !g.archived);
  if (c.role === 'rep') gs = gs.filter(g => g.scope === 'rep' && g.repId === c.personId);
  gs.sort((a, x) => x.month.localeCompare(a.month) || (a.scope === 'team' ? -1 : 1));
  const m = S.filters.gmonth || thisMonth(b.tz);
  const shown = gs.filter(g => g.month === m);
  const months = [...new Set([thisMonth(b.tz), ...gs.map(g => g.month)])].sort().reverse();
  const ts = topServices(b.id, m);
  return `<div class="spread"><select data-change="gmonth" style="width:auto" aria-label="חודש">${months.map(x => opt(x, monthLabel(x), m)).join('')}</select>${c.admin || c.role === 'manager' ? `<button class="btn primary" data-act="editGoal">יעד חדש</button>` : '<span class="chip plain">לקריאה בלבד</span>'}</div>
  ${shown.length ? shown.map(g => `<div class="card stack"><div class="spread"><h2>${g.scope === 'team' ? 'יעד הצוות' : 'יעד אישי · ' + esc(personName(g.repId))} <span class="muted small">· ${g.metric === 'value' ? 'שווי עסקאות שנסגרו' : 'מספר עסקאות שנסגרו'}</span></h2>${c.admin || c.role === 'manager' ? `<div class="row"><button class="btn sm" data-act="editGoal" data-id="${g.id}">עריכה</button>${g.source === 'external' ? `<button class="btn sm" data-act="extGoal" data-id="${g.id}">עדכון ביצוע</button>` : ''}</div>` : ''}</div>${goalBlock(g)}</div>`).join('') : `<div class="empty"><strong>טרם הוגדר יעד</strong>${c.admin || c.role === 'manager' ? 'הגדירו יעד צוות או יעד אישי לחודש הזה.' : ''}</div>`}
  ${c.admin || c.role === 'manager' ? `<div class="card spread"><div><b>משימת היום לנציגים</b><div class="small muted"><span class="num">${missionTarget(b.id)}</span> עדכוני שיחה ביום. מי שמשלים ימים ברצף צובר רצף.</div></div><button class="btn sm" data-act="editMission">שינוי</button></div>` : ''}
  ${c.role !== 'rep' ? `<div class="card stack"><h2>שירותים שהובילו ב${esc(monthLabel(m))}</h2>${ts.length ? `<ol style="margin:0;padding-inline-start:20px">${ts.map(x => `<li>${esc(x.s.name)} · <span class="num">${x.n}</span> עסקאות</li>`).join('')}</ol>` : '<p class="muted" style="margin:0">אין עסקאות סגורות עם שירות משויך בחודש הזה.</p>'}</div>` : ''}`;
};

VIEWS.cycles = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const arr = Store.all('cycles').filter(x => x.bizId === b.id).sort((a, x) => (a.status === 'closed') - (x.status === 'closed') || (x.createdAt || '').localeCompare(a.createdAt || ''));
  return `<div class="spread"><p class="muted" style="margin:0">כל מחזור נפתח סביב בעיה אחת שנצפתה בשטח.</p>${c.admin ? `<button class="btn primary" data-act="editCycle">פתיחת מחזור שיפור</button>` : ''}</div>
  ${arr.length ? `<div class="list">${arr.map(x => { const s = implStats(x.id); return `<div class="item clickable" data-act="openCycle" data-id="${x.id}"><div class="body"><div class="spread"><span class="name">${esc(x.title || x.finding)}</span><span class="chip ${x.status === 'closed' ? '' : 'green'}">${x.status === 'closed' ? 'הסתיים' : 'פעיל'}</span></div><div class="summary">${esc(x.change || '')}</div><div class="meta"><span>יישום: ${s.pct === null ? 'אין מספיק נתונים' : fmtPct(s.pct) + ` (${s.n} מקרים)`}</span>${x.reviewDate ? `<span>בדיקה: ${esc(fmtDate(x.reviewDate + 'T12:00'))}</span>` : ''}</div></div></div>`; }).join('')}</div>` : `<div class="empty"><strong>אין מחזורי שיפור</strong>${c.admin ? 'פתחו מחזור סביב בעיה אחת, למשל הצעות שנשלחות בלי מועד חזרה.' : ''}</div>`}`;
};

VIEWS.cycle = (c, r) => {
  const x = Store.get('cycles', r.id);
  if (!x || (!c.admin && x.bizId !== c.bizId)) return `<div class="empty"><strong>המחזור לא זמין</strong></div>`;
  const b = bizOf(x.bizId) || {}; const canObs = c.admin || c.role === 'manager';
  const tot = implStats(x.id);
  const checks = x.checks || [];
  const myTasks = (x.repTasks || []).filter(t => c.role !== 'rep' || t.repId === c.personId);
  const notes = c.admin ? Store.all('notes').filter(n => n.cycleId === x.id) : [];
  const kv = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  return `<div class="row"><button class="btn sm ghost" data-act="go" data-to="cycles">→ כל המחזורים</button></div>
  <div class="card stack"><div class="spread"><h1 style="font-size:20px">${esc(x.title || x.finding)}</h1><div class="row"><span class="chip ${x.status === 'closed' ? '' : 'green'}">${x.status === 'closed' ? 'הסתיים' : 'פעיל'}</span>${c.admin ? `<button class="btn sm" data-act="editCycle" data-id="${x.id}">עריכה</button>` : ''}</div></div>
  <dl class="kv">${kv('הממצא', x.finding)}${kv('ראיה מהשטח', x.evidence)}${kv('השינוי לתרגול', x.change)}${kv('הכלי שנמסר', x.tool)}${kv('אחראי בעסק', x.owner)}${kv('נחשב יישום כש…', x.behavior)}${kv('תוצאה עסקית לבדיקה', x.outcome)}${kv('נקודת מוצא', x.baseline)}${kv('יעד יישום', x.implTarget)}${kv('יעד תוצאה', x.outcomeTarget)}${kv('חלון מדידה', x.window)}${x.reviewDate ? kv('מועד בדיקה', fmtDate(x.reviewDate + 'T12:00')) : ''}</dl></div>
  <div class="card stack"><div class="spread"><h2>מדידת יישום</h2><span class="stat" style="align-items:flex-end"><b>${tot.pct === null ? '—' : fmtPct(tot.pct)}</b><span>${tot.pct === null ? 'אין מספיק נתונים' : `מתוך ${tot.n} מקרים רלוונטיים`}</span></span></div>
    <div class="tablewrap"><table><thead><tr><th>בדיקה</th><th>מועד</th><th>יישום</th><th>כן / לא / לא חל / לא ניתן</th><th>החלטה</th><th></th></tr></thead><tbody>
    ${checks.map(k => { const s = implStats(x.id, k.id); return `<tr><td><b>${esc(k.label)}</b></td><td class="num">${esc(k.date ? fmtDate(k.date + 'T12:00') : '')}</td><td class="num">${s.pct === null ? '<span class="muted">אין מספיק נתונים</span>' : `${fmtPct(s.pct)} <span class="muted small">(n=${s.n})</span>`}</td><td class="num">${s.yes} / ${s.no} / ${s.na} / ${s.unk}</td><td>${k.decision ? esc(k.decision) + (k.task ? `<div class="small muted">משימה: ${esc(k.task)} · ${esc(k.taskOwner || '')} · ${esc(k.taskDue ? fmtDate(k.taskDue + 'T12:00') : '')}</div>` : '') : '<span class="muted">טרם</span>'}</td><td><div class="row">${canObs ? `<button class="btn sm" data-act="addObs" data-id="${x.id}" data-check="${k.id}">תצפית</button>` : ''}${c.admin ? `<button class="btn sm ghost" data-act="checkSummary" data-id="${x.id}" data-check="${k.id}">סיכום</button>` : ''}</div></td></tr>`; }).join('')}
    </tbody></table></div>${c.admin ? `<button class="btn sm" data-act="addCheck" data-id="${x.id}" style="align-self:flex-start">הוספת בדיקה</button>` : ''}</div>
  ${canObs ? obsTable(x, c) : ''}
  <div class="card stack"><div class="spread"><h2>מדידת תוצאה עסקית</h2>${c.admin ? `<button class="btn sm" data-act="editCohort" data-id="${x.id}">קבוצה חדשה</button>` : ''}</div>
    ${x.outcomeDef ? `<div class="small"><b>מי נכנס לקבוצה:</b> ${esc(x.outcomeDef)}${x.successDef ? ` · <b>הצלחה:</b> ${esc(x.successDef)}` : ''}</div>` : ''}
    ${(x.cohorts || []).length ? `<div class="tablewrap"><table><thead><tr><th>קבוצה</th><th>מקור</th><th>תקופת כניסה</th><th>הזדמנויות</th><th>הצלחות</th><th>שיעור</th><th></th></tr></thead><tbody>${x.cohorts.map(k => { const st = cohortState(k); return `<tr><td><b>${esc(k.name)}</b></td><td>${esc(k.source || '')}</td><td class="num">${esc(fmtDate(k.entryFrom + 'T12:00'))}–${esc(fmtDate(k.entryTo + 'T12:00'))}</td><td class="num">${k.n ?? ''}</td><td class="num">${k.success ?? ''}</td><td>${st.maturing ? `<span class="chip amber">בהבשלה</span><div class="small muted">עד ${esc(fmtDate(st.end && st.end.toISOString()))}</div>` : (k.n ? `<span class="num">${fmtPct(k.success / k.n * 100)}</span>` : '—')}</td><td>${c.admin ? `<button class="btn sm ghost" data-act="editCohort" data-id="${x.id}" data-k="${k.id}">עריכה</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">עדיין אין קבוצות מדידה.</p>'}</div>
  <div class="card stack"><div class="spread"><h2>משימות אישיות לנציגים</h2>${c.admin ? `<button class="btn sm" data-act="repTask" data-id="${x.id}">משימה חדשה</button>` : ''}</div>${myTasks.length ? myTasks.map(t => `<div class="spread"><span><b>${esc(personName(t.repId))}:</b> ${esc(t.text)}</span><span class="small muted">${t.due ? 'עד ' + esc(fmtDate(t.due + 'T12:00')) : ''}</span></div>`).join('') : '<p class="muted" style="margin:0">אין משימות.</p>'}</div>
  ${(x.sharedNotes || []).length ? `<div class="card stack"><h2>הערות הדרכה ששותפו</h2>${x.sharedNotes.map(n => `<div class="notice">${esc(n.text)} <span class="small muted">· ${esc(fmtDate(n.at))}</span></div>`).join('')}</div>` : ''}
  ${c.admin ? `<div class="card stack"><div class="spread"><h2>הערות הדרכה פרטיות</h2><button class="btn sm" data-act="addNote" data-id="${x.id}">הערה חדשה</button></div><p class="small muted" style="margin:0">גלויות רק לך עד שתבחר לשתף.</p>${notes.map(n => `<div class="spread notice"><span>${esc(n.text)}</span>${n.shared ? '<span class="chip green">שותפה</span>' : `<button class="btn sm" data-act="shareNote" data-id="${n.id}">שיתוף עם העסק</button>`}</div>`).join('') || ''}</div>` : ''}
  ${x.status === 'closed' ? `<div class="card stack"><h2>סיכום המחזור</h2><dl class="kv">${kv('מה אומץ כנוהל', x.adopted)}${kv('אחראי לביקורת', x.auditor)}${kv('מה נבדוק בהמשך', x.nextCheck)}</dl></div>` : (c.admin ? `<button class="btn" data-act="closeCycle" data-id="${x.id}" style="align-self:flex-start">סיום המחזור</button>` : '')}`;
};
function obsTable(x, c) {
  const obs = Store.all('obs').filter(o => o.cycleId === x.id).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const R = { yes: ['כן', 'green'], no: ['לא', 'red'], na: ['לא חל', ''], unknown: ['לא ניתן לקבוע', ''] };
  const chk = id => ((x.checks || []).find(k => k.id === id) || {}).label || '';
  return `<div class="card stack"><h2>תצפיות מהשטח (${obs.length})</h2>${obs.length ? `<div class="tablewrap"><table><thead><tr><th>בדיקה</th><th>נציג</th><th>מקרה</th><th>מה נצפה</th><th>תוצאה</th><th>משוב</th><th>תרגול חוזר</th><th></th></tr></thead><tbody>${obs.map(o => `<tr><td>${esc(chk(o.checkId))}</td><td>${esc(personName(o.repId))}</td><td>${o.leadId && Store.get('leads', o.leadId) ? `<button class="linknum" data-act="openLead" data-id="${o.leadId}">${esc(o.caseId)}</button>` : esc(o.caseId)}</td><td>${esc(o.observed || '')}</td><td><span class="chip ${R[o.result][1]}">${R[o.result][0]}</span></td><td>${esc(o.feedback || '')}</td><td class="num">${esc(o.retrainAt ? fmtDate(o.retrainAt + 'T12:00') : '')}</td><td><button class="btn sm ghost" data-act="addObs" data-id="${x.id}" data-check="${o.checkId}" data-obs="${o.id}">עריכה</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">עדיין לא תועדו תצפיות.</p>'}</div>`;
}

VIEWS.feedback = c => {
  if (!c.personId || c.admin) return '<div class="empty">המסך מיועד לנציגים.</div>';
  const obs = Store.all('obs').filter(o => o.repId === c.personId && o.feedback).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const cycles = Store.all('cycles').filter(x => x.bizId === c.bizId);
  const tasks = cycles.flatMap(x => (x.repTasks || []).filter(t => t.repId === c.personId).map(t => ({ ...t, cyc: x })));
  const shared = cycles.flatMap(x => (x.sharedNotes || []).map(n => ({ ...n, cyc: x })));
  return `<div class="sect-h"><h2>המשימות שלי</h2></div>${tasks.length ? `<div class="list">${tasks.map(t => `<div class="item"><div class="body"><span class="name">${esc(t.text)}</span><span class="meta">${esc(t.cyc.title || t.cyc.finding)}${t.due ? ' · עד ' + esc(fmtDate(t.due + 'T12:00')) : ''}</span></div></div>`).join('')}</div>` : '<div class="empty">אין משימות פתוחות.</div>'}
  <div class="sect-h"><h2>משוב מתצפיות</h2></div>${obs.length ? `<div class="list">${obs.map(o => `<div class="item"><div class="body"><span class="name">${esc(o.feedback)}</span><span class="meta">${esc(fmtDate(o.at))}${o.caseId ? ' · מקרה ' + esc(o.caseId) : ''}${o.retrainAt ? ' · תרגול חוזר ' + esc(fmtDate(o.retrainAt + 'T12:00')) : ''}</span></div></div>`).join('')}</div>` : '<div class="empty">עדיין לא שותף איתך משוב.</div>'}
  ${shared.length ? `<div class="sect-h"><h2>הערות הדרכה</h2></div>${shared.map(n => `<div class="notice">${esc(n.text)}</div>`).join('')}` : ''}`;
};

VIEWS.team = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  if (c.role === 'rep') return '<div class="empty">אין הרשאה.</div>';
  const ppl = Store.all('people').filter(p => p.bizId === b.id).sort((a, x) => (x.active !== false) - (a.active !== false) || a.name.localeCompare(x.name, 'he'));
  const ll = S.lastLogins[b.id] || {};
  return `<div class="spread"><span class="muted">${ppl.filter(p => p.active !== false).length} אנשי צוות פעילים · קוד העסק: <b class="ltr">${esc(bizCode(b.id) || '—')}</b></span><button class="btn primary" data-act="editPerson">הוספת איש צוות</button></div>
  ${ppl.length ? `<div class="list">${ppl.map(p => { const code = personCode(p.id); const canCode = c.admin || p.role === 'rep'; return `<div class="item" ${p.active === false ? 'style="opacity:.55"' : ''}><div class="body"><div class="spread"><span class="name">${esc(p.name)}</span><span class="chip ${p.role === 'manager' ? 'blue' : 'plain'}">${esc(roleLabel(p.role))}${p.active === false ? ' · לא פעיל' : ''}</span></div><div class="meta">${p.phone ? ltr(p.phone) : ''}${p.email ? ltr(p.email) : ''}${canCode ? `<span>קוד אישי: <b class="ltr">${esc(code || '—')}</b></span>` : ''}<span>${ll[p.id] ? 'כניסה אחרונה: ' + esc(fmtDT(ll[p.id])) : 'עדיין לא נכנס/ה'}</span></div>${p.skill ? `<div class="summary">רוצה לשפר: ${esc(p.skill)}</div>` : ''}</div><div class="acts">${canCode && code && p.active !== false ? `<button class="btn sm" data-act="copyLogin" data-id="${p.id}">${ico('copy', 15)} פרטי כניסה</button>` : ''}${c.admin ? `<button class="btn sm ghost" data-act="viewAs" data-id="${p.id}">צפייה כ…</button>` : ''}${c.admin || p.role === 'rep' ? `<button class="btn sm ghost" data-act="editPerson" data-id="${p.id}">עריכה</button>` : ''}</div></div>`; }).join('')}</div>` : '<div class="empty"><strong>עדיין אין צוות</strong>הוסיפו את מנהל העסק והנציגים. כל אחד מקבל קוד אישי.</div>'}
  <div class="notice small">כל איש צוות נכנס עם <b>קוד העסק</b> ו<b>הקוד האישי</b> שלו. "פרטי כניסה" מעתיק הודעה מוכנה לשליחה בוואטסאפ. קוד חדש מנתק מיד את הקוד הקודם.</div>`;
};
async function loadLastLogins() {
  const b = activeBiz(); if (!b || Store.mode !== 'remote' || S._llLoading) return;
  if (S.lastLogins[b.id] && Date.now() - (S._llAt || 0) < 60000) return;
  S._llLoading = true;
  try { const { data } = await sb.rpc('last_logins', { p_biz: b.id }); S.lastLogins[b.id] = data || {}; S._llAt = Date.now(); if (S.route === 'team') render(); } catch { } finally { S._llLoading = false; }
}
VIEWS.profile = c => {
  if (!c.person) return '<div class="empty">לפרופיל אישי יש להיכנס כאיש צוות.</div>';
  const p = c.person; const svcs = (p.services || []).map(id => Store.get('services', id)?.name).filter(Boolean);
  return `<div class="card stack"><div class="spread"><h2>${esc(p.name)}</h2><button class="btn primary" data-act="editProfile">עדכון פרופיל</button></div>
  <dl class="kv"><dt>תפקיד</dt><dd>${esc(roleLabel(p.role))}</dd><dt>טלפון</dt><dd>${ltr(p.phone) || '—'}</dd><dt>מייל</dt><dd>${ltr(p.email) || '—'}</dd><dt>שירותים</dt><dd>${esc(svcs.join(', ') || '—')}</dd><dt>ניסיון מקצועי</dt><dd>${esc(p.experience || '—')}</dd><dt>מיומנות לשיפור</dt><dd>${esc(p.skill || '—')}</dd></dl></div>`;
};

VIEWS.biz = c => {
  const b = activeBiz(); if (!b) return needBiz(c);
  const st = BIZ_STATUS[b.status] || BIZ_STATUS.setup;
  const canEdit = c.admin || c.role === 'manager';
  const mats = b.materials || [];
  const MS = { requested: ['התבקש', 'amber'], received: ['התקבל', 'green'], na: ['לא רלוונטי', ''] };
  return `<div class="card stack"><div class="spread"><h2>${esc(b.name)} <span class="chip ${st[1]}">${st[0]}</span></h2>${c.admin ? `<button class="btn" data-act="editBiz" data-id="${b.id}">עריכת פרטי העסק</button>` : ''}</div>
  <dl class="kv">${c.admin || c.role === 'manager' ? `<dt>קוד עסק</dt><dd><b class="ltr">${esc(bizCode(b.id) || '—')}</b></dd>` : ''}<dt>איש קשר</dt><dd>${esc(b.contact || '')} ${ltr(b.contactPhone)} ${ltr(b.contactEmail)}</dd><dt>תחום פעילות</dt><dd>${esc(b.industry || '—')}</dd><dt>מה מוכרים</dt><dd>${esc(b.sells || '—')}</dd><dt>למי מוכרים</dt><dd>${esc(b.sellsTo || '—')}</dd><dt>מקורות פנייה</dt><dd>${esc((b.sources || DEFAULT_SOURCES).join(', '))}</dd><dt>משך מכירה טיפוסי</dt><dd>${esc(b.cycleLength || '—')}</dd><dt>שלבי מכירה</dt><dd>${esc(stagesOf(b).map(s => s.label).join(' ← '))}</dd><dt>הקושי שהבעלים מזהה</dt><dd>${esc(b.pain || '—')}</dd><dt>אזור זמן ומטבע</dt><dd>${esc(b.tz || 'Asia/Jerusalem')} · ${esc(b.currency || 'ILS')}</dd><dt>מדידה כספית</dt><dd>${measuresValue(b.id) ? 'כן — סכום עסקה נדרש בסגירה' : 'לא'}</dd></dl>
  ${(b.statusHistory || []).length ? `<details><summary class="small">היסטוריית סטטוס</summary><div class="small muted">${b.statusHistory.map(h => `${esc(fmtDate(h.at))}: ${esc((BIZ_STATUS[h.status] || [h.status])[0])}`).join(' · ')}</div></details>` : ''}</div>
  <div class="card stack"><div class="spread"><h2>חומרי אבחון</h2>${c.admin ? `<button class="btn sm" data-act="editMat">בקשת חומר</button>` : ''}</div>
  ${mats.length ? `<div class="list">${mats.map(m => `<div class="item"><div class="body"><div class="spread"><span class="name">${esc(m.title)}</span><span class="chip ${MS[m.status][1]}">${MS[m.status][0]}</span></div><div class="meta">${m.owner ? `<span>אחראי: ${esc(m.owner)}</span>` : ''}${m.due ? `<span>עד ${esc(fmtDate(m.due + 'T12:00'))}</span>` : ''}</div>${(m.files || []).length ? filesList(m.files) : ''}</div>${canEdit ? `<button class="btn sm" data-act="editMat" data-id="${m.id}">${c.admin ? 'עדכון' : 'צירוף חומר'}</button>` : ''}</div>`).join('')}</div>` : '<p class="muted" style="margin:0">לא התבקשו חומרים.</p>'}</div>
  ${c.admin ? `<div class="card stack"><div class="spread"><h2>כללי התראות</h2><button class="btn sm" data-act="notifRules" data-id="${b.id}">הגדרה</button></div><p class="small muted" style="margin:0">מה נשלח לנציגים, לבעל העסק ולך, ומתי. כרגע ${RULES.filter(([k]) => !((b.notifRules || {})[k] && b.notifRules[k].on === false)).length} מתוך ${RULES.length} כללים פעילים.</p></div>` : ''}
  ${c.admin ? `<div class="card stack"><div class="spread"><h2>שלבי מכירה וסיבות אובדן</h2><button class="btn sm" data-act="editStages" data-id="${b.id}">התאמה</button></div><p class="small muted" style="margin:0">${esc(stagesOf(b).map(s => s.label + ' (' + ({ open: 'פתוחה', won: 'נסגרה', lost: 'אבדה' })[s.kind] + ')').join(' · '))}</p><p class="small muted" style="margin:0">סיבות אובדן: ${esc((b.lossReasons || DEFAULT_LOSS).join(' · '))}</p></div>` : ''}`;
};

VIEWS.templates = c => {
  if (!c.admin) return '';
  const forms = Store.all('forms').filter(f => f.bizId === 'global');
  const objs = Store.all('objections').filter(o => o.bizId === 'global');
  return `<p class="muted" style="margin:0">התבניות האלה מועתקות לכל עסק חדש שנפתח. שינוי כאן לא משנה עסקים קיימים.</p>
  <div class="sect-h"><h2>שאלונים</h2><button class="btn sm" data-act="editForm" data-global="1">שאלון חדש</button></div>
  <div class="list">${forms.map(f => `<div class="item"><div class="body"><span class="name">${esc(f.title)}</span><span class="meta">${f.questions.length} שאלות</span></div><button class="btn sm ghost" data-act="editForm" data-id="${f.id}">עריכה</button></div>`).join('') || '<div class="item muted">אין</div>'}</div>
  <div class="sect-h"><h2>התנגדויות ותשובות</h2><button class="btn sm" data-act="newObj" data-global="1">תשובה חדשה</button></div>
  <div class="stack">${objs.map(o => objCard(o, c)).join('') || '<div class="empty">אין</div>'}</div>
  <div class="sect-h"><h2>חומרי אבחון לפתיחת עסק</h2></div><p class="small muted" style="margin:0">${esc(DEFAULT_MATERIALS.join(' · '))}</p>`;
};

VIEWS.more = c => {
  const items = navFor(c).side.filter(([k]) => k !== 'sec' && !navFor(c).tabs.some(t => t[0] === k));
  return `<div class="list">${items.map(([k, l]) => `<a class="item clickable" href="#${k}" style="text-decoration:none"><div class="body"><span class="name">${esc(l)}</span></div><span class="muted">‹</span></a>`).join('')}</div>
  <div class="row">${!c.admin ? `<button class="btn" data-act="sendFeedback">משוב על המערכת</button>` : ''}<button class="btn" data-act="toggleSound">${Fun.soundOn() ? 'צלילי חגיגה: פועלים' : 'צלילי חגיגה: כבויים'}</button>${c.admin ? `<button class="btn" data-act="testCelebrate">הדגמת חגיגה</button>` : ''}${Store.mode === 'remote' && !c.viewing ? `<button class="btn" data-bell>התראות</button><button class="btn" data-logout>יציאה מהמערכת</button>` : ''}</div><p class="small muted">Louder Growth System · ${c.admin ? esc(ADMIN_NAME) : c.person ? esc(c.person.name) : ''}</p>`;
};
