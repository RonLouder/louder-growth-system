/* ================= boot ================= */
let renderTimer;
function renderKeepFocus() {
  const a = document.activeElement; const key = a && a.closest && a.closest('#main') && (a.dataset.input || a.dataset.change);
  const sel = key && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  render();
  if (key) { const n = document.querySelector(`#main [data-input="${key}"], #main [data-change="${key}"]`); if (n) { n.focus(); if (sel && n.setSelectionRange) try { n.setSelectionRange(sel[0], sel[1]); } catch { } } }
}
(async function boot() {
  $('#app').innerHTML = '<div class="loading">טוען את Louder Growth System…</div>';
  await Store.init();
  if (Store.mode === 'remote') {
    try { await Auth.boot(); } catch (e) { console.error(e); }
  } else {
    S.isOwner = true; /* preview mode in this browser: act as the system manager */
  }
  if (S.isOwner) { try { const b = localStorage.getItem('lgs-biz'); if (b && Store.get('biz', b)) S.bizId = b; } catch { } }
  try { S.drafts = JSON.parse(sessionStorage.getItem('lgs-drafts') || '{}') || {}; } catch { S.drafts = {}; }
  Store.on(() => { clearTimeout(renderTimer); renderTimer = setTimeout(renderKeepFocus, 60); });
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  if (Store.mode === 'remote') setInterval(() => Auth.checkRevoked(), 60000);
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  window.__lgs = { Store, S, ctx, goalCalc, implStats, cohortState, render, Files, Auth, sb: () => sb };
})();
