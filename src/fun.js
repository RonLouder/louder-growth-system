/* ================= motivation: celebrations, daily mission, streak, team ranking ================= */
const HOT = ['#FFB38A', '#FF7A2F', '#E8343A', '#B0175E'];
const Fun = {
  ac: null,
  soundOn() { try { return localStorage.getItem('lgs-sound') !== 'off'; } catch { return true; } },
  setSound(on) { try { localStorage.setItem('lgs-sound', on ? 'on' : 'off'); } catch { } },
  once(key) { try { if (localStorage.getItem(key)) return false; localStorage.setItem(key, '1'); return true; } catch { return true; } },
  calm() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); },
  // browsers only allow sound after a tap, so the audio engine is woken on every tap
  unlock() {
    try {
      if (!this.ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) this.ac = new A(); }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume();
    } catch { }
  },
  tone(notes, step = 0.09, vol = 0.12) {
    if (!this.soundOn() || !this.ac) return;
    try {
      const t0 = this.ac.currentTime + 0.02;
      notes.forEach((f, i) => {
        const o = this.ac.createOscillator(), g = this.ac.createGain(); o.type = 'triangle'; o.frequency.value = f;
        const t = t0 + i * step; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + step * 2.4);
        o.connect(g); g.connect(this.ac.destination); o.start(t); o.stop(t + step * 2.6);
      });
    } catch { }
  },
  confetti(n = 140, fromTop = false) {
    if (this.calm()) return;
    const cv = document.createElement('canvas'); cv.className = 'confetti'; cv.setAttribute('aria-hidden', 'true');
    const W = cv.width = innerWidth, H = cv.height = innerHeight; document.body.appendChild(cv);
    const x = cv.getContext('2d'); const cols = [...HOT, '#0d0d0e', '#ffffff'];
    const ps = Array.from({ length: n }, () => fromTop
      ? { x: Math.random() * W, y: -20 - Math.random() * H * 0.3, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3 }
      : { x: W / 2 + (Math.random() - .5) * 80, y: H * 0.62, vx: (Math.random() - .5) * 15, vy: -9 - Math.random() * 11 });
    ps.forEach(p => { p.c = cols[(Math.random() * cols.length) | 0]; p.w = 6 + Math.random() * 6; p.h = 8 + Math.random() * 8; p.r = Math.random() * 6; p.vr = (Math.random() - .5) * .35; });
    const end = performance.now() + 2600;
    const frame = now => {
      x.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.globalAlpha = Math.max(0, Math.min(1, (end - now) / 600));
        if (p.c === '#ffffff') { x.strokeStyle = '#0d0d0e'; x.lineWidth = 1; x.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore();
      }
      if (now < end) requestAnimationFrame(frame); else cv.remove();
    };
    requestAnimationFrame(frame);
  },
  banner(text, sub = '') {
    const d = document.createElement('div'); d.className = 'cele'; d.setAttribute('role', 'status');
    d.innerHTML = `<div><span>${esc(text)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
  },
  celebrate(kind, sub = '') {
    if (kind === 'win') { this.confetti(150); this.tone([523, 659, 784, 1047, 1319], 0.085); this.banner('סגירה.', sub); }
    else if (kind === 'goal') { this.confetti(180); this.tone([392, 523, 659, 784, 1047], 0.1); this.banner('היעד הושג.', sub); }
    else if (kind === 'mission') { this.confetti(80); this.tone([659, 880, 1175], 0.08); this.banner('משימת היום הושלמה.', sub); }
    else if (kind === 'step') { this.confetti(60); this.tone([587, 784], 0.09); toast(sub); }
    else if (kind === 'team') { this.confetti(70, true); this.tone([784, 1047], 0.07, 0.07); }
  }
};
document.addEventListener('pointerdown', () => Fun.unlock(), { passive: true });

/* ---------- daily mission + streak ---------- */
const FLAME = `<svg class="flame" width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><defs><linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#B0175E"/><stop offset=".45" stop-color="#E8343A"/><stop offset="1" stop-color="#FFB38A"/></linearGradient></defs><path fill="url(#fl)" d="M7.2 0c.6 2.6-1.3 3.9-1.3 6 0 1.1.8 1.9 1.6 1.9 1.4 0 2-1.4 1.6-2.7C11 6.6 12.5 8.6 12.5 10.6A5.6 5.6 0 0 1 1.5 11.2C1.5 7.4 4.6 5 7.2 0z"/></svg>`;
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const missionTarget = bizId => Number((bizOf(bizId) || {}).dailyCalls) || 8;
function callsByDay(pid, bizId, since = null) {
  const m = {};
  for (const l of Store.all('leads')) {
    if (l.bizId !== bizId) continue;
    for (const h of l.history || []) if (h.type === 'call' && h.by === pid && h.t && (!since || new Date(h.t) >= since)) { const k = dayKey(h.t); m[k] = (m[k] || 0) + 1; }
  }
  return m;
}
// days in a row the mission was completed; Friday/Saturday never break the streak (but count when completed)
function streakOf(counts, target) {
  const d = new Date(); let n = (counts[dayKey(d)] || 0) >= target ? 1 : 0;
  for (let i = 1; i < 180; i++) {
    const x = addDays(d, -i); const ok = (counts[dayKey(x)] || 0) >= target;
    if (ok) n++; else if (x.getDay() === 5 || x.getDay() === 6) continue; else break;
  }
  return n;
}
function myMonthGoal(c) {
  const b = bizOf(c.bizId); if (!b) return null;
  return Store.all('goals').find(g => g.bizId === b.id && g.month === thisMonth(b.tz) && g.scope === 'rep' && g.repId === c.personId && !g.archived) || null;
}
// celebrate the first time the mission is done today, and each goal milestone once
function checkWins(c) {
  if (!c || !c.personId || !c.bizId) return;
  const t = missionTarget(c.bizId), done = (callsByDay(c.personId, c.bizId)[dayKey(new Date())] || 0);
  if (done >= t && Fun.once(`lgs-mission:${c.personId}:${dayKey(new Date())}`)) { setTimeout(() => Fun.celebrate('mission', `${done} עדכוני שיחה היום`), 250); return; }
  const g = myMonthGoal(c); if (!g) return;
  const p = goalCalc(g).pct; const hit = [100, 80, 50].find(x => p >= x); if (!hit) return;
  const key = `lgs-goalstep:${g.id}:${g.month}`; let seen = 0; try { seen = Number(localStorage.getItem(key)) || 0; } catch { }
  if (hit > seen) {
    try { localStorage.setItem(key, String(hit)); } catch { }
    setTimeout(() => hit === 100 ? Fun.celebrate('goal', 'יעד החודש שלך הושלם') : Fun.celebrate('step', `הגעת ל־${hit}% מהיעד החודשי שלך`), 350);
  }
}
function heroHTML(c) {
  const b = bizOf(c.bizId) || {}; const t = missionTarget(c.bizId);
  const counts = callsByDay(c.personId, c.bizId); const done = counts[dayKey(new Date())] || 0; const st = streakOf(counts, t);
  const g = myMonthGoal(c); const k = g ? goalCalc(g) : null;
  const wins = Store.all('leads').filter(l => l.bizId === c.bizId && isWon(l) && l.closedBy === c.personId && l.closedAt && monthOf(l.closedAt, b.tz) === thisMonth(b.tz)).length;
  const ring = k ? `<div class="ring" style="--p:${Math.min(100, Math.round(k.pct))}" role="img" aria-label="השגת היעד החודשי ${fmtPct(k.pct)}"><div><b class="num">${Math.round(k.pct)}%</b><span>מהיעד החודשי</span></div></div>`
    : `<div class="ring" style="--p:${wins ? 100 : 0}" role="img" aria-label="${wins} עסקאות החודש"><div><b class="num">${wins}</b><span>עסקאות החודש</span></div></div>`;
  const left = Math.max(0, t - done);
  // animate only when a number actually went up since the last time this screen was drawn
  const rp = k ? Math.min(100, Math.round(k.pct)) : (wins ? 100 : 0), bp = Math.min(100, Math.round(done / t * 100));
  const key = c.personId + ':' + dayKey(new Date()); const prev = (Fun.seen || {})[key];
  Fun.seen = { [key]: { rp, bp } };
  const grewR = prev && rp > prev.rp, grewB = prev && bp > prev.bp;
  const ringOut = ring.replace('class="ring"', `class="ring${grewR ? ' grow' : ''}"`).replace('style="--p:', `style="--p0:${prev ? prev.rp : rp};--p:`);
  return `<div class="hero">${ringOut}<div class="hero-body">
    <div class="spread"><b class="hero-t">משימת היום</b><span class="streak">${FLAME}${st ? `${st} ${st === 1 ? 'יום' : 'ימים'} ברצף` : 'רצף מתחיל היום'}</span></div>
    <div class="mission"><b class="num">${done}</b><span class="num">/${t}</span> עדכוני שיחה</div>
    <div class="meter hot ${done >= t ? 'done' : ''}"><i class="${grewB ? 'grow' : ''}" style="--w0:${prev ? prev.bp : bp}%;width:${bp}%"></i></div>
    <div class="small hero-note">${done >= t ? 'המשימה הושלמה. כל שיחה נוספת היא בונוס.' : left === t ? 'כל עדכון שיחה נספר למשימה' : `עוד ${left} ומשלימים את משימת היום`}</div>
  </div></div>`;
}

/* ---------- team ranking (manager + Ron only) ---------- */
const fmtMins = m => m == null ? '—' : m < 60 ? `${Math.round(m)} דק׳` : m < 48 * 60 ? `${(Math.round(m / 6) / 10).toLocaleString('he-IL')} שע׳` : `${Math.round(m / 1440)} ימים`;
function teamBoard(b) {
  const now = new Date(); const ws = dayStart(addDays(now, -now.getDay()));
  const leads = Store.all('leads').filter(l => l.bizId === b.id);
  const rows = bizPeople(b.id).map(p => {
    const wins = leads.filter(l => isWon(l) && l.closedBy === p.id && l.closedAt && new Date(l.closedAt) >= ws).length;
    let calls = 0; for (const l of leads) for (const h of l.history || []) if (h.type === 'call' && h.by === p.id && h.t && new Date(h.t) >= ws) calls++;
    const rt = leads.filter(l => l.ownerId === p.id && l.createdAt && new Date(l.createdAt) >= ws && !l.imported).map(l => {
      const f = (l.history || []).find(h => h.type === 'call' && h.t); return f ? (new Date(f.t) - new Date(l.createdAt)) / 60000 : null;
    }).filter(v => v != null && v >= 0).sort((a, x) => a - x);
    const resp = rt.length ? rt[Math.floor((rt.length - 1) / 2)] : null;
    return { p, wins, calls, resp };
  }).filter(r => r.p.role === 'rep' || r.wins || r.calls);
  return rows;
}
function boardHTML(b) {
  const metric = S.filters.board || 'wins'; const rows = teamBoard(b);
  if (!rows.length) return '';
  const val = r => r[metric];
  const sorted = rows.slice().sort((a, x) => metric === 'resp' ? ((a.resp ?? 1e12) - (x.resp ?? 1e12)) : (val(x) - val(a)));
  const max = Math.max(1, ...rows.map(r => metric === 'resp' ? 0 : val(r)));
  const best = metric === 'resp' ? Math.min(...rows.map(r => r.resp ?? 1e12)) : 0;
  const medal = i => `<span class="num rank${i === 0 ? ' first' : ''}">${i + 1}</span>`;
  const show = r => metric === 'resp' ? fmtMins(r.resp) : `<span class="num">${val(r)}</span>`;
  const width = r => metric === 'resp' ? (r.resp == null ? 0 : Math.max(8, Math.round(best / Math.max(r.resp, 1) * 100))) : Math.round(val(r) / max * 100);
  const has = r => metric === 'resp' ? r.resp != null : val(r) > 0;
  return `<div class="card stack board"><div class="spread"><h2>דירוג הצוות השבוע</h2><select data-change="board" style="width:auto" aria-label="לפי">${opt('wins', 'סגירות', metric)}${opt('calls', 'עדכוני שיחה', metric)}${opt('resp', 'זמן תגובה ראשונה', metric)}</select></div>
    <div class="stack" style="gap:12px">${sorted.map((r, i) => `<div class="brow${has(r) && i === 0 ? ' lead' : ''}"><span class="bmed">${has(r) ? medal(i) : '<span class="rank muted">–</span>'}</span><div class="bmain"><div class="spread"><b>${esc(r.p.name)}</b><span>${show(r)}</span></div><div class="bbar"><i style="width:${width(r)}%"></i></div></div></div>`).join('')}</div>
    <p class="small muted" style="margin:0">מתחיל מחדש בכל יום ראשון. ${metric === 'resp' ? 'זמן תגובה: מפתיחת הפנייה ועד עדכון השיחה הראשון (חציון, בלי פניות מיובאות).' : ''} רק אתה ומנהל העסק רואים את הדירוג.</p></div>`;
}
INPUTS.board = el => { S.filters.board = el.value; render(); };

/* ---------- settings ---------- */
ACTIONS.editMission = () => {
  const b = activeBiz(); if (!b) return;
  const s = openSheet({
    title: 'משימת היום לנציגים', short: true,
    body: `<p class="small muted" style="margin:0">כמה עדכוני שיחה ביום נציג צריך לעשות כדי להשלים את משימת היום. מי שמשלים כמה ימי עבודה ברצף צובר רצף.</p>${fld('עדכוני שיחה ביום', inp('n', missionTarget(b.id), 'number', 'min="1" max="100" inputmode="numeric"'))}<div class="err" data-err></div>`,
    foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
      const btn = el.querySelector('[data-save]');
      btn.onclick = guard(btn, async () => {
        const n = Math.round(Number(fv(el, 'n'))); if (!(n >= 1 && n <= 100)) { el.querySelector('[data-err]').textContent = 'מספר בין 1 ל־100.'; return; }
        try { await Store.put('biz', b.id, { ...Store.get('biz', b.id), dailyCalls: n }); s.close(); toast('המשימה עודכנה'); } catch (e) { el.querySelector('[data-err]').textContent = errText(e); }
      });
    }
  });
};
ACTIONS.scrollTo = d => { const el = document.getElementById(d.to); if (el) el.scrollIntoView({ behavior: Fun.calm() ? 'auto' : 'smooth', block: 'start' }); };
ACTIONS.toggleSound = () => { Fun.setSound(!Fun.soundOn()); toast(Fun.soundOn() ? 'צלילי חגיגה פועלים' : 'צלילי חגיגה כבויים'); render(); };
ACTIONS.testCelebrate = () => { Fun.unlock(); Fun.celebrate('win', 'ככה זה נראה כשנציג סוגר עסקה'); };

/* ---------- conversion: call updates logged vs deals closed ---------- */
// "a call" = every "עדכון שיחה" a rep saves; "a close" = a lead the rep moved to a won stage. Nothing to type twice.
function periodRange(p) {
  const now = new Date(); const t = dayStart(now);
  if (p === 'day') return [t, addDays(t, 1)];
  if (p === 'week') return [addDays(t, -t.getDay()), addDays(t, 1)];
  return [new Date(now.getFullYear(), now.getMonth(), 1), addDays(t, 1)];
}
function convStats(bizId, pid, from, to) {
  let calls = 0, closes = 0;
  for (const l of Store.all('leads')) {
    if (l.bizId !== bizId) continue;
    for (const h of l.history || []) if (h.type === 'call' && h.t && (!pid || h.by === pid)) { const d = new Date(h.t); if (d >= from && d < to) calls++; }
    if (isWon(l) && l.closedAt && (!pid || l.closedBy === pid)) { const d = new Date(l.closedAt); if (d >= from && d < to) closes++; }
  }
  return { calls, closes, pct: calls ? Math.round(closes / calls * 100) : null };
}
const PERIODS = [['day', 'היום'], ['week', 'השבוע'], ['month', 'החודש']];
const segHTML = (key, def) => { const cur = S.filters[key] || def; return `<div class="seg" role="group" aria-label="תקופה">${PERIODS.map(([k, l]) => `<button type="button" class="${cur === k ? 'on' : ''}" data-act="setPeriod" data-key="${key}" data-p="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`; };
ACTIONS.setPeriod = d => { S.filters[d.key] = d.p; render(); };
const pctTxt = v => v == null ? '—' : v + '%';
function myConvHTML(c) {
  const p = S.filters.convRep || 'day'; const [f, t] = periodRange(p); const s = convStats(c.bizId, c.personId, f, t);
  return `<div class="card conv"><div class="spread"><h2>הביצועים שלי</h2>${segHTML('convRep', 'day')}</div>
    <div class="conv-nums"><div><b class="num">${s.calls}</b><span>שיחות</span></div><div><b class="num">${s.closes}</b><span>סגירות</span></div><div class="conv-pct"><b class="num">${pctTxt(s.pct)}</b><span>אחוז המרה</span></div></div>
    <p class="small muted" style="margin:0">${s.calls ? `מתוך ${s.calls} שיחות נסגרו ${s.closes}.` : 'כל עדכון שיחה שאתם שומרים נספר כאן אוטומטית.'}</p></div>`;
}
function teamConvHTML(b) {
  const p = S.filters.convTeam || 'week'; const [f, t] = periodRange(p);
  const rows = bizPeople(b.id).map(pp => ({ p: pp, ...convStats(b.id, pp.id, f, t) })).filter(r => r.p.role === 'rep' || r.calls || r.closes)
    .sort((a, x) => ((x.pct ?? -1) - (a.pct ?? -1)) || (x.calls - a.calls));
  if (!rows.length) return '';
  const tot = convStats(b.id, null, f, t);
  const bar = v => `<span class="cbar"><i style="width:${v == null ? 0 : Math.min(100, v)}%"></i></span>`;
  return `<div class="card stack conv-team"><div class="spread"><h2>שיחות, סגירות ואחוז המרה</h2>${segHTML('convTeam', 'week')}</div>
    <div class="tablewrap flat"><table><thead><tr><th>נציג</th><th>שיחות</th><th>סגירות</th><th>המרה</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${esc(r.p.name)}</b></td><td class="num">${r.calls}</td><td class="num">${r.closes}</td><td><span class="cpct num">${pctTxt(r.pct)}</span>${bar(r.pct)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td>כל הצוות</td><td class="num">${tot.calls}</td><td class="num">${tot.closes}</td><td><span class="cpct num">${pctTxt(tot.pct)}</span></td></tr></tfoot></table></div>
    <p class="small muted" style="margin:0">שיחה = כל עדכון שיחה שנציג שמר. סגירה = פנייה שעברה לשלב "נסגר". המספרים מתעדכנים לבד, וסיכום שבועי וחודשי נשלח בהתראות.</p></div>`;
}
