/* Anime Edit AI — actualizaciones de la app del teléfono (como en la PC).
 * Busca la versión publicada, baja la nueva y abre el instalador de Android. Se revisa sola una vez al día.
 */
'use strict';

const Upd = (() => {
  const URL_V = 'https://thepedro0515.github.io/anime-edit-ai/app/version.json';
  const U = { info: null, busy: false };
  const isApp = () => !!(APP && APP.updateApk);
  const cur = () => { try { return APP && APP.versionCode ? APP.versionCode() : 0; } catch (e) { return 0; } };
  const curName = () => { try { return APP && APP.version ? APP.version() : 'web'; } catch (e) { return 'web'; } };
  const auto = () => localStorage.getItem('aea_upd_auto') !== '0';

  function paint() {
    $('#u-cur').textContent = isApp() ? `Tienes la versión ${curName()}.` : 'La versión web se actualiza sola al abrirla.';
    const j = U.info, newer = j && j.code > cur();
    $('#u-state').textContent = !isApp() ? '' : !j ? '' : newer ? `Hay una versión nueva: ${j.version}` : '✓ Tienes la última versión.';
    $('#u-notes').textContent = newer && j.notas ? j.notas : '';
    $('#u-go').classList.toggle('hidden', !newer);
    $('#u-skip').classList.toggle('hidden', !newer);
    $('#u-banner').classList.toggle('hidden', !(newer && localStorage.getItem('aea_upd_skip') !== String(j.code)));
    if (newer) $('#u-banner-txt').textContent = `Hay una versión nueva de la app (${j.version}).`;
    $('#u-auto').checked = auto();
    $('#u-check').classList.toggle('hidden', !isApp());
  }

  async function check(manual = false) {
    if (!isApp()) { paint(); return; }
    if (manual) $('#u-state').textContent = 'Buscando…';
    try {
      const r = await fetch(URL_V + '?t=' + Date.now(), { cache: 'no-store' });
      U.info = await r.json();
      localStorage.setItem('aea_upd_t', String(Date.now()));
    } catch (e) {
      if (manual) $('#u-state').textContent = 'No pude revisar (¿hay internet?).';
      return;
    }
    paint();
  }

  function install() {
    const j = U.info; if (!j || U.busy) return;
    U.busy = true;
    const id = 'u' + Date.now().toString(36);
    $('#u-bar').classList.remove('hidden');
    $('#u-go').disabled = true;
    window.aeaUpd = (i, p) => { if (i === id) { $('#u-bar i').style.width = Math.round(p) + '%'; $('#u-state').textContent = `Bajando ${j.version}… ${Math.round(p)}%`; } };
    WAIT[id] = (st) => {
      U.busy = false; $('#u-go').disabled = false;
      if (st === 'instalando') { $('#u-state').textContent = 'Pulsa «Instalar» en la ventana de Android. Tus datos no se borran.'; return; }
      if (st === 'permiso') {
        U.needPerm = true;
        $('#u-state').textContent = 'Android pide permiso: activa «Permitir de esta fuente» para Anime Edit AI y vuelve aquí.';
        return;
      }
      $('#u-bar').classList.add('hidden');
      $('#u-state').textContent = 'No pude bajar la actualización: ' + String(st || '').replace(/^error:/, '');
    };
    $('#u-state').textContent = `Bajando ${j.version}…`;
    APP.updateApk(id, j.apk);
  }

  function init() {
    $('#go-ajustes').onclick = () => { paint(); show('ajustes'); if (isApp()) check(true); };
    $('#u-check').onclick = () => check(true);
    $('#u-go').onclick = install;
    $('#u-banner-go').onclick = () => { show('ajustes'); paint(); install(); };
    $('#u-skip').onclick = () => { if (U.info) localStorage.setItem('aea_upd_skip', String(U.info.code)); paint(); toast('No te avisaré de esta versión.'); };
    $('#u-auto').onchange = (e) => localStorage.setItem('aea_upd_auto', e.target.checked ? '1' : '0');
    (window.__resume = window.__resume || []).push(() => {
      if (U.needPerm && APP && APP.installUpdate) {  // volvió de dar el permiso: se abre el instalador
        const st = APP.installUpdate();
        if (st === 'instalando') { U.needPerm = false; $('#u-state').textContent = 'Pulsa «Instalar» en la ventana de Android.'; }
      }
    });
    paint();
    const last = +localStorage.getItem('aea_upd_t') || 0;
    if (isApp() && auto() && Date.now() - last > 20 * 3600 * 1000) setTimeout(() => check(false), 2500);
  }
  return { init, check };
})();
window.aeaResume = () => (window.__resume || []).forEach((f) => { try { f(); } catch (e) {} });
Upd.init();
