/* ================= sign-in ================= */
const Auth = {
  async boot() {
    sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, storageKey: 'lgs-auth', autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setTimeout(() => this.newPasswordSheet(), 50); });
    const { data } = await sb.auth.getSession();
    if (data && data.session) { const ok = await this.afterAuth(); if (ok === 'mfa') { try { await this.mfaPrepare(); } catch { } } }
  },
  async afterAuth() {
    const { data, error } = await sb.rpc('heartbeat');
    if (error || !data) { S.isOwner = false; S.ownPersonId = null; return false; }
    S.mfaPending = !!data.adminMfa && !data.admin;
    if (S.mfaPending) return 'mfa';
    S.isOwner = !!data.admin; S.ownPersonId = data.personId || null;
    if (!S.isOwner && !S.ownPersonId) return false;
    await Store.startLive(); S.authed = true; S.loginNotice = '';
    if (!S.isOwner) S.bizId = data.bizId;
    if (typeof Notifs !== 'undefined') Notifs.start();
    return true;
  },
  async loginTeam(biz, code) {
    let { data } = await sb.auth.getSession(); let session = data && data.session;
    if (session && session.user && !session.user.is_anonymous) { await sb.auth.signOut(); session = null; }
    if (!session) { const r = await sb.auth.signInAnonymously(); if (r.error) throw 'לא ניתן להתחבר כרגע. בדקו את החיבור לאינטרנט ונסו שוב.'; }
    const r = await sb.rpc('login', { p_biz_code: biz, p_code: code });
    if (r.error) throw /too_many/.test(r.error.message) ? 'יותר מדי ניסיונות שגויים. נסו שוב בעוד רבע שעה.' : 'לא ניתן להתחבר כרגע. נסו שוב.';
    if (!r.data || !r.data.ok) throw 'קוד העסק או הקוד האישי שגויים.';
    if (!(await this.afterAuth())) throw 'הכניסה נכשלה. נסו שוב.';
  },
  async loginAdmin(email, pw) {
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) throw /confirm/i.test(error.message) ? 'צריך לאשר את המייל לפני הכניסה הראשונה.' : 'מייל או סיסמה שגויים.';
    const ok = await this.afterAuth();
    if (ok === 'mfa') return;
    if (!ok || !S.isOwner) { await sb.auth.signOut(); S.isOwner = false; throw 'החשבון הזה אינו מנהל המערכת.'; }
  },
  async logout() {
    try { const { data } = await sb.auth.getSession(); if (data.session && data.session.user.is_anonymous) await sb.rpc('logout'); } catch { }
    try { await sb.auth.signOut(); } catch { }
    Store.stopLive(); if (typeof Notifs !== 'undefined') Notifs.stop(); S.isOwner = false; S.ownPersonId = null; S.authed = false; S.viewAs = null; S.bizId = null; S.mfaPending = false; S.mfa = null;
    location.hash = ''; render();
  },
  async checkRevoked() {
    if (Store.mode !== 'remote' || !S.authed) return;
    try {
      const { data, error } = await sb.rpc('heartbeat'); if (error) return;
      if (!data || (!data.admin && !data.personId)) {
        S.sheets.slice().forEach(x => x.close());
        Store.stopLive(); if (typeof Notifs !== 'undefined') Notifs.stop(); S.isOwner = false; S.ownPersonId = null; S.authed = false;
        S.loginNotice = 'הכניסה שלך הסתיימה — ייתכן שהקוד הוחלף או שהגישה בוטלה. היכנסו עם הקוד העדכני.';
        render();
      }
    } catch { }
  },
  /* second step for the system manager: a 6-digit code from an authenticator app */
  async mfaPrepare() {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) throw 'לא ניתן לבדוק את אמצעי האימות כרגע. נסו שוב.';
    const all = (data && data.all) || [];
    const verified = all.find(f => f.factor_type === 'totp' && f.status === 'verified');
    if (verified) { S.mfa = { mode: 'challenge', factorId: verified.id }; return; }
    for (const f of all.filter(f => f.factor_type === 'totp' && f.status !== 'verified')) { try { await sb.auth.mfa.unenroll({ factorId: f.id }); } catch { } }
    const r = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Louder ' + new Date().toISOString().slice(0, 16) });
    if (r.error) throw 'לא ניתן להתחיל את ההגדרה כרגע. נסו שוב.';
    S.mfa = { mode: 'enroll', factorId: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret, uri: r.data.totp.uri };
  },
  async mfaVerify(code) {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: S.mfa.factorId, code: String(code).replace(/\D/g, '') });
    if (error) throw 'הקוד לא נכון או שפג תוקפו. הקלידו את הקוד שמופיע עכשיו באפליקציה.';
    const ok = await this.afterAuth();
    if (ok !== true || !S.isOwner) throw 'האימות הצליח, אבל החשבון לא קיבל הרשאות מנהל. פנו אליי.';
    S.mfa = null; S.mfaPending = false;
  },
  async resetPassword(email) {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) throw 'לא ניתן לשלוח מייל כרגע.';
  },
  newPasswordSheet() {
    const s = openSheet({
      title: 'סיסמה חדשה', short: true, body: fld('סיסמה חדשה (לפחות 10 תווים)', `<input type="password" name="pw" autocomplete="new-password">`) + '<div class="err" data-err></div>',
      foot: `<button class="btn primary" data-save>שמירה</button>`, onMount: el => {
        const btn = el.querySelector('[data-save]');
        btn.onclick = guard(btn, async () => {
          const pw = fv(el, 'pw'); if ((pw || '').length < 10) { el.querySelector('[data-err]').textContent = 'לפחות 10 תווים.'; return; }
          const { error } = await sb.auth.updateUser({ password: pw });
          if (error) { el.querySelector('[data-err]').textContent = 'השמירה נכשלה. נסו שוב.'; return; }
          s.close(); toast('הסיסמה עודכנה'); if (await this.afterAuth()) render();
        });
      }
    });
  }
};
function bindLogin() {
  $$('[data-lmode]').forEach(b => b.onclick = () => { S.loginMode = b.dataset.lmode; render(); });
  const err = t => { $('#lgErr').textContent = t; };
  const ft = $('#loginTeam');
  if (ft) {
    try { const last = localStorage.getItem('lgs-last-biz'); if (last) $('#lgBiz').value = last; } catch { }
    ft.onsubmit = async e => {
      e.preventDefault(); const btn = ft.querySelector('[type=submit]'); if (btn.disabled) return;
      const biz = $('#lgBiz').value.trim(), code = $('#lgCode').value.trim();
      if (!biz || !code) { err('הזינו קוד עסק וקוד אישי.'); return; }
      btn.disabled = true; btn.textContent = 'מתחבר…'; err('');
      try { await Auth.loginTeam(biz, code); try { localStorage.setItem('lgs-last-biz', biz.toUpperCase()); } catch { } location.hash = ''; render(); }
      catch (x) { err(typeof x === 'string' ? x : 'הכניסה נכשלה. נסו שוב.'); btn.disabled = false; btn.textContent = 'כניסה'; }
    };
  }
  const fa = $('#loginAdmin');
  if (fa) {
    fa.onsubmit = async e => {
      e.preventDefault(); const btn = fa.querySelector('[type=submit]'); if (btn.disabled) return;
      btn.disabled = true; btn.textContent = 'מתחבר…'; err('');
      try { await Auth.loginAdmin($('#lgEmail').value.trim(), $('#lgPw').value); if (S.mfaPending) await Auth.mfaPrepare(); location.hash = ''; render(); }
      catch (x) { err(typeof x === 'string' ? x : 'הכניסה נכשלה.'); btn.disabled = false; btn.textContent = 'כניסה'; }
    };
    $('#lgReset').onclick = async () => { const em = $('#lgEmail').value.trim(); if (!em) { err('הזינו את המייל ואז לחצו שוב.'); return; } try { await Auth.resetPassword(em); err(''); toast('נשלח מייל לאיפוס סיסמה'); } catch (x) { err(x); } };
  }
}

function viewMfa() {
  const m = S.mfa || {};
  return `<div class="loginwrap"><div class="card stack loginbox">
    <img src="${LOGO}" alt="LOUDER" class="loginlogo">
    <h1 class="logintitle">אימות מנהל המערכת</h1>
    ${m.mode === 'enroll' ? `<p class="small" style="margin:0"><b>הגדרה חד־פעמית.</b> פתחו בטלפון אפליקציית אימות (Google Authenticator, Microsoft Authenticator, או "סיסמאות" באייפון) וסרקו את הקוד:</p>
      <img src="${esc(m.qr)}" alt="קוד QR לאפליקציית האימות" style="width:200px;height:200px;align-self:center;background:#fff;border-radius:8px;padding:6px">
      <details><summary class="small" style="cursor:pointer">אי אפשר לסרוק? (למשל כשנכנסים מהטלפון עצמו)</summary><div class="stack small" style="margin-top:8px"><a class="btn sm" href="${esc(m.uri)}">פתיחה באפליקציית האימות</a><span>או הקלידו ידנית את המפתח:</span><code class="ltr" style="word-break:break-all">${esc(m.secret)}</code></div></details>
      <p class="small muted" style="margin:0">אחרי הסריקה יופיע באפליקציה קוד בן 6 ספרות שמתחלף כל 30 שניות.</p>`
    : m.mode === 'challenge' ? `<p class="small" style="margin:0">הקלידו את הקוד בן 6 הספרות שמופיע עכשיו באפליקציית האימות שלכם.</p>` : `<p class="small muted">טוען…</p>`}
    <form class="stack" id="mfaForm">${fld('קוד מהאפליקציה', `<input type="text" id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="codein" placeholder="000000">`)}
      <div id="mfaErr" class="err" role="alert"></div>
      <button class="btn primary" type="submit">אישור</button>
      <button class="btn ghost sm" type="button" data-logout>ביטול ויציאה</button></form>
    <p class="small muted" style="margin:0">איבדתם את הטלפון? ב־Supabase, תחת Authentication ← Users ← המשתמש שלכם, אפשר למחוק את אמצעי האימות ולהגדיר מחדש.</p>
  </div></div>`;
}
function bindMfa() {
  $$('[data-logout]').forEach(b => b.onclick = () => Auth.logout());
  if (!S.mfa) { Auth.mfaPrepare().then(render, e => { const x = $('#mfaErr'); if (x) x.textContent = typeof e === 'string' ? e : 'שגיאה. נסו שוב.'; }); }
  const f = $('#mfaForm'); if (!f) return;
  const inp = $('#mfaCode'); if (inp && window.innerWidth > 760) inp.focus();
  f.onsubmit = async e => {
    e.preventDefault(); const btn = f.querySelector('[type=submit]'); if (btn.disabled) return;
    const code = inp.value.trim(); if (!/^\d{6}$/.test(code)) { $('#mfaErr').textContent = 'הקוד צריך להיות 6 ספרות.'; return; }
    btn.disabled = true; btn.textContent = 'בודק…';
    try { await Auth.mfaVerify(code); location.hash = ''; render(); }
    catch (x) { $('#mfaErr').textContent = typeof x === 'string' ? x : 'האימות נכשל.'; btn.disabled = false; btn.textContent = 'אישור'; inp.select(); }
  };
}
