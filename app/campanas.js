/* Anime Edit AI — campañas de Clipster en el teléfono (sin PC).
 * Con tu sesión de Clipster dentro de la app se leen tus campañas con su sonido oficial, sus reglas y el pago.
 * Desde aquí: escuchar, hacer el edit en el teléfono (con tus clips) o pedirle a tu PC que lo haga todo con IA.
 */
'use strict';

const Camp = (() => {
  const C = { list: [], sel: null, audio: null, playing: null, filt: 'todas', q: '', loading: false };

  const money = (v) => (v == null || isNaN(+v)) ? '' : '$' + Math.round(+v).toLocaleString('es');
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  function fromApi(c) {  // los datos tal cual de Clipster → lo que usa la app (igual que en la PC)
    const typ = String(c.type || '').toUpperCase();
    const snd = (c.sounds || []).find((x) => /^https:\/\//.test(x.audio_url || '')) || null;
    const link = (c.sounds || []).find((x) => !x.audio_url && /youtube\.com|youtu\.be|soundcloud\.com/.test(x.sound_url || '')) || null;
    const name = (snd || link || {}).sound_name || '';
    const [song, artist] = name.includes(' - ') ? [name.slice(0, name.lastIndexOf(' - ')), name.slice(name.lastIndexOf(' - ') + 3)] : [name, ''];
    const guide = (c.guidelines || []).filter((g) => g && g.content);
    const all = guide.map((g) => g.content).join(' ');
    const m = all.match(/\bfrom\s+(\d{1,2}):(\d{2})\b/i);
    return {
      id: c.id, nombre: c.name, tipo: typ.includes('MUSIC') ? 'musica' : typ.includes('LOGO') ? 'logo' : 'otro',
      cancion: song || c.name, artista: artist, pago_1k: +c.rate_per_one_thousand_views || 0,
      presupuesto: +c.max_earnings || 0, porVideo: +c.max_earnings_per_submission || 0,
      reglas: guide.map((g) => (String(g.kind).toUpperCase() === 'DO' ? '✔ ' : '✖ ') + g.content),
      desde_s: m ? (+m[1]) * 60 + (+m[2]) : null, portada: c.thumbnail_url || '',
      lanzada: c.launched_at ? Date.parse(c.launched_at) / 1000 : 0, min_s: c.minimum_submission_duration_seconds || null,
      sonido: snd ? { url: snd.audio_url, id: snd.sound_id, nombre: snd.sound_name } : null,
      enlace: link ? link.sound_url : '', link: `https://www.clipster.com/discover?openedCampaignId=${c.id}`,
    };
  }

  function nativeClipster() {
    const id = 'c' + Math.random().toString(36).slice(2);
    return new Promise((res) => { HTTPW[id] = res; APP.clipster(id); });
  }

  async function load(force = false) {
    if (C.loading) return;
    C.loading = true;
    $('#c-state').textContent = 'Leyendo tus campañas…';
    $('#c-login').classList.add('hidden');
    try {
      let list = null, from = '';
      if (APP && APP.clipster) {
        const [code, text] = await nativeClipster();
        if (code === 200) {
          list = JSON.parse(text).map(fromApi).filter((c) => c.tipo !== 'otro');
          from = 'Clipster';
        } else if (code === 401 || /login/.test(text)) {
          $('#c-login').classList.remove('hidden');
        }
      }
      if (!list && S.pc) {
        try { list = (await api('/api/campanas')).campanas || []; from = 'tu PC'; } catch (e) {}
      }
      if (!list) {
        try { list = JSON.parse(localStorage.getItem('aea_campanas') || 'null'); from = 'la última vez'; } catch (e) {}
      }
      if (list) {
        C.list = list;
        localStorage.setItem('aea_campanas', JSON.stringify(list));
        localStorage.setItem('aea_campanas_t', String(Date.now()));
      }
      $('#c-state').textContent = C.list.length ? `${C.list.length} campañas · de ${from}` :
        (APP ? 'Conecta tu cuenta de Clipster para ver tus campañas.' : 'Conecta tu PC (o usa la app de Android) para ver campañas.');
      render();
    } catch (e) {
      $('#c-state').textContent = 'No pude leer las campañas: ' + e.message;
    } finally { C.loading = false; }
  }

  function score(c) { return (c.pago_1k || 0) * Math.log10(10 + (c.restante != null ? c.restante : c.presupuesto || 0)); }
  const isNew = (c) => Date.now() / 1000 - (c.lanzada || c.primera_vez || 0) < 48 * 3600;

  function render() {
    const q = C.q.toLowerCase();
    let cs = C.list.filter((c) => !q || `${c.nombre} ${c.cancion} ${c.artista}`.toLowerCase().includes(q));
    if (C.filt === 'oficial') cs = cs.filter((c) => c.sonido);
    if (C.filt === 'nuevas') cs = cs.filter(isNew);
    cs.sort((a, b) => score(b) - score(a));
    $('#c-list').innerHTML = cs.map((c) => `
      <div class="crow" data-id="${esc(c.id)}">
        ${c.portada ? `<img class="ccover" src="${esc(c.portada)}" loading="lazy" alt="">` : `<div class="ccover ph">${esc((c.cancion || '♪')[0])}</div>`}
        <div class="cmid"><b>${esc(c.cancion)}</b><small>${esc([c.artista, c.nombre].filter(Boolean).join(' · '))}</small>
          <div class="cchips">${c.pago_1k ? `<span class="g">$${c.pago_1k}/1.000</span>` : ''}${c.restante != null ? `<span>quedan ${money(c.restante)}</span>` : ''}${c.sonido ? '<span class="a">✓ oficial</span>' : ''}${c.desde_s ? `<span class="y">desde ${mmss(c.desde_s)}</span>` : ''}${isNew(c) ? '<span class="p">nueva</span>' : ''}</div></div>
        <button class="cplay ${C.playing === c.id ? 'on' : ''}" data-play="${esc(c.id)}">${C.playing === c.id ? '■' : '▶'}</button>
      </div>`).join('') || '<p class="small center">Nada con ese filtro.</p>';
    $$('#c-list .crow').forEach((r) => r.onclick = (e) => {
      if (e.target.closest('[data-play]')) return;
      open(C.list.find((c) => c.id === r.dataset.id));
    });
    $$('#c-list [data-play]').forEach((b) => b.onclick = () => play(C.list.find((c) => c.id === b.dataset.play)));
  }

  function play(c) {
    if (!c) return;
    if (!C.audio) { C.audio = new Audio(); C.audio.onended = () => { C.playing = null; render(); syncDetail(); }; }
    if (C.playing === c.id) { C.audio.pause(); C.playing = null; render(); syncDetail(); return; }
    if (!c.sonido) { toast(c.enlace ? 'Esta campaña usa un enlace de YouTube: ábrelo en Clipster.' : 'Esta campaña no trae sonido para escuchar.'); return; }
    C.audio.src = c.sonido.url;
    C.audio.currentTime = 0;
    C.audio.play().then(() => { C.playing = c.id; render(); syncDetail(); }).catch(() => toast('No pude reproducirla.'));
  }
  function stop() { if (C.audio) C.audio.pause(); C.playing = null; }

  function readable(t) {  // las reglas vienen EN MAYÚSCULAS
    const letters = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '');
    const up = letters.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length;
    let s = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');
    if (letters && up / letters.length > 0.6) s = s.toLowerCase().replace(/(^|[.!?]\s+|⚠️\s*)([a-záéíóúñ])/g, (m0, a, b) => a + b.toUpperCase());
    return s;
  }

  function open(c) {
    if (!c) return;
    C.sel = c;
    $('#cd-cover').innerHTML = c.portada ? `<img src="${esc(c.portada)}" alt="">` : esc((c.cancion || '♪')[0]);
    $('#cd-song').textContent = c.cancion;
    $('#cd-artist').textContent = c.artista || '';
    $('#cd-name').textContent = c.nombre;
    $('#cd-src').textContent = c.sonido ? '✓ Sonido oficial de TikTok (el de la campaña)' : c.enlace ? 'Enlace de YouTube de la campaña' : 'Sin sonido oficial';
    $('#cd-stats').innerHTML = [
      [c.pago_1k ? '$' + c.pago_1k : '—', 'por 1.000 vistas'],
      [c.restante != null ? money(c.restante) : money(c.presupuesto) || '—', c.restante != null ? 'quedan' : 'presupuesto'],
      [c.desde_s ? mmss(c.desde_s) : c.min_s ? c.min_s + ' s' : '—', c.desde_s ? 'la canción desde' : 'duración mínima'],
    ].map(([v, k]) => `<div><b>${esc(v)}</b><small>${esc(k)}</small></div>`).join('');
    $('#cd-rules').innerHTML = (c.reglas || []).map((r) => {
      const ok = !String(r).startsWith('✖');
      return `<li class="${ok ? 'ok' : 'no'}">${esc(readable(String(r).replace(/^[✔✖]\s*/, '')))}</li>`;
    }).join('') || '<li>Sin reglas escritas.</li>';
    $('#cd-pc').classList.toggle('hidden', !S.pc);
    $('#cd-pc-hint').classList.toggle('hidden', !!S.pc);
    syncDetail();
    show('campana');
  }
  function syncDetail() {
    if (!C.sel) return;
    $('#cd-play').textContent = C.playing === C.sel.id ? '■ Detener' : '▶ Escuchar';
  }

  async function officialFile(c) {  // baja el sonido oficial y lo da como archivo (para el motor del teléfono)
    if (!c.sonido) throw new Error('Esta campaña no trae sonido oficial: elige la canción a mano.');
    const name = `campana-${(c.sonido.id || c.id).toString().slice(-12)}.${/\.mp3$/i.test(c.sonido.url) ? 'mp3' : 'm4a'}`;
    let blob;
    if (APP) {
      const id = 'd' + Date.now().toString(36);
      const st = await new Promise((res) => { WAIT[id] = res; APP.download(id, c.sonido.url, name); });
      if (!st || !st.startsWith('/edits/')) throw new Error('No pude bajar el sonido de la campaña.');
      blob = await (await fetch(st)).blob();
    } else {
      blob = await (await fetch(c.sonido.url)).blob();
    }
    return new File([blob], `${c.cancion || 'campaña'}.${name.split('.').pop()}`, { type: blob.type || 'audio/mp4' });
  }

  async function editHere() {
    const c = C.sel; if (!c) return;
    stop(); render();
    toast('Bajando el sonido de la campaña…');
    try {
      const f = await officialFile(c);
      S.campaign = c;
      S.forceStart = c.desde_s || null;
      openCreate('local');
      await setSong(f);
      if (canYT()) {  // como en la PC: personaje, clips de YouTube y edit, todo solo
        toast('Listo el sonido. Elijo el personaje y bajo sus clips…', 3500);
        await autoAll();
      } else toast('Ahora elige tus clips (del personaje que te sugiere la IA) y pulsa «Crear edit».', 5000);
    } catch (e) { toast(e.message, 5000); }
  }

  async function editPC() {
    const c = C.sel; if (!c || !S.pc) return;
    stop();
    S.cancel = { v: false };
    if (APP) APP.keepAwake(true);
    $('#p-log').textContent = ''; $('.preview-wrap').classList.add('hidden'); $('#p-tip').classList.add('hidden');
    show('progreso');
    try {
      setProg(0.02, 'Tu PC está preparando la campaña…');
      let j = await api('/api/campana_auto', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campana: c.id, duracion: 20, calidad: '1080', modo: 'equilibrado', intro: true, textos: true }) });
      S.job = j.id;
      let last = '';
      while (true) {
        await new Promise((r) => setTimeout(r, 2000));
        if (S.cancel.v) { await api('/api/cancelar/' + S.job, { method: 'POST' }).catch(() => {}); throw new Error('cancelado'); }
        j = await api('/api/trabajo/' + S.job);
        const log = (j.log || []).join('\n');
        if (log !== last) { $('#p-log').textContent = log; $('#p-log').scrollTop = 1e9; last = log; }
        setProg(0.05 + 0.95 * (j.progreso || 0), (j.estado === 'trabajando' ? `Tu PC lo hace todo con IA… ${Math.round((j.progreso || 0) * 100)}%` : j.estado) + (j.etapa ? ' · ' + j.etapa : ''));
        if (j.estado === 'listo') { openResult({ url: `${S.base}${j.video}?t=${encodeURIComponent(S.token)}`, name: j.nombre, pc: true }); return; }
        if (j.estado === 'error') throw new Error(j.error || 'La PC no pudo hacer el edit');
        if (j.estado === 'cancelado') throw new Error('cancelado');
      }
    } catch (e) {
      if (String(e.message).includes('cancelado')) { show('campana'); toast('Cancelado'); return; }
      setProg(0, '❌ ' + e.message); toast(e.message, 5000);
    } finally { if (APP) APP.keepAwake(false); }
  }

  function init() {
    $('#go-camp').onclick = () => { show('campanas'); const t = +localStorage.getItem('aea_campanas_t') || 0;
      if (!C.list.length) { try { C.list = JSON.parse(localStorage.getItem('aea_campanas') || '[]'); } catch (e) {} render(); }
      if (Date.now() - t > 10 * 60 * 1000 || !C.list.length) load(); };
    $('#c-refresh').onclick = () => load(true);
    $('#c-search').oninput = (e) => { C.q = e.target.value; render(); };
    $$('#c-filt button').forEach((b) => b.onclick = () => {
      $$('#c-filt button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); C.filt = b.dataset.v; render();
    });
    $('#c-connect').onclick = () => { if (APP && APP.openWeb) APP.openWeb('https://www.clipster.com/discover', 'Inicia sesión en Clipster y pulsa «Listo»'); };
    $('#cd-play').onclick = () => play(C.sel);
    $('#cd-here').onclick = editHere;
    $('#cd-pc').onclick = editPC;
    $('#cd-back').onclick = () => show('campanas');
    $('#cd-open').onclick = () => { if (C.sel) (APP ? APP.open(C.sel.link) : window.open(C.sel.link, '_blank')); };
    (window.__resume = window.__resume || []).push(() => {
      if (($('.view.active') || {}).id === 'v-campanas' && !$('#c-login').classList.contains('hidden')) load(true);
    });
    if (!APP || !APP.clipster) $('#c-login-btn-note').textContent = 'En el navegador las campañas vienen de tu PC.';
  }
  return { init, load, stop, C };
})();
Camp.init();
