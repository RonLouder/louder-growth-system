'use strict';
/* ================= utilities ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nowISO = () => new Date().toISOString();
const hashStr = s => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const ltr = v => v ? `<span class="ltr">${esc(v)}</span>` : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ADMIN_NAME = 'רון מגן';

function money(v, cur = 'ILS') {
  try { return new Intl.NumberFormat('he-IL', { style: 'currency', currency: cur || 'ILS', maximumFractionDigits: 0 }).format(v || 0); }
  catch { return (v || 0).toLocaleString('he-IL') + ' ' + (cur || ''); }
}
const moneyH = (v, cur) => `<span class="ltr num">${esc(money(v, cur))}</span>`;
function monthOf(iso, tz = 'Asia/Jerusalem') {
  const parts = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', timeZone: tz || 'Asia/Jerusalem' }).formatToParts(new Date(iso));
  const y = parts.find(p => p.type === 'year').value, m = parts.find(p => p.type === 'month').value;
  return `${y}-${m}`;
}
const thisMonth = tz => monthOf(nowISO(), tz);
const monthLabel = m => { if (!m) return ''; const [y, mo] = m.split('-').map(Number); return new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(new Date(y, mo - 1, 15)); };
const dayStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
function fmtWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso), t0 = dayStart(), dd = dayStart(d);
  const diff = Math.round((dd - t0) / 864e5);
  const hm = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `היום ${hm}`;
  if (diff === 1) return `מחר ${hm}`;
  if (diff === -1) return `אתמול ${hm}`;
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) + ' ' + hm;
}
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' }) : '';
const fmtDT = iso => iso ? new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const toLocalInput = iso => { if (!iso) return ''; const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fromLocalInput = v => v ? new Date(v).toISOString() : null;
const dateInput = iso => iso ? toLocalInput(iso).slice(0, 10) : '';
const fromDateInput = v => v ? new Date(v + 'T12:00').toISOString() : null;
function waLink(phone) { let d = String(phone || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('0')) d = '972' + d.slice(1); return 'https://wa.me/' + d; }
const normPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('972')) d = '0' + d.slice(3); return d; };
const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
const fmtPct = v => (Math.round(v * 10) / 10).toLocaleString('he-IL') + '%';

/* ================= data store ================= */
/* Server mode = Supabase (window.LGS_CONFIG). Preview mode = this browser only (no config). */
const COLS = ['biz', 'biz_codes', 'people', 'codes', 'leads', 'services', 'objections', 'forms', 'responses', 'goals', 'cycles', 'obs', 'notes', 'feedback', 'admin_meta'];
const CFG = window.LGS_CONFIG && window.LGS_CONFIG.url ? window.LGS_CONFIG : null;
let sb = null;
const Store = {
  mode: 'local', data: {}, ready: false, failNext: false, listeners: new Set(), stale: false, channel: null, poll: null,
  all(col) { return Object.values(this.data[col] || {}); },
  get(col, id) { return (this.data[col] || {})[id] || null; },
  on(fn) { this.listeners.add(fn); },
  emit() { this.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); },
  reset() { COLS.forEach(c => this.data[c] = {}); },
  async init() {
    this.reset();
    if (CFG) { this.mode = 'remote'; this.ready = true; return; }
    this.mode = 'local';
    try { const raw = localStorage.getItem('lgs-local-v1'); if (raw) { const o = JSON.parse(raw); COLS.forEach(c => this.data[c] = o[c] || {}); } } catch { }
    this.ready = true;
  },
  /* server: load everything this user is allowed to see, then keep it live */
  async loadRemote() {
    const fetchCol = async col => {
      const m = {}; let from = 0;
      for (;;) {
        const { data, error } = await sb.from(col).select('id,data').range(from, from + 999);
        if (error) throw error;
        data.forEach(r => m[r.id] = { ...r.data, id: r.id });
        if (data.length < 1000) break; from += 1000;
      }
      return m;
    };
    const res = await Promise.all(COLS.map(c => fetchCol(c).then(m => [c, m]).catch(e => { console.warn(c, e); return [c, null]; })));
    let anyFail = false;
    res.forEach(([c, m]) => { if (m) this.data[c] = m; else anyFail = true; });
    this.stale = anyFail;
  },
  async startLive() {
    await this.loadRemote();
    if (this.channel) { try { sb.removeChannel(this.channel); } catch { } }
    this.channel = sb.channel('lgs-live');
    COLS.forEach(col => this.channel.on('postgres_changes', { event: '*', schema: 'public', table: col }, p => {
      if (p.eventType === 'DELETE') { const id = p.old && p.old.id; if (id) delete this.data[col][id]; }
      else if (p.new && p.new.id) this.data[col][p.new.id] = { ...p.new.data, id: p.new.id };
      this.emit();
    }));
    this.channel.subscribe();
    clearInterval(this.poll);
    const refresh = async () => { if (document.visibilityState !== 'visible') return; try { await this.loadRemote(); this.emit(); if (typeof Notifs !== 'undefined') Notifs.refresh(); } catch { } };
    this.poll = setInterval(refresh, 45000);
    document.addEventListener('visibilitychange', refresh);
  },
  stopLive() { clearInterval(this.poll); if (this.channel) { try { sb.removeChannel(this.channel); } catch { } this.channel = null; } this.reset(); },
  persistLocal() { try { localStorage.setItem('lgs-local-v1', JSON.stringify(this.data)); } catch { } },
  async put(col, id, obj) {
    const doc = { ...obj }; delete doc.id; delete doc._v;
    if (this.failNext) { this.failNext = false; await sleep(200); throw { code: 'unavailable', message: 'simulated' }; }
    if (this.mode === 'remote') {
      const run = async () => {
        if (this.data[col][id]) {
          const { data, error } = await sb.from(col).update({ data: doc }).eq('id', id).select('id');
          if (error) throw mapErr(error);
          if (data && data.length) return;
          throw { code: 'invalid_argument', message: 'no row updated' }; /* not allowed any more, or removed */
        }
        const { error } = await sb.from(col).insert({ id, data: doc });
        if (error) throw mapErr(error);
      };
      try { await run(); } catch (e) {
        if (e.code === 'unavailable') { await sleep(500 + Math.random() * 700); await run(); }
        else { if (e.code === 'invalid_argument' || e.code === 'revoked') Auth.checkRevoked(); throw e; }
      }
      this.data[col][id] = { ...doc, id };
    } else {
      await sleep(120);
      this.data[col][id] = { ...doc, id }; this.persistLocal();
    }
    this.emit();
    return id;
  },
  /* read the newest copy, apply the change, save; if someone saved in between, start again from their version */
  async mutate(col, id, fn) {
    if (this.failNext) { this.failNext = false; await sleep(200); throw { code: 'unavailable', message: 'simulated' }; }
    if (this.mode !== 'remote') {
      const cur = this.data[col][id]; if (!cur) throw { code: 'invalid_argument' };
      const next = fn(clone(cur)); next.rev = (cur.rev || 0) + 1; await sleep(120);
      this.data[col][id] = { ...next, id }; this.persistLocal(); this.emit(); return this.data[col][id];
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: rows, error: e1 } = await sb.from(col).select('id,data').eq('id', id);
      if (e1) { const m = mapErr(e1); if (m.code === 'unavailable' && attempt < 4) { await sleep(600); continue; } throw m; }
      if (!rows || !rows.length) { Auth.checkRevoked(); throw { code: 'invalid_argument', message: 'not visible' }; }
      const cur = { ...rows[0].data, id };
      const next = fn(clone(cur)); delete next.id; delete next._v; next.rev = (cur.rev || 0) + 1;
      const { data, error } = await sb.from(col).update({ data: next }).eq('id', id).select('id');
      if (error) { const m = mapErr(error); if ((m.code === 'stale' || m.code === 'unavailable') && attempt < 4) { await sleep(150 + Math.random() * 400); continue; } if (m.code === 'invalid_argument') Auth.checkRevoked(); throw m; }
      if (!data || !data.length) { Auth.checkRevoked(); throw { code: 'invalid_argument', message: 'no row updated' }; }
      this.data[col][id] = { ...next, id }; this.emit(); return this.data[col][id];
    }
    throw { code: 'unavailable', message: 'too many retries' };
  },
  async bulkInsert(col, docs) {
    if (this.mode !== 'remote') { docs.forEach(d => { this.data[col][d.id] = { ...d }; }); this.persistLocal(); this.emit(); return docs.length; }
    let n = 0;
    for (let i = 0; i < docs.length; i += 200) {
      const chunk = docs.slice(i, i + 200).map(d => { const x = { ...d }; delete x.id; return { id: d.id, data: x }; });
      const { error } = await sb.from(col).insert(chunk);
      if (error) throw { ...mapErr(error), done: n };
      chunk.forEach(r => { this.data[col][r.id] = { ...r.data, id: r.id }; }); n += chunk.length;
    }
    this.emit(); return n;
  },
  async del(col, id) {
    if (this.mode === 'remote') { const { error } = await sb.from(col).delete().eq('id', id); if (error) throw mapErr(error); }
    delete this.data[col][id]; if (this.mode === 'local') this.persistLocal();
    this.emit();
  }
};
function mapErr(e) {
  if (!e) return { code: 'unavailable' };
  const c = String(e.code || ''), m = String(e.message || '');
  if (c === '42501' || /row-level security|permission denied/i.test(m)) return { code: 'invalid_argument', message: m };
  if (c === '23505') return { code: 'conflict', message: m };
  if (c === '40001' || /stale_write/.test(m)) return { code: 'stale', message: m };
  if (c === 'PGRST301' || /JWT/i.test(m)) return { code: 'revoked', message: m };
  if (/already_submitted/.test(m)) return { code: 'submitted', message: m };
  return { code: 'unavailable', message: m };
}
function errText(e) {
  const c = e && e.code;
  if (c === 'invalid_argument') return 'אין לכם הרשאה לשמור את השינוי הזה.';
  if (c === 'conflict') return 'הקוד או הרשומה כבר קיימים. נסו שוב.';
  if (c === 'submitted') return 'השאלון כבר הוגש ולא ניתן לשנות אותו.';
  if (c === 'quota_exceeded') return 'נגמר המקום במסד הנתונים.';
  if (c === 'revoked') return 'פג תוקף הכניסה. היכנסו מחדש.';
  if (c === 'stale') return 'מישהו אחר עדכן את אותה רשומה בדיוק עכשיו. נסו לשמור שוב.';
  return 'השמירה נכשלה, כנראה בגלל החיבור. מה שהקלדתם נשמר כאן — נסו שוב.';
}

/* ================= files ================= */
const FILE_EXT = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', webm: 'audio/webm', mp4: 'video/mp4', mov: 'video/quicktime' };
const FILE_KIND = t => /^image\//.test(t) ? 'תמונה' : /^audio\//.test(t) ? 'הקלטה' : /^video\//.test(t) ? 'וידאו' : /pdf/.test(t) ? 'PDF' : /word/.test(t) ? 'Word' : /excel|sheet|csv/.test(t) ? 'Excel' : 'קובץ';
const FILE_TYPES = new Proxy({}, { get: (_, t) => typeof t === 'string' && t.includes('/') ? FILE_KIND(t) : undefined });
const FILE_ACCEPT = Object.keys(FILE_EXT).map(e => '.' + e).join(',');
const FILE_MAX = 50 * 1024 * 1024;
const Files = {
  localUrls: {},
  async init() { },
  typeOf(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (FILE_EXT[ext]) return FILE_EXT[ext];
    return Object.values(FILE_EXT).includes(f.type) ? f.type : null;
  },
  validate(f) {
    if (!this.typeOf(f)) return 'סוג הקובץ לא נתמך. אפשר להעלות PDF, Word, Excel, תמונה, הקלטת שיחה או וידאו.';
    if (f.size > FILE_MAX) return 'הקובץ גדול מ-50MB. כווצו אותו או הוסיפו קישור במקום.';
    if (!f.size) return 'הקובץ ריק.';
    return null;
  },
  async upload(f, where) {
    const bad = this.validate(f); if (bad) throw { code: 'client', message: bad };
    const type = this.typeOf(f);
    if (Store.mode === 'remote') {
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${where.biz}/${where.kind}/${where.rec}/${uid()}.${ext}`;
      const { error } = await sb.storage.from('files').upload(path, f, { contentType: type, upsert: false });
      if (error) throw { code: /size|large/i.test(error.message) ? 'too_large' : /mime|type/i.test(error.message) ? 'unsupported_type' : /row-level|policy|403|Unauthorized/i.test(error.message) ? 'not_granted' : 'upstream', message: error.message };
      return { path, name: f.name, size: f.size, type };
    }
    const id = 'loc' + uid(); this.localUrls[id] = URL.createObjectURL(f); await sleep(300);
    return { assetId: id, name: f.name, size: f.size, type };
  },
  url(file) {
    if (!file) return '';
    if (file.link) return /^https:\/\//.test(file.link) ? file.link : '';
    if (file.path) return '#file';
    if (file.assetId && file.assetId.startsWith('loc')) return this.localUrls[file.assetId] || '';
    return '';
  },
  async open(path) {
    const w = window.open('', '_blank');
    const { data, error } = await sb.storage.from('files').createSignedUrl(path, 300);
    if (error || !data) { if (w) w.close(); toast('אין הרשאה לקובץ או שהוא לא נמצא.'); return; }
    if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
  },
  errText(e) {
    if (e && e.code === 'client') return e.message;
    return ({ too_large: 'הקובץ גדול מדי (עד 50MB).', unsupported_type: 'השרת דחה את סוג הקובץ.', not_granted: 'אין לכם הרשאה להעלות קובץ לרשומה הזאת.' })[e && e.code] || 'ההעלאה נכשלה. בדקו את החיבור ונסו שוב.';
  }
};
document.addEventListener('click', e => { const a = e.target.closest('a[data-fpath]'); if (a) { e.preventDefault(); Files.open(a.dataset.fpath); } });

/* ================= identity & roles ================= */
const S = { isOwner: false, ownPersonId: null, authed: false, bizId: null, viewAs: null, filters: {}, drafts: {}, route: 'home', sheets: [], queue: null, lastLogins: {} };
function ctx() {
  if (S.viewAs) { const p = Store.get('people', S.viewAs); if (p) return { role: p.role, personId: p.id, bizId: p.bizId, admin: false, viewing: true, person: p }; S.viewAs = null; }
  if (S.isOwner) return { role: 'admin', admin: true, bizId: S.bizId, personId: 'admin' };
  if (S.ownPersonId) { const p = Store.get('people', S.ownPersonId); if (p && p.active !== false) return { role: p.role, personId: p.id, bizId: p.bizId, admin: false, person: p }; }
  return { role: 'guest', admin: false };
}
function resolveIdentity() { }
const bizCode = id => (Store.get('biz_codes', id) || {}).code || '';
const personCode = id => (Store.get('codes', id) || {}).code || '';
const personName = id => id === 'admin' ? ADMIN_NAME : (Store.get('people', id)?.name || 'לא משויך');
const roleLabel = r => ({ admin: 'מנהל המערכת', manager: 'מנהל העסק', rep: 'נציג מכירות' })[r] || r;
const bizOf = id => Store.get('biz', id);
const activeBiz = () => { const c = ctx(); return c.bizId ? bizOf(c.bizId) : null; };
const bizPeople = bizId => Store.all('people').filter(p => p.bizId === bizId && p.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'he'));

/* ================= domain ================= */
const DEFAULT_STAGES = [
  { key: 'new', label: 'חדשה', kind: 'open' }, { key: 'contacted', label: 'נוצר קשר', kind: 'open' },
  { key: 'meeting', label: 'נקבעה פגישה', kind: 'open' }, { key: 'offer', label: 'נשלחה הצעה', kind: 'open', offer: true },
  { key: 'followup', label: 'במעקב', kind: 'open' }, { key: 'won', label: 'נסגרה עסקה', kind: 'won' }, { key: 'lost', label: 'אבדה', kind: 'lost' }];
const DEFAULT_LOSS = ['מחיר', 'בחר מתחרה', 'לא רלוונטי כרגע', 'לא חזר אלינו', 'לא מתאים לשירות', 'אחר'];
const DEFAULT_SOURCES = ['פייסבוק / אינסטגרם', 'גוגל', 'אתר', 'הפניה', 'וואטסאפ', 'טלפון נכנס', 'אחר'];
const BIZ_STATUS = { setup: ['בהקמה', 'blue'], active: ['פעיל', 'green'], paused: ['מושהה', 'amber'], ended: ['הסתיים', ''] };
const stagesOf = biz => (biz && biz.stages && biz.stages.length ? biz.stages : DEFAULT_STAGES);
const stageOf = (lead) => stagesOf(bizOf(lead.bizId)).find(s => s.key === lead.stage) || { key: lead.stage, label: lead.stage, kind: 'open' };
const isOpen = l => stageOf(l).kind === 'open';
const isWon = l => stageOf(l).kind === 'won';
const isOverdue = l => isOpen(l) && l.nextAt && new Date(l.nextAt) < new Date();
const isToday = l => isOpen(l) && l.nextAt && dayStart(new Date(l.nextAt)).getTime() === dayStart().getTime();
function leadStatusChip(l) {
  const s = stageOf(l);
  if (s.kind === 'won') return `<span class="chip green">${esc(s.label)}</span>`;
  if (s.kind === 'lost') return `<span class="chip">${esc(s.label)}</span>`;
  if (isOverdue(l)) return `<span class="chip red">באיחור · ${esc(s.label)}</span>`;
  if (isToday(l)) return `<span class="chip amber">להיום · ${esc(s.label)}</span>`;
  if (l.stage === 'new') return `<span class="chip blue">${esc(s.label)}</span>`;
  return `<span class="chip plain">${esc(s.label)}</span>`;
}
function visibleLeads() {
  const c = ctx();
  return Store.all('leads').filter(l => {
    if (c.admin) return !c.bizId || l.bizId === c.bizId;
    if (c.role === 'manager') return l.bizId === c.bizId;
    if (c.role === 'rep') return l.bizId === c.bizId && l.ownerId === c.personId;
    return false;
  });
}
function canSeeLead(l) {
  if (!l) return false; const c = ctx();
  if (c.admin) return true;
  if (c.role === 'manager') return l.bizId === c.bizId;
  if (c.role === 'rep') return l.bizId === c.bizId && l.ownerId === c.personId;
  return false;
}
function measuresValue(bizId) {
  const b = bizOf(bizId); if (b && b.measureValue) return true;
  return Store.all('goals').some(g => g.bizId === bizId && g.metric === 'value' && !g.archived);
}
function goalActual(g) {
  const b = bizOf(g.bizId) || {};
  if (g.source === 'external') return { value: Number(g.extValue) || 0, deals: [], missing: [], ext: true };
  const deals = Store.all('leads').filter(l => l.bizId === g.bizId && isWon(l) && l.closedAt && monthOf(l.closedAt, b.tz) === g.month && (g.scope === 'team' || l.closedBy === g.repId));
  if (g.metric === 'count') return { value: deals.length, deals, missing: [] };
  const missing = deals.filter(d => !(Number(d.dealAmount) > 0));
  return { value: deals.reduce((s, d) => s + (Number(d.dealAmount) || 0), 0), deals, missing };
}
function goalCalc(g) {
  const a = goalActual(g), target = Number(g.target) || 0;
  return { ...a, target, remaining: Math.max(0, target - a.value), pct: target ? a.value / target * 100 : 0 };
}
function implStats(cycleId, checkId) {
  const obs = Store.all('obs').filter(o => o.cycleId === cycleId && (!checkId || o.checkId === checkId));
  const seen = new Map(); obs.forEach(o => seen.set(o.checkId + '|' + o.caseKey, o));
  const u = [...seen.values()];
  const yes = u.filter(o => o.result === 'yes').length, no = u.filter(o => o.result === 'no').length;
  return { yes, no, na: u.filter(o => o.result === 'na').length, unk: u.filter(o => o.result === 'unknown').length, n: yes + no, pct: yes + no ? yes / (yes + no) * 100 : null };
}
function cohortState(c) {
  if (!c.entryTo) return { maturing: true };
  const end = addDays(new Date(c.entryTo + 'T23:59'), Number(c.windowDays) || 0);
  return { maturing: new Date() < end, end };
}
function nextReview(bizId) {
  const now = dayStart();
  const ds = Store.all('cycles').filter(c => c.bizId === bizId && c.status !== 'closed').flatMap(c => (c.checks || []).filter(k => !k.decision && k.date).map(k => k.date)).filter(d => new Date(d + 'T23:59') >= now).sort();
  return ds[0] || null;
}
function topServices(bizId, month) {
  const b = bizOf(bizId) || {}; const cnt = {};
  Store.all('leads').filter(l => l.bizId === bizId && isWon(l) && l.closedAt && monthOf(l.closedAt, b.tz) === month && l.serviceId).forEach(l => cnt[l.serviceId] = (cnt[l.serviceId] || 0) + 1);
  return Object.entries(cnt).map(([id, n]) => ({ s: Store.get('services', id), n })).filter(x => x.s).sort((a, b) => b.n - a.n);
}

/* ================= UI plumbing ================= */
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>', today: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M8 14l3 3 5-6"/>',
  leads: '<path d="M4 6h16M4 12h16M4 18h10"/>', obj: '<path d="M4 5h16v11H9l-5 4z"/><path d="M9 10h6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>', dash: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  phone: '<path d="M5 3h4l2 5-3 2a11 11 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2z"/>', wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.6-2-1-1 .8a4 4 0 0 1-2.2-2.2l.8-1-1-2z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>', bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/>', down: '<path d="M12 5v14M19 12l-7 7-7-7"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>', cycle: '<path d="M20 11a8 8 0 0 0-14.5-4.5M4 13a8 8 0 0 0 14.5 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
  form: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>', card: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16a3 3 0 0 1 6 0M14 10h4M14 14h3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="m9 10.5 2 2 4-4"/>', layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6z"/>', alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>', out: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'
};
const ico = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

/* Sheets: stacked panels; the main view underneath may re-render without touching them. */
function openSheet({ title, body, foot = '', wide = false, short = false, onMount, onClose, id }) {
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  scrim.innerHTML = `<div class="sheet ${wide ? 'wide' : ''} ${short ? 'short' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${id ? `data-sheet="${esc(id)}"` : ''}>
    <div class="sh"><h2>${esc(title)}</h2><button class="btn ghost iconbtn" data-close aria-label="סגירה">${ico('close')}</button></div>
    <div class="sb">${body}</div>${foot ? `<div class="sf">${foot}</div>` : ''}</div>`;
  document.body.appendChild(scrim);
  const api = { el: scrim.querySelector('.sheet'), close: () => { scrim.remove(); S.sheets = S.sheets.filter(x => x !== api); onClose && onClose(); }, setBody: h => { api.el.querySelector('.sb').innerHTML = h; } };
  scrim.addEventListener('click', e => {
    if (e.target === scrim || e.target.closest('[data-close]')) { api.close(); return; }
    const a = e.target.closest('[data-act]'); if (a && typeof ACTIONS !== 'undefined' && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](a.dataset, a, e); }
  });
  S.sheets.push(api);
  onMount && onMount(api.el, api);
  const f = api.el.querySelector('.sb input, .sb textarea, .sb select'); if (f && window.innerWidth > 760) f.focus();
  return api;
}
function askConfirm(msg, ok = 'אישור', danger = false) {
  return new Promise(res => {
    const s = openSheet({ title: 'אישור', short: true, body: `<p style="margin:0">${esc(msg)}</p>`, foot: `<button class="btn" data-no>ביטול</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button>`, onClose: () => res(false) });
    s.el.querySelector('[data-yes]').onclick = () => { res(true); s.close(); };
    s.el.querySelector('[data-no]').onclick = () => s.close();
  });
}
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); toast('הועתק'); if (btn) { const o = btn.innerHTML; btn.innerHTML = 'הועתק ✓'; setTimeout(() => btn.innerHTML = o, 1500); } }
  catch {
    openSheet({ title: 'העתקה', short: true, body: `<p class="small muted" style="margin:0">ההעתקה האוטומטית חסומה כאן. סמנו את הטקסט והעתיקו.</p><textarea readonly style="min-height:120px">${esc(text)}</textarea>`, onMount: el => { const t = el.querySelector('textarea'); t.focus(); t.select(); } });
  }
}
/* form helpers */
const fv = (root, name) => { const el = root.querySelector(`[name="${name}"]`); if (!el) return undefined; if (el.type === 'checkbox') return el.checked; return el.value.trim(); };
const opt = (v, l, sel) => `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
const fld = (label, inner, { req, hint, cls = '' } = {}) => `<div class="field ${cls}"><label>${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
const inp = (name, val = '', type = 'text', extra = '') => `<input type="${type}" name="${name}" id="f-${name}" value="${esc(val)}" ${extra}>`;
const area = (name, val = '', extra = '') => `<textarea name="${name}" id="f-${name}" ${extra}>${esc(val)}</textarea>`;
function guard(btn, fn) {
  return async (...a) => {
    if (btn.dataset.busy) return; btn.dataset.busy = '1'; btn.disabled = true; const o = btn.innerHTML; btn.innerHTML = 'שומר…';
    try { return await fn(...a); } finally { delete btn.dataset.busy; btn.disabled = false; btn.innerHTML = o; }
  };
}

/* ================= error log: every device reports unexpected errors to Ron ================= */
const Errors = {
  sent: 0,
  report(msg, stack) {
    if (Store.mode !== 'remote' || !sb || this.sent >= 10) return; this.sent++;
    try { sb.from('client_errors').insert({ msg: String(msg || '').slice(0, 500), stack: String(stack || '').slice(0, 2000), url: location.hash.slice(0, 200), ua: navigator.userAgent.slice(0, 300) }).then(() => { }, () => { }); } catch { }
  }
};
window.addEventListener('error', e => Errors.report(e.message, e.error && e.error.stack));
window.addEventListener('unhandledrejection', e => { const r = e.reason || {}; if (r && r.code && ['invalid_argument', 'stale', 'unavailable', 'conflict', 'revoked', 'client', 'submitted'].includes(r.code)) return; Errors.report(r.message || String(r), r.stack); });
