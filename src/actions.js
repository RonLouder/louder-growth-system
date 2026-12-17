/* ================= actions (all edits happen in sheets) ================= */
const ACTIONS = {};
const INPUTS = {};
const DEFAULT_MATERIALS = ['דוח פניות אחרונות', 'דוגמאות לשיחות או להתכתבויות עם לקוחות', 'הצעת מחיר אמיתית שנשלחה ללקוח'];
const actorId = () => ctx().personId || 'admin';
let fqTimer;
INPUTS.fq = el => { S.filters.q = el.value; clearTimeout(fqTimer); fqTimer = setTimeout(render, 200); };
INPUTS.oq = el => { S.filters.oq = el.value; clearTimeout(fqTimer); fqTimer = setTimeout(render, 120); };
['owner', 'stage', 'service', 'source', 'when'].forEach(k => INPUTS['f' + k] = el => { S.filters[k] = el.value; render(); });
INPUTS.gmonth = el => { S.filters.gmonth = el.value; render(); };
ACTIONS.clearFilters = () => { S.filters = {}; render(); };
ACTIONS.go = d => go(d.to);
ACTIONS.back = () => { if (history.length > 1) history.back(); else go('leads'); };
ACTIONS.openLead = d => { S.sheets.slice().reverse().forEach(s => s.close()); go('lead-' + d.id); };
ACTIONS.enterBiz = d => { S.bizId = d.id; try { localStorage.setItem('lgs-biz', d.id); } catch { } S.filters = {}; go('dash'); };
ACTIONS.overdueOf = d => { if (ctx().admin) S.bizId = d.id; S.filters = { when: 'overdue' }; go('leads'); };
ACTIONS.overdueRep = d => { S.filters = { when: 'overdue', owner: d.id }; go('leads'); };
ACTIONS.openCycle = d => go('cycle-' + d.id);
ACTIONS.viewAs = d => { S.viewAs = d.id; S.filters = {}; location.hash = ''; render(); window.scrollTo(0, 0); };
ACTIONS.copyObj = (d, el) => { const o = Store.get('objections', d.id); if (!o) return; const f = d.fu != null && d.fu !== '' ? (o.followups || []).filter(x => x.if || x.say)[+d.fu] : null; copyText(f ? f.say : o.quick, el); };

/* ---------- business codes, login details, export ---------- */
async function putWithCode(col, id, extra) {
  for (let i = 0; i < 5; i++) {
    try { await Store.put(col, id, { ...extra, code: newCode() }); return; }
    catch (e) { if (e.code !== 'conflict') throw e; }
  }
  throw { code: 'conflict' };
}
ACTIONS.jumpBiz = () => {
  const v = ($('#jumpCode').value || '').trim().toUpperCase(); if (!v) return;
  const hit = Store.all('biz_codes').find(x => (x.code || '').toUpperCase() === v);
  if (!hit || !bizOf(hit.id)) { toast('לא נמצא עסק עם הקוד הזה'); return; }
  S.bizId = hit.id; try { localStorage.setItem('lgs-biz', hit.id); } catch { } S.filters = {}; go('dash');
};
ACTIONS.copyLogin = (d, el) => {
  const p = Store.get('people', d.id); const url = location.origin + location.pathname;
  const msg = `שלום ${p.name}, זו הכניסה שלך ל-Louder Growth System:\n${url}\n\nקוד עסק: ${bizCode(p.bizId)}\nקוד אישי: ${personCode(p.id)}\n\nמומלץ לפתוח את הקישור בטלפון ולהוסיף אותו למסך הבית. הקוד אישי — לא להעביר לאחרים.`;
  copyText(msg, el);
};
ACTIONS.exportLeads = () => {
  const b = activeBiz(); if (!b) return;
  const rows = visibleLeads().sort((a, x) => (a.createdAt || '').localeCompare(x.createdAt || ''));
  const H = ['שם', 'טלפון', 'מייל', 'סטטוס', 'שירות', 'מקור', 'אחראי', 'סיכום אחרון', 'פעולה הבאה', 'מועד הפעולה', 'סכום פוטנציאלי', 'סכום עסקה', 'תאריך סגירה', 'סיבת אובדן', 'נכנסה'];
  const q = v => { const t = String(v ?? ''); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const lines = [H, ...rows.map(l => [l.name, l.phone, l.email, stageOf(l).label, (Store.get('services', l.serviceId) || {}).name, l.source, personName(l.ownerId), l.lastSummary, isOpen(l) ? l.nextAction : '', isOpen(l) ? fmtDT(l.nextAt) : '', l.potential, l.dealAmount, fmtDate(l.closedAt), [l.lostReason, l.lostNote].filter(Boolean).join(' · '), fmtDT(l.createdAt)])].map(r => r.map(q).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `פניות-${b.name}-${dateInput(nowISO())}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(`יוצאו ${rows.length} פניות`);
};

/* ---------- business ---------- */
async function copyTemplatesTo(bizId) {
  for (const f of Store.all('forms').filter(f => f.bizId === 'global')) { const id = uid(); await Store.put('forms', id, { ...clone(f), id, bizId, version: 1, fromTemplate: f.id, updatedAt: nowISO() }); }
  for (const o of Store.all('objections').filter(o => o.bizId === 'global' && o.status === 'published')) { const id = uid(); await Store.put('objections', id, { ...clone(o), id, bizId, serviceIds: [], fromTemplate: o.id }); }
}
function bizForm(b = {}) {
  const full = !!b.id;
  return `${fld('שם העסק', inp('name', b.name), { req: 1 })}${fld('איש קשר', inp('contact', b.contact), { req: 1 })}
  <div class="grid2">${fld('טלפון איש קשר', inp('contactPhone', b.contactPhone, 'tel'))}${fld('מייל איש קשר', inp('contactEmail', b.contactEmail, 'email'))}</div>
  <details ${full ? 'open' : ''}><summary class="small" style="cursor:pointer;min-height:36px">פרטים נוספים (אפשר להשלים בהמשך)</summary><div class="stack" style="margin-top:10px">
  ${full ? fld('סטטוס ליווי', `<select name="status">${Object.entries(BIZ_STATUS).map(([k, v]) => opt(k, v[0], b.status)).join('')}</select>`) : ''}
  ${fld('תחום פעילות', inp('industry', b.industry))}${fld('מה מוכרים', area('sells', b.sells))}${fld('למי מוכרים', area('sellsTo', b.sellsTo))}
  ${fld('מקורות פנייה', area('sources', (b.sources || DEFAULT_SOURCES).join('\n')), { hint: 'מקור אחד בכל שורה' })}
  <div class="grid2">${fld('משך מכירה טיפוסי', inp('cycleLength', b.cycleLength, 'text', 'placeholder="למשל: שבועיים"'))}${fld('מטבע', `<select name="currency">${[['ILS', '₪ שקל'], ['USD', '$ דולר'], ['EUR', '€ אירו']].map(([v, l]) => opt(v, l, b.currency || 'ILS')).join('')}</select>`)}</div>
  ${fld('הקושי שהבעלים מזהה', area('pain', b.pain))}
  ${fld('אזור זמן', `<select name="tz">${['Asia/Jerusalem', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'].map(t => opt(t, t, b.tz || 'Asia/Jerusalem')).join('')}</select>`)}
  <label class="checkline"><input type="checkbox" name="measureValue" ${b.measureValue ? 'checked' : ''}> העסק מודד יעד כספי (סכום עסקה נדרש בסגירה)</label>
  </div></details><div class="err" data-err></div>`;
}
function readBiz(el) {
  return { name: fv(el, 'name'), contact: fv(el, 'contact'), contactPhone: fv(el, 'contactPhone'), contactEmail: fv(el, 'contactEmail'), industry: fv(el, 'industry'), sells: fv(el, 'sells'), sellsTo: fv(el, 'sellsTo'), sources: (fv(el, 'sources') || '').split('\n').map(s => s.trim()).filter(Boolean), cycleLength: fv(el, 'cycleLength'), currency: fv(el, 'currency'), pain: fv(el, 'pain'), tz: fv(el, 'tz'), measureValue: fv(el, 'measureValue') };
}
ACTIONS.newBiz = () => {
  const s = openSheet({
    title: 'פתיחת עסק', body: bizForm(), foot: `<button class="btn primary" data-save>פתיחת עסק</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = readBiz(el); if (!v.name || !v.contact) { el.querySelector('[data-err]').textContent = 'נדרשים שם עסק ואיש קשר.'; return; }
        const id = uid();
        try {
          await Store.put('biz', id, { ...v, status: 'setup', statusHistory: [{ status: 'setup', at: nowISO() }], stages: clone(DEFAULT_STAGES), lossReasons: DEFAULT_LOSS.slice(), materials: DEFAULT_MATERIALS.map(t => ({ id: uid(), title: t, owner: v.contact, due: '', status: 'requested', files: [] })), createdAt: nowISO() });
          await putWithCode('biz_codes', id, {});
          await copyTemplatesTo(id);
          S.bizId = id; s.close(); toast('העסק נפתח'); go('biz');
        } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editBiz = d => {
  const b = bizOf(d.id); if (!b) return;
  const s = openSheet({
    title: 'עריכת פרטי העסק', body: bizForm(b), foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = readBiz(el); if (!v.name || !v.contact) { el.querySelector('[data-err]').textContent = 'נדרשים שם עסק ואיש קשר.'; return; }
        const cur = bizOf(b.id); const status = fv(el, 'status');
        const hist = (cur.statusHistory || []).slice(); if (status !== cur.status) hist.push({ status, at: nowISO() });
        try { await Store.put('biz', b.id, { ...cur, ...v, status, statusHistory: hist }); s.close(); toast('נשמר'); }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editStages = d => {
  const b = bizOf(d.id); let stages = clone(stagesOf(b));
  const draw = () => stages.map((st, i) => `<div class="row" data-i="${i}"><input type="text" value="${esc(st.label)}" data-lbl style="flex:1;min-width:140px" aria-label="שם השלב"><select data-kind style="width:auto">${[['open', 'פנייה פתוחה'], ['won', 'עסקה שנסגרה'], ['lost', 'הזדמנות שאבדה']].map(([k, l]) => opt(k, l, st.kind)).join('')}</select><label class="checkline small"><input type="checkbox" data-offer ${st.offer ? 'checked' : ''}> הצעה</label>${DEFAULT_STAGES.some(x => x.key === st.key) ? '' : `<button class="btn sm ghost danger" data-rm="${i}">הסרה</button>`}</div>`).join('');
  const s = openSheet({
    title: 'שלבי מכירה וסיבות אובדן', wide: true,
    body: `<p class="small muted" style="margin:0">אפשר לשנות שמות ולהוסיף שלבי ביניים. לכל שלב משמעות קבועה לחישובים. "הצעה" מסמן את השלב שבו נשמר תאריך ההצעה הראשונה.</p><div class="stack" data-stages>${draw()}</div><button class="btn sm" data-add style="align-self:flex-start">הוספת שלב ביניים</button>${fld('סיבות אובדן', area('loss', (b.lossReasons || DEFAULT_LOSS).join('\n')), { hint: 'סיבה אחת בכל שורה' })}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const sync = () => $$('[data-i]', el).forEach(r => { const st = stages[r.dataset.i]; st.label = r.querySelector('[data-lbl]').value.trim(); st.kind = r.querySelector('[data-kind]').value; st.offer = r.querySelector('[data-offer]').checked; });
      el.querySelector('[data-add]').onclick = () => { sync(); const wonIdx = stages.findIndex(x => x.kind !== 'open'); stages.splice(wonIdx < 0 ? stages.length : wonIdx, 0, { key: 's' + uid(), label: 'שלב חדש', kind: 'open' }); el.querySelector('[data-stages]').innerHTML = draw(); };
      el.querySelector('[data-stages]').onclick = e => { const r = e.target.closest('[data-rm]'); if (!r) return; sync(); const st = stages[r.dataset.rm]; if (Store.all('leads').some(l => l.bizId === b.id && l.stage === st.key)) { el.querySelector('[data-err]').textContent = 'יש פניות בשלב הזה. העבירו אותן לפני ההסרה.'; return; } stages.splice(+r.dataset.rm, 1); el.querySelector('[data-stages]').innerHTML = draw(); };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        sync(); if (stages.some(x => !x.label)) { el.querySelector('[data-err]').textContent = 'לכל שלב צריך שם.'; return; }
        if (!stages.some(x => x.kind === 'won') || !stages.some(x => x.kind === 'lost') || !stages.some(x => x.kind === 'open')) { el.querySelector('[data-err]').textContent = 'צריך לפחות שלב פתוח אחד, שלב "נסגרה" ושלב "אבדה".'; return; }
        try { await Store.put('biz', b.id, { ...bizOf(b.id), stages, lossReasons: fv(el, 'loss').split('\n').map(x => x.trim()).filter(Boolean) }); s.close(); toast('נשמר'); }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editMat = d => {
  const b = activeBiz(); const c = ctx(); const m = d.id ? (b.materials || []).find(x => x.id === d.id) : { id: uid(), title: '', owner: b.contact || '', due: '', status: 'requested', files: [] };
  let files = clone(m.files || []);
  const s = openSheet({
    title: d.id ? m.title || 'חומר אבחון' : 'בקשת חומר אבחון',
    body: `${c.admin ? fld('מה מבקשים', inp('title', m.title), { req: 1 }) + `<div class="grid2">${fld('אחראי', inp('owner', m.owner))}${fld('מועד', inp('due', m.due, 'date'))}</div>` : `<p style="margin:0">${esc(m.title)}</p>`}
    ${fld('סטטוס', `<select name="status">${[['requested', 'התבקש'], ['received', 'התקבל'], ['na', 'לא רלוונטי']].map(([k, l]) => opt(k, l, m.status)).join('')}</select>`)}
    <div class="field"><span class="lbl">קבצים וקישורים</span><div data-files>${filesList(files, true)}</div>${uploaderHTML()}</div><div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const redraw = () => el.querySelector('[data-files]').innerHTML = filesList(files, true);
      el.querySelector('[data-files]').onclick = e => { const r = e.target.closest('[data-rmfile]'); if (r) { files.splice(+r.dataset.rmfile, 1); redraw(); } };
      bindUploader(el, f => { files.push(f); redraw(); if (fv(el, 'status') === 'requested') el.querySelector('[name=status]').value = 'received'; }, { biz: b.id, kind: 'mat', rec: b.id });
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const nm = { ...m, status: fv(el, 'status'), files };
        if (c.admin) { nm.title = fv(el, 'title'); nm.owner = fv(el, 'owner'); nm.due = fv(el, 'due'); if (!nm.title) { el.querySelector('[data-err]').textContent = 'כתבו מה מבקשים.'; return; } }
        const cur = bizOf(b.id); const mats = (cur.materials || []).slice(); const i = mats.findIndex(x => x.id === m.id); if (i >= 0) mats[i] = nm; else mats.push(nm);
        try { await Store.put('biz', b.id, { ...cur, materials: mats }); s.close(); toast('נשמר'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};

/* ---------- uploader ---------- */
function uploaderHTML() {
  return `<div class="upl"><div class="row"><label class="btn sm" style="cursor:pointer">בחירת קובץ<input type="file" data-file accept="${FILE_ACCEPT}" class="hidden"></label><button type="button" class="btn sm ghost" data-linkbtn>הוספת קישור</button></div>
  <div class="small muted">PDF, Word, Excel, תמונה, הקלטת שיחה או וידאו · עד 50MB. אפשר גם קישור.</div>
  <div class="row hidden" data-linkrow><input type="text" data-link placeholder="https://" style="direction:ltr;flex:1;min-width:160px" aria-label="קישור"><input type="text" data-linkname placeholder="שם הקובץ" style="flex:1;min-width:120px" aria-label="שם"><button type="button" class="btn sm" data-linkadd>הוספה</button></div>
  <div data-ustate class="small" role="status"></div></div>`;
}
function bindUploader(el, onDone, where) {
  const st = el.querySelector('[data-ustate]'); const input = el.querySelector('[data-file]'); let last = null;
  const run = async f => {
    last = f; const bad = Files.validate(f);
    if (bad) { st.innerHTML = `<span class="err">${esc(bad)}</span>`; return; }
    st.innerHTML = `<span class="muted">מעלה את ${esc(f.name)}…</span> <span class="meter" style="display:inline-block;width:120px;vertical-align:middle"><i style="width:60%"></i></span>`;
    try { const r = await Files.upload(f, where); onDone({ ...r, by: actorId(), at: nowISO() }); st.innerHTML = `<span style="color:var(--green)">✓ ${esc(f.name)} הועלה</span>`; input.value = ''; }
    catch (e) { st.innerHTML = `<span class="err">${esc(Files.errText(e))}</span> <button type="button" class="btn sm" data-retry>ניסיון חוזר</button>`; st.querySelector('[data-retry]').onclick = () => last && run(last); }
  };
  input.onchange = () => input.files[0] && run(input.files[0]);
  el.querySelector('[data-linkbtn]').onclick = () => el.querySelector('[data-linkrow]').classList.toggle('hidden');
  el.querySelector('[data-linkadd]').onclick = () => {
    const link = el.querySelector('[data-link]').value.trim(); const name = el.querySelector('[data-linkname]').value.trim();
    if (!/^https:\/\/\S+$/.test(link)) { st.innerHTML = '<span class="err">הקישור צריך להתחיל ב-https://</span>'; return; }
    onDone({ link, name: name || link, by: actorId(), at: nowISO() }); el.querySelector('[data-link]').value = ''; el.querySelector('[data-linkname]').value = ''; st.innerHTML = '<span style="color:var(--green)">✓ הקישור נוסף</span>';
  };
}

/* ---------- leads ---------- */
function leadFields(l, c, b) {
  const svcs = Store.all('services').filter(s => s.bizId === b.id);
  const ppl = bizPeople(b.id);
  return `${fld('שם', inp('name', l.name, 'text', 'autocomplete="off"'), { req: 1 })}
  <div class="grid2">${fld('טלפון', inp('phone', l.phone, 'tel', 'inputmode="tel"'))}${fld('מייל', inp('email', l.email, 'email'))}</div>
  <span class="hint small muted" style="margin-top:-8px">נדרשת לפחות דרך קשר אחת.</span>
  ${c.role !== 'rep' ? fld('נציג מטפל', `<select name="ownerId">${ppl.map(p => opt(p.id, p.name + (p.role === 'manager' ? ' (מנהל)' : ''), l.ownerId)).join('')}</select>`, { req: 1, hint: ppl.length ? '' : 'קודם הוסיפו איש צוות במסך הצוות.' }) : ''}
  <div class="grid2">${fld('מקור פנייה', `<select name="source"><option value="">—</option>${(b.sources || DEFAULT_SOURCES).map(s => opt(s, s, l.source)).join('')}</select>`)}${fld('שירות מבוקש', `<select name="serviceId"><option value="">—</option>${svcs.map(s => opt(s.id, s.name, l.serviceId)).join('')}</select>`)}</div>
  ${fld('סכום פוטנציאלי', inp('potential', l.potential || '', 'number', 'min="0" inputmode="numeric"'))}
  ${fld('הערות', area('notes', l.notes))}`;
}
function readLead(el) { return { name: fv(el, 'name'), phone: fv(el, 'phone'), email: (fv(el, 'email') || '').toLowerCase(), ownerId: fv(el, 'ownerId'), source: fv(el, 'source'), serviceId: fv(el, 'serviceId'), potential: Number(fv(el, 'potential')) || null, notes: fv(el, 'notes') }; }
ACTIONS.newLead = () => {
  const c = ctx(); const b = activeBiz(); if (!b) return;
  const s = openSheet({
    title: 'פנייה חדשה', body: leadFields({ ownerId: c.role === 'rep' || c.role === 'manager' ? c.personId : '' }, c, b) + '<div data-dupe></div><div class="err" data-err></div>',
    foot: `<button class="btn primary" data-save>פתיחת פנייה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]'); let forceNew = false;
      const create = async v => {
        const id = uid(); const t = nowISO(); const end = new Date(); end.setHours(23, 59, 0, 0);
        const owner = c.role === 'rep' ? c.personId : (v.ownerId || c.personId);
        await Store.put('leads', id, { ...v, ownerId: owner, bizId: b.id, stage: stagesOf(b)[0].key, nextAction: 'מענה ראשוני', nextAt: end.toISOString(), createdAt: t, updatedAt: t, updatedBy: actorId(), rev: 1, files: [], history: [{ t, by: actorId(), type: 'create' }] });
        s.close(); toast('הפנייה נפתחה · משימת מענה ראשוני נוספה להיום'); go('lead-' + id);
      };
      btn.onclick = guard(btn, async () => {
        const v = readLead(el); const err = el.querySelector('[data-err]'); err.textContent = '';
        if (!v.name) { err.textContent = 'נדרש שם.'; return; }
        if (!v.phone && !v.email) { err.textContent = 'נדרשת דרך קשר אחת לפחות: טלפון או מייל.'; return; }
        if (c.admin && !v.ownerId) { err.textContent = 'בחרו נציג מטפל.'; return; }
        let dupes = Store.all('leads').filter(l => l.bizId === b.id && ((v.phone && normPhone(l.phone) === normPhone(v.phone)) || (v.email && (l.email || '').toLowerCase() === v.email)));
        if (Store.mode === 'remote' && !forceNew) { try { const { data } = await sb.rpc('find_dupes', { p_biz: b.id, p_phone: v.phone || '', p_email: v.email || '' }); if (Array.isArray(data)) dupes = data.map(x => ({ ...(Store.get('leads', x.id) || { ...x, bizId: b.id }), match: x.match })); } catch { } }
        if (dupes.length && !forceNew) {
          el.querySelector('[data-dupe]').innerHTML = `<div class="notice amber stack" style="gap:8px"><b>כבר קיימת פנייה עם אותו ${v.phone && dupes.some(l => l.match === 'phone' || (l.phone && normPhone(l.phone) === normPhone(v.phone))) ? 'טלפון' : 'מייל'}:</b>${dupes.map(l => `<div class="spread"><span>${esc(l.name)} · ${esc(stageOf(l).label)} · ${esc(personName(l.ownerId))}</span>${canSeeLead(l) ? `<button class="btn sm" data-open="${l.id}">פתיחת הרשומה הקיימת</button>` : '<span class="small">באחריות נציג אחר</span>'}</div>`).join('')}<button class="btn sm" data-forcenew>יצירת הזדמנות נוספת לאותו לקוח</button></div>`;
          el.querySelector('[data-dupe]').onclick = async e => { const o = e.target.closest('[data-open]'); if (o) { s.close(); go('lead-' + o.dataset.open); } if (e.target.closest('[data-forcenew]')) { forceNew = true; btn.click(); } };
          return;
        }
        try { await create(v); } catch (e) { err.textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editLead = d => {
  const c = ctx(); const l = Store.get('leads', d.id); const b = bizOf(l.bizId);
  const s = openSheet({
    title: 'עריכת פרטי פנייה', body: leadFields(l, c, b) + '<div class="err" data-err></div>', foot: `<button class="btn primary" data-save>שמירה</button>${c.admin || c.role === 'manager' || (c.role === 'rep' && l.ownerId === c.personId) ? `<button class="btn danger" data-del style="flex:0 0 auto">מחיקת הפנייה</button>` : ''}`, onMount: el => {
      const del = el.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        const cur = Store.get('leads', l.id); if (!cur) return;
        const msg = `למחוק את הפנייה של ${cur.name || 'הלקוח'}? הפנייה, ההיסטוריה שלה והקבצים שצורפו אליה יימחקו לצמיתות, ואי אפשר לשחזר אותם.${isWon(cur) ? ' זו עסקה סגורה, ולכן היא תרד גם מהיעד ומהדירוג.' : ''}${c.role === 'rep' ? ' מנהל העסק יקבל הודעה על המחיקה.' : ''}`;
        if (!await askConfirm(msg, 'מחיקה לצמיתות', true)) return;
        try {
          const paths = (cur.files || []).map(f => f.path).filter(Boolean);
          if (paths.length && Store.mode === 'remote') { try { await sb.storage.from('files').remove(paths); } catch { } }
          await Store.del('leads', l.id); s.close(); toast('הפנייה נמחקה'); go('leads');
        } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = readLead(el); const err = el.querySelector('[data-err]');
        if (!v.name || (!v.phone && !v.email)) { err.textContent = 'נדרשים שם ודרך קשר אחת.'; return; }
        try {
          await Store.mutate('leads', l.id, cur => {
            const t = nowISO(); const hist = (cur.history || []).slice(); const w = { ...v };
            if (c.role !== 'rep' && w.ownerId && w.ownerId !== cur.ownerId) hist.push({ t, by: actorId(), type: 'reassign', from: cur.ownerId, to: w.ownerId }); else w.ownerId = cur.ownerId;
            hist.push({ t, by: actorId(), type: 'edit' });
            return { ...cur, ...w, history: hist, updatedAt: t, updatedBy: actorId() };
          });
          s.close(); toast('נשמר');
        } catch (e) { err.textContent = errText(e); }
      });
    }
  });
};
function quickTimes() {
  const n = new Date(); const at = (d, h, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
  const today = n.getHours() < 17 ? at(n, 18) : new Date(n.getTime() + 3600e3);
  return [['היום', today], ['מחר', at(addDays(n, 1), 10)], ['בעוד יומיים', at(addDays(n, 2), 10)], ['שבוע הבא', at(addDays(n, 7), 10)]];
}
function saveDraft(id, dr) { S.drafts[id] = dr; try { sessionStorage.setItem('lgs-drafts', JSON.stringify(S.drafts)); } catch { } }
ACTIONS.callUpdate = (d) => openCallUpdate(d.id, d.queue);
function openCallUpdate(id, queueName) {
  const l = Store.get('leads', id); if (!l || !canSeeLead(l)) return;
  const b = bizOf(l.bizId); const stages = stagesOf(b); const c = ctx();
  const dr = S.drafts[id] || { stage: l.stage, note: '', next: isOpen(l) ? (l.nextAction === 'מענה ראשוני' ? '' : l.nextAction || '') : '', nextAt: '', amount: l.dealAmount || '', reason: '', reasonNote: '' };
  dr.baseRev = dr.baseRev ?? (l.rev || 0); saveDraft(id, dr);
  const queue = queueName && S.queue ? S.queue.slice() : null;
  const nextId = queue ? queue[queue.indexOf(id) + 1] || null : null;
  const kindOf = k => (stages.find(s => s.key === k) || {}).kind;
  const body = () => `
    <div class="notice"><div class="small muted">בפעם הקודמת</div>${l.lastSummary ? esc(l.lastSummary) : 'אין סיכום קודם.'}${isOpen(l) && l.nextAction ? `<div class="small" style="margin-top:4px">תוכנן: ${esc(l.nextAction)}${l.nextAt ? ' · ' + esc(fmtWhen(l.nextAt)) : ''}</div>` : ''}</div>
    <div class="field"><span class="lbl">סטטוס</span><div class="seg" data-stage>${stages.map(s => `<button type="button" data-k="${s.key}" class="${dr.stage === s.key ? 'on' : ''}">${esc(s.label)}</button>`).join('')}</div></div>
    ${fld('מה קרה בשיחה', `<textarea name="note" rows="3" placeholder="סיכום קצר">${esc(dr.note)}</textarea>`)}
    <div class="row" style="margin-top:-6px"><button type="button" class="btn sm" data-objs>${ico('obj', 16)} התנגדויות ותשובות</button></div>
    <div data-open-only class="${kindOf(dr.stage) === 'open' ? 'stack' : 'hidden'}" style="gap:10px">
      ${fld('הפעולה הבאה', inp('next', dr.next, 'text', 'placeholder="למשל: שיחת המשך על ההצעה" list="nextSugg"') + `<datalist id="nextSugg"><option value="שיחת המשך"><option value="שליחת הצעת מחיר"><option value="פגישה"><option value="תזכורת בוואטסאפ"></datalist>`, { req: 1 })}
      <div class="field"><span class="lbl">מתי <span class="req">*</span></span><div class="seg" data-quick>${quickTimes().map(([lbl, dt], i) => `<button type="button" data-q="${i}" class="${dr.nextAt && Math.abs(new Date(dr.nextAt) - dt) < 60000 ? 'on' : ''}">${lbl}</button>`).join('')}</div><input type="datetime-local" name="nextAt" value="${esc(toLocalInput(dr.nextAt))}" aria-label="תאריך ושעה"></div>
    </div>
    <div data-won-only class="${kindOf(dr.stage) === 'won' ? 'stack' : 'hidden'}">${fld('סכום העסקה בפועל', inp('amount', dr.amount, 'number', 'min="0" inputmode="numeric"'), { req: measuresValue(l.bizId), hint: measuresValue(l.bizId) ? 'העסק מודד יעד כספי' : 'לא חובה' })}</div>
    <div data-lost-only class="${kindOf(dr.stage) === 'lost' ? 'stack' : 'hidden'}">${fld('סיבת אובדן', `<select name="reason"><option value="">בחירה</option>${(b.lossReasons || DEFAULT_LOSS).map(r => opt(r, r, dr.reason)).join('')}</select>`, { req: 1 })}${fld('הסבר (לא חובה)', inp('reasonNote', dr.reasonNote))}</div>
    <div class="err" data-err role="alert"></div>`;
  const s = openSheet({
    title: 'עדכון שיחה · ' + l.name, id: 'call-' + id, body: body(),
    foot: `<button class="btn ${nextId ? '' : 'primary'}" data-save>שמירה</button>${nextId ? `<button class="btn primary" data-savenext>שמירה והבא</button>` : ''}`,
    onMount: (el, api) => {
      const sbx = el.querySelector('.sb');
      const sync = () => { dr.note = fv(el, 'note') ?? dr.note; dr.next = fv(el, 'next') ?? dr.next; const na = el.querySelector('[name=nextAt]'); if (na) dr.nextAt = na.value ? fromLocalInput(na.value) : ''; dr.amount = fv(el, 'amount') ?? dr.amount; dr.reason = fv(el, 'reason') ?? dr.reason; dr.reasonNote = fv(el, 'reasonNote') ?? dr.reasonNote; saveDraft(id, dr); };
      sbx.addEventListener('input', sync); sbx.addEventListener('change', sync);
      sbx.addEventListener('click', e => {
        const st = e.target.closest('[data-stage] button');
        if (st) { sync(); dr.stage = st.dataset.k; saveDraft(id, dr); $$('[data-stage] button', el).forEach(x => x.classList.toggle('on', x === st)); const k = kindOf(dr.stage); el.querySelector('[data-open-only]').className = k === 'open' ? 'stack' : 'hidden'; el.querySelector('[data-won-only]').className = k === 'won' ? 'stack' : 'hidden'; el.querySelector('[data-lost-only]').className = k === 'lost' ? 'stack' : 'hidden'; }
        const q = e.target.closest('[data-quick] button');
        if (q) { const dt = quickTimes()[q.dataset.q][1]; dr.nextAt = dt.toISOString(); el.querySelector('[name=nextAt]').value = toLocalInput(dr.nextAt); $$('[data-quick] button', el).forEach(x => x.classList.toggle('on', x === q)); saveDraft(id, dr); }
        if (e.target.closest('[data-objs]')) { sync(); openObjSheet(l.bizId); }
      });
      const doSave = async goNext => {
        sync(); const err = el.querySelector('[data-err]'); err.textContent = '';
        const k = kindOf(dr.stage);
        if (k === 'open' && (!dr.next || !dr.nextAt)) { err.textContent = 'בפנייה פתוחה צריך לקבוע פעולה הבאה ומועד.'; return; }
        if (k === 'won' && measuresValue(l.bizId) && !(Number(dr.amount) > 0)) { err.textContent = 'הזינו את סכום העסקה בפועל.'; return; }
        if (k === 'lost' && !dr.reason) { err.textContent = 'בחרו סיבת אובדן.'; return; }
        let otherEdit = null, wasWon = false;
        const build = cur => {
          const t = nowISO(); const prev = stageOf(cur); const to = stages.find(s => s.key === dr.stage); wasWon = prev.kind === 'won';
          if ((cur.rev || 0) !== dr.baseRev && cur.updatedBy && cur.updatedBy !== actorId()) otherEdit = cur.updatedBy;
          const u = { ...cur, stage: dr.stage, updatedAt: t, updatedBy: actorId() };
          if (dr.note) u.lastSummary = dr.note;
          const h = { t, by: actorId(), type: 'call', text: dr.note, from: cur.stage, to: dr.stage, fromL: prev.label, toL: to.label };
          let hist = (cur.history || []).slice();
          if (k === 'open') {
            u.nextAction = dr.next; u.nextAt = dr.nextAt; h.next = dr.next; h.nextAt = dr.nextAt;
            if (prev.kind !== 'open') { u.closedAt = null; u.closedBy = null; u.lostReason = null; u.lostNote = null; u.dealAmount = null; hist.push({ t, by: actorId(), type: 'reopen' }); }
            if (to.offer && !cur.firstOfferAt) u.firstOfferAt = t;
          } else if (k === 'won') {
            u.nextAction = null; u.nextAt = null;
            if (prev.kind !== 'won') { u.closedAt = t; u.closedBy = c.role === 'rep' ? c.personId : cur.ownerId; }
            u.dealAmount = Number(dr.amount) || null; h.amount = u.dealAmount; u.lostReason = null;
          } else {
            u.nextAction = null; u.nextAt = null; u.closedAt = null; u.closedBy = null; u.dealAmount = null; u.lostReason = dr.reason; u.lostNote = dr.reasonNote; h.reason = dr.reason + (dr.reasonNote ? ' · ' + dr.reasonNote : '');
          }
          u.history = [...hist, h];
          return u;
        };
        try {
          await Store.mutate('leads', id, build);
          delete S.drafts[id]; try { sessionStorage.setItem('lgs-drafts', JSON.stringify(S.drafts)); } catch { }
          api.close();
          if (k === 'won' && !wasWon) Fun.celebrate('win', Number(dr.amount) ? money(Number(dr.amount), (bizOf(Store.get('leads', id).bizId) || {}).currency) : ''); else checkWins(ctx());
          toast(otherEdit ? `נשמר. שימו לב: ${personName(otherEdit)} עדכן/ה את הפנייה לפני רגע, והעדכון שלך נוסף אחרי שלו.` : 'נשמר');
          if (goNext && nextId && Store.get('leads', nextId)) { if (S.route === 'lead') go('lead-' + nextId); openCallUpdate(nextId, queueName); }
        } catch (e) { err.textContent = errText(e); }
      };
      const b1 = el.querySelector('[data-save]'); b1.onclick = guard(b1, () => doSave(false));
      const b2 = el.querySelector('[data-savenext]'); if (b2) b2.onclick = guard(b2, () => doSave(true));
    }
  });
}
ACTIONS.objFromLead = d => openObjSheet(Store.get('leads', d.id).bizId);
function openObjSheet(bizId) {
  const b = bizOf(bizId); const c = ctx();
  openSheet({
    title: 'התנגדויות ותשובות', wide: true, body: objLibraryHTML(c, b, '', true), onMount: el => {
      const q = el.querySelector('[data-objq]');
      q.oninput = () => { el.querySelector('[data-objlist]').innerHTML = objList(b.id, q.value).map((o, i) => objCard(o, null, !!q.value.trim() && i === 0)).join('') || '<div class="empty">לא נמצאה תשובה מתאימה.</div>'; };
    }
  });
}
ACTIONS.reopenLead = d => {
  const l = Store.get('leads', d.id); const b = bizOf(l.bizId); const c = ctx();
  const open = stagesOf(b).filter(s => s.kind === 'open');
  const s = openSheet({
    title: 'פתיחה מחדש', body: `<p class="small muted" style="margin:0">הפנייה תחזור לטיפול. הדוחות והיעדים יתעדכנו בהתאם.</p>${fld('שלב', `<select name="stage">${open.map(x => opt(x.key, x.label, 'followup')).join('')}</select>`)}${fld('סיבה', inp('why'))}${fld('הפעולה הבאה', inp('next', 'שיחת המשך'), { req: 1 })}${fld('מועד', inp('nextAt', toLocalInput(quickTimes()[1][1].toISOString()), 'datetime-local'), { req: 1 })}${c.role !== 'rep' ? fld('אחראי', `<select name="owner">${bizPeople(b.id).map(p => opt(p.id, p.name, l.ownerId)).join('')}</select>`) : ''}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>פתיחה מחדש</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const next = fv(el, 'next'), nextAt = fromLocalInput(fv(el, 'nextAt')); if (!next || !nextAt) { el.querySelector('[data-err]').textContent = 'קבעו פעולה ומועד.'; return; }
        const stage = fv(el, 'stage'), why = fv(el, 'why'), pick = fv(el, 'owner');
        try {
          await Store.mutate('leads', l.id, cur => {
            const t = nowISO(); const owner = c.role === 'rep' ? cur.ownerId : (pick || cur.ownerId);
            const hist = [...(cur.history || []), { t, by: actorId(), type: 'reopen', text: why }];
            if (owner !== cur.ownerId) hist.push({ t, by: actorId(), type: 'reassign', from: cur.ownerId, to: owner });
            return { ...cur, stage, nextAction: next, nextAt, ownerId: owner, closedAt: null, closedBy: null, dealAmount: null, lostReason: null, lostNote: null, history: hist, updatedAt: t, updatedBy: actorId() };
          });
          s.close(); toast('הפנייה נפתחה מחדש');
        }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.fixAmount = d => {
  const l = Store.get('leads', d.id);
  const s = openSheet({
    title: 'תיקון סכום עסקה', short: true, body: fld('סכום העסקה בפועל', inp('amount', l.dealAmount || '', 'number', 'min="0" inputmode="numeric"'), { req: 1 }) + '<div class="err" data-err></div>', foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = Number(fv(el, 'amount')); if (!(v > 0)) { el.querySelector('[data-err]').textContent = 'הזינו סכום חיובי.'; return; }
        try { await Store.mutate('leads', l.id, cur => { const t = nowISO(); return { ...cur, dealAmount: v, history: [...(cur.history || []), { t, by: actorId(), type: 'amount', from: cur.dealAmount || 0, to: v }], updatedAt: t, updatedBy: actorId() }; }); s.close(); toast('הסכום עודכן'); }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.leadFile = d => {
  const lf = Store.get('leads', d.id);
  const s = openSheet({
    title: 'הוספת קובץ לפנייה', short: true, body: uploaderHTML() + '<div class="err" data-err></div>', onMount: el => {
      bindUploader(el, async f => {
        try { await Store.mutate('leads', d.id, cur => { const t = nowISO(); return { ...cur, files: [...(cur.files || []), f], history: [...(cur.history || []), { t, by: actorId(), type: 'file', text: f.name }], updatedAt: t, updatedBy: actorId() }; }); toast('הקובץ צורף'); s.close(); }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      }, { biz: lf.bizId, kind: 'lead', rec: d.id });
    }
  });
};

/* ---------- services ---------- */
ACTIONS.viewService = d => {
  const sv = Store.get('services', d.id); if (!sv) return; const c = ctx(); const canEdit = c.admin || c.role === 'manager';
  openSheet({
    title: sv.name, body: `${sv.top ? '<span class="chip amber" style="align-self:flex-start">שירות מוביל</span>' : ''}<dl class="kv"><dt>למי מתאים</dt><dd>${esc(sv.forWhom || '—')}</dd><dt>מה הוא פותר</dt><dd>${esc(sv.solves || '—')}</dd><dt>מה כלול</dt><dd>${esc(sv.includes || '—')}</dd><dt>מחיר / טווח</dt><dd>${esc(sv.price || '—')}</dd></dl><div class="field"><span class="lbl">חומרי עזר</span>${filesList(sv.files)}</div>`,
    foot: `<button class="btn" data-close>חזרה</button>${canEdit ? `<button class="btn" data-act="editService" data-id="${sv.id}">עריכה</button>` : ''}`
  });
};
ACTIONS.editService = d => {
  const b = activeBiz(); const sv = d.id ? Store.get('services', d.id) : { name: '', top: false, files: [] }; let files = clone(sv.files || []); const sid = d.id || uid();
  S.sheets.filter(x => x.el.querySelector('[data-act=editService]')).forEach(x => x.close());
  const s = openSheet({
    title: d.id ? 'עריכת שירות' : 'שירות חדש', body: `${fld('שם', inp('name', sv.name), { req: 1 })}${fld('למי הוא מתאים', area('forWhom', sv.forWhom))}${fld('מה הוא פותר', area('solves', sv.solves))}${fld('מה כלול', area('includes', sv.includes))}${fld('מחיר או טווח (לא חובה)', inp('price', sv.price))}<label class="checkline"><input type="checkbox" name="top" ${sv.top ? 'checked' : ''}> שירות מוביל</label><div class="field"><span class="lbl">חומרי עזר</span><div data-files>${filesList(files, true)}</div>${uploaderHTML()}</div><div class="err" data-err></div>`,
    foot: `${d.id ? '<button class="btn danger" data-del>מחיקה</button>' : ''}<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const redraw = () => el.querySelector('[data-files]').innerHTML = filesList(files, true);
      el.querySelector('[data-files]').onclick = e => { const r = e.target.closest('[data-rmfile]'); if (r) { files.splice(+r.dataset.rmfile, 1); redraw(); } };
      bindUploader(el, f => { files.push(f); redraw(); }, { biz: sv.bizId || b.id, kind: 'svc', rec: sid });
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { name: fv(el, 'name'), forWhom: fv(el, 'forWhom'), solves: fv(el, 'solves'), includes: fv(el, 'includes'), price: fv(el, 'price'), top: fv(el, 'top'), files };
        if (!v.name) { el.querySelector('[data-err]').textContent = 'נדרש שם.'; return; }
        const id = sid; const order = sv.order ?? Store.all('services').filter(x => x.bizId === b.id).length;
        try { await Store.put('services', id, { ...sv, ...v, bizId: sv.bizId || b.id, order }); s.close(); toast('נשמר'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
      const del = el.querySelector('[data-del]'); if (del) del.onclick = async () => { if (await askConfirm('למחוק את השירות? פניות שמשויכות אליו יישארו בלי שירות.', 'מחיקה', true)) { await Store.del('services', d.id); s.close(); } };
    }
  });
};
ACTIONS.moveSvc = async d => {
  const sv = Store.get('services', d.id); const arr = Store.all('services').filter(x => x.bizId === sv.bizId && x.top).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  arr.forEach((x, i) => x.order = i); const i = arr.findIndex(x => x.id === sv.id); const j = i + Number(d.dir); if (j < 0 || j >= arr.length) return;
  [arr[i].order, arr[j].order] = [arr[j].order, arr[i].order];
  for (const x of [arr[i], arr[j]]) await Store.put('services', x.id, x);
};

/* ---------- objections ---------- */
function objEditor(o, { propose } = {}) {
  const b = activeBiz(); const svcs = b ? Store.all('services').filter(s => s.bizId === b.id) : [];
  const fus = o.followups && o.followups.length ? o.followups : [{ if: '', say: '' }];
  return `${fld('מה הלקוח אומר', inp('says', o.says), { req: 1 })}${propose ? '' : fld('מילות חיפוש', inp('keywords', o.keywords), { hint: 'מילים נוספות שהלקוח עשוי להגיד, מופרדות ברווח' })}
  ${fld(propose ? 'מה עבד לך / מה היית עונה' : 'משפט קצר שאפשר לומר עכשיו', area('quick', o.quick), { req: !propose })}
  ${propose ? '' : `<label class="checkline"><input type="checkbox" name="common" ${o.common ? 'checked' : ''}> התנגדות נפוצה (תופיע ראשונה, מסומנת)</label>`}
  ${propose ? '' : fld('שאלת בירור', area('clarify', o.clarify)) + `<div class="field"><span class="lbl">תשובות המשך לפי תגובת הלקוח</span><div class="stack" data-fus>${fus.map(f => `<div class="grid2" data-fu><input type="text" value="${esc(f.if)}" data-if placeholder="אם הלקוח…" aria-label="אם הלקוח"><input type="text" value="${esc(f.say)}" data-say placeholder="אומרים…" aria-label="אומרים"></div>`).join('')}</div><button type="button" class="btn sm" data-addfu style="align-self:flex-start">עוד תגובה</button></div>
  ${propose ? '' : fld('שווה לזכור', area('tip', o.tip), { hint: 'משפט אחד לנציג: הטעות הנפוצה או העיקרון שחשוב לזכור בהתנגדות הזו' })}
  ${svcs.length && o.bizId !== 'global' ? `<div class="field"><span class="lbl">שירותים רלוונטיים</span>${svcs.map(s => `<label class="checkline"><input type="checkbox" data-svc value="${s.id}" ${(o.serviceIds || []).includes(s.id) ? 'checked' : ''}> ${esc(s.name)}</label>`).join('')}</div>` : ''}`}<div class="err" data-err></div>`;
}
function readObj(el) {
  return { says: fv(el, 'says'), keywords: fv(el, 'keywords') || '', quick: fv(el, 'quick'), clarify: fv(el, 'clarify') || '', tip: fv(el, 'tip') || '', common: !!(el.querySelector('[name=common]') || {}).checked, followups: $$('[data-fu]', el).map(r => ({ if: r.querySelector('[data-if]').value.trim(), say: r.querySelector('[data-say]').value.trim() })).filter(f => f.if || f.say), serviceIds: $$('[data-svc]:checked', el).map(x => x.value) };
}
ACTIONS.proposeObj = () => {
  const b = activeBiz();
  const s = openSheet({
    title: 'הצעת התנגדות מהשטח', body: `<p class="small muted" style="margin:0">רון יעבור על ההצעה, ינסח ויפרסם לצוות.</p>` + objEditor({}, { propose: true }), foot: `<button class="btn primary" data-save>שליחה לרון</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = readObj(el); if (!v.says) { el.querySelector('[data-err]').textContent = 'כתבו מה הלקוח אמר.'; return; }
        try { await Store.put('objections', uid(), { ...v, bizId: b.id, status: 'proposed', proposedBy: actorId(), createdAt: nowISO() }); s.close(); toast('ההצעה נשלחה'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.newObj = d => ACTIONS.editObj({ global: d.global });
ACTIONS.editObj = d => {
  const o = d.id ? Store.get('objections', d.id) : { bizId: d.global ? 'global' : activeBiz().id, status: 'published' };
  const s = openSheet({
    title: o.status === 'proposed' ? 'עריכה ופרסום' : d.id ? 'עריכת תשובה' : 'תשובה חדשה', wide: true, body: objEditor(o),
    foot: `${d.id ? '<button class="btn danger" data-del>מחיקה</button>' : ''}<button class="btn primary" data-save>${o.status === 'proposed' ? 'פרסום לצוות' : 'שמירה ופרסום'}</button>`, onMount: el => {
      el.querySelector('[data-addfu]').onclick = () => el.querySelector('[data-fus]').insertAdjacentHTML('beforeend', `<div class="grid2" data-fu><input type="text" data-if placeholder="אם הלקוח…" aria-label="אם הלקוח"><input type="text" data-say placeholder="אומרים…" aria-label="אומרים"></div>`);
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = readObj(el); if (!v.says || !v.quick) { el.querySelector('[data-err]').textContent = 'נדרשים מה הלקוח אומר ומשפט קצר לתשובה.'; return; }
        try { await Store.put('objections', d.id || uid(), { ...o, ...v, status: 'published', publishedAt: nowISO(), createdAt: o.createdAt || nowISO() }); s.close(); toast('פורסם'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
      const del = el.querySelector('[data-del]'); if (del) del.onclick = async () => { if (await askConfirm('למחוק את התשובה?', 'מחיקה', true)) { await Store.del('objections', d.id); s.close(); } };
    }
  });
};

/* ---------- questionnaires ---------- */
const QTYPES = [['short', 'טקסט קצר'], ['long', 'טקסט ארוך'], ['number', 'מספר'], ['choice', 'בחירה'], ['file', 'קובץ מצורף']];
ACTIONS.editForm = d => {
  const f = d.id ? clone(Store.get('forms', d.id)) : { title: '', questions: [], bizId: d.global ? 'global' : activeBiz().id, version: 0 };
  let qs = f.questions.length ? f.questions : [{ id: uid(), label: '', type: 'short', required: false }];
  const draw = () => qs.map((q, i) => `<div class="card stack" data-q="${i}" style="padding:12px;gap:8px"><div class="row"><span class="small muted num">${i + 1}</span><input type="text" data-l value="${esc(q.label)}" placeholder="נוסח השאלה" style="flex:1;min-width:160px" aria-label="נוסח השאלה"></div><div class="row"><select data-t style="width:auto" aria-label="סוג">${QTYPES.map(([k, l]) => opt(k, l, q.type)).join('')}</select><label class="checkline small"><input type="checkbox" data-r ${q.required ? 'checked' : ''}> חובה</label><button type="button" class="btn sm ghost iconbtn" data-mv="-1" aria-label="למעלה">${ico('up', 15)}</button><button type="button" class="btn sm ghost iconbtn" data-mv="1" aria-label="למטה">${ico('down', 15)}</button><button type="button" class="btn sm ghost danger" data-rmq>הסרה</button></div>${q.type === 'choice' ? `<input type="text" data-o value="${esc((q.options || []).join(', '))}" placeholder="אפשרויות, מופרדות בפסיק" aria-label="אפשרויות">` : ''}</div>`).join('');
  const s = openSheet({
    title: d.id ? 'עריכת שאלון' : 'שאלון חדש', wide: true,
    body: `${fld('שם השאלון', inp('title', f.title), { req: 1 })}<p class="small muted" style="margin:0">הגשות קודמות נשארות מקושרות לנוסח שעליו ענו.</p><div class="stack" data-qs>${draw()}</div><button type="button" class="btn sm" data-addq style="align-self:flex-start">הוספת שאלה</button><div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const sync = () => $$('[data-q]', el).forEach(r => { const q = qs[r.dataset.q]; q.label = r.querySelector('[data-l]').value.trim(); q.type = r.querySelector('[data-t]').value; q.required = r.querySelector('[data-r]').checked; const o = r.querySelector('[data-o]'); if (o) q.options = o.value.split(',').map(x => x.trim()).filter(Boolean); });
      const box = el.querySelector('[data-qs]');
      box.onchange = e => { if (e.target.matches('[data-t]')) { sync(); box.innerHTML = draw(); } };
      box.onclick = e => { const r = e.target.closest('[data-q]'); if (!r) return; const i = +r.dataset.q; if (e.target.closest('[data-rmq]')) { sync(); qs.splice(i, 1); box.innerHTML = draw(); } const mv = e.target.closest('[data-mv]'); if (mv) { sync(); const j = i + Number(mv.dataset.mv); if (j >= 0 && j < qs.length) { [qs[i], qs[j]] = [qs[j], qs[i]]; box.innerHTML = draw(); } } };
      el.querySelector('[data-addq]').onclick = () => { sync(); qs.push({ id: uid(), label: '', type: 'short', required: false }); box.innerHTML = draw(); };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        sync(); const title = fv(el, 'title'); qs = qs.filter(q => q.label);
        if (!title || !qs.length) { el.querySelector('[data-err]').textContent = 'נדרשים שם ולפחות שאלה אחת.'; return; }
        if (qs.some(q => q.type === 'choice' && !(q.options || []).length)) { el.querySelector('[data-err]').textContent = 'לשאלת בחירה צריך אפשרויות.'; return; }
        try { await Store.put('forms', d.id || uid(), { ...f, title, questions: qs, version: (f.version || 0) + 1, updatedAt: nowISO() }); s.close(); toast('השאלון נשמר'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.assignForm = d => {
  const f = Store.get('forms', d.id); const b = bizOf(f.bizId);
  const s = openSheet({
    title: 'הקצאת שאלון · ' + f.title, short: true, body: `${fld('למי', `<select name="who">${bizPeople(b.id).map(p => opt(p.id, p.name + ' · ' + roleLabel(p.role))).join('')}</select>`, { req: 1, hint: bizPeople(b.id).length ? '' : 'אין עדיין אנשי צוות בעסק.' })}${fld('מועד למילוי', inp('due', dateInput(addDays(new Date(), 7).toISOString()), 'date'))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>הקצאה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const who = fv(el, 'who'); if (!who) { el.querySelector('[data-err]').textContent = 'בחרו איש צוות.'; return; }
        try { await Store.put('responses', uid(), { formId: f.id, title: f.title, bizId: b.id, assigneeId: who, due: fromDateInput(fv(el, 'due')), status: 'todo', answers: {}, createdAt: nowISO(), assignedBy: actorId() }); s.close(); toast('השאלון הוקצה'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.openResp = d => {
  const r = Store.get('responses', d.id); const c = ctx(); if (!r) return;
  const canFill = r.status !== 'submitted' && (c.admin || r.assigneeId === c.personId);
  if (!canFill) {
    const qs = r.snapshot ? r.snapshot.questions : (Store.get('forms', r.formId) || { questions: [] }).questions;
    const ans = q => { const a = (r.answers || {})[q.id]; if (q.type === 'file') return a ? filesList([a]) : '—'; return esc(a ?? '—'); };
    openSheet({ title: r.title, wide: true, body: `<div class="small muted">${esc(personName(r.assigneeId))} · ${r.status === 'submitted' ? `הוגש ${esc(fmtDT(r.submittedAt))} · נוסח גרסה ${r.snapshot ? r.snapshot.version : ''}` : 'טרם הוגש'}</div>${qs.map(q => `<div class="field"><span class="lbl">${esc(q.label)}</span><div>${ans(q)}</div></div>`).join('')}` });
    return;
  }
  const f = Store.get('forms', r.formId); if (!f) { toast('השאלון נמחק'); return; }
  const ans = clone(r.answers || {}); let timer; let saving = Promise.resolve();
  const qHTML = q => {
    const v = ans[q.id] ?? '';
    const n = `name="q_${q.id}" data-qid="${q.id}"`;
    let inner = '';
    if (q.type === 'short') inner = `<input type="text" ${n} value="${esc(v)}">`;
    else if (q.type === 'long') inner = `<textarea ${n}>${esc(v)}</textarea>`;
    else if (q.type === 'number') inner = `<input type="number" ${n} value="${esc(v)}" inputmode="decimal">`;
    else if (q.type === 'choice') inner = `<select ${n}><option value="">בחירה</option>${(q.options || []).map(o => opt(o, o, v)).join('')}</select>`;
    else inner = `<div data-fileq="${q.id}">${v ? filesList([v]) : ''}</div><div data-upq="${q.id}">${uploaderHTML()}</div>`;
    return `<div class="field"><label>${esc(q.label)}${q.required ? ' <span class="req">*</span>' : ''}</label>${inner}</div>`;
  };
  const s = openSheet({
    title: r.title, wide: true, body: `<div class="small muted" data-saved>${r.status === 'draft' ? 'טיוטה שמורה' : 'טרם התחיל'}</div>${f.questions.map(qHTML).join('')}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-submit>הגשה</button>`, onMount: el => {
      const persist = async () => { const cur = Store.get('responses', r.id); if (cur.status === 'submitted') return; await Store.put('responses', r.id, { ...cur, answers: ans, status: 'draft', updatedAt: nowISO() }); const sv = el.querySelector('[data-saved]'); if (sv) sv.textContent = 'נשמר אוטומטית · ' + new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); };
      const queue = () => { clearTimeout(timer); timer = setTimeout(() => { saving = saving.then(persist).catch(() => { const sv = el.querySelector('[data-saved]'); if (sv) sv.innerHTML = '<span class="err">השמירה האוטומטית נכשלה. התשובות עדיין כאן — נסו שוב בעוד רגע.</span>'; }); }, 700); };
      el.querySelector('.sb').addEventListener('input', e => { const t = e.target.closest('[data-qid]'); if (t) { ans[t.dataset.qid] = t.value; queue(); } });
      el.querySelector('.sb').addEventListener('change', e => { const t = e.target.closest('[data-qid]'); if (t) { ans[t.dataset.qid] = t.value; queue(); } });
      $$('[data-upq]', el).forEach(box => bindUploader(box, file => { ans[box.dataset.upq] = file; el.querySelector(`[data-fileq="${box.dataset.upq}"]`).innerHTML = filesList([file]); queue(); }, { biz: r.bizId, kind: 'resp', rec: r.id }));
      const btn = el.querySelector('[data-submit]');
      btn.onclick = guard(btn, async () => {
        clearTimeout(timer); const miss = f.questions.filter(q => q.required && !(ans[q.id] && String(ans[q.id].name || ans[q.id]).trim()));
        if (miss.length) { el.querySelector('[data-err]').textContent = 'חסרות תשובות חובה: ' + miss.map(q => q.label).join(', '); return; }
        try { await saving; const cur = Store.get('responses', r.id); await Store.put('responses', r.id, { ...cur, answers: ans, status: 'submitted', submittedAt: nowISO(), snapshot: { title: f.title, version: f.version || 1, questions: clone(f.questions) } }); s.close(); toast('השאלון הוגש'); }
        catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};

/* ---------- goals (Ron only; the database also refuses others) ---------- */
ACTIONS.editGoal = d => {
  const c = ctx(); if (!c.admin && c.role !== 'manager') return;
  const b = activeBiz(); const g = d.id ? Store.get('goals', d.id) : { bizId: b.id, month: thisMonth(b.tz), scope: 'team', metric: measuresValue(b.id) ? 'value' : 'count', source: 'system' };
  const s = openSheet({
    title: d.id ? 'עריכת יעד' : 'יעד חדש', body: `${c.admin ? fld('עסק', `<select name="bizId">${Store.all('biz').map(x => opt(x.id, x.name, g.bizId)).join('')}</select>`) : `<input type="hidden" name="bizId" value="${esc(g.bizId)}">`}${fld('חודש', inp('month', g.month, 'month'), { req: 1 })}
    <div class="field"><span class="lbl">סוג יעד</span><div class="seg" data-scope>${[['team', 'יעד עסקי'], ['rep', 'יעד אישי']].map(([k, l]) => `<button type="button" data-k="${k}" class="${g.scope === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div data-repbox class="${g.scope === 'rep' ? '' : 'hidden'}">${fld('נציג', `<select name="repId">${bizPeople(g.bizId).map(p => opt(p.id, p.name, g.repId)).join('')}</select>`)}</div>
    ${fld('מדד', `<select name="metric">${[['count', 'מספר עסקאות שנסגרו'], ['value', 'שווי העסקאות שנסגרו']].map(([k, l]) => opt(k, l, g.metric)).join('')}</select>`)}
    ${fld('ערך יעד', inp('target', g.target || '', 'number', 'min="1" inputmode="numeric"'), { req: 1 })}
    ${fld('מקור הביצוע', `<select name="source">${[['system', 'פניות במערכת'], ['external', 'CRM חיצוני (הזנה ידנית מצטברת)']].map(([k, l]) => opt(k, l, g.source)).join('')}</select>`)}
    <div data-extbox class="${g.source === 'external' ? '' : 'hidden'}">${fld('שם המקור החיצוני', inp('extSource', g.extSource, 'text', 'placeholder="למשל: Monday, Salesforce"'))}</div><div class="err" data-err></div>`,
    foot: `${d.id ? '<button class="btn" data-arch>ארכוב</button>' : ''}<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      let scope = g.scope;
      el.querySelector('[data-scope]').onclick = e => { const b2 = e.target.closest('button'); if (!b2) return; scope = b2.dataset.k; $$('[data-scope] button', el).forEach(x => x.classList.toggle('on', x === b2)); el.querySelector('[data-repbox]').classList.toggle('hidden', scope !== 'rep'); };
      el.querySelector('[name=source]').onchange = e => el.querySelector('[data-extbox]').classList.toggle('hidden', e.target.value !== 'external');
      el.querySelector('[name=bizId]').onchange = e => { el.querySelector('[name=repId]').innerHTML = bizPeople(e.target.value).map(p => opt(p.id, p.name)).join(''); };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { bizId: fv(el, 'bizId'), month: fv(el, 'month'), scope, repId: scope === 'rep' ? fv(el, 'repId') : null, metric: fv(el, 'metric'), target: Number(fv(el, 'target')), source: fv(el, 'source'), extSource: fv(el, 'extSource') };
        const err = el.querySelector('[data-err]');
        if (!/^\d{4}-\d{2}$/.test(v.month)) { err.textContent = 'בחרו חודש.'; return; }
        if (!(v.target > 0)) { err.textContent = 'ערך היעד צריך להיות מספר חיובי.'; return; }
        if (scope === 'rep' && !v.repId) { err.textContent = 'בחרו נציג.'; return; }
        const dup = Store.all('goals').find(x => x.id !== d.id && !x.archived && x.bizId === v.bizId && x.month === v.month && x.scope === v.scope && (x.repId || null) === (v.repId || null) && x.metric === v.metric);
        if (dup) { err.textContent = 'כבר קיים יעד כזה לחודש הזה. ערכו אותו במקום ליצור חדש.'; return; }
        try { await Store.put('goals', d.id || uid(), { ...g, ...v, updatedAt: nowISO(), createdAt: g.createdAt || nowISO() }); s.close(); toast('היעד נשמר'); } catch (e) { err.textContent = errText(e); }
      });
      const arch = el.querySelector('[data-arch]'); if (arch) arch.onclick = async () => { if (await askConfirm('לארכב את היעד? הוא לא יוצג יותר.', 'ארכוב')) { try { await Store.put('goals', d.id, { ...Store.get('goals', d.id), archived: true }); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } } };
    }
  });
};
ACTIONS.extGoal = d => {
  const g = Store.get('goals', d.id);
  const s = openSheet({
    title: 'עדכון ביצוע מצטבר', short: true, body: `<p class="small muted" style="margin:0">הערך החדש מחליף את הקודם. הקודם נשמר בהיסטוריה.</p>${fld('ביצוע מצטבר לחודש', inp('val', g.extValue || '', 'number', 'min="0"'), { req: 1 })}${fld('מקור', inp('src', g.extSource))}${fld('נכון לתאריך', inp('at', dateInput(nowISO()), 'date'))}${(g.extHistory || []).length ? `<details><summary class="small">היסטוריה</summary><div class="small muted">${g.extHistory.map(h => `${esc(fmtDate(h.at))}: ${esc(h.value)} (${esc(h.source || '')})`).join('<br>')}</div></details>` : ''}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>עדכון</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const val = Number(fv(el, 'val')); if (!(val >= 0) || fv(el, 'val') === '') { el.querySelector('[data-err]').textContent = 'הזינו מספר.'; return; }
        const cur = Store.get('goals', g.id); const hist = [...(cur.extHistory || [])]; if (cur.extAt) hist.push({ value: cur.extValue, source: cur.extSource, at: cur.extAt });
        try { await Store.put('goals', g.id, { ...cur, extValue: val, extSource: fv(el, 'src'), extAt: fromDateInput(fv(el, 'at')) || nowISO(), extHistory: hist }); s.close(); toast('עודכן'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};

/* ---------- improvement cycles ---------- */
const CYC_FIELDS = [['title', 'כותרת קצרה', 'text'], ['finding', 'הממצא — הבעיה שנצפתה בפועל', 'area', 1], ['evidence', 'הראיה מהשטח', 'area'], ['change', 'השינוי שהצוות יתרגל', 'area', 1], ['tool', 'הכלי שאמסור', 'text'], ['owner', 'האחראי בעסק', 'text'], ['behavior', 'ההתנהגות שתיחשב יישום', 'area', 1], ['outcome', 'התוצאה העסקית שרוצים לבדוק', 'area'], ['baseline', 'נקודת מוצא', 'text'], ['implTarget', 'יעד יישום', 'text'], ['outcomeTarget', 'יעד תוצאה', 'text'], ['window', 'חלון מדידה', 'text'], ['reviewDate', 'מועד בדיקה ראשונה', 'date'], ['outcomeDef', 'אילו הזדמנויות נכנסות לקבוצת המדידה', 'area'], ['successDef', 'מה נחשב הצלחה בתוך החלון', 'area']];
ACTIONS.editCycle = d => {
  const b = activeBiz(); const x = d.id ? Store.get('cycles', d.id) : { bizId: b.id };
  const s = openSheet({
    title: d.id ? 'עריכת מחזור שיפור' : 'פתיחת מחזור שיפור', wide: true, body: CYC_FIELDS.map(([k, l, t, req]) => fld(l, t === 'area' ? area(k, x[k], 'rows="2"') : inp(k, x[k], t), { req })).join('') + '<div class="err" data-err></div>',
    foot: `<button class="btn primary" data-save>${d.id ? 'שמירה' : 'פתיחת המחזור'}</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = {}; CYC_FIELDS.forEach(([k]) => v[k] = fv(el, k));
        if (!v.finding || !v.change || !v.behavior) { el.querySelector('[data-err]').textContent = 'נדרשים ממצא, שינוי והתנהגות שתיחשב יישום.'; return; }
        const base = v.reviewDate ? new Date(v.reviewDate + 'T12:00') : addDays(new Date(), 7);
        const checks = x.checks || [1, 2, 3, 4].map(i => ({ id: uid(), label: 'בדיקה ' + i, date: dateInput(addDays(base, (i - 1) * 7).toISOString()) }));
        const id = d.id || uid();
        try { await Store.put('cycles', id, { ...x, ...v, checks, status: x.status || 'active', createdAt: x.createdAt || nowISO(), cohorts: x.cohorts || [], repTasks: x.repTasks || [], sharedNotes: x.sharedNotes || [] }); s.close(); toast('נשמר'); if (!d.id) go('cycle-' + id); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
async function patchCycle(id, fn) { const cur = clone(Store.get('cycles', id)); fn(cur); await Store.put('cycles', id, cur); }
ACTIONS.addCheck = d => {
  const s = openSheet({
    title: 'הוספת בדיקה', short: true, body: fld('שם', inp('label', 'בדיקה ' + ((Store.get('cycles', d.id).checks || []).length + 1)), { req: 1 }) + fld('מועד', inp('date', dateInput(addDays(new Date(), 7).toISOString()), 'date')) + '<div class="err" data-err></div>', foot: `<button class="btn primary" data-save>הוספה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]'); btn.onclick = guard(btn, async () => { try { await patchCycle(d.id, c => c.checks.push({ id: uid(), label: fv(el, 'label') || 'בדיקה', date: fv(el, 'date') })); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } });
    }
  });
};
ACTIONS.addObs = d => {
  const x = Store.get('cycles', d.id); const o = d.obs ? Store.get('obs', d.obs) : { checkId: d.check, result: '' };
  const leads = Store.all('leads').filter(l => l.bizId === x.bizId).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 200);
  const R = [['yes', 'כן'], ['no', 'לא'], ['na', 'לא חל'], ['unknown', 'לא ניתן לקבוע']];
  const s = openSheet({
    title: 'תצפית מהשטח', body: `${fld('בדיקה', `<select name="checkId">${(x.checks || []).map(k => opt(k.id, k.label, o.checkId)).join('')}</select>`)}${fld('נציג', `<select name="repId">${bizPeople(x.bizId).map(p => opt(p.id, p.name, o.repId)).join('')}</select>`, { req: 1 })}
    ${fld('פנייה במערכת (לא חובה)', `<select name="leadId"><option value="">— מזהה חיצוני —</option>${leads.map(l => opt(l.id, l.name, o.leadId)).join('')}</select>`)}
    ${fld('מזהה המקרה', inp('caseId', o.caseId), { req: 1, hint: 'שיחה, הודעה או הצעה שנבדקה. אותו מקרה נספר פעם אחת בכל בדיקה.' })}
    ${fld('מה נצפה', area('observed', o.observed, 'rows="2"'))}
    <div class="field"><span class="lbl">האם ההתנהגות יושמה? <span class="req">*</span></span><div class="seg" data-res>${R.map(([k, l]) => `<button type="button" data-k="${k}" class="${o.result === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="hint">${esc(x.behavior || '')}</span></div>
    ${fld('משוב אחד לנציג', area('feedback', o.feedback, 'rows="2"'))}${fld('מועד לתרגול חוזר', inp('retrainAt', o.retrainAt, 'date'))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירת תצפית</button>`, onMount: el => {
      let res = o.result;
      el.querySelector('[data-res]').onclick = e => { const b2 = e.target.closest('button'); if (!b2) return; res = b2.dataset.k; $$('[data-res] button', el).forEach(z => z.classList.toggle('on', z === b2)); };
      el.querySelector('[name=leadId]').onchange = e => { const l = Store.get('leads', e.target.value); if (l) { el.querySelector('[name=caseId]').value = l.name; if (l.ownerId) el.querySelector('[name=repId]').value = l.ownerId; } };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { checkId: fv(el, 'checkId'), repId: fv(el, 'repId'), leadId: fv(el, 'leadId'), caseId: fv(el, 'caseId'), observed: fv(el, 'observed'), feedback: fv(el, 'feedback'), retrainAt: fv(el, 'retrainAt'), result: res };
        if (!v.caseId || !v.result || !v.repId) { el.querySelector('[data-err]').textContent = 'נדרשים נציג, מזהה מקרה ותוצאה.'; return; }
        const caseKey = hashStr((v.leadId || '') + '|' + v.caseId.trim().toLowerCase());
        const id = `${x.id}x${v.checkId}x${caseKey}`;
        try { if (d.obs && d.obs !== id) await Store.del('obs', d.obs); await Store.put('obs', id, { ...v, caseKey, cycleId: x.id, bizId: x.bizId, by: actorId(), at: nowISO() }); s.close(); toast('התצפית נשמרה'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.checkSummary = d => {
  const x = Store.get('cycles', d.id); const k = x.checks.find(z => z.id === d.check); const st = implStats(x.id, k.id);
  const s = openSheet({
    title: 'סיכום ' + k.label, body: `<div class="notice">יישום: ${st.pct === null ? 'אין מספיק נתונים' : fmtPct(st.pct) + ` מתוך ${st.n} מקרים`}</div>${fld('מועד הבדיקה', inp('date', k.date, 'date'))}${fld('החלטה', area('decision', k.decision, 'rows="2"'), { req: 1 })}${fld('משימה אחת', inp('task', k.task), { req: 1 })}<div class="grid2">${fld('אחראי', inp('taskOwner', k.taskOwner), { req: 1 })}${fld('מועד', inp('taskDue', k.taskDue, 'date'), { req: 1 })}</div><div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירת סיכום</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { date: fv(el, 'date'), decision: fv(el, 'decision'), task: fv(el, 'task'), taskOwner: fv(el, 'taskOwner'), taskDue: fv(el, 'taskDue') };
        if (!v.decision || !v.task || !v.taskOwner || !v.taskDue) { el.querySelector('[data-err]').textContent = 'כל פגישה מסתיימת בהחלטה, משימה אחת, אחראי ומועד.'; return; }
        try { await patchCycle(x.id, c => Object.assign(c.checks.find(z => z.id === k.id), v)); s.close(); toast('נשמר'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editCohort = d => {
  const x = Store.get('cycles', d.id); const k = d.k ? x.cohorts.find(z => z.id === d.k) : { windowDays: 14 };
  const s = openSheet({
    title: d.k ? 'עריכת קבוצת מדידה' : 'קבוצת מדידה חדשה', body: `${fld('שם הקבוצה', inp('name', k.name, 'text', 'placeholder="למשל: לפני השינוי"'), { req: 1 })}${fld('מקור הנתונים', inp('source', k.source, 'text', 'placeholder="המערכת / CRM / דוח ידני"'))}<div class="grid2">${fld('כניסה מתאריך', inp('entryFrom', k.entryFrom, 'date'), { req: 1 })}${fld('עד תאריך', inp('entryTo', k.entryTo, 'date'), { req: 1 })}</div>${fld('חלון החלטה לכל הזדמנות (ימים)', inp('windowDays', k.windowDays, 'number', 'min="0"'))}<div class="grid2">${fld('מספר הזדמנויות', inp('n', k.n ?? '', 'number', 'min="0"'))}${fld('מספר הצלחות', inp('success', k.success ?? '', 'number', 'min="0"'))}</div><div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { name: fv(el, 'name'), source: fv(el, 'source'), entryFrom: fv(el, 'entryFrom'), entryTo: fv(el, 'entryTo'), windowDays: Number(fv(el, 'windowDays')) || 0, n: fv(el, 'n') === '' ? null : Number(fv(el, 'n')), success: fv(el, 'success') === '' ? null : Number(fv(el, 'success')) };
        if (!v.name || !v.entryFrom || !v.entryTo) { el.querySelector('[data-err]').textContent = 'נדרשים שם ותקופת כניסה.'; return; }
        if (v.n !== null && v.success !== null && v.success > v.n) { el.querySelector('[data-err]').textContent = 'מספר ההצלחות גדול ממספר ההזדמנויות.'; return; }
        try { await patchCycle(x.id, c => { c.cohorts = c.cohorts || []; const i = c.cohorts.findIndex(z => z.id === d.k); if (i >= 0) c.cohorts[i] = { ...c.cohorts[i], ...v }; else c.cohorts.push({ id: uid(), ...v }); }); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.repTask = d => {
  const x = Store.get('cycles', d.id);
  const s = openSheet({
    title: 'משימה אישית לנציג', short: true, body: `${fld('נציג', `<select name="repId">${bizPeople(x.bizId).map(p => opt(p.id, p.name)).join('')}</select>`)}${fld('המשימה', area('text', '', 'rows="2"'), { req: 1 })}${fld('עד', inp('due', '', 'date'))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => { const v = { id: uid(), repId: fv(el, 'repId'), text: fv(el, 'text'), due: fv(el, 'due') }; if (!v.text || !v.repId) { el.querySelector('[data-err]').textContent = 'נדרשים נציג ומשימה.'; return; } try { await patchCycle(x.id, c => { c.repTasks = [...(c.repTasks || []), v]; }); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } });
    }
  });
};
ACTIONS.addNote = d => {
  const s = openSheet({
    title: 'הערת הדרכה פרטית', short: true, body: `<p class="small muted" style="margin:0">ההערה נשמרת באזור שרק אתה יכול לקרוא, עד שתבחר לשתף.</p>${fld('הערה', area('text'))}<div class="err" data-err></div>`, foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => { const t = fv(el, 'text'); if (!t) return; try { await Store.put('notes', uid(), { cycleId: d.id, text: t, at: nowISO(), shared: false }); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } });
    }
  });
};
ACTIONS.shareNote = async d => {
  const n = Store.get('notes', d.id); if (!(await askConfirm('לשתף את ההערה עם מנהל העסק והנציגים?', 'שיתוף'))) return;
  try { await patchCycle(n.cycleId, c => { c.sharedNotes = [...(c.sharedNotes || []), { text: n.text, at: nowISO() }]; }); await Store.put('notes', n.id, { ...n, shared: true }); toast('שותף'); } catch (e) { toast(errText(e)); }
};
ACTIONS.closeCycle = d => {
  const s = openSheet({
    title: 'סיום מחזור השיפור', body: `${fld('מה אומץ כנוהל', area('adopted'), { req: 1 })}${fld('מי אחראי לביקורת', inp('auditor'), { req: 1 })}${fld('מה נבדוק בהמשך', area('nextCheck'))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>סיום המחזור</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => { const v = { adopted: fv(el, 'adopted'), auditor: fv(el, 'auditor'), nextCheck: fv(el, 'nextCheck') }; if (!v.adopted || !v.auditor) { el.querySelector('[data-err]').textContent = 'נדרשים מה אומץ ומי אחראי לביקורת.'; return; } try { await patchCycle(d.id, c => Object.assign(c, v, { status: 'closed', closedAt: nowISO() })); s.close(); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } });
    }
  });
};

/* ---------- people ---------- */
const newCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
ACTIONS.editPerson = d => {
  const c = ctx(); const b = activeBiz(); const p = d.id ? Store.get('people', d.id) : { role: 'rep', services: [] };
  const svcs = Store.all('services').filter(s => s.bizId === b.id);
  const roles = c.admin ? [['rep', 'נציג מכירות'], ['manager', 'מנהל העסק']] : [['rep', 'נציג מכירות']];
  const cur = d.id ? personCode(d.id) : '';
  const s = openSheet({
    title: d.id ? 'עריכת איש צוות' : 'הוספת איש צוות', body: `${fld('שם', inp('name', p.name), { req: 1 })}${fld('תפקיד', `<select name="role" ${d.id && !c.admin ? 'disabled' : ''}>${roles.map(([k, l]) => opt(k, l, p.role)).join('')}</select>`)}<div class="grid2">${fld('טלפון עסקי', inp('phone', p.phone, 'tel'))}${fld('מייל עסקי', inp('email', p.email, 'email'))}</div>${svcs.length ? `<div class="field"><span class="lbl">שירותים שבהם מטפל/ת</span>${svcs.map(x => `<label class="checkline"><input type="checkbox" data-svc value="${x.id}" ${(p.services || []).includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div>` : ''}
    ${d.id ? `<div class="notice small spread"><span>קוד אישי: <b class="ltr" data-codeview>${esc(cur || '—')}</b></span><button type="button" class="btn sm" data-newcode>הנפקת קוד חדש</button></div><label class="checkline"><input type="checkbox" name="active" ${p.active !== false ? 'checked' : ''}> פעיל/ה (ביטול מנתק מיד את הגישה)</label>` : `<p class="small muted" style="margin:0">קוד אישי ייווצר אוטומטית בשמירה.</p>`}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      let renew = false;
      const nc = el.querySelector('[data-newcode]'); if (nc) nc.onclick = () => { renew = true; el.querySelector('[data-codeview]').textContent = 'ייווצר בשמירה'; toast('בשמירה ייווצר קוד חדש והקוד הקודם יפסיק לעבוד'); };
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const v = { name: fv(el, 'name'), role: el.querySelector('[name=role]').value, phone: fv(el, 'phone'), email: fv(el, 'email'), services: $$('[data-svc]:checked', el).map(x => x.value) };
        if (!v.name) { el.querySelector('[data-err]').textContent = 'נדרש שם.'; return; }
        if (d.id) v.active = fv(el, 'active');
        const id = d.id || uid(); const base = { ...p }; delete base.inviteCode; delete base.userId;
        try {
          await Store.put('people', id, { ...base, ...v, bizId: p.bizId || b.id, createdAt: p.createdAt || nowISO() });
          if (!d.id || renew || !cur) await putWithCode('codes', id, { bizId: p.bizId || b.id });
          s.close(); toast(d.id ? 'נשמר' : `נוסף · קוד אישי ${personCode(id)}`);
        } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.editProfile = () => {
  const c = ctx(); const p = c.person; const svcs = Store.all('services').filter(s => s.bizId === p.bizId);
  const s = openSheet({
    title: 'השלמת פרופיל', body: `${fld('שם', inp('name', p.name), { req: 1 })}<div class="grid2">${fld('טלפון עסקי', inp('phone', p.phone, 'tel'))}${fld('מייל עסקי', inp('email', p.email, 'email'))}</div>${svcs.length ? `<div class="field"><span class="lbl">שירותים שבהם אני מטפל/ת</span>${svcs.map(x => `<label class="checkline"><input type="checkbox" data-svc value="${x.id}" ${(p.services || []).includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div>` : ''}${fld('ניסיון מקצועי', area('experience', p.experience))}${fld('מיומנות שאני רוצה לשפר', area('skill', p.skill))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => { const v = { name: fv(el, 'name'), phone: fv(el, 'phone'), email: fv(el, 'email'), experience: fv(el, 'experience'), skill: fv(el, 'skill'), services: $$('[data-svc]:checked', el).map(x => x.value) }; if (!v.name) { el.querySelector('[data-err]').textContent = 'נדרש שם.'; return; } try { await Store.put('people', p.id, { ...Store.get('people', p.id), ...v }); s.close(); toast('הפרופיל עודכן'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); } });
    }
  });
};
