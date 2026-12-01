/* ================= import leads from Excel / CSV ================= */
const IMPORT_FIELDS = [
  ['name', 'שם', ['שם', 'שם מלא', 'שם לקוח', 'לקוח', 'name', 'full name', 'contact']],
  ['phone', 'טלפון', ['טלפון', 'נייד', 'מספר טלפון', 'טלפון נייד', 'phone', 'mobile', 'tel']],
  ['email', 'מייל', ['מייל', 'אימייל', 'דוא"ל', 'דואל', 'email', 'e-mail', 'mail']],
  ['source', 'מקור פנייה', ['מקור', 'מקור פנייה', 'ערוץ', 'source', 'channel']],
  ['service', 'שירות', ['שירות', 'מוצר', 'שירות מבוקש', 'service', 'product']],
  ['owner', 'נציג', ['נציג', 'אחראי', 'נציג מטפל', 'owner', 'rep', 'agent']],
  ['stage', 'סטטוס', ['סטטוס', 'שלב', 'status', 'stage']],
  ['potential', 'סכום', ['סכום', 'סכום פוטנציאלי', 'מחיר', 'amount', 'value', 'price']],
  ['created', 'תאריך כניסה', ['תאריך', 'תאריך כניסה', 'נוצר', 'created', 'date']],
  ['notes', 'הערות', ['הערות', 'הערה', 'תיאור', 'notes', 'note', 'description']]];
const normHead = s => String(s || '').trim().toLowerCase().replace(/[\s_\-:]+/g, ' ');
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('xlsx')); document.head.appendChild(s); });
}
async function readSheet(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') return parseCSV(await file.text());
  if (ext === 'xlsx' || ext === 'xls') {
    const X = await loadXLSX(); const wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', dateNF: 'yyyy-mm-dd' }).filter(r => r.some(c => String(c).trim() !== ''));
  }
  throw new Error('type');
}
function parseDateCell(v) {
  if (!v) return null; const t = String(v).trim();
  let m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/); // Israeli day/month/year
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; const d = new Date(y, +m[2] - 1, +m[1], 12); return isNaN(d) ? null : d.toISOString(); }
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3], 12); return isNaN(d) ? null : d.toISOString(); }
  return null;
}
ACTIONS.importLeads = () => {
  const c = ctx(); const b = activeBiz(); if (!b) return;
  let rows = null, head = [], map = {};
  const reps = bizPeople(b.id).filter(p => p.role === 'rep'); const pool = reps.length ? reps : bizPeople(b.id);
  const s = openSheet({
    title: 'ייבוא פניות מאקסל', wide: true,
    body: `<p class="small muted" style="margin:0">קובץ Excel (xlsx) או CSV. השורה הראשונה צריכה להיות כותרות, למשל: שם, טלפון, מייל, מקור, נציג. עד 2,000 שורות.</p>
      <label class="btn" style="align-self:flex-start;cursor:pointer">בחירת קובץ<input type="file" accept=".xlsx,.xls,.csv" class="hidden" data-impfile></label>
      <div data-impbody></div><div class="err" data-err role="alert"></div>`,
    foot: `<button class="btn primary" data-go disabled>ייבוא</button>`, onMount: (el, api) => {
      const box = el.querySelector('[data-impbody]'), goBtn = el.querySelector('[data-go]'), err = el.querySelector('[data-err]');
      const plan = () => {
        const col = k => map[k] === '' || map[k] == null ? -1 : +map[k];
        const existing = Store.all('leads').filter(l => l.bizId === b.id);
        const seenP = new Set(existing.map(l => normPhone(l.phone)).filter(Boolean)), seenE = new Set(existing.map(l => (l.email || '').toLowerCase()).filter(Boolean));
        const ok = [], dup = [], bad = [];
        rows.slice(1, 2001).forEach((r, i) => {
          const g = k => col(k) >= 0 ? String(r[col(k)] ?? '').trim() : '';
          const name = g('name'), phone = g('phone'), email = g('email').toLowerCase();
          if (!name || (!phone && !email)) { bad.push(i + 2); return; }
          const np = normPhone(phone);
          if ((np && seenP.has(np)) || (email && seenE.has(email))) { dup.push(i + 2); return; }
          if (np) seenP.add(np); if (email) seenE.add(email);
          ok.push({ name, phone, email, source: g('source'), service: g('service'), owner: g('owner'), stage: g('stage'), potential: g('potential'), created: g('created'), notes: g('notes') });
        });
        return { ok, dup, bad };
      };
      const draw = () => {
        const p = plan();
        box.innerHTML = `<div class="card stack" style="gap:10px"><b>התאמת עמודות</b><div class="grid2">${IMPORT_FIELDS.map(([k, l]) => `<div class="field"><label>${esc(l)}${k === 'name' ? ' <span class="req">*</span>' : ''}</label><select data-map="${k}"><option value="">— לא לייבא —</option>${head.map((h, i) => opt(i, h || ('עמודה ' + (i + 1)), map[k])).join('')}</select></div>`).join('')}</div>
          ${fld('פניות בלי נציג בקובץ יעברו ל', `<select data-owner><option value="rr">חלוקה בתורות בין הנציגים</option>${pool.map(x => opt(x.id, x.name)).join('')}</select>`)}</div>
          <div class="notice ${p.ok.length ? 'green' : 'amber'}"><b>${p.ok.length}</b> פניות ייובאו${p.dup.length ? ` · <b>${p.dup.length}</b> כבר קיימות ולא ייובאו שוב` : ''}${p.bad.length ? ` · <b>${p.bad.length}</b> שורות בלי שם או דרך קשר (שורות ${p.bad.slice(0, 8).join(', ')}${p.bad.length > 8 ? '…' : ''})` : ''}</div>
          ${p.ok.length ? `<div class="tablewrap"><table><thead><tr><th>שם</th><th>טלפון</th><th>מייל</th><th>נציג בקובץ</th></tr></thead><tbody>${p.ok.slice(0, 5).map(x => `<tr><td>${esc(x.name)}</td><td class="ltr">${esc(x.phone)}</td><td class="ltr">${esc(x.email)}</td><td>${esc(x.owner)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
        goBtn.disabled = !p.ok.length; goBtn.textContent = p.ok.length ? `ייבוא ${p.ok.length} פניות` : 'ייבוא';
        box.querySelectorAll('[data-map]').forEach(x => x.onchange = () => { map[x.dataset.map] = x.value; draw(); });
        if (S._impOwner) box.querySelector('[data-owner]').value = S._impOwner;
        box.querySelector('[data-owner]').onchange = e => { S._impOwner = e.target.value; };
      };
      el.querySelector('[data-impfile]').onchange = async e => {
        const f = e.target.files[0]; if (!f) return; err.textContent = ''; box.innerHTML = '<p class="muted">קורא את הקובץ…</p>';
        try {
          rows = await readSheet(f);
          if (!rows || rows.length < 2) { box.innerHTML = ''; err.textContent = 'הקובץ ריק או שאין בו שורות מתחת לכותרות.'; return; }
          head = rows[0].map(x => String(x || '').trim()); map = {};
          IMPORT_FIELDS.forEach(([k, , aliases]) => { const i = head.findIndex(h => aliases.includes(normHead(h))); map[k] = i >= 0 ? String(i) : ''; });
          if (rows.length > 2001) err.textContent = 'בקובץ יותר מ־2,000 שורות. ייובאו 2,000 הראשונות.';
          S._impOwner = 'rr'; draw();
        } catch (x) { box.innerHTML = ''; err.textContent = x && x.message === 'type' ? 'אפשר לייבא רק Excel (xlsx) או CSV.' : x && x.message === 'xlsx' ? 'לא הצלחנו לטעון את קורא האקסל. בדקו חיבור, או שמרו את הקובץ כ־CSV.' : 'לא הצלחנו לקרוא את הקובץ. נסו לשמור אותו כ־CSV.'; }
      };
      goBtn.onclick = guard(goBtn, async () => {
        const p = plan(); if (!p.ok.length) return;
        const stages = stagesOf(b); const svcs = Store.all('services').filter(x => x.bizId === b.id);
        const t = nowISO(); const end = new Date(); end.setHours(23, 59, 0, 0);
        let rr = 0; const fallback = S._impOwner || 'rr';
        const findPerson = n => { const q = n.trim().toLowerCase(); return q ? bizPeople(b.id).find(x => x.name.trim().toLowerCase() === q || x.name.trim().toLowerCase().split(' ')[0] === q) : null; };
        const docs = p.ok.map(x => {
          const st = stages.find(z => z.label === x.stage || z.key === x.stage) || stages[0];
          const owner = (findPerson(x.owner) || {}).id || (fallback === 'rr' ? pool[(rr++) % pool.length].id : fallback);
          const svc = svcs.find(z => z.name.trim() === x.service.trim());
          const open = st.kind === 'open';
          const notes = [x.notes, x.service && !svc ? 'שירות: ' + x.service : '', x.owner && !findPerson(x.owner) ? 'נציג בקובץ: ' + x.owner : ''].filter(Boolean).join(' · ');
          return { id: uid(), name: x.name, phone: x.phone, email: x.email, ownerId: owner, source: x.source, serviceId: svc ? svc.id : '', potential: Number(String(x.potential).replace(/[^\d.]/g, '')) || null, notes, bizId: b.id, stage: st.key,
            nextAction: open ? (st.key === stages[0].key ? 'מענה ראשוני' : 'חזרה ללקוח') : null, nextAt: open ? end.toISOString() : null,
            createdAt: parseDateCell(x.created) || t, updatedAt: t, updatedBy: actorId(), rev: 1, files: [], imported: true,
            history: [{ t, by: actorId(), type: 'import', text: 'יובא מקובץ' }] };
        });
        try { const n = await Store.bulkInsert('leads', docs); api.close(); toast(`יובאו ${n} פניות`); S.filters = {}; go('leads'); }
        catch (e) { err.textContent = (e && e.done ? `יובאו ${e.done} פניות, ואז ההעלאה נעצרה. ` : '') + errText(e); }
      });
    }
  });
};
