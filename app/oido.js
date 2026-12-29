/* Anime Edit AI — el oído en el teléfono: describe la canción como un editor y elige el modo y los personajes.
 * Igual que en la PC (oido.py), en versión ligera: tempo, medio tiempo, tonalidad, 808, hi-hats, voz, energía,
 * dónde explota y a qué género se parece. Con eso elige el modo del edit y sugiere personajes del cerebro.
 */
'use strict';

const Oido = (() => {
  const NOTES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function corr(a, b) {
    const n = a.length, ma = a.reduce((p, q) => p + q, 0) / n, mb = b.reduce((p, q) => p + q, 0) / n;
    let s = 0, sa = 0, sb = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y; }
    return s / Math.sqrt(sa * sb + 1e-12);
  }
  function rate(env, fps, k = 1.5) {  // golpes por segundo (picos claros)
    let mx = 0; for (const v of env) mx = Math.max(mx, v);
    if (mx <= 0) return 0;
    const e = env.map((v) => v / mx), srt = [...e].sort((p, q) => p - q), med = srt[srt.length >> 1];
    const thr = med * k + 0.05, gap = Math.max(1, Math.round(fps * 0.06));
    let n = 0, last = -1e9;
    for (let i = 1; i < e.length - 1; i++) {
      if (e[i] > thr && e[i] >= e[i - 1] && e[i] >= e[i + 1] && i - last >= gap) { n++; last = i; }
    }
    return n / Math.max(1, e.length / fps);
  }

  /** song = resultado de Motor.analyzeSong (trae el AudioBuffer). */
  function analyze(song) {
    const buf = song.buffer, sr0 = buf.sampleRate;
    const step = Math.max(1, Math.round(sr0 / 11025)), sr = sr0 / step;
    const maxN = Math.min(buf.length, Math.floor(sr0 * 90));
    const n = Math.floor(maxN / step), y = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) y[i] += d[i * step] / buf.numberOfChannels;
    }
    const N = 2048, hop = 512, fps = sr / hop, frames = Math.max(1, Math.floor((n - N) / hop));
    const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    const hz = (k) => k * sr / N;
    const sub = [], bass = [], mid = [], high = [], tot = [], flux = [], rms = [];
    const chroma = new Array(12).fill(0);
    let prev = null;
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let f = 0; f < frames; f++) {
      let e2 = 0;
      for (let i = 0; i < N; i++) { const v = y[f * hop + i]; re[i] = v * win[i]; im[i] = 0; e2 += v * v; }
      fft(re, im);
      const mag = new Float32Array(N / 2);
      let s1 = 0, s2 = 0, s3 = 0, s4 = 0, st = 0, fl = 0;
      for (let k = 1; k < N / 2; k++) {
        const m = Math.hypot(re[k], im[k]); mag[k] = m; st += m;
        const h = hz(k);
        if (h < 70) s1 += m; else if (h < 250) s2 += m; else if (h < 3400) s3 += m; else if (h > 3500) s4 += m;
        if (prev) fl += Math.max(0, m - prev[k]);
        if (h >= 130 && h <= 2000 && (f & 1) === 0) {  // croma: a qué nota pertenece cada frecuencia
          const pc = ((Math.round(12 * Math.log2(h / 261.63)) % 12) + 12) % 12;
          chroma[pc] += m;
        }
      }
      sub.push(s1); bass.push(s2); mid.push(s3); high.push(s4); tot.push(st + 1e-9); flux.push(fl);
      rms.push(Math.sqrt(e2 / N)); prev = mag;
    }
    const mean = (a) => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length);
    const dif = (a) => a.map((v, i) => Math.max(0, v - (i ? a[i - 1] : v)));
    let tempo = song.tempo || 120;
    const dens = rate(flux, fps);
    if (tempo < 92 && dens >= 2.8) tempo *= 2; else if (tempo > 175 && dens < 3) tempo /= 2;
    const subR = mean(sub.map((v, i) => v / tot[i]));
    const kick = rate(dif(sub.map((v, i) => v + bass[i])), fps, 2.0);
    const beatRate = tempo / 60;
    const half = kick < beatRate * 0.62 && tempo >= 120;
    const hats = rate(dif(high), fps, 1.8);
    const voz = mean(mid.map((v, i) => v / tot[i]));
    const fm = mean(flux), fs = Math.sqrt(mean(flux.map((v) => (v - fm) ** 2)));
    const perc = Math.min(1, fs / (fm + 1e-9) / 3);
    const four = kick >= 0.8 * beatRate && kick <= 1.25 * beatRate && !half;
    // tonalidad
    const ranks = [];
    for (let i = 0; i < 12; i++) {
      const rot = (p) => p.map((_, k) => p[(k - i + 12) % 12]);
      ranks.push([corr(rot(MAJ), chroma), i, 'mayor'], [corr(rot(MIN), chroma), i, 'menor']);
    }
    ranks.sort((p, q) => q[0] - p[0]);
    const [kc, ki, mode] = ranks[0];
    const sure = kc >= 0.5 && !(ranks[1][2] !== mode && kc - ranks[1][0] < 0.05);
    // energía y arco
    const winF = Math.max(1, Math.round(2 * fps)), arc = [];
    for (let i = 0; i < rms.length; i += winF) arc.push(mean(rms.slice(i, i + winF)));
    const amax = Math.max(...arc, 1e-9), arcN = arc.map((v) => v / amax);
    const peak = arcN.indexOf(1) * 2;
    const energy = Math.max(0, Math.min(10, 1 + dens * 1.1 + perc * 3 + Math.max(0, tempo - 95) / 20 + hats * 0.25));
    const g = {
      phonk: (subR > 0.12) * 0.8 + (115 <= tempo && tempo <= 175) * 0.4 + (sure && mode === 'menor') * 0.6 + (energy >= 8) * 0.3,
      drill: (hats > 4) * 1.0 + (135 <= tempo && tempo <= 150) * 0.9 + half * 0.5 + (subR > 0.1) * 0.5,
      trap: (hats > 3.6) * 0.8 + half * 0.9 + (subR > 0.08) * 0.7,
      'slowed + reverb': (tempo < 100) * 1.2 + (dens < 2.5) * 0.6 + (energy < 6) * 0.5,
      'electrónica / club': four * 1.4 + (118 <= tempo && tempo <= 135) * 0.6 + (voz < 0.5) * 0.3,
      'rap / hip-hop': (voz >= 0.58) * 1.4 + half * 0.4 + (perc > 0.4) * 0.3,
      'triste / lo-fi': (sure && mode === 'menor') * 0.6 + (energy < 5) * 1.0 + (tempo < 100) * 0.4,
      'épica / orquestal': (perc < 0.3) * 0.9 + (energy >= 5) * 0.2,
    };
    const genre = Object.keys(g).sort((p, q) => g[q] - g[p])[0];
    let animo;
    if (!sure) animo = energy >= 6.5 ? 'intensa / hype' : energy < 5 ? 'emotiva' : 'épica';
    else if (mode === 'menor') animo = energy >= 6.5 ? 'oscura y agresiva' : energy < 5 ? 'triste y melancólica' : 'misteriosa / intensa';
    else animo = energy >= 6.5 ? 'eufórica / hype' : energy < 5 ? 'tranquila / romántica' : 'épica / con buena vibra';
    const p = { bpm: Math.round(tempo), medioTiempo: half, tonalidad: sure ? `${NOTES[ki]} ${mode}` : '', modo: sure ? mode : '',
                energia: +energy.toFixed(1), graves808: +subR.toFixed(3), hihats: +hats.toFixed(1), voz: +voz.toFixed(2),
                pico: peak, genero: genre, animo };
    p.texto = describe(p);
    p.modoEdit = editMode(p);
    return p;
  }

  function describe(p) {
    const d = [];
    if (p.graves808 >= 0.12) d.push('808 / bajo muy fuerte');
    if (p.hihats >= 4) d.push('hi-hats muy rápidos');
    if (p.voz >= 0.58) d.push('mucha voz'); else if (p.voz < 0.42) d.push('casi sin voz');
    return `Suena a ${p.genero}; ${p.animo}; ${p.bpm} BPM${p.medioTiempo ? ' a medio tiempo' : ''}`
      + (p.tonalidad ? `; en ${p.tonalidad}` : '') + (d.length ? `; con ${d.join(', ')}` : '')
      + `; lo más fuerte en ${p.pico}s.`;
  }

  /** El modo del edit que mejor le queda (los mismos nombres que Motor.MODES). */
  function editMode(p) {
    if (['phonk', 'drill'].includes(p.genero) || p.animo === 'oscura y agresiva') return 'agresivo';
    if (p.genero === 'trap') return p.energia >= 8 ? 'agresivo' : 'velocity';
    if (p.genero === 'electrónica / club') return 'hype';
    if (['triste / lo-fi', 'slowed + reverb'].includes(p.genero) || p.animo.startsWith('triste')) return 'emocional';
    if (p.genero === 'épica / orquestal') return 'heatbop';
    if (p.genero === 'rap / hip-hop') return 'equilibrado';
    return 'heatbop';
  }

  // ------------------------------------------------------------------ cerebro (fichas de personajes)
  let BRAIN = null;
  async function brain() {
    if (BRAIN) return BRAIN;
    try { BRAIN = await (await fetch('cerebro.json')).json(); } catch (e) { BRAIN = { personajes: [] }; }
    return BRAIN;
  }
  function recent() { try { return JSON.parse(localStorage.getItem('aea_pj_recientes') || '[]'); } catch (e) { return []; } }
  function remember(name) {
    const r = [name, ...recent().filter((x) => x !== name)].slice(0, 20);
    localStorage.setItem('aea_pj_recientes', JSON.stringify(r));
  }
  /** 3 personajes que pegan con la canción (variando: los usados hace poco van al final). */
  async function suggest(p, universo = 'todos') {
    const b = await brain(), rec = recent();
    let cs = b.personajes.filter((c) => universo === 'todos' || (universo === 'anime' ? c.universo === 'anime' : c.universo !== 'anime'));
    const fit = cs.filter((c) => (c.generos || []).includes(p.genero));
    const pool = (fit.length >= 3 ? fit : cs);
    const seed = (p.bpm * 7 + Math.round(p.energia * 10)) % 97;
    const sorted = pool.map((c, i) => [c, (rec.indexOf(c.nombre) >= 0 ? 100 - rec.indexOf(c.nombre) : 0) + ((i * 31 + seed) % 17) / 100])
      .sort((x, y) => x[1] - y[1]).map((x) => x[0]);
    return sorted.slice(0, 3);
  }
  return { analyze, suggest, brain, remember, editMode };
})();
