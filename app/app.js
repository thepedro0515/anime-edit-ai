/* Anime Edit AI — app del teléfono: pantallas, modo «En este teléfono» y modo «Con mi PC». */
'use strict';

const APP = window.AEA || null;  // dentro de la app de Android (puente nativo)
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const DESC = {
  agresivo: 'Corte en cada beat, sacudidas, flashes y glitch.', equilibrado: 'Golpes en el drop y transiciones variadas.',
  emocional: 'Cortes largos, cámara lenta y fundidos.', velocity: 'Rampas de velocidad: acelera y frena en cada golpe.',
  flow: 'Transiciones suaves que encadenan las escenas.', estetico: 'Luz cálida, brillo suave, grano y calma.',
  manga: 'Blanco y negro de alto contraste con impactos.', retro: 'Cinta vieja: color corrido, ruido y glitch.',
  hype: 'Destellos al ritmo, cortes a medio beat.', heatbop: 'Edit de personaje: cámara lenta, brillo y rebote.',
};

const S = {
  where: 'local', song: null, songA: null, clips: [], mode: 'heatbop', dur: 15, q: '1080', lq: 'normal', seed: 0,
  pc: null, token: null, base: '', job: null, last: null, cancel: { v: false }, audioCtx: null,
  remoteIds: null,
};

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
function show(id) {
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'v-' + id));
  window.scrollTo(0, 0);
}
function fmtMB(b) { return (b / 1e6).toFixed(b > 1e8 ? 0 : 1) + ' MB'; }

// ------------------------------------------------------------------ vista previa animada de cada modo
const PREV = [];
const PREV_P = {
  agresivo: { cut: 1, flash: .6, shake: 1, glitch: .5, rgb: .5, lines: 1 }, equilibrado: { cut: 2, flash: .35, shake: .3, pulse: .5 },
  emocional: { cut: 4, fade: 1, gray: .4, slow: 1 }, velocity: { cut: 2, ramp: 1, shake: .3, lines: 1 }, flow: { cut: 2, slide: 1 },
  estetico: { cut: 4, glow: 1, grain: 1, fade: 1 }, manga: { cut: 2, bw: 1, impact: 1, dots: 1 },
  retro: { cut: 2, scan: 1, rgb: .7, wobble: 1 }, hype: { cut: .5, flash: 1, shake: .6, lines: 1 },
  heatbop: { cut: 2, pulse: 1, glow: .9, slow: .5 }, aprendido: { cut: 1, flash: .4, pulse: .6, rgb: .3 },
};
function hsl(hex) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, s * 100, l * 100];
}
function scene(c, W, H, mode, color, k, o = {}) {
  const P = PREV_P[mode] || PREV_P.equilibrado;
  let seed = (k * 9301 + mode.length * 49297) % 233280; const R = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  let [h, s, l] = hsl(color); if (P.bw || o.gray) s = 0;
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#08070f'); g.addColorStop(1, `hsl(${h},${s}%,${12 + R() * 14}%)`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.save(); c.translate(W / 2 + (o.dx || 0), H / 2); c.scale(o.sc || 1, o.sc || 1); c.translate(-W / 2, -H / 2);
  const side = R() < .5 ? -1 : 1, vert = H > W;
  const size = Math.min(vert ? W * .9 : W * .5, H * 1.05) * (.8 + .25 * R());
  const px = W * (.5 + side * (.08 + .14 * R()));
  const mx = px - side * size * .18, my = H - size * .78, mr = size * (.42 + .2 * R());
  const rg = c.createRadialGradient(mx, my, 0, mx, my, mr * 1.9);
  rg.addColorStop(0, `hsla(${h},${s}%,${Math.min(85, l + 18)}%,.95)`); rg.addColorStop(.5, `hsla(${h},${s}%,${l}%,.6)`); rg.addColorStop(1, `hsla(${h},${s}%,${l}%,0)`);
  c.fillStyle = rg; c.fillRect(0, 0, W, H);
  if (P.lines) { c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 1; for (let i = 0; i < 8; i++) { const y = H * R(), x = W * R() * .5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + W * (.25 + .4 * R()), y); c.stroke(); } }
  // silueta con pelo en puntas
  const hr = size * .155, hy = H - size * .72;
  const sil = (col, ox, rim) => {
    c.beginPath(); const x = px + ox;
    for (let i = 0; i <= 18; i++) { const a = (195 - 210 * i / 18) * Math.PI / 180; const rr = i % 2 ? hr * 1.8 : hr * 1.08;
      const X = x + Math.cos(a) * rr, Y = hy - Math.sin(a) * rr * .95; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }
    c.lineTo(x + hr * .9, hy + hr * .2); c.lineTo(x + hr * .3, hy + hr * 1.35);
    c.bezierCurveTo(x + hr * 1.6, hy + hr * 1.35, x + size * .44, hy + hr * 1.75, x + size * .46, H + 2);
    c.lineTo(x - size * .46, H + 2);
    c.bezierCurveTo(x - size * .44, hy + hr * 1.75, x - hr * 1.6, hy + hr * 1.35, x - hr * .3, hy + hr * 1.35);
    c.lineTo(x - hr * .9, hy + hr * .2); c.closePath();
    c.fillStyle = col; c.fill(); if (rim) { c.strokeStyle = rim; c.lineWidth = 1.3; c.stroke(); }
  };
  if (o.rgb) { sil('rgba(255,45,149,.6)', -3 * o.rgb); sil('rgba(46,230,255,.6)', 3 * o.rgb); }
  sil('#05040a', 0, `hsla(${h},${s}%,${Math.min(90, l + 25)}%,.8)`);
  c.restore();
}
function drawPrev(cv, t) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, P = PREV_P[cv._mode] || PREV_P.equilibrado;
  t = t * (P.slow ? .6 : 1) + (cv._mode.length % 7) * .37;
  const beat = .5, cut = beat * P.cut, k = Math.floor(t / cut), ps = (t % cut) / cut, pb = (t % beat) / beat, hit = Math.exp(-pb * 6);
  let sc = 1 + .07 * (P.pulse || 0) * hit; if (P.ramp) sc *= 1 + .22 * ps * ps;
  const sh = (P.shake || 0) * 4 * Math.exp(-pb * 5), dx = Math.sin(t * 91) * sh + (P.wobble ? Math.sin(t * 6) * 3 : 0);
  const o = { sc, dx, gray: P.gray && k % 2 === 0, rgb: (P.rgb || 0) * hit * 1.5 };
  if (P.slide && ps > .8) { const q = (ps - .8) / .2, e = q * q * (3 - 2 * q);
    c.save(); c.translate(-W * e, 0); scene(c, W, H, cv._mode, cv._color, k, o); c.translate(W, 0); scene(c, W, H, cv._mode, cv._color, k + 1, {}); c.restore();
  } else { scene(c, W, H, cv._mode, cv._color, k, o);
    if (P.fade && ps > .7) { c.globalAlpha = (ps - .7) / .3; scene(c, W, H, cv._mode, cv._color, k + 1, {}); c.globalAlpha = 1; } }
  if (P.impact && pb < .12 && k % 2 === 0) { c.globalCompositeOperation = 'difference'; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; }
  if (P.dots) { c.fillStyle = 'rgba(255,255,255,.1)'; for (let y = 0; y < H; y += 7) for (let x = (y / 7) % 2 ? 3.5 : 0; x < W; x += 7) c.fillRect(x, y, 1.6, 1.6); }
  if (P.scan) { c.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1); }
  if (P.glitch && k % 3 === 1 && pb < .3) for (let i = 0; i < 3; i++) { c.fillStyle = i % 2 ? 'rgba(46,230,255,.45)' : 'rgba(255,45,149,.45)'; c.fillRect((Math.random() - .5) * 16, H * Math.random(), W, 3 + 6 * Math.random()); }
  if (P.grain) { c.fillStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < W * H / 160; i++) c.fillRect(W * Math.random(), H * Math.random(), 1, 1); }
  const fl = P.flash || 0; if (fl && (k % 2 === 0 || fl >= .9)) { c.fillStyle = `rgba(255,255,255,${.8 * fl * Math.exp(-pb * 9)})`; c.fillRect(0, 0, W, H); }
}
function makePrev(mode, color, w, h) {
  const cv = document.createElement('canvas'); const r = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * r); cv.height = Math.round(h * r); cv._mode = mode; cv._color = color; PREV.push(cv); return cv;
}
(function tick(ts) {
  const t = ts / 1000;
  for (const cv of PREV) { if (cv.offsetParent !== null) drawPrev(cv, t); }
  requestAnimationFrame(tick);
})(0);

// ------------------------------------------------------------------ conexión con la PC
// En la app de Android la página no habla directo con la red de la casa (Chrome lo bloquea): los GET pasan por
// /pc/… (los atiende la app) y los POST por el puente nativo.
const viaApp = () => !!(APP && !servedByPC() && S.base);
const HTTPW = {};
window.aeaHttp = (id, code, text) => { const f = HTTPW[id]; if (f) { delete HTTPW[id]; f([code, text]); } };
function nativeHttp(method, url, headers, bodyB64) {
  const id = 'h' + Math.random().toString(36).slice(2);
  return new Promise((res) => { HTTPW[id] = res; APP.http(id, method, url, JSON.stringify(headers || {}), bodyB64 || ''); });
}
function pcUrl(path) { return (viaApp() ? '/pc' : S.base) + path; }
async function api(path, opt = {}) {
  const headers = { ...(opt.headers || {}), 'X-AEA-Token': S.token };
  const method = opt.method || 'GET';
  if (viaApp() && method !== 'GET') {
    const body = opt.body ? await b64(opt.body instanceof Blob ? opt.body : new Blob([opt.body])) : '';
    const [code, text] = await nativeHttp(method, S.base + path, headers, body);
    let j = {}; try { j = JSON.parse(text || '{}'); } catch (e) {}
    if (code < 200 || code >= 300) throw new Error(j.error || ('Error ' + code));
    return j;
  }
  const r = await fetch(pcUrl(path), { ...opt, headers });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
  return j;
}
function servedByPC() { return location.port === '47240' || /trycloudflare\.com$/.test(location.hostname); }
async function detectPC() {
  const q = new URLSearchParams(location.search);
  const t = q.get('t'), pc = q.get('pc');
  if (pc) localStorage.setItem('aea_pc', pc.replace(/\/+$/, ''));
  if (t) { localStorage.setItem('aea_t', t); history.replaceState(null, '', location.pathname); }
  S.token = t || localStorage.getItem('aea_t');
  if (servedByPC()) S.base = '';
  else {
    S.base = localStorage.getItem('aea_pc') || '';
    // fuera de la app, una página https no puede hablar con http (la PC de la casa)
    if (!S.base || (!APP && location.protocol === 'https:' && S.base.startsWith('http:'))) { S.base = null; return; }
  }
  if (APP) APP.setPC(S.base || '');
  if (!S.token) return;
  try {
    const info = await api('/api/ping');
    S.pc = info;
    $('#pc-chip').textContent = '● Conectado a ' + info.pc + (info.pro ? ' · Pro' : '');
    $('#pc-chip').style.color = 'var(--gr)';
    $('#pc-sub').textContent = `Conectado a ${info.pc}. Toda la IA de tu PC: escenas épicas, frase del anime, letra, 2K…`;
    $('#pc-edits').classList.remove('hidden');
    loadEdits();
  } catch (e) {
    S.pc = null;
    if (S.base) { $('#pc-chip').textContent = 'Tu PC no responde (¿prendida y en el mismo Wi-Fi?)'; $('#pc-chip').style.color = ''; }
  }
}
function connectFromLink(text) {
  try {
    const u = new URL(String(text).trim());
    const t = u.searchParams.get('t');
    if (!t) throw new Error();
    localStorage.setItem('aea_pc', u.origin); localStorage.setItem('aea_t', t);
    toast('Conectando con tu PC…');
    detectPC().then(() => { if (S.pc) { toast('✓ Conectado a ' + S.pc.pc); $('#pc-help').classList.add('hidden'); }
                            else toast('No pude conectar: revisa que la PC esté prendida y en el mismo Wi-Fi.', 4500); });
  } catch (e) { toast('Ese enlace no es el de tu PC.'); }
}
window.aeaConnect = (base, t) => connectFromLink(base + '/?t=' + encodeURIComponent(t));
window.aeaScanned = (raw) => { if (raw) connectFromLink(raw); };
window.aeaBack = () => {
  const cur = ($('.view.active') || {}).id;
  if (cur === 'v-inicio' || !cur) return false;
  if (cur === 'v-campana') { show('campanas'); return true; }
  if (cur === 'v-ajustes') { show('inicio'); return true; }
  if (cur === 'v-campanas' && window.Camp) Camp.stop();
  if (cur === 'v-progreso') { toast('Usa «Cancelar» para detener el edit.'); return true; }
  show('inicio'); return true;
};
// ---- puente nativo: compartir / guardar el video
const WAIT = {};
window.aeaDone = (id, st) => { const f = WAIT[id]; if (f) { delete WAIT[id]; f(st); } };
function b64(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
}
async function nativeSend(r, action) {
  const id = 'x' + Date.now().toString(36);
  const done = new Promise((res) => { WAIT[id] = res; setTimeout(() => res('tiempo'), 180000); });
  if (r.blob) {
    APP.begin(id, r.name);
    const CH = 768 * 1024;
    for (let o = 0; o < r.blob.size; o += CH) APP.chunk(id, await b64(r.blob.slice(o, o + CH)));
    APP.finish(id, action);
  } else {
    toast('Bajando el video de tu PC…');
    APP.fetch(id, r.url, r.name, action);
  }
  return done;
}
async function loadEdits() {
  try {
    const j = await api('/api/edits');
    const grid = $('#edits-grid'); grid.innerHTML = '';
    j.edits.slice(0, 12).forEach((e) => {
      const b = document.createElement('button'); b.className = 'ed';
      b.innerHTML = `<img loading="lazy" src="${pcUrl('/api/miniatura?f=' + e.f + '&t=' + encodeURIComponent(S.token))}" alt=""><span>${e.fecha} · ${e.mb} MB</span>`;
      b.onclick = () => openResult({ url: `${S.base}/api/edit?f=${e.f}&t=${encodeURIComponent(S.token)}`, name: e.nombre, pc: true });
      grid.appendChild(b);
    });
    if (!j.edits.length) grid.innerHTML = '<p class="small">Todavía no hay edits en la PC.</p>';
  } catch (e) {}
}

// ------------------------------------------------------------------ pantalla crear
function modeList() {
  if (S.where === 'pc' && S.pcModes) return S.pcModes;
  return Object.entries(Motor.MODES).map(([id, m]) => ({ id, nombre: m.name, desc: DESC[id] || '', color: m.color }));
}
function renderModes() {
  const box = $('#modes'); box.innerHTML = '';
  PREV.splice(0, PREV.length, ...PREV.filter((c) => c.closest && c.closest('#hero-strip')));
  const list = modeList();
  if (!list.find((m) => m.id === S.mode)) S.mode = list[0].id;
  list.forEach((m) => {
    const b = document.createElement('button'); b.className = 'mode' + (m.id === S.mode ? ' on' : ''); b.dataset.mode = m.id;
    b.appendChild(makePrev(m.id.startsWith('aprendido') ? 'aprendido' : m.id, m.color, 150, 64));
    const t = document.createElement('b'); t.textContent = m.nombre; b.appendChild(t);
    const d = document.createElement('small'); d.textContent = m.desc; b.appendChild(d);
    b.onclick = (ev) => { S.mode = m.id; $$('.mode').forEach((x) => x.classList.remove('on')); b.classList.add('on');
      if (ev && ev.isTrusted) S.modeTouched = true; };
    box.appendChild(b);
  });
}
async function openCreate(where) {
  S.where = where;
  document.body.classList.toggle('mode-local', where === 'local');
  document.body.classList.toggle('mode-pc', where === 'pc');
  $('#crear-title').textContent = where === 'pc' ? 'Crear con mi PC' : 'Crear en el teléfono';
  $('#crear-where').textContent = where === 'pc'
    ? `Tu PC (${S.pc.pc}) hace el edit con toda la IA. Los archivos se suben por tu red.`
    : 'Todo se hace en este teléfono: no se sube nada a internet.';
  if (where === 'pc' && !S.pcModes) {
    try { S.pcModes = (await api('/api/modos')).modos; } catch (e) {}
  }
  renderModes();
  show('crear');
  check();
}
function check() {
  const ok = S.song && S.clips.length;
  $('#btn-crear').disabled = !ok;
  $('#crear-hint').textContent = ok ? (S.where === 'pc' ? 'Se suben los archivos a tu PC y empieza el edit.'
    : 'Se graba en tiempo real: tarda lo mismo que dura el edit, más el análisis.') : 'Elige la canción y al menos un clip.';
}
function segs() {
  $$('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.onclick = () => {
    sg.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on');
    const v = b.dataset.v;
    if (sg.id === 'seg-dur') S.dur = +v; if (sg.id === 'seg-q') S.q = v; if (sg.id === 'seg-lq') S.lq = v;
  }));
}
function drawWave(a) {
  const cv = $('#song-wave'); cv.classList.remove('hidden');
  const W = cv.width = cv.clientWidth * 2, H = cv.height = 120, c = cv.getContext('2d');
  c.clearRect(0, 0, W, H);
  const n = a.inten.length;
  const st = a.forceStart != null ? Math.max(0, Math.min(a.forceStart, a.duration - S.dur)) : Motor.chooseStart(a, S.dur), x0 = st / a.duration * W, x1 = (st + S.dur) / a.duration * W;
  c.fillStyle = 'rgba(255,45,149,.16)'; c.fillRect(x0, 0, x1 - x0, H);
  for (let i = 0; i < n; i++) {
    const x = a.beats[i] / a.duration * W, h = 8 + a.inten[i] * (H - 16);
    c.fillStyle = a.beats[i] >= st && a.beats[i] < st + S.dur ? '#ff2d95' : '#3d3660';
    c.fillRect(x, (H - h) / 2, Math.max(1.5, W / n * .6), h);
  }
  if (a.dropTime != null) { const x = a.dropTime / a.duration * W; c.fillStyle = '#2ee6ff'; c.fillRect(x - 1.5, 0, 3, H); }
}
$('#in-song').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  S.campaign = null; S.forceStart = null;
  await setSong(f);
};
async function showOido(a) {  // el oído: cómo suena, el modo que le queda y personajes del cerebro
  try {
    const p = Oido.analyze(a);
    S.oido = p;
    $('#oido-txt').textContent = '👂 ' + p.texto + (S.campaign && S.forceStart ? ` · la campaña pide desde ${S.forceStart}s` : '');
    const pick = $(`#modes [data-mode="${p.modoEdit}"]`);
    if (pick && !S.modeTouched) { pick.click(); toast(`Modo «${pick.querySelector('b').textContent}»: es el que mejor le queda a esta canción.`); }
    const pjs = await Oido.suggest(p);
    $('#oido-pjs').innerHTML = pjs.map((c, i) => `<button class="pj" data-i="${i}"><b>${c.nombre}</b><small>${c.obra} · ${c.vibra}</small></button>`).join('');
    $$('#oido-pjs .pj').forEach((b) => b.onclick = () => {
      const c = pjs[+b.dataset.i];
      $('#in-pj').value = c.nombre; if ($('#in-anime')) $('#in-anime').value = c.obra;
      Oido.remember(c.nombre);
      if (canYT()) { autoAll(c); return; }
      const q = (c.busquedas && c.busquedas[0]) || `${c.nombre} 4k scenepack`;
      const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
      toast(`Puse a ${c.nombre}. Abro YouTube para que bajes sus clips.`, 3500);
      setTimeout(() => (APP ? APP.open(url) : window.open(url, '_blank')), 700);
    });
    $('#oido-box').classList.remove('hidden');
  } catch (e) { $('#oido-box').classList.add('hidden'); }
}
async function setSong(f) {
  S.song = f; S.songA = null; S.remoteIds = null;
  $('#song-name').textContent = '🎵 ' + f.name; $('#song-name').parentElement.classList.add('ok');
  $('#song-info').textContent = fmtMB(f.size);
  check();
  if (S.where === 'local') {
    $('#song-info').textContent = 'Escuchando la canción…';
    try {
      S.songA = await Motor.analyzeSong(f);
      if (S.forceStart != null) S.songA.forceStart = S.forceStart;
      $('#song-info').textContent = `≈ ${Math.round(S.songA.tempo)} BPM · ${S.songA.dropTime != null ? 'drop en ' + S.songA.dropTime.toFixed(1) + ' s (línea cian)' : 'sin drop claro: uso la parte más fuerte'}`;
      drawWave(S.songA);
      showOido(S.songA);
    } catch (err) { $('#song-info').textContent = 'No pude leer esa canción en este teléfono. Prueba con MP3 o M4A.'; S.song = null; check(); }
  }
}
$('#in-clips').onchange = (e) => {
  const fs = [...e.target.files]; if (!fs.length) return;
  setClips(fs);
};
function setClips(fs) {
  S.clips = fs; S.remoteIds = null;
  $('#clips-name').textContent = `🎬 ${fs.length} clip(s) · ${fmtMB(fs.reduce((p, f) => p + f.size, 0))}`;
  $('#clips-name').parentElement.classList.add('ok');
  $('#clips-list').innerHTML = fs.slice(0, 8).map((f) => `<span>${f.name.slice(0, 22)}</span>`).join('') + (fs.length > 8 ? `<span>+${fs.length - 8}</span>` : '');
  check();
}

// ------------------------------------------------------------------ todo con IA en el teléfono
// Como en la PC: el oído elige el modo, el cerebro el personaje, yt-dlp (dentro de la app) busca y baja sus
// clips de YouTube en la mejor calidad, y el motor del teléfono hace el edit. Sin PC.
const canYT = () => !!(APP && APP.ytSearch);
const YTW = {};
window.aeaYt = (id, p) => { const f = YTW[id]; if (f) f(+p || 0); };
function ytSearch(q, n = 8) {
  const id = 's' + Math.random().toString(36).slice(2);
  return new Promise((res) => { HTTPW[id] = ([code, text]) => {
    let j = {}; try { j = JSON.parse(text || '{}'); } catch (e) {}
    res(code === 200 ? (j.entries || []) : []);
  }; APP.ytSearch(id, q, n); });
}
function ytDownload(url, name, onProg) {
  const id = 'y' + Math.random().toString(36).slice(2);
  YTW[id] = onProg || (() => {});
  return new Promise((res) => { WAIT[id] = (st) => { delete YTW[id]; res(st); }; APP.ytDownload(id, url, name, 1080); S.ytNow = id; });
}
function clipScore(e) {
  const t = `${e.title || ''}`.toLowerCase();
  let s = 0;
  if (/4k|2160|1440|1080|\bhd\b|60fps/.test(t)) s += 2;
  if (/scene ?pack|raw|clips|twixtor|no text|sin texto/.test(t)) s += 2.5;
  if (/\bamv\b|\bedit\b|tiktok|reac|lyrics|review|explained|ranking|top ?\d|meme|trailer|shorts|compilation/.test(t)) s -= 5;
  const d = +e.duration || 0;
  if (d && (d < 8 || d > 900)) s -= 10; else if (d >= 25 && d <= 420) s += 1;
  return s;
}
async function autoClips(c, howMany = 4) {
  const qs = (c.busquedas && c.busquedas.length ? c.busquedas : [`${c.nombre} 4k scenepack no text`, `${c.nombre} ${c.obra || ''} 4k twixtor`]).slice(0, 3);
  setProg(0.03, `Buscando clips de ${c.nombre} en YouTube…`, '🔎 ' + qs.join(' · '));
  const seen = new Set(), all = [];
  for (const q of qs) {
    for (const e of await ytSearch(q, 8)) {
      if (!e.id || seen.has(e.id)) continue;
      seen.add(e.id); all.push({ ...e, q, sc: clipScore(e) });
    }
  }
  const pick = all.filter((e) => e.sc > -3).sort((a, b) => b.sc - a.sc).slice(0, howMany + 2);
  if (!pick.length) throw new Error(`No encontré clips de ${c.nombre} en YouTube.`);
  const files = [];
  for (let i = 0; i < pick.length && files.length < howMany; i++) {
    const e = pick[i];
    if (S.cancel && S.cancel.v) throw new Error('cancelado');
    const base = files.length;
    setProg(0.05 + 0.4 * base / howMany, `Bajando clip ${base + 1} de ${howMany}…`, `⬇ ${String(e.title || e.id).slice(0, 70)}`);
    const st = await ytDownload(`https://www.youtube.com/watch?v=${e.id}`, `clip-${e.id}`,
      (p) => setProg(0.05 + 0.4 * (base + Math.max(0, p) / 100) / howMany, `Bajando clip ${base + 1} de ${howMany}… ${Math.round(p)}%`));
    if (!st || !st.startsWith('/edits/')) { setProg(null, null, '   ⚠ no se pudo: ' + String(st || '').replace(/^error:/, '').slice(0, 90)); continue; }
    const r = await fetch(st);
    const blob = r.ok ? await r.blob() : null;
    if (!blob || blob.size < 50 * 1024) { setProg(null, null, '   ⚠ el archivo llegó vacío, pruebo otro'); continue; }
    files.push(new File([blob], `${c.nombre} ${base + 1}.mp4`, { type: blob.type || 'video/mp4' }));
  }
  if (!files.length) throw new Error('No pude bajar ningún clip (YouTube los bloqueó o son muy largos).');
  return files;
}
async function autoAll(pjChoice) {
  if (!canYT()) { toast('Actualiza la app de Android para bajar clips solos (1.2.0).', 4500); return; }
  if (!S.song) { toast('Primero elige la canción.'); return; }
  const AC = window.AudioContext || window.webkitAudioContext;  // el audio nace del toque (lo pide Android/iPhone)
  if (!S.audioCtx) S.audioCtx = new AC();
  S.audioCtx.resume();
  S.cancel = { v: false };
  if (APP) APP.keepAwake(true);
  $('#p-log').textContent = ''; $('.preview-wrap').classList.add('hidden'); $('#p-tip').classList.remove('hidden');
  bgTip();
  show('progreso');
  try {
    if (!S.songA) { setProg(0.01, 'Escuchando la canción…'); S.songA = await Motor.analyzeSong(S.song); }
    if (S.forceStart != null) S.songA.forceStart = S.forceStart;
    const p = S.oido || Oido.analyze(S.songA);
    setProg(0.02, 'Escuché la canción', '👂 ' + p.texto);
    const c = pjChoice || (await Oido.suggest(p))[0];
    if (!c) throw new Error('No encontré un personaje para esta canción.');
    Oido.remember(c.nombre);
    $('#in-pj').value = c.nombre;
    setProg(0.03, `Personaje: ${c.nombre}`, `🧠 ${c.nombre} (${c.obra}) — ${c.vibra}`);
    const pick = $(`#modes [data-mode="${p.modoEdit}"]`);
    if (pick && !S.modeTouched) pick.click();
    const files = await autoClips(c, 4);
    setClips(files);
    setProg(0.46, 'Clips listos: hago el edit…', `🎬 ${files.length} clips de ${c.nombre}`);
    if (S.cancel.v) throw new Error('cancelado');
    S.autoRun = true;
    try { await createLocal(); } finally { S.autoRun = false; }
  } catch (e) {
    if (APP) APP.keepAwake(false);
    if (String(e.message).includes('cancelado')) { show('crear'); toast('Cancelado'); return; }
    setProg(0, '❌ ' + e.message); toast(e.message, 5000);
    notice('❌ El edit no salió', String(e.message).slice(0, 120));
  }
}

// ------------------------------------------------------------------ segundo plano (ventanita flotante)
window.aeaPip = (on) => document.body.classList.toggle('pip', !!on);
function notice(title, text) { try { if (APP && APP.notice) APP.notice(title, text); } catch (e) {} }
function bgTip() {
  $('#p-tip').textContent = canBg()
    ? '📱 Puedes salir y usar el teléfono: el edit sigue en una ventanita flotante. Solo no bloquees la pantalla ni cierres la ventanita.'
    : 'Deja la pantalla encendida y la app abierta mientras se graba.';
}
const canBg = () => { try { return !!(APP && APP.canPip && APP.canPip()); } catch (e) { return false; } };

// ------------------------------------------------------------------ crear: en el teléfono
function setProg(p, stage, line) {
  if (p != null) $('#p-bar').style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
  if (stage) $('#p-stage').textContent = stage;
  if (line) { const l = $('#p-log'); l.textContent += line + '\n'; l.scrollTop = l.scrollHeight; }
}
async function createLocal() {
  // el audio tiene que nacer del toque del usuario (iPhone)
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!S.audioCtx) S.audioCtx = new AC();
  S.audioCtx.resume();
  if (!S.autoRun) S.cancel = { v: false };
  if (!S.autoRun) $('#p-log').textContent = '';
  $('.preview-wrap').classList.remove('hidden'); $('#p-tip').classList.remove('hidden');
  bgTip();
  show('progreso');
  try {
    if (!S.songA) { setProg(0.02, 'Escuchando la canción…'); S.songA = await Motor.analyzeSong(S.song); }
    if (S.forceStart != null) S.songA.forceStart = S.forceStart;  // la campaña pide la canción desde ese segundo
    setProg(0.05, 'Mirando tus clips…', `🎵 ${Math.round(S.songA.tempo)} BPM` + (S.songA.dropTime != null ? `, drop en ${S.songA.dropTime.toFixed(1)} s` : ''));
    if (!S.clipA || S.clipA._files !== S.clips) {
      S.clipA = await Motor.analyzeClips(S.clips, (p, msg) => { if (S.cancel.v) throw new Error('cancelado'); setProg(0.05 + 0.4 * p, msg); });
      S.clipA._files = S.clips;
    }
    if (S.cancel.v) throw new Error('cancelado');
    setProg(0.46, 'Armando el plan…', `🔍 ${S.clipA.scenes.length} escenas encontradas`);
    const plan = Motor.plan(S.songA, S.clipA, S.mode, S.dur, S.seed, $('#in-pj').value);
    setProg(0.48, 'Grabando el edit…', `🎬 ${plan.shots.length} cortes · modo ${Motor.MODES[S.mode].name}`);
    if (APP) APP.keepAwake(true);
    let out = null;
    for (let intento = 0; intento < 4; intento++) {
      // la grabación es en tiempo real: si la pantalla se apaga a la mitad, el video saldría congelado,
      // así que se corta y se vuelve a grabar desde el principio cuando la pantalla vuelve
      const st = { hidden: false };
      const onVis = () => { if (document.hidden) st.hidden = true; };
      document.addEventListener('visibilitychange', onVis);
      const cancel = { get v() { return S.cancel.v || st.hidden; } };
      try {
        out = await Motor.render(S.songA, plan, S.clips, {
          canvas: $('#render-canvas'), audioCtx: S.audioCtx, quality: S.lq, cancel,
          onProgress: (p) => setProg(0.48 + 0.52 * p, `Grabando el edit… ${Math.round(p * 100)}%`),
        });
      } finally { document.removeEventListener('visibilitychange', onVis); }
      if (S.cancel.v || !st.hidden) break;
      out = null;
      setProg(0.48, 'Grabando el edit…', '📴 Se apagó la pantalla a mitad de la grabación: vuelvo a grabar desde el principio');
      while (document.hidden) await new Promise((r) => setTimeout(r, 500));
    }
    if (!out) throw new Error('cancelado');
    const name = `AnimeEdit-${Motor.MODES[S.mode].name.replace(/[^\w]+/g, '')}-${Date.now() % 1e6}.${out.ext}`;
    openResult({ blob: out.blob, name, mime: out.mime });
    notice('✅ Tu edit está listo', 'Toca para verlo y subirlo.');
  } catch (e) {
    if (String(e.message).includes('cancelado')) { show('crear'); toast('Cancelado'); return; }
    setProg(0, '❌ ' + e.message); toast(e.message, 5000);
    notice('❌ El edit no salió', String(e.message).slice(0, 120));
  } finally { if (APP) APP.keepAwake(false); }
}

// ------------------------------------------------------------------ crear: con la PC
async function upload(file, onP) {
  const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const CH = (viaApp() ? 2 : 8) * 1024 * 1024, total = Math.max(1, Math.ceil(file.size / CH));
  for (let k = 0; k < total; k++) {
    const part = file.slice(k * CH, Math.min(file.size, (k + 1) * CH));
    let ok = false, err = null;
    for (let tr = 0; tr < 4 && !ok; tr++) {
      try {
        await api(`/api/subir?id=${id}&nombre=${encodeURIComponent(file.name)}&parte=${k}&total=${total}`,
          { method: 'POST', body: part, headers: { 'Content-Type': 'application/octet-stream' } });
        ok = true;
      } catch (e) { err = e; await new Promise((r) => setTimeout(r, 1200 * (tr + 1))); }
      if (S.cancel.v) throw new Error('cancelado');
    }
    if (!ok) throw err || new Error('No pude subir ' + file.name);
    onP((k + 1) / total);
  }
  return id;
}
async function createPC(again = false) {
  S.cancel = { v: false };
  if (APP) APP.keepAwake(true);
  $('#p-log').textContent = ''; $('.preview-wrap').classList.add('hidden'); $('#p-tip').classList.add('hidden');
  show('progreso');
  try {
    if (!S.remoteIds) {
      const files = [S.song, ...S.clips];
      const tot = files.reduce((p, f) => p + f.size, 0); let done = 0;
      const ids = [];
      for (const f of files) {
        const before = done;
        ids.push(await upload(f, (p) => setProg(0.3 * (before + p * f.size) / tot, `Subiendo a tu PC… ${fmtMB(before + p * f.size)} de ${fmtMB(tot)}`)));
        done += f.size;
      }
      S.remoteIds = { song: ids[0], clips: ids.slice(1) };
    }
    const body = {
      cancion: S.remoteIds.song, cancion_nombre: S.song.name, clips: S.remoteIds.clips, modo: S.mode, duracion: S.dur,
      calidad: S.q, formato: '9:16', personaje: $('#in-pj').value.trim(), anime: $('#in-anime').value.trim(),
      intro: $('#tg-intro').checked, letra: $('#tg-letra').checked, letra_pos: 'sigue', frase_anime: $('#tg-voz').checked,
      variacion: S.seed, efectos: 100,
    };
    let j = await api('/api/crear', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    S.job = j.id;
    let lastLog = '';
    while (true) {
      await new Promise((r) => setTimeout(r, 1500));
      if (S.cancel.v) { await api('/api/cancelar/' + S.job, { method: 'POST' }).catch(() => {}); throw new Error('cancelado'); }
      j = await api('/api/trabajo/' + S.job);
      const st = j.estado === 'en cola' ? `En cola${j.en_cola ? ' (' + j.en_cola + ' antes)' : ''}…` : j.estado === 'trabajando' ? `Tu PC está editando… ${Math.round(j.progreso * 100)}%` : j.estado;
      const log = (j.log || []).join('\n');
      if (log !== lastLog) { $('#p-log').textContent = log; $('#p-log').scrollTop = 1e9; lastLog = log; }
      setProg(0.3 + 0.7 * (j.progreso || 0), st + (j.etapa ? ' · ' + j.etapa : ''));
      if (j.estado === 'listo') { notice('✅ Tu PC terminó el edit', 'Toca para verlo y subirlo.'); openResult({ url: `${S.base}${j.video}?t=${encodeURIComponent(S.token)}`, name: j.nombre, pc: true }); loadEdits(); return; }
      if (j.estado === 'error') throw new Error(j.error || 'La PC no pudo hacer el edit');
      if (j.estado === 'cancelado') throw new Error('cancelado');
    }
  } catch (e) {
    if (String(e.message).includes('cancelado')) { show('crear'); toast('Cancelado'); return; }
    setProg(0, '❌ ' + e.message); toast(e.message, 5000);
  } finally { if (APP) APP.keepAwake(false); }
}

// ------------------------------------------------------------------ resultado
function openResult(r) {
  S.last = r;
  const v = $('#r-video');
  if (r.blob) { if (r._url) URL.revokeObjectURL(r._url); r._url = URL.createObjectURL(r.blob); v.src = r._url; }
  else if (viaApp()) {  // la app baja el video de la PC y lo reproduce desde el teléfono
    v.removeAttribute('src'); v.load();
    const id = 'd' + Date.now().toString(36);
    const name = r.name;
    new Promise((res) => { WAIT[id] = res; APP.download(id, r.url, name); }).then((st) => {
      if (S.last !== r) return;
      if (st && st.startsWith('/edits/')) { v.src = st; v.play().catch(() => {}); $('#r-info').textContent = name; }
      else $('#r-info').textContent = 'No pude bajar el video de tu PC.';
    });
    $('#r-info').textContent = 'Bajando el video de tu PC…';
  }
  else v.src = r.url;
  const save = $('#btn-save');
  save.href = r.blob ? r._url : r.url + '&descargar=1'; save.download = r.name;
  if (!viaApp() || r.blob) $('#r-info').textContent = r.name + (r.blob ? ' · ' + fmtMB(r.blob.size) : '');
  $('#btn-again').classList.toggle('hidden', !(S.song && S.clips.length));
  show('resultado');
  v.play().catch(() => {});
}
$('#btn-share').onclick = async () => {
  const r = S.last; if (!r) return;
  if (APP) { const st = await nativeSend(r, 'tiktok'); if (st === 'error') toast('No pude compartirlo.'); return; }
  try {
    let blob = r.blob;
    if (!blob) { toast('Bajando el video de tu PC…'); blob = await (await fetch(r.url)).blob(); r.blob = blob; }
    const file = new File([blob], r.name, { type: blob.type || 'video/mp4' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Mi edit' });
    } else {
      toast('Tu navegador no deja compartir archivos: usa «Guardar» y súbelo desde TikTok.', 4500);
    }
  } catch (e) { if (e.name !== 'AbortError') toast('No se pudo compartir: ' + e.message, 4000); }
};
$('#btn-save').addEventListener('click', async (e) => {
  if (!APP || !S.last) return;
  e.preventDefault();
  const st = await nativeSend(S.last, 'guardar');
  if (st === 'error') toast('No pude guardarlo.');
});
$('#btn-scan').onclick = () => { if (APP) APP.scan(); };
$('#btn-link').onclick = () => connectFromLink($('#in-link').value);
$('#btn-again').onclick = () => { S.seed += 1; (S.where === 'pc' && S.pc ? createPC(true) : createLocal()); };
$('#btn-cancel').onclick = () => { S.cancel.v = true; $('#p-stage').textContent = 'Cancelando…';
  if (S.ytNow && APP && APP.ytCancel) APP.ytCancel(S.ytNow); };
$$('[data-home]').forEach((b) => b.onclick = () => show('inicio'));
$$('[data-back]').forEach((b) => b.onclick = () => show('inicio'));
$('#btn-crear').onclick = () => (S.where === 'pc' ? createPC() : createLocal());
$('#btn-auto').onclick = () => autoAll();
$('#go-local').onclick = () => openCreate('local');
$('#go-pc').onclick = () => {
  if (S.pc) return openCreate('pc');
  $('#pc-connect').classList.toggle('hidden', !(APP || location.protocol === 'https:'));
  $('#btn-scan').classList.toggle('hidden', !APP);
  $('#pc-help').classList.toggle('hidden');
  $('#pc-help').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
$('#refresh-edits').onclick = loadEdits;
$('#tg-intro').onchange = (e) => { if (e.target.checked && S.pc && !S.pc.pro) { e.target.checked = false; toast('La intro es de Anime Edit AI Pro.'); } };
$$('#seg-q button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.v === '1440' && S.pc && !S.pc.pro) { toast('2K es de Anime Edit AI Pro: queda en 1080p.'); $('#seg-q [data-v="1080"]').click(); }
}));

// ------------------------------------------------------------------ inicio
(function init() {
  segs();
  const strip = $('#hero-strip');
  [['heatbop', 'Heat bop'], ['agresivo', 'Phonk'], ['velocity', 'Velocity'], ['manga', 'Manga'], ['retro', 'Retro'], ['hype', 'Flash']].forEach(([k, n]) => {
    const d = document.createElement('div'); d.className = 'mini';
    d.appendChild(makePrev(k, Motor.MODES[k].color, 74, 130));
    const s = document.createElement('span'); s.textContent = n; d.appendChild(s);
    d.onclick = () => { S.mode = k; openCreate(S.pc ? 'pc' : 'local'); };
    strip.appendChild(d);
  });
  if (APP) document.body.classList.add('app');
  if (APP) $('#btn-share').textContent = APP.tiktok() ? 'Compartir en TikTok' : 'Compartir';
  if (!APP && location.protocol === 'https:' && 'serviceWorker' in navigator && !location.port) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!APP && /android/i.test(navigator.userAgent)) $('#apk-link').classList.remove('hidden');
  if (!standalone && !APP) {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const tip = $('#install-tip'); tip.classList.remove('hidden');
    tip.textContent = ios ? 'Para tenerla como app: botón Compartir de Safari → «Agregar a inicio».'
      : 'Para tenerla como app: menú ⋮ del navegador → «Agregar a la pantalla de inicio».';
  }
  if (!Motor.pickMime()) $('#go-local').querySelector('small').textContent = 'Este navegador no puede grabar video: usa Chrome (Android) o Safari (iPhone) actualizado.';
  detectPC();
})();
