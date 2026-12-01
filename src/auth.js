/* ================= sign-in ================= */
const Auth = {
  async boot() {
    sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, storageKey: 'lgs-auth', autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setTimeout(() => this.newPasswordSheet(), 50); });
    const { data } = await sb.auth.getSession();
    if (data && data.session) await this.afterAuth();
  },
  async afterAuth() {
    const { data, error } = await sb.rpc('whoami');
    if (error || !data) { S.isOwner = false; S.ownPersonId = null; return false; }
    S.isOwner = !!data.admin; S.ownPersonId = data.personId || null;
    if (!S.isOwner && !S.ownPersonId) return false;
    await Store.startLive(); S.authed = true; S.loginNotice = '';
    if (!S.isOwner) S.bizId = data.bizId;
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
    if (!ok || !S.isOwner) { await sb.auth.signOut(); S.isOwner = false; throw 'החשבון הזה אינו מנהל המערכת.'; }
  },
  async logout() {
    try { const { data } = await sb.auth.getSession(); if (data.session && data.session.user.is_anonymous) await sb.rpc('logout'); } catch { }
    try { await sb.auth.signOut(); } catch { }
    Store.stopLive(); S.isOwner = false; S.ownPersonId = null; S.authed = false; S.viewAs = null; S.bizId = null;
    location.hash = ''; render();
  },
  async checkRevoked() {
    if (Store.mode !== 'remote' || !S.authed) return;
    try {
      const { data, error } = await sb.rpc('whoami'); if (error) return;
      if (!data || (!data.admin && !data.personId)) {
        S.sheets.slice().forEach(x => x.close());
        Store.stopLive(); S.isOwner = false; S.ownPersonId = null; S.authed = false;
        S.loginNotice = 'הכניסה שלך הסתיימה — ייתכן שהקוד הוחלף או שהגישה בוטלה. היכנסו עם הקוד העדכני.';
        render();
      }
    } catch { }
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
      try { await Auth.loginAdmin($('#lgEmail').value.trim(), $('#lgPw').value); location.hash = ''; render(); }
      catch (x) { err(typeof x === 'string' ? x : 'הכניסה נכשלה.'); btn.disabled = false; btn.textContent = 'כניסה'; }
    };
    $('#lgReset').onclick = async () => { const em = $('#lgEmail').value.trim(); if (!em) { err('הזינו את המייל ואז לחצו שוב.'); return; } try { await Auth.resetPassword(em); err(''); toast('נשלח מייל לאיפוס סיסמה'); } catch (x) { err(x); } };
  }
}
