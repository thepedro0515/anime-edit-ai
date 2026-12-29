/* Anime Edit AI — motor de edición en el teléfono (sin PC).
 *
 * 1. Canción: Web Audio decodifica, mide energía y graves, encuentra el tempo, los beats y el drop.
 * 2. Clips: un <video> oculto recorre cada clip y mide, en miniatura, movimiento, luz, color y cortes de escena.
 * 3. Plan: corta al ritmo según el modo; lo más épico va al drop y a lo fuerte, lo tranquilo a lo suave.
 * 4. Render: dibuja en un <canvas> en tiempo real (efectos, transiciones, texto) y graba con MediaRecorder,
 *    con la canción mezclada. Sale un MP4 (o WebM si el teléfono no graba MP4).
 */
'use strict';

const Motor = (() => {
  // ------------------------------------------------------------------ modos
  // cut: beats por corte en [suave, medio, fuerte]; el resto son probabilidades/intensidades de efectos.
  const MODES = {
    agresivo:    { name: 'Pelea / Phonk', color: '#ff5a5f', cut: [2, 1, 1], half: 0.25, flash: 0.5, shake: 1.0, punch: 0.9, glitch: 0.35, rgb: 0.45, trans: ['flash', 'whip', 'zoom', 'glitch'] },
    equilibrado: { name: 'Clásico', color: '#8b6cff', cut: [4, 2, 1], half: 0.08, flash: 0.35, shake: 0.5, punch: 0.6, glitch: 0.1, rgb: 0.15, trans: ['flash', 'zoom', 'whip', 'fade'] },
    emocional:   { name: 'Triste', color: '#4cc9f0', cut: [8, 4, 2], half: 0, flash: 0.05, shake: 0.1, punch: 0.15, slow: 0.55, vignette: 0.6, fadeAll: true, trans: ['fade', 'fade', 'slide'] },
    velocity:    { name: 'Velocity', color: '#14c8dc', cut: [4, 2, 2], half: 0.05, flash: 0.3, shake: 0.5, punch: 0.5, ramp: 0.85, trans: ['whip', 'zoom', 'flash'] },
    flow:        { name: 'AMV fluido', color: '#3ddc97', cut: [4, 2, 2], half: 0, flash: 0.1, shake: 0.15, punch: 0.3, trans: ['slide', 'fade', 'zoom', 'slide'] },
    estetico:    { name: 'Estético', color: '#ffb86b', cut: [8, 4, 2], half: 0, flash: 0.05, shake: 0.05, punch: 0.2, glow: 0.45, grain: 0.5, warm: 0.5, slow: 0.7, trans: ['fade', 'fade', 'slide'] },
    manga:       { name: 'Manga B/N', color: '#d8d8e0', cut: [4, 2, 1], half: 0.1, flash: 0.3, shake: 0.6, punch: 0.7, bw: 1, impact: 0.6, halftone: 1, trans: ['flash', 'zoom', 'whip'] },
    retro:       { name: 'Retro VHS', color: '#ff7ad9', cut: [4, 2, 2], half: 0.05, flash: 0.15, shake: 0.3, punch: 0.3, rgb: 0.6, scan: 1, wobble: 1, grain: 0.6, glitch: 0.3, trans: ['glitch', 'fade', 'whip'] },
    hype:        { name: 'Flash', color: '#ffc857', cut: [2, 1, 1], half: 0.45, flash: 1.0, shake: 0.7, punch: 0.8, glitch: 0.15, rgb: 0.2, trans: ['flash', 'flash', 'zoom', 'whip'] },
    heatbop:     { name: 'Heat bop', color: '#ff8fa3', cut: [4, 2, 2], half: 0.05, flash: 0.2, shake: 0.3, punch: 0.4, pulse: 1, glow: 0.4, slow: 0.65, trans: ['zoom', 'flash', 'fade'] },
  };

  // ------------------------------------------------------------------ canción
  function fft(re, im) {  // radix-2, en el lugar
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
          const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  }

  function spectralFlux(mono, sr, hop, frames) {
    const N = 1024, step = sr > 32000 ? 2 : 1;  // a ~22 kHz alcanza y es el doble de rápido
    const win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const re = new Float32Array(N), im = new Float32Array(N);
    let prev = new Float32Array(N / 2), cur = new Float32Array(N / 2);
    const out = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      const o = f * hop;
      for (let i = 0; i < N; i++) { const j = o + i * step; re[i] = (j < mono.length ? mono[j] : 0) * win[i]; im[i] = 0; }
      fft(re, im);
      let s = 0;
      for (let k = 1; k < N / 2; k++) {
        const m = Math.log1p(10 * Math.hypot(re[k], im[k]));
        cur[k] = m;
        if (f) { const d = m - prev[k]; if (d > 0) s += d; }
      }
      out[f] = s;
      const t = prev; prev = cur; cur = t;
    }
    // quitar la tendencia lenta (lo que queda son los golpes)
    const det = new Float32Array(frames);
    let acc = 0; const W = 16;
    for (let f = 0; f < frames; f++) {
      acc += out[f]; if (f >= W) acc -= out[f - W];
      det[f] = Math.max(0, out[f] - acc / Math.min(W, f + 1));
    }
    return det;
  }

  async function analyzeSong(file, onProgress = () => {}) {
    const raw = await file.arrayBuffer();
    onProgress(0.1, 'Leyendo la canción…');
    const AC = window.AudioContext || window.webkitAudioContext;
    const tmp = new AC();
    const buffer = await new Promise((res, rej) => tmp.decodeAudioData(raw, res, rej));
    tmp.close && tmp.close();
    onProgress(0.35, 'Buscando el ritmo…');
    const sr = buffer.sampleRate;
    const n = buffer.length;
    const mono = new Float32Array(n);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < n; i++) mono[i] += d[i] / buffer.numberOfChannels;
    }
    // graves: filtro pasa-bajos sencillo de un polo (bombo y bajo)
    const low = new Float32Array(n);
    const a = Math.exp(-2 * Math.PI * 150 / sr);
    let y = 0;
    for (let i = 0; i < n; i++) { y = (1 - a) * mono[i] + a * y; low[i] = y; }
    const hop = Math.round(sr * 0.0116);
    const frames = Math.floor(n / hop);
    const env = new Float32Array(frames), benv = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let s = 0, sb = 0;
      const o = f * hop;
      for (let i = 0; i < hop; i++) { const v = mono[o + i]; s += v * v; const w = low[o + i]; sb += w * w; }
      env[f] = Math.sqrt(s / hop); benv[f] = Math.sqrt(sb / hop);
    }
    // onsets: flujo espectral (cuánto «aparece» de nuevo en cada banda), lo que usan los detectores de tempo
    const onset = spectralFlux(mono, sr, hop, frames);
    onProgress(0.6, 'Calculando el tempo…');
    const fps = sr / hop;
    // tempo por autocorrelación (70–180 BPM), con preferencia suave por 90–150
    const maxF = Math.min(frames, Math.floor(fps * 90));
    let best = 0, bestLag = Math.round(fps * 0.5);
    const ac = (L) => { let s = 0; for (let f = L; f < maxF; f++) s += onset[f] * onset[f - L]; return s / Math.max(1, maxF - L); };
    const acCache = new Map();
    const AC_ = (L) => { if (!acCache.has(L)) acCache.set(L, ac(L)); return acCache.get(L); };
    for (let bpm = 70; bpm <= 180; bpm += 0.5) {
      const lag = fps * 60 / bpm;
      // el pulso verdadero también se repite cada 2 y 4 beats (evita confundir 3/4 o tresillos con el pulso)
      let s = AC_(Math.round(lag)) + 0.6 * AC_(Math.round(lag * 2)) + 0.35 * AC_(Math.round(lag * 4))
        + 0.2 * AC_(Math.round(lag / 2));
      const pref = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.55, 2));
      s *= pref;
      if (s > best) { best = s; bestLag = lag; }
    }
    const period = bestLag / fps;
    // fase: el desfase que más golpes junta
    let bestPh = 0, bestPs = -1;
    for (let k = 0; k < 40; k++) {
      const ph = period * k / 40;
      let s = 0;
      for (let t = ph; t < Math.min(n / sr, 90); t += period) {
        const f = Math.round(t * fps);
        for (let j = -2; j <= 2; j++) s += onset[f + j] || 0;
      }
      if (s > bestPs) { bestPs = s; bestPh = ph; }
    }
    const beats = [];
    for (let t = bestPh; t < n / sr; t += period) beats.push(t);
    // intensidad por beat (0–1)
    const beatE = beats.map((t, i) => {
      const f0 = Math.floor(t * fps), f1 = Math.floor((beats[i + 1] || t + period) * fps);
      let s = 0, c = 0;
      for (let f = f0; f < Math.min(frames, f1); f++) { s += env[f] + 0.7 * benv[f]; c++; }
      return c ? s / c : 0;
    });
    const sorted = [...beatE].sort((p, q) => p - q);
    const lo = sorted[Math.floor(sorted.length * 0.1)] || 0, hi = sorted[Math.floor(sorted.length * 0.95)] || 1;
    const inten = beatE.map((v, i) => {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(beatE.length - 1, i + 2); j++) { s += beatE[j]; c++; }
      return Math.max(0, Math.min(1, (s / c - lo) / Math.max(1e-6, hi - lo)));
    });
    // drop: el mayor salto de energía (8 beats después contra 8 antes), en un primer tiempo de compás
    let drop = null, dropScore = -1;
    for (let i = 8; i < beats.length - 8; i++) {
      if (i % 4 !== 0) continue;
      let pre = 0, post = 0;
      for (let j = 1; j <= 8; j++) { pre += inten[i - j]; post += inten[i + j - 1]; }
      const sc = (post - pre) / 8 + 0.15 * post / 8;
      if (beats[i] > buffer.duration * 0.08 && sc > dropScore) { dropScore = sc; drop = i; }
    }
    onProgress(1, 'Canción lista');
    return { buffer, duration: buffer.duration, beats, period, tempo: 60 / period, inten, drop,
             dropTime: drop != null ? beats[drop] : null };
  }

  function chooseStart(song, D) {
    const b = song.beats;
    if (song.drop == null) {
      // la parte con más energía
      let bi = 0, bs = -1;
      const nb = Math.round(D / song.period);
      for (let i = 0; i + nb < b.length; i += 4) {
        let s = 0; for (let j = 0; j < nb; j++) s += song.inten[i + j];
        if (s > bs) { bs = s; bi = i; }
      }
      return b[bi] || 0;
    }
    // el drop cae a ~30 % del edit, en un primer tiempo
    let k = Math.round(D * 0.3 / song.period / 4) * 4;
    k = Math.max(4, k);
    const i = Math.max(0, song.drop - k);
    return b[i];
  }

  // ------------------------------------------------------------------ clips
  function waitEvent(el, ev, ms = 4000) {
    return new Promise((res) => {
      let done = false;
      const fin = () => { if (!done) { done = true; el.removeEventListener(ev, fin); res(); } };
      el.addEventListener(ev, fin);
      setTimeout(fin, ms);
    });
  }

  async function analyzeClips(files, onProgress = () => {}) {
    const W = 48, H = 27;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const scenes = [];
    const meta = [];
    for (let fi = 0; fi < files.length; fi++) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      v.src = URL.createObjectURL(files[fi]);
      await waitEvent(v, 'loadedmetadata', 8000);
      const dur = Math.min(v.duration || 0, 480);
      meta.push({ duration: v.duration || 0, w: v.videoWidth, h: v.videoHeight });
      if (!dur) { URL.revokeObjectURL(v.src); continue; }
      const step = Math.max(0.25, Math.min(1.0, dur / 220));
      let prev = null, cur = null;
      const samples = [];
      for (let t = 0.05; t < dur - 0.05; t += step) {
        v.currentTime = t;
        await waitEvent(v, 'seeked', 2500);
        try { cx.drawImage(v, 0, 0, W, H); } catch (e) { continue; }
        const px = cx.getImageData(0, 0, W, H).data;
        const g = new Float32Array(W * H);
        let br = 0, sat = 0;
        for (let i = 0, j = 0; i < px.length; i += 4, j++) {
          const r = px[i], gg = px[i + 1], b = px[i + 2];
          const l = 0.299 * r + 0.587 * gg + 0.114 * b;
          g[j] = l; br += l; sat += Math.max(r, gg, b) - Math.min(r, gg, b);
        }
        br /= W * H * 255; sat /= W * H * 255;
        let diff = 0, colw = new Float32Array(W);
        if (prev) {
          for (let j = 0; j < g.length; j++) { const d = Math.abs(g[j] - prev[j]); diff += d; colw[j % W] += d; }
          diff /= g.length;
        }
        let mx = 0.5;
        if (prev) {
          let s = 0, sw = 0;
          for (let x = 0; x < W; x++) { s += colw[x] * x; sw += colw[x]; }
          if (sw > 0) mx = s / sw / (W - 1);
        }
        let mean = br * 255, vv = 0;
        for (let j = 0; j < g.length; j++) vv += (g[j] - mean) * (g[j] - mean);
        samples.push({ t, br, sat, diff: prev ? diff : 0, mx, contrast: Math.sqrt(vv / g.length) / 128 });
        prev = g;
        onProgress((fi + t / dur) / files.length, `Mirando el clip ${fi + 1} de ${files.length}…`);
      }
      URL.revokeObjectURL(v.src);
      // escenas: se corta donde la imagen cambia de golpe
      let s0 = 0;
      const cut = (a, b) => {
        const part = samples.slice(a, b);
        if (part.length < 2) return;
        const t0 = part[0].t, t1 = part[part.length - 1].t + step;
        if (t1 - t0 < 0.45) return;
        const mot = part.slice(1).map((s) => s.diff);
        const m = mot.length ? mot.reduce((p, q) => p + q, 0) / mot.length : 0;
        let pk = part[0].t, pv = -1;
        part.forEach((s, i) => { if (i > 0 && s.diff > pv) { pv = s.diff; pk = s.t; } });
        const br = part.reduce((p, s) => p + s.br, 0) / part.length;
        const sat = part.reduce((p, s) => p + s.sat, 0) / part.length;
        const con = part.reduce((p, s) => p + s.contrast, 0) / part.length;
        const mx = part.reduce((p, s) => p + s.mx, 0) / part.length;
        const bad = br < 0.06 || con < 0.05 ? 1 : 0;
        scenes.push({ clip: fi, t0, t1, peak: pk, motion: m, br, sat, con, cx: mx, bad, uses: 0 });
      };
      for (let i = 1; i < samples.length; i++) {
        if (samples[i].diff > 34) { cut(s0, i); s0 = i; }
      }
      cut(s0, samples.length);
    }
    // puntajes relativos
    const ms = scenes.map((s) => s.motion).sort((a, b) => a - b);
    const q = (v) => { let k = 0; while (k < ms.length && ms[k] < v) k++; return ms.length ? k / ms.length : 0.5; };
    scenes.forEach((s) => {
      s.epic = 0.6 * q(s.motion) + 0.2 * Math.min(1, s.sat * 3) + 0.2 * Math.min(1, s.con * 2) - s.bad;
      s.calm = 0.5 * (1 - q(s.motion)) + 0.3 * Math.min(1, s.sat * 3) + 0.2 * s.br - s.bad;
    });
    return { scenes, meta };
  }

  // ------------------------------------------------------------------ plan
  function rng(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }

  function plan(song, clips, modeKey, D, seed = 0, title = '') {
    const M = MODES[modeKey] || MODES.equilibrado;
    const R = rng(seed + 7);
    // la campaña puede pedir la canción desde un segundo exacto (el sonido oficial ya viene recortado)
    const start = song.forceStart != null ? Math.max(0, Math.min(song.forceStart, song.duration - D)) : chooseStart(song, D);
    const end = start + D;
    const b = song.beats;
    let i = b.findIndex((t) => t >= start - 0.01);
    if (i < 0) i = 0;
    const slots = [];
    const lvl = (k) => {
      const v = song.inten[k] || 0;
      return v >= 0.66 ? 2 : v >= 0.38 ? 1 : 0;
    };
    while (i < b.length - 1 && b[i] < end - 0.15) {
      const L = lvl(i);
      let nb = M.cut[L];
      const isDrop = song.drop === i;
      if (song.drop != null && i < song.drop && i + nb > song.drop) nb = song.drop - i;  // el drop empieza con corte
      if (isDrop) nb = Math.max(2, M.cut[2]);
      if (!isDrop && L === 2 && nb === 1 && R() < M.half) {
        const mid = (b[i] + b[i + 1]) / 2;
        slots.push({ t0: b[i] - start, t1: mid - start, level: L, drop: false, beat: i, half: true });
        slots.push({ t0: mid - start, t1: b[i + 1] - start, level: L, drop: false, beat: i, half: true });
        i += 1; continue;
      }
      const j = Math.min(b.length - 1, i + Math.max(1, nb));
      slots.push({ t0: b[i] - start, t1: Math.min(b[j], end) - start, level: L, drop: isDrop, beat: i });
      i = j;
    }
    if (slots.length) { slots[0].t0 = 0; slots[slots.length - 1].t1 = D; }
    // escenas: lo épico al drop y a lo fuerte; lo tranquilo a lo suave; sin repetir mientras haya
    const pool = clips.scenes.filter((s) => s.bad < 1);
    if (!pool.length) throw new Error('No encontré escenas útiles en tus clips.');
    pool.forEach((s) => { s.uses = 0; });
    const shots = [];
    let prev = null;
    slots.forEach((sl, k) => {
      const want = sl.drop ? 'drop' : sl.level === 2 ? 'epic' : sl.level === 1 ? 'mix' : 'calm';
      const score = (s) => {
        let v = want === 'drop' ? s.epic * 2 : want === 'epic' ? s.epic : want === 'calm' ? s.calm : 0.5 * (s.epic + s.calm);
        v -= 0.9 * s.uses + R() * 0.12;
        if (prev && prev.clip === s.clip && Math.abs(prev.t0 - s.t0) < 3) v -= 0.6;
        return v;
      };
      const sc = pool.reduce((p, q) => (score(q) > score(p) ? q : p), pool[0]);
      sc.uses += 1;
      prev = sc;
      const dur = sl.t1 - sl.t0;
      // velocidad
      let s0 = 1, s1 = 1;
      if (M.slow && (sl.level === 0 || (modeKey === 'emocional' && sl.level < 2))) { s0 = s1 = M.slow; }
      if (M.ramp && sl.level >= 1 && dur >= 0.6 && R() < M.ramp) { s0 = 2.0; s1 = 0.4; }
      const need = dur * (s0 + s1) / 2;
      // que el momento fuerte caiga al empezar el corte (o un poco después en lo suave)
      let src = sc.peak - (sl.level === 2 ? 0.05 : need * 0.35) - (sc.uses - 1) * need * 0.6;
      src = Math.max(sc.t0, Math.min(src, Math.max(sc.t0, sc.t1 - need)));
      // efectos
      const fx = {};
      const down = sl.beat % 4 === 0;
      if (sl.drop) { fx.flash = 1; fx.shake = Math.max(0.6, M.shake); fx.punch = 0.16; if (M.impact) fx.impact = 1; }
      else {
        if (R() < M.flash * (down ? 1 : 0.5) && sl.level >= 1) fx.flash = 0.7;
        if (sl.level === 2 && R() < M.shake) fx.shake = M.shake;
        if (R() < M.punch && sl.level >= 1) fx.punch = 0.08 + 0.06 * M.punch;
        if (M.glitch && sl.level >= 1 && R() < M.glitch) fx.glitch = 1;
        if (M.impact && sl.level === 2 && R() < M.impact * 0.5) fx.impact = 1;
      }
      if (M.rgb && sl.level >= 1 && R() < M.rgb) fx.rgb = 1;
      if (M.pulse) fx.pulse = 1;
      let tr = null;
      if (k > 0) {
        if (sl.drop) tr = 'flash';
        else if (M.fadeAll && sl.level === 0) tr = 'fade';
        else if (R() < (sl.level === 2 ? 0.45 : 0.3)) tr = M.trans[Math.floor(R() * M.trans.length)];
      }
      shots.push({ t0: sl.t0, t1: sl.t1, clip: sc.clip, src, s0, s1, fx, tr, level: sl.level, drop: sl.drop,
                   cx: Math.max(0.15, Math.min(0.85, sc.cx || 0.5)) });
    });
    return { start, D, shots, mode: modeKey, title: (title || '').trim(),
             dropAt: song.dropTime != null ? song.dropTime - start : null };
  }

  // ------------------------------------------------------------------ render
  function pickMime() {
    const opts = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4',
                  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    for (const o of opts) { try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(o)) return o; } catch (e) {} }
    return '';
  }

  function makeOverlays(W, H) {
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const vig = mk(); {
      const x = vig.getContext('2d');
      const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.85)');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    const scan = mk(); {
      const x = scan.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.28)';
      for (let y = 0; y < H; y += 4) x.fillRect(0, y, W, 2);
    }
    const grains = [0, 1, 2].map(() => {
      const c = document.createElement('canvas'); c.width = W / 4; c.height = H / 4;
      const x = c.getContext('2d'); const im = x.createImageData(c.width, c.height);
      for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
      x.putImageData(im, 0, 0); return c;
    });
    const dots = mk(); {
      const x = dots.getContext('2d'); x.fillStyle = 'rgba(255,255,255,0.10)';
      const st = Math.round(W / 90);
      for (let y = 0; y < H; y += st) for (let xx = (y / st) % 2 ? st / 2 : 0; xx < W; xx += st) { x.beginPath(); x.arc(xx, y, st * 0.22, 0, 6.3); x.fill(); }
    }
    return { vig, scan, grains, dots, small: (() => { const c = document.createElement('canvas'); c.width = W / 8; c.height = H / 8; return c; })(),
             tint: mk(), snap: mk() };
  }

  async function loadFont() {
    try {
      if (document.fonts && !document.fonts.check('40px Anton')) {
        const f = new FontFace('Anton', 'url(Anton-Regular.ttf)');
        await f.load(); document.fonts.add(f);
      }
    } catch (e) {}
  }

  /** Graba el edit. files: File[] de clips. Devuelve {blob, mime}. */
  async function render(song, planD, files, opts = {}) {
    const { canvas, audioCtx, onProgress = () => {}, quality = 'normal', cancel = { v: false } } = opts;
    const W = quality === 'alta' ? 1080 : 720, H = Math.round(W * 16 / 9);
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d', { alpha: false });
    const M = MODES[planD.mode] || MODES.equilibrado;
    const ov = makeOverlays(W, H);
    await loadFont();
    const urls = files.map((f) => URL.createObjectURL(f));
    const N = 4;
    const players = Array.from({ length: N }, () => {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
      v.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0.01;pointer-events:none';
      document.body.appendChild(v);
      return v;
    });
    const shots = planD.shots;
    const ready = new Array(shots.length).fill(null);
    const prep = (k) => {
      if (k >= shots.length || ready[k]) return ready[k];
      const v = players[k % N], s = shots[k];
      ready[k] = (async () => {
        if (v._url !== urls[s.clip]) { v.src = urls[s.clip]; v._url = urls[s.clip]; await waitEvent(v, 'loadeddata', 6000); }
        v.pause();
        v.currentTime = Math.max(0, s.src);
        await waitEvent(v, 'seeked', 3000);
        return true;
      })();
      return ready[k];
    };
    for (let k = 0; k < Math.min(N - 1, shots.length); k++) prep(k);
    await Promise.all(ready.slice(0, N - 1).filter(Boolean));

    // audio
    const ac = audioCtx;
    if (ac.state === 'suspended') await ac.resume();
    const dest = ac.createMediaStreamDestination();
    const src = ac.createBufferSource();
    src.buffer = song.buffer;
    const gain = ac.createGain();
    src.connect(gain); gain.connect(dest);
    const stream = canvas.captureStream(30);
    const tracks = [...stream.getVideoTracks(), ...dest.stream.getAudioTracks()];
    const mime = pickMime();
    if (!mime) throw new Error('Este navegador no puede grabar video. Usa Chrome (Android) o Safari (iPhone) actualizado.');
    const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: W >= 1080 ? 12e6 : 7e6, audioBitsPerSecond: 192000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    let wake = null;
    try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}

    // primer cuadro antes de grabar (sin negro al inicio)
    draw(0, 0, 0);
    rec.start(250);
    const T0 = ac.currentTime + 0.12;
    gain.gain.setValueAtTime(1, T0);
    gain.gain.setValueAtTime(1, T0 + planD.D - 0.5);
    gain.gain.linearRampToValueAtTime(0, T0 + planD.D);
    src.start(T0, planD.start, planD.D + 0.05);

    let cur = -1, lastT = 0;
    function shotAt(t) { let k = cur < 0 ? 0 : cur; while (k + 1 < shots.length && t >= shots[k + 1].t0) k++; return k; }

    function draw(t, k, dt) {
      const s = shots[k];
      const v = players[k % N];
      const lt = t - s.t0, dur = s.t1 - s.t0;
      const beat = song.period;
      const pb = ((t + planD.start - (song.beats[0] || 0)) % beat) / beat;
      const hit = Math.exp(-pb * 6);
      const st = lt < 0.25 ? Math.exp(-lt / 0.08) : 0;  // golpe al empezar el corte
      let scale = 1.0;
      if (s.fx.punch) scale += s.fx.punch * st;
      if (s.fx.pulse || M.pulse) scale += 0.05 * hit;
      if (s.s0 !== s.s1) scale += 0.08 * Math.pow(lt / dur, 2);
      if (s.tr === 'zoom' && lt < 0.22) scale += 0.35 * (1 - lt / 0.22);
      let dx = 0, dy = 0, rot = 0;
      const sh = (s.fx.shake || 0) * (0.4 + st) * W * 0.012;
      if (sh) { dx += Math.sin(t * 97) * sh; dy += Math.cos(t * 83) * sh * 0.7; rot += Math.sin(t * 61) * 0.006 * (s.fx.shake || 0); }
      if (M.wobble) dx += Math.sin(t * 5) * W * 0.004;
      if (s.tr === 'whip' && lt < 0.16) dx += (1 - lt / 0.16) * W * 0.35;
      g.save();
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      if (v.readyState >= 2 && v.videoWidth) {
        const vw = v.videoWidth, vh = v.videoHeight;
        const sc = Math.max(W / vw, H / vh) * scale;
        const dw = vw * sc, dh = vh * sc;
        const cx = s.cx || 0.5;
        const x = Math.min(0, Math.max(W - dw, W / 2 - dw * cx));
        const y = (H - dh) / 2;
        g.translate(W / 2 + dx, H / 2 + dy); g.rotate(rot); g.translate(-W / 2, -H / 2);
        g.drawImage(v, x, y, dw, dh);
        if (s.tr === 'whip' && lt < 0.16) {  // estela del barrido
          g.globalAlpha = 0.35;
          for (let q = 1; q <= 3; q++) g.drawImage(v, x - q * W * 0.05, y, dw, dh);
          g.globalAlpha = 1;
        }
      }
      g.restore();
      // color
      if (M.bw) { g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
                  g.globalCompositeOperation = 'overlay'; g.fillStyle = 'rgba(128,128,128,0.35)'; g.fillRect(0, 0, W, H); }
      if (M.warm) { g.globalCompositeOperation = 'soft-light'; g.fillStyle = `rgba(255,150,60,${0.35 * M.warm})`; g.fillRect(0, 0, W, H); }
      g.globalCompositeOperation = 'source-over';
      if (M.glow) {  // brillo suave: copia chiquita y borrosa encima
        const sm = ov.small, sx = sm.getContext('2d');
        sx.drawImage(canvas, 0, 0, sm.width, sm.height);
        g.globalCompositeOperation = 'screen'; g.globalAlpha = M.glow * (0.7 + 0.3 * hit);
        g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
      if (s.fx.rgb && (st > 0.05 || hit > 0.5)) {  // separación RGB
        const tc = ov.tint, tx = tc.getContext('2d');
        const off = W * 0.012 * Math.max(st, hit * 0.6);
        for (const [col, sgn] of [['#ff0040', 1], ['#00e5ff', -1]]) {
          tx.globalCompositeOperation = 'source-over'; tx.drawImage(canvas, 0, 0);
          tx.globalCompositeOperation = 'multiply'; tx.fillStyle = col; tx.fillRect(0, 0, W, H);
          g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.55; g.drawImage(tc, sgn * off, 0);
        }
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
      if (s.fx.glitch && st > 0.15) {
        for (let q = 0; q < 5; q++) {
          const yy = Math.random() * H, hh = H * (0.01 + Math.random() * 0.05);
          g.drawImage(canvas, 0, yy, W, hh, (Math.random() - 0.5) * W * 0.12, yy, W, hh);
        }
      }
      // transiciones que vienen del corte anterior
      if (s.tr === 'fade' && lt < 0.35) { g.globalAlpha = 1 - lt / 0.35; g.drawImage(ov.snap, 0, 0); g.globalAlpha = 1; }
      if (s.tr === 'slide' && lt < 0.3) {
        const q = lt / 0.3, e = q * q * (3 - 2 * q);
        g.drawImage(ov.snap, -W * e, 0);
      }
      if (s.tr === 'glitch' && lt < 0.15) {
        for (let q = 0; q < 8; q++) {
          const yy = Math.random() * H, hh = H * 0.04;
          g.drawImage(ov.snap, 0, yy, W, hh, (Math.random() - 0.5) * W * 0.2, yy, W, hh);
        }
      }
      // capas de look
      if (M.halftone) g.drawImage(ov.dots, 0, 0);
      if (M.scan) g.drawImage(ov.scan, 0, 0);
      if (M.grain) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.12 * M.grain;
                     g.drawImage(ov.grains[Math.floor(t * 24) % 3], 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      if (M.vignette || M.glow) { g.globalAlpha = M.vignette || 0.4; g.drawImage(ov.vig, 0, 0); g.globalAlpha = 1; }
      // flashes e impactos
      let fl = 0;
      if (s.fx.flash) fl = Math.max(fl, s.fx.flash * Math.exp(-lt / 0.09));
      if (s.tr === 'flash' && lt < 0.25) fl = Math.max(fl, 1 - lt / 0.25);
      if (M.flash >= 0.9 && s.level >= 1) fl = Math.max(fl, 0.45 * Math.exp(-pb * 9));
      if (fl > 0.01) { g.fillStyle = `rgba(255,255,255,${Math.min(0.95, fl)})`; g.fillRect(0, 0, W, H); }
      if (s.fx.impact && lt < 0.09) { g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
      // texto en el drop
      if (planD.title && planD.dropAt != null && t >= planD.dropAt && t < planD.dropAt + 1.8) {
        const a = t - planD.dropAt;
        const pop = 1 + 0.4 * Math.exp(-a / 0.07);
        const fade = Math.min(1, (planD.dropAt + 1.8 - t) / 0.25);
        const txt = planD.title.toUpperCase();
        let size = Math.round(H * 0.075);
        g.font = `${size}px Anton, Impact, sans-serif`;
        const tw = g.measureText(txt).width;
        if (tw > W * 0.86) { size = Math.floor(size * W * 0.86 / tw); g.font = `${size}px Anton, Impact, sans-serif`; }
        g.save(); g.globalAlpha = fade; g.translate(W / 2, H * 0.42); g.scale(pop, pop); g.rotate(-0.03);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = M.color; g.shadowBlur = size * 0.5;
        g.lineWidth = Math.max(4, size / 9); g.strokeStyle = '#000'; g.strokeText(txt, 0, 0);
        g.fillStyle = '#fff'; g.fillText(txt, 0, 0);
        g.restore();
      }
    }

    await new Promise((resolve, reject) => {
      const loop = () => {
        if (cancel.v) { resolve(); return; }
        const t = ac.currentTime - T0;
        if (t >= planD.D) { resolve(); return; }
        if (t >= 0) {
          const k = shotAt(t);
          if (k !== cur) {
            if (cur >= 0) {
              const ps = ov.snap.getContext('2d'); ps.drawImage(canvas, 0, 0);
              players[cur % N].pause();
            }
            cur = k;
            const s = shots[k], v = players[k % N];
            v.playbackRate = Math.max(0.25, Math.min(4, s.s0));
            const p = v.play(); if (p && p.catch) p.catch(() => {});
            prep(k + 1); prep(k + 2); prep(k + 3);
          }
          const s = shots[cur];
          if (s.s0 !== s.s1) {
            const q = (t - s.t0) / (s.t1 - s.t0);
            players[cur % N].playbackRate = Math.max(0.25, Math.min(4, s.s0 + (s.s1 - s.s0) * q * q));
          }
          draw(t, cur, t - lastT);
          lastT = t;
          onProgress(t / planD.D);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    try { src.stop(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 300));
    rec.stop();
    await stopped;
    players.forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); });
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (wake) try { wake.release(); } catch (e) {}
    if (cancel.v) return null;
    const type = mime.split(';')[0];
    return { blob: new Blob(chunks, { type }), mime: type, ext: type.includes('mp4') ? 'mp4' : 'webm' };
  }

  return { MODES, analyzeSong, analyzeClips, plan, render, pickMime, chooseStart };
})();
