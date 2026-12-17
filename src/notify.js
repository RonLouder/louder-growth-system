/* ================= notifications: bell + phone push ================= */
const Notifs = {
  list: [], ch: null, started: false,
  async start() {
    if (Store.mode !== 'remote' || this.started) return; this.started = true;
    await this.refresh();
    try {
      this.ch = sb.channel('lgs-notif').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, p => {
        if (!p.new || this.list.some(n => n.id === p.new.id)) return;
        this.list.unshift(p.new); toast('🔔 ' + p.new.title); updateBell();
        if (p.new.kind === 'teamWin') Fun.celebrate('team');
      }).subscribe();
    } catch { }
  },
  stop() { this.started = false; this.list = []; if (this.ch) { try { sb.removeChannel(this.ch); } catch { } this.ch = null; } },
  async refresh() {
    if (Store.mode !== 'remote' || !sb) return;
    try {
      const { data } = await sb.from('notifications').select('id,kind,title,body,link,created_at,read_at').order('id', { ascending: false }).limit(100);
      if (Array.isArray(data)) { const before = this.unread(); this.list = data; if (this.unread() > before && before >= 0 && this.started) { } updateBell(); }
    } catch { }
  },
  unread() { return this.list.filter(n => !n.read_at).length; },
  async markRead(ids) {
    ids = ids.filter(id => { const n = this.list.find(x => x.id === id); return n && !n.read_at; }); if (!ids.length) return;
    const at = nowISO(); this.list.forEach(n => { if (ids.includes(n.id)) n.read_at = at; }); updateBell();
    try { await sb.from('notifications').update({ read_at: at }).in('id', ids); } catch { }
  }
};
function updateBell() {
  const n = Notifs.unread();
  $$('[data-bellcount]').forEach(el => { el.textContent = n > 99 ? '99+' : String(n); el.classList.toggle('hidden', !n); });
}
const bellHTML = () => Store.mode === 'remote' ? `<button class="btn bell" data-bell aria-label="התראות">${ico('bell', 20)}<span class="bell-t">התראות</span><span class="bellcount hidden" data-bellcount></span></button>` : '';
document.addEventListener('click', e => { if (e.target.closest('[data-bell]')) { e.preventDefault(); openNotifSheet(); } });

function pushSupport() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { ios, standalone, ok, perm: ok ? Notification.permission : 'unsupported' };
}
function pushStatusHTML() {
  const p = pushSupport();
  if (p.ios && !p.standalone) return `<div class="notice small stack" style="gap:6px"><b>באייפון, התראות עובדות רק מהאפליקציה שעל מסך הבית:</b><span>1. בספארי לחצו על כפתור השיתוף (ריבוע עם חץ למעלה).</span><span>2. בחרו <b>"הוסף למסך הבית"</b>.</span><span>3. פתחו את המערכת מהאייקון החדש, וחזרו לכאן כדי להפעיל התראות.</span></div>`;
  if (!p.ok) return `<div class="notice small">הדפדפן הזה לא תומך בהתראות. נסו בכרום, או באייפון מהאפליקציה שעל מסך הבית.</div>`;
  if (p.perm === 'denied') return `<div class="notice amber small">ההתראות חסומות בדפדפן. פתחו את הגדרות האתר בדפדפן, אפשרו התראות, ורעננו את הדף.</div>`;
  return `<div class="row"><button class="btn sm primary" data-pushon>${p.perm === 'granted' ? 'חיבור המכשיר הזה להתראות' : 'הפעלת התראות בטלפון'}</button><button class="btn sm" data-pushtest>שליחת התראת בדיקה</button></div><p class="small muted" style="margin:0">התראות לא נשלחות בין 21:00 ל־08:00 ומשישי 15:00 עד מוצאי שבת 20:00. מה שמצטבר נשלח אחר כך.</p>`;
}
function b64ToBytes(b64) { const pad = '='.repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))); }
async function enablePush() {
  const p = pushSupport(); if (!p.ok || (p.ios && !p.standalone)) return 'לא נתמך במכשיר הזה כרגע.';
  const perm = await Notification.requestPermission(); if (perm !== 'granted') return 'לא אישרתם התראות. אפשר לאשר בהגדרות הדפדפן.';
  const { data: key, error } = await sb.rpc('push_public_key'); if (error || !key) return 'השרת עוד לא מוכן לשלוח התראות. נסו שוב בעוד כמה דקות.';
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  const j = sub.toJSON();
  const r = await sb.rpc('save_push_sub', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
  if (r.error) return 'החיבור נכשל. נסו שוב.';
  return '';
}
function openNotifSheet() {
  const draw = () => {
    const items = Notifs.list;
    return `<div class="spread"><span class="small muted">${Notifs.unread()} שלא נקראו</span>${Notifs.unread() ? `<button class="btn sm ghost" data-readall>סימון הכול כנקרא</button>` : ''}</div>
    ${items.length ? `<div class="list">${items.map(n => `<div class="item clickable" data-nid="${n.id}" ${n.read_at ? 'style="opacity:.6"' : ''}><span class="stripe ${n.read_at ? '' : 'blue'}"></span><div class="body"><span class="name" style="font-size:15px">${esc(n.title)}</span>${n.body ? `<span class="summary">${esc(n.body)}</span>` : ''}<span class="meta num">${esc(fmtWhen(n.created_at))}</span></div></div>`).join('')}</div>` : `<div class="empty"><strong>אין עדיין התראות</strong>${ctx().admin ? 'כאן יופיעו: התנגדות חדשה מהשטח, קובץ שצורף, שאלון שהוגש, עסק עם 5 פניות באיחור או יותר, יום לפני סקירה, יעד שמנהל שינה, משוב על המערכת, ונציג שמחק פנייה.' : ctx().role === 'manager' ? 'כאן יופיעו: ליד חדש בלי מענה, פנייה באיחור ממושך, שיחות בלי סגירה, אבני דרך ביעד, סיכום שבועי, ונציג שמחק פנייה.' : 'כאן יופיעו: פולואפ שמתקרב, פנייה שעברה לאיחור, ליד חדש ששויך אליך, סיכום בוקר ומשוב מהמנהל.'}</div>`}
    ${ctx().admin && activeBiz() ? `<div class="card spread"><div><b>כללי ההתראות של ${esc(activeBiz().name)}</b><div class="small muted">מה נשלח, למי ומתי. אפשר לכבות או לשנות כל כלל.</div></div><button class="btn sm" data-rules>הגדרה</button></div>` : ''}
    <div class="card stack" style="gap:8px"><b>התראות בטלפון</b><div data-pushbox>${pushStatusHTML()}</div><div class="small" data-pushmsg role="status"></div></div>`;
  };
  openSheet({
    title: 'התראות', body: draw(), onMount: (el, api) => {
      el.querySelector('.sb').onclick = async e => {
        const it = e.target.closest('[data-nid]');
        if (it) {
          const n = Notifs.list.find(x => String(x.id) === it.dataset.nid); Notifs.markRead([n.id]); api.close();
          if (n.link && n.link !== '#') {
            const m = n.link.match(/^#(lead|obs|resp)-(.+)$/); const col = m && { lead: 'leads', obs: 'obs', resp: 'responses' }[m[1]];
            if (col && !Store.get(col, m[2])) { try { await Store.loadRemote(); Store.emit(); } catch { } }
            location.hash = n.link.slice(1);
          }
          return;
        }
        if (e.target.closest('[data-rules]')) { api.close(); ACTIONS.notifRules({ id: activeBiz().id }); return; }
        if (e.target.closest('[data-readall]')) { await Notifs.markRead(Notifs.list.map(n => n.id)); api.setBody(draw()); return; }
        const msg = el.querySelector('[data-pushmsg]');
        if (e.target.closest('[data-pushon]')) { msg.textContent = 'מחבר…'; try { const er = await enablePush(); msg.textContent = er || '✓ המכשיר מחובר להתראות.'; } catch { msg.textContent = 'החיבור נכשל. נסו שוב.'; } return; }
        if (e.target.closest('[data-pushtest]')) { msg.textContent = 'שולח…'; const { data, error } = await sb.rpc('notif_test'); msg.textContent = error ? 'השליחה נכשלה.' : (data && data.subs ? '✓ נשלחה. היא אמורה להגיע לטלפון תוך דקה (אם אתם לא בשעות השקטות).' : 'נוצרה התראה בפעמון. כדי לקבל אותה גם בטלפון, לחצו קודם "הפעלת התראות בטלפון".'); }
      };
    }
  });
}

/* ================= rules screen (Ron, per business) ================= */
const RULES = [
  ['due', 'פולואפ מתקרב', 'נציג', 'minutes', 'דקות לפני'],
  ['overdue', 'פנייה עברה לאיחור', 'נציג'],
  ['assigned', 'ליד חדש שויך', 'נציג'],
  ['morning', 'סיכום בוקר', 'נציג', 'time', 'שעה'],
  ['objAnswer', 'פורסמה תשובה להתנגדות שהציע', 'נציג'],
  ['obsFeedback', 'משוב חדש מתצפית', 'נציג'],
  ['noResp', 'ליד חדש בלי מענה', 'בעל העסק', 'minutes', 'דקות'],
  ['overdueDay', 'פנייה באיחור ממושך', 'בעל העסק', 'hours', 'שעות'],
  ['noClose', 'שיחות בלי סגירה', 'בעל העסק + אתה', 'calls', 'שיחות'],
  ['goalSteps', 'אבני דרך ביעד (50% · 80% · 100%)', 'בעל העסק + אתה (+ הנציג ביעד אישי)'],
  ['weekly', 'סיכום שבועי ביום א׳', 'בעל העסק'],
  ['objNew', 'התנגדות חדשה מהשטח', 'אתה'],
  ['files', 'קובץ או חומר חדש הועלה', 'אתה'],
  ['forms', 'שאלון הוגש', 'אתה + בעל העסק'],
  ['goalChange', 'בעל העסק שינה יעד', 'אתה'],
  ['bizOverdue', 'הרבה פניות באיחור בעסק', 'אתה', 'count', 'פניות'],
  ['review', 'יום לפני בדיקה במחזור שיפור', 'אתה'],
  ['feedback', 'משוב חדש על המערכת', 'אתה'],
  ['teamWin', 'חגיגה לצוות כשמישהו סוגר עסקה (בלי שם הלקוח וסכום)', 'כל הצוות'],
  ['leadDeleted', 'נציג מחק פנייה', 'בעל העסק + אתה'],
  ['repStats', 'סיכום שבועי וחודשי לנציג: שיחות, סגירות ואחוז המרה', 'נציג'],
  ['monthly', 'סיכום חודשי של הצוות עם אחוז המרה לכל נציג', 'בעל העסק + אתה'],
  ['quiet', 'שעות שקטות (לילה ושבת)', 'כולם']];
const RULE_DEFAULTS = { due: { minutes: 15 }, morning: { time: '08:30' }, noResp: { minutes: 60 }, overdueDay: { hours: 24 }, noClose: { calls: 10 }, bizOverdue: { count: 5 } };
ACTIONS.notifRules = d => {
  const b = bizOf(d.id); const cur = clone(b.notifRules || {});
  const val = (k, f) => (cur[k] && cur[k][f] != null) ? cur[k][f] : (RULE_DEFAULTS[k] || {})[f];
  const on = k => !(cur[k] && cur[k].on === false);
  const s = openSheet({
    title: 'כללי התראות · ' + b.name, wide: true,
    body: `<p class="small muted" style="margin:0">מה נשלח, למי ומתי, בעסק הזה. השינויים חלים מהבדיקה הבאה של השעון (עד 5 דקות).</p>
    <div class="list">${RULES.map(([k, label, who, field, unit]) => `<div class="item" style="align-items:center"><label class="checkline" style="flex:1;min-width:0"><input type="checkbox" data-rk="${k}" ${on(k) ? 'checked' : ''}><span><b>${esc(label)}</b><span class="small muted" style="display:block">ל: ${esc(who)}</span></span></label>${field ? `<span class="row" style="gap:6px"><input ${field === 'time' ? 'type="time"' : 'type="number" min="1"'} data-rf="${k}:${field}" value="${esc(val(k, field))}" style="width:${field === 'time' ? 110 : 80}px" aria-label="${esc(unit)}"><span class="small muted">${esc(unit)}</span></span>` : ''}</div>`).join('')}</div><div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const rules = {};
        $$('[data-rk]', el).forEach(x => { rules[x.dataset.rk] = { on: x.checked }; });
        $$('[data-rf]', el).forEach(x => { const [k, f] = x.dataset.rf.split(':'); const v = f === 'time' ? x.value : Number(x.value); if (f === 'time' ? /^\d\d:\d\d$/.test(v) : v > 0) rules[k][f] = v; });
        try { await Store.put('biz', b.id, { ...bizOf(b.id), notifRules: rules }); s.close(); toast('כללי ההתראות נשמרו'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};

/* ================= feedback about the system ================= */
ACTIONS.sendFeedback = () => {
  const c = ctx();
  const s = openSheet({
    title: 'משוב על המערכת', short: true, body: `<p class="small muted" style="margin:0">מה עובד, מה מעצבן, מה חסר. ההודעה מגיעה ישירות לרון.</p>${fld('ההודעה שלך', area('text', '', 'rows="5"'), { req: 1 })}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שליחה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const t = fv(el, 'text'); if (!t) { el.querySelector('[data-err]').textContent = 'כתבו משהו קצר.'; return; }
        try { await Store.put('feedback', uid(), { bizId: c.bizId, by: c.personId, text: t, at: nowISO() }); s.close(); toast('תודה! המשוב נשלח'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};

/* ================= full backup (Ron) ================= */
ACTIONS.backup = async (d, btn) => {
  const o = btn.innerHTML; btn.disabled = true; btn.innerHTML = 'מכין גיבוי…';
  try {
    const out = { app: 'Louder Growth System', version: 2, at: nowISO(), tables: {} };
    if (Store.mode === 'remote') {
      for (const col of COLS) {
        const rows = []; let from = 0;
        for (;;) { const { data, error } = await sb.from(col).select('id,data,updated_at').range(from, from + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) break; from += 1000; }
        out.tables[col] = rows;
      }
    } else COLS.forEach(c => out.tables[c] = Store.all(c).map(x => ({ id: x.id, data: x })));
    const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `louder-backup-${dateInput(nowISO())}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    await Store.put('admin_meta', 'backup', { lastAt: nowISO(), rows: Object.values(out.tables).reduce((s, t) => s + t.length, 0) });
    toast('הגיבוי ירד למחשב. שמרו אותו בתיקייה פרטית.');
  } catch (e) { toast('הגיבוי נכשל. נסו שוב.'); Errors.report('backup failed: ' + (e && e.message), e && e.stack); }
  finally { btn.disabled = false; btn.innerHTML = o; }
};
const backupAgeDays = () => { const m = Store.get('admin_meta', 'backup'); return m && m.lastAt ? Math.floor((Date.now() - new Date(m.lastAt)) / 864e5) : null; };

/* ================= error log + feedback inbox (Ron) ================= */
VIEWS.errors = c => {
  if (!c.admin) return '';
  if (!S.errs) { S.errs = 'loading'; (Store.mode === 'remote' ? sb.from('client_errors').select('*').order('id', { ascending: false }).limit(100) : Promise.resolve({ data: [] })).then(({ data }) => { S.errs = data || []; if (S.route === 'errors') render(); }); }
  const rows = Array.isArray(S.errs) ? S.errs : [];
  return `<div class="spread"><p class="muted" style="margin:0">תקלות שקרו אצל משתמשים, נשמרות אוטומטית. אם משהו לא עובד למישהו, כאן רואים מה קרה.</p><button class="btn sm" data-act="reloadErrs">רענון</button></div>
  ${S.errs === 'loading' ? '<div class="loading">טוען…</div>' : rows.length ? `<div class="tablewrap"><table><thead><tr><th>מתי</th><th>אצל מי</th><th>מסך</th><th>מה קרה</th></tr></thead><tbody>${rows.map(r => `<tr><td class="num">${esc(fmtDT(r.at))}</td><td>${esc(personName(r.person_id) || '—')}</td><td class="ltr">${esc(r.url || '')}</td><td><div>${esc(r.msg || '')}</div><details><summary class="small">פרטים טכניים</summary><pre class="small" style="white-space:pre-wrap;direction:ltr;text-align:left">${esc(r.stack || '')}\n${esc(r.ua || '')}</pre></details></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty"><strong>אין תקלות רשומות</strong>זה סימן טוב.</div>`}`;
};
ACTIONS.reloadErrs = () => { S.errs = null; render(); };
VIEWS.feedbackinbox = c => {
  if (!c.admin) return '';
  const arr = Store.all('feedback').sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  return arr.length ? `<div class="list">${arr.map(f => `<div class="item"><div class="body"><span class="name" style="font-size:15px">${esc(f.text)}</span><span class="meta">${esc(personName(f.by))} · ${esc((bizOf(f.bizId) || {}).name || '')} · ${esc(fmtDT(f.at))}</span></div></div>`).join('')}</div>` : `<div class="empty"><strong>עדיין אין משוב</strong>נציגים ומנהלים שולחים משוב מהמסך "עוד", בכפתור "משוב על המערכת".</div>`;
};
